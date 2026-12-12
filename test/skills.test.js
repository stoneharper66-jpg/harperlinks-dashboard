/* Skills are editable now, which is only worth anything if editing one
   changes what actually happens. These tests are mostly about that: that the
   list the owner drags into is the same list the model is handed and the same
   list the router scores on, and that "reset" really is the preset rather
   than a remembered copy of it. */
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-skills-"));
process.env.HARPERLINKS_DATA_DIR = DIR;

const tenant = require("../src/tenant");
const skills = require("../src/skills");
const employees = require("../src/employees");
const engine = require("../src/engine");
const router = require("../src/router");
const guard = require("../src/guard");
const { toolSchemas } = require("../src/tools");

let seq = 0;
function inAccount(fn) {
  // a fresh account per test so one test's edits can't colour another's
  return tenant.run("acct-" + ++seq, fn);
}
const namesFor = (id) => engine.toolsFor(id).map((t) => t.name);

/* ---- the roster matches reality ---------------------------------------- */

test("the catalogue names exactly the tools that exist", () => {
  // src/skills.js cannot require src/tools.js without closing a require cycle
  // (tools -> guard -> employees -> skills), so it keeps its own roster. This
  // is the test that stops the two drifting.
  const real = toolSchemas.map((t) => t.name).sort();
  const catalogued = skills.allTools().slice().sort();
  assert.deepEqual(catalogued, real,
    "every tool needs a catalogue entry and every entry needs a tool");
});

test("every skill has a label and a group a person could read", () => {
  for (const name of skills.allTools()) {
    const e = skills.CATALOGUE[name];
    assert.ok(e && e.label && e.label !== name, `${name} needs a human label`);
    assert.ok(e.group, `${name} needs a group`);
  }
});

test("the shared floor is granted to everyone and is not editable", () => {
  for (const name of skills.SHARED) {
    assert.equal(skills.editableTools().includes(name), false,
      `${name} is part of the floor and must not be offered as removable`);
  }
  inAccount(() => {
    for (const id of Object.keys(skills.PRESETS)) {
      const granted = namesFor(id);
      for (const name of skills.SHARED) {
        assert.ok(granted.includes(name), `${id} must always hold ${name}`);
      }
    }
  });
});

test("the shared floor cannot change anything a customer sees", () => {
  // The reason it is not editable: nothing in it is above "prepare", so
  // granting it to everyone can't book, publish or send on its own.
  for (const name of skills.SHARED) {
    const level = guard.levelOf(name);
    assert.ok(level === "read" || level === "prepare",
      `${name} is in the always-on floor but is ${level} — it must not be`);
  }
});

/* ---- presets ------------------------------------------------------------ */

test("an untouched account behaves exactly as it did before skills existed", () => {
  inAccount(() => {
    // the presets are the old engine.EMPLOYEE_TOOLS, verbatim
    assert.deepEqual(skills.forEmployee("social").slice().sort(),
      ["create_post", "generate_image", "generate_photo", "generate_video", "get_insights",
       "ingest_website", "list_scheduled_posts", "schedule_post", "update_post", "make_videos", "post_now", "cancel_posts"].sort());
    // support can now look customers up and update them, not just add them
    assert.deepEqual(skills.forEmployee("support"), ["create_lead", "list_leads", "update_lead", "list_appointments"]);
    assert.equal(skills.isCustomised("social"), false);
  });
});

test("the manager holds everything, and says so by id not by counting", () => {
  inAccount(() => {
    assert.equal(skills.isGeneralist("manager"), true);
    assert.equal(skills.forEmployee("manager").length, skills.editableTools().length);
    assert.equal(skills.isGeneralist("social"), false);
  });
});

/* ---- editing actually changes behaviour --------------------------------- */

test("granting a skill puts it in the model's hands", () => {
  inAccount(() => {
    assert.ok(!namesFor("support").includes("create_post"), "Riley starts without it");
    employees.updateEmployee("support", { tools: ["create_lead", "create_post"] });
    assert.ok(namesFor("support").includes("create_post"),
      "the tool the owner granted must reach the model's schema");
  });
});

test("removing a skill takes it out of the model's hands", () => {
  inAccount(() => {
    assert.ok(namesFor("social").includes("create_post"));
    employees.updateEmployee("social", { tools: ["get_insights"] });
    const after = namesFor("social");
    assert.ok(!after.includes("create_post"), "a removed skill must not be offered");
    assert.ok(after.includes("get_insights"), "a kept skill stays");
    assert.ok(after.includes("get_knowledge"), "the shared floor survives");
  });
});

test("granting a skill moves the routing with it", () => {
  inAccount(() => {
    // Sage owns posts out of the box, so "write me a post" goes to her.
    employees.updateEmployee("social", { enabled: true, mode: "assisted" });
    const before = router.route("write me a post for next week");
    assert.equal(before.employee, "social");

    // Hand posting to Riley alone and the same sentence must follow it.
    employees.updateEmployee("social", { tools: [] });
    employees.updateEmployee("support", { enabled: true, tools: ["create_post"] });
    const after = router.route("write me a post for next week");
    assert.equal(after.employee, "support",
      "routing is derived from the skill list, so moving a skill moves the work");
  });
});

