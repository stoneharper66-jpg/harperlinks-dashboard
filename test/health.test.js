/* Team health. The thing worth testing here isn't the arithmetic, it's the
   judgement: a page that shouts about a perfectly normal account teaches the
   owner to ignore it, and then it is worse than not existing. So most of
   these pin WHICH states count as a problem and which are merely true. */
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-health-"));
process.env.HARPERLINKS_DATA_DIR = DIR;

const tenant = require("../src/tenant");
const health = require("../src/health");
const employees = require("../src/employees");
const store = require("../src/store");
const { toolSchemas } = require("../src/tools");

let seq = 0;
const inAccount = (fn) => tenant.run("health-" + ++seq, fn);
function notReady(id, fn) {
  const def = employees.DEFINITIONS.find((d) => d.id === id);
  const was = def.ready;
  def.ready = false;
  try { return fn(); } finally { def.ready = was; }
}
const find = (h, id) => h.team.find((t) => t.id === id);
const check = (t, key) => t.checks.find((c) => c.key === key);

/* ---- shape ---- */

test("every employee gets the same five checks, in the same order", () => {
  inAccount(() => {
    const h = health.teamHealth();
    assert.equal(h.team.length, 6);
    const keys = ["setup", "on", "shift", "autonomy", "work"];
    for (const t of h.team) {
      assert.deepEqual(t.checks.map((c) => c.key), keys,
        `${t.name} must carry the same five rows — the cards are a grid and a
         missing row makes them different heights`);
      for (const c of t.checks) {
        assert.ok(["ok", "info", "bad"].includes(c.tone), `${c.key} tone`);
        assert.ok(c.label && c.detail, `${c.key} needs a label and a detail`);
      }
    }
  });
});

test("the summary adds up to the cards", () => {
  inAccount(() => {
    const h = health.teamHealth();
    assert.equal(h.summary.checks, h.team.length * 5);
    assert.equal(h.summary.ok, h.team.reduce((n, t) => n + t.ok, 0));
    assert.equal(h.summary.needsYou, h.team.filter((t) => t.needsYou).length);
  });
});

/* ---- the judgement calls ---- */

test("a default Assisted employee is not reported as broken", () => {
  // This is the whole point. On a fresh account every employee is Assisted,
  // and Assisted holds act-level skills for approval BY DESIGN. Calling that
  // a failure would paint a healthy account red.
  inAccount(() => {
    employees.updateEmployee("social", { enabled: true, mode: "assisted" });
    const t = find(health.teamHealth(), "social");
    assert.ok(check(t, "autonomy").tone !== "bad",
      "held-for-approval is the mode working, not a fault");
    assert.equal(t.needsYou, false, "nothing here needs the owner");
    assert.match(check(t, "autonomy").detail, /Assisted means/);
  });
});

test("off shift is true, not a fault", () => {
  inAccount(() => {
    // a schedule that cannot be "now" in any timezone this test runs in
    employees.updateEmployee("social", {
      enabled: true,
      schedule: { days: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } },
    });
    const t = find(health.teamHealth(), "social");
    assert.equal(check(t, "shift").tone, "info");
    assert.equal(t.needsYou, false, "a closed shop at 9pm is not a problem to fix");
  });
});

