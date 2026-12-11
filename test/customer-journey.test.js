const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-journey-"));
process.env.STRIPE_WEBHOOK_SECRET = "whsec_journey";

const hook = require("../src/stripe-hook");
const claims = require("../src/claims");
const auth = require("../src/auth");
const tenant = require("../src/tenant");
const employees = require("../src/employees");
const ledger = require("../src/credits/ledger");
const catalog = require("../src/credits/catalog");
const store = require("../src/store");

// The whole thing a customer actually does, in order. The unit tests each
// cover one link in this chain; this is the chain. It is here because every
// bug that has cost a real customer money lived in a join between two parts
// that were each fine on their own.
function deliver(evt) {
  const body = JSON.stringify(evt);
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac("sha256", process.env.STRIPE_WEBHOOK_SECRET)
    .update(`${ts}.${body}`).digest("hex");
  return hook.handle(body, `t=${ts},v1=${sig}`, process.env.STRIPE_WEBHOOK_SECRET);
}
const checkout = (id, email, amount, metadata, name) => deliver({
  type: "checkout.session.completed",
  data: { object: {
    id, customer: "cus_" + id, amount_total: amount, currency: "aud",
    customer_details: { email, name: name || email }, metadata: metadata || {},
  } },
});

async function signUp({ sessionId, email, amount, name, business }) {
  const r = await checkout(sessionId, email, amount, { business }, name);
  assert.equal(r.status, 200);
  const found = claims.find({ sessionId });
  assert.ok(found.ok, "a paid checkout must produce a claim link");
  const out = await claims.redeem({
    token: found.claim.token, sessionId, name, business,
    password: "a-real-password-123",
  });
  assert.ok(out.ok, out.reason);
  return auth.findByEmail(email);
}

test("a customer pays, claims the account, and lands on a working dashboard", async () => {
  const user = await signUp({
    sessionId: "cs_j1", email: "rosie@florist.example", amount: 49900,
    name: "Rosie Bloom", business: "Rosie's Florist",
  });
  assert.ok(user, "the account exists");
  assert.equal(user.plan, "business", "on the plan she paid for");

  await tenant.run(user.accountId, () => {
    const team = employees.getEmployees();
    const on = team.filter((e) => e.enabled);
    assert.ok(on.length >= 5, `team should be working, got ${on.length} of ${team.length}`);
    assert.ok(on.every((e) => e.mode === "supervised"), "doing their jobs, asking only before critical actions");
    assert.equal(team.filter((e) => e.enabled && !e.ready).length, 0,
      "nothing switched on that cannot actually work");
    assert.equal(ledger.balance(), catalog.plan("business").monthlyCredits,
      "her month's credits are there on day one");
  });
});

test("she buys a top-up, and a retry does not double it", async () => {
  const user = auth.findByEmail("rosie@florist.example");
  const meta = { credit_kind: "topup", pack_id: "large", plan_at_purchase: "business" };
  await checkout("cs_j_topup", user.email, 13410, meta);
  const expected = catalog.plan("business").monthlyCredits + 15000;
  await tenant.run(user.accountId, () => assert.equal(ledger.balance(), expected));
  // Stripe retries deliveries. Twice the credits for one payment is the
  // expensive direction to get this wrong.
  await checkout("cs_j_topup", user.email, 13410, meta);
  await tenant.run(user.accountId, () => assert.equal(ledger.balance(), expected));
});

test("a Launch Pack grants its credits and raises work for the team", async () => {
  const user = auth.findByEmail("rosie@florist.example");
  await checkout("cs_j_pack", user.email, 69900, { credit_kind: "launch_pack", pack_id: "business" });
  await tenant.run(user.accountId, () => {
    assert.equal(ledger.balance(),
      catalog.plan("business").monthlyCredits + 15000 + catalog.LAUNCH_PACKS.business.credits);
  });
  tenant.run(tenant.MAIN, () => {
    const open = store.getCol("tasks").filter((t) => t.status === "open");
    assert.ok(open.some((t) => /Business Launch/.test(t.what)),
      "setup work somebody has to do must appear on the team's list");
  });
});

test("the next customer gets their own everything", async () => {
  const sam = await signUp({
    sessionId: "cs_j2", email: "sam@cafe.example", amount: 9900,
    name: "Sam", business: "Sam's Cafe",
  });
  const rosie = auth.findByEmail("rosie@florist.example");
  assert.notEqual(sam.accountId, rosie.accountId);
  await tenant.run(sam.accountId, () => {
    assert.equal(ledger.balance(), catalog.plan("starter").monthlyCredits,
      "Starter's allowance, not somebody else's");
  });
  await tenant.run(rosie.accountId, () => {
    assert.equal(ledger.balance(),
      catalog.plan("business").monthlyCredits + 15000 + catalog.LAUNCH_PACKS.business.credits,
      "and hers is untouched by his arriving");
  });
});
