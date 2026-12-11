const test = require("node:test");
const assert = require("node:assert");
const s = require("../src/social-stats");

test("statistics: totals, change and per-platform numbers come straight from GHL", () => {
  const out = s._shapeStats({ results: {
    dayRange: ["Mon", "Tue"],
    totals: { posts: 3, likes: 5, followers: 120, impressions: 900, comments: 2 },
    platformTotals: { impressions: { tiktok: { total: 600, series: [200, 400] } }, followers: { tiktok: { total: 120, series: [118, 120] } }, likes: { tiktok: { total: 4, series: [1, 3] } } },
    breakdowns: { impressions: { total: 900, totalChange: 12.5, platforms: { tiktok: { value: 600, change: 20 } } }, posts: { total: 3, totalChange: 0, platforms: { tiktok: { value: 2, change: 0 } } }, engagement: { tiktok: { likes: 4, comments: 1, shares: 0 } } },
    postPerformance: { impressions: [300, 600] },
  } });
  assert.deepStrictEqual(out.totals, { followers: 120, views: 900, likes: 5, comments: 2, posts: 3 });
  assert.strictEqual(out.change.views, 12.5);
  const tk = out.platforms[0];
  assert.strictEqual(tk.platform, "tiktok");
  assert.strictEqual(tk.followers, 120); // latest day, not a sum
  assert.strictEqual(tk.views, 600);
  assert.strictEqual(tk.comments, 1);
});

test("statistics: missing figures stay null, never made up", () => {
  const out = s._shapeStats({ results: {} });
  assert.deepStrictEqual(out.totals, { followers: null, views: null, likes: null, comments: null, posts: null });
  assert.deepStrictEqual(out.platforms, []);
});

test("post rows read insights when GHL has synced them, null otherwise", () => {
  const a = s._shapePost({ _id: "p1", accountIds: ["acc"], summary: "Hi", insights: { like: 7, comment: 2, share: 1 }, previewLink: "https://x" }, { acc: "instagram" });
  assert.strictEqual(a.platform, "instagram");
  assert.strictEqual(a.likes, 7);
  assert.strictEqual(a.comments, 2);
  assert.strictEqual(a.views, null);
  assert.strictEqual(a.link, "https://x");
  const b = s._shapePost({ _id: "p2", platform: "tiktok" }, {});
  assert.strictEqual(b.likes, null);
});
