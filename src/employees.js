// The AI workforce. Definitions are code (capabilities are facts about what
// this build can do); per-business state (enabled, mode, config) lives in
// data/employees.json. `ready: true` means the employee genuinely works in
// this build; otherwise `needs` lists what has to be connected first.

const store = require("./store");
const schedule = require("./schedule");
const skills = require("./skills");

const DEFINITIONS = [
  {
    id: "social",
    name: "Sage",
    role: "Social Media Manager",
    emoji: "📣",
    description: "Learns your business from your website, writes posts in your voice, plans the week and runs the publishing calendar.",
    capabilities: ["Generate posts, captions & hashtags", "Weekly content plans", "Schedule & queue posts", "Content calendar", "Publishing pipeline (preview mode)"],
    ready: true,
    needs: [],
  },
  {
    id: "support",
    name: "Riley",
    role: "Customer Support Agent",
    emoji: "💬",
    description: "Answers customer questions from your knowledge base, handles enquiries and escalates anything complex to you.",
    capabilities: ["Answer FAQs from the knowledge base", "Handle website enquiries", "Escalate complex conversations"],
    ready: true,
    needs: ["Instagram/Facebook DM access for social inboxes (Meta approval)"],
  },
  {
    id: "receptionist",
    name: "Harper",
    role: "AI Receptionist",
    emoji: "📞",
    // Works in chat today: books (clash-checked, and against Google Calendar
    // when it's connected), takes messages, answers questions. Phone
    // answering isn't built — there's no voice webhook — so it isn't claimed.
    description: "Books appointments without double-booking you, answers questions about your business and takes messages. Answering phone calls isn't switched on yet.",
    capabilities: ["Book appointments (checked against your Google Calendar when connected)", "Take messages", "Answer business questions"],
    ready: true,
    needs: ["A phone line, to answer calls — not available yet"],
  },
  {
    id: "sales",
    name: "Flynn",
    role: "Sales Agent",
    emoji: "🤝",
    description: "Captures and qualifies leads, keeps the CRM up to date and drafts follow-ups so nothing slips through.",
    capabilities: ["Capture & qualify leads", "Update the CRM", "Draft follow-ups for your approval"],
    ready: true,
    needs: ["Email/SMS integrations to send follow-ups automatically"],
  },
  {
    id: "web",
    name: "Indi",
    role: "Website Builder",
    emoji: "🌐",
    description: "Reads your current website, keeps the business knowledge fresh, and drafts new page copy and landing-page content.",
    capabilities: ["Ingest & re-ingest your website", "Draft landing page copy", "Keep business knowledge current"],
    ready: true,
    needs: ["Hosting/CMS access to push live edits (e.g. WordPress)"],
  },
  {
    id: "manager",
    name: "Darcy",
    role: "Business Manager",
    emoji: "📊",
    description: "Watches the numbers, writes your daily report, and points out what needs attention and where the opportunities are.",
    capabilities: ["Daily business report", "Monitor pipeline & calendar", "Spot missed follow-ups"],
    ready: true,
    needs: [],
  },
];

// `schedule: null` is "always on", which is what every account had before
// working hours existed — so adding them changed nobody's behaviour.
const STATE_DEFAULTS = { enabled: false, mode: "assisted", activatedAt: null, schedule: null };

function getEmployees() {
  const state = store.getCol("employees", []);
  // Resolved once, here, rather than in the browser: working out whether it
  // is Tuesday 10am in the business's timezone is the server's job, and the
  // page must show what the guard enforces rather than its own arithmetic.
  let tz = null;
  try { tz = (store.getProfile() || {}).timezone || null; } catch { tz = null; }
  const at = new Date();
  return DEFINITIONS.map((def) => {
    const s = state.find((e) => e.id === def.id) || {};
    const row = Object.assign({}, def, STATE_DEFAULTS, s);
    row.scheduleLabel = schedule.describe(row.schedule);
    row.weeklyHours = schedule.weeklyHours(row.schedule);
    row.onDuty = schedule.isOnDuty(row.schedule, tz, at);
    const next = row.onDuty ? null : schedule.nextOnDuty(row.schedule, tz, at);
    row.nextOnDutyLabel = next ? next.label : null;
    row.timezone = tz;
    return withSkills(row, def.id);
  });
}

/**
 * The skill fields, resolved. Separate so GET and PATCH return the same shape
 * — the editor reads `tools` and `toolsCustomised` straight off a PATCH reply
 * to repaint, and PATCH used to answer with neither. Resolved server-side for
 * the same reason the schedule is: the page must show what the model will
 * actually be handed, not its own idea of it. Notably `tools` after a reset
 * is the PRESET, not the empty object we just deleted off disk.
 */
