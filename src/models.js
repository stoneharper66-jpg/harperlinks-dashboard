// The models a customer may choose per message.
//
// Only models this product can actually run are listed. Two things differ
// between them and both will break a request if ignored:
//
//   effort  output_config.effort is supported on Opus 4.5+, Sonnet 4.6 and
//           Sonnet 5, and ERRORS on Haiku 4.5. The engine omits output_config
//           entirely for a model with effort:false rather than sending a
//           parameter the API rejects.
//   price   the budget ledger is per-turn, so a single flat rate would bill a
//           Haiku turn at the Opus rate — charging five times over for picking
//           the cheap one. Each model carries its own estimate.
//
// Prices are AUD per chat turn, on the same ~2,000-in / ~700-out shape the
// ledger has always assumed, converted from Anthropic's USD list price at
// ~0.65 AUD/USD with headroom. Over-estimating is the safe direction: it stops
// spending early rather than sailing past the cap.
//
//   Haiku 5.5   US$0.10/M in, US$0.50/M out → US$0.00055 → A$0.001
//
// Dec 10: Stone asked for the cheapest model ONLY. Opus 4.8, Sonnet 5 and
// Haiku 4.5 were removed; every call in the product now runs on Haiku 5.5.
//
// Sonnet 5 is priced at list, not at the introductory rate, so the estimate
// doesn't quietly become an under-estimate when the intro period ends.
//
// Claude Fable 5 is deliberately absent: it costs twice Opus, requires 30-day
// data retention (a zero-retention account gets a 400 on every request), and
// needs refusal-fallback handling none of this code has. Adding it is a
// product decision with a bill attached, not a dropdown entry.
// Dec 12: Sonnet and Opus are back, but ONLY for the plans that include them
// (catalog RULES: Business gets Sonnet, Enterprise Sonnet + Opus). The credit
// meter bills each turn's real cost, so a better model can't break the 3x
// margin; it just uses the customer's credits faster. Background jobs still
// run on Haiku (DEFAULT_ID / LIGHT_ID).
//   Sonnet 5.5  US$2/M in, US$10/M out → ~US$0.011 a turn → A$0.02
//   Opus 5.5    US$4/M in, US$20/M out → ~US$0.022 a turn → A$0.04
const MODELS = [
  {
    id: "claude-haiku-5-5",
    name: "Haiku 5.5",
    tag: "Fast",
    blurb: "Fast and good for everyday jobs.",
    effort: true,
    price: 0.001,
  },
  {
    id: "claude-sonnet-5-5",
    name: "Sonnet 5.5",
    tag: "Smarter",
    blurb: "Sharper writing and planning. Uses credits faster.",
    effort: true,
    price: 0.02,
  },
  {
    id: "claude-opus-5-5",
    name: "Opus 5.5",
    tag: "Best",
    blurb: "The best for key work. Uses credits fastest.",
    effort: true,
    price: 0.04,
  },
];

/* ---- effort -------------------------------------------------------------
   output_config.effort decides how hard the model works a turn: how many
   tool calls it makes, how thorough it is, how much it writes. Low really
   does do a lesser job, and max really does grind — that is the point of
   exposing it.

   Three things make this more than a dropdown:

   1. Haiku 4.5 REJECTS output_config outright. The control is hidden for any
      model with effort:false, and the engine omits the parameter.
   2. Effort changes token spend substantially, and the ledger prices a turn.
      Billing a `max` turn at the `low` rate would make the monthly cap
      meaningless, so each level carries a multiplier on the model's price.
      The model prices were measured at `high`, so high is 1x by definition.
   3. A harder turn needs somewhere to put the extra work. max_tokens is
      raised for the top two levels — but only to 21,000, because the SDK
      refuses a NON-STREAMING request whose estimated time exceeds ten
      minutes, and its formula (60min x max_tokens / 128000) crosses that at
      21,333. The engine calls messages.create without streaming, so 21,000
      is the ceiling until that changes. Asking for 32k here would throw
      before the request was ever sent.

   `api` is the real API value; `name` is what the owner sees. "Ultracode" is
   Stone's name for the genuine ceiling, which the API calls `max`. */
