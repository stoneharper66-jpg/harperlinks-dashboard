// Done-for-you service: what each plan gets, the HQ checklist, the GitHub
// site being served safely, and taking a site offline only as the terms allow.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-managed-"));
const m = require("../src/managed");

const user = (plan) => ({ plan, createdAt: "2026-12-01T00:00:00Z" });

test("every plan gets setup steps; the higher plans get more done for them", () => {
  assert.equal(m.status("cafe", user("starter")).doneForYou, false);
  const starter = m.status("cafe", user("starter")).checklist.map((i) => i.id);
  assert.ok(starter.includes("kickoff") && starter.includes("handover") && !starter.includes("site"));
  assert.ok(m.status("cafe", user("starter")).checklist.every((i) => i.help));
  const pro = m.itemsFor("professional").map((i) => i.id);
  const biz = m.itemsFor("business").map((i) => i.id);
  const ent = m.itemsFor("enterprise").map((i) => i.id);
  assert.ok(pro.includes("site") && pro.includes("buddy") && !pro.includes("flows"));
  assert.ok(biz.includes("flows") && biz.includes("faqs") && !biz.includes("monthly"));
  assert.ok(ent.includes("monthly"));
  // professional setup is due 7 days after they start
  assert.equal(m.status("cafe", user("professional")).setupDue, "2026-12-08T00:00:00.000Z");
});

test("ticking a step is saved and counts toward progress", () => {
  m.tick("florist", "kickoff", true);
  const s = m.status("florist", user("professional"));
  assert.equal(s.checklist.find((i) => i.id === "kickoff").done, true);
  assert.ok(s.progress > 0);
  assert.throws(() => m.tick("florist", "nope", true));
});

test("a site can't be taken offline without a reason before the notice ends", () => {
  assert.throws(() => m.takeOffline("plumber", { user: user("professional") }), /reason/);
  // they cancel: 14 days' notice from the end of the paid period
  const from = m.cancelled("plumber", new Date("2026-12-10T00:00:00Z"));
  assert.equal(from, "2026-12-24T00:00:00.000Z");
  assert.throws(() => m.takeOffline("plumber", { user: user("professional") }), /14 days/);
  // with a reason the terms allow, it can
  const s = m.takeOffline("plumber", { reason: "Invoice unpaid after reminder", user: user("professional") });
  assert.equal(s.site.offline, true);
  assert.equal(m.isOffline("plumber"), true);
  // and it comes straight back, nothing deleted
  assert.equal(m.bringOnline("plumber", { user: user("professional") }).site.offline, false);
});

test("once the notice is over, the site can go offline without a reason", () => {
  m.cancelled("gym", new Date(Date.now() - 20 * 864e5));
  assert.equal(m.takeOffline("gym", { user: user("business") }).site.offline, true);
});

test("the GitHub site is served from its own folder and never outside it", () => {
  const dir = m.siteDir("bakery");
  fs.mkdirSync(path.join(dir, "css"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<html><body>hi</body></html>");
  fs.writeFileSync(path.join(dir, "about.html"), "<html><body>about</body></html>");
  fs.writeFileSync(path.join(dir, "css", "site.css"), "body{}");
  assert.equal(m.hasSite("bakery"), true);
  assert.match(m.fileFor("bakery", "/").file, /index\.html$/);
  assert.match(m.fileFor("bakery", "/about").file, /about\.html$/);
  assert.equal(m.fileFor("bakery", "/css/site.css").type, "text/css; charset=utf-8");
  assert.equal(m.fileFor("bakery", "/../../users.json"), null);
  assert.equal(m.fileFor("bakery", "/%2e%2e/%2e%2e/users.json"), null);
  assert.equal(m.fileFor("bakery", "/missing.png"), null);
});

test("a repo must look like owner/name", () => {
  assert.throws(() => m.connectRepo("bakery", { repo: "not a repo" }));
  m.connectRepo("bakery", { repo: "harperlinks/bakery-site", branch: "main" });
  assert.equal(m.status("bakery", user("professional")).github.repo, "harperlinks/bakery-site");
});
