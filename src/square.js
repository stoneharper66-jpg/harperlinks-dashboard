// Square: card payments and the point-of-sale. A business owner makes a
// personal access token in Square's Developer Dashboard and pastes it in; the
// check below is a real request with it, so a wrong token never turns green.

const credentials = require("./credentials");

const VERSION = "2024-12-18";
const TIMEOUT_MS = 12000;

function base() {
  return process.env.SQUARE_ENV === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
}

async function call(pathname) {
  const { accessToken } = credentials.get("square");
  if (!accessToken) throw new Error("No Square access token.");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(base() + pathname, {
      headers: { Authorization: `Bearer ${accessToken}`, "Square-Version": VERSION, Accept: "application/json" },
      signal: ctrl.signal,
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = j.errors && j.errors[0];
      throw new Error(`${res.status}: ${(e && (e.detail || e.code)) || "request failed"}`);
    }
    return j;
  } finally {
    clearTimeout(timer);
  }
}

async function health() {
  try {
    const j = await call("/v2/locations");
    const locs = j.locations || [];
    if (!locs.length) return { connected: false, reason: "That Square account has no locations." };
    return { connected: true, note: locs[0].business_name || locs[0].name };
  } catch (e) {
    return { connected: false, reason: e.message };
  }
}

// Money taken in the last 30 days: completed payments, less refunds. Up to
// 1,000 payments — past that it says so rather than guessing.
async function summary() {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  let cursor = null, cents = 0, count = 0, pages = 0, currency = "AUD";
  do {
    const q = `/v2/payments?begin_time=${encodeURIComponent(since)}&limit=100` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
    const j = await call(q);
    (j.payments || []).forEach((p) => {
      if (p.status !== "COMPLETED") return;
      cents += (p.amount_money && p.amount_money.amount || 0) - (p.refunded_money && p.refunded_money.amount || 0);
      if (p.amount_money && p.amount_money.currency) currency = p.amount_money.currency;
      count += 1;
    });
    cursor = j.cursor || null;
    pages += 1;
  } while (cursor && pages < 10);
  const locs = await call("/v2/locations").catch(() => ({}));
  const l = (locs.locations || [])[0];
  return { period: "Last 30 days", label: l && (l.business_name || l.name), income: cents / 100, currency, payments: count, partial: !!cursor };
}

module.exports = { health, summary };
