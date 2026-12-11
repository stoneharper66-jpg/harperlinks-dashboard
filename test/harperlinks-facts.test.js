const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-facts-"));

const catalog = require("../src/credits/catalog");
const { facts } = require("../src/harperlinks-facts");

test("every plan's real price and credits are in the fact sheet", () => {
  const f = facts();
  for (const id of catalog.PLAN_IDS) {
    const p = catalog.PLANS[id];
    assert.ok(f.includes(`${p.name} A$${p.priceAUD}/month`), p.name);
    assert.ok(f.includes(Number(p.monthlyCredits).toLocaleString("en-AU") + " credits"), p.name + " credits");
  }
});

test("credit costs come from the catalogue, not a typed copy", () => {
  const v = catalog.ACTIONS["social.video"];
  assert.ok(facts().includes(`${v.label} ${v.credits}`));
});

test("it says the team does build websites for people", () => {
  assert.match(facts(), /make my website for me\?", the answer is yes/);
});

test("a price change shows up straight away", () => {
  const was = catalog.PLANS.starter.priceAUD;
  catalog.PLANS.starter.priceAUD = 123;
  try { assert.ok(facts().includes("Starter A$123/month")); }
  finally { catalog.PLANS.starter.priceAUD = was; }
});
