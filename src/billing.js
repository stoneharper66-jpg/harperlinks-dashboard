// Buying credits from inside the dashboard.
//
// Until now nothing sold a top-up. The webhook knew how to grant one, the
// catalog knew what one cost, and there was no way for a customer to hand
// over the money.
//
// This builds a Stripe Checkout Session per purchase rather than pointing at
// a pre-made payment link, for two reasons:
//
//   1. A top-up's price depends on the buyer's plan — Business pays 10% less
//      and Enterprise 20% less. A fixed payment link has one price, so a
//      link-per-pack-per-plan would be twelve links to keep in step with the
//      catalog. The amount is computed here instead, from the one catalog
//      every other part of the app already reads.
//
//   2. The buyer is signed in, so the session can carry their Stripe customer
//      id. The webhook matches a purchase to an account by that id, and a
//      payment link bought by a logged-in customer would still make them
//      retype the email it matches on.
//
// The session's metadata is the contract with src/stripe-hook.js: it reads
// `credit_kind` to tell a credit purchase from a subscription, then `pack_id`
// to decide how many credits to grant. Those two strings are why a purchase
// turns into credits, so they are built from the catalog rather than typed.

const stripe = require("./stripe");
const catalog = require("./credits/catalog");
const { publicBaseUrl } = require("./base-url");

// Read off the live products rather than guessed: HarperLinks Professional,
// Business and Enterprise all carry this one.
const TAX_CODE = "txcd_10103001";

const KINDS = {
  topup: { table: catalog.TOPUP_PACKS, noun: "credit top-up" },
  launch_pack: { table: catalog.LAUNCH_PACKS, noun: "Launch Pack" },
  addon: { table: catalog.ADDONS, noun: "add-on" },
};

/** What this buyer pays for this pack, in cents. */
function amountCents(kind, packId, planId) {
  if (kind === "topup") {
    const price = catalog.topupPriceAUD(packId, planId);
    return price == null ? null : Math.round(price * 100);
  }
  const pack = KINDS[kind].table[packId];
  if (!pack) return null;
  return Math.round(pack.priceAUD * 100);
}

function describe(kind, packId) {
  const pack = KINDS[kind] && KINDS[kind].table[packId];
  if (!pack) return null;
  if (kind === "topup") return `HarperLinks ${pack.label}`;
  return `HarperLinks — ${pack.name}`;
}

/**
 * Build the Stripe Checkout URL for one purchase.
 * Returns { ok, url } or { ok:false, error } — never throws at the caller.
 */
