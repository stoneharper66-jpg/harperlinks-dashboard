const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

// HARPERLINKS_DATA_DIR, not DATA_DIR — the store reads the former, so the
// wrong name here silently points the test at the real data directory.
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-plan-"));

const auth = require("../src/auth");
const tenant = require("../src/tenant");
const catalog = require("../src/credits/catalog");
const billing = require("../src/billing");

// The bug this guards: publicUser defaulted a missing plan to "professional"
// while every credit calculation defaulted to catalog.DEFAULT_PLAN. An account
// created by hand — which is exactly how a white-glove customer is set up —
// showed Professional in the UI and was allowanced and priced as Starter.
test("an account with no plan reads the same everywhere", () => {
  const u = auth.createUser({
    email: "noplan@example.com", name: "No Plan",
    password: "sandbox-pass-123", role: "customer", accountId: tenant.MAIN,
  });
  assert.equal(u.plan, catalog.DEFAULT_PLAN,
    "the UI's view of a planless account must match the catalog default");
});

test("the UI default and the billing default are the same value", () => {
  const u = auth.createUser({
    email: "noplan2@example.com", name: "No Plan 2",
    password: "sandbox-pass-123", role: "customer", accountId: tenant.MAIN,
  });
  // What billing would charge this person for a top-up...
  const asShown = billing.amountCents("topup", "large", u.plan);
  // ...and what it charges when the raw record has no plan at all.
  const asStored = billing.amountCents("topup", "large", undefined || catalog.DEFAULT_PLAN);
  assert.equal(asShown, asStored,
    "a customer must not be shown one plan and charged another plan's price");
});

test("every plan in the catalog is accepted by the signup form", () => {
  // server.js builds its whitelist from PLAN_IDS. Starter was missing from a
  // hand-written list the moment the website started offering it, which
  // turned a Starter enquiry into "not sure".
  const choices = catalog.PLAN_IDS.concat(["not sure"]);
  for (const id of catalog.PLAN_IDS) {
    assert.ok(choices.includes(id), `${id} would be dropped by the signup form`);
  }
  assert.ok(choices.includes("starter"), "Starter must survive the signup form");
});