function withSkills(row, id) {
  row.tools = skills.forEmployee(id);
  row.toolsCustomised = skills.isCustomised(id);
  row.generalist = skills.isGeneralist(id);
  return row;
}

/**
 * Switch on the employees that can do useful work with nothing connected,
 * in Assisted mode — they draft and ask, so nothing reaches a customer of
 * theirs without a human saying yes.
 *
 * A new account used to open on "0 of 6 on duty": somebody paid, signed in,
 * and the product did nothing until they found and flipped six toggles. The
 * receptionist stays off because it genuinely cannot work without a phone
 * number, and a switched-on employee that silently does nothing is worse
 * than an honest paused one.
 *
 * Idempotent: it only ever touches employees with no saved state, so it
 * cannot re-enable somebody a customer deliberately paused.
 */
function activateSafeDefaults() {
  const state = store.getCol("employees", []);
  const turnedOn = [];
  for (const def of DEFINITIONS) {
    // `ready` is the flag that already decides whether the UI shows an
    // employee as workable or as "setup needed", so it decides this too.
    // `needs` is the wrong test: Riley, Flynn and Indi all list something
    // they would like, but each does real work in Assisted without it —
    // only the receptionist genuinely cannot start without a phone number.
    if (!def.ready) continue;
    if (state.some((e) => e.id === def.id)) continue;   // already decided
    state.push({ id: def.id, enabled: true, mode: "assisted", activatedAt: new Date().toISOString() });
    turnedOn.push(def.name);
  }
  if (!turnedOn.length) return { turnedOn: [] };
  store.saveCol("employees", state);
  store.logActivity("employee",
    `${turnedOn.join(", ")} switched on in Assisted mode — they draft and ask before anything goes out`);
  return { turnedOn };
}

function updateEmployee(id, patch) {
  const def = DEFINITIONS.find((d) => d.id === id);
  if (!def) return null;
  const state = store.getCol("employees", []);
  let s = state.find((e) => e.id === id);
  if (!s) {
    s = Object.assign({ id }, STATE_DEFAULTS);
    state.push(s);
  }
  if (typeof patch.enabled === "boolean") {
    s.enabled = patch.enabled;
    s.activatedAt = patch.enabled ? new Date().toISOString() : s.activatedAt;
    store.logActivity("employee", `${def.name} (${def.role}) ${patch.enabled ? "activated" : "paused"}`);
  }
  if (["assisted", "supervised", "autonomous"].includes(patch.mode)) {
    s.mode = patch.mode;
    store.logActivity("employee", `${def.name}'s operating mode set to ${patch.mode}`);
  }
  // Working hours. `normalise` throws on a malformed week, which the route
  // turns into a 400 rather than storing a schedule the guard can't read.
  if ("schedule" in patch) {
    s.schedule = schedule.normalise(patch.schedule);
    store.logActivity("employee", `${def.name}'s working hours set to ${schedule.describe(s.schedule)}`);
  }
  // Skills. `null` is the reset: drop the override so the preset applies
  // again. That is not the same as an empty list — an empty list is a
  // deliberate "this one does nothing beyond the shared floor" — and both
  // have to be expressible, or Reset can't be told apart from Remove all.
  // `clean` throws on an unknown skill, which the route turns into a 400
  // rather than storing a tool the model will never actually be handed.
  if ("tools" in patch) {
    if (patch.tools === null) {
      delete s.tools;
      store.logActivity("employee", `${def.name}'s skills reset to the preset`);
    } else {
      s.tools = skills.clean(patch.tools);
      store.logActivity("employee", `${def.name} given ${s.tools.length} skill${s.tools.length === 1 ? "" : "s"}`);
    }
  }
  store.saveCol("employees", state);
  return withSkills(Object.assign({}, def, STATE_DEFAULTS, s), id);
}

// Quick state lookup for behaviour gating (scheduler, tools, workflows).
function getState(id) {
  const def = DEFINITIONS.find((d) => d.id === id);
  if (!def) return { enabled: false, mode: "assisted", schedule: null, name: id };
  const s = store.getCol("employees", []).find((e) => e.id === id) || {};
  return {
    enabled: s.enabled || false,
    mode: s.mode || "assisted",
    schedule: s.schedule || null,
    name: def.name,
    role: def.role,
  };
}

module.exports = {
  activateSafeDefaults, getEmployees, updateEmployee, getState, DEFINITIONS };
