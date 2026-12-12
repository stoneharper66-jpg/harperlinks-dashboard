// Minimum terms (Terms of Service, section 3 and 6).
//
// Stripe has no built-in minimum term: a subscription can be cancelled at any
// moment from the Stripe dashboard. The terms say that a customer who cancels
// inside their minimum term keeps paying (and keeps access) until it ends.
// This works out where a subscription's minimum term ends, and whether a
// cancellation came early, so the webhook can tell the team what's still
// owed. It never charges anyone: billing the rest is a person's decision.
const catalog = require("./credits/catalog");

const DAY = 86400;

function addMonths(sec, months) {
  const d = new Date(sec * 1000);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return Math.floor(d.getTime() / 1000);
}

// Whole months from a to b, counting a started month as a month (each month is
// billed at its start).
function monthsStarted(a, b) {
  let n = 0;
  while (n < 240 && addMonths(a, n) < b) n++;
  return n;
}

function planOf(sub, fallbackPlan) {
  const m = (sub && sub.metadata) || {};
  return m.plan || fallbackPlan || "starter";
}

function termMonths(sub, fallbackPlan) {
  const m = (sub && sub.metadata) || {};
  const fromMeta = parseInt(m.min_term_months, 10);
  if (fromMeta > 0) return fromMeta;
  return catalog.rulesFor(planOf(sub, fallbackPlan)).minTermMonths || 1;
}

// When the minimum term starts and ends (unix seconds). It starts with the
// first payment, which is when the free trial ends.
function term(sub, fallbackPlan) {
  const months = termMonths(sub, fallbackPlan);
  const start = (sub && (sub.trial_end || sub.start_date || sub.created)) || null;
  if (!start) return { months, start: null, end: null };
  return { months, start, end: addMonths(start, months) };
}

// null when the cancellation is fine (no minimum, cancelled in the free
// trial, or after the minimum ended). Otherwise what's still owed.
function earlyCancel(sub, fallbackPlan, nowSec) {
  const t = term(sub, fallbackPlan);
  if (t.months <= 1 || !t.start) return null;
  const ended = (sub && (sub.ended_at || sub.canceled_at)) || nowSec || Math.floor(Date.now() / 1000);
  if (ended <= t.start) return null;   // cancelled inside the free trial: nothing owed
  if (ended >= t.end - DAY) return null;
  const paid = Math.min(t.months, monthsStarted(t.start, ended));
  const owedMonths = t.months - paid;
  if (owedMonths <= 0) return null;
  const item = sub.items && sub.items.data && sub.items.data[0];
  const unit = item && item.price && item.price.unit_amount;
  const plan = catalog.PLANS[planOf(sub, fallbackPlan)];
  const monthlyAUD = unit ? unit / 100 : (plan ? plan.priceAUD : 0);
  return {
    plan: planOf(sub, fallbackPlan),
    termMonths: t.months,
    paidMonths: paid,
    owedMonths,
    monthlyAUD,
    owedAUD: Math.round(owedMonths * monthlyAUD * 100) / 100,
    termEnds: new Date(t.end * 1000).toISOString(),
  };
}

module.exports = { term, earlyCancel, addMonths, monthsStarted };
