// The Social page's creator: type an idea → Sage makes the video → change it
// in plain words (or by hand) → ask for more → post.
//
// Each piece is an ordinary post record (so the scheduler, publisher and the
// rest of the app treat it like any other post) carrying a `studio` block:
// the idea it came from, the scenes the video was rendered from, and the
// previous versions so a change can be undone.
//
// How involved the owner is ("involvement") is one setting with three levels:
//   auto  — Sage handles it: new pieces are scheduled straight away
//   check — Check with me: nothing goes out until they press Post
//   edit  — I'll edit everything: same as check, plus every field is editable
// It also sets Sage's operating mode so the chat behaves the same way.

const store = require("./store");
const media = require("./media");
const charge = require("./credits/charge");
const budget = require("./budget");
const employees = require("./employees");
const tenant = require("./tenant");
const engine = require("./video-engine");
const videospec = require("./videospec");

const MODEL = require("./models").DEFAULT_ID;
const LEVELS = ["auto", "check", "edit"];
const PLATFORMS = ["instagram", "facebook", "tiktok", "youtube"];
const SCENE_TYPES = ["title", "words", "stat", "list", "end", "headline", "inbox", "chat", "calendar", "feed", "team", "icons", "logo", "image"];
const MAX_MORE = 6;

// ---- settings ---------------------------------------------------------------

function settings() {
  const s = store.readJson(store.fileFor("studio"), {});
  return {
    involvement: LEVELS.includes(s.involvement) ? s.involvement : "check",
    platforms: Array.isArray(s.platforms) && s.platforms.length ? s.platforms.filter((p) => PLATFORMS.includes(p)) : ["instagram", "tiktok"],
    format: ["story", "square", "wide"].includes(s.format) ? s.format : "story",
    // "signature" = the house template (Remotion, video/), "classic" = the older scene engine
    look: s.look === "classic" ? "classic" : "signature",
  };
}

function saveSettings(patch) {
  const s = settings();
  if (patch && LEVELS.includes(patch.involvement)) {
    s.involvement = patch.involvement;
    // Keep Sage's chat in step with the page.
    try { employees.updateEmployee("social", { mode: s.involvement === "auto" ? "autonomous" : "assisted" }); } catch { /* not fatal */ }
    store.logActivity("employee", `Social involvement set to "${{ auto: "Sage handles it", check: "Check with me", edit: "I'll edit everything" }[s.involvement]}"`);
  }
  if (patch && Array.isArray(patch.platforms)) {
    const p = patch.platforms.filter((x) => PLATFORMS.includes(x));
    if (p.length) s.platforms = p;
  }
  if (patch && ["story", "square", "wide"].includes(patch.format)) s.format = patch.format;
  if (patch && ["signature", "classic"].includes(patch.look)) s.look = patch.look;
  store.writeJson(store.fileFor("studio"), s);
  return s;
}

// ---- writing (Claude) -------------------------------------------------------

const SYSTEM = () => `You write short social media videos for a business, plus the caption that goes with them. The videos are premium motion graphics with music and sound effects, in the business's own brand colour, with their logo and website.

Reply with JSON only, no prose, no code fences:
{"pieces":[{"title":"3-6 word name for this piece","caption":"the post caption, 1-3 short sentences, no hashtags","hashtags":["3-6 tags without #"],"theme":"premium","scenes":[...]}]}

Looks ("theme"), all with music and the same scene types:
- "premium": dark navy stage, glowing, cinematic. The default.
- "studio": clean Apple-style white, soft shadows, calm.
- "editorial": white paper, huge bold left-aligned type, black outlines, brand-colour wipes between scenes. Confident, punchy.
- "playful": warm white with drifting pastel shapes, bouncy pop-ins, confetti. Fun, friendly.
Use the look the owner asks for. If they don't say, pick the one that fits the business (a café or kids' business suits playful; a law firm suits studio; a bold brand suits editorial), and when writing several pieces, give them different looks.

${require("./motion-premium").SCENE_GUIDE}

Use the business details you're given: their real name, services, hours, team, staff and the questions their customers really ask. A hair salon's chat is about appointments and colours; a mechanic's is about services and tyres. Their AI team (in "team") is who answers chats, books and posts, so use those names in chat, calendar and feed scenes.
Keep every line short: this is big type on a phone.
Never invent facts, prices, numbers, reviews or opening hours that aren't in the idea or the business details. If you don't have a real number, don't use a stat scene. Only use "light" or "dark" as the theme if the owner asks for a plain words-only video (then only title/words/stat/list/end scenes).`;