const EFFORTS = [
  { id: "low",       api: "low",    name: "Low",       blurb: "Quick and cheap. Does the obvious thing and stops.", mult: 0.45, maxTokens: 16000 },
  { id: "medium",    api: "medium", name: "Medium",    blurb: "Balanced. Fine for everyday jobs.",                  mult: 0.7,  maxTokens: 16000 },
  { id: "high",      api: "high",   name: "High",      blurb: "Thorough. The standard setting.",                    mult: 1,    maxTokens: 16000 },
  { id: "max",       api: "xhigh",  name: "Max",       blurb: "Works much harder. Best for multi-step jobs.",       mult: 1.8,  maxTokens: 21000 },
  { id: "ultracode", api: "max",    name: "Ultracode", blurb: "Everything it has. Slow and dear, but it grinds.",   mult: 3,    maxTokens: 21000 },
];

const EFFORT_BY_ID = {};
EFFORTS.forEach((e) => { EFFORT_BY_ID[e.id] = e; });

// The level the install runs at when nobody picks. EFFORT= still wins.
const DEFAULT_EFFORT = (function () {
  const want = String(process.env.EFFORT || "medium").toLowerCase();
  return EFFORT_BY_ID[want] ? want
    : (EFFORTS.filter((e) => e.api === want)[0] || {}).id || "medium";
})();

/** The chosen effort, or the default. The value arrives from the request
 *  body, so anything unrecognised falls back rather than reaching the API. */
function resolveEffort(id) {
  return EFFORT_BY_ID[id] || EFFORT_BY_ID[DEFAULT_EFFORT] || EFFORTS[2];
}

function listEfforts() {
  return EFFORTS.map((e) => Object.assign({}, e, { default: e.id === DEFAULT_EFFORT }));
}

const BY_ID = {};
MODELS.forEach((m) => { BY_ID[m.id] = m; });

/* ---- spend tiers (Dec 10) ------------------------------------------------
   Every call used to run on Opus at high effort, because ANTHROPIC_MODEL was
   set to Opus and every file read it — website chat replies, one-line
   summaries, the lot. Now there are two tiers:

   CHAT   the owner's chats with the team. Sonnet: nearly as sharp, far
          cheaper. The owner can still pick Opus per message in the composer.
   LIGHT  background and short jobs (website chat, summaries, insights,
          call replies, site checks). Haiku.

   CHAT_MODEL / LIGHT_MODEL override them. ANTHROPIC_MODEL is deliberately no
   longer read: it's what pinned everything to Opus. */
// Pinned on purpose: no env override, so a stray CHAT_MODEL on the host can't
// quietly put an expensive model back.
const DEFAULT_ID = "claude-haiku-5-5";
const LIGHT_ID = "claude-haiku-5-5";

/** output_config for a model, or nothing: Haiku 4.5 rejects the parameter. */
function effortParam(modelId, effortApi) {
  const m = BY_ID[modelId];
  if (m && m.effort === false) return {};
  return effortApi ? { output_config: { effort: effortApi } } : {};
}

/** The models a plan may use, and its default. No plan given = Haiku only. */
function planModels(planId) {
  let r = null;
  try { r = planId ? require("./credits/catalog").rulesFor(planId) : null; } catch { /* no catalog */ }
  const ids = (r && r.models && r.models.length) ? r.models : [DEFAULT_ID];
  return { ids, def: (r && ids.includes(r.defaultModel)) ? r.defaultModel : ids[0] };
}

/** The chosen model, or the plan's default. Never returns an unvetted id: the
 *  value arrives from the request body, so anything unrecognised, or a model
 *  the plan doesn't include, falls back. */
function resolve(id, planId) {
  const { ids, def } = planModels(planId);
  if (id && BY_ID[id] && ids.includes(id)) return BY_ID[id];
  if (BY_ID[def]) return BY_ID[def];
  return BY_ID[DEFAULT_ID] || MODELS[0];
}

function list(planId) {
  const { ids, def } = planModels(planId);
  return MODELS.filter((m) => ids.includes(m.id)).map((m) => Object.assign({}, m, { default: m.id === def }));
}

module.exports = {
  MODELS, list, resolve, DEFAULT_ID, LIGHT_ID, effortParam,
  EFFORTS, listEfforts, resolveEffort, DEFAULT_EFFORT,
};
