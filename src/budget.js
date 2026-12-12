// Spend guardrail.
//
// Anything that costs real money (Claude calls, image/video generation) has to
// go through here first. There is a hard monthly ceiling: under it the AI
// spends freely, and the moment it is reached everything paid stops dead.
//
// The point is that an autonomous bot can't quietly burn a month's budget
// overnight. Refusals are loud and logged, never silent.

const store = require("./store");

const DEFAULTS = {
  monthlyCapAUD: 50,      // hard ceiling — nothing paid runs past this
  warnAtPercent: 80,      // log a warning once spend crosses this
};

// Rough per-unit costs so the ledger means something before real invoices land.
// These are estimates, not billing truth — reconcile against the provider.
//
// All figures are AUD, because the cap is AUD. Anthropic bills USD, so these
// are the USD list price converted at ~0.65 AUD/USD with a little headroom —
// better to over-estimate and stop early than to sail past the ceiling.
//
// claude.message (historic note, written when chat ran on a pricier model):
//   a turn carries the system prompt + business profile + recent history
//   (~2,000 input tokens) and writes a few hundred tokens back (~700 output).
//   2,000 x $5/1M  = US$0.010
//     700 x $25/1M = US$0.0175
//                  = US$0.028  ~  A$0.045
// Switching ANTHROPIC_MODEL to a cheaper model makes this an over-estimate,
// which is the safe direction. Update it if you change models for real.
const PRICES = {
  "claude.message": 0.001,      // per chat turn on Haiku 5.5 (US$0.10/M in, US$0.50/M out)
  "image.generate": 0.06,       // per image
  "video.generate": 0.05,       // PER SECOND — multiply by duration
};

