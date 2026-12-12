// The launch offer: the first 10 customers get 50% off for life, the next 30
// get 30% off for life, and everyone after that pays the normal price.
//
// It moves on by itself. Each plan checkout asks which tier still has room,
// puts that tier's forever-coupon on the Stripe session, and holds the spot
// while the checkout page is open (one hour). The spot becomes a claim when
// Stripe confirms the checkout, and is given back if the subscription ends
// before a single paid invoice (a trial that never converted). A spot that
// has been paid for is kept, even if they cancel later.
//
// The discount is on the subscription only. Top-ups always cost full price.
//
// State lives in the HQ account (tenant MAIN), collection "launch-offer".

const store = require("./store");
const tenant = require("./tenant");

const TIERS = [
  { id: "founding", percent: 50, slots: 10, coupon: "HL_FOUNDING_50_FOREVER", name: "Founding member — 50% off for life" },
  { id: "waitlist", percent: 30, slots: 30, coupon: "HL_WAITLIST_30_FOREVER", name: "Early member — 30% off for life" },
];
const HOLD_MS = 60 * 60 * 1000;

// Offer prices end in .99: A$99 at 50% off is A$49.99, not A$49.50. Rounded
// down to the dollar first, so the price never goes over the advertised percent
// by more than 99 cents.
function offerPrice(full, percent) {
  return Math.floor(Number(full) * (100 - percent) / 100) + 0.99;
}
// One forever-coupon per tier per plan, worth exactly the gap to the .99 price,
// so what Stripe charges is what the website shows, to the cent.
function couponFor(t, planId) { return `${t.coupon}_${String(planId).toUpperCase()}`; }

const COL = "launch-offer";
function read() {
  return tenant.run(tenant.MAIN, () => {
    const d = store.getCol(COL, null);
    const out = d && Array.isArray(d.claims) ? d : { claims: [], pending: [] };
    if (!Array.isArray(out.reservations)) out.reservations = [];
    numberAll(out);
    return out;
  });
}
// Every applicant gets a client number, HL-001 upwards, in the order they
// claimed. Numbers are never reused, even if someone is removed.
function clientNo(n) { return "HL-" + String(n).padStart(3, "0"); }
function numberAll(d) {
  d.nextClient = Math.max(Number(d.nextClient) || 1, 1);
  d.reservations.slice().sort((a, b) => (a.at < b.at ? -1 : 1)).forEach((r) => {
    if (!r.clientNo) r.clientNo = clientNo(d.nextClient++);
  });
  const top = d.reservations.reduce((m, r) => Math.max(m, Number(String(r.clientNo || "").replace(/\D/g, "")) || 0), 0);
  if (d.nextClient <= top) d.nextClient = top + 1;
}

// What they can tick on the claim form.
const NEEDS = ["Social media", "Leads & sales", "Bookings", "Customer support", "Website", "Automations"];
const STATUSES = ["new", "contacted", "approved", "onboarded", "declined"];

function cleanDetails(x) {
  x = x || {};
  const out = {};
  if (x.company != null) out.company = String(x.company).trim().slice(0, 120);
  if (x.description != null) out.description = String(x.description).trim().slice(0, 600);
  if (x.website != null) out.website = String(x.website).trim().slice(0, 200);
  if (x.phone != null) out.phone = String(x.phone).trim().slice(0, 40);
  if (Array.isArray(x.needs)) out.needs = x.needs.filter((n) => NEEDS.includes(n));
  if (x.extra != null) out.extra = String(x.extra).trim().slice(0, 800);
  return out;
}

function save(d) { tenant.run(tenant.MAIN, () => store.saveCol(COL, d)); }

function live(d, at = Date.now()) {
  d.pending = (d.pending || []).filter((p) => new Date(p.expiresAt).getTime() > at);
  return d;
}

function used(d, tierId) {
  return d.claims.filter((c) => c.tier === tierId && !c.released).length +
    d.pending.filter((p) => p.tier === tierId).length +
    (d.reservations || []).filter((r) => r.tier === tierId && !r.released).length;
}

/** The tier a new customer gets right now, or null once all 40 are gone. */
function current(at = Date.now()) {
  const d = live(read(), at);
  for (const t of TIERS) {
    const left = t.slots - used(d, t.id);
    if (left > 0) return { tier: t.id, percent: t.percent, spotsLeft: left, slots: t.slots, coupon: t.coupon, name: t.name };
  }
  return null;
}

/** What the website shows: the live offer and how many spots are left. */
function publicStatus() {
  const c = current();
  const d = live(read());
  const catalog = require("./credits/catalog");
  const prices = {};
  if (c) catalog.PLAN_IDS.forEach((id) => { prices[id] = offerPrice(catalog.PLANS[id].priceAUD, c.percent); });
  return {
    offer: c ? { tier: c.tier, percent: c.percent, spotsLeft: c.spotsLeft, slots: c.slots, forLife: true, prices } : null,
    claimed: TIERS.reduce((n, t) => n + d.claims.filter((x) => x.tier === t.id && !x.released).length, 0),
  };
}

