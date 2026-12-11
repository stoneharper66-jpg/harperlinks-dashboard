// The launch offer moves on by itself: 10 founding spots at 50% off for life,
// then 30 early spots at 30% off for life, then normal price for everyone.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-offer-"));

const offer = require("../src/launch-offer");

// A stand-in for Stripe: remembers coupons, hands out session ids.
function fakeStripe() {
  const coupons = new Map();
  let n = 0;
  return {
    coupons,
    async call(p, { method = "GET", body } = {}) {
      if (p.startsWith("/coupons/")) {
        const id = decodeURIComponent(p.slice(9));
        if (!coupons.has(id)) throw new Error("Stripe 404: No such coupon");
        return coupons.get(id);
      }
      if (p === "/coupons" && method === "POST") { coupons.set(body.id, body); return body; }
      throw new Error("unexpected " + p);
    },
    session: (b) => ({ id: `cs_${++n}`, url: "https://checkout.stripe.test/" + n, body: b }),
  };
}

async function signUp(stripe, i, { pay = true } = {}) {
  const body = { mode: "subscription" };
  const { session, offer: o } = await offer.withOffer(stripe, body, async (b) => stripe.session(b), { planId: "starter", priceAUD: 99 });
  const completed = { id: session.id, mode: "subscription", customer: `cus_${i}`,
    metadata: { launch_offer: body["metadata[launch_offer]"] }, customer_details: { email: `c${i}@x.test` } };
  offer.claim(completed);
  if (pay) offer.markPaid(`cus_${i}`);
  return { body, o };
}

test("first 10 get 50% for life, next 30 get 30%, then normal price", async () => {
  const stripe = fakeStripe();
  for (let i = 1; i <= 10; i++) {
    const { body } = await signUp(stripe, i);
    assert.equal(body["discounts[0][coupon]"], "HL_FOUNDING_50_FOREVER_STARTER", `customer ${i}`);
  }
  for (let i = 11; i <= 40; i++) {
    const { body } = await signUp(stripe, i);
    assert.equal(body["discounts[0][coupon]"], "HL_WAITLIST_30_FOREVER_STARTER", `customer ${i}`);
  }
  const { body, o } = await signUp(stripe, 41);
  assert.equal(o, null);
  assert.equal(body["discounts[0][coupon]"], undefined);
  assert.equal(offer.current(), null);
  assert.equal(offer.publicStatus().claimed, 40);

  // the coupons are made once, forever, and bring A$99 down to exactly A$49.99 / A$69.99
  const f = stripe.coupons.get("HL_FOUNDING_50_FOREVER_STARTER");
  assert.equal(f.duration, "forever");
  assert.equal(f.currency, "aud");
  assert.equal(f.amount_off, "4901");
  assert.equal(stripe.coupons.get("HL_WAITLIST_30_FOREVER_STARTER").amount_off, "2901");
});

test("offer prices end in .99", () => {
  assert.equal(offer.offerPrice(99, 50), 49.99);
  assert.equal(offer.offerPrice(249, 50), 124.99);
  assert.equal(offer.offerPrice(499, 50), 249.99);
  assert.equal(offer.offerPrice(499, 30), 349.99);
});

test("a trial that never paid gives its spot back; a paid one keeps it", () => {
  // customer 3 paid, so cancelling keeps their founding spot taken
  assert.equal(offer.releaseIfUnpaid("cus_3"), false);
  assert.equal(offer.current(), null);
});

test("an open checkout holds a spot, and the hold runs out after an hour", async () => {
  process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-offer2-"));
  // fresh module state on a fresh data dir
  delete require.cache[require.resolve("../src/launch-offer")];
  delete require.cache[require.resolve("../src/store")];
  delete require.cache[require.resolve("../src/tenant")];
  const fresh = require("../src/launch-offer");
  const stripe = fakeStripe();
  for (let i = 0; i < 10; i++) await fresh.withOffer(stripe, {}, async (b) => stripe.session(b));
  // all ten founding spots are held by open checkouts, so the next is early-tier
  assert.equal(fresh.current().tier, "waitlist");
  // an hour later the unfinished checkouts have expired and the spots are back
  assert.equal(fresh.current(Date.now() + 61 * 60 * 1000).tier, "founding");
});

test("an unpaid trial that cancels frees the founding spot", async () => {
  delete require.cache[require.resolve("../src/launch-offer")];
  process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-offer3-"));
  delete require.cache[require.resolve("../src/store")];
  delete require.cache[require.resolve("../src/tenant")];
  const fresh = require("../src/launch-offer");
  const stripe = fakeStripe();
  const body = {};
  const { session } = await fresh.withOffer(stripe, body, async (b) => stripe.session(b));
  fresh.claim({ id: session.id, mode: "subscription", customer: "cus_t", metadata: { launch_offer: "founding" } });
  assert.equal(fresh.current().spotsLeft, 9);
  assert.equal(fresh.releaseIfUnpaid("cus_t"), true);
  assert.equal(fresh.current().spotsLeft, 10);
});
