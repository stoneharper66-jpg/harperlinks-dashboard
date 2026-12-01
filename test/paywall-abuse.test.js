const { test } = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-abuse-"));
const SECRET = "whsec_abuse";

const tenant = require("../src/tenant");
const auth = require("../src/auth");
const ledger = require("../src/credits/ledger");
const hook = require("../src/stripe-hook");
const claims = require("../src/claims");
const billing = require("../src/billing");
const catalog = require("../src/credits/catalog");

function evt(type, object) {
  return JSON.stringify({ type, data: { object } });
}
function deliver(body) {
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", SECRET).update(`${ts}.${body}`).digest("hex");
  return hook.handle(body, `t=${ts},v1=${sig}`, SECRET);
}

// ---------------------------------------------------------------------------
// The account takeover. An anonymous caller could pick the email a checkout
// was for and was handed the session id back; /api/claim takes a session id
// as proof of both purchase and identity, so paying $0 for a trial against
// somebody else's address created their account with your password.
// ---------------------------------------------------------------------------

test("a public checkout cannot be aimed at somebody else's email", async () => {
  const stripe = require("../src/stripe");
  const realCall = stripe.call, realCfg = stripe.isConfigured;
  let sent = null;
  stripe.isConfigured = () => true;
  stripe.call = async (_p, o) => { sent = o.body; return { id: "cs_x", url: "https://checkout.stripe.com/x" }; };
  try {
    const out = await billing.checkoutPlan({
      planId: "business", origin: "https://harperlinks.com",
      email: "owner@victim.example",            // what an attacker would send
    });
    assert.equal(out.ok, true);
    assert.equal(sent.customer_email, undefined,
      "Stripe must collect the email from whoever is holding the card");
  } finally { stripe.call = realCall; stripe.isConfigured = realCfg; }
});

test("a public checkout does not hand back the session id", async () => {
  const stripe = require("../src/stripe");
  const realCall = stripe.call, realCfg = stripe.isConfigured;
  stripe.isConfigured = () => true;
  stripe.call = async () => ({ id: "cs_secret", url: "https://checkout.stripe.com/x" });
  try {
    const out = await billing.checkoutPlan({ planId: "starter", origin: "https://harperlinks.com" });
    assert.equal(out.sessionId, undefined, "a session id is a bearer credential at /api/claim");
    assert.ok(!JSON.stringify(out).includes("cs_secret"));
  } finally { stripe.call = realCall; stripe.isConfigured = realCfg; }
});

test("one buyer's pending claim is not destroyed by another's purchase", async () => {
  // A real customer pays A$499 and has not clicked their emailed link yet.
  await deliver(evt("checkout.session.completed", {
    id: "cs_real", customer: "cus_real", amount_total: 49900, currency: "aud",
    customer_details: { email: "shared@example.test", name: "Real Buyer" },
  }));
  const real = claims.find({ sessionId: "cs_real" });
  assert.ok(real.ok, "the paying customer has a claim");

  // Somebody else starts a checkout against the same address.
  await deliver(evt("checkout.session.completed", {
    id: "cs_attacker", customer: "cus_attacker", amount_total: 9900, currency: "aud",
    customer_details: { email: "shared@example.test", name: "Someone Else" },
  }));

  const still = claims.find({ sessionId: "cs_real" });
  assert.ok(still.ok,
    "the paying customer's claim must survive — losing it means their money bought nothing");
  assert.equal(still.claim.plan, "business", "and must still be the plan they paid for");
});

// ---------------------------------------------------------------------------
// Free credits. A 7-day trial finalises a $0 invoice as paid.
// ---------------------------------------------------------------------------

test("a zero-amount invoice grants nothing", async () => {
  const email = "trial@example.test";
  auth.createUser({ email, name: "Trial", password: "a-real-password-1", role: "customer", accountId: "trialco" });
  auth.setPlan(auth.findByEmail(email).id, { plan: "business" });

  const before = await tenant.run("trialco", () => ledger.balance());
  const out = await deliver(evt("invoice.paid", {
    id: "in_trial", customer: "cus_trial", customer_email: email, amount_paid: 0, amount_due: 0,
  }));
  assert.equal(out.body.result.ok, false, out.body.result.reason);
  const after = await tenant.run("trialco", () => ledger.balance());
  assert.equal(after, before, "a trial starting is not money arriving");
});

test("repeating the trial does not repeat the credits", async () => {
  const email = "trial@example.test";
  const start = await tenant.run("trialco", () => ledger.balance());
  for (const id of ["in_t1", "in_t2", "in_t3"]) {
    await deliver(evt("invoice.paid", { id, customer: "cus_trial", customer_email: email, amount_paid: 0 }));
  }
  const end = await tenant.run("trialco", () => ledger.balance());
  assert.equal(end, start,
    "each new subscription makes a new invoice id, so idempotency alone cannot stop this");
});

test("a real invoice still grants", async () => {
  const email = "trial@example.test";
  const before = await tenant.run("trialco", () => ledger.balance());
  await deliver(evt("invoice.paid", {
    id: "in_real_money", customer: "cus_trial", customer_email: email, amount_paid: 49900,
  }));
  const after = await tenant.run("trialco", () => ledger.balance());
  assert.equal(after, before + catalog.plan("business").monthlyCredits);
});

test("an unsettled checkout grants nothing until it settles", async () => {
  const email = "trial@example.test";
  const before = await tenant.run("trialco", () => ledger.balance());
  const out = await deliver(evt("checkout.session.completed", {
    id: "cs_unpaid", customer: "cus_trial", amount_total: 14900, currency: "aud",
    payment_status: "unpaid",
    customer_details: { email },
    metadata: { credit_kind: "topup", pack_id: "large" },
  }));
  assert.equal(out.body.result.ok, false, "completed is not the same as paid");
  const after = await tenant.run("trialco", () => ledger.balance());
  assert.equal(after, before, "a debit that has not cleared must not hand out credits");
});