// One checkout at a time picks its tier, so two people can't both take the
// tenth founding spot.
let chain = Promise.resolve();
function exclusive(fn) {
  const next = chain.then(fn, fn);
  chain = next.catch(() => {});
  return next;
}

/** Make sure the tier's forever-coupon for this plan exists in Stripe. */
async function ensureCoupon(stripe, t, planId, fullAUD) {
  const id = couponFor(t, planId);
  try {
    await stripe.call(`/coupons/${encodeURIComponent(id)}`, { method: "GET" });
    return id;
  } catch (e) {
    if (!/404|No such coupon/i.test(String(e.message))) throw e;
  }
  const offCents = Math.round((Number(fullAUD) - offerPrice(fullAUD, t.percent)) * 100);
  await stripe.call("/coupons", { method: "POST", body: {
    id, amount_off: String(offCents), currency: "aud", duration: "forever", name: t.name,
    "metadata[launch_offer]": t.id, "metadata[plan]": planId,
  } });
  return id;
}

/**
 * Pick the tier, put its coupon on the checkout body, create the session and
 * hold the spot — all inside one lock. createSession(body) returns the session.
 */
function withOffer(stripe, body, createSession, { planId, priceAUD } = {}) {
  return exclusive(async () => {
    const c = current();
    if (c) {
      const t = TIERS.find((x) => x.id === c.tier);
      body["discounts[0][coupon]"] = await ensureCoupon(stripe, t, planId, priceAUD);
      body["metadata[launch_offer]"] = t.id;
      body["subscription_data[metadata][launch_offer]"] = t.id;
      body.expires_at = String(Math.floor((Date.now() + HOLD_MS) / 1000));
    }
    const session = await createSession(body);
    if (c && session && session.id) {
      const d = live(read());
      d.pending.push({ sessionId: session.id, tier: c.tier, expiresAt: new Date(Date.now() + HOLD_MS).toISOString() });
      save(d);
    }
    return { session, offer: c };
  });
}

/** Stripe confirmed the checkout: the held spot becomes theirs. */
function claim(session) {
  const tier = session && session.metadata && session.metadata.launch_offer;
  if (!TIERS.some((t) => t.id === tier)) return null;
  const d = read();
  d.pending = (d.pending || []).filter((p) => p.sessionId !== session.id);
  if (d.claims.some((c) => c.sessionId === session.id)) { save(d); return { duplicate: true }; }
  const customerId = typeof session.customer === "string" ? session.customer : (session.customer && session.customer.id) || null;
  const email = (session.customer_details && session.customer_details.email) || session.customer_email || null;
  const entry = { tier, sessionId: session.id, customerId, email, at: new Date().toISOString(), paidAt: null, released: false };
  d.claims.push(entry);
  save(d);
  return entry;
}

/** The launch-discount claim this customer holds, if any (matched on Stripe customer or email). */
function memberOf({ customerId, email } = {}) {
  const em = String(email || "").toLowerCase();
  if (!customerId && !em) return null;
  const d = read();
  return (d.claims || []).find((c) => !c.released &&
    ((customerId && c.customerId === customerId) || (em && String(c.email || "").toLowerCase() === em))) || null;
}

/** A real payment landed: this spot is kept for good. */
function markPaid(customerId) {
  if (!customerId) return;
  const d = read();
  let changed = false;
  d.claims.forEach((c) => { if (c.customerId === customerId && !c.paidAt && !c.released) { c.paidAt = new Date().toISOString(); changed = true; } });
  if (changed) save(d);
}

/** The subscription ended before they ever paid: give the spot back. */
function releaseIfUnpaid(customerId) {
  if (!customerId) return false;
  const d = read();
  let changed = false;
  d.claims.forEach((c) => { if (c.customerId === customerId && !c.paidAt && !c.released) { c.released = new Date().toISOString(); changed = true; } });
  if (changed) save(d);
  return changed;
}

/**
 * Before sales open: the coming-soon page lets people put their name on a
 * spot. A reservation takes a spot in whichever tier has room, exactly like a
 * held checkout, so the counter on the page is honest. One per email.
 * The form asks for everything up front (business, what they do, phone,
 * website, what they need), and every applicant gets a client number.
 * Returns { ok, tier, percent, spotsLeft, clientNo, already, filled } or { ok:false, full:true }.
 */
