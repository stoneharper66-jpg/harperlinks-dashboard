const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-learn-"));

const learn = require("../src/learn");
const { facts } = require("../src/harperlinks-facts");

const commit = (message, date = "2026-12-11T09:00:00Z") => ({ commit: { message, committer: { date } } });

test("a shipped change becomes something the team knows, bullets and all", () => {
  const c = learn._tidy(commit("Coming soon: a real step 2\n\n- Progress across the top\n- Start step 2 button\n\nCo-Authored-By: x"), "o/harperlinks-website");
  assert.strictEqual(c.where, "website");
  assert.strictEqual(c.subject, "Coming soon: a real step 2");
  assert.deepStrictEqual(c.detail, ["Progress across the top", "Start step 2 button"]);
});

test("housekeeping commits are not news", () => {
  for (const m of ["Merge branch 'main'", "wip", "Bump deps", "chore: tidy"]) assert.strictEqual(learn._tidy(commit(m), "o/r"), null, m);
});

test("the fact sheet never pitches HarperLinks as a small-business tool", () => {
  const f = facts().replace(/HOW TO DESCRIBE US:[^\n]*/, "");
  assert.doesNotMatch(f, /small[- ]business/i);
});

test("the fact sheet knows every customer connection from the catalogue", () => {
  const { CONNECTORS } = require("../src/connector-defs");
  for (const c of Object.values(CONNECTORS).filter((x) => x.group !== "hq")) assert.ok(facts().includes(c.name), c.name);
});
