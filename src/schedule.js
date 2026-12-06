// Per-employee working hours — the timetable, as a real record.
//
// The AI Team page grew a weekly grid, and a grid that only draws itself is
// the fake control this product keeps refusing to ship. So the hours live on
// the employee's state record next to `enabled` and `mode`, and `src/guard.js`
// reads them: outside its hours an employee is treated as off duty for
// anything that writes, exactly as if it had been paused.
//
// Shape, stored per employee as `schedule`:
//
//   null                                   always on — the default, and what
//                                          every existing account has, so
//                                          adding this changed nobody's
//                                          behaviour on the way in.
//   { days: { mon: [[9,17]], sat: [] } }   half-open hour ranges in business
//                                          local time: [9,17) is 9am until
//                                          5pm. A missing day is a day off.
//
// Hours, not minutes, because the grid the customer edits is hourly and a
// record that can express 09:37 would be a record the UI can't show.
//
// Times are resolved in the business timezone from `profile.timezone` — the
// one that shipped with Settings. There is no second copy of it here: a
// schedule with no timezone falls back to the server's clock and says so.

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LABEL = { sun: "Sunday", mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday" };
const SHORT = { sun: "Sun", mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat" };

// Monday-first, because that is how a working week reads on a timetable.
const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

// A sensible starting point when somebody switches a 24/7 employee onto
// hours for the first time: weekday business hours, nothing at the weekend.
const BUSINESS_HOURS = { days: { mon: [[9, 17]], tue: [[9, 17]], wed: [[9, 17]], thu: [[9, 17]], fri: [[9, 17]] } };

function isAlways(schedule) {
  return !schedule || !schedule.days;
}

/**
 * Validate and tidy whatever the client sent.
 *
 * Ranges are clamped to 0..24, dropped if empty, sorted, and merged when they
 * touch — so the grid sending [[9,12],[12,17]] is stored as [[9,17]] and two
 * different click paths to the same week can't produce two different records.
 *
 * Returns null for "always on" so the stored default stays absent rather
 * than a 168-cell object that means the same thing.
 */
function normalise(input) {
  if (input == null || input === true) return null;
  if (typeof input !== "object" || Array.isArray(input)) throw new Error("A schedule needs to be an object of days.");
  const src = input.days && typeof input.days === "object" ? input.days : input;
  const days = {};
  let total = 0;
  for (const day of DAYS) {
    const raw = src[day];
    if (raw == null) continue;
    if (!Array.isArray(raw)) throw new Error(`"${day}" needs to be a list of hour ranges.`);
    const ranges = [];
    for (const r of raw) {
      if (!Array.isArray(r) || r.length !== 2) throw new Error(`"${day}" has a range that isn't [from, to].`);
      let [from, to] = r.map(Number);
      if (!Number.isFinite(from) || !Number.isFinite(to)) throw new Error(`"${day}" has a range that isn't numbers.`);
      from = Math.max(0, Math.min(24, Math.trunc(from)));
      to = Math.max(0, Math.min(24, Math.trunc(to)));
      if (to <= from) continue;                       // empty or inverted — drop it
      ranges.push([from, to]);
    }
    ranges.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push(r);
    }
    days[day] = merged;
    total += merged.reduce((n, r) => n + (r[1] - r[0]), 0);
  }
  // Every hour of every day selected is "always on" said the long way.
  if (total === 168) return null;
  return { days };
}

// Cached per zone: Intl formatters are not cheap and the guard is on the hot
// path of every tool call.
const FORMATTERS = new Map();
function formatterFor(tz) {
  if (FORMATTERS.has(tz)) return FORMATTERS.get(tz);
  let fmt = null;
  if (tz) {
    try {
      fmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", hour: "numeric", hourCycle: "h23" });
    } catch {
      fmt = null;                                     // unknown zone — fall back below
    }
  }
  FORMATTERS.set(tz, fmt);
  return fmt;
}

/**
 * Where `at` falls in the business week: { day: "mon", hour: 0..23 }.
 * An unset or unrecognised timezone uses the server's own clock, which is the
 * old behaviour and is what `tzKnown` reports so the UI can admit it.
 */
function localSlot(at, tz) {
  const fmt = formatterFor(tz);
  if (!fmt) {
    return { day: DAYS[at.getDay()], hour: at.getHours(), tzKnown: false };
  }
  let day = null, hour = null;
  for (const part of fmt.formatToParts(at)) {
    if (part.type === "weekday") day = part.value.slice(0, 3).toLowerCase();
    if (part.type === "hour") hour = parseInt(part.value, 10);
  }
  // h23 still reports midnight as 24 on some engines.
  if (hour === 24) hour = 0;
  if (!DAYS.includes(day) || !Number.isFinite(hour)) {
    return { day: DAYS[at.getDay()], hour: at.getHours(), tzKnown: false };
  }
  return { day, hour, tzKnown: true };
}

function coversHour(schedule, day, hour) {
  if (isAlways(schedule)) return true;
  const ranges = schedule.days[day];
  if (!Array.isArray(ranges)) return false;
  return ranges.some(([from, to]) => hour >= from && hour < to);
}

function isOnDuty(schedule, tz, at = new Date()) {
  if (isAlways(schedule)) return true;
  const slot = localSlot(at, tz);
  return coversHour(schedule, slot.day, slot.hour);
}

/**
 * The next hour this employee is due on, as a business-local slot, or null if
 * the schedule never puts it on duty. Walks forward an hour at a time and
 * re-resolves the zone at each step, so a DST change can't shift the answer.
 */
function nextOnDuty(schedule, tz, at = new Date()) {
  if (isAlways(schedule)) return null;
  const start = new Date(at.getTime());
  for (let i = 1; i <= 24 * 7; i++) {
    const t = new Date(start.getTime() + i * 3600e3);
    const slot = localSlot(t, tz);
    if (coversHour(schedule, slot.day, slot.hour)) {
      return { day: slot.day, hour: slot.hour, label: `${LABEL[slot.day]} at ${hourLabel(slot.hour)}`, at: t };
    }
  }
  return null;
}

function hourLabel(h) {
  if (h === 0) return "midnight";
  if (h === 12) return "midday";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function rangeLabel([from, to]) {
  return `${hourLabel(from)}–${to === 24 ? "midnight" : hourLabel(to)}`;
}

/**
 * A one-line summary for the card and the refusal message: consecutive days
 * with identical hours collapse, so five identical weekdays read
 * "Mon–Fri 9am–5pm" rather than five repeats of the same thing.
 */
function describe(schedule) {
  if (isAlways(schedule)) return "Always on";
  const groups = [];
  for (const day of WEEK) {
    const ranges = schedule.days[day] || [];
    if (!ranges.length) continue;
    const key = ranges.map(rangeLabel).join(", ");
    const last = groups[groups.length - 1];
    if (last && last.key === key && WEEK.indexOf(day) === WEEK.indexOf(last.to) + 1) last.to = day;
    else groups.push({ from: day, to: day, key });
  }
  if (!groups.length) return "Never on duty";
  return groups
    .map((g) => (g.from === g.to ? SHORT[g.from] : `${SHORT[g.from]}–${SHORT[g.to]}`) + " " + g.key)
    .join(" · ");
}

// Total hours a week, for the page to show what was actually selected.
function weeklyHours(schedule) {
  if (isAlways(schedule)) return 168;
  return DAYS.reduce((n, day) => n + (schedule.days[day] || []).reduce((m, r) => m + (r[1] - r[0]), 0), 0);
}

module.exports = {
  DAYS, WEEK, LABEL, SHORT, BUSINESS_HOURS,
  normalise, isAlways, isOnDuty, nextOnDuty, coversHour, localSlot,
  describe, weeklyHours, hourLabel,
};