test("the generalist is still never routed to, even after editing", () => {
  inAccount(() => {
    employees.updateEmployee("manager", { enabled: true, tools: ["create_post"] });
    employees.updateEmployee("social", { tools: [] });
    const r = router.route("write me a post");
    assert.notEqual(r.employee, "manager",
      "Darcy is the fallback; scoring them would win every turn");
  });
});

/* ---- reset -------------------------------------------------------------- */

test("reset restores the preset rather than a remembered copy", () => {
  inAccount(() => {
    const original = skills.forEmployee("social");
    employees.updateEmployee("social", { tools: ["create_lead"] });
    assert.equal(skills.isCustomised("social"), true);
    assert.deepEqual(skills.forEmployee("social"), ["create_lead"]);

    employees.updateEmployee("social", { tools: null });
    assert.equal(skills.isCustomised("social"), false, "the override is gone, not emptied");
    assert.deepEqual(skills.forEmployee("social"), original);
  });
});

test("an empty list is a real choice and is not the same as reset", () => {
  inAccount(() => {
    employees.updateEmployee("social", { tools: [] });
    assert.equal(skills.isCustomised("social"), true,
      "'nothing but the floor' is a deliberate setting, not an absent one");
    assert.deepEqual(skills.forEmployee("social"), []);
    // and it still holds the floor, so it is not bricked
    assert.deepEqual(namesFor("social").slice().sort(), skills.SHARED.slice().sort());
  });
});

test("a save answers with the same shape a read does", () => {
  // The editor repaints from the PATCH reply rather than re-fetching, so a
  // reply missing toolsCustomised silently loses the Reset button — which is
  // exactly what happened the first time this page was wired up.
  inAccount(() => {
    const saved = employees.updateEmployee("support", { tools: ["create_post"] });
    const read = employees.getEmployees().find((e) => e.id === "support");
    for (const key of ["tools", "toolsCustomised", "generalist"]) {
      assert.deepEqual(saved[key], read[key], `PATCH and GET disagree about ${key}`);
    }
    assert.equal(saved.toolsCustomised, true);
  });
});

test("a reset answers with the preset, not with nothing", () => {
  inAccount(() => {
    employees.updateEmployee("social", { tools: ["create_lead"] });
    const reply = employees.updateEmployee("social", { tools: null });
    assert.ok(reply.tools.length > 1,
      "the reply has to carry the restored preset, or the page paints an empty card");
    assert.equal(reply.toolsCustomised, false);
    assert.deepEqual(reply.tools, skills.presetFor("social"));
  });
});

/* ---- validation --------------------------------------------------------- */

test("an invented skill is refused rather than silently dropped", () => {
  inAccount(() => {
    assert.throws(() => employees.updateEmployee("social", { tools: ["fly_to_the_moon"] }),
      /no skill called/i,
      "a typo that quietly removed a skill would be worse than an error");
  });
});

test("a shared skill in the list is accepted and not stored twice", () => {
  inAccount(() => {
    employees.updateEmployee("social", { tools: ["get_knowledge", "create_post", "create_post"] });
    assert.deepEqual(skills.forEmployee("social"), ["create_post"],
      "the floor is already granted, and a duplicate is not an error");
  });
});

test("a skill that no longer exists is ignored, not crashed on", () => {
  inAccount(() => {
    // simulating a tool being deleted from tools.js after someone stored it
    const store = require("../src/store");
    store.saveCol("employees", [{ id: "social", tools: ["create_post", "a_deleted_tool"] }]);
    assert.deepEqual(skills.forEmployee("social"), ["create_post"]);
  });
});

test("editing skills does not disturb the other settings", () => {
  inAccount(() => {
    employees.updateEmployee("social", { enabled: true, mode: "supervised" });
    employees.updateEmployee("social", { tools: ["create_post"] });
    const state = employees.getState("social");
    assert.equal(state.enabled, true);
    assert.equal(state.mode, "supervised");
  });
});

/* ---- the guard still outranks the owner --------------------------------- */

test("a granted skill is still refused when autonomy does not reach it", () => {
  inAccount(() => {
    // The owner can hand out skills. They cannot hand out permission to use
    // one beyond the employee's mode — that stays with the guard, which is
    // why the editor has to show the ceiling as well as the list.
    employees.updateEmployee("support", { enabled: true, mode: "assisted", tools: ["publish_website"] });
    assert.ok(namesFor("support").includes("publish_website"), "granted...");
    assert.equal(guard.check("support", "publish_website").ok, false,
      "...but still refused at the moment of use, because assisted stops at prepare");

    employees.updateEmployee("support", { mode: "autonomous" });
    assert.equal(guard.check("support", "publish_website").ok, true,
      "and permitted once the mode reaches it");
  });
});

test("one account's skills are not another's", () => {
  tenant.run("acct-a", () => employees.updateEmployee("social", { tools: [] }));
  tenant.run("acct-b", () => {
    assert.ok(skills.forEmployee("social").length > 0,
      "an edit in one account must not reach another");
  });
});
