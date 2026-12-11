// The margin floor: a job's Claude API cost must never be more than a third of
// what the customer paid for the credits it used. List prices stay as they
// are; when a job's real usage costs more than its list price covers, the
// difference is billed as an "AI usage" line with the model and tokens on it.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-margin-"));
process.env.HARPERLINKS_DATA_DIR = TMP;

const tenant = require("../src/tenant");
const ledger = require("../src/credits/ledger");
const charge = require("../src/credits/charge");
const meter = require("../src/credits/meter");

const as = (acc, fn) => tenant.run(acc, fn);
// a Sonnet response: 3,000 in, 400 out, 9,000 cache reads = US$0.0109 = 8 credits
const USAGE = { input_tokens: 3000, output_tokens: 400, cache_read_input_tokens: 9000 };

test("every credit keeps at least 3x its AI cost", () => {
  for (const model of Object.keys(meter.PRICES)) {
    for (const u of [USAGE, { input_tokens: 1, output_tokens: 1 }, { input_tokens: 200000, output_tokens: 21000 }]) {
      const usd = meter.apiCostUsd(model, u);
      assert.ok(meter.creditsFor(model, u) * meter.USD_PER_CREDIT >= usd - 1e-12, model);
    }
  }
  // the cheapest credit sold nets ~A$0.0071; a third of that is ~US$0.00155
  assert.ok(meter.USD_PER_CREDIT <= (149 * 0.8 / 1.1 * (1 - 0.017) - 0.3) / 15000 / 1.52 / 3 + 1e-6);
});

test("an unknown model is priced as the dearest, never as free", () => {
  assert.ok(meter.creditsFor("claude-something-new", USAGE) >= meter.creditsFor("claude-opus-5-5", USAGE));
});

test("a job that costs more than its list price pays the difference", async () => {
  await as("cafe", async () => {
    await ledger.grantWelcomeCredits({ planId: "starter", accountId: "cafe" });
    const before = ledger.balance();
    // support.reply lists at 2 credits; this one made a call worth 8
    const out = await charge.run("support.reply", {}, async () => { meter.record("claude-sonnet-5-5", USAGE); return true; });
    assert.equal(out.cost, 8);
    assert.equal(ledger.balance(), before - 8);
    const line = ledger.history({ limit: 5 }).find((e) => e.action_key === "ai.usage");
    assert.equal(line.delta, -6);
    assert.equal(line.meta.models, "claude-sonnet-5-5");
    assert.equal(line.meta.tokens.in, 3000);
  });
});

test("a job its list price already covers is not charged twice", async () => {
  await as("cafe", async () => {
    const before = ledger.balance();
    const out = await charge.run("report.generate", {}, async () => { meter.record("claude-haiku-5-5", USAGE); return true; });
    assert.equal(out.cost, 10);
    assert.equal(ledger.balance(), before - 10);
  });
});

test("a turn bills only what the tools inside it didn't already pay", async () => {
  await as("cafe", async () => {
    const before = ledger.balance();
    await meter.job("Chat", async (j) => {
      meter.record("claude-sonnet-5-5", USAGE);                     // the turn's own call: 8
      await charge.run("social.post", {}, async () => {               // lists at 5, its call costs 8
        meter.record("claude-sonnet-5-5", USAGE); return true; });
      await meter.settle(j);
    });
    // two calls = US$0.0218 = 15 credits, rounded once for the whole turn;
    // the post's own 8 counts toward it, so nothing is billed twice
    assert.equal(before - ledger.balance(), 15);
  });
});

test("a failed job is never charged, AI usage included", async () => {
  await as("cafe", async () => {
    const before = ledger.balance();
    await assert.rejects(charge.run("social.post", {}, async () => {
      meter.record("claude-opus-5-5", USAGE); throw new Error("boom"); }));
    assert.equal(ledger.balance(), before);
  });
});

test("a call outside any job is billed on its own", async () => {
  await as("cafe", async () => {
    const before = ledger.balance();
    meter.record("claude-sonnet-5-5", USAGE);
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(before - ledger.balance(), 8);
  });
});