/* ---------------------------------------------------------------------------
   THE PLATFORM CEILING
   ---------------------------------------------------------------------------
   The cap above is per account, because getConfig() reads store.getCol() and
   that is tenant-scoped. So "A$50 a month" was never a limit on the bill —
   it was a limit each customer got their own copy of. Five customers meant
   A$250 of exposure on one Anthropic key, a hundred meant A$5,000, and
   nothing in the code could see the total.

   This is the total. It is kept at the data root rather than inside an
   account, so every tenant's spend lands in the same counter, and it is read
   from the environment so a customer cannot move it — unlike the per-account
   cap, whose own refusal message invites them to go and raise it.

   Unset means no platform ceiling, deliberately. Inventing a number here
   would mean one day silently cutting off a paying customer's AI because a
   default nobody chose was reached, and that is its own incident. Preflight
   says out loud when it isn't set.
--------------------------------------------------------------------------- */
function platformCap() {
  const raw = Number(process.env.PLATFORM_MONTHLY_CAP_AUD);
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

function platformSpent(mk) {
  const all = store.getGlobal("platform-spend", {});
  return Number(all[mk || monthKey()] || 0);
}

function recordPlatform(mk, cost) {
  const all = store.getGlobal("platform-spend", {});
  all[mk] = Math.round(((Number(all[mk] || 0)) + cost) * 1e6) / 1e6;
  // keep a rolling year, so this file can't grow without bound
  const keys = Object.keys(all).sort();
  while (keys.length > 13) delete all[keys.shift()];
  store.saveGlobal("platform-spend", all);
  return all[mk];
}

/** What every account has spent together this month, and the ceiling if set. */
function platformStatus() {
  const cap = platformCap();
  const spent = platformSpent();
  return {
    month: monthKey(),
    cap,                                   // null when not configured
    spent: Math.round(spent * 100) / 100,
    configured: cap !== null,
    exhausted: cap !== null && spent >= cap,
  };
}

function monthKey(d = new Date()) {
  return d.toISOString().slice(0, 7); // YYYY-MM
}

function getConfig() {
  const saved = store.getCol("budget-config", {});
  return Object.assign({}, DEFAULTS, saved);
}

function setConfig(patch) {
  const cfg = Object.assign(getConfig(), patch || {});
  if (typeof cfg.monthlyCapAUD === "number") {
    cfg.monthlyCapAUD = Math.max(0, cfg.monthlyCapAUD);
  }
  store.saveCol("budget-config", cfg);
  store.logActivity("budget", `Monthly spend cap set to A$${cfg.monthlyCapAUD}`);
  return cfg;
}

/* Everything this account's AI has ever cost us. The ledger is trimmed to the
   last 2000 entries, so this keeps its own total (seeded from the ledger the
   first time it's read). */
function lifetime() {
  const saved = store.getCol("budget-lifetime", null);
  if (saved && typeof saved.total === "number") return saved;
  const all = ledger();
  return { total: Math.round(all.reduce((t, e) => t + (Number(e.cost) || 0), 0) * 10000) / 10000, since: all.length ? all[0].at : new Date().toISOString() };
}

function ledger() {
  return store.getCol("budget-ledger", []);
}

function spentThisMonth(mk = monthKey()) {
  return ledger()
    .filter((e) => e.month === mk)
    .reduce((sum, e) => sum + e.cost, 0);
}

function status() {
  const cfg = getConfig();
  const spent = spentThisMonth();
  const cap = cfg.monthlyCapAUD;
  return {
    month: monthKey(),
    cap,
    spent: Math.round(spent * 100) / 100,
    remaining: Math.round(Math.max(0, cap - spent) * 100) / 100,
    percent: cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 100,
    exhausted: spent >= cap,
  };
}

// `modelId` only applies to claude.message, where the per-turn cost depends
// entirely on which model ran it. Without it a Haiku turn would be billed at
// the Opus rate — five times over — which would punish picking the cheap one.
function estimate(kind, units = 1, modelId, effortId) {
  let unit = PRICES[kind];
  if (unit === undefined) return 0;
  if (kind === "claude.message" && (modelId || effortId)) {
    const models = require("./models");
    // The id was already resolved against the plan by the engine; look it up
    // directly so a Sonnet/Opus turn is priced as one.
    const m = models.MODELS.find((x) => x.id === modelId) || models.resolve(modelId);
    if (m && typeof m.price === "number") unit = m.price;
    // Effort moves token spend a long way — an Ultracode turn is several
    // times a Low one. Without this the monthly cap would mean nothing at
    // the top of the range. Model prices were measured at `high`, so the
    // high multiplier is 1 and this is a no-op for an unchanged setting.
    if (m && m.effort) {
      const e = models.resolveEffort(effortId);
      if (e && typeof e.mult === "number") unit *= e.mult;
    }
  }
  return unit * units;
}

/**
 * Ask permission before doing something that costs money.
 * Returns { ok: true } or { ok: false, reason } — callers must respect it.
 */
function canSpend(kind, units = 1, modelId, effortId) {
  const cost = estimate(kind, units, modelId, effortId);
  const s = status();
  if (cost === 0) return { ok: true, cost: 0 };

  // The platform ceiling outranks the account's. A customer can raise their
  // own cap to anything; they cannot move this one, so it is checked first
  // and its refusal does not invite them to go and change a setting.
  const p = platformStatus();
  if (p.configured && (p.exhausted || p.spent + cost > p.cap)) {
    return {
      ok: false,
      cost,
      platform: true,
      reason: "The AI is paused across all accounts while we top up. Nothing is lost — try again shortly.",
    };
  }

  if (s.exhausted) {
    return {
      ok: false,
      cost,
      reason: `This month's AI allowance is used up (A$${s.spent.toFixed(2)} of A$${s.cap}). It resets at the start of next month, or message us to lift it.`,
    };
  }
  if (s.spent + cost > s.cap) {
    return {
      ok: false,
      cost,
      reason: `That job needs about A$${cost.toFixed(2)} and A$${s.remaining.toFixed(2)} is left this month. Something smaller will still run, or message us to lift it.`,
    };
  }
  return { ok: true, cost };
}

/** Record money actually spent. Call this AFTER the work succeeds. */
function record(kind, units = 1, note, modelId, effortId) {
  const cost = estimate(kind, units, modelId, effortId);
  if (cost === 0) return status();
  const before = status();
  const entries = ledger();
  entries.push({
    at: new Date().toISOString(),
    month: monthKey(),
    kind,
    units,
    cost,
    note: note || null,
  });
  while (entries.length > 2000) entries.shift();
  store.saveCol("budget-ledger", entries);
  const life = lifetime();
  store.saveCol("budget-lifetime", { total: Math.round((life.total + cost) * 10000) / 10000, since: life.since });
  // and into the one counter that spans every account, so the total is a
  // number somebody can actually look at
  recordPlatform(monthKey(), cost);

  const after = status();
  const cfg = getConfig();
  if (before.percent < cfg.warnAtPercent && after.percent >= cfg.warnAtPercent) {
    store.logActivity(
      "budget",
      `Spend is at ${after.percent}% of the A$${after.cap} monthly cap (A$${after.spent.toFixed(2)} used)`
    );
  }
  if (!before.exhausted && after.exhausted) {
    store.logActivity(
      "budget",
      `Monthly spend cap of A$${after.cap} reached — paid AI work is paused until the cap is raised or the month rolls over`
    );
  }
  return after;
}

module.exports = {
  lifetime, getConfig, setConfig, status, canSpend, record, estimate, PRICES, platformStatus, platformCap};
