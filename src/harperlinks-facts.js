// What every AI knows about HarperLinks itself: the company, the team, the
// plans, prices, credits, what's done for you, and the live launch offer.
//
// Built fresh on every call from the same catalogue the checkout charges
// from (src/credits/catalog.js) and the live launch offer
// (src/launch-offer.js), so a price change or a filled founding spot reaches
// every teammate and the website chat straight away. Nothing here is typed
// twice, which is how the old hand-written brief drifted (it still said a
// short video was 400 credits after the price went to 120).

const catalog = require("./credits/catalog");

const money = (n) => "A$" + (Number(n) % 1 ? Number(n).toFixed(2) : String(n));
const num = (n) => Number(n).toLocaleString("en-AU");

function plans() {
  return catalog.PLAN_IDS.map((id) => {
    const p = catalog.PLANS[id];
    const roll = p.rolloverMonths ? `unused credits roll over ${p.rolloverMonths} month${p.rolloverMonths > 1 ? "s" : ""}` : "credits reset each month";
    const disc = p.topupDiscount ? `, ${Math.round(p.topupDiscount * 100)}% off top-ups` : "";
    return `- ${p.name} ${money(p.priceAUD)}/month${p.popular ? " (most popular)" : ""}: ${num(p.monthlyCredits)} credits, ${roll}, ${p.report} AI report, ${p.support} support${disc}, ${p.seats} team seat${p.seats > 1 ? "s" : ""}, ${p.minTermMonths > 1 ? p.minTermMonths + "-month minimum" : "month to month"}. ${p.service}`;
  }).join("\n");
}

function costs() {
  return Object.values(catalog.ACTIONS)
    .filter((a) => !/phone/i.test(a.label) || catalog.FLAGS.phoneReceptionist)
    .map((a) => `${a.label} ${a.credits}${a.unit ? " " + a.unit : ""}`).join(" · ");
}

function essentials() {
  return Object.values(catalog.ACTIONS).filter((a) => a.essential).map((a) => a.label.toLowerCase()).join(", ");
}

function packs() {
  const lp = Object.values(catalog.LAUNCH_PACKS).map((p) =>
    `- ${p.name} ${p.includedWithPlan ? "(free with Enterprise)" : money(p.priceAUD)}: ${p.includes.join("; ")}.`).join("\n");
  const ad = Object.values(catalog.ADDONS).map((p) => `${p.name} ${money(p.priceAUD)} (${p.includes.join(", ")})`).join(" · ");
  const tu = Object.values(catalog.TOPUP_PACKS).map((p) => `${p.label} ${money(p.priceAUD)}`).join(" · ");
  return { lp, ad, tu };
}

function connections() {
  try {
    const { CONNECTORS } = require("./connector-defs");
    return Object.values(CONNECTORS).filter((c) => c.group !== "hq").map((c) => c.name).join(", ");
  } catch { return "Instagram, Facebook, TikTok, Google Business, Google Calendar and more"; }
}

function offer() {
  // Before launch: nothing can be bought. The website is a coming-soon page
  // where people claim a launch spot for free.
  if (process.env.SALES_OPEN !== "1") {
    return "STATUS: HarperLinks is NOT on sale yet. It is launching soon, and the website (harperlinks.com) is a coming-soon page. Nobody can buy a plan or start a trial today. " +
      "What people CAN do now: claim a launch spot on harperlinks.com by entering their name and email, then telling Harper about their business. It's free, nothing is charged. " +
      "The first 10 people to claim get 50% off for life, the next 30 get 30% off for life. We email them before launch to lock in their price. " +
      "If anyone asks to buy, sign up, pay or start a trial, tell them it isn't open yet and point them to the claim form on the page. The plans and prices below are what launch pricing will be based on.";
  }
  try {
    const st = require("./launch-offer").publicStatus();
    if (!st.offer) return "There is no launch discount running right now. Plans are full price.";
    const o = st.offer;
    const prices = catalog.PLAN_IDS.map((id) => `${catalog.PLANS[id].name} ${money(o.prices[id])}`).join(", ");
    return `LAUNCH OFFER, live right now: ${o.percent}% off for life for the next ${o.spotsLeft} of ${o.slots} ${o.tier === "founding" ? "founding members" : "early members"} (${prices} a month). The first 10 customers get 50% off for life, the next 30 get 30% off for life, then normal prices.`;
  } catch (e) {
    return "The first 10 customers get 50% off for life and the next 30 get 30% off for life; check the pricing page for spots left.";
  }
}

