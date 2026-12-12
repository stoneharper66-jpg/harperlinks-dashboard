// The plans and profit guide (Dec 12), enforced in code.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-rules-"));

const catalog = require("../src/credits/catalog");
const models = require("../src/models");
const auth = require("../src/auth");
const store = require("../src/store");
const tenant = require("../src/tenant");
const sr = require("../src/site-requests");

test("each plan carries its seats, term, phone and video limits", () => {
  const r = (id) => catalog.rulesFor(id);
  assert.deepStrictEqual([r("starter").seats, r("professional").seats, r("business").seats, r("enterprise").seats], [1, 2, 5, 15]);
  assert.deepStrictEqual([r("starter").minTermMonths, r("professional").minTermMonths, r("business").minTermMonths, r("enterprise").minTermMonths], [1, 3, 4, 12]);
  assert.strictEqual(r("starter").phone, false);
  assert.strictEqual(r("professional").phone, true);
  assert.strictEqual(r("nonsense").seats, 1, "an unknown plan gets the smallest");
  assert.strictEqual(catalog.action("phone.minute").credits, 50);
});

test("a plan can only use the AI models it includes", () => {
  assert.strictEqual(models.resolve("claude-opus-5-5", "starter").id, "claude-haiku-5-5");
  assert.strictEqual(models.resolve("claude-opus-5-5", "business").id, "claude-sonnet-5-5", "Business falls back to its default, Sonnet");
  assert.strictEqual(models.resolve("claude-opus-5-5", "enterprise").id, "claude-opus-5-5");
  assert.strictEqual(models.resolve(undefined, "enterprise").id, "claude-sonnet-5-5");
  assert.strictEqual(models.resolve("claude-opus-5-5").id, "claude-haiku-5-5", "no plan: Haiku only");
  assert.deepStrictEqual(models.list("starter").map((m) => m.id), ["claude-haiku-5-5"]);
  assert.strictEqual(models.list("enterprise").length, 3);
});

test("launch-discount members get the free website only after 3 paid months", () => {
  const o = auth.createUser({ email: "founder@x.test", name: "F", password: "founder-pass-1", role: "customer", accountId: "founder" });
  auth.setPlan(o.id, { plan: "business" });
  const now = new Date().toISOString();
  tenant.run(tenant.MAIN, () => store.saveCol("launch-offer", { claims: [{ tier: "founding", email: "founder@x.test", customerId: null, at: now, paidAt: now, released: false }], pending: [] }));
  const early = sr.websiteFree("founder");
  assert.strictEqual(early.free, false);
  assert.ok(early.freeFrom);
  const old = new Date(Date.now() - 120 * 864e5).toISOString();
  tenant.run(tenant.MAIN, () => store.saveCol("launch-offer", { claims: [{ tier: "founding", email: "founder@x.test", customerId: null, at: old, paidAt: old, released: false }], pending: [] }));
  assert.strictEqual(sr.websiteFree("founder").free, true);

  const p = auth.createUser({ email: "full@x.test", name: "P", password: "fullprice-pass-1", role: "customer", accountId: "fullprice" });
  auth.setPlan(p.id, { plan: "business" });
  assert.strictEqual(sr.websiteFree("fullprice").free, true, "full-price Business: free straight away");
});
