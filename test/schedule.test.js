// Working hours — the timetable, and the wall it puts up.
//
// The AI Team page grew a weekly grid. A grid that only draws itself is the
// fake control this product keeps refusing to ship, so the hours are stored
// and src/guard.js reads them. These tests are the two halves of that: the
// record normalises to one shape, and off-shift genuinely stops work.
//
// The backwards-compatibility test matters most. Every account that existed
// before this had no schedule, and "no schedule" has to keep meaning "always
// on" — otherwise shipping this silently muted six employees per customer.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-sched-"));

const schedule = require("../src/schedule");
const guard = require("../src/guard");
const employees = require("../src/employees");
const store = require("../src/store");
const tenant = require("../src/tenant");

const ACCOUNT = "schedule-test";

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

const WEEKDAYS_9_5 = { days: { mon: [[9, 17]], tue: [[9, 17]], wed: [[9, 17]], thu: [[9, 17]], fri: [[9, 17]] } };
const NEVER = { days: {} };
// A Wednesday. 02:00 UTC is 10:00 in Perth — inside 9–5 there, outside it here.
const WED_0200_UTC = new Date("2026-06-03T02:00:00Z");

/* ---------- the record ---------- */

test("ranges that touch are stored as one, so two click paths can't make two records", () => {
  const out = schedule.normalise({ days: { mon: [[12, 17], [9, 12]] } });
  assert.deepStrictEqual(out.days.mon, [[9, 17]]);
});

test("an inverted or empty range is dropped rather than stored", () => {
  const out = schedule.normalise({ days: { mon: [[17, 9], [10, 10], [9, 11]] } });
  assert.deepStrictEqual(out.days.mon, [[9, 11]]);
});

test("hours are clamped to the day and truncated to the hour", () => {
  const out = schedule.normalise({ days: { mon: [[-5, 99]], tue: [[9.7, 17.2]] } });
  assert.deepStrictEqual(out.days.mon, [[0, 24]]);
  assert.deepStrictEqual(out.days.tue, [[9, 17]]);
});

test("every hour of every day collapses to null — 'always on' has one spelling", () => {
  const all = { days: {} };
  for (const d of schedule.DAYS) all.days[d] = [[0, 24]];
  assert.strictEqual(schedule.normalise(all), null);
  assert.strictEqual(schedule.normalise(null), null);
});