// The latest shipped changes, learned from our build history (src/learn.js).
function news() {
  try { const w = require("./learn").whatsNew(); return w ? "\n\n" + w : ""; } catch { return ""; }
}

/** The fact sheet. Plain text, ready to drop into a system prompt. */
function facts() {
  const p = packs();
  const today = new Date().toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Perth" });
  return `ABOUT HARPERLINKS (current as of ${today}; this is the truth, use it confidently)
HarperLinks is an AI team that runs your business, made by a father-and-son business in Perth, Western Australia: Stone and Terry. It's for any business, from a one-person trade to a busy team. Owners tell their AI team what they want in plain English, and the team gets on with it on autopilot: social posts, leads and follow-ups, bookings, customer replies, the website and automations. It learns the business as it goes, and big things (spending money, anything public-facing for the first time, anything risky) wait for the owner's OK.
HOW TO DESCRIBE US: say "your business", "business owners" or "any business". Never call HarperLinks a tool "for small businesses" or say "small business"; owners of every size find that off-putting.

THE TEAM (seven): Sage (social content), Flynn (leads and sales follow-up), Harper (clash-checked bookings), Riley (customer support and the website chat bubble), Indi (builds and edits the website, with a security scan on every change), Darcy (automations), plus the HarperLinks robot in the corner of the dashboard that you can ask anything.${catalog.FLAGS.phoneReceptionist ? " An AI phone receptionist is available." : " An AI phone receptionist is coming but is NOT built yet; say so plainly."}

PLANS (AUD, 7-day free trial, cancel anytime). Every plan unlocks every feature and the whole team; plans differ only in credits, rollover, report, support, top-up discount and how much we set up for you:
${plans()}

DONE FOR YOU: yes, the HarperLinks team builds things for customers. Professional and up: we build the website and set up the dashboard within 7 days. Business adds 3 automations and trains the AI on their FAQs. Enterprise adds monthly website changes done for them. On Starter, or for a one-off, they can buy a Launch Pack or the Website rebuild add-on below. So if someone asks "can the HarperLinks team make my website for me?", the answer is yes, and say how.

${offer()}

CREDITS: a credit is a unit of AI work. Costs: ${costs()}.
If credits run out, the essentials keep running on a small buffer (${essentials()}); content, pictures, video and website edits pause until they top up. Bought top-up credits don't expire while the plan is active; oldest credits are spent first.
Top-ups: ${p.tu}.

LAUNCH PACKS (one-off setup we do, so the busy first month doesn't eat monthly credits):
${p.lp}
Add-ons: ${p.ad}.

CONNECTIONS the team can plug into today: Instagram, Facebook, TikTok, Google Business, ${connections()}.

USING THE DASHBOARD: new owners go through a short setup chat with Harper (website, details, connecting Instagram, Facebook, TikTok, Google Business and Google Calendar), then a welcome tour. Anyone can ask for the tutorial again at any time. Accounts connect on the Connections page; the website chat bubble is set up on the Chat bubble page; the website is built and edited on the Website page; plans and credits are on Billing.

CONTACT: Stone and Terry reply personally. If a question about HarperLinks isn't answered above, say you'll check with them (or offer to add a task to ask them), never just "I can't confirm".${news()}`;
}

module.exports = { facts };
