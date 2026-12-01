const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

// HARPERLINKS_DATA_DIR, not DATA_DIR — the store reads the former, so the
// wrong name here silently points the test at the real data directory.
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-billing-"));

const billing = require("../src/billing");
const catalog = require("../src/credits/catalog");

// What a purchase costs is the thing most likely to drift away from the
// catalog, because it is the one number stated in three places: the website,
// the dashboard and Stripe.
test("a top-up costs what the catalog says, before any discount", () => {
  assert.equal(billing.amountCents("topup", "small", "starter"), 1500);
  assert.equal(billing.amountCents("topup", "medium", "starter"), 5900);
  assert.equal(billing.amountCents("topup", "large", "starter"), 14900);
});

test("Business and Enterprise get their standing discount", () => {
  // 10% off and 20% off, which a flat payment link could never do.
  assert.equal(billing.amountCents("topup", "large", "business"), 13410);
  assert.equal(billing.amountCents("topup", "large", "enterprise"), 11920);
  assert.ok(billing.amountCents("topup", "large", "business")
    < billing.amountCents("topup", "large", "starter"));
});

test("Launch Packs and add-ons are not discounted by plan", () => {
  for (const plan of catalog.PLAN_IDS) {
    assert.equal(billing.amountCents("launch_pack", "business", plan), 69900);
    assert.equal(billing.amountCents("addon", "website_rebuild", plan), 34900);
  }
});

test("every pack in the catalog can be priced and named", () => {
  const kinds = [
    ["topup", Object.keys(catalog.TOPUP_PACKS)],
    ["launch_pack", Object.keys(catalog.LAUNCH_PACKS)],
    ["addon", Object.keys(catalog.ADDONS)],
  ];
  for (const [kind, ids] of kinds) {
    for (const id of ids) {
      assert.ok(billing.describe(kind, id), `${kind}/${id} has no name`);
      assert.notEqual(billing.amountCents(kind, id, "starter"), null, `${kind}/${id} has no price`);
    }
  }
});

test("a made-up pack is refused rather than charged zero", async () => {
  const out = await billing.checkout({ kind: "topup", packId: "enormous", user: { plan: "starter" }, origin: "https://x" });
  assert.equal(out.ok, false);
  assert.match(out.error, /enormous/);
});

test("an unknown purchase type is refused", async () => {
  const out = await billing.checkout({ kind: "donation", packId: "small", user: {}, origin: "https://x" });
  assert.equal(out.ok, false);
  assert.match(out.error, /Unknown/);
});

test("the Enterprise Launch Pack is free, so it never reaches Stripe", async () => {
  assert.equal(catalog.LAUNCH_PACKS.enterprise.priceAUD, 0);
  const out = await billing.checkout({ kind: "launch_pack", packId: "enterprise", user: { plan: "enterprise" }, origin: "https://x" });
  assert.equal(out.ok, false);
  assert.match(out.error, /included/);
});

test("without Stripe connected it says so instead of failing silently", async () => {
  const out = await billing.checkout({ kind: "topup", packId: "small", user: { plan: "starter" }, origin: "https://x" });
  // No Stripe credentials in a test data dir, so this is the path a customer
  // hits before Connections is filled in.
  assert.equal(out.ok, false);
  assert.match(out.error, /Stripe/);
});

test("the buy list carries the discount the plan actually gets", () => {
  const starter = billing.catalogFor("starter");
  const business = billing.catalogFor("business");
  assert.equal(starter.discount, 0);
  assert.equal(business.discount, 0.1);
  const big = business.topups.find((t) => t.id === "large");
  assert.equal(big.priceAUD, 134.1);
  assert.equal(big.saved, 14.9);
  // Enterprise's free Launch Pack is not something to put a Buy button on.
  assert.ok(!business.packs.some((p) => p.id === "enterprise"));
});

