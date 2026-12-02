// Setting a customer up by hand, which is how the first one actually arrives.
//
// The paid journey has test/customer-journey.test.js. This is the other door:
// a seminar sale, where HQ makes the account itself. That door was in worse
// shape than the paid one, because nothing exercised it.
//
// What was wrong:
//   - the plan was never written to the record. POST /api/accounts read
//     `user.plan` off a record created a line earlier that had no plan, got
//     the catalog default back from publicUser, used it to size the credit
//     grant and then threw it away. So every hand-made customer was stored
//     with no plan at all, whatever they paid for.
//   - HQ had no way to say which plan they bought.
//   - HQ's own plan list was hand-written and had three of the four plans in
//     it. Starter was missing, and the missing-plan fallback said
//     "Professional · A$249" — so a Starter customer read as Professional on
//     the one page the team checks.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-first-"));

const auth = require("../src/auth");
const tenant = require("../src/tenant");
const store = require("../src/store");
const ledger = require("../src/credits/ledger");
const employees = require("../src/employees");
const catalog = require("../src/credits/catalog");
const preflight = require("../src/preflight");

// What server.js's POST /api/accounts does, as a function, so the behaviour
// can be tested without standing a server up.
async function createByHand({ business, name, email, password, plan }) {
  const slug = String(business || name || "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
  const planId = catalog.PLAN_IDS.includes(plan) ? plan : catalog.DEFAULT_PLAN;
  const user = auth.createUser({ name, email, password, role: "customer", accountId: slug });
  const saved = auth.setPlan(user.id, { plan: planId, planStatus: "active" });
  await tenant.run(slug, () => ledger.grantWelcomeCredits({ planId, accountId: slug }));
  tenant.run(slug, () => employees.activateSafeDefaults());
  return saved;
}

test("the plan they bought is written onto the record, not just used and dropped", async () => {
  const u = await createByHand({
    business: "Rosie's Florist", name: "Rosie", email: "rosie@hand.example",
    password: "a-real-password-123", plan: "business",
  });
  assert.equal(u.plan, "business");
  // The stored record, not the view of it — publicUser papers over a missing
  // plan with the catalog default, which is exactly how this hid for so long.
  const raw = auth.getUsers().find((x) => x.email === "rosie@hand.example");
  assert.equal(raw.plan, "business", "a plan the UI invents on read is not a plan");
  assert.equal(raw.planStatus, "active", "HQ makes this account because they paid — not a trial");
});

test("they get the month of credits for the plan they actually bought", async () => {
  const acct = auth.findByEmail("rosie@hand.example").accountId;
  const bal = await tenant.run(acct, () => ledger.balance());
  assert.equal(bal, catalog.plan("business").monthlyCredits);
  assert.notEqual(bal, catalog.plan(catalog.DEFAULT_PLAN).monthlyCredits,
    "a Business customer must not be given Starter's allowance");
});

test("and a team that is actually switched on", async () => {
  const acct = auth.findByEmail("rosie@hand.example").accountId;
  const on = await tenant.run(acct, () => employees.getEmployees().filter((e) => e.enabled));
  assert.ok(on.length >= 5, `expected a working team, got ${on.length}`);
});

test("every plan in the catalog can be sold by hand — including Starter", async () => {
  for (const id of catalog.PLAN_IDS) {
    const email = `buyer-${id}@hand.example`;
    const u = await createByHand({
      business: `Shop ${id}`, name: id, email, password: "a-real-password-123", plan: id,
    });
    assert.equal(u.plan, id, `${id} could not be sold`);
    const bal = await tenant.run(u.accountId, () => ledger.balance());
    assert.equal(bal, catalog.plan(id).monthlyCredits, `${id} got the wrong allowance`);
  }
});

test("an unknown plan falls back to the catalog default, never to a blank", async () => {
  const u = await createByHand({
    business: "Typo Co", name: "Typo", email: "typo@hand.example",
    password: "a-real-password-123", plan: "pro",   // not a plan id
  });
  assert.equal(u.plan, catalog.DEFAULT_PLAN);
});

// ---------------------------------------------------------------------------
// The repair path. Accounts made before HQ granted credits have no ledger at
// all, so they open on "0 of 1,000" — nothing blocked, because enforcement
// skips an account that was never granted, but the customer is looking at a
// bar saying they have nothing. Putting a plan on them is the moment we know
// which allowance they should have had.
// ---------------------------------------------------------------------------

test("an account that was never granted credits is healed when its plan is set", async () => {
  const legacy = auth.createUser({
    email: "legacy@hand.example", name: "Legacy", password: "a-real-password-123",
    role: "customer", accountId: "legacy-co",
  });
  assert.equal(await tenant.run("legacy-co", () => ledger.hasEverBeenGranted()), false);

  // what PATCH /api/accounts/:userId now does
  auth.setPlan(legacy.id, { plan: "professional", planStatus: "active" });
  const u = auth.getUsers().find((x) => x.id === legacy.id);
  await tenant.run(u.accountId, async () => {
    if (!ledger.hasEverBeenGranted()) {
      await ledger.grantWelcomeCredits({ planId: u.plan, accountId: u.accountId });
    }
  });

  assert.equal(await tenant.run("legacy-co", () => ledger.balance()),
    catalog.plan("professional").monthlyCredits);
});

test("healing twice does not hand out two months", async () => {
  const u = auth.getUsers().find((x) => x.email === "legacy@hand.example");
  await tenant.run(u.accountId, async () => {
    if (!ledger.hasEverBeenGranted()) {
      await ledger.grantWelcomeCredits({ planId: u.plan, accountId: u.accountId });
    }
  });
  assert.equal(await tenant.run("legacy-co", () => ledger.balance()),
    catalog.plan("professional").monthlyCredits, "the guard has to hold on a second save");
});

// ---------------------------------------------------------------------------
// Preflight. It exists to catch silent failures, so the thing that must never
// happen is it reporting OK about something that is broken.
// ---------------------------------------------------------------------------

function deps(over) {
  return Object.assign({
    notify: { configured: () => true },
    credentials: { get: () => ({ webhookSecret: "whsec_x" }) },
    ghlHealth: async () => ({ connected: true, accounts: [] }),
    store, auth,
  }, over);
}

test("preflight fails loudly when we could not email a customer", async () => {
  const r = await preflight.run(deps({ notify: { configured: () => false } }));
  const c = r.checks.find((x) => x.id === "email");
  assert.equal(c.state, "fail");
  assert.ok(c.fix, "a failing check has to say what to do about it");
  assert.equal(r.ready, false, "a customer who can't reset their password is not ready");
});

test("preflight fails when no public address is configured", async () => {
  const real = process.env.PUBLIC_BASE_URL, realRw = process.env.RAILWAY_PUBLIC_DOMAIN;
  delete process.env.PUBLIC_BASE_URL; delete process.env.RAILWAY_PUBLIC_DOMAIN;
  try {
    const r = await preflight.run(deps());
    assert.equal(r.checks.find((x) => x.id === "base-url").state, "fail");
    assert.equal(r.ready, false);
  } finally {
    if (real !== undefined) process.env.PUBLIC_BASE_URL = real;
    if (realRw !== undefined) process.env.RAILWAY_PUBLIC_DOMAIN = realRw;
  }
});

test("preflight names the accounts that would open to something broken", async () => {
  // legacy-co was healed above; make one that is genuinely broken.
  auth.createUser({
    email: "broken@hand.example", name: "Broken", password: "a-real-password-123",
    role: "customer", accountId: "broken-co",
  });
  const r = await preflight.run(deps());
  const c = r.checks.find((x) => x.id === "accounts");
  assert.equal(c.state, "fail");
  assert.match(c.detail, /broken@hand\.example/, "it has to say WHICH account");
  assert.match(c.detail, /no plan on the record|never granted credits/);
  // and the healthy ones are not dragged in with it
  const rosie = c.accounts.find((a) => a.email === "rosie@hand.example");
  assert.deepEqual(rosie.problems, [], "a correctly set-up account must come up clean");
});

test("preflight never reports a secret, only whether one is set", async () => {
  process.env.PUBLIC_BASE_URL = process.env.PUBLIC_BASE_URL || "https://example.com";
  const r = await preflight.run(deps());
  const blob = JSON.stringify(r);
  for (const secret of ["whsec_x", process.env.ANTHROPIC_API_KEY, process.env.STRIPE_SECRET_KEY, process.env.GHL_TOKEN]) {
    if (!secret) continue;
    assert.ok(!blob.includes(secret), "preflight leaked a credential into its own report");
  }
});

// ---------------------------------------------------------------------------
// Connecting a social account. The token HarperLinks runs on is a HighLevel
// Private Integration token, and its scopes are fixed when it's created. Ours
// could list the accounts already connected and nothing else — so Connections
// showed eight Connect buttons, the customer signed in to Instagram, tapped
// Authorise, and step 2 of the OAuth came back "401: The token is not
// authorized for this scope". From the outside that is the product crashing.
//
// Every check we had said "connected", because listing and connecting are
// different scopes and we only ever asked about listing.
// ---------------------------------------------------------------------------

const ghl = require("../src/ghl");

test("a scope refusal is never shown to a customer in the API's own words", () => {
  const raw = "GHL 401: The token is not authorized for this scope.";
  const said = ghl.friendlyError(raw);
  assert.ok(!/scope|401|GHL/i.test(said), `still reads like an API error: "${said}"`);
  assert.match(said, /not anything you've done|on us|we're on it/i,
    "they just signed in and authorised — it has to say whose fault it isn't");
});

test("an ordinary failure keeps its meaning, minus the status-code prefix", () => {
  assert.equal(ghl.friendlyError("GHL 404: No such page."), "No such page.");
  assert.equal(ghl.friendlyError(""), "That didn't work.");
});

test("preflight fails when the engine is up but not allowed to finish a connection", async () => {
  const r = await preflight.run(deps({
    ghlCapabilities: async () => ({ canList: true, canConnect: false,
      missingScopes: ["socialplanner/oauth.readonly", "socialplanner/oauth.write"] }),
  }));
  const c = r.checks.find((x) => x.id === "publishing-scopes");
  assert.equal(c.state, "fail", "the engine answering 'connected' is not the same as a customer being able to connect");
  assert.match(c.fix, /socialplanner\/oauth\.readonly/, "it has to name the scope to tick");
  assert.equal(r.ready, false);
  // and it must not be masked by the plain "is it up" check sitting next to it
  assert.equal(r.checks.find((x) => x.id === "publishing").state, "ok");
});

test("preflight passes the permission check once the scopes are there", async () => {
  const r = await preflight.run(deps({
    ghlCapabilities: async () => ({ canList: true, canConnect: true, missingScopes: [] }),
  }));
  assert.equal(r.checks.find((x) => x.id === "publishing-scopes").state, "ok");
});
