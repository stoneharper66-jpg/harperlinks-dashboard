// What a "HarperLinks builds your website" request costs (AUD, GST inclusive).
//
// PLACEHOLDER PRICES (Dec 12): set by Claude so the flow could be built and
// tested; Stone to confirm. Change a number here and the Website page, the
// checkout and HQ all follow: the browser never sends an amount, it is always
// worked out from these ids on the server.

const BASE = {
  id: "website",
  name: "Your website, built by HarperLinks",
  priceAUD: 499,
  includes: ["Up to 5 pages", "Works on phones", "Your chat bot built in", "Contact form", "Hosting set up for you"],
};

const INCLUDED_PAGES = 5;
const EXTRA_PAGE_AUD = 49;

const PAGES = ["Home", "About", "Services", "Contact", "Gallery", "Pricing", "FAQ", "Reviews", "Team", "Book online", "Shop", "Blog"];

const ADDONS = [
  { id: "booking", name: "Online booking", priceAUD: 149, blurb: "Customers book a time straight into your calendar." },
  { id: "shop", name: "Online shop", priceAUD: 299, blurb: "Sell up to 20 products with card payments." },
  { id: "copy", name: "We write all the words", priceAUD: 149, blurb: "Every page written for you, in your voice." },
  { id: "seo", name: "Google-ready setup", priceAUD: 129, blurb: "Titles, descriptions and a sitemap so Google can find you." },
  { id: "gbp", name: "Google Business Profile", priceAUD: 99, blurb: "Your map listing set up and linked to the site." },
  { id: "logo", name: "Logo design", priceAUD: 199, blurb: "A simple, clean logo if you don't have one." },
  { id: "blog", name: "Blog", priceAUD: 79, blurb: "A news page your AI team can post to." },
  { id: "gallery", name: "Photo gallery", priceAUD: 59, blurb: "Show off your work in a clean grid." },
  { id: "reviews", name: "Reviews wall", priceAUD: 59, blurb: "Your best Google reviews shown on the site." },
  { id: "domain", name: "Domain connected", priceAUD: 39, blurb: "We point your own web address at the new site." },
];

function addon(id) { return ADDONS.find((a) => a.id === id) || null; }

/** The price, worked out only from what was picked. */
function quote(pages, addonIds) {
  const pageCount = Array.isArray(pages) ? pages.length : 0;
  const extraPages = Math.max(0, pageCount - INCLUDED_PAGES);
  const lines = [{ id: BASE.id, name: BASE.name, priceAUD: BASE.priceAUD }];
  if (extraPages) lines.push({ id: "pages", name: `${extraPages} extra page${extraPages === 1 ? "" : "s"}`, priceAUD: extraPages * EXTRA_PAGE_AUD });
  for (const id of addonIds || []) {
    const a = addon(id);
    if (a) lines.push({ id: a.id, name: a.name, priceAUD: a.priceAUD });
  }
  const totalAUD = lines.reduce((n, l) => n + l.priceAUD, 0);
  return { lines, totalAUD };
}

module.exports = { BASE, PAGES, ADDONS, INCLUDED_PAGES, EXTRA_PAGE_AUD, addon, quote };
