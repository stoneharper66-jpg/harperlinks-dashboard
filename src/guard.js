// One place where "this employee wants to run this tool" is answered.
//
// Before this existed, the autonomy dropdown was mostly decoration. `mode` was
// read in exactly two places, both hardcoded to Sage, so Indi set to
// "Assisted — ask me first" could still publish a live website without asking,
// and a paused employee kept working in chat because `enabled` was never
// checked there. This module is the answer to both, and it is the hook the
// approval queue and the task log will use when they land.
//
// Tools are sorted into four levels by what they cost you if they are wrong:
//
//   read      looking at something. Always allowed, even when paused — being
//             switched off should not mean going blind.
//   prepare   makes or edits something of ours that nobody outside sees yet:
//             a draft post, a lead, a website draft, a note. Reversible.
//   act       commits something: puts a post on the schedule, books a real
//             slot in the calendar. Hard to take back quietly.
//   critical  irreversible, or changes who is allowed to do what: pushes the
//             website live, flips another employee's settings, fires a live
//             automation at real contacts.
//
// A mode sets the ceiling. The three descriptions are the ones shown to the
// customer, so the behaviour has to match the words:
//
//   assisted    "prepares work and asks you before taking action"  -> prepare
//   supervised  "handles routine tasks, checks before big decisions" -> act
//   autonomous  "performs its authorised responsibilities"          -> critical

const employees = require("./employees");
const schedule = require("./schedule");
const store = require("./store");

const LEVELS = {
  read: [
    "get_business_profile", "get_knowledge", "get_usage", "get_website",
    "get_website_html", "get_insights", "list_scheduled_posts", "list_tasks",
    "list_automations", "list_automation_options", "recall", "open_page",
    "list_leads", "list_appointments", "read_link",
  ],
  prepare: [
    "ingest_website", "create_post", "update_post", "add_task", "complete_task",
    "create_lead", "build_website", "edit_website", "generate_image", "generate_photo",
    "generate_video", "make_videos", "research_competitor", "create_automation",
    "remember", "forget", "update_lead", "update_business_profile",
  ],
  act: [
    "schedule_post", "post_now", "cancel_posts", "book_appointment", "cancel_appointment",
    // switching an automation on lets it act on real events; deleting one is permanent
    "update_automation", "delete_automation",
  ],
  critical: [
    // publish_website puts a page in front of the public.
    "publish_website",
    // manage_employee can switch another employee on, or raise its mode —
    // without this it is a ladder out of every restriction below.
    "manage_employee",
    // "test" is a misnomer: it force-enables the workflow and emits the real
    // event against a real lead, so a test run can message an actual person.
    "test_automation",
  ],
};

const ORDER = ["read", "prepare", "act", "critical"];

const CEILING = {
  assisted: "prepare",
  supervised: "act",
  autonomous: "critical",
};

const LEVEL_OF = {};
for (const level of ORDER) for (const tool of LEVELS[level]) LEVEL_OF[tool] = level;

// An unlisted tool is treated as critical rather than waved through. A new
// tool added without a line here fails closed and shows up in the guard test.
function levelOf(tool) {
  return LEVEL_OF[tool] || "critical";
}

function rank(level) {
  const i = ORDER.indexOf(level);
  return i < 0 ? ORDER.length : i;
}

// No employee id means the owner is driving directly — the floating assistant
// panel, or a page that doesn't belong to one employee. That is a person
// acting on their own account, not an employee acting on its own initiative,
// so autonomy rules don't apply to it.
function isDirectOwner(employeeId) {
  return !employeeId;
}

function isKnown(employeeId) {
  return employees.DEFINITIONS.some((d) => d.id === employeeId);
}

// Is this employee inside its working hours right now?
//
// A missing schedule means always on, which is what every account had before
// the timetable existed. If resolving the week throws — an unreadable profile,
// an Intl zone this runtime doesn't know — we treat the employee as on duty:
// the real wall is the autonomy ceiling below, and a clock bug must not be
// able to brick a customer's whole team. It can never open a door the
// ceiling closes.
function onDutyNow(state) {
  try {
    if (schedule.isAlways(state.schedule)) return true;
    const tz = (store.getProfile() || {}).timezone || null;
    return schedule.isOnDuty(state.schedule, tz);
  } catch {
    return true;
  }
}

// The single decision. `allows` and `check` are both built on this so the
// boolean and the explanation can never drift apart.
function verdict(employeeId, level) {
  if (isDirectOwner(employeeId)) return { ok: true };
  if (!isKnown(employeeId)) {
    return rank(level) <= rank("read") ? { ok: true } : { ok: false, why: "unknown" };
  }
  const state = employees.getState(employeeId);
  // Looking at something is always allowed, even when paused or off shift —
  // being switched off should not mean going blind.
  if (rank(level) <= rank("read")) return { ok: true };
  if (!state.enabled) return { ok: false, why: "paused", state };
  if (!onDutyNow(state)) return { ok: false, why: "offhours", state };
  if (rank(level) <= rank(CEILING[state.mode] || "prepare")) return { ok: true };
  return { ok: false, why: "mode", state };
}

// Does this employee's current state permit work at `level`?
function allows(employeeId, level) {
  return verdict(employeeId, level).ok;
}

// The answer the engine acts on. `content` is written for the model to read
// out loud, because the customer needs to learn WHY it stopped — a bare
// refusal reads as a bug.
function check(employeeId, tool) {
  const level = levelOf(tool);
  const out = verdict(employeeId, level);
  if (out.ok) return { ok: true };

  const state = out.state || employees.getState(employeeId);
  const who = state.name || employeeId;

  if (out.why === "unknown") {
    return {
      ok: false,
      content: `"${employeeId}" isn't one of this business's AI employees, so I can't run ${tool} as them.`,
    };
  }
  if (out.why === "paused") {
    return {
      ok: false,
      content: `${who} is switched off, so I can't do that right now — I can still look things up. ` +
        `Switch ${who} on from the AI Team page and ask me again.`,
    };
  }
  if (out.why === "offhours") {
    let next = null;
    try {
      const tz = (store.getProfile() || {}).timezone || null;
      next = schedule.nextOnDuty(state.schedule, tz);
    } catch { /* the message is still useful without it */ }
    return {
      ok: false,
      content: `${who} is outside their working hours (${schedule.describe(state.schedule)}), so I'm not going to ` +
        `do that on their behalf — I can still look things up. ` +
        (next ? `They're next on ${next.label}. ` : "") +
        `Change their hours on the AI Team page if this should be running now.`,
    };
  }
  const needed = level === "critical" ? "Autonomous" : "Supervised";
  return {
    ok: false,
    content: `${who} is set to ${state.mode === "assisted" ? "Assisted" : "Supervised"}, which means asking you first ` +
      `before something like this. I've gone as far as I can without your say-so. To let them do it, ` +
      `set ${who} to ${needed} on the AI Team page, then ask again.`,
  };
}

module.exports = { check, allows, verdict, levelOf, onDutyNow, LEVELS, CEILING, ORDER };
