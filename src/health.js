/* Team health — is each employee actually able to do its job, and is it?
 *
 * Five checks per employee. Every one is read out of a real record: the
 * stored state, the working-hours calendar, the guard's own ceiling, and the
 * activity log. None of them is a score we invented and then dressed up — if
 * a check passes it is because something on disk says so, and the detail
 * line says which thing.
 *
 * Computed here rather than in the browser for the same reason the schedule
 * is: whether it is Tuesday 10am in the business's timezone, and whether the
 * guard would permit an action right now, are the server's answers to give.
 * A page that works them out separately will eventually disagree with the
 * thing doing the enforcing, and then it is lying.
 */
const store = require("./store");
const employees = require("./employees");
const guard = require("./guard");
const skills = require("./skills");

/* Which activity-log entries belong to whom.
 *
 * This is a heuristic, and worth being honest about: the log records a type
 * and a message, not an author, so "published" is attributed to Sage because
 * publishing is her job rather than because the row says she did it. It is
 * right in every case the app currently produces, and it is only ever used
 * to answer "has this one done anything lately", which tolerates the
 * imprecision. If entries ever carry an employee id, use that instead. */
const ACTIVITY_TYPES = {
  social: ["published", "scheduled", "content", "failed", "cancelled", "media", "updated"],
  support: ["message", "whatsapp", "sms"],
  receptionist: ["appointment", "calendar", "call"],
  sales: ["lead"],
  web: ["website", "ingested", "wordpress"],
  manager: ["research", "budget", "automation", "task", "employee", "knowledge", "memory"],
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/* The skills this employee holds that its autonomy will refuse. Granted and
   unusable is the single most confusing state the product can be in — it
   looks configured and does nothing — so it gets its own check. */
function blockedSkills(e) {
  const ceiling = guard.CEILING[e.mode] || "prepare";
  const max = guard.ORDER.indexOf(ceiling);
  return skills.forEmployee(e.id)
    .filter((name) => guard.ORDER.indexOf(guard.levelOf(name)) > max)
    .map((name) => ({
      key: name,
      label: (skills.CATALOGUE[name] || {}).label || name,
      // the lowest mode that would permit it
      needsMode: Object.keys(guard.CEILING).find(
        (m) => guard.ORDER.indexOf(guard.levelOf(name)) <= guard.ORDER.indexOf(guard.CEILING[m])
      ) || "autonomous",
    }));
}

function recentFor(id, log, since) {
  const types = ACTIVITY_TYPES[id] || [];
  if (!types.length) return { count: 0, lastAt: null };
  let count = 0, lastAt = null;
  for (const row of log) {
    if (types.indexOf(row.type) === -1) continue;
    if (!lastAt || row.at > lastAt) lastAt = row.at;
    if (row.at >= since) count++;
  }
  return { count, lastAt };
}

/* Each check has a tone, not a pass/fail, and the difference matters.
 *
 *   bad  — something is wrong and the owner has to fix it
 *   info — true, worth knowing, and entirely normal
 *   ok   — fine
 *
 * The distinction exists because of the autonomy check below. On a brand new
 * account every employee is Assisted, and Assisted means an act-level skill
 * is held rather than run — that is the whole point of the mode, not a
 * fault. Scoring it as a failure would paint a healthy default account in
 * red and teach the owner to ignore this page, which is worse than not
 * having it. Same for being off shift at 9pm, and for a quiet week.
 */
function checksFor(e, recent, blocked) {
  const needs = (e.needs || []).join(", ");
  const held = skills.forEmployee(e.id).length;
  return [
    {
      key: "setup",
      label: "Set up",
      tone: e.ready ? "ok" : "bad",
      detail: e.ready
        ? "Everything it needs is connected"
        : (needs ? "Waiting on " + needs : "Not available in this build yet"),
    },
    {
      key: "on",
      label: "Switched on",
      tone: e.enabled ? "ok" : "bad",
      detail: e.enabled ? "Running in " + e.mode + " mode" : "Paused — it won't pick anything up",
    },
    {
      key: "shift",
      label: "On shift",
      // not a fault at 9pm on a Sunday; it is the calendar doing its job
      tone: e.onDuty ? "ok" : "info",
      detail: e.onDuty
        ? (e.scheduleLabel || "Always on")
        : (e.nextOnDutyLabel ? "Back " + e.nextOnDutyLabel : "Outside its working hours"),
    },
    {
      key: "autonomy",
      label: "Acts on its own",
      tone: blocked.length === 0 ? "ok" : "info",
      detail: blocked.length === 0
        ? (held === 0 ? "Nothing beyond the shared basics"
          : held === 1 ? "Its one skill runs without asking"
          : "All " + held + " skills run without asking")
        : blocked.length + " of " + held + (blocked.length === 1 ? " skills needs" : " skills need")
          + " your say-so first — that's what "
          + e.mode.charAt(0).toUpperCase() + e.mode.slice(1) + " means",
    },
    {
      key: "work",
      label: "Working",
      // quiet is not broken — a business has quiet weeks
      tone: recent.count > 0 ? "ok" : "info",
      detail: recent.count > 0
        ? recent.count + (recent.count === 1 ? " action" : " actions") + " in the last 7 days"
        : (recent.lastAt ? "Nothing in the last 7 days" : "Hasn't done anything yet"),
    },
  ];
}

/* One word for the card, picked in the order a person would ask the
   questions: can it work at all, is it switched on, is it on shift, has it
   actually done anything. The first answer that isn't "yes" is the headline. */
function stateOf(checks, recent) {
  const tone = (k) => checks.find((c) => c.key === k).tone;
  if (tone("setup") === "bad") return "setup";
  if (tone("on") === "bad") return "paused";
  if (tone("shift") !== "ok") return "offshift";
  return recent.count > 0 ? "working" : "idle";
}

const STATE_WORD = {
  setup: "Needs setup",
  paused: "Paused",
  offshift: "Off shift",
  idle: "Ready",
  working: "Working",
};

function teamHealth() {
  const roster = employees.getEmployees();
  let log = [];
  try { log = store.getActivity() || []; } catch { log = []; }
  const since = new Date(Date.now() - WEEK_MS).toISOString();

  const team = roster.map((e) => {
    const recent = recentFor(e.id, log, since);
    const blocked = blockedSkills(e);
    const checks = checksFor(e, recent, blocked);
    const state = stateOf(checks, recent);
    const bad = checks.filter((c) => c.tone === "bad");
    return {
      id: e.id,
      name: e.name,
      role: e.role,
      mode: e.mode,
      enabled: !!e.enabled,
      ready: !!e.ready,
      generalist: !!e.generalist,
      skillCount: skills.forEmployee(e.id).length,
      blocked,
      recentActions: recent.count,
      lastActionAt: recent.lastAt,
      checks,
      ok: checks.filter((c) => c.tone === "ok").length,
      total: checks.length,
      // what the owner has to do, in their words, or null if nothing
      fix: bad.length ? bad[0].detail : null,
      state,
      stateWord: STATE_WORD[state],
      needsYou: bad.length > 0,
    };
  });

  return {
    team,
    summary: {
      total: team.length,
      working: team.filter((t) => t.state === "working").length,
      ready: team.filter((t) => t.state === "idle").length,
      needsYou: team.filter((t) => t.needsYou).length,
      // the headline: checks that are plainly fine, out of all of them.
      // Deliberately counts only "ok" — an "info" is true but it isn't a
      // tick, and rounding it up to one would flatter the number.
      ok: team.reduce((n, t) => n + t.ok, 0),
      checks: team.reduce((n, t) => n + t.total, 0),
    },
  };
}

module.exports = { teamHealth, ACTIVITY_TYPES, blockedSkills };
