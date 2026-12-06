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
//   Opus 4.8    US$5/M in, US$25/M out → US$0.0275 → A$0.045
//   Sonnet 5    US$3/M in, US$15/M out → US$0.0165 → A$0.027
//   Haiku 4.5   US$1/M in, US$5/M out  → US$0.0055 → A$0.009
//
// Sonnet 5 is priced at list, not at the introductory rate, so the estimate
// doesn't quietly become an under-estimate when the intro period ends.
//
// Claude Fable 5 is deliberately absent: it costs twice Opus, requires 30-day
// data retention (a zero-retention account gets a 400 on every request), and
// needs refusal-fallback handling none of this code has. Adding it is a
// product decision with a bill attached, not a dropdown entry.
const MODELS = [
  {
    id: "claude-opus-4-8",
    name: "Opus 4.8",
    tag: "Most capable",
    blurb: "Best at long jobs that take several steps.",
    effort: true,
    price: 0.045,
  },
  {
    id: "claude-sonnet-5",
    name: "Sonnet 5",
    tag: "Balanced",
    blurb: "Nearly as sharp, noticeably quicker and cheaper.",
    effort: true,
    price: 0.027,
  },
  {
    id: "claude-haiku-4-5",
    name: "Haiku 4.5",
    tag: "Fastest",
    blurb: "For quick questions and simple edits.",
    effort: false,
    price: 0.009,
  },
];

const BY_ID = {};
MODELS.forEach((m) => { BY_ID[m.id] = m; });

// The default is whatever the install is configured for, so ANTHROPIC_MODEL
// still wins. If that's set to something not in the list it's honoured for
// the request but can't be chosen in the UI — an operator override, not a
// customer-facing option.
const DEFAULT_ID = process.env.ANTHROPIC_MODEL || process.env.MODEL || "claude-opus-4-8";

/** The chosen model, or the default. Never returns an unvetted id: the value
 *  arrives from the request body, so anything unrecognised falls back. */
function resolve(id) {
  if (id && BY_ID[id]) return BY_ID[id];
  if (BY_ID[DEFAULT_ID]) return BY_ID[DEFAULT_ID];
  // An operator-set model that isn't in the catalogue: run it, assume it takes
  // effort, and price it at the dearest rate so the cap can't be undershot.
  return { id: DEFAULT_ID, name: DEFAULT_ID, tag: "Configured", effort: true, price: 0.045 };
}

function list() {
  return MODELS.map((m) => Object.assign({}, m, { default: m.id === DEFAULT_ID }));
}

module.exports = { MODELS, list, resolve, DEFAULT_ID };
