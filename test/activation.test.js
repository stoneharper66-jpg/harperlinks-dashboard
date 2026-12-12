const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-activation-"));
const auth = require("../src/auth");
const act = require("../src/activation");

const DAY = 24 * 3600 * 1000;

test("unactivated signups get a nudge every 3 days, at most 3, and Activate stops them", async () => {
  const u = auth.createUser({ name: "Kim Lee", email: "kim@example.com", password: "longpassword1", role: "customer", accountId: "kims" });
  const t0 = Date.parse(u.createdAt);
  assert.equal(act.due(t0 + 2 * DAY).length, 0);
  const sent = [];
  const send = async (to, m) => { sent.push([to, m.subject]); return { sent: true }; };
  let out = await act.run({ send, baseUrl: "https://x", now: t0 + 3 * DAY + 1 });
  assert.equal(out.length, 1);
  assert.match(sent[0][1], /Kim, switch your AI team on/);
  // nothing again until 3 days after that nudge
  assert.equal(act.due(Date.now() + 2 * DAY).length, 0);
  assert.equal(act.due(Date.now() + 3 * DAY + 1).length, 1);
  await act.run({ send, baseUrl: "https://x", now: Date.now() + 3 * DAY + 1 });
  await act.run({ send, baseUrl: "https://x", now: Date.now() + 3 * DAY + 1 });
  assert.equal(sent.length, 3);
  assert.equal(act.due(Date.now() + 30 * DAY).length, 0, "never more than 3");

  const v = auth.createUser({ name: "Ali", email: "ali@example.com", password: "longpassword1", role: "customer", accountId: "alis" });
  auth.markActivated(v.id);
  assert.equal(act.due(Date.now() + 10 * DAY).filter((x) => x.id === v.id).length, 0);
});

test("accounts made before activation existed are left alone", () => {
  assert.equal(act.needsActivation({ role: "customer", createdAt: "2026-11-01T00:00:00Z" }), false);
  assert.equal(act.needsActivation({ role: "customer", createdAt: "2026-12-20T00:00:00Z" }), true);
  assert.equal(act.needsActivation({ role: "admin", createdAt: "2026-12-20T00:00:00Z" }), false);
});

test("every teammate follows the same week-one learning plan", () => {
  const ins = require("../src/insights");
  const s = Date.parse("2026-12-01T00:00:00Z");
  assert.match(ins.learningBlock(s + 1000, s), /TESTING \(day 1 of 7\)/);
  assert.match(ins.learningBlock(s + 5 * 86400000, s), /LEARNING \(day 6 of 7\)/);
  assert.match(ins.learningBlock(s + 9 * 86400000, s), /AUTOMATIC \(day 10\)/);
  assert.equal(ins.learningBlock(Date.now(), null), "");
});