test("a malformed week is refused, not quietly stored", () => {
  assert.throws(() => schedule.normalise({ days: { mon: "9-5" } }), /list of hour ranges/);
  assert.throws(() => schedule.normalise({ days: { mon: [[9]] } }), /isn't \[from, to\]/);
  assert.throws(() => schedule.normalise("weekdays"), /object of days/);
});

test("identical consecutive days collapse in the summary", () => {
  assert.strictEqual(schedule.describe(WEEKDAYS_9_5), "Mon–Fri 9am–5pm");
  assert.strictEqual(schedule.describe(null), "Always on");
  assert.strictEqual(schedule.describe(NEVER), "Never on duty");
  assert.strictEqual(
    schedule.describe({ days: { mon: [[9, 17]], sat: [[10, 14]] } }),
    "Mon 9am–5pm · Sat 10am–2pm",
  );
});

test("midnight and midday are named, not printed as 0am and 12pm", () => {
  assert.strictEqual(schedule.describe({ days: { mon: [[0, 12]] } }), "Mon midnight–midday");
  assert.strictEqual(schedule.describe({ days: { mon: [[18, 24]] } }), "Mon 6pm–midnight");
});

/* ---------- reading the clock ---------- */

test("the business timezone decides the answer, not the server's clock", () => {
  assert.strictEqual(schedule.isOnDuty(WEEKDAYS_9_5, "Australia/Perth", WED_0200_UTC), true);
  assert.strictEqual(schedule.isOnDuty(WEEKDAYS_9_5, "UTC", WED_0200_UTC), false);
});

test("an unknown timezone falls back to the server clock and admits it", () => {
  const slot = schedule.localSlot(WED_0200_UTC, "Mars/Olympus_Mons");
  assert.strictEqual(slot.tzKnown, false);
  assert.strictEqual(schedule.localSlot(WED_0200_UTC, "UTC").tzKnown, true);
});

test("the next shift is reported so a refusal can say when", () => {
  const next = schedule.nextOnDuty(WEEKDAYS_9_5, "UTC", WED_0200_UTC);
  assert.strictEqual(next.day, "wed");
  assert.strictEqual(next.hour, 9);
  assert.strictEqual(next.label, "Wednesday at 9am");
  // Friday evening rolls over the weekend to Monday.
  const fri = schedule.nextOnDuty(WEEKDAYS_9_5, "UTC", new Date("2026-06-05T20:00:00Z"));
  assert.strictEqual(fri.day, "mon");
  assert.strictEqual(schedule.nextOnDuty(null, "UTC", WED_0200_UTC), null);
  assert.strictEqual(schedule.nextOnDuty(NEVER, "UTC", WED_0200_UTC), null);
});

test("weekly hours count what was actually selected", () => {
  assert.strictEqual(schedule.weeklyHours(WEEKDAYS_9_5), 40);
  assert.strictEqual(schedule.weeklyHours(null), 168);
  assert.strictEqual(schedule.weeklyHours(NEVER), 0);
});

/* ---------- the wall ---------- */

test("no schedule still means always on — existing accounts were not muted", () => {
  setEmployee("social", { enabled: true, mode: "supervised", schedule: null });
  assert.strictEqual(check("social", "create_post").ok, true);
  assert.strictEqual(check("social", "schedule_post").ok, true);
});

test("off shift stops work, and says when they're back", () => {
  setEmployee("social", { enabled: true, mode: "supervised", schedule: NEVER });
  const out = check("social", "create_post");
  assert.strictEqual(out.ok, false);
  assert.match(out.content, /outside their working hours/);
  assert.match(out.content, /AI Team page/);
});

test("off shift can still look, the same as being paused", () => {
  setEmployee("social", { enabled: true, mode: "autonomous", schedule: NEVER });
  assert.strictEqual(check("social", "get_knowledge").ok, true);
  assert.strictEqual(check("social", "list_scheduled_posts").ok, true);
});

test("full autonomy is not a way round the roster", () => {
  setEmployee("web", { enabled: true, mode: "autonomous", schedule: NEVER });
  // publish_website is the most expensive thing in the product.
  assert.strictEqual(check("web", "publish_website").ok, false);
  assert.strictEqual(check("web", "edit_website").ok, false);
});

test("being paused is reported as paused, not as off shift", () => {
  setEmployee("sales", { enabled: false, mode: "autonomous", schedule: NEVER });
  const out = check("sales", "create_lead");
  assert.strictEqual(out.ok, false);
  assert.match(out.content, /switched off/);
});

test("the owner sets the hours — the AI cannot widen its own", () => {
  const { makeHandlers } = require("../src/tools");
  setEmployee("social", { enabled: true, mode: "autonomous", schedule: NEVER });
  tenant.run(ACCOUNT, () => {
    // the owner driving directly — no employee id, so the guard is not the
    // thing stopping this; manage_employee simply has no way to say "hours"
    makeHandlers(undefined, undefined)
      .manage_employee({ id: "social", enabled: true, mode: "autonomous", schedule: null });
  });
  const after = tenant.run(ACCOUNT, () => employees.getState("social"));
  assert.deepStrictEqual(after.schedule, NEVER, "manage_employee must not touch working hours");
});

test("a schedule survives a round trip through the store unchanged", () => {
  tenant.run(ACCOUNT, () => {
    employees.updateEmployee("manager", { schedule: { days: { mon: [[9, 12], [12, 17]] } } });
  });
  const after = tenant.run(ACCOUNT, () => employees.getState("manager"));
  assert.deepStrictEqual(after.schedule, { days: { mon: [[9, 17]] } });
});
