// Social videos: real length kept inside the plan, and the price shown first.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-vlen-"));

const motion = require("../src/motion");
const P = require("../src/motion-premium");
const auth = require("../src/auth");
const tenant = require("../src/tenant");
const studio = require("../src/studio");

test("scene lengths match what the renderer uses", () => {
  assert.strictEqual(motion.sceneLen({ type: "title" }, null, false, P), motion.DUR.title);
  const withVoice = motion.sceneLen({ type: "headline" }, { length: 44100 * 5 }, true, P);
  assert.ok(withVoice >= 5.5, "a 5 s line stretches the scene");
  assert.ok(withVoice <= 9, "never past 9 s");
});

test("the price shown is the most a video can cost on each plan", () => {
  const mk = (email, acct, plan) => { const u = auth.createUser({ email, name: "X", password: "video-pass-123", role: "customer", accountId: acct }); auth.setPlan(u.id, { plan }); };
  mk("s@v.test", "vs", "starter");
  mk("b@v.test", "vb", "business");
  const s = tenant.run("vs", () => studio.estimate());
  const b = tenant.run("vb", () => studio.estimate());
  assert.deepStrictEqual([s.perVideoMin, s.perVideoMax, s.seconds], [120, 120, 15], "Starter: 15 s, one block");
  assert.deepStrictEqual([b.perVideoMin, b.perVideoMax, b.seconds], [120, 240, 30], "Business: capped at 30 s for social");
});

test("a plan is written first and nothing is made until it's approved", async () => {
  const auth2 = require("../src/auth");
  const u = auth2.createUser({ email: "p@v.test", name: "X", password: "video-pass-123", role: "customer", accountId: "vp" });
  auth2.setPlan(u.id, { plan: "business" });
  await tenant.run("vp", async () => {
    const store = require("../src/store");
    const posts = store.getPosts();
    posts.push({ id: "plan1", status: "draft", createdAt: new Date().toISOString(), content: "x", hashtags: [],
      studio: { title: "T", idea: "x", scenes: [], planReady: false, rendering: false, history: [] } });
    store.savePosts(posts);
    assert.throws(() => studio.approve("plan1"), /no plan to approve/);
  });
});
