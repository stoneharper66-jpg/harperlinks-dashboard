// Done-for-you service, HQ side. Only the HarperLinks team ever sees this.
//
//   Starter       self-serve. HarperLinks doesn't do any hands-on work.
//   Professional  HarperLinks builds their website and sets up their
//                 dashboard within 7 days of signing up.
//   Business      + 3 automations set up, AI buddy trained on their FAQs.
//   Enterprise    + website changes made for them every month.
//
// Per account, stored in that account's own data ("managed-service"):
//   github     the repo HarperLinks built their site in, and the last sync
//   checklist  which setup steps HQ has ticked
//   site       online/offline. Offline is a switch: nothing is deleted, the
//              repo is untouched, and "Bring back online" undoes it.
//   cancel     when they cancelled and the date the 14 days' notice ends
//
// The customer's terms (website /terms.html, "Websites we build for you")
// say: the site and AI buddy stay live until 14 days after the last paid
// period, they can ask for their data in that time, and they can buy the
// site files outright. Taking a site offline earlier than that is refused
// unless HQ says why (non-payment, misuse), so the button can't quietly
// break the promise.

const fs = require("fs");
const path = require("path");
const store = require("./store");
const tenant = require("./tenant");

const NOTICE_DAYS = 14;
const SETUP_DAYS = 7;
const COL = "managed-service";

const LEVEL = { starter: 0, professional: 1, business: 2, enterprise: 3 };

// The setup steps HQ works through for each customer, in order. Every plan
// gets the min-0 steps (HQ sets most accounts up by hand); done-for-you plans
// add the website and the extras their plan promises.
//   auto    ticks itself from their data
//   action  what HQ can do right inside the step (see public/hq-accounts.js)
const CHECKLIST = [
  { id: "kickoff", min: 0, label: "Kick-off: get their logo, photos, services and opening hours", action: "email-kickoff",
    help: "Email or call them and collect everything the team needs: logo, a few photos, their services and prices, opening hours, and the area they cover." },
  { id: "profile", min: 0, label: "Fill in their business profile (80%+)", auto: "profile", action: "login",
    help: "Log in as them and fill in Settings → Business profile with what they sent. It ticks itself at 80%." },
  { id: "team", min: 0, label: "Switch on their AI teammates", auto: "team", action: "team",
    help: "Turn on the teammates they'll use. Leave off anything they don't need yet." },
  { id: "socials", min: 0, label: "Connect publishing and their socials", action: "publishing",
    help: "Connect their publishing engine, then link their Instagram, Facebook and TikTok in it so posts can go out." },
  { id: "calendar", min: 0, label: "Connect their calendar and booking", action: "login",
    help: "Log in as them, go to Connections and link their Google Calendar so bookings land in the right place." },
  { id: "site", min: 1, label: "Build their website in GitHub and connect it", auto: "site", action: "github",
    help: "Build the site in a GitHub repo, then paste the repo name here." },
  { id: "synced", min: 1, label: "Put the site live", auto: "synced", action: "sync",
    help: "Press Sync to pull the site from GitHub. Check it loads." },
  { id: "domain", min: 1, label: "Point their domain at the site", action: "tick",
    help: "Point their domain's DNS at the site, or agree on a harperlinks.com address with them." },
  { id: "buddy", min: 0, label: "Add the AI buddy and test it", action: "login",
    help: "Add the chat bubble to their site and ask it a real question, like their opening hours. It should answer correctly." },
  { id: "faqs", min: 2, label: "Train the AI buddy on their FAQs, prices and policies", action: "login",
    help: "Add their common questions, prices and policies to the knowledge base so the buddy answers like them." },
  { id: "flows", min: 2, label: "Set up 3 automations and test them", action: "login",
    help: "Pick three that save them time (e.g. new enquiry reply, booking reminder, review request). Run each one once." },
  { id: "works", min: 0, label: "Test everything as a customer would", action: "tick",
    help: "Try the contact form, a booking, the chat and the phone links. Fix anything that doesn't work." },
  { id: "monthly", min: 3, label: "Book in their monthly website changes", action: "tick",
    help: "Agree on a day each month for website changes, and do the first one." },
  { id: "handover", min: 0, label: "Send the handover", action: "email-handover",
    help: "Tell them how to log in, what their team is doing for them, and who to contact." },
];

