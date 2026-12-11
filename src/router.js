// Picks which employee should take a turn, when the owner hasn't named one.
//
// The thing to understand first: an unattributed turn runs with the FULL
// toolbox and the owner's own authority. Naming an employee RESTRICTS it —
// Sage can't touch the website, Indi can't book — and subjects it to
// src/guard.js, which blocks a paused employee or one outside their hours.
//
// So routing can only ever take capability away. That makes two rules
// non-negotiable:
//
//   1. Never route to someone who can't act. If the best match is paused or
//      off shift, hand the turn to the whole team instead. Routing a booking
//      to a sleeping receptionist so the guard can refuse it would be worse
//      than not routing at all.
//   2. Never route on a weak signal. A tie, or nothing that clearly matches,
//      means the whole team — exactly what happens today.
//
// Scoring reads each employee's REAL capability surface: the tool names they
// are actually allowed to call (skills.forEmployee) plus their stored role.
// It is deliberately derived rather than a hand-written keyword table, so an
// employee gaining or losing a tool changes their routing with it instead of
// the two drifting apart. That now includes skills the OWNER granted in the
// editor — drag "Write posts" onto Riley and "write me a post" starts
// reaching Riley, because this reads the same resolved list the model gets.
const employees = require("./employees");
const guard = require("./guard");
const skills = require("./skills");

// Words a tool name doesn't contain but a person would say for it. Only for
// tools whose name is a poor search term on its own — the tool names
// themselves carry most of the signal.
const SAYS = {
  create_post: ["post", "posts", "content", "caption", "reel", "tiktok", "instagram", "facebook", "linkedin"],
  schedule_post: ["schedule", "publish", "calendar", "queue"],
  generate_image: ["image", "graphic", "design"],
  generate_photo: ["picture", "photo", "pic", "image"],
  generate_video: ["video", "clip", "reel"],
  book_appointment: ["book", "booking", "appointment", "reschedule", "slot", "diary"],
  create_lead: ["lead", "leads", "customer", "enquiry", "inquiry", "quote", "follow up", "follow-up"],
  build_website: ["website", "site", "page", "landing"],
  edit_website: ["website", "site", "page", "copy"],
  publish_website: ["publish", "go live", "website"],
  research_competitor: ["competitor", "rival"],
  ingest_website: ["ingest", "learn", "read my site", "scrape"],
  read_link: ["link", "url", "http", "article", "this page"],
  get_insights: ["insights", "performance", "engagement", "reach"],
  list_scheduled_posts: ["scheduled", "going out", "this week"],
};

// Words that point at a teammate's JOB rather than a tool. Riley shares
// every one of her tools with Flynn and Harper, so without this a customer
// question ("someone asked about our prices") could never reach her.
const JOB_WORDS = {
  support: ["question", "asked", "asking", "complain", "complaint", "refund", "unhappy", "opening hours", "hours", "price", "prices", "how much", "faq", "reply to", "review", "chat bubble", "website chat"],
};

function termsFor(toolName) {
  // the tool's own name, split, plus anything a person would say instead
  var own = toolName.split("_").filter(function (w) { return w.length > 3; });
  return own.concat(SAYS[toolName] || []);
}

/* Returns { employee, why } — employee is an id, or null for the whole team.
   `why` is always populated so the decision can be shown rather than just
   happening to the owner. */
function route(message) {
  var text = String(message || "").toLowerCase();
  if (!text.trim()) return { employee: null, why: "nothing to route" };

  var roster = employees.getEmployees();
  var scores = [];

  // How many employees hold each tool. A tool only one of them has is a
  // strong signal; one that three share barely narrows anything, so hits are
  // weighted by rarity rather than counted flat.
  var holders = {};
  roster.forEach(function (e) {
    if (skills.isGeneralist(e.id)) return;     // see below — not a specialist
    skills.forEmployee(e.id).forEach(function (t) {
      holders[t] = (holders[t] || 0) + 1;
    });
  });

  roster.forEach(function (e) {
    // The manager's toolbox is deliberately everything, so matching on it
    // would make Darcy win every turn. They're the fallback, not a specialist.
    // Checked by id rather than by list length, so it stays true after an
    // owner edits Darcy's skills in the editor.
    if (skills.isGeneralist(e.id)) return;
    var allow = skills.forEmployee(e.id);
    if (!allow.length) return;

    var score = 0, matched = [];
    allow.forEach(function (tool) {
      var hit = termsFor(tool).some(function (term) { return text.indexOf(term) >= 0; });
      if (hit) { score += 1 / (holders[tool] || 1); matched.push(tool); }
    });
    // the role itself ("receptionist", "sales agent") is a direct address
    if (e.role && text.indexOf(e.role.toLowerCase()) >= 0) score += 2;
    var job = (JOB_WORDS[e.id] || []).filter(function (w) { return text.indexOf(w) >= 0; });
    if (job.length) { score += 1.5; matched.unshift(job[0]); }
    if (score > 0) scores.push({ id: e.id, name: e.name, score: score, matched: matched });
  });

  if (!scores.length) return { employee: null, why: "nothing specific enough to route" };
  scores.sort(function (a, b) { return b.score - a.score; });

  // A tie is not a decision — two employees with the same toolbox genuinely
  // can't be told apart from the words alone. The whole team holds those
  // tools too, so the work still happens; it just isn't attributed.
  if (scores.length > 1 && Math.abs(scores[0].score - scores[1].score) < 0.01) {
    return { employee: null, why: "more than one could take it" };
  }

  var top = scores[0];
  // Rule 1: never route into a wall. Paused and off-shift are walls — the
  // guard would refuse the work. An autonomy ceiling is NOT: an assisted
  // employee prepares the job and asks first, which is the point of them.
  // So "mode" is accepted here and only the two hard states fall back.
  var v = guard.verdict(top.id, "act");
  if (!v.ok && (v.why === "paused" || v.why === "offhours")) {
    return {
      employee: null,
      why: top.name + (v.why === "paused" ? " is paused" : " is off shift") + ", so the whole team took it",
    };
  }
  return { employee: top.id, why: top.name + " handles " + top.matched.slice(0, 2).join(" and ").replace(/_/g, " ") };
}

module.exports = { route };
