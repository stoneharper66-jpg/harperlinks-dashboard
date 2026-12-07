// The booking rules.
//
// The headline test here is "rescheduling onto another booking is refused".
// Before src/appointments.js existed, POST checked for a clash and PATCH did
// not, so the double-booking the page promised to prevent was one drag away.
// If that test fails, two customers are being told to turn up at once.
//
// The second group pins that an edit actually saves. The edit form has always
// shown name, phone and service boxes; the server used to ignore all three.

const { test } = require("node:test");
const assert = require("node:assert");

const appointments = require("../src/appointments");
const { buildNew, applyEdit, findClash } = appointments;

// A fixed "now" so nothing here depends on the clock. Monday 7 Dec 2026, 8am.
const NOW = new Date("2026-12-07T08:00:00.000Z");
const iso = (h, m = 0) => `2026-12-07T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00.000Z`;

function appt(over = {}) {
  return Object.assign({
    id: "a1",
    customer_name: "Jane Mitchell",
    phone: "0412 334 221",
    service: "Initial consult",
    startsAt: iso(10),
    durationMinutes: 60,
    status: "booked",
    createdAt: NOW.toISOString(),
    createdBy: "manual",
  }, over);
}

/* ---- clashes: the same rule on both paths ---- */

test("a new booking that overlaps an existing one is refused", () => {
  const existing = [appt()]; // 10:00–11:00
  const r = buildNew(existing, {
    customer_name: "Tom", service: "Follow-up", when: iso(10, 30), durationMinutes: 60,
  }, NOW);
  assert.ok(r.error, "overlapping booking must be refused");
  assert.match(r.error, /Jane Mitchell/, "the error should name who it clashes with");
});

test("rescheduling onto another booking is refused too", () => {
  // This is the one that was broken: PATCH had no clash check at all.
  const jane = appt();                                   // 10:00–11:00
  const tom = appt({ id: "a2", customer_name: "Tom", startsAt: iso(14) });
  const all = [jane, tom];

  const r = applyEdit(tom, all, { when: iso(10, 30) }, NOW);
  assert.ok(r.error, "moving Tom on top of Jane must be refused");
  assert.match(r.error, /Jane Mitchell/);
  assert.equal(tom.startsAt, iso(14), "a refused edit must not move the record");
});

test("stretching a booking into the next one is refused", () => {
  const jane = appt();                                   // 10:00–11:00
  const tom = appt({ id: "a2", customer_name: "Tom", startsAt: iso(11) }); // 11:00–12:00
  const r = applyEdit(jane, [jane, tom], { durationMinutes: 120 }, NOW);
  assert.ok(r.error, "10:00 + 2h runs into Tom at 11:00");
  assert.equal(jane.durationMinutes, 60, "a refused edit must not change the length");
});

test("back-to-back bookings are not a clash", () => {
  const jane = appt();                                   // 10:00–11:00
  const r = buildNew([jane], {
    customer_name: "Tom", service: "Follow-up", when: iso(11), durationMinutes: 60,
  }, NOW);
  assert.ok(r.record, r.error || "11:00 starts exactly when 10:00 ends");
});

test("a cancelled booking does not block the slot", () => {
  const jane = appt({ status: "cancelled" });
  const r = buildNew([jane], {
    customer_name: "Tom", service: "Follow-up", when: iso(10), durationMinutes: 60,
  }, NOW);
  assert.ok(r.record, "a cancelled booking has given up its time");
});

test("a booking never clashes with itself", () => {
  const jane = appt();
  assert.equal(findClash([jane], new Date(jane.startsAt).getTime(), 60, jane.id), null);
});

/* ---- edits actually save ---- */

test("name, phone and service edits are saved", () => {
  const a = appt();
  const r = applyEdit(a, [a], {
    customer_name: "Jane Mitchell-Okonkwo", phone: "0400 000 111", service: "Strategy session",
  }, NOW);
  assert.ok(!r.error, r.error);
  assert.equal(a.customer_name, "Jane Mitchell-Okonkwo");
  assert.equal(a.phone, "0400 000 111");
  assert.equal(a.service, "Strategy session");
});

test("an edit cannot blank the customer name", () => {
  const a = appt();
  const r = applyEdit(a, [a], { customer_name: "   " }, NOW);
  assert.ok(r.error);
  assert.equal(a.customer_name, "Jane Mitchell", "the old name must survive a refused edit");
});

test("an edit cannot rewrite the record's own history", () => {
  const a = appt();
  applyEdit(a, [a], { id: "hacked", createdAt: "2000-01-01", createdBy: "someone-else" }, NOW);
  assert.equal(a.id, "a1");
  assert.equal(a.createdAt, NOW.toISOString());
  assert.equal(a.createdBy, "manual");
});

/* ---- time handling ---- */

test("a time in the past is refused on both paths", () => {
  const past = "2026-12-07T07:00:00.000Z"; // an hour before NOW
  assert.ok(buildNew([], { customer_name: "A", service: "B", when: past }, NOW).error);
  const a = appt();
  assert.ok(applyEdit(a, [a], { when: past }, NOW).error);
});

test("rescheduling a cancelled booking puts it back on the calendar", () => {
  const a = appt({ status: "cancelled" });
  const r = applyEdit(a, [a], { when: iso(15) }, NOW);
  assert.ok(!r.error, r.error);
  assert.equal(a.status, "booked", "otherwise it moves but stays invisible");
});

test("an absurd duration is refused", () => {
  const a = appt();
  assert.ok(applyEdit(a, [a], { durationMinutes: 0 }, NOW).error);
  assert.ok(applyEdit(a, [a], { durationMinutes: 60 * 24 }, NOW).error);
  assert.ok(applyEdit(a, [a], { durationMinutes: "banana" }, NOW).error);
  assert.equal(a.durationMinutes, 60);
});

/* ---- who booked it ---- */

test("createdBy records who actually booked it", () => {
  const owner = buildNew([], { customer_name: "A", service: "B", when: iso(12) }, NOW).record;
  assert.equal(owner.createdBy, "manual");

  const harper = buildNew([], { customer_name: "A", service: "B", when: iso(13), createdBy: "harper" }, NOW).record;
  assert.equal(harper.createdBy, "harper",
    "both writers used to hardcode 'manual', so Harper's bookings were indistinguishable from the owner's");
});
