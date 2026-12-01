// A cancellation has to land somewhere.
//
// customer.subscription.deleted arrives from Stripe carrying a customer id
// and nothing else — no email, because the subscription object has none. The
// handler looked the account up with accountForCustomer(sub.customer), whose
// only id-based branch matched `u.stripeCustomerId`... a field that nothing
// in the codebase ever wrote. So it matched nobody, every time: a customer
// could cancel and the dashboard would go on showing them as an active
// subscriber, with their plan and credits intact, forever.
//
// Two halves to the fix, and both are tested here: the id is recorded on the
// account when a paid claim is redeemed, and the lookup prefers that id over
// the email somebody typed into a checkout form.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

// HARPERLINKS_DATA_DIR, not DATA_DIR.
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-cancel-"));
const SECRET = "whsec_cancel";

const hook = require("../src/stripe-hook");
const claims = require("../src/claims");
const auth = require("../src/auth");
const tenant = require("../src/tenant");
const store = require("../src/store");
const ledger = require("../src/credits/ledger");
const catalog = require("../src/credits/catalog");

function deliver(type, object) {
  const body = JSON.stringify({ type, data: { object } });
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", SECRET).update(`${ts}.${body}`).digest("hex");
  return hook.handle(body, `t=${ts},v1=${sig}`, SECRET);
}

/** Pay, then claim — the only way a real account comes into being. */
async function signUp({ sessionId, customerId, email, amount, business }) {
  const r = await deliver("checkout.session.completed", {
    id: sessionId, customer: customerId, amount_total: amount, currency: "aud",
    customer_details: { email, name: business }, metadata: { business },
  });
  assert.equal(r.status, 200);
  const out = await claims.redeem({ sessionId, business, password: "a-real-password-123" });
  assert.ok(out.ok, out.reason);
  return auth.findByEmail(email);
}

test("claiming a paid account records which Stripe customer paid", async () => {
  const user = await signUp({
    sessionId: "cs_c1", customerId: "cus_rosie", amount: 49900,
    email: "rosie@florist.example", business: "Rosie's Florist",
  });
  assert.equal(user.stripeCustomerId, "cus_rosie",
    "without this every later billing event has no way back to the account");
  // ...and it isn't handed to the browser. It's a billing join key, not
  // anything the dashboard needs.
  assert.equal(auth.publicUser(user).stripeCustomerId, undefined);
});

test("a cancellation from Stripe is actually recorded against the account", async () => {
  const before = auth.findByEmail("rosie@florist.example");
  assert.equal(before.planStatus, "active", "she bought outright, not a trial");

  const r = await deliver("customer.subscription.deleted", {
    id: "sub_rosie", customer: "cus_rosie", status: "canceled",
    // Deliberately no email — this is the whole shape of the real event.
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.cancelled, true, "the webhook must say it found somebody");

  const after = auth.findByEmail("rosie@florist.example");
  assert.equal(after.planStatus, "cancelled");
  assert.equal(after.plan, "business", "what she had is still on the record");

  const logged = tenant.run(tenant.MAIN, () => store.getActivity())
    .some((a) => /Subscription cancelled: rosie@florist\.example/.test(a.message || ""));
  assert.ok(logged, "a cancellation the team can't see is a cancellation nobody acts on");
});

test("a cancellation for a customer we don't know touches nobody", async () => {
  const r = await deliver("customer.subscription.deleted", {
    id: "sub_nobody", customer: "cus_never_seen", status: "canceled",
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.cancelled, false);
  assert.equal(auth.findByEmail("rosie@florist.example").planStatus, "cancelled",
    "and definitely not somebody else");
});

test("the Stripe customer id beats an email, because the id is the one we wrote", async () => {
  const victim = await signUp({
    sessionId: "cs_c2", customerId: "cus_victim", amount: 9900,
    email: "owner@victim.example", business: "Victim Trading",
  });
  const buyer = await signUp({
    sessionId: "cs_c3", customerId: "cus_buyer", amount: 9900,
    email: "buyer@example.com", business: "Buyer Co",
  });

  const startVictim = await tenant.run(victim.accountId, () => ledger.balance());
  const startBuyer = await tenant.run(buyer.accountId, () => ledger.balance());

  // An invoice that carries the buyer's real customer id and the victim's
  // address in the email field — which is what you get when a checkout form
  // was filled in with somebody else's email. Email-first matching sent the
  // money's effects to the wrong account.
  const r = await deliver("invoice.paid", {
    id: "in_mismatch", customer: "cus_buyer", amount_paid: 9900,
    customer_email: "owner@victim.example",
    period_start: Math.floor(Date.now() / 1000),
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.result.accountId, buyer.accountId,
    "the account that pays is the account that gets the credits");

  const monthly = catalog.plan("starter").monthlyCredits;
  assert.equal(await tenant.run(buyer.accountId, () => ledger.balance()), startBuyer + monthly);
  assert.equal(await tenant.run(victim.accountId, () => ledger.balance()), startVictim,
    "the victim's balance must not move for somebody else's invoice");
});

test("an account claimed before we recorded ids can still be found by email", async () => {
  // There is no stripeCustomerId on an account made by hand, and the email
  // fallback is the only thing that can match it. Dropping it would have made
  // white-glove accounts invisible to billing.
  const legacy = auth.createUser({
    email: "legacy@example.com", name: "Legacy", password: "sandbox-pass-123",
    role: "customer", accountId: "legacy-co",
  });
  auth.setPlan(legacy.id, { plan: "starter", planStatus: "active" });
  assert.equal(auth.findByEmail("legacy@example.com").stripeCustomerId, undefined);

  const r = await deliver("invoice.paid", {
    id: "in_legacy", customer: "cus_unknown_to_us", amount_paid: 9900,
    customer_email: "LEGACY@example.com",      // Stripe's casing is not ours
    period_start: Math.floor(Date.now() / 1000),
  });
  assert.equal(r.body.result.accountId, "legacy-co");
});
