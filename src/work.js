// Who on the AI team is working on what, right now. The sidebar shows that
// teammate's face at the end of the page they're working on.
//
// Two sources, both real:
//   - every AI turn (engine.respond) holds a slot for its teammate while it runs
//   - a Studio video still rendering is Sage working on Social
// In memory only: it describes this moment, nothing to keep.

const tenant = require("./tenant");

// teammate → the sidebar page their work belongs to
const PAGE = { social: "social", sales: "crm", receptionist: "appointments", support: "inbox", web: "website", manager: "analytics" };
const live = new Map(); // id → { account, employee, page, label, at }
let seq = 0;

function start(employee, label) {
  const page = PAGE[employee];
  if (!page) return () => {};
  const id = ++seq;
  live.set(id, { account: tenant.current(), employee, page, label: label || "", at: Date.now() });
  // a hung turn must not leave a face up forever
  const t = setTimeout(() => live.delete(id), 10 * 60 * 1000);
  if (t.unref) t.unref();
  return () => { clearTimeout(t); live.delete(id); };
}

/** What's in progress for the current account, one entry per page. */
function now() {
  const acct = tenant.current();
  const out = {};
  for (const w of live.values()) {
    if (w.account !== acct) continue;
    if (!out[w.page] || w.at < out[w.page].at) out[w.page] = { employee: w.employee, label: w.label, at: w.at };
  }
  try {
    const store = require("./store");
    const r = store.getPosts().find((p) => p.studio && p.studio.rendering);
    if (r && !out.social) out.social = { employee: "social", label: "Making a video", at: Date.parse(r.createdAt) || Date.now() };
  } catch { /* posts unreadable: no face, no harm */ }
  return out;
}

/** Wrap a promise-returning job so its teammate shows as working meanwhile. */
async function during(employee, label, fn) {
  const done = start(employee, label);
  try { return await fn(); } finally { done(); }
}

module.exports = { start, now, during, PAGE };