// The bug this guards: src/stripe.js kept `call` private, so every buy
// button answered "stripe.call is not a function". The other tests could not
// see it — with no credentials in a test data dir they returned at the
// is-it-configured guard and never reached the call. This one stubs past
// both, which is the only way to test the wiring without creating a real
// Checkout Session in a live Stripe account.
test("a configured Stripe actually gets called, with the right metadata", async () => {
  const stripe = require("../src/stripe");
  const realCall = stripe.call;
  const realConfigured = stripe.isConfigured;
  let seen = null;
  stripe.isConfigured = () => true;
  stripe.call = async (path, opts) => {
    seen = { path, body: opts.body, method: opts.method };
    return { id: "cs_test_1", url: "https://checkout.stripe.com/c/pay/cs_test_1" };
  };
  try {
    const out = await billing.checkout({
      kind: "topup", packId: "large",
      user: { plan: "business", email: "buyer@example.com", stripeCustomerId: "cus_X" },
      origin: "https://dash.example.com/",
    });
    assert.equal(out.ok, true, out.error);
    assert.match(out.url, /checkout\.stripe\.com/);
    assert.equal(seen.path, "/checkout/sessions");
    assert.equal(seen.method, "POST");
    // The two strings the webhook reads to turn money into credits.
    assert.equal(seen.body["metadata[credit_kind]"], "topup");
    assert.equal(seen.body["metadata[pack_id]"], "large");
    // Business pays 10% less — A$149 becomes A$134.10.
    assert.equal(seen.body["line_items[0][price_data][unit_amount]"], "13410");
    assert.equal(seen.body["line_items[0][price_data][tax_behavior]"], "inclusive");
    // Managed Payments rejects a line item without a tax code. Live Stripe
    // answered "the product tax code is missing" to every purchase until
    // this was set, and no unit test could have seen it.
    assert.equal(seen.body["line_items[0][price_data][product_data][tax_code]"], "txcd_10103001");
    // Attached to the customer we already have, so the webhook can match it.
    assert.equal(seen.body.customer, "cus_X");
    // No trailing double slash in the return URLs.
    assert.ok(!/[^:]\/\//.test(seen.body.success_url.replace("https://", "")), seen.body.success_url);
  } finally {
    stripe.call = realCall;
    stripe.isConfigured = realConfigured;
  }
});

// Buying a plan from the website. The website sold four plans while Stripe
// had three products, so Starter — the entry price — could not be bought at
// all. Pricing it from the catalog is what fixes that permanently.
test("a plan is priced from the catalog, not from the request", async () => {
  const stripe = require("../src/stripe");
  const realCall = stripe.call, realCfg = stripe.isConfigured;
  let seen = null;
  stripe.isConfigured = () => true;
  stripe.call = async (p, o) => { seen = o.body; return { id: "cs_1", url: "https://checkout.stripe.com/x" }; };
  try {
    const out = await billing.checkoutPlan({ planId: "starter", origin: "https://harperlinks.com" });
    assert.equal(out.ok, true, out.error);
    assert.equal(out.amountAUD, 99);
    assert.equal(seen["line_items[0][price_data][unit_amount]"], "9900");
    assert.equal(seen.mode, "subscription");
    assert.equal(seen["line_items[0][price_data][recurring][interval]"], "month");
    assert.equal(seen["subscription_data[trial_period_days]"], "7");
    // A $0 trial has no amount for the webhook to map, so the plan has to
    // ride along in metadata or the customer lands on the wrong one.
    assert.equal(seen["metadata[plan]"], "starter");
    assert.equal(seen["subscription_data[metadata][plan]"], "starter");
    assert.equal(seen["line_items[0][price_data][product_data][tax_code]"], "txcd_10103001");
  } finally { stripe.call = realCall; stripe.isConfigured = realCfg; }
});

test("every plan the website sells can be checked out", async () => {
  const stripe = require("../src/stripe");
  const realCall = stripe.call, realCfg = stripe.isConfigured;
  stripe.isConfigured = () => true;
  stripe.call = async () => ({ id: "cs_1", url: "https://checkout.stripe.com/x" });
  try {
    for (const id of catalog.PLAN_IDS) {
      const out = await billing.checkoutPlan({ planId: id, origin: "https://harperlinks.com" });
      assert.equal(out.ok, true, `${id}: ${out.error}`);
      assert.equal(out.amountAUD, catalog.PLANS[id].priceAUD);
    }
  } finally { stripe.call = realCall; stripe.isConfigured = realCfg; }
});

test("a made-up plan is refused", async () => {
  const out = await billing.checkoutPlan({ planId: "platinum", origin: "https://x" });
  assert.equal(out.ok, false);
  assert.match(out.error, /platinum/);
});