function brief() {
  const p = store.getProfile() || {};
  const kb = store.getKnowledge() || {};
  let team = [];
  try {
    const shapes = { receptionist: "bean", social: "sprout", sales: "flame", manager: "gem", support: "bubble", web: "star" };
    team = (employees.getEmployees() || []).map((e) => ({ id: e.id, name: e.name, role: e.title || e.role, shape: shapes[e.id] }));
  } catch { /* fine without */ }
  return {
    name: p.name || "", businessType: p.businessType || "", tagline: p.tagline || "",
    services: p.services || [], audience: p.audience || "", tone: p.tone || "", location: p.location || "",
    website: (p.sourceUrl || "").replace(/^https?:\/\//, "").replace(/\/$/, ""),
    voice: kb.brandVoice || p.tone || "", ownerWords: (kb.voiceSample || "").slice(0, 500),
    hours: kb.hours || {}, faqs: (kb.faqs || []).slice(0, 6), staff: (kb.staff || []).slice(0, 6),
    serviceList: (kb.services || []).slice(0, 8), team,
  };
}

const str = (v, n) => String(v == null ? "" : v).slice(0, n);
function cleanScenes(arr) {
  return (Array.isArray(arr) ? arr : []).filter((s) => s && SCENE_TYPES.includes(s.type)).slice(0, 8).map((s) => {
    const o = { type: s.type };
    ["text", "sub", "value", "label", "title", "name", "role", "shape", "who", "detail", "url", "caption", "photo", "upload", "file", "channel", "done"].forEach((k) => { if (s[k]) o[k] = str(s[k], 90); });
    if (s.say) o.say = str(s.say, 160);
    if (Number.isInteger(s.pick)) o.pick = s.pick;
    if (Number.isInteger(s.day)) o.day = s.day;
    if (s.count != null && isFinite(s.count)) o.count = Number(s.count);
    if (Array.isArray(s.items)) {
      o.items = s.items.slice(0, 7).map((x) => (typeof x === "string" ? str(x, 60)
        : Object.fromEntries(Object.entries({ from: str(x.from, 40), text: str(x.text, 80), time: str(x.time, 12), title: str(x.title, 50), sub: str(x.sub, 60), label: str(x.label, 30), shape: str(x.shape, 12), color: str(x.color, 9) }).filter(([, v]) => v))))
        .filter(Boolean);
    }
    if (Array.isArray(s.messages)) o.messages = s.messages.slice(0, 4).map((m) => ({ from: m.from === "customer" ? "customer" : "business", text: str(m.text, 160) })).filter((m) => m.text);
    if (Array.isArray(s.slots)) o.slots = s.slots.slice(0, 4).map((x) => ({ time: str(x.time, 12), taken: !!x.taken })).filter((x) => x.time);
    return o;
  });
}

function cleanPiece(p) {
  const scenes = cleanScenes(p && p.scenes);
  if (scenes.length < 2) return null;
  return {
    title: String((p && p.title) || "").slice(0, 60),
    caption: String((p && p.caption) || "").trim().slice(0, 2000),
    hashtags: (Array.isArray(p && p.hashtags) ? p.hashtags : []).map((h) => String(h).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 8),
    theme: p && ["dark", "light", "studio", "editorial", "playful"].includes(p.theme) ? p.theme : "premium",
    scenes,
  };
}

// No API key (or a bad reply): still make something honest from the idea.
function fallback(idea, n) {
  const b = brief();
  const words = String(idea).replace(/\s+/g, " ").trim();
  const head = words.split(/[.!?,:;]/)[0].split(" ").slice(0, 6).join(" ") || "Something new";
  const out = [];
  const shapes = ["heart", "star", "bolt", "drop", "gem", "leaf"];
  const services = (b.services || []).slice(0, 4).map((x, i) => ({ shape: shapes[i % shapes.length], label: String(x).split(/[(,]/)[0].trim().slice(0, 28) }));
  for (let i = 0; i < n; i++) {
    const scenes = [{ type: "headline", text: head, sub: i % 2 ? "Here's what's on." : "Don't miss it." }];
    if (b.name) scenes.push({ type: "logo", text: b.name, sub: b.tagline || "" });
    if (services.length > 1) scenes.push({ type: "icons", text: "What we do", items: services });
    scenes.push({ type: "end", text: b.name || "Find out more", sub: "Get in touch", url: b.website || "" });
    out.push({ title: head, caption: words.slice(0, 280), hashtags: [], theme: "premium", scenes });
  }
  return out;
}

async function write(userText, n, idea) {
  if (!process.env.ANTHROPIC_API_KEY) return fallback(idea, n);
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic();
  // A short social script doesn't need deep thought; low effort writes it in
  // a fraction of the time. Only sent to models that accept effort.
  const resp = await client.messages.create(Object.assign({
    model: MODEL,
    max_tokens: 2000 + 1600 * n,
    system: SYSTEM(),
    messages: [{ role: "user", content: `Business details:\n${JSON.stringify(brief())}\n\n${userText}\n\nWrite exactly ${n} piece(s).` }],
  }, require("./models").effortParam(MODEL, "low")));
  budget.record("claude.message", 1, "writing a social video");
  const raw = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  try {
    const j = JSON.parse(raw.replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "").trim());
    const pieces = (j.pieces || []).map(cleanPiece).filter(Boolean).slice(0, n);
    if (pieces.length) return pieces;
  } catch { /* fall through */ }
  return fallback(idea, n);
}

// ---- rendering --------------------------------------------------------------

// Social videos are short: never longer than the plan allows, nor 30 seconds.
const SOCIAL_MAX_SECONDS = 30;
function maxSeconds() {
  const cap = require("./credits/catalog").rulesFor(charge.planFor()).videoMaxSeconds || 15;
  return Math.min(cap, SOCIAL_MAX_SECONDS);
}

async function render(piece, format, extra) {
  // Can they afford the longest it could be? Then make it, trimmed to the
  // plan's length, and charge for how long it really is (per started 15 s).
  const max = maxSeconds();
  const c = charge.check("social.video", { units: max });
  if (c && c.ok === false) throw Object.assign(new Error(c.reason || "Not enough credits to make a video."), { needsCredits: true });
  const vid = await media.generateMotion(Object.assign({ scenes: piece.scenes, format, theme: piece.theme, maxSeconds: max }, extra || {}));
  const billed = await charge.run("social.video", { units: Math.max(1, Math.ceil(vid.seconds || max)) }, async () => vid);
  if (!billed.ok) {
    const e = new Error(billed.reason || "Not enough credits to make a video.");
    e.needsCredits = !!billed.needsTopup;
    throw e;
  }
  return billed.result;
}

function applyVideo(post, vid) {
  post.mediaId = vid.id; post.mediaFile = vid.file; post.isVideo = true;
  post.mediaUrl = media.publicUrl(vid.file);
}

function snapshot(post) {
  return { caption: post.content, hashtags: post.hashtags, scenes: post.studio.scenes, theme: post.studio.theme, spec: post.studio.spec, cover: post.studio.cover, mediaFile: post.mediaFile, mediaId: post.mediaId, at: new Date().toISOString() };
}

/** 9am tomorrow (+ offset days) — when hands-off posts go out. */
function nextSlot(offset) {
  const t = new Date(); t.setDate(t.getDate() + 1 + (offset || 0)); t.setHours(9, 0, 0, 0);
  return t;
}

// ---- Signature videos (video-engine + videospec) ------------------------------
// Sage writes a VideoSpec, it's checked, and the render is queued. The post
// exists straight away with studio.rendering = true; the page polls it, and the
// video lands on it when the render (and its QA gate) finishes.

const isSig = (post) => !!(post && post.studio && post.studio.engine === "signature");

function useSignature(format) {
  // Signature videos are a fixed 16.4 s, so not on plans capped shorter.
  return settings().look !== "classic" && !!engine.FORMAT[format] && engine.available() && maxSeconds() >= engine.SECONDS;
}

function checkCredits() {
  const c = charge.check("social.video", { units: Math.ceil(engine.SECONDS) });
  if (c && c.ok === false) {
    const e = new Error(c.reason || "Not enough credits to make a video.");
    e.needsCredits = true;
    throw e;
  }
}

function queueRender(post) {
  post.studio.renderStartedAt = new Date().toISOString();
  post.studio.rendering = true;
  post.studio.renderError = null;
  engine.enqueue({ kind: "studio", ref: post.id, spec: post.studio.spec, format: engine.FORMAT[post.studio.format] || "9x16" });
}

function specForModel(post) {
  const sp = Object.assign({}, post.studio.spec);
  delete sp.brand; delete sp.template; delete sp.audio;
  return Object.assign({ post: { title: post.studio.title, caption: post.content, hashtags: post.hashtags } }, sp);
}

function signaturePost(w, format, extra) {
  const s = settings();
  return {
    id: store.newPostId(),
    platform: s.platforms[0],
    content: w.post.caption || w.post.title,
    hashtags: w.post.hashtags,
    status: "draft",
    scheduledAt: null,
    createdAt: new Date().toISOString(),
    publishedAt: null,
    simulated: true,
    createdBy: "studio",
    kind: "video",
    isVideo: true,
    mediaFile: null,
    studio: Object.assign({ engine: "signature", title: w.post.title, spec: w.spec, scenes: [], theme: "signature", format, history: [] }, extra || {}),
  };
}

engine.onDone("studio", async (job, entry, err) => {
  const posts = store.getPosts();
  const post = posts.find((p) => p.id === job.ref);
  if (!post || !post.studio) return;
  if (err && !err.needsCredits) {
    // The Signature render failed (out of memory on a small server, or anything
    // else): make the same post with the classic engine, so the owner gets a
    // video, never an error. Only running out of credits stops it.
    console.warn(`[studio] signature render failed for ${post.id} (${err.message.slice(0, 160)}); making it with the classic engine`);
    store.logActivity("media", err.starved ? "Signature videos need more server memory; made this one in the classic style instead." : "The Signature render didn't finish; made this one in the classic style instead.", post.id);
    try {
      const [piece] = await write(`Make a video post about: ${post.studio.idea || post.studio.title}`, 1, post.studio.idea || post.content);
      const vid = await render(piece, post.studio.format);
      const fresh = store.getPosts();
      const p2 = fresh.find((p) => p.id === post.id);
      if (!p2) return;
      delete p2.studio.engine; delete p2.studio.spec; delete p2.studio.cover;
      Object.assign(p2.studio, { title: piece.title || p2.studio.title, scenes: piece.scenes, theme: piece.theme, rendering: false, renderError: null });
      p2.content = piece.caption || p2.content;
      p2.hashtags = piece.hashtags && piece.hashtags.length ? piece.hashtags : p2.hashtags;
      applyVideo(p2, vid);
      const auto = p2.studio.autoPost;
      delete p2.studio.autoPost;
      store.savePosts(fresh);
      store.logActivity("created", `Sage made a video post: "${p2.studio.title}"`, p2.id);
      if (auto && p2.status === "draft" && settings().involvement === "auto") {
        try { await publish({ ids: [p2.id], platforms: settings().platforms, when: nextSlot(auto.startDay || 0).toISOString() }); }
        catch (e) { console.warn(`[studio] auto-post failed: ${e.message}`); }
      }
      return;
    } catch (e) {
      err = e;
    }
  }
  post.studio.rendering = false;
  if (err) {
    post.studio.renderError = err.message;
    post.studio.needsCredits = !!err.needsCredits;
    store.savePosts(posts);
    store.logActivity("error", `Sage couldn't finish a video: ${err.message}`, post.id);
    return;
  }
  applyVideo(post, { id: entry.id, file: entry.file });
  post.studio.cover = entry.cover;
  post.studio.renderError = null;
  const auto = post.studio.autoPost;
  delete post.studio.autoPost;
  store.savePosts(posts);
  store.logActivity("created", `Sage finished a Signature video: "${post.studio.title}"`, post.id);
  if (auto && post.status === "draft" && settings().involvement === "auto") {
    try { await publish({ ids: [post.id], platforms: settings().platforms, when: nextSlot(auto.startDay || 0).toISOString() }); }
    catch (e) { console.warn(`[studio] auto-post failed: ${e.message}`); }
  }
});

// ---- background making (classic engine) ------------------------------------
// The page never waits on a request: posts exist straight away with
// studio.rendering = true and studio.progress = { stage, pct, scene, scenes,
// preview }, and one video at a time is made here (a small server can't do
// two at once). A deploy restart puts unfinished ones back on the queue.

const MAX_BATCH = 5;
// A shared-CPU server draws each frame far slower than a laptop. There the
// frames are drawn at about half size and 24 a second, and ffmpeg scales them
// back to full HD: about 4x faster, so a video takes a minute or two, not seven.
const FAST = !!(process.env.RAILWAY_ENVIRONMENT || process.env.VIDEO_FAST);
const SPEED = FAST ? { renderScale: 0.55, fps: 24, fast: true } : {};
const LOOKS = { premium: "dark and cinematic", studio: "clean and white", editorial: "bold and punchy", playful: "fun and bright" };
const TONES = { friendly: "warm and friendly", professional: "professional and confident", exciting: "high-energy and exciting", funny: "light-hearted and funny" };
const jobs = [];
let current = null;
const writing = new Set();

function classicBusy(id) { return writing.has(id) || (current && current.id === id) || jobs.some((j) => j.id === id); }

function enqueueClassic(acct, id) {
  if (classicBusy(id)) return;
  jobs.push({ acct, id });
  pump();
}
function pump() {
  if (current || !jobs.length) return;
  current = jobs.shift();
  const job = current;
  Promise.resolve(tenant.run(job.acct, () => makeClassic(job.id)))
    .catch((e) => console.warn(`[studio] making ${job.id} failed: ${e.message}`))
    .then(() => { current = null; setImmediate(pump); });
}

function patchPost(id, fn) {
  const posts = store.getPosts();
  const p = posts.find((x) => x.id === id);
  if (!p || !p.studio) return null;
  fn(p);
  store.savePosts(posts);
  return p;
}
function setProgress(id, prog) {
  return patchPost(id, (p) => { p.studio.progress = Object.assign({}, p.studio.progress, prog, { at: new Date().toISOString() }); });
}

async function makeClassic(id) {
  let p = store.getPosts().find((x) => x.id === id);
  if (!p || !p.studio || !p.studio.rendering) return;
  try {
    if (!(p.studio.scenes || []).length) {
      setProgress(id, { stage: "writing", pct: 0 });
      const [piece] = await write(`Make a video post about: ${p.studio.idea || p.content}`, 1, p.studio.idea || p.content);
      p = patchPost(id, (x) => fillPiece(x, piece));
    }
    const songs = require("./music").resolve(p.studio.music);
    const startedAt = Date.now();
    setProgress(id, { stage: "rendering", pct: 0, scene: 1, scenes: p.studio.scenes.length, startedAt: new Date(startedAt).toISOString() });
    let last = 0, preview = null;
    console.log(`[studio] rendering ${id}: ${p.studio.scenes.length} scenes, ${p.studio.theme}`);
    const draw = (extra) => render({ scenes: p.studio.scenes, theme: p.studio.theme }, p.studio.format, Object.assign({}, songs, SPEED, extra, {
      onProgress(info) {
        if (info.preview) preview = info.preview;
        if (info.pct < 1 && Date.now() - last < 800) return;
        last = Date.now();
        setProgress(id, { stage: "rendering", pct: Math.min(99, Math.round(info.pct * 100)), scene: info.scene, scenes: info.scenes, preview });
      },
    }));
    let vid;
    try { vid = await draw({}); }
    catch (e) {
      // Dec 12: ffmpeg was killed mid-video on the live server. Try once more,
      // lighter (two frames at a time, smaller frames scaled up), before failing.
      if (!/ffmpeg/i.test(e.message)) throw e;
      console.warn(`[studio] ${id} render stopped (${e.message}); trying again, lighter`);
      setProgress(id, { stage: "rendering", pct: 0, scene: 1 });
      vid = await draw({ ahead: 2, renderScale: 0.6, fast: true });
    }
    console.log(`[studio] ${id} done in ${Math.round((Date.now() - startedAt) / 1000)}s`);
    const done = patchPost(id, (x) => {
      applyVideo(x, vid);
      x.studio.rendering = false;
      x.studio.renderError = null;
      x.studio.progress = { stage: "done", pct: 100, at: new Date().toISOString() };
    });
    if (!done) return;
    store.logActivity("created", `Sage made a video post: "${done.studio.title}"`, done.id);
    const auto = done.studio.autoPost;
    if (auto) {
      patchPost(id, (x) => { delete x.studio.autoPost; });
      if (done.status === "draft" && settings().involvement === "auto") {
        try { await publish({ ids: [id], platforms: settings().platforms, when: nextSlot(auto.startDay || 0).toISOString() }); }
        catch (e) { console.warn(`[studio] auto-post failed: ${e.message}`); }
      }
    }
  } catch (e) {
    patchPost(id, (x) => {
      x.studio.rendering = false;
      x.studio.renderError = e.message;
      x.studio.needsCredits = !!e.needsCredits;
      x.studio.progress = { stage: "failed", pct: 0, at: new Date().toISOString() };
    });
    console.warn(`[studio] video ${id} failed: ${e.stack || e.message}`);
    store.logActivity("error", `Sage couldn't finish a video: ${e.message}`, id);
  }
}

function fillPiece(x, piece) {
  x.content = piece.caption || piece.title || x.content;
  x.hashtags = piece.hashtags || x.hashtags;
  // the look the owner picked wins over the one Sage would have chosen
  Object.assign(x.studio, { title: piece.title || x.studio.title, scenes: piece.scenes, theme: LOOKS[x.studio.look] ? x.studio.look : piece.theme });
  x.studio.progress = Object.assign({}, x.studio.progress, { stage: "queued", pct: 0, scenes: piece.scenes.length, at: new Date().toISOString() });
}

function shellPost(idea, format, extra) {
  const s = settings();
  const now = new Date().toISOString();
  return {
    id: store.newPostId(), platform: s.platforms[0],
    content: idea, hashtags: [], status: "draft", scheduledAt: null,
    createdAt: now, publishedAt: null, simulated: true, createdBy: "studio", kind: "video", isVideo: true, mediaFile: null,
    studio: Object.assign({ title: idea.slice(0, 60), idea, scenes: [], theme: "premium", format, history: [],
      rendering: true, renderStartedAt: now, renderError: null, progress: { stage: "writing", pct: 0, at: now } }, extra || {}),
  };
}

/** One piece, as the page polls it while it renders. */
/* A video "rendering" that nothing is working on any more (a restart dropped
   it and it can't be re-queued) or that has run far too long is called off
   with a plain error, so the page stops waiting and offers Try again. */
const STUCK_MS = 12 * 60 * 1000;
// Right after a restart the half-made videos are put back on the queue (5 s
// in); until then nothing looks busy, so give it a minute before calling a
// video interrupted. (Dec 12: a deploy mid-render showed "interrupted".)
const BOOTED = Date.now();
function unstick(post, posts) {
  const st = post && post.studio;
  if (!st || !st.rendering) return false;
  if (Date.now() - BOOTED < 60 * 1000) return false;
  const since = Date.parse(st.renderStartedAt || post.createdAt || 0) || 0;
  const lastSeen = Math.max(since, Date.parse((st.progress && st.progress.at) || 0) || 0);
  const lost = isSig(post) ? !engine.has(post.id) && Date.now() - since > 90 * 1000
    : !classicBusy(post.id) && Date.now() - lastSeen > 90 * 1000;
  if (!lost && Date.now() - since < STUCK_MS) return false;
  st.rendering = false;
  st.renderError = "Sage got interrupted making that one. Try again.";
  store.savePosts(posts);
  return true;
}

function get(id) {
  const posts = store.getPosts();
  const post = find(posts, id);
  unstick(post, posts);
  if (post.studio.planning && !writing.has(post.id) && Date.now() - (Date.parse(post.createdAt) || 0) > 3 * 60 * 1000) {
    post.studio.planning = false;
    post.studio.planError = "Sage got interrupted writing the plan. Try again.";
    store.savePosts(posts);
  }
  let r = null;
  if (post.studio.rendering) {
    if (isSig(post)) r = engine.status(post.id) || { state: "finishing", eta: 25 };
    else {
      const pr = post.studio.progress || {};
      const ahead = jobs.findIndex((j) => j.id === post.id);
      r = Object.assign({ state: pr.stage || "queued" }, pr, ahead >= 0 ? { waiting: ahead + (current ? 1 : 0) } : {});
    }
  }
  return Object.assign({}, post, { render: r });
}

// A deploy restart drops the in-memory queue: put every half-made video back on it.
if (!process.env.NODE_TEST_CONTEXT) {
  setTimeout(() => {
    for (const id of engine.accounts()) {
      tenant.run(id, () => {
        try {
          const posts = store.getPosts();
          posts.filter((p) => p.studio && !isSig(p) && p.studio.rendering).forEach((p) => { console.log(`[studio] back on the queue after a restart: ${p.id}`); setProgress && tenant.run(id, () => setProgress(p.id, { stage: "queued", pct: 0 })); enqueueClassic(id, p.id); });
          const half = posts.filter((p) => isSig(p) && p.studio.rendering && p.studio.spec);
          if (half.length && !engine.available()) {
            // Signature can't run here (any more): hand each to the classic fallback
            const h = engine._handler("studio");
            half.forEach((p) => { if (h) h({ ref: p.id }, null, new Error("signature unavailable")).catch(() => {}); });
          } else if (half.length) {
            half.forEach((p) => { p.studio.renderStartedAt = new Date().toISOString(); engine.enqueue({ kind: "studio", ref: p.id, spec: p.studio.spec, format: engine.FORMAT[p.studio.format] || "9x16" }); });
            store.savePosts(posts);
          }
        } catch { /* that account's data isn't readable; skip it */ }
      });
    }
  }, 5000).unref();
}

// ---- posts ------------------------------------------------------------------

function newPost(piece, vid, extra) {
  const s = settings();
  const post = {
    id: store.newPostId(),
    platform: s.platforms[0],
    content: piece.caption || piece.title,
    hashtags: piece.hashtags,
    status: "draft",
    scheduledAt: null,
    createdAt: new Date().toISOString(),
    publishedAt: null,
    simulated: true,
    createdBy: "studio",
    kind: "video",
    studio: Object.assign({ title: piece.title, scenes: piece.scenes, theme: piece.theme, format: vid.format, history: [] }, extra || {}),
  };
  applyVideo(post, vid);
  return post;
}

function find(posts, id) {
  const p = posts.find((x) => x.id === id);
  if (!p) throw Object.assign(new Error("That piece couldn't be found."), { status: 404 });
  if (!p.studio) throw Object.assign(new Error("That post wasn't made in the creator."), { status: 400 });
  return p;
}

/** Step 1 → 2: type an idea, get a finished video draft. */
async function create({ idea, format, count, song, look, tone, plan }) {
  look = LOOKS[look] ? look : null;
  tone = TONES[tone] ? tone : null;
  idea = String(idea || "").trim();
  if (idea.length < 3) throw Object.assign(new Error("Say what the post is about."), { status: 400 });
  const fmt = ["story", "square", "wide"].includes(format) ? format : settings().format;
  const n = Math.max(1, Math.min(MAX_BATCH, parseInt(count, 10) || 1));
  const songId = typeof song === "string" ? song.slice(0, 40) : "upbeat";
  // Signature videos carry their own soundtrack, so a chosen song goes through the classic engine
  if (plan || n > 1 || !useSignature(fmt) || songId !== "upbeat" || look || tone) {
    const c = charge.check("social.video", { units: 15 * n * Math.ceil(maxSeconds() / 15) });   // the most n videos can cost
    if (c && c.ok === false) throw Object.assign(new Error(c.reason || "Not enough credits to make that many videos."), { needsCredits: true });
    const auto = settings().involvement === "auto";
    const group = store.newId("grp");
    const made = [];
    for (let i = 0; i < n; i++) {
      const sh = shellPost(idea, fmt, { group, music: songId, look, tone, batch: { i: i + 1, n },
        role: i ? "series" : undefined, autoPost: auto ? { startDay: i } : undefined });
      // With a plan, nothing is made until the owner approves it.
      if (plan) Object.assign(sh.studio, { rendering: false, planning: true, planReady: false, cut: 0,
        chat: [{ from: "you", text: idea, at: sh.createdAt }], progress: { stage: "planning", pct: 0, at: sh.createdAt } });
      made.push(sh);
    }
    const all = store.getPosts();
    all.push(...made);
    store.savePosts(all);
    store.logActivity("created", n > 1 ? `Sage is making ${n} videos about "${idea.slice(0, 60)}"` : `Sage is making a video: "${idea.slice(0, 60)}"`, made[0].id);
    const acct = tenant.current();
    made.forEach((m) => writing.add(m.id));
    (async () => {
      try {
        const style = (look ? ` Use the "${look}" look (${LOOKS[look]}) for every piece.` : "") + (tone ? ` The tone is ${TONES[tone]}, in the words and the caption.` : "");
        const ask = (n > 1
          ? `Make ${n} DIFFERENT video posts about: ${idea}. They go out one a day over the coming days, so each takes a new angle and none repeat each other.`
          : `Make a video post about: ${idea}`) + style;
        let pieces = await write(ask, n, idea);
        if (pieces.length < n) pieces = pieces.concat(fallback(idea, n).slice(pieces.length));
        made.forEach((m, i) => patchPost(m.id, (x) => fillPiece(x, pieces[i])));
      } catch (e) {
        console.warn(`[studio] writing failed, each will be written alone: ${e.message}`);
      } finally {
        if (plan) {
          for (const m of made) {
            await tenant.run(acct, async () => {
              let p = store.getPosts().find((x) => x.id === m.id);
              if (p && !(p.studio.scenes || []).length) {
                try { const [piece] = await write(`Make a video post about: ${idea}`, 1, idea); p = patchPost(m.id, (x) => fillPiece(x, piece)); }
                catch (e2) { patchPost(m.id, (x) => { x.studio.planning = false; x.studio.planError = e2.message; }); }
              }
              patchPost(m.id, (x) => {
                if (!(x.studio.scenes || []).length) return;
                x.studio.planning = false; x.studio.planReady = true;
                x.studio.chat = (x.studio.chat || []).concat([{ from: "sage", text: planSummary(x), at: new Date().toISOString() }]);
              });
            });
            writing.delete(m.id);
          }
        } else {
          made.forEach((m) => { writing.delete(m.id); enqueueClassic(acct, m.id); });
        }
      }
    })();
    return { posts: made.map((m) => get(m.id)) };
  }
  {
    checkCredits();
    const w = await videospec.write({ ask: `Make a video post about: ${idea}`, details: brief(), idea });
    const post = signaturePost(w, fmt, { idea, group: store.newId("grp"), autoPost: settings().involvement === "auto" ? { startDay: 0 } : undefined });
    queueRender(post);
    const posts = store.getPosts();
    posts.push(post);
    store.savePosts(posts);
    store.logActivity("created", `Sage is making a Signature video: "${post.studio.title}"`, post.id);
    return { posts: [get(post.id)] };
  }
}

/** Step 2: change it in plain words. */
// ---- the plan (Dec 12) ---------------------------------------------------
// Sage writes the scenes first and the owner approves them, so credits only
// go on videos they want. Changes before approval rewrite the plan for free
// (a little AI writing); after approval the video is made and charged.

const SCENE_WORDS = { title: "Title", words: "Words", stat: "A number", list: "A list", end: "End card", headline: "Headline", inbox: "Inbox", chat: "A chat", calendar: "Calendar", feed: "A feed", team: "The team", icons: "Icons", logo: "Logo", image: "Photo" };
function sceneLine(sc) {
  const t = sc.text || sc.value || sc.title || (Array.isArray(sc.items) && sc.items.map((x) => (typeof x === "string" ? x : x.title || x.text)).filter(Boolean).join(", ")) || sc.sub || "";
  return (SCENE_WORDS[sc.type] || "Scene") + (t ? ": " + String(t).slice(0, 90) : "");
}
function planSummary(post) {
  const n = (post.studio.scenes || []).length;
  const look = { premium: "Dark", studio: "Clean", editorial: "Bold", playful: "Fun" }[post.studio.theme] || post.studio.theme;
  return `Here's the plan for "${post.studio.title}": ${n} scenes in the ${look} look, about ${Math.min(maxSeconds(), Math.round(n * 4))} seconds. Approve it, or tell me what to change.`;
}

/** Change the plan in plain words, before anything is made. */
async function changePlan(id, instruction) {
  instruction = String(instruction || "").trim().slice(0, 600);
  if (!instruction) throw Object.assign(new Error("Say what to change."), { status: 400 });
  const post = find(store.getPosts(), id);
  if (post.studio.rendering) throw Object.assign(new Error("Sage is already making this one."), { status: 409 });
  if (post.studio.planning) throw Object.assign(new Error("Sage is still writing the plan. Give it a moment."), { status: 409 });
  const current = { title: post.studio.title, caption: post.content, hashtags: post.hashtags, theme: post.studio.theme, scenes: post.studio.scenes };
  const [piece] = await write(
    `Here is the current plan:\n${JSON.stringify(current)}\n\nThe owner wants this change: "${instruction}"\nKeep everything they didn't ask to change exactly as it is.`,
    1, post.studio.idea || post.content);
  const at = new Date().toISOString();
  return patchPost(id, (x) => {
    x.studio.history = (x.studio.history || []).concat([snapshot(x)]).slice(-10);
    x.studio.look = null;   // a change they asked for (e.g. "make it dark") can switch the look
    fillPiece(x, piece);
    x.studio.planReady = true;   // approve again for the next cut
    x.studio.chat = (x.studio.chat || []).concat([{ from: "you", text: instruction, at }, { from: "sage", text: "Done. " + planSummary(x), at }]);
  });
}

/** Approve the plan: the video is made now (and charged for its real length). */
function approve(id) {
  const posts = store.getPosts();
  const post = find(posts, id);
  if (post.studio.rendering) return get(id);
  if (!(post.studio.scenes || []).length) throw Object.assign(new Error("There's no plan to approve yet."), { status: 409 });
  const c = charge.check("social.video", { units: maxSeconds() });
  if (c && c.ok === false) throw Object.assign(new Error(c.reason || "Not enough credits to make a video."), { needsCredits: true, status: 402 });
  const at = new Date().toISOString();
  const cut = (post.studio.cut || 0) + 1;
  Object.assign(post.studio, { planReady: false, rendering: true, renderStartedAt: at, renderError: null, cut,
    progress: { stage: "queued", pct: 0, scenes: post.studio.scenes.length, at } });
  post.studio.chat = (post.studio.chat || []).concat([{ from: "you", text: "Approved \u00b7 Plan", at, approved: true }]);
  store.savePosts(posts);
  enqueueClassic(tenant.current(), id);
  return get(id);
}

async function revise(id, instruction) {
  instruction = String(instruction || "").trim();
  if (!instruction) throw Object.assign(new Error("Say what to change."), { status: 400 });
  const posts = store.getPosts();
  const post = find(posts, id);
  if (isSig(post)) {
    if (post.studio.rendering) throw Object.assign(new Error("Sage is still making this one. Give it a moment."), { status: 409 });
    checkCredits();
    const w = await videospec.write({
      ask: `The owner wants this change: "${instruction}"\nKeep everything they didn't ask to change exactly as it is. Return the whole spec, including "post".`,
      current: specForModel(post), details: brief(), idea: post.studio.idea || post.content,
    });
    post.studio.history = (post.studio.history || []).concat([snapshot(post)]).slice(-10);
    post.content = w.post.caption || post.content;
    post.hashtags = w.post.hashtags.length ? w.post.hashtags : post.hashtags;
    Object.assign(post.studio, { title: w.post.title || post.studio.title, spec: w.spec });
    queueRender(post);
    store.savePosts(posts);
    return get(post.id);
  }
  const current = { title: post.studio.title, caption: post.content, hashtags: post.hashtags, theme: post.studio.theme, scenes: post.studio.scenes };
  const [piece] = await write(
    `Here is the current piece:\n${JSON.stringify(current)}\n\nThe owner wants this change: "${instruction}"\nKeep everything they didn't ask to change exactly as it is.`,
    1, post.studio.idea || post.content);
  const vid = await render(piece, post.studio.format);
  post.studio.history = (post.studio.history || []).concat([snapshot(post)]).slice(-10);
  post.content = piece.caption || post.content;
  post.hashtags = piece.hashtags.length ? piece.hashtags : post.hashtags;
  Object.assign(post.studio, { title: piece.title || post.studio.title, scenes: piece.scenes, theme: piece.theme });
  applyVideo(post, vid);
  store.savePosts(posts);
  return post;
}

/** Step 2, "I'll edit everything": exact edits by hand. */
async function edit(id, patch) {
  const posts = store.getPosts();
  const post = find(posts, id);
  patch = patch || {};
  const scenes = patch.scenes ? cleanScenes(patch.scenes) : null;
  const theme = ["dark", "light", "premium", "studio", "editorial", "playful"].includes(patch.theme) ? patch.theme : null;
  const rerender = !isSig(post) && (scenes && JSON.stringify(scenes) !== JSON.stringify(post.studio.scenes)) || (theme && theme !== post.studio.theme);
  if (rerender && scenes && scenes.length < 2) throw Object.assign(new Error("A video needs at least two scenes."), { status: 400 });
  const before = snapshot(post);
  if (rerender) {
    const vid = await render({ scenes: scenes || post.studio.scenes, theme: theme || post.studio.theme }, post.studio.format);
    if (scenes) post.studio.scenes = scenes;
    if (theme) post.studio.theme = theme;
    applyVideo(post, vid);
  }
  if (typeof patch.caption === "string" && patch.caption.trim()) post.content = patch.caption.trim().slice(0, 2000);
  if (Array.isArray(patch.hashtags)) post.hashtags = patch.hashtags.map((h) => String(h).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 8);
  post.studio.history = (post.studio.history || []).concat([before]).slice(-10);
  store.savePosts(posts);
  return post;
}

/** Put the previous version back. */
function undo(id) {
  const posts = store.getPosts();
  const post = find(posts, id);
  const prev = (post.studio.history || []).pop();
  if (!prev) throw Object.assign(new Error("Nothing to undo."), { status: 400 });
  post.content = prev.caption; post.hashtags = prev.hashtags;
  Object.assign(post.studio, { scenes: prev.scenes, theme: prev.theme });
  if (prev.spec) Object.assign(post.studio, { spec: prev.spec, cover: prev.cover, rendering: false, renderError: null });
  post.mediaFile = prev.mediaFile; post.mediaId = prev.mediaId; post.mediaUrl = media.publicUrl(prev.mediaFile);
  store.savePosts(posts);
  return post;
}

/**
 * Step 3: more.
 *   versions — N different takes on this same post, to pick from
 *   series   — N more posts like this one, to go out over the coming days
 */
async function more(id, { count, mode }) {
  const n = Math.max(1, Math.min(MAX_MORE, parseInt(count, 10) || 1));
  const kind = mode === "versions" ? "versions" : "series";
  const posts = store.getPosts();
  const base = find(posts, id);
  if (isSig(base)) {
    checkCredits();
    const made = [];
    for (let i = 0; i < n; i++) {
      const w = await videospec.write({
        ask: kind === "versions"
          ? `Write a different version of this SAME post: same message, different wording and angle (take ${i + 1} of ${n}).`
          : `Write a NEW post in the same style about a different aspect of the business or the same offer from a new angle (${i + 1} of ${n}; they go out over the coming days, so don't repeat each other or the current one).`,
        current: specForModel(base), details: brief(), idea: base.studio.idea || base.content,
      });
      const auto = kind === "series" && settings().involvement === "auto" ? { startDay: 1 + i } : undefined;
      const p = signaturePost(w, base.studio.format, { idea: base.studio.idea, group: base.studio.group, role: kind === "versions" ? "version" : "series", from: base.id, autoPost: auto });
      queueRender(p);
      made.push(p);
    }
    const all = store.getPosts();
    all.push(...made);
    store.savePosts(all);
    store.logActivity("created", `Sage is making ${made.length} ${kind === "versions" ? "version(s) to pick from" : "more post(s) like it"}`, base.id);
    return { posts: made.map((m) => get(m.id)), note: "" };
  }
  const current = { title: base.studio.title, caption: base.content, scenes: base.studio.scenes, theme: base.studio.theme };
  const ask = kind === "versions"
    ? `Here is a piece:\n${JSON.stringify(current)}\n\nWrite ${n} different versions of this SAME post — same message, different wording, angle and look.`
    : `Here is a piece the owner liked:\n${JSON.stringify(current)}\n\nWrite ${n} MORE posts in the same style, each about a different aspect of the business or the same offer from a new angle. They'll go out over the coming days, so don't repeat each other.`;
  const pieces = await write(ask, n, base.studio.idea || base.content);
  const made = [];
  let note = "";
  for (const piece of pieces) {
    let vid;
    try { vid = await render(piece, base.studio.format); }
    catch (e) {
      if (!made.length) throw e;
      note = `Made ${made.length} of ${n}: ${e.message}`;   // out of credits part-way: keep what was made
      break;
    }
    const p = newPost(piece, vid, { idea: base.studio.idea, group: base.studio.group, role: kind === "versions" ? "version" : "series", from: base.id });
    made.push(p);
  }
  const all = store.getPosts();
  all.push(...made);
  store.savePosts(all);
  store.logActivity("created", `Sage made ${made.length} ${kind === "versions" ? "version(s) to pick from" : "more post(s) like it"}`, base.id);
  if (kind === "series" && settings().involvement === "auto") {
    await publish({ ids: made.map((p) => p.id), platforms: settings().platforms, when: "spread", startDay: 1 });
    const fresh = store.getPosts();
    return { posts: made.map((m) => fresh.find((p) => p.id === m.id) || m), note };
  }
  return { posts: made, note };
}

/**
 * Step 4: post. One record per platform; `when` is "now", "spread" (one a
 * day from tomorrow at 9am, for a series) or an ISO time.
 */
async function publish({ ids, platforms, when, startDay }) {
  const list = (Array.isArray(ids) ? ids : []).slice(0, 20);
  if (!list.length) throw Object.assign(new Error("Pick something to post."), { status: 400 });
  const plats = (Array.isArray(platforms) ? platforms : []).filter((p) => PLATFORMS.includes(p));
  if (!plats.length) throw Object.assign(new Error("Pick at least one place to post."), { status: 400 });
  let at;
  if (when && when !== "now" && when !== "spread") {
    at = new Date(when);
    if (isNaN(at) || at <= new Date()) throw Object.assign(new Error("That time needs to be in the future."), { status: 400 });
  }
  let posts = store.getPosts();
  // Re-posting something already lined up replaces its other-platform copies
  // rather than adding more of them.
  posts = posts.filter((p) => !(p.studio && list.includes(p.studio.copyOf) && p.status !== "published"));
  const out = [];
  list.forEach((id) => {
    const post = find(posts, id);
    if (post.studio.rendering || (isSig(post) && !post.mediaFile)) throw Object.assign(new Error("That video is still being made. Post it once it's ready."), { status: 409 });
  });
  list.forEach((id, i) => {
    const post = find(posts, id);
    let time;
    if (when === "spread") {
      time = nextSlot((parseInt(startDay, 10) || 0) + i);
    } else time = at || new Date();
    plats.forEach((plat, j) => {
      const rec = j === 0 ? post : Object.assign(JSON.parse(JSON.stringify(post)), { id: store.newPostId(), createdAt: new Date().toISOString() });
      if (j > 0) rec.studio.copyOf = post.id;
      rec.platform = plat;
      rec.status = "scheduled";
      rec.scheduledAt = time.toISOString();
      if (j > 0) posts.push(rec);
      out.push(rec);
    });
  });
  store.savePosts(posts);
  store.logActivity("scheduled", `${when === "now" || !when ? "Posting" : "Scheduled"} ${out.length} video post(s) to ${plats.join(", ")}`);
  if (!when || when === "now") {
    try { await require("./scheduler").runDue("posted from the creator"); } catch { /* the 30s tick will catch it */ }
  }
  const fresh = store.getPosts();
  return out.map((r) => fresh.find((p) => p.id === r.id) || r);
}

/** Throw away a draft (versions you didn't pick, or a piece you don't want). */
function discard(id) {
  const posts = store.getPosts();
  const i = posts.findIndex((p) => p.id === id && p.studio && p.status === "draft");
  if (i === -1) throw Object.assign(new Error("Only unposted drafts can be thrown away."), { status: 400 });
  posts.splice(i, 1);
  store.savePosts(posts);
  return { ok: true };
}

// What one video costs on this account's plan, for the Social page to show
// before anything is made. A video is billed per started 15 seconds of its
// real length, and kept to maxSeconds(), so this is the most it can cost.
function estimate() {
  const catalog = require("./credits/catalog");
  const max = maxSeconds();
  return {
    perVideoMin: catalog.cost("social.video", Math.min(15, max)),
    perVideoMax: catalog.cost("social.video", max),
    seconds: max,
    maxBatch: MAX_BATCH,
  };
}

module.exports = { estimate, changePlan, approve, settings, saveSettings, get, create, revise, edit, undo, more, publish, discard, PLATFORMS, LEVELS, MAX_MORE, MAX_BATCH, _queue: { jobs, classicBusy } };
