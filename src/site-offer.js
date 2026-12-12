// What a "HarperLinks builds your website" request costs (AUD, GST inclusive).
//
// Prices (Dec 12): add-ons were halved. The website itself is free on
// Business and Enterprise (they include "website done for you"); Starter and
// Professional pay A$99. It was A$49 for a few hours, but the profit guide
// showed that left about 4 minutes of our time per build at 3x.
// Launch-discount members only get the free website after 3 paid months
// (site-requests.websiteFree). Add-ons cost the same on every plan. Change a number here and the Website page, the
// checkout and HQ all follow: the browser never sends an amount, it is always
// worked out from these ids on the server.

const BASE = {
  id: "website",
  name: "Your website, built by HarperLinks",
  priceAUD: 99,
  includes: ["Up to 5 pages", "Works on phones", "Your chat bot built in", "Contact form", "Hosting set up for you"],
};

// Every website is built and launched within this many days of the order (paid, or sent on a plan that includes it).
const DELIVERY_DAYS = 7;

const INCLUDED_PAGES = 5;
const EXTRA_PAGE_AUD = 8;

// Plans whose website build is included (base costs A$0).
const FREE_SITE_PLANS = ["business", "enterprise"];

const PAGES = ["Home", "About", "Services", "Contact", "Gallery", "Pricing", "FAQ", "Reviews", "Team", "Book online", "Shop", "Blog"];

const ADDONS = [
  { id: "booking", name: "Online booking", priceAUD: 19, blurb: "Customers book a time straight into your calendar." },
  { id: "shop", name: "Online shop", priceAUD: 25, blurb: "Sell up to 20 products with card payments." },
  { id: "copy", name: "We write all the words", priceAUD: 15, blurb: "Every page written for you, in your voice." },
  { id: "seo", name: "Google-ready setup", priceAUD: 12, blurb: "Titles, descriptions and a sitemap so Google can find you." },
  { id: "gbp", name: "Google Business Profile", priceAUD: 9, blurb: "Your map listing set up and linked to the site." },
  { id: "logo", name: "Logo design", priceAUD: 19, blurb: "A simple, clean logo if you don't have one." },
  { id: "blog", name: "Blog", priceAUD: 8, blurb: "A news page your AI team can post to." },
  { id: "gallery", name: "Photo gallery", priceAUD: 5, blurb: "Show off your work in a clean grid." },
  { id: "reviews", name: "Reviews wall", priceAUD: 5, blurb: "Your best Google reviews shown on the site." },
  { id: "domain", name: "Domain connected", priceAUD: 5, blurb: "We point your own web address at the new site." },
];

function addon(id) { return ADDONS.find((a) => a.id === id) || null; }

/** The price, worked out only from what was picked. */
/** Base price for a plan: free where the plan includes the website. */
/** free: whether this account's website is included. Defaults to its plan; site-requests
 *  passes false for a launch-discount member who hasn't paid 3 months yet. */
function basePrice(planId, free) {
  const inc = free === undefined ? FREE_SITE_PLANS.includes(planId) : !!free;
  return inc ? 0 : BASE.priceAUD;
}

function quote(pages, addonIds, planId, freeOverride) {
  const pageCount = Array.isArray(pages) ? pages.length : 0;
  const extraPages = Math.max(0, pageCount - INCLUDED_PAGES);
  const free = freeOverride === undefined ? FREE_SITE_PLANS.includes(planId) : !!freeOverride;
  const lines = [{ id: BASE.id, name: free ? BASE.name + " (included with your plan)" : BASE.name, priceAUD: basePrice(planId, free) }];
  if (extraPages) lines.push({ id: "pages", name: `${extraPages} extra page${extraPages === 1 ? "" : "s"}`, priceAUD: extraPages * EXTRA_PAGE_AUD });
  for (const id of addonIds || []) {
    const a = addon(id);
    if (a) lines.push({ id: a.id, name: a.name, priceAUD: a.priceAUD });
  }
  const totalAUD = lines.reduce((n, l) => n + l.priceAUD, 0);
  return { lines, totalAUD };
}

module.exports = { DELIVERY_DAYS, FREE_SITE_PLANS, basePrice, BASE, PAGES, ADDONS, INCLUDED_PAGES, EXTRA_PAGE_AUD, addon, quote };
