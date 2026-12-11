// Bot shop: catalogue shape, add/remove, and that chat refuses bots not added.
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-bots-"));
const bots = require("../src/bots");
const skills = require("../src/skills");

test("catalogue has ~20 bots, unique ids, valid bases, no instructions leaked", () => {
  const c = bots.catalog();
  assert.ok(c.bots.length >= 18 && c.bots.length <= 24);
  assert.strictEqual(new Set(c.bots.map((b) => b.id)).size, c.bots.length);
  const cats = new Set(c.categories.map((x) => x.id));
  for (const b of c.bots) {
    assert.ok(cats.has(b.category), b.id);
    assert.ok(Object.prototype.hasOwnProperty.call(skills.PRESETS, b.base), b.id);
    assert.strictEqual(b.instructions, undefined);
  }
  assert.ok(c.bots.filter((b) => b.featured).length >= 4);
});

test("add, list and remove", () => {
  bots.add("quote-builder");
  bots.add("quote-builder");
  assert.deepStrictEqual(bots.added().map((x) => x.id), ["quote-builder"]);
  assert.ok(bots.forAccount().bots.find((b) => b.id === "quote-builder").added);
  bots.remove("quote-builder");
  assert.strictEqual(bots.added().length, 0);
  assert.throws(() => bots.add("nope"), /No such bot/);
});

test("resolve: refuses unknown or not-added bots, wears the added one", () => {
  assert.strictEqual(bots.resolve("sales"), null);
  assert.throws(() => bots.resolve("bot:nope"), /doesn't exist/);
  assert.throws(() => bots.resolve("bot:lead-qualifier"), /Add Lead Qualifier/);
  bots.add("lead-qualifier");
  const b = bots.resolve("bot:lead-qualifier");
  assert.strictEqual(b.base, "sales");
  const seen = bots.run(b, () => bots.current());
  assert.strictEqual(seen.id, "lead-qualifier");
  assert.strictEqual(bots.current(), null);
});
