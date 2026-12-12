// "HarperLinks builds your website" (Dec 12).
//
// A customer fills in the Website page (business, pages, style, add-ons, their
// chat bot, anything else) and pays. The request lands in HarperLinks HQ with
// a ready-to-paste build prompt (never shown to the customer). Stone makes a
// GitHub repo, pastes the prompt into Claude, deploys it, then pastes the repo
// and live link back into HQ and marks it delivered: the customer's Website
// page then shows their live site.
//
// Every request is stored once, in HQ's own account (MAIN), keyed by the
// customer's account id, so HQ sees them all and a customer only ever sees
// their own (and never the prompt).

const crypto = require("crypto");
const tenant = require("./tenant");
const store = require("./store");
const offer = require("./site-offer");

const COL = "siteRequests";
const STATUSES = ["awaiting_payment", "paid", "building", "delivered", "cancelled"];

const asMain = (fn) => tenant.run(tenant.MAIN, fn);
const all = () => asMain(() => store.getCol(COL) || []);
const saveAll = (rows) => asMain(() => store.saveCol(COL, rows));

const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
const list = (v, n, each) => (Array.isArray(v) ? v : []).map((x) => clip(x, each)).filter(Boolean).slice(0, n);

/** Everything the customer typed, kept to sane sizes. Unknown add-ons dropped. */
function cleanForm(b) {
  b = b || {};
  const pages = list(b.pages, 20, 40);
  return {
    business: {
      name: clip(b.business && b.business.name, 120),
      what: clip(b.business && b.business.what, 1200),
      audience: clip(b.business && b.business.audience, 400),
      location: clip(b.business && b.business.location, 160),
      phone: clip(b.business && b.business.phone, 40),
      email: clip(b.business && b.business.email, 160),
      address: clip(b.business && b.business.address, 240),
      hours: clip(b.business && b.business.hours, 240),
      currentSite: clip(b.business && b.business.currentSite, 300),
      domain: clip(b.business && b.business.domain, 120),
    },
    pages: pages.length ? pages : ["Home", "About", "Services", "Contact"],
    style: {
      vibe: clip(b.style && b.style.vibe, 60),
      colours: clip(b.style && b.style.colours, 200),
      examples: clip(b.style && b.style.examples, 600),
    },
    addons: list(b.addons, 20, 30).filter((id) => offer.addon(id)),
    requests: clip(b.requests, 3000),
  };
}

function missing(form) {
  const out = [];
  if (!form.business.name) out.push("your business name");
  if (form.business.what.length < 10) out.push("what your business does");
  if (!form.business.email && !form.business.phone) out.push("a phone or email for customers");
  return out;
}

/** The chat bot the customer picked (the Chat bubble character), with its embed code. */
function botFor(accountId, origin) {
  let look = {};
  try { look = tenant.run(accountId, () => require("./webchat").getLook()) || {}; } catch { /* default bot */ }
  const base = (require("./base-url").publicBaseUrl() || origin || "").replace(/\/+$/, "");
  return {
    name: look.name || "Riley",
    character: look.character || "robot",
    color: look.color || "#3E7BEA",
    greeting: look.greeting || "",
    embed: `<script src="${base}/widget.js" data-account="${accountId}" defer></script>`,
  };
}

/* Everything else HarperLinks already knows about the account: the business
   profile it learned from their site, the knowledge base the bots use (services
   and prices, hours, FAQs, staff, policies), brand colour and logo, photos and
   linked social accounts. Read at order time and again when paid. */
