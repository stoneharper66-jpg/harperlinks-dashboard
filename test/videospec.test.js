// The gate in front of the Signature video renderer (src/videospec.js).
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-vspec-"));
const v = require("../src/videospec");

const brand = { name: "Northside Plumbing", color: "#1FA855", url: "northside.com.au", logo: null };
const good = () => ({
  post: { title: "Same day plumbing", caption: "Booked in today.", hashtags: ["perth"] },
  cover: { kicker: "Perth · since 2009", title: "Northside", line: "Plumbing, done right.", chips: ["Drains", "Hot water", "Leaks", "24/7"], badge: "Open now" },
  scenes: [
    { type: "feed", headline: "Booked in,\nsame day.", title: "Today's jobs", done: "All done ✓", rows: [["Hot water system", "Morley · 9:00 am", "now"], ["Blocked drain", "Dianella · 11:30 am", "2h"], ["Leaking tap", "Inglewood · 2:00 pm", "4h"]] },
    { type: "chat", headline: "Quick answers,\nany hour.", title: "Messages", msgs: [[false, "Can someone look at my hot water today?"], [true, "Yes, 2pm is free. Want me to book it?"], [false, "Perfect, thanks."]] },
    { type: "stat", headline: "Trusted\nlocally.", value: 15, suf: " yrs", label: "fixing Perth homes", source: "customer-data" },
  ],
  end: { headline: "Book today.", sub: "Perth's friendly plumbers", cta: "Book now", done: "You're booked in ✓" },
});

test("a spec inside every limit passes, with the brand filled in from the profile", () => {
  const r = v.validate(good(), { brand, facts: new Set([15]) });
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.spec.brand.name, "Northside Plumbing");
  assert.strictEqual(r.spec.cover.kicker, "PERTH · SINCE 2009");
  assert.strictEqual(r.spec.end.url, "northside.com.au");
});

test("over-long text is sent back, never trimmed", () => {
  const s = good();
  s.cover.title = "Northside Plumbing";
  s.scenes[0].headline = "Booked in the same day,\nevery day";
  const r = v.validate(s, { brand, facts: new Set([15]) });
  assert.ok(r.errors.some((e) => /cover\.title is 18 characters/.test(e)));
  assert.ok(r.errors.some((e) => /headline line 1/.test(e)));
});

test("a stat scene needs a number from the business's own data", () => {
  const r = v.validate(good(), { brand, facts: new Set([12]) });
  assert.ok(r.errors.some((e) => /isn't in the business's data/.test(e)));
  assert.strictEqual(v.factsFrom('{"years":"15 years in Perth"}', "sale on").has(15), true);
});

test("coming soon and emojis are refused; the tick mark is allowed", () => {
  const s = good();
  s.end.sub = "Coming soon to Fremantle";
  s.cover.chips[0] = "Hot 🔥";
  const r = v.validate(s, { brand, facts: new Set([15]) });
  assert.ok(r.errors.some((e) => /coming soon/.test(e)));
  assert.ok(r.errors.some((e) => /emoji/.test(e)));
  assert.ok(!r.errors.some((e) => /end\.done/.test(e)));
});

test("counts are exact: 3 scenes, 4 chips, 3 rows, 3 messages", () => {
  const s = good();
  s.scenes.pop();
  s.cover.chips.pop();
  s.scenes[0].rows.pop();
  const r = v.validate(s, { brand, facts: new Set([15]) });
  ["scenes must be exactly 3", "chips must be exactly 4", "rows must be exactly 3"].forEach((m) => assert.ok(r.errors.some((e) => e.includes(m)), m));
});

test("the no-model fallback is itself valid and has no stat scene", () => {
  const spec = v.fallbackSpec("winter special", { name: "Northside Plumbing" });
  const r = v.validate(spec, { brand, facts: new Set() });
  assert.deepStrictEqual(r.errors, []);
  assert.ok(!r.spec.scenes.some((x) => x.type === "stat"));
});

test("post fields are cleaned", () => {
  const p = v.postFields({ post: { title: "x", caption: " hi ", hashtags: ["#a b", "c"] } });
  assert.deepStrictEqual(p.hashtags, ["ab", "c"]);
  assert.strictEqual(p.caption, "hi");
});

// The full render is ~30s and needs the video/ deps and a browser: opt in with RUN_RENDER=1.
test("render smoke test: a spec renders and passes the QA gate", { skip: !process.env.RUN_RENDER }, async () => {
  const { execFileSync } = require("child_process");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hl-render-"));
  const spec = v.validate(good(), { brand, facts: new Set([15]) }).spec;
  fs.writeFileSync(path.join(dir, "job.json"), JSON.stringify({ spec, format: "9x16", out: path.join(dir, "out") }));
  const out = execFileSync(process.execPath, [path.join(__dirname, "..", "video", "render.mjs"), path.join(dir, "job.json")],
    { cwd: path.join(__dirname, "..", "video"), env: Object.assign({}, process.env, { FFMPEG_PATH: require("ffmpeg-static") }), timeout: 300000 });
  const r = JSON.parse(String(out).trim().split("\n").pop());
  assert.ok(r.ok, r.error);
  assert.ok(r.qa.ok, JSON.stringify(r.qa.checks));
});
