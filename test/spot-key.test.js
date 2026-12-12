// A claimed spot can be looked up again with the key the claiming browser
// keeps: the coming-soon page shows it after a refresh, and the website robot
// answers "did I get my spot?" from the real record instead of guessing.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-spotkey-"));
const offer = require("../src/launch-offer");

test("a claim returns a view key that finds the spot again", async () => {
  const out = await offer.reserve({ name: "Sam Taylor", email: "sam@x.test", business: "Sam's Plumbing", details: { description: "We fix pipes in Perth" } });
  assert.ok(out.viewKey && out.viewKey.length >= 24);
  const s = offer.spotByKey(out.viewKey);
  assert.strictEqual(s.clientNo, out.clientNo);
  assert.strictEqual(s.percent, 50);
  assert.strictEqual(s.first, "Sam");
  assert.strictEqual(s.email, "sam@x.test");
  assert.strictEqual(s.detailsDone, true);
});

test("claiming again with the same email hands back the same key", async () => {
  const a = await offer.reserve({ name: "Jo", email: "jo@x.test" });
  const b = await offer.reserve({ name: "Jo", email: "JO@x.test" });
  assert.ok(b.already);
  assert.strictEqual(b.viewKey, a.viewKey);
});

test("wrong or short keys find nothing", () => {
  assert.strictEqual(offer.spotByKey(""), null);
  assert.strictEqual(offer.spotByKey("short"), null);
  assert.strictEqual(offer.spotByKey("x".repeat(32)), null);
});

test("the robot answers spot questions from the claim, not a guess", async () => {
  const agent = require("../src/site-agent");
  const spot = { clientNo: "HL-004", percent: 50, first: "Sam", email: "sam@x.test", detailsDone: true };
  const yes = await agent.ask("t-yes", "is mine claimed", undefined, { spot });
  assert.match(yes.reply, /Yes/);
  assert.match(yes.reply, /HL-004/);
  const none = await agent.ask("t-none", "did i get my spot?", undefined, { spot: null });
  assert.match(none.reply, /can't see a spot/);
});