function levelOf(planId) { return LEVEL[planId] != null ? LEVEL[planId] : 0; }
function itemsFor(planId) { const l = levelOf(planId); return CHECKLIST.filter((c) => l >= c.min); }

function siteDir(accountId) {
  return tenant.run(accountId, () => path.join(store.accountDir(), "managed-site"));
}

function read(accountId) {
  return tenant.run(accountId, () => {
    const d = store.getCol(COL, null);
    return d && typeof d === "object" && !Array.isArray(d) ? d : {};
  });
}
function write(accountId, d) { tenant.run(accountId, () => store.saveCol(COL, d)); return d; }
function update(accountId, fn) { const d = read(accountId); fn(d); return write(accountId, d); }

function teamOn(accountId) {
  try { return tenant.run(accountId, () => (require("./employees").getEmployees() || []).filter((e) => e.enabled).length); }
  catch { return 0; }
}

function profilePct(accountId) {
  try { return tenant.run(accountId, () => require("./onboarding").completeness().percent || 0); }
  catch { return 0; }
}

/** Everything HQ shows for one customer. */
function status(accountId, user) {
  const d = read(accountId);
  const planId = (user && user.plan) || "starter";
  const lvl = levelOf(planId);
  const started = d.startedAt || (user && user.createdAt) || null;
  const auto = {
    site: !!(d.github && d.github.repo),
    synced: !!(d.github && d.github.lastSync && d.github.lastSync.ok),
    profile: profilePct(accountId) >= 80,
    team: teamOn(accountId) > 0,
  };
  const pct = profilePct(accountId);
  const items = itemsFor(planId).map((c) => {
    const tick = (d.checklist || {})[c.id];
    const done = c.auto ? (auto[c.auto] || !!(tick && tick.done)) : !!(tick && tick.done);
    return { id: c.id, label: c.label, help: c.help, action: c.action, done, auto: !!c.auto, at: tick && tick.at || null, skipped: !!(tick && tick.skipped) };
  });
  const due = started && lvl > 0 ? new Date(new Date(started).getTime() + SETUP_DAYS * 864e5).toISOString() : null;
  return {
    plan: planId,
    doneForYou: lvl > 0,
    level: lvl,
    setupDue: due,
    checklist: items,
    profilePct: pct,
    teamOn: teamOn(accountId),
    progress: items.length ? Math.round(items.filter((i) => i.done).length / items.length * 100) : 100,
    github: d.github || null,
    site: { offline: !!(d.site && d.site.offline), offlineAt: d.site && d.site.offlineAt || null, reason: d.site && d.site.reason || null },
    cancel: d.cancel || null,
  };
}

function tick(accountId, itemId, done) {
  if (!CHECKLIST.some((c) => c.id === itemId)) throw new Error("Unknown checklist item.");
  return update(accountId, (d) => {
    d.checklist = d.checklist || {};
    d.checklist[itemId] = { done: !!done, at: new Date().toISOString() };
  });
}

function connectRepo(accountId, { repo, branch, dir }) {
  const gh = require("./github");
  if (!gh.validRepo(repo)) throw new Error("Repo should look like owner/name.");
  return update(accountId, (d) => {
    d.github = Object.assign({}, d.github || {}, { repo, branch: branch || "main", dir: dir || "", connectedAt: new Date().toISOString() });
  });
}

async function sync(accountId) {
  const d = read(accountId);
  if (!d.github || !d.github.repo) throw new Error("Connect a GitHub repo first.");
  let result;
  try {
    const out = await require("./github").downloadSite(d.github, siteDir(accountId));
    result = Object.assign({ ok: true, at: new Date().toISOString() }, out);
  } catch (e) {
    result = { ok: false, at: new Date().toISOString(), error: e.message };
  }
  update(accountId, (x) => { x.github = Object.assign({}, x.github, { lastSync: result }); });
  tenant.run(accountId, () => store.logActivity("system", result.ok
    ? `Website updated from GitHub (${result.commit}, ${result.files} files)`
    : `Website update from GitHub failed: ${result.error}`));
  if (!result.ok) throw new Error(result.error);
  return result;
}