function accountSnapshot(accountId) {
  const out = {};
  try {
    tenant.run(accountId, () => {
      const p = store.getProfile() || {};
      const k = store.getKnowledge() || {};
      out.profile = {
        name: clip(p.name, 120), type: clip(p.businessType, 120), tagline: clip(p.tagline, 200),
        site: clip(p.sourceUrl, 300), location: clip(p.location, 200), audience: clip(p.audience, 400), tone: clip(p.tone, 200),
        email: clip(p.email, 160), phone: clip(p.phone, 40),
        services: list(p.services, 20, 200), keywords: list(p.keywords, 20, 60),
        photos: list(p.photos, 12, 400), logo: clip(p.brand && p.brand.logo, 400), colour: clip(p.brand && p.brand.color, 20),
      };
      out.kb = {
        description: clip(k.description, 2000), policies: clip(k.policies, 1500), locations: clip(k.locations, 600), voice: clip(k.brandVoice, 600),
        services: (Array.isArray(k.services) ? k.services : []).slice(0, 30).map((x) => typeof x === "string" ? clip(x, 160) : [clip(x.name, 120), clip(x.price, 40)].filter(Boolean).join(": ")).filter(Boolean),
        hours: Object.entries(k.hours && typeof k.hours === "object" ? k.hours : {}).slice(0, 10).map(([d, h]) => clip(d, 40) + ": " + clip(h, 80)),
        faqs: (Array.isArray(k.faqs) ? k.faqs : []).slice(0, 15).map((x) => ({ q: clip(x && x.q, 200), a: clip(x && x.a, 600) })).filter((x) => x.q && x.a),
        staff: (Array.isArray(k.staff) ? k.staff : []).slice(0, 15).map((x) => [clip(x && x.name, 80), clip(x && x.role, 80)].filter(Boolean).join(", ")).filter(Boolean),
      };
      const linked = store.getCol("linked-accounts", {}) || {};
      out.social = (linked.accounts || []).slice(0, 10).map((a) => [clip(a.platform, 30), clip(a.name || a.username || a.handle, 80)].filter(Boolean).join(": ")).filter(Boolean);
    });
  } catch { /* a brand-new account has nothing yet */ }
  return out;
}

function accountSection(a) {
  if (!a || !a.profile) return "";
  const p = a.profile, k = a.kb || {};
  const line = (n, v) => (v && (!Array.isArray(v) || v.length) ? `- ${n}: ${Array.isArray(v) ? v.join("; ") : v}\n` : "");
  let t = line("Business type", p.type) + line("Tagline", p.tagline) + line("Website we learned from", p.site) + line("Location", p.location) +
    line("Customers", p.audience) + line("Tone of voice", k.voice || p.tone) + line("Email on file", p.email) + line("Phone on file", p.phone) +
    line("Brand colour", p.colour) + line("Logo (download and use it)", p.logo) + line("Services", k.services && k.services.length ? k.services : p.services) +
    line("Opening hours", k.hours) + line("Staff", k.staff) + line("Locations", k.locations) + line("Keywords for SEO", p.keywords) + line("Social accounts (link them in the footer)", a.social);
  if (k.description) t += `- About them: ${k.description}\n`;
  if (k.policies) t += `- Policies: ${k.policies}\n`;
  if (p.photos && p.photos.length) t += `- Their photos (use these, not stock): ${p.photos.join(" , ")}\n`;
  if (k.faqs && k.faqs.length) t += "- FAQs (make an FAQ section from these):\n" + k.faqs.map((x) => `  - Q: ${x.q}\n    A: ${x.a}`).join("\n") + "\n";
  return t ? `\n## Everything else on their HarperLinks account (use it; the order form above wins if they differ)\n${t}` : "";
}

/* The build prompt: written out from everything they gave, for Stone to paste
   into Claude inside the new repo. Plain template on purpose: free, instant,
   and it can never leave a field out or invent one. */
function buildPrompt(r) {
  const f = r.form, b = f.business, q = r.quote;
  const addons = f.addons.map((id) => offer.addon(id)).filter(Boolean);
  const line = (k, v) => (v ? `- ${k}: ${v}\n` : "");
  return `You are building a production website for a HarperLinks customer, in this (empty) GitHub repo.

## The business
${line("Name", b.name)}${line("What they do", b.what)}${line("Who they sell to", b.audience)}${line("Location / area served", b.location)}${line("Phone", b.phone)}${line("Email", b.email)}${line("Address", b.address)}${line("Opening hours", b.hours)}${line("Their current website (read it for content, photos and tone)", b.currentSite)}${line("Domain they want", b.domain)}
${accountSection(r.account)}
## Pages (one each, linked in the top navigation)
${f.pages.map((p) => `- ${p}`).join("\n")}

## Look and feel
${line("Style", f.style.vibe)}${line("Colours", f.style.colours)}${line("Sites they like", f.style.examples)}${!f.style.vibe && !f.style.colours && !f.style.examples ? "- No preference given: clean, modern, plenty of white space, one accent colour that suits the business.\n" : ""}
## Add-ons they paid for
${addons.length ? addons.map((a) => `- ${a.name}: ${a.blurb}`).join("\n") : "- None"}

## Their extra requests (do all of these)
${f.requests || "- None"}

## Their chat bot (must be on every page)
They chose "${r.bot.name}" (character: ${r.bot.character}, colour ${r.bot.color}${r.bot.greeting ? `, greeting "${r.bot.greeting}"` : ""}). It is already set up in HarperLinks; just paste this exact tag right before </body> on every page, unchanged:

${r.bot.embed}

## How to build it
- A static site (HTML, CSS, a little vanilla JS), no build step, so it deploys anywhere (Netlify, Vercel, Railway, GitHub Pages).
- Mobile first. Fast. Accessible (alt text, labels, contrast, keyboard).
- Real content only: use what is above and on their current site. Never invent reviews, prices, awards or claims. Where something is missing, write a short neutral placeholder and list it in TODO.md.
- Contact form posts to a mailto: or a form service, with a clear success message.
- Proper <title>, meta description, Open Graph tags, favicon, sitemap.xml and robots.txt.
- README.md: what's here and how to deploy it.

## When you're done
Test every page at phone and desktop widths, check every link and the form, confirm the chat bot loads on every page, then commit everything to this repo.

(Order ${r.id} · ${q.lines.map((l) => l.name).join(", ")} · A$${q.totalAUD} paid)`;
}

