/* Skills — what each employee is allowed to actually do.
 *
 * A "skill" is not a new concept invented for a screen. It is one of the real
 * tools in src/tools.js, the same strings the model is handed and the same
 * strings src/guard.js classifies by blast radius. Giving Sage a skill means
 * the next turn she runs has that tool in her schema; taking it away means
 * the model never sees it. There is nothing else behind the word.
 *
 * This module exists because that mapping used to be a constant in
 * src/engine.js, which meant it could not be edited. It is now:
 *
 *     stored override  ??  preset
 *
 * The presets ARE the old constant, unchanged, so an account that never
 * touches the editor behaves exactly as it did before.
 *
 * Three consumers, and they must all read from here or the editor becomes a
 * lie: engine.toolsFor (what the model sees), router (who gets the work —
 * scoring is derived from who holds which tool), and the permissions view.
 */
/* Deliberately does NOT require ./tools. tools.js requires guard.js, guard.js
   requires employees.js, and employees.js requires this file — so importing
   the tool list here closes a cycle and guard ends up holding a half-built
   employees module. The roster below is the source of names instead, and
   test/skills.test.js asserts it matches toolSchemas exactly, so the two
   cannot drift without a red test. */
const store = require("./store");

/* Every tool, in the owner's words. This used to live in server.js as a
   second hand-maintained copy of the roster; there is one now, and the test
   suite fails if a tool exists without an entry. `level` is not stored here —
   guard.js owns that and we read it from there, so the two can never drift. */
const CATALOGUE = {
  // --- knowing things ---
  get_business_profile: { label: "Read your business profile", group: "Knowledge" },
  get_knowledge:        { label: "Read the knowledge base", group: "Knowledge" },
  get_usage:            { label: "See credit usage", group: "Knowledge" },
  get_insights:         { label: "Read content insights", group: "Knowledge" },
  recall:               { label: "Recall things it was told", group: "Knowledge" },
  remember:             { label: "Remember something", group: "Knowledge" },
  forget:               { label: "Forget something", group: "Knowledge" },
  ingest_website:       { label: "Learn from your website", group: "Knowledge" },
  read_link:            { label: "Read links you share", group: "Knowledge" },
  research_competitor:  { label: "Research competitors", group: "Knowledge" },

  // --- content ---
  create_post:          { label: "Write posts", group: "Content" },
  update_post:          { label: "Edit posts", group: "Content" },
  schedule_post:        { label: "Put a post on the schedule", group: "Content" },
  list_scheduled_posts: { label: "See scheduled posts", group: "Content" },
  generate_image:       { label: "Generate images", group: "Content" },
  generate_photo:       { label: "Make AI pictures", group: "Content" },
  generate_video:       { label: "Generate video", group: "Content" },
  make_videos:          { label: "Make finished videos", group: "Content" },
  post_now:             { label: "Post something right now", group: "Content" },
  cancel_posts:         { label: "Clear out posts in bulk", group: "Content" },

  // --- customers ---
  create_lead:          { label: "Add a customer", group: "Customers" },
  book_appointment:     { label: "Book a real appointment", group: "Customers" },
  list_leads:           { label: "Look up customers", group: "Customers" },
  update_lead:          { label: "Update a customer", group: "Customers" },
  list_appointments:    { label: "See bookings", group: "Customers" },
  cancel_appointment:   { label: "Cancel a booking", group: "Customers" },

  // --- website ---
  get_website:          { label: "Read your website", group: "Website" },
  get_website_html:     { label: "Read the website's code", group: "Website" },
  build_website:        { label: "Build a website draft", group: "Website" },
  edit_website:         { label: "Edit the website draft", group: "Website" },
  publish_website:      { label: "Publish the website live", group: "Website" },

  // --- running the place ---
  add_task:             { label: "Add a task for you", group: "Running the business" },
  list_tasks:           { label: "See your task list", group: "Running the business" },
  complete_task:        { label: "Tick off a task", group: "Running the business" },
  list_automations:     { label: "See your automations", group: "Running the business" },
  list_automation_options: { label: "See automation building blocks", group: "Running the business" },
  create_automation:    { label: "Build an automation", group: "Running the business" },
  test_automation:      { label: "Run an automation for real", group: "Running the business" },
  update_automation:    { label: "Change or pause an automation", group: "Running the business" },
  delete_automation:    { label: "Delete an automation", group: "Running the business" },
  update_business_profile: { label: "Update the business profile", group: "Knowledge" },
  manage_employee:      { label: "Change another employee's settings", group: "Running the business" },
  open_page:            { label: "Open a page for you", group: "Running the business" },
};

