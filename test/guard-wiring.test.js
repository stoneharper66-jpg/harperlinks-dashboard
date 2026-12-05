// test/guard.test.js proves the guard DECIDES correctly. This proves it is
// actually WIRED INTO the path that does the work — the gap where a correct
// policy module sits beside an engine that never calls it.
//
// It drives the real engine with the demo brain (no API key), so it exercises
// makeHandlers → run() → the tool, against a real temp data directory, and
// then checks the filesystem rather than the return value.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-wiring-"));
delete process.env.ANTHROPIC_API_KEY; // force the demo brain, no network

const engine = require("../src/engine");
const store = require("../src/store");
const tenant = require("../src/tenant");

const ACCOUNT = "wiring";

function setSage(patch) {
  tenant.run(ACCOUNT, () => {
    const all = store.getCol("employees", []);
    const row = all.find((e) => e.id === "social");
    if (row) Object.assign(row, patch);
    else all.push(Object.assign({ id: "social", enabled: false, mode: "assisted" }, patch));
    store.saveCol("employees", all);
  });
}

function ask(text) {
  return tenant.run(ACCOUNT, () => engine.respond({ history: [] }, text, "social"));
}

function posts() {
  return tenant.run(ACCOUNT, () => store.getPosts());
}

tenant.run(ACCOUNT, () => {
  store.saveProfile({
    configured: true, name: "Rosie's Florist", businessType: "florist",
    services: ["bouquets"], tone: "warm",
  });
});

test("the demo brain is what's under test — no API key, no network", () => {
  assert.equal(engine.mode(), "demo");
});

test("a switched-off employee writes NOTHING to disk", async () => {
  setSage({ enabled: false, mode: "autonomous" });
  const out = await ask("write me a post for instagram");

  assert.equal(posts().length, 0,
    "before the guard existed this wrote a post — `enabled` was never checked in the chat path");
  assert.equal(out.steps[0].ok, false, "the step must be reported as failed, not quietly skipped");
});

test("the refusal explains itself instead of saying 'try again'", async () => {
  setSage({ enabled: false, mode: "assisted" });
  const out = await ask("write me a post for instagram");
  assert.match(out.reply, /switched off/,
    "a generic retry prompt sends the owner in circles when the real cause is a setting they can change");
  assert.match(out.reply, /AI Team/, "and it should say where to fix it");
});

test("switching the employee on lets the same request through", async () => {
  setSage({ enabled: true, mode: "assisted" });
  await ask("write me a post for instagram");
  const p = posts();
  assert.equal(p.length, 1, "the guard must not be blocking legitimate work");
  assert.equal(p[0].status, "draft", "Assisted prepares — it does not schedule");
});

test("Assisted holds the schedule even when a time is asked for", async () => {
  setSage({ enabled: true, mode: "assisted" });
  const before = posts().length;
  await ask("write me a post for instagram tomorrow");
  const fresh = posts().slice(before);
  assert.ok(fresh.length >= 1, "the post itself should still be written");
  assert.ok(
    fresh.every((p) => p.status === "draft" && !p.scheduledAt),
    "a time was requested and Assisted means ask first — nothing may land on the schedule",
  );
});

test("Autonomous schedules it, so the setting visibly means something", async () => {
  setSage({ enabled: true, mode: "autonomous" });
  const before = posts().length;
  await ask("write me a post for instagram tomorrow");
  const fresh = posts().slice(before);
  assert.ok(
    fresh.some((p) => p.status === "scheduled" && p.scheduledAt),
    "if Autonomous behaves identically to Assisted the control is decoration",
  );
});