/** What a customer may see of a request: everything except the prompt. */
function forCustomer(r) {
  if (!r) return null;
  const { buildPrompt: _hidden, stripeSessionId: _s, account: _a, ...rest } = r;
  return rest;
}

/** Their latest request (customer view). */
function mine(accountId) {
  return forCustomer(all().filter((r) => r.accountId === accountId && r.status !== "cancelled")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] || null);
}

/**
 * A customer sends their request. Saved as awaiting payment, then a Stripe
 * Checkout link for the server-worked-out total. In a local dev run without
 * real payments (HL_DEV_PAY=1, never on Railway), a dev pay link stands in.
 */
async function create({ user, body, origin }) {
  const form = cleanForm(body);
  const gaps = missing(form);
  if (gaps.length) return { ok: false, error: `Please add ${gaps.join(", ")}.` };

  const accountId = user.accountId;
  const q = offer.quote(form.pages, form.addons);
  const now = new Date().toISOString();
  // one open request at a time: a fresh send replaces an unpaid one
  const rows = all().filter((r) => !(r.accountId === accountId && r.status === "awaiting_payment"));
  const r = {
    id: "site_" + crypto.randomBytes(6).toString("hex"),
    accountId, email: user.email || form.business.email || "",
    status: "awaiting_payment", createdAt: now, updatedAt: now,
    form, quote: q, bot: botFor(accountId, origin), account: accountSnapshot(accountId),
    repoUrl: "", liveUrl: "", notes: "",
  };
  r.buildPrompt = buildPrompt(r);
  rows.unshift(r);
  saveAll(rows);

  const base = (origin || "").replace(/\/+$/, "");
  if (process.env.HL_DEV_PAY === "1" && !process.env.RAILWAY_ENVIRONMENT) {
    return { ok: true, id: r.id, url: `${base}/api/dev/site-pay/${r.id}`, totalAUD: q.totalAUD, dev: true };
  }
  const stripe = require("./stripe");
  if (!stripe.isConfigured()) return { ok: false, error: "Payments aren't switched on yet. Please contact HarperLinks." };
  const body2 = {
    mode: "payment",
    "metadata[site_request]": r.id,
    "metadata[account]": accountId,
    "automatic_tax[enabled]": "true",
    success_url: `${base}/#/website?paid=1`,
    cancel_url: `${base}/#/website?paid=0`,
  };
  q.lines.forEach((l, i) => {
    body2[`line_items[${i}][quantity]`] = "1";
    body2[`line_items[${i}][price_data][currency]`] = "aud";
    body2[`line_items[${i}][price_data][unit_amount]`] = String(Math.round(l.priceAUD * 100));
    body2[`line_items[${i}][price_data][tax_behavior]`] = "inclusive";
    body2[`line_items[${i}][price_data][product_data][name]`] = l.name;
    body2[`line_items[${i}][price_data][product_data][tax_code]`] = "txcd_10103001";
  });
  if (user.stripeCustomerId) body2.customer = user.stripeCustomerId;
  else if (user.email) body2.customer_email = user.email;
  try {
    const s = await stripe.call("/checkout/sessions", { method: "POST", body: body2 });
    if (!s || !s.url) return { ok: false, error: "Stripe didn't return a payment link. Please try again." };
    update(r.id, { stripeSessionId: s.id });
    return { ok: true, id: r.id, url: s.url, totalAUD: q.totalAUD };
  } catch (e) {
    console.warn(`[site-requests] checkout: ${e.message}`);
    return { ok: false, error: "Couldn't open the payment page just now. Please try again." };
  }
}