/* The eleven every employee holds no matter what. They are the floor of being
   useful at all — reading the business, keeping a task list, remembering a
   fact — and none of them can change anything a customer sees. They are not
   editable, and the editor says so rather than showing them as removable. */
const SHARED = [
  "get_business_profile", "get_knowledge", "add_task", "list_tasks",
  "complete_task", "get_usage", "open_page", "remember", "recall", "forget",
  "read_link",
];

/* The presets. Verbatim the old EMPLOYEE_TOOLS from src/engine.js, so the
   default behaviour of every existing account is untouched by this file
   existing. "Reset" means exactly: forget the override, fall back to this. */
const PRESETS = {
  social:       ["ingest_website", "create_post", "schedule_post", "list_scheduled_posts", "update_post", "generate_image", "generate_photo", "generate_video", "get_insights", "make_videos", "post_now", "cancel_posts"],
  support:      ["create_lead", "list_leads", "update_lead", "list_appointments"],
  receptionist: ["book_appointment", "create_lead", "list_leads", "update_lead", "list_appointments", "cancel_appointment"],
  sales:        ["create_lead", "book_appointment", "list_leads", "update_lead", "list_appointments"],
  web:          ["ingest_website", "get_website", "build_website", "edit_website", "publish_website", "get_website_html", "generate_image", "research_competitor"],
  manager:      null,   // the generalist — see GENERALISTS
};

/* Darcy's preset is "everything", and that is a role rather than a long list:
   they are the fallback who picks up whatever nobody else owns. The router
   skips generalists on purpose — scoring someone who holds every tool would
   win every turn and no specialist would ever be chosen. That stays true
   even after an owner edits Darcy's skills, which is why this is a set of
   ids and not a check for "has a lot of tools". */
const GENERALISTS = new Set(["manager"]);

const ALL = Object.keys(CATALOGUE);
const EDITABLE = ALL.filter((n) => SHARED.indexOf(n) === -1);

/** Every tool name the system has. */
function allTools() { return ALL.slice(); }

/** The tools an owner can add or remove — everything except the shared floor. */
function editableTools() { return EDITABLE.slice(); }

/** The preset list for an employee, resolved (manager's null becomes real). */
function presetFor(id) {
  const p = PRESETS[id];
  if (p === null) return EDITABLE.slice();   // the generalist holds the lot
  return (p || []).slice();
}

/** True when this employee is the catch-all rather than a specialist. */
function isGeneralist(id) { return GENERALISTS.has(id); }

/**
 * The skills an employee actually has right now: their stored override if
 * they have one, otherwise their preset. Never includes SHARED — callers add
 * that — and never includes a tool that no longer exists, so deleting a tool
 * from tools.js can't leave a stored list pointing at a ghost.
 */
function forEmployee(id) {
  const row = store.getCol("employees", []).find((e) => e.id === id);
  const stored = row && Array.isArray(row.tools) ? row.tools : null;
  const list = stored || presetFor(id);
  return list.filter((n) => EDITABLE.indexOf(n) !== -1);
}

/** The full set the model sees for this employee: shared floor + their skills. */
function grantedTo(id) { return SHARED.concat(forEmployee(id)); }

/** Has the owner edited this one, or is it still on its preset? */
function isCustomised(id) {
  const row = store.getCol("employees", []).find((e) => e.id === id);
  return !!(row && Array.isArray(row.tools));
}

/**
 * Validate a proposed skill list. Returns the cleaned array, or throws with a
 * message the route turns into a 400. Unknown names are an error rather than
 * being quietly dropped: a typo that silently removes a skill is worse than
 * a refusal, because the owner would believe they had granted it.
 */
function clean(list) {
  if (!Array.isArray(list)) throw new Error("Skills must be a list.");
  const out = [];
  for (const raw of list) {
    const name = String(raw);
    if (SHARED.indexOf(name) !== -1) continue;        // already granted, not an error
    if (EDITABLE.indexOf(name) === -1) throw new Error(`There is no skill called "${name}".`);
    if (out.indexOf(name) === -1) out.push(name);
  }
  return out;
}

module.exports = {
  CATALOGUE, SHARED, PRESETS, GENERALISTS,
  allTools, editableTools, presetFor, isGeneralist,
  forEmployee, grantedTo, isCustomised, clean,
};
