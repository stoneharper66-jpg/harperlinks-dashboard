const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// HARPERLINKS_DATA_DIR, not DATA_DIR — the store reads the former, so the
// wrong name here silently points the test at the real data directory.
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "hl-cap-"));
process.env.HARPERLINKS_DATA_DIR = DATA;

const tenant = require("../src/tenant");
const budget = require("../src/budget");

/* The monthly cap was never a limit on the bill. budget.getConfig() reads
   store.getCol(), which is tenant-scoped, so "A$50 a month" was a limit each
   customer got their own copy of: five customers meant A$250 of exposure on
   one Anthropic key and nothing in the code could see the total. */

function withCap(aud, fn) {
  const before = process.env.PLATFORM_MONTHLY_CAP_AUD;
  if (aud === null) delete process.env.PLATFORM_MONTHLY_CAP_AUD;
  else process.env.PLATFORM_MONTHLY_CAP_AUD = String(aud);
  try { return fn(); } finally {
    if (before === undefined) delete process.env.PLATFORM_MONTHLY_CAP_AUD;
    else process.env.PLATFORM_MONTHLY_CAP_AUD = before;
  }
}

test("spend from every account lands in one counter", () => {
  tenant.run("acct-one", () => { budget.record("image.generate", 1, "t"); });
  tenant.run("acct-two", () => { budget.record("image.generate", 1, "t"); });
  const p = budget.platformStatus();
  // two images (A$0.06 each), from two different tenants. Images, not chat
  // turns: a Haiku 5.5 turn is a tenth of a cent and rounds away.
  assert.ok(p.spent > 0.08, `expected both accounts counted, got ${p.spent}`);
  // and each account still sees only its own
  const own = tenant.run("acct-one", () => budget.status().spent);
  assert.ok(own < p.spent, "an account should not see the platform total as its own");
});

test("an account well inside its own cap is still refused once the platform ceiling is reached", () => {
  withCap(0.01, () => {
    const verdict = tenant.run("acct-three", () => {
      const own = budget.status();
      assert.equal(own.spent, 0, "this account has spent nothing");
      assert.ok(own.cap >= 50, "and its own cap is untouched");
      return budget.canSpend("claude.message", 1);
    });
    assert.equal(verdict.ok, false, "the platform ceiling has to outrank the account's");
    assert.equal(verdict.platform, true, "and the refusal must say which ceiling it was");
  });
});

test("the refusal blames us, not the customer, and offers no setting to change", () => {
  withCap(0.01, () => {
    const v = tenant.run("acct-four", () => budget.canSpend("claude.message", 1));
    assert.match(v.reason, /all accounts/i);
    // The account-level message used to end "Raise the cap in Settings to
    // continue" — an instruction a customer could follow, via a PUT that had
    // no adminOnly on it. Neither message says that any more.
    assert.ok(!/raise the cap in settings/i.test(v.reason), v.reason);
  });
});

test("with no ceiling configured it does not invent one", () => {
  withCap(null, () => {
    const p = budget.platformStatus();
    assert.equal(p.cap, null);
    assert.equal(p.configured, false);
    const v = tenant.run("acct-five", () => budget.canSpend("claude.message", 1));
    // Guessing a number here would mean one day cutting off a paying
    // customer because of a default nobody chose.
    assert.equal(v.ok, true, "an unset ceiling must not block anything");
  });
});

test("the account's own cap still stops that account", () => {
  withCap(null, () => {
    tenant.run("acct-six", () => {
      budget.setConfig({ monthlyCapAUD: 0.05 });
      budget.record("image.generate", 1, "t");   // 0.06, over 0.05
      const v = budget.canSpend("claude.message", 1);
      assert.equal(v.ok, false);
      assert.ok(!v.platform, "this one is the account's own ceiling, not the platform's");
    });
  });
});

test.after(() => fs.rmSync(DATA, { recursive: true, force: true }));