async function checkout({ kind, packId, user, origin }) {
  // The request is checked before the integration is. A nonsense pack id is
  // nonsense whether or not Stripe is connected, and answering "Stripe isn't
  // connected" to it sends whoever is debugging to the wrong place.
  if (!KINDS[kind]) return { ok: false, error: `Unknown purchase type "${kind}"` };

  const planId = (user && user.plan) || catalog.DEFAULT_PLAN;
  const cents = amountCents(kind, packId, planId);
  const name = describe(kind, packId);
  if (cents == null || !name) {
    return { ok: false, error: `There's no ${KINDS[kind].noun} called "${packId}".` };
  }
  // A free pack (Enterprise's included Launch Pack) must not reach Stripe —
  // it has nothing to charge for.
  if (cents <= 0) {
    return { ok: false, error: "That one is already included in your plan." };
  }

  if (!stripe.isConfigured()) {
    return { ok: false, error: "Stripe isn't connected yet — add it under Connections." };
  }

  const base = (origin || "").replace(/\/+$/, "");
  const body = {
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "aud",
    "line_items[0][price_data][unit_amount]": String(cents),
    "line_items[0][price_data][tax_behavior]": "inclusive",
    "line_items[0][price_data][product_data][name]": name,
    // Managed Payments refuses a line item without one, so every purchase
    // 400'd on "the product tax code is missing". This is the code the three
    // existing HarperLinks products already carry — SaaS, business use —
    // so a top-up is taxed the same way the subscription it tops up is.
    "line_items[0][price_data][product_data][tax_code]": TAX_CODE,
    "automatic_tax[enabled]": "true",
    // No payment_method_types here: Managed Payments is on for this account
    // and Stripe 400s the parameter outright — it decides the methods. The
    // protection against a method that settles later is the payment_status
    // check in the webhook, which is the right place for it anyway.
    // The two strings the webhook reads. Without them the money arrives and
    // the credits do not.
    "metadata[credit_kind]": kind,
    "metadata[pack_id]": packId,
    "metadata[plan_at_purchase]": planId,
    success_url: `${base}/?bought=${encodeURIComponent(kind)}`,
    cancel_url: `${base}/?bought=cancelled`,
  };

  // Attach to the Stripe customer we already have, so the webhook can match
  // the purchase to this account without asking them to retype anything.
  if (user && user.stripeCustomerId) {
    body.customer = user.stripeCustomerId;
  } else if (user && user.email) {
    body.customer_email = user.email;
    body.customer_creation = "always";
  } else {
    body.customer_creation = "always";
  }

  try {
    const session = await stripe.call("/checkout/sessions", { method: "POST", body });
    if (!session || !session.url) return { ok: false, error: "Stripe did not return a checkout link." };
    return { ok: true, url: session.url, amountAUD: cents / 100 };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

/** Everything buyable, priced for this plan — what the UI lists. */
function catalogFor(planId) {
  const plan = catalog.plan(planId) || catalog.plan(catalog.DEFAULT_PLAN);
  const topups = Object.values(catalog.TOPUP_PACKS).map((p) => ({
    kind: "topup", id: p.id, label: p.label, credits: p.credits,
    priceAUD: catalog.topupPriceAUD(p.id, planId),
    fullPriceAUD: p.priceAUD,
    saved: Math.round((p.priceAUD - catalog.topupPriceAUD(p.id, planId)) * 100) / 100,
  }));
  const packs = Object.values(catalog.LAUNCH_PACKS)
    .filter((p) => p.priceAUD > 0)
    .map((p) => ({ kind: "launch_pack", id: p.id, label: p.name, credits: p.credits, priceAUD: p.priceAUD, includes: p.includes }));
  const addons = Object.values(catalog.ADDONS)
    .map((p) => ({ kind: "addon", id: p.id, label: p.name, credits: p.credits, priceAUD: p.priceAUD, includes: p.includes }));
  // Every plan, so the billing page can draw them from here instead of a
  // list typed into the UI — which is how it ended up showing three plans
  // and selling features that were still in development.
  const plans = catalog.PLAN_IDS.map((id) => {
    const p = catalog.PLANS[id];
    return {
      id: p.id, name: p.name, priceAUD: p.priceAUD, monthlyCredits: p.monthlyCredits,
      rolloverMonths: p.rolloverMonths, topupDiscount: p.topupDiscount,
      report: p.report, support: p.support, popular: !!p.popular,
      launchPackIncluded: !!p.launchPackIncluded, blurb: p.blurb,
      service: p.service || "", serviceIncludes: p.serviceIncludes || [],
      minTermMonths: p.minTermMonths, seats: p.seats, phone: p.phone, videoMaxSeconds: p.videoMaxSeconds,
    };
  });
  return { plan: plan && plan.id, discount: (plan && plan.topupDiscount) || 0, plans, topups, packs, addons };
}

/**
 * Checkout for a plan, bought from the website by somebody who has no
 * account yet.
 *
 * Built the same way as a top-up rather than as a pre-made payment link.
 * A link means a Stripe product and price per plan, kept in step with the
 * catalog by hand — which is how the website ended up selling four plans
 * while Stripe had three, with Starter, the entry price, unbuyable.
 *
 * The amount never comes from the browser. It is looked up from the plan id,
 * so a request claiming Enterprise costs A$1 gets Enterprise's real price.
 */
/*
 * Where Stripe sends a buyer once the card goes through.
 *
 * This used to be the marketing site's front page with "?paid=1" on it — a
 * page that says well done and does nothing. Everything that turned money
 * into an account depended on an email arriving: no email, no claim link, no
 * way in, and a refund. src/claims.js has always been able to open a claim
 * from the Stripe session id instead ("no email needed at all", claims.js:16)
 * and claim.html has always read ?session=. Nothing ever put the session id
 * on the URL, so that whole path was dead code.
 *
 * {CHECKOUT_SESSION_ID} is Stripe's own placeholder — it substitutes the real
 * id when it redirects, so the id only ever reaches the browser that actually
 * completed the payment. That is the same reasoning as the comment below
 * about not returning the session id to the caller: it is proof of purchase
 * AND identity, so it may be handed to the payer and to nobody else.
 *
 * Falls back to the old behaviour if PUBLIC_BASE_URL isn't configured, since
 * without it there is no dashboard address to send anyone to, and a working
 * email path beats a broken link.
 */
function successUrl(siteBase) {
  const app = publicBaseUrl();
  if (!app) return `${siteBase}/?paid=1`;
  return `${app}/claim.html?session={CHECKOUT_SESSION_ID}`;
}

async function checkoutPlan({ planId, origin, email }) {
  const plan = catalog.PLANS[planId];
  if (!plan) return { ok: false, error: `There's no plan called "${planId}".` };
  if (!stripe.isConfigured()) {
    return { ok: false, error: "Payments aren't switched on just yet — message us and we'll set you up." };
  }

  const base = (origin || "").replace(/\/+$/, "");
  const body = {
    mode: "subscription",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "aud",
    "line_items[0][price_data][unit_amount]": String(Math.round(plan.priceAUD * 100)),
    "line_items[0][price_data][tax_behavior]": "inclusive",
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": `HarperLinks ${plan.name}`,
    "line_items[0][price_data][product_data][tax_code]": TAX_CODE,
    "automatic_tax[enabled]": "true",
    "tax_id_collection[enabled]": "true",
    // Seven days free, the same as the three existing payment links.
    "subscription_data[trial_period_days]": "7",
    // The webhook maps a payment to a plan by amount first; this is the
    // belt to that braces, and it is what makes a $0 trial signup land on
    // the right plan when there is no amount to map.
    "metadata[plan]": planId,
    "subscription_data[metadata][plan]": planId,
    "subscription_data[metadata][min_term_months]": String(plan.minTermMonths || 1),
    ...(plan.minTermMonths > 1 ? { "custom_text[submit][message]": `${plan.name} has a ${plan.minTermMonths}-month minimum term (your 7 free days come first). After that you can cancel any time.` } : {}),
    success_url: successUrl(base),
    cancel_url: `${base}/#pricing`,
  };
  // Deliberately NOT setting customer_email from the request. Stripe locks a
  // pre-filled address on its own page, so an anonymous caller who could
  // choose it was choosing whose account got created: pay $0 for a 7-day
  // trial against someone else's email, and the webhook mints a claim for
  // that address which the payer can then redeem. Stripe collects the email
  // from the person actually holding the card instead.

  try {
    // The launch offer (src/launch-offer.js): while founding or early spots
    // are left, the session carries that tier's forever-coupon and holds the
    // spot. Subscriptions only — top-ups never get it.
    const { session, offer } = await require("./launch-offer").withOffer(stripe, body,
      (b) => stripe.call("/checkout/sessions", { method: "POST", body: b }), { planId, priceAUD: plan.priceAUD });
    if (!session || !session.url) return { ok: false, error: "Stripe did not return a checkout link." };
    // No sessionId in the response: /api/claim treats one as proof of both
    // purchase and identity, so handing it to an anonymous caller hands
    // them an account.
    return { ok: true, url: session.url, plan: planId, amountAUD: plan.priceAUD,
      offer: offer ? { tier: offer.tier, percent: offer.percent,
        priceAUD: require("./launch-offer").offerPrice(plan.priceAUD, offer.percent) } : null };
  } catch (err) {
    return { ok: false, error: String(err.message || err) };
  }
}

module.exports = { checkout, checkoutPlan, catalogFor, amountCents, describe };
