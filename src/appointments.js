// The booking rules, in one place.
//
// These lived inline in two server.js handlers and had drifted apart: POST
// refused a booking that overlapped an existing one, PATCH did not. So the
// clash check the Appointments page advertises ("checks for clashes first")
// was true when you booked and false when you dragged the same booking on top
// of another one. Same rule, one implementation, tested.
//
// The second thing this fixes: PATCH only ever read `when` and `status`, so
// the edit form's name, phone and service boxes saved nothing. A control that
// doesn't change anything is worse than no control, so either the server
// accepts those fields or the form shouldn't offer them. It accepts them.

const { resolveWhen, formatWhen } = require("./tools");

// Free-text fields an edit is allowed to change. Deliberately not a spread of
// req.body: `id`, `createdAt` and `createdBy` are the record's own history and
// a PATCH must not be able to rewrite them.
const EDITABLE = ["customer_name", "phone", "service"];

const MIN_MINUTES = 5;
const MAX_MINUTES = 8 * 60;
const DEFAULT_MINUTES = 60;

// An ISO-ish string from a date/time picker is taken literally; anything else
// is natural language from the phone or chat path ("tuesday 2pm").
function parseWhen(text, now) {
  if (text instanceof Date) return isNaN(text) ? null : text;
  if (typeof text !== "string" || !text.trim()) return null;
  const d = /^\d{4}-\d{2}-\d{2}T/.test(text) ? new Date(text) : resolveWhen(text, now);
  return d && !isNaN(d) ? d : null;
}

function minutesOf(appt) {
  return appt.durationMinutes || DEFAULT_MINUTES;
}

// Half-open overlap: a booking ending at 10:00 and one starting at 10:00 are
// back-to-back, not a clash.
function findClash(appts, startMs, minutes, excludeId) {
  const endMs = startMs + minutes * 60e3;
  return appts.find((a) => {
    if (a.id === excludeId) return false;
    if (a.status === "cancelled") return false;
    const s = new Date(a.startsAt).getTime();
    return s < endMs && s + minutesOf(a) * 60e3 > startMs;
  }) || null;
}

function readDuration(raw) {
  const d = Number(raw);
  if (!Number.isFinite(d) || d < MIN_MINUTES || d > MAX_MINUTES) return null;
  return Math.round(d);
}

// Validate a brand-new booking. Returns { record } or { error }.
function buildNew(appts, body, now = new Date(), newId = () => "appt_x") {
  const name = String(body.customer_name || "").trim();
  const service = String(body.service || "").trim();
  if (!name || !service || !body.when) {
    return { error: "customer_name, service and when are required." };
  }
  const when = parseWhen(body.when, now);
  if (!when) return { error: `Couldn't use the time "${body.when}".` };
  if (when <= now) return { error: "That time has already passed." };

  const minutes = body.durationMinutes === undefined
    ? DEFAULT_MINUTES
    : readDuration(body.durationMinutes);
  if (minutes === null) return { error: "Pick a duration between 5 minutes and 8 hours." };

  const clash = findClash(appts, when.getTime(), minutes, null);
  if (clash) return { error: `Clashes with ${clash.customer_name} at ${formatWhen(clash.startsAt)}.` };

  return {
    record: {
      id: newId(),
      customer_name: name,
      phone: String(body.phone || "").trim(),
      service,
      startsAt: when.toISOString(),
      durationMinutes: minutes,
      status: "booked",
      createdAt: now.toISOString(),
      // Who actually made this. Both writers used to hardcode "manual", so a
      // booking Harper took on the phone was indistinguishable from one the
      // owner typed in. The caller says; "manual" stays the default.
      createdBy: body.createdBy === "harper" ? "harper" : "manual",
    },
  };
}

// Apply an edit in place. Returns { changes:[] } or { error }.
function applyEdit(appt, appts, body, now = new Date()) {
  const changes = [];

  for (const f of EDITABLE) {
    if (typeof body[f] !== "string") continue;
    const v = body[f].trim();
    if (f === "customer_name" && !v) return { error: "A customer name is required." };
    if (f === "service" && !v) return { error: "A service is required." };
    if (v !== appt[f]) { appt[f] = v; changes.push(f); }
  }

  let minutes = minutesOf(appt);
  if (body.durationMinutes !== undefined) {
    const d = readDuration(body.durationMinutes);
    if (d === null) return { error: "Pick a duration between 5 minutes and 8 hours." };
    minutes = d;
  }

  let start = new Date(appt.startsAt);
  if (body.when) {
    const w = parseWhen(body.when, now);
    if (!w) return { error: `Couldn't use the time "${body.when}".` };
    if (w <= now) return { error: "That time has already passed." };
    start = w;
  }

  const moved = start.getTime() !== new Date(appt.startsAt).getTime();
  const relengthed = minutes !== minutesOf(appt);
  if (moved || relengthed) {
    const clash = findClash(appts, start.getTime(), minutes, appt.id);
    if (clash) return { error: `Clashes with ${clash.customer_name} at ${formatWhen(clash.startsAt)}.` };
    appt.startsAt = start.toISOString();
    appt.durationMinutes = minutes;
    if (moved) {
      // Rescheduling a cancelled booking puts it back on the calendar —
      // otherwise it would move but stay invisible.
      appt.status = "booked";
      changes.push("time");
    }
    if (relengthed) changes.push("duration");
  }

  if (body.status === "cancelled" || body.status === "completed") {
    if (appt.status !== body.status) {
      appt.status = body.status;
      changes.push("status:" + body.status);
    }
  }

  return { changes };
}

module.exports = {
  EDITABLE, MIN_MINUTES, MAX_MINUTES, DEFAULT_MINUTES,
  parseWhen, findClash, buildNew, applyEdit, minutesOf,
};
