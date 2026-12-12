/* Demo account (Dec 12) — LOCAL ONLY.

   One test account ("demo") filled with random but believable numbers, so
   every page can be checked with something on it. Real accounts never see any
   of this: everything here is gated on the account id being "demo" AND the
   server not running on Railway (live). Delete this file and the two calls to
   it (social-stats.js, scripts/seed-demo.js) to remove it entirely. */
const tenant = require("./tenant");

const DEMO_ID = "demo";
function on() {
  return !process.env.RAILWAY_ENVIRONMENT && process.env.HL_DEMO !== "0" && tenant.current() === DEMO_ID;
}

// Seeded random, so the numbers stay put between reloads of the same day.
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function daySeed(extra) { const d = new Date(); return d.getFullYear() * 1000 + d.getMonth() * 40 + d.getDate() + (extra || 0); }

/** Fake GoHighLevel social results, the same shape shapeStats() returns. */
function socialStats(days) {
  const r = rng(daySeed(days));
  const labels = [];
  for (let i = days - 1; i >= 0; i--) labels.push(new Date(Date.now() - i * 86400e3).toISOString().slice(0, 10));
  const curve = (base, grow, noise) => labels.map((_, i) => Math.max(0, Math.round(base * (1 + grow * i / days) * (1 + (r() - 0.5) * noise))));
  const P = [
    ["instagram", 2400, 0.9], ["facebook", 1300, 0.5], ["tiktok", 4100, 1.4], ["youtube", 380, 0.6],
  ];
  const platforms = P.map(([platform, base, grow]) => {
    const views = curve(base / 6, grow, 0.9);
    const likes = views.map((v) => Math.round(v * (0.04 + r() * 0.05)));
    let f = Math.round(base * (0.8 + r() * 0.4));
    const followers = labels.map(() => (f += Math.round(r() * 9 * grow)));
    return {
      platform,
      followers: followers[followers.length - 1],
      views: views.reduce((a, b) => a + b, 0),
      likes: likes.reduce((a, b) => a + b, 0),
      comments: Math.round(likes.reduce((a, b) => a + b, 0) * (0.08 + r() * 0.06)),
      shares: Math.round(r() * 60 * grow),
      posts: Math.round(days / 7 * (2 + r() * 3)),
      viewsChange: Math.round((r() - 0.25) * 60),
      series: { views, followers, likes },
    };
  });
  const sum = (k) => platforms.reduce((a, p) => a + p[k], 0);
  const views = labels.map((_, i) => platforms.reduce((a, p) => a + p.series.views[i], 0));
  const likes = labels.map((_, i) => platforms.reduce((a, p) => a + p.series.likes[i], 0));
  return {
    labels,
    totals: { followers: sum("followers"), views: sum("views"), likes: sum("likes"), comments: sum("comments"), posts: sum("posts") },
    change: { views: Math.round((r() - 0.2) * 50), posts: Math.round((r() - 0.3) * 40), reach: Math.round((r() - 0.2) * 45) },
    series: { views, likes, comments: likes.map((l) => Math.round(l * 0.12)) },
    platforms,
  };
}

/** Fake published posts with numbers, for the Results list. */
function socialPosts(days) {
  const r = rng(daySeed(7));
  const lines = ["Weekend special: free coffee with any breakfast", "Meet the team behind the counter", "Our new spring menu is here",
    "Behind the scenes: 5am bake", "Customer of the week", "3 tips for a better flat white", "We're hiring a barista", "Rainy day? Soup's on"];
  const plats = ["instagram", "tiktok", "facebook", "instagram", "youtube", "tiktok", "instagram", "facebook"];
  return lines.map((t, i) => {
    const at = new Date(Date.now() - (i * days / lines.length + r()) * 86400e3).toISOString();
    const views = Math.round(300 + r() * 4200);
    return { id: "demo-post-" + i, platform: plats[i], caption: t, status: "published", link: null, at, views, likes: Math.round(views * (0.03 + r() * 0.07)), comments: Math.round(r() * 40), shares: Math.round(r() * 25), thumb: null, video: null, demo: true };
  });
}

module.exports = { DEMO_ID, on, socialStats, socialPosts, rng };
