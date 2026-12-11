// The margin floor: no job may cost us more in Claude API spend than a third
// of what the customer paid for the credits it used.
//
// Every action still has its list price in catalog.js. This file makes sure
// that price is never below the real cost: each Claude response's `usage` is
// priced in US$, turned into credits at USD_PER_CREDIT, and if a job's real
// cost in credits is more than what it was charged, the difference is billed
// as an "AI usage" entry carrying the model and token counts, so the margin
// can be audited line by line.
//
// How the numbers were chosen (A$ incl. GST, Stripe AU 1.7% + 30c, 1 US$ =
// A$1.52): the cheapest credit we sell is the 15,000 top-up at Enterprise's
// 20% off, which nets about A$0.0071 a credit after GST and card fees. A third
// of that is US$0.00155. So at 0.00155 every credit we sell keeps at least 3x
// its AI cost. 0.00233 would be 2x. Recompute if top-up prices change.
//
// Jobs are tracked with AsyncLocalStorage, so nested work settles once:
// a tool's charge.run() inside a chat turn settles its own AI calls, and the
// turn only bills what is still uncovered. A Claude call made outside any job
// (a background report, a website scan) is billed on its own, straight away.

const { AsyncLocalStorage } = require("async_hooks");

const USD_PER_CREDIT = Number(process.env.USD_PER_CREDIT) || 0.00155;

// US$ per million tokens. Cache writes are the 5-minute rate (1.25x input).
const PRICES = {
  "claude-opus-5-5":   { input: 4,    output: 20,   cacheRead: 0.20, cacheWrite: 5 },
  "claude-sonnet-5-5": { input: 2,    output: 10,   cacheRead: 0.10, cacheWrite: 2.5 },
  "claude-haiku-5-5":  { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  "claude-fable-5-2":  { input: 8,    output: 40,   cacheRead: 0.20, cacheWrite: 10 },
  "claude-opus-5":     { input: 5,    output: 25,   cacheRead: 0.50, cacheWrite: 6.25 },
  "claude-sonnet-5":   { input: 2,    output: 10,   cacheRead: 0.20, cacheWrite: 2.5 },
  "claude-haiku-4-5":  { input: 1,    output: 5,    cacheRead: 0.10, cacheWrite: 1.25 },
};
// An unknown model is priced as the dearest we use, never as free.
const FALLBACK = PRICES["claude-fable-5-2"];

function priceFor(model) {
  const id = String(model || "").replace(/-\d{8}$/, "");
  return PRICES[id] || FALLBACK;
}

function apiCostUsd(model, u) {
  if (!u) return 0;
  const p = priceFor(model);
  return ((u.input_tokens || 0) * p.input + (u.output_tokens || 0) * p.output +
    (u.cache_read_input_tokens || 0) * p.cacheRead +
    (u.cache_creation_input_tokens || 0) * p.cacheWrite) / 1e6;
}

function creditsForUsd(usd) {
  return usd > 0 ? Math.max(1, Math.ceil(usd / USD_PER_CREDIT - 1e-9)) : 0;
}

function creditsFor(model, u) {
  return creditsForUsd(apiCostUsd(model, u));
}

// ---- jobs -------------------------------------------------------------------

const als = new AsyncLocalStorage();

/** Run fn as one billable job. fn receives the job. */
function job(label, fn, { employee } = {}) {
  const parent = als.getStore() || null;
  const j = { label, employee: employee || (parent && parent.employee) || null, parent,
              usd: 0, paid: 0, calls: [] };
  return als.run(j, () => fn(j));
}

function current() { return als.getStore() || null; }

/** Credits already charged for this job (list price), so they count toward the floor. */
function paid(n, j = current()) {
  for (let x = j; x; x = x.parent) x.paid += Number(n) || 0;
}

/** One Claude response came back: add its real cost to every open job. */
function record(model, usage) {
  const usd = apiCostUsd(model, usage);
  if (!(usd > 0)) return;
  const j = current();
  const call = { model, usd, in: usage.input_tokens || 0, out: usage.output_tokens || 0,
                 cr: usage.cache_read_input_tokens || 0, cw: usage.cache_creation_input_tokens || 0 };
  if (!j) { bill([call], usd, 0, "AI work", null).catch(() => {}); return; }
  j.calls.push(call);
  for (let x = j; x; x = x.parent) x.usd += usd;
}

/** How many credits the job still owes beyond what it was charged. */
function shortfall(j = current()) {
  return j ? Math.max(0, creditsForUsd(j.usd) - j.paid) : 0;
}

/** Bill what the job still owes. Called once, when the job succeeds. */
async function settle(j = current()) {
  if (!j) return 0;
  const owe = shortfall(j);
  if (owe > 0) {
    await bill(j.calls, j.usd, j.paid, j.label, j.employee, owe);
    paid(owe, j);
  }
  return owe;
}

async function bill(calls, usd, alreadyPaid, label, employee, owe) {
  const n = owe != null ? owe : creditsForUsd(usd);
  if (!n) return null;
  const tok = calls.reduce((a, c) => ({ in: a.in + c.in, out: a.out + c.out, cr: a.cr + c.cr, cw: a.cw + c.cw }),
    { in: 0, out: 0, cr: 0, cw: 0 });
  const models = [...new Set(calls.map((c) => c.model))].join(", ");
  return require("./ledger").append({
    delta: -n,
    type: "usage",
    action_key: "ai.usage",
    employee,
    note: `${label} — AI usage`,
    meta: { models, calls: calls.length, usd: Math.round(usd * 1e5) / 1e5, tokens: tok,
            listPaid: alreadyPaid, usdPerCredit: USD_PER_CREDIT },
  });
}

// ---- hook every Claude call -------------------------------------------------
// All clients share one Messages prototype, so wrapping create() once meters
// every call in the app, including ones added later. The promise handed back
// is the SDK's own, untouched.

let installed = false;
function install() {
  if (installed) return;
  installed = true;
  let Anthropic;
  try { Anthropic = require("@anthropic-ai/sdk"); } catch { return; }
  const probe = new Anthropic({ apiKey: "meter-probe" });
  const proto = Object.getPrototypeOf(probe.messages);
  const orig = proto.create;
  if (typeof orig !== "function" || orig.__metered) return;
  const wrapped = function (body, ...rest) {
    const p = orig.call(this, body, ...rest);
    if (!(body && body.stream)) {
      Promise.resolve(p).then((resp) => {
        if (resp && resp.usage) record(resp.model || body.model, resp.usage);
      }, () => {});
    }
    return p;
  };
  wrapped.__metered = true;
  proto.create = wrapped;
}

module.exports = { USD_PER_CREDIT, PRICES, apiCostUsd, creditsFor, creditsForUsd,
  job, current, paid, record, shortfall, settle, install };
