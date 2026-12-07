// The AI Team page tells a customer what each employee is allowed to do.
// If that list ever drifts from what src/guard.js actually enforces, the
// page becomes a confident lie — which is worse than not showing it. These
// tests pin the two to each other.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-perms-"));

const guard = require("../src/guard");
const engine = require("../src/engine");
const employees = require("../src/employees");

// Mirrors the grouping the endpoint does, without booting a server.
function groupsFor(id, mode) {
  const names = engine.toolsFor(id).map((t) => t.name);
  const ceiling = guard.CEILING[mode] || "prepare";
  return guard.ORDER.map((level) => ({
    level,
    allowedNow: guard.ORDER.indexOf(level) <= guard.ORDER.indexOf(ceiling),
    abilities: names.filter((n) => guard.levelOf(n) === level),
  })).filter((g) => g.abilities.length);
}

test("the listed abilities are exactly the employee's real toolbox", () => {
  for (const def of employees.DEFINITIONS) {
    const listed = groupsFor(def.id, "autonomous").flatMap((g) => g.abilities).sort();
    const real = engine.toolsFor(def.id).map((t) => t.name).sort();
    assert.deepEqual(listed, real,
      def.name + "'s displayed abilities must be the allowlist, not a hand-written copy of it");
  }
});

test("raising autonomy unlocks a group, and the page can see it", () => {
  const assisted = groupsFor("social", "assisted");
  const supervised = groupsFor("social", "supervised");

  const actAssisted = assisted.find((g) => g.level === "act");
  const actSupervised = supervised.find((g) => g.level === "act");

  assert.equal(actAssisted.allowedNow, false, "Assisted must not be able to act");
  assert.equal(actSupervised.allowedNow, true, "Supervised must be able to act");
  assert.deepEqual(actAssisted.abilities, actSupervised.abilities,
    "the abilities themselves don't change with autonomy — only whether they're permitted");
});

test("every displayed ability has a human label, not a tool name", () => {
  // The labels moved out of a hand-kept map in server.js into src/skills.js,
  // which is now the single roster. Reading the module rather than regexing
  // the file also means this checks what the route actually renders from.
  const skills = require("../src/skills");
  const all = new Set(guard.ORDER.flatMap((l) => guard.LEVELS[l]));
  const missing = [...all].filter((name) => !(skills.CATALOGUE[name] || {}).label);
  assert.deepEqual(missing, [],
    "these would render as raw tool names to a customer — add them to skills.CATALOGUE:\n  " + missing.join("\n  "));
});

test("a locked employee is reported as unable to act", () => {
  // Harper has no phone backend. Even set to autonomous she must not read as
  // operational, because `enabled` is what the guard checks.
  const harper = employees.DEFINITIONS.find((d) => d.id === "receptionist");
  assert.equal(harper.ready, false, "Harper is the not-ready employee this guards");
  assert.equal(guard.allows("receptionist", "act"), false,
    "a disabled employee must not be permitted to act, whatever the UI shows");
});

/* ---- the block is an editor now ----------------------------------------
   It used to be a receipt: a list of what the employee already had, with a
   note saying it deliberately wasn't editable. The allowlist moved into
   storage, so these pin the two things that turns it into a working editor
   without turning it into a lie. */

test("the editor is sent the skills the employee does NOT have", () => {
  // A list of only-granted abilities can't be an editor — there would be
  // nothing to tick. This is the difference between the old block and the
  // new one, so it gets its own test.
  const skills = require("../src/skills");
  const tenant = require("../src/tenant");
  tenant.run("perm-edit", () => {
    const granted = new Set(skills.forEmployee("support"));   // Riley: one skill
    const offered = skills.editableTools();
    assert.ok(offered.length > granted.size,
      "there must be skills left to add, or the checkboxes are all ticked and inert");
    assert.ok(offered.includes("create_post") && !granted.has("create_post"),
      "a skill Riley lacks has to be offered");
  });
});

test("ticking a box is the same write the health page reads back", () => {
  // The editor PATCHes tools; the health page reports blocked skills from
  // the same resolved list. If those ever diverge the owner ticks something
  // and the health card disagrees with them.
  const skills = require("../src/skills");
  const health = require("../src/health");
  const tenant = require("../src/tenant");
  tenant.run("perm-edit2", () => {
    employees.updateEmployee("support", { enabled: true, mode: "assisted", tools: ["publish_website"] });
    assert.deepEqual(skills.forEmployee("support"), ["publish_website"]);
    const card = health.teamHealth().team.find((t) => t.id === "support");
    assert.equal(card.skillCount, 1);
    assert.ok(card.blocked.some((b) => b.key === "publish_website"),
      "the health page must show what the editor just granted, including that it can't run yet");
  });
});

test("the shared floor is offered as granted and never as editable", () => {
  const skills = require("../src/skills");
  for (const name of skills.SHARED) {
    assert.ok(!skills.editableTools().includes(name),
      `${name} must not appear among the tickable skills`);
  }
  assert.equal(skills.SHARED.length, 10);
});
