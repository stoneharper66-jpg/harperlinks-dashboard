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

const MODEL = require("./models").DEFAULT_ID;
const LEVELS = ["auto", "check", "edit"];
const PLATFORMS = ["instagram", "facebook", "tiktok", "linkedin", "youtube"];
const SCENE_TYPES = ["title", "words", "stat", "list", "end", "headline", "inbox", "chat", "calendar", "feed", "team", "icons", "logo", "image"];
const MAX_MORE = 6;

// ---- settings ---------------------------------------------------------------

function settings() {
  const s = store.readJson(store.fileFor("studio"), {});
  return {
    involvement: LEVELS.includes(s.involvement) ? s.involvement : "check",
    platforms: Array.isArray(s.platforms) && s.platforms.length ? s.platforms.filter((p) => PLATFORMS.includes(p)) : ["instagram", "tiktok"],
    format: ["story", "square", "wide"].includes(s.format) ? s.format : "story",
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
  store.writeJson(store.fileFor("studio"), s);
  return s;
}

// ---- writing (Claude) -------------------------------------------------------

const SYSTEM = () => `You write short social media videos for a small business, plus the caption that goes with them. The videos are premium motion graphics with music and sound effects, in the business's own brand colour, with their logo and website.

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

async function render(piece, format) {
  const seconds = piece.scenes.length * 2.8;
  const billed = await charge.run("social.video", { units: Math.ceil(seconds) }, () =>
    media.generateMotion({ scenes: piece.scenes, format, theme: piece.theme }));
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
  return { caption: post.content, hashtags: post.hashtags, scenes: post.studio.scenes, theme: post.studio.theme, mediaFile: post.mediaFile, mediaId: post.mediaId, at: new Date().toISOString() };
}

/** 9am tomorrow (+ offset days) — when hands-off posts go out. */
function nextSlot(offset) {
  const t = new Date(); t.setDate(t.getDate() + 1 + (offset || 0)); t.setHours(9, 0, 0, 0);
  return t;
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
async function create({ idea, format }) {
  idea = String(idea || "").trim();
  if (idea.length < 3) throw Object.assign(new Error("Say what the post is about."), { status: 400 });
  const fmt = ["story", "square", "wide"].includes(format) ? format : settings().format;
  const [piece] = await write(`Make a video post about: ${idea}`, 1, idea);
  const vid = await render(piece, fmt);
  const post = newPost(piece, vid, { idea, group: store.newId("grp") });
  const posts = store.getPosts();
  posts.push(post);
  store.savePosts(posts);
  store.logActivity("created", `Sage made a video post: "${piece.title}"`, post.id);
  if (settings().involvement === "auto") {
    const [sched] = await publish({ ids: [post.id], platforms: settings().platforms, when: nextSlot(0).toISOString() });
    return sched;
  }
  return post;
}

/** Step 2: change it in plain words. */
async function revise(id, instruction) {
  instruction = String(instruction || "").trim();
  if (!instruction) throw Object.assign(new Error("Say what to change."), { status: 400 });
  const posts = store.getPosts();
  const post = find(posts, id);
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
  const rerender = (scenes && JSON.stringify(scenes) !== JSON.stringify(post.studio.scenes)) || (theme && theme !== post.studio.theme);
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

module.exports = { settings, saveSettings, create, revise, edit, undo, more, publish, discard, PLATFORMS, LEVELS, MAX_MORE };
