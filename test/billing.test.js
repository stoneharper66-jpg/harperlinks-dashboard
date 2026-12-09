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

/* ---- paying has to be able to create an account on its own -----------------
   The whole money→account path used to hang on an email arriving. If it
   didn't, the card was charged and there was no way in and no record the
   buyer could reach. claims.js has always been able to open a claim from the
   Stripe session id — "no email needed at all" — and claim.html has always
   read ?session=. Nothing ever put the id on the URL, so that path was dead
   code for as long as it existed. These pin the wire that was missing. */

function withStripe(fn) {
  const stripe = require("../src/stripe");
  const realCall = stripe.call, realCfg = stripe.isConfigured;
  let seen = null;
  stripe.isConfigured = () => true;
  stripe.call = async (p, o) => { seen = o.body; return { id: "cs_live_1", url: "https://checkout.stripe.com/x" }; };
  return Promise.resolve(fn(() => seen)).finally(() => {
    stripe.call = realCall; stripe.isConfigured = realCfg;
  });
}

test("paying sends the buyer to the dashboard's claim page, not the marketing site", async () => {
  const before = process.env.PUBLIC_BASE_URL;
  process.env.PUBLIC_BASE_URL = "https://app.harperlinks.com";
  try {
    await withStripe(async (body) => {
      const out = await billing.checkoutPlan({ planId: "starter", origin: "https://harperlinks.com" });
      assert.equal(out.ok, true, out.error);
      const url = body().success_url;
      assert.ok(url.startsWith("https://app.harperlinks.com/claim.html"),
        `success_url must land on the dashboard's claim page, got ${url}`);
      // The old value. If this ever comes back, paying silently stops
      // creating accounts again and only the email path works.
      assert.ok(!/\?paid=1/.test(url), "success_url fell back to the do-nothing marketing page");
    });
  } finally {
    if (before === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = before;
  }
});

test("Stripe's session placeholder reaches the URL intact, not encoded", async () => {
  const before = process.env.PUBLIC_BASE_URL;
  process.env.PUBLIC_BASE_URL = "https://app.harperlinks.com";
  try {
    await withStripe(async (body) => {
      await billing.checkoutPlan({ planId: "professional", origin: "https://harperlinks.com" });
      const url = body().success_url;
      // Stripe substitutes this literally. Percent-encode the braces and it
      // arrives as the text "{CHECKOUT_SESSION_ID}" and the claim lookup
      // misses every time — which looks exactly like "the link is broken".
      assert.ok(url.includes("session={CHECKOUT_SESSION_ID}"),
        `placeholder must be literal, got ${url}`);
      assert.ok(!url.includes("%7B"), "braces were percent-encoded");
    });
  } finally {
    if (before === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = before;
  }
});

test("cancelling still goes back to the website's pricing, not the dashboard", async () => {
  const before = process.env.PUBLIC_BASE_URL;
  process.env.PUBLIC_BASE_URL = "https://app.harperlinks.com";
  try {
    await withStripe(async (body) => {
      await billing.checkoutPlan({ planId: "starter", origin: "https://harperlinks.com" });
      assert.equal(body().cancel_url, "https://harperlinks.com/#pricing");
    });
  } finally {
    if (before === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = before;
  }
});

test("with no public address configured it falls back instead of building a broken link", async () => {
  const base = process.env.PUBLIC_BASE_URL, rail = process.env.RAILWAY_PUBLIC_DOMAIN;
  delete process.env.PUBLIC_BASE_URL; delete process.env.RAILWAY_PUBLIC_DOMAIN;
  try {
    await withStripe(async (body) => {
      await billing.checkoutPlan({ planId: "starter", origin: "https://harperlinks.com" });
      // No dashboard address to send anyone to, so the email path is all
      // there is — better than a link with "null" in it.
      assert.equal(body().success_url, "https://harperlinks.com/?paid=1");
    });
  } finally {
    if (base !== undefined) process.env.PUBLIC_BASE_URL = base;
    if (rail !== undefined) process.env.RAILWAY_PUBLIC_DOMAIN = rail;
  }
});

test("the session id is still never handed back to the caller", async () => {
  const before = process.env.PUBLIC_BASE_URL;
  process.env.PUBLIC_BASE_URL = "https://app.harperlinks.com";
  try {
    await withStripe(async () => {
      const out = await billing.checkoutPlan({ planId: "starter", origin: "https://harperlinks.com" });
      // /api/claim treats a session id as proof of purchase AND identity.
      // Stripe may hand it to the person who paid; this endpoint may not
      // hand it to an anonymous caller.
      assert.equal(out.sessionId, undefined);
      assert.ok(!JSON.stringify(out).includes("cs_live_1"),
        "the checkout response leaked the session id");
    });
  } finally {
    if (before === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = before;
  }
});
