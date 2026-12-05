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
  // The labels live in server.js; read them rather than duplicating the map.
  const src = fs.readFileSync(path.join(__dirname, "..", "server.js"), "utf8");
  const block = src.slice(src.indexOf("const TOOL_LABELS"), src.indexOf("app.get(\"/api/employees/:id/permissions\""));
  const all = new Set(guard.ORDER.flatMap((l) => guard.LEVELS[l]));
  const missing = [...all].filter((name) => !new RegExp("\\b" + name + ":").test(block));
  assert.deepEqual(missing, [],
    "these would render as raw tool names to a customer — add them to TOOL_LABELS:\n  " + missing.join("\n  "));
});

test("a locked employee is reported as unable to act", () => {
  // Harper has no phone backend. Even set to autonomous she must not read as
  // operational, because `enabled` is what the guard checks.
  const harper = employees.DEFINITIONS.find((d) => d.id === "receptionist");
  assert.equal(harper.ready, false, "Harper is the not-ready employee this guards");
  assert.equal(guard.allows("receptionist", "act"), false,
    "a disabled employee must not be permitted to act, whatever the UI shows");
});
