// Makeover: reading a profile's preview tags, and the daily plan never
// spending more than the day's share of credits.
const test = require("node:test");
const assert = require("node:assert");
const m = require("../src/makeover");

test("reads Instagram counts and name from the preview tags", () => {
  const r = m._parsePreview("instagram", {
    title: "HarperLinks (@harperlinks) • Instagram photos and videos",
    description: "1,204 Followers, 6 Following, 12 Posts - See Instagram photos and videos from HarperLinks (@harperlinks)",
  });
  assert.strictEqual(r.followers, 1204);
  assert.strictEqual(r.following, 6);
  assert.strictEqual(r.posts, 12);
  assert.strictEqual(r.name, "HarperLinks");
});

test("reads TikTok counts with K suffixes", () => {
  const r = m._parsePreview("tiktok", {
    title: "Harper Links on TikTok",
    description: "@harper.links 1.2K Followers, 0 Following, 3.4M Likes - Watch awesome short videos created by Harper Links",
  });
  assert.strictEqual(r.followers, 1200);
  assert.strictEqual(r.likes, 3400000);
  assert.strictEqual(r.name, "Harper Links");
});

test("spreads weekly videos across the week", () => {
  const plan = { storiesPerDay: 1, videosPerWeek: 2, postsPerWeek: 3, platforms: ["instagram", "tiktok"] };
  let videos = 0, posts = 0;
  for (let d = 0; d < 7; d++) {
    const w = m.todaysWork(plan, new Date(2026, 11, 7 + d, 9)); // Mon 7 Dec → Sun
    assert.strictEqual(w.stories, 2);
    videos += w.videos; posts += w.posts;
  }
  assert.strictEqual(videos, 2);
  assert.strictEqual(posts, 3);
});

test("trims the dearest work first when credits are short", () => {
  const w = m.fitToAllowance({ stories: 2, videos: 1, posts: 1 }, 120);
  assert.strictEqual(w.videos, 0);
  assert.ok(w.stories * 50 + w.posts * 5 <= 120);
  assert.deepStrictEqual(m.fitToAllowance({ stories: 1, videos: 0, posts: 0 }, 0), { stories: 0, videos: 0, posts: 0 });
});
