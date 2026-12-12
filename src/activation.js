// Follow-ups for customers who signed up but never activated (Dec 12).
// Every 3 days since sign-up (or since the last nudge) they get one email,
// at most 3 in total. Pressing Activate in the dashboard stops them.
const auth = require("./auth");
const DAY = 24 * 3600 * 1000;
const GAP = 3 * DAY;
const MAX = 3;
// Accounts made before activation existed are already using the product:
// they never see the Activate screen and never get these emails.
const SINCE = Date.parse("2026-12-12T00:00:00Z");
function needsActivation(u) {
  return !!u && u.role !== "admin" && !u.ownerId && !u.disabled && !u.activatedAt && Date.parse(u.createdAt || 0) >= SINCE;
}

function due(now = Date.now()) {
  return auth.getUsers().filter((u) => {
    if (!needsActivation(u)) return false;
    if ((u.activationNudges || 0) >= MAX) return false;
    const from = Date.parse(u.lastActivationNudgeAt || u.createdAt || 0);
    return from && now - from >= GAP;
  });
}

async function run({ send, baseUrl, now } = {}) {
  const emails = require("./emails");
  const notify = require("./notify");
  const tenant = require("./tenant");
  send = send || ((to, m) => tenant.run(tenant.MAIN, () => notify.sendTo(to, m.subject, m.text, m.html)));
  const url = (baseUrl || require("./base-url").publicBaseUrl()) + "/app.html";
  const out = [];
  for (const u of due(now)) {
    const mail = emails.activateReminder({ name: u.name, nth: (u.activationNudges || 0) + 1, url });
    try {
      const r = await send(u.email, mail);
      if (r && r.sent === false) { out.push({ email: u.email, sent: false, reason: r.reason }); continue; }
      auth.noteActivationNudge(u.id);
      out.push({ email: u.email, sent: true });
    } catch (e) { out.push({ email: u.email, sent: false, reason: e.message }); }
  }
  return out;
}

module.exports = { due, run, needsActivation, GAP, MAX, SINCE };
