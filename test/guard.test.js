// The autonomy wall.
//
// Before src/guard.js, "Assisted — ask me first" was true for Sage and false
// for the other five: Indi set to Assisted could call publish_website and put
// a page in front of the public, and a switched-off employee kept working in
// chat because `enabled` was never checked there. These tests are the wall
// for that. Weakening one means a customer's autonomy setting stops meaning
// what the UI says it means.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-guard-"));

const guard = require("../src/guard");
const employees = require("../src/employees");
const store = require("../src/store");
const tenant = require("../src/tenant");

const ACCOUNT = "guard-test";

function setEmployee(id, patch) {
  tenant.run(ACCOUNT, () => {
    const all = store.getCol("employees", []);
    const row = all.find((e) => e.id === id);
    if (row) Object.assign(row, patch);
    else all.push(Object.assign({ id, enabled: false, mode: "assisted" }, patch));
    store.saveCol("employees", all);
  });
}

function check(id, tool) {
  return tenant.run(ACCOUNT, () => guard.check(id, tool));
}

test("every tool is classified — a new one fails closed, it doesn't slip through", () => {
  const { toolSchemas } = require("../src/tools");
  const classified = new Set(guard.ORDER.flatMap((l) => guard.LEVELS[l]));
  const missing = toolSchemas.map((t) => t.name).filter((n) => !classified.has(n));
  assert.deepEqual(
    missing,
    [],
    "unclassified tools are treated as critical, which is safe but silent — add them to src/guard.js LEVELS:\n  " +
      missing.join("\n  "),
  );
});

test("Indi on Assisted cannot publish a website — the original defect", () => {
  setEmployee("web", { enabled: true, mode: "assisted" });
  const v = check("web", "publish_website");
  assert.equal(v.ok, false, "Assisted means ask first; publishing is not asking");
  assert.match(v.content, /Indi/, "the refusal has to name who, or the customer can't act on it");
});

test("Assisted still prepares — Indi can draft and edit, just not go live", () => {
  setEmployee("web", { enabled: true, mode: "assisted" });
  for (const tool of ["build_website", "edit_website", "generate_image"]) {
    assert.equal(check("web", tool).ok, true, tool + " is preparation, not action");
  }
});

test("the three modes are three different ceilings, not two", () => {
  // Supervised and Autonomous used to be byte-identical: there was no
  // `=== "autonomous"` anywhere in the codebase.
  setEmployee("web", { enabled: true, mode: "assisted" });
  assert.equal(check("web", "publish_website").ok, false, "assisted: no");

  setEmployee("web", { enabled: true, mode: "supervised" });
  assert.equal(check("web", "publish_website").ok, false, "supervised: still asks before irreversible");
  assert.equal(check("web", "build_website").ok, true, "supervised: routine work runs");

  setEmployee("web", { enabled: true, mode: "autonomous" });
  assert.equal(check("web", "publish_website").ok, true, "autonomous: acts within its permissions");
});

test("a switched-off employee can look but cannot work", () => {
  setEmployee("social", { enabled: false, mode: "autonomous" });
  assert.equal(check("social", "get_insights").ok, true, "being paused shouldn't mean going blind");
  assert.equal(check("social", "create_post").ok, false, "paused has to mean paused, including in chat");
  assert.equal(check("social", "schedule_post").ok, false);
  assert.match(check("social", "create_post").content, /switched off/);
});

test("autonomous does not override the off switch", () => {
  setEmployee("social", { enabled: false, mode: "autonomous" });
  assert.equal(check("social", "publish_website").ok, false,
    "off is off — otherwise the switch the customer trusts most is the one that does least");
});

test("scheduling is gated for everyone, not just Sage", () => {
  // schedule_post had no mode check at all, so an assisted Sage could hold a
  // post as a draft and then schedule it herself in the next call.
  for (const id of ["social", "sales", "receptionist"]) {
    setEmployee(id, { enabled: true, mode: "assisted" });
    assert.equal(check(id, "schedule_post").ok, false, id + " must not self-schedule on Assisted");
    setEmployee(id, { enabled: true, mode: "supervised" });
    assert.equal(check(id, "schedule_post").ok, true, id + " schedules fine once supervised");
  }
});

test("manage_employee is critical — no climbing out of your own restrictions", () => {
  setEmployee("manager", { enabled: true, mode: "supervised" });
  assert.equal(check("manager", "manage_employee").ok, false,
    "if a supervised employee can raise its own mode, every gate below is decorative");
  setEmployee("manager", { enabled: true, mode: "autonomous" });
  assert.equal(check("manager", "manage_employee").ok, true);
});

test("test_automation counts as critical — it fires at real contacts", () => {
  // It force-enables the workflow and emits the real event against a real
  // lead, so "test" can message an actual person.
  setEmployee("manager", { enabled: true, mode: "supervised" });
  assert.equal(check("manager", "test_automation").ok, false);
});

test("an unknown employee id gets reads only, not the full toolbox", () => {
  // The id arrives straight off the request body, and toolsFor() used to
  // return all 31 schemas for anything it didn't recognise.
  const v = check("not-an-employee", "publish_website");
  assert.equal(v.ok, false);
  assert.match(v.content, /isn't one of/);
  assert.equal(check("not-an-employee", "get_business_profile").ok, true);
});

test("the owner's own assistant is not an employee and is not gated", () => {
  // No employee id means the person is driving directly from the assistant
  // panel. Autonomy describes an employee acting on its own initiative.
  assert.equal(guard.check(null, "publish_website").ok, true);
  assert.equal(guard.check(undefined, "manage_employee").ok, true);
});

test("toolsFor stops handing the full toolbox to an unknown id", () => {
  const engine = require("../src/engine");
  const skills = require("../src/skills");
  // This used to regex engine.js for two specific source lines, because
  // toolsFor looked unreachable. It is exported, so assert the behaviour.
  // The old version would have passed on a build where those lines existed
  // and did nothing, and failed on a correct refactor — which is exactly
  // what it did when the allowlist moved to src/skills.js.
  const names = (id) => engine.toolsFor(id).map((t) => t.name);

  assert.deepEqual(names("not-an-employee").slice().sort(), skills.SHARED.slice().sort(),
    "an unknown employee id must fall back to the shared floor, not every tool");

  assert.equal(names("manager").length, skills.allTools().length,
    "the manager stays deliberately unrestricted");

  assert.equal(names(null).length, skills.allTools().length,
    "no id at all is the owner driving directly, which keeps the full toolbox");

  const sage = names("social");
  assert.ok(sage.includes("create_post"), "Sage writes posts");
  assert.ok(!sage.includes("publish_website"), "Sage does not publish the website");
  assert.ok(sage.length < skills.allTools().length, "a specialist is a subset");
});