function reserve({ name, email, business, details }) {
  return exclusive(async () => {
    const key = String(email || "").trim().toLowerCase();
    const d = live(read());
    const det = cleanDetails(Object.assign({ company: business }, details || {}));
    const had = d.reservations.find((r) => r.email === key && !r.released);
    if (had) {
      // email was verified to get here, so this browser may see the spot again
      if (!had.viewKey) { had.viewKey = newKey(); save(d); }
      const t = TIERS.find((x) => x.id === had.tier);
      const base = { ok: true, already: true, tier: had.tier, percent: t ? t.percent : null, spotsLeft: t ? t.slots - used(d, t.id) : 0, clientNo: had.clientNo, viewKey: had.viewKey };
      // Claimed before the form asked for everything: this fills it in, once.
      // After that a repeat claim can't rewrite someone's details.
      if (!(had.details && had.details.description) && det.description) {
        had.details = Object.assign(had.details || {}, det);
        had.detailsAt = new Date().toISOString();
        save(d);
        return { ...base, filled: true, detailsDone: true };
      }
      if (had.details && had.details.description) return { ...base, detailsDone: true };
      if (!had.token) { had.token = require("crypto").randomBytes(18).toString("base64url"); save(d); }
      return { ...base, token: had.token };
    }
    const c = current();
    if (!c) return { ok: false, full: true };
    const token = require("crypto").randomBytes(18).toString("base64url");
    const viewKey = newKey();
    const no = clientNo(d.nextClient++);
    d.reservations.push({ clientNo: no, tier: c.tier, email: key, name: String(name || "").slice(0, 80), business: det.company || "",
      details: det, detailsAt: det.description ? new Date().toISOString() : undefined, status: "new",
      token, viewKey, at: new Date().toISOString(), released: false });
    save(d);
    return { ok: true, tier: c.tier, percent: c.percent, spotsLeft: c.spotsLeft - 1, token, viewKey, clientNo: no, detailsDone: !!det.description };
  });
}

/* HQ: everyone who has applied, newest first, with what they told us. */
function applicants() {
  const d = read();
  return d.reservations.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).map((r) => {
    const t = TIERS.find((x) => x.id === r.tier);
    return {
      clientNo: r.clientNo, name: r.name, email: r.email, at: r.at, tier: r.tier, percent: t ? t.percent : null,
      status: r.released ? "removed" : (r.status || "new"), released: !!r.released,
      details: Object.assign({}, r.details || {}, { leadId: undefined }), notes: r.notes || [],
      welcomedAt: r.welcomedAt || null, acceptedEmailAt: r.acceptedEmailAt || null, onboardedAt: r.onboardedAt || null,
    };
  });
}

/* HQ: move an applicant along, or leave a note. */
function getApplicant(no) {
  return read().reservations.find((x) => x.clientNo === no) || null;
}

function updateApplicant(no, { status, note, acceptedEmailAt, welcomedAt, onboardedAt } = {}) {
  return exclusive(async () => {
    const d = read();
    const r = d.reservations.find((x) => x.clientNo === no);
    if (!r) return null;
    if (status !== undefined) {
      if (!STATUSES.includes(status)) throw new Error("Status must be one of: " + STATUSES.join(", ") + ".");
      r.status = status; r.statusAt = new Date().toISOString();
    }
    if (acceptedEmailAt) r.acceptedEmailAt = acceptedEmailAt;
    if (welcomedAt) r.welcomedAt = welcomedAt;
    if (onboardedAt) r.onboardedAt = onboardedAt;
    if (note) r.notes = (r.notes || []).concat([{ at: new Date().toISOString(), text: String(note).trim().slice(0, 1000) }]);
    save(d);
    return r;
  });
}

/* HQ: take someone off the list. Their spot goes back to the next person;
   their client number is never given to anyone else. */
function removeApplicant(no) {
  return exclusive(async () => {
    const d = read();
    const r = d.reservations.find((x) => x.clientNo === no && !x.released);
    if (!r) return false;
    r.released = new Date().toISOString();
    save(d);
    return true;
  });
}

/* After claiming, the page asks about their business. Only the browser that
   made the claim holds the token, so nobody can rewrite someone else's. */
const DETAIL_FIELDS = { description: 600, website: 200, company: 120, category: 60, extra: 800, leadId: 60, phone: 40 };
function newKey() { return require("crypto").randomBytes(24).toString("base64url"); }

/* A claimed spot, looked up by the key the claiming browser keeps. Read only:
   it lets the coming-soon page show "your spot is saved" after a refresh and
   lets the website robot answer "did I get my spot?" truthfully. */
function spotByKey(k) {
  const key = String(k || "");
  if (key.length < 24) return null;
  const r = read().reservations.find((x) => x.viewKey && x.viewKey === key);
  if (!r) return null;
  if (r.released) return { released: true, clientNo: r.clientNo };
  const t = TIERS.find((x) => x.id === r.tier);
  return { clientNo: r.clientNo, percent: t ? t.percent : null, first: String(r.name || "").split(" ")[0], email: r.email,
    business: r.business || (r.details && r.details.company) || "", detailsDone: !!(r.details && r.details.description), at: r.at };
}

function addDetails(token, details) {
  const t = String(token || "");
  if (t.length < 20) return null;
  const d = read();
  const r = d.reservations.find((x) => x.token && x.token === t && !x.released);
  if (!r) return null;
  r.details = r.details || {};
  for (const k of Object.keys(DETAIL_FIELDS)) {
    if (details && details[k] != null) r.details[k] = String(details[k]).trim().slice(0, DETAIL_FIELDS[k]);
  }
  r.detailsAt = new Date().toISOString();
  save(d);
  return r;
}

module.exports = {
  memberOf, spotByKey, getApplicant, reserve, addDetails, applicants, updateApplicant, removeApplicant, NEEDS, STATUSES, TIERS, offerPrice, couponFor, current, publicStatus, withOffer, claim, markPaid, releaseIfUnpaid, ensureCoupon };