function update(id, patch) {
  const rows = all();
  const r = rows.find((x) => x.id === id);
  if (!r) return null;
  Object.assign(r, patch, { updatedAt: new Date().toISOString() });
  saveAll(rows);
  return r;
}

/** Money arrived (Stripe webhook, or the dev pay link). Idempotent. */
function markPaid(id, info) {
  const r = all().find((x) => x.id === id);
  if (!r) return { ok: false, reason: "no such request" };
  if (r.status !== "awaiting_payment") return { ok: true, already: true };
  const fresh = Object.assign({}, r, { account: accountSnapshot(r.accountId) });
  update(id, { status: "paid", paidAt: new Date().toISOString(), paidAUD: (info && info.paidAUD) || r.quote.totalAUD, account: fresh.account, buildPrompt: buildPrompt(fresh) });
  try { tenant.run(r.accountId, () => store.saveCol("siteDraft", null)); } catch { /* draft is only a convenience */ }
  const name = r.form.business.name || r.accountId;
  asMain(() => store.logActivity("system", `New website order: ${name}, A$${r.quote.totalAUD}. The build prompt is in HQ → Website orders.`));
  try {
    require("./notify").sendToTeam(`New website order: ${name}`,
      `${name} paid A$${r.quote.totalAUD} for a website.\n\nOpen HarperLinks HQ → Website orders to copy the build prompt.`).catch(() => {});
  } catch { /* email is a nicety */ }
  return { ok: true };
}

/** Stripe's checkout.session.completed for a website order. */
function fromStripe(session) {
  const id = session && session.metadata && session.metadata.site_request;
  if (!id) return null;
  if (session.payment_status && session.payment_status !== "paid") return { ok: false, reason: "not paid yet" };
  return markPaid(id, { paidAUD: (session.amount_total || 0) / 100 });
}

/* Back from Stripe: ask Stripe directly whether their latest order is paid,
   so the order reaches HQ even if the webhook is late or not set up. */
async function confirm(accountId) {
  const r = all().filter((x) => x.accountId === accountId && x.status === "awaiting_payment" && x.stripeSessionId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  if (!r) return { ok: true, nothing: true };
  try {
    const s = await require("./stripe").call("/checkout/sessions/" + encodeURIComponent(r.stripeSessionId), { method: "GET" });
    if (s && s.payment_status === "paid") return markPaid(r.id, { paidAUD: (s.amount_total || 0) / 100 });
    return { ok: false, reason: "not paid yet" };
  } catch (e) {
    console.warn(`[site-requests] confirm: ${e.message}`);
    return { ok: false, reason: "couldn't reach Stripe" };
  }
}

/* ---- HQ ---- */
function hqList() {
  return all().filter((r) => r.status !== "awaiting_payment" || Date.now() - Date.parse(r.createdAt) < 7 * 864e5)
    .map((r) => {
      let accountName = "";
      try { accountName = tenant.run(r.accountId, () => (store.getProfile() || {}).name) || ""; } catch { /* unnamed */ }
      return Object.assign({}, r, { accountName });
    });
}

function hqUpdate(id, b) {
  b = b || {};
  const patch = {};
  if (b.status && STATUSES.includes(b.status)) patch.status = b.status;
  for (const k of ["repoUrl", "liveUrl"]) {
    if (b[k] == null) continue;
    const v = clip(b[k], 300);
    if (v && !/^https?:\/\/[^\s]+$/i.test(v)) return { ok: false, error: `${k === "repoUrl" ? "Repo" : "Live"} link must start with https://` };
    patch[k] = v;
  }
  if (b.notes != null) patch.notes = clip(b.notes, 2000);
  if (patch.status === "delivered") {
    const cur = all().find((x) => x.id === id) || {};
    if (!(patch.liveUrl || cur.liveUrl)) return { ok: false, error: "Add the live link before marking it delivered." };
    patch.deliveredAt = new Date().toISOString();
  }
  const r = update(id, patch);
  if (!r) return { ok: false, error: "No such order." };
  if (patch.status === "delivered") {
    try { tenant.run(r.accountId, () => store.logActivity("website", `Your new website is live: ${r.liveUrl}`)); } catch { /* the page shows it anyway */ }
  }
  return { ok: true, request: r };
}

module.exports = { create, confirm, accountSnapshot, mine, markPaid, fromStripe, hqList, hqUpdate, buildPrompt, cleanForm, forCustomer, STATUSES };