test("a quiet week is true, not a fault", () => {
  inAccount(() => {
    employees.updateEmployee("social", { enabled: true });
    const t = find(health.teamHealth(), "social");
    assert.equal(check(t, "work").tone, "info");
    assert.match(check(t, "work").detail, /hasn't done anything yet|Nothing in the last 7 days/i);
  });
});

test("paused and not-set-up are the two things that do need you", () => {
  inAccount(() => {
    employees.updateEmployee("social", { enabled: false });   // the customer paused Sage
    const h = health.teamHealth();
    const sage = find(h, "social");
    assert.equal(check(sage, "on").tone, "bad");
    assert.equal(sage.needsYou, true);
    assert.equal(sage.stateWord, "Paused");
    assert.ok(sage.fix, "a card that needs you has to say what to do");

  });
  // No employee is not-ready in this build any more, so borrow one to keep
  // the not-set-up path covered.
  notReady("receptionist", () => inAccount(() => {
    const harper = find(health.teamHealth(), "receptionist");
    assert.equal(check(harper, "setup").tone, "bad");
    assert.equal(harper.stateWord, "Needs setup");
    assert.match(check(harper, "setup").detail, /Waiting on/);
  }));
});

test("switching the team on clears the things that needed you", () => {
  inAccount(() => {
    for (const id of ["social", "support", "sales", "web", "manager", "receptionist"]) {
      employees.updateEmployee(id, { enabled: false });
    }
    const before = health.teamHealth().summary.needsYou;
    for (const id of ["social", "support", "sales", "web", "manager"]) {
      employees.updateEmployee(id, { enabled: true });
    }
    const after = health.teamHealth();
    assert.ok(after.summary.needsYou < before, "turning them on must register");
    // Harper was left off, so she still needs you — a switch, not a blocker
    assert.equal(find(after, "receptionist").needsYou, true);
    assert.equal(find(after, "social").needsYou, false);
  });
});

/* ---- it reads real records ---- */

test("work is counted from the activity log, not invented", () => {
  inAccount(() => {
    employees.updateEmployee("social", { enabled: true });
    assert.equal(find(health.teamHealth(), "social").recentActions, 0);

    store.logActivity("published", "Posted to Facebook");
    store.logActivity("scheduled", "Queued a post for Tuesday");
    const t = find(health.teamHealth(), "social");
    assert.equal(t.recentActions, 2);
    assert.equal(check(t, "work").tone, "ok");
    assert.equal(t.stateWord, "Working");
  });
});

test("one employee's work is not counted as another's", () => {
  inAccount(() => {
    store.logActivity("published", "Posted to Facebook");   // Sage's kind of work
    const h = health.teamHealth();
    assert.equal(find(h, "social").recentActions, 1);
    assert.equal(find(h, "sales").recentActions, 0);
  });
});

test("anything older than a week stops counting", () => {
  inAccount(() => {
    const old = new Date(Date.now() - 30 * 86400000).toISOString();
    store.saveCol("activity-log", [{ at: old, type: "published", message: "ages ago" }]);
    const t = find(health.teamHealth(), "social");
    assert.equal(t.recentActions, 0, "a month ago is not this week");
    assert.equal(t.lastActionAt, old, "but it is still the last thing it did");
    assert.match(check(t, "work").detail, /Nothing in the last 7 days/);
  });
});

test("blocked skills come from the guard, and follow the mode", () => {
  inAccount(() => {
    employees.updateEmployee("web", { enabled: true, mode: "assisted" });
    const assisted = find(health.teamHealth(), "web");
    const pub = assisted.blocked.find((b) => b.key === "publish_website");
    assert.ok(pub, "Indi holds publish_website and Assisted cannot reach it");
    assert.equal(pub.needsMode, "autonomous");

    employees.updateEmployee("web", { mode: "autonomous" });
    const auto = find(health.teamHealth(), "web");
    assert.equal(auto.blocked.length, 0, "raising the mode must clear it");
    assert.equal(check(auto, "autonomy").tone, "ok");
  });
});

test("every tool the guard knows can be named in a blocked list", () => {
  // blockedSkills surfaces labels straight to the card, so a tool with no
  // catalogue entry would render as a raw identifier to a customer.
  const skills = require("../src/skills");
  for (const t of toolSchemas) {
    assert.ok((skills.CATALOGUE[t.name] || {}).label, `${t.name} needs a label`);
  }
});

test("a broken activity log degrades to zero rather than a blank page", () => {
  inAccount(() => {
    store.saveCol("activity-log", { not: "an array" });
    const h = health.teamHealth();
    assert.equal(h.team.length, 6, "the page still renders");
    assert.equal(find(h, "social").recentActions, 0);
  });
});

test("one account's health is not another's", () => {
  tenant.run("health-a", () => {
    employees.updateEmployee("social", { enabled: false });
    store.logActivity("published", "a post");
  });
  tenant.run("health-b", () => {
    const t = find(health.teamHealth(), "social");
    assert.equal(t.recentActions, 0);
    assert.equal(t.enabled, true, "pausing Sage in one account leaves her on in another");
  });
});