/** Is a GitHub-built site present for this account? */
function hasSite(accountId) {
  try { return fs.existsSync(path.join(siteDir(accountId), "index.html")); } catch { return false; }
}

function isOffline(accountId) {
  try { const d = read(accountId); return !!(d.site && d.site.offline); } catch { return false; }
}

/**
 * Take the site and AI buddy offline. Refused inside the notice period unless
 * HQ gives a reason (non-payment, misuse); the terms only allow those.
 */
function takeOffline(accountId, { reason, user } = {}) {
  const s = status(accountId, user);
  const why = String(reason || "").trim().slice(0, 200);
  const noticeEnds = s.cancel && s.cancel.offlineFrom ? new Date(s.cancel.offlineFrom) : null;
  const allowed = noticeEnds ? Date.now() >= noticeEnds.getTime() : false;
  if (!allowed && !why) {
    throw new Error(noticeEnds
      ? `Their 14 days' notice runs until ${noticeEnds.toDateString()}. Give a reason (e.g. unpaid invoice) to take it down sooner.`
      : "They haven't cancelled. Give a reason (e.g. unpaid invoice, misuse) to take the site offline.");
  }
  update(accountId, (d) => { d.site = { offline: true, offlineAt: new Date().toISOString(), reason: why || "Plan cancelled, notice period over" }; });
  tenant.run(tenant.MAIN, () => store.logActivity("system", `Website and AI buddy taken offline for ${accountId}${why ? ` (${why})` : ""}`));
  return status(accountId, user);
}

function bringOnline(accountId, { user } = {}) {
  update(accountId, (d) => { d.site = { offline: false, offlineAt: null, reason: null }; });
  tenant.run(tenant.MAIN, () => store.logActivity("system", `Website and AI buddy back online for ${accountId}`));
  return status(accountId, user);
}

/** Stripe says the subscription ended: start the 14 days' notice. */
function cancelled(accountId, endedAt) {
  const end = endedAt ? new Date(endedAt) : new Date();
  const offlineFrom = new Date(end.getTime() + NOTICE_DAYS * 864e5).toISOString();
  update(accountId, (d) => { d.cancel = { cancelledAt: new Date().toISOString(), paidUntil: end.toISOString(), offlineFrom }; });
  return offlineFrom;
}

/** They came back: the notice is void. */
function resubscribed(accountId) {
  update(accountId, (d) => { delete d.cancel; });
}

function markStarted(accountId, at) {
  update(accountId, (d) => { if (!d.startedAt) d.startedAt = at || new Date().toISOString(); });
}

// ---- serving the GitHub-built site -------------------------------------------

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".ttf": "font/ttf", ".otf": "font/otf", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8", ".xml": "application/xml", ".webmanifest": "application/manifest+json" };

/** Resolve a request path to a file in the site, or null. Never leaves the folder. */
function fileFor(accountId, reqPath) {
  const root = siteDir(accountId);
  let rel = decodeURIComponent(String(reqPath || "/")).replace(/\\/g, "/");
  if (rel.endsWith("/")) rel += "index.html";
  const full = path.normalize(path.join(root, rel));
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  try {
    let f = full;
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    else if (!path.extname(f) && fs.existsSync(f + ".html")) f += ".html";
    if (!fs.existsSync(f) || !fs.statSync(f).isFile()) return null;
    return { file: f, type: TYPES[path.extname(f).toLowerCase()] || "application/octet-stream" };
  } catch { return null; }
}

const OFFLINE_PAGE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>This site is offline</title>
<style>html,body{height:100%;margin:0}body{display:grid;place-items:center;font:16px -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,sans-serif;background:#f7f7f8;color:#111}div{text-align:center;padding:24px}h1{font-size:22px;margin:0 0 8px}p{color:#666;margin:0}</style>
</head><body><div><h1>This site is offline</h1><p>Please check back later.</p></div></body></html>`;

module.exports = { CHECKLIST, NOTICE_DAYS, SETUP_DAYS, itemsFor, levelOf, status, tick, connectRepo, sync,
  hasSite, isOffline, takeOffline, bringOnline, cancelled, resubscribed, markStarted, fileFor, siteDir, OFFLINE_PAGE };
