/* Social makeover + posting plans + how well each teammate knows the business.

   CAPTURE  The connected account's own public profile, read the way link
            previews read it (Instagram, TikTok and YouTube serve their
            preview tags to crawlers): picture, name, handle, counts, bio.
            The handle comes from the connected account itself, so the page
            we read is always the owner's own. The grid is what we know we
            published there.

   REPORT   Sage reads the capture plus everything the team knows about the
            business and returns at most five precise changes, each marked
            as something she can do (a story, a post) or something only the
            owner can do on the platform (bio, highlights, pins — no
            platform lets an app change those), with the exact text.

   PLAN     "1 story a day on every platform, 2 videos a week". Run once a
            day per account by asking Sage to do it with her normal tools, so
            the guard (Ask first / Routine / Fully alone) and credits apply as
            they do everywhere else. It paces itself: never spends more in a
            day than the balance spread over the days left in the cycle.

   LEARNING A 0-100 score per teammate from real records: the business
            profile, the knowledge base, remembered facts, how much the owner
            has talked to them, and work the owner kept. */

const store = require("./store");

const UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
const PNAME = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };
const SOCIAL = ["instagram", "tiktok", "youtube", "facebook"];
const CAPTURE_TTL = 6 * 3600 * 1000;
const IMG_HOSTS = /(^|\.)(cdninstagram\.com|fbcdn\.net|tiktokcdn\.com|tiktokcdn-us\.com|ibyteimg\.com|googleusercontent\.com|ggpht\.com|ytimg\.com)$/i;

function col() { return store.getCol("makeover", {}) || {}; }
function saveCol(v) { store.saveCol("makeover", v); }

function decode(s) {
  return String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
function num(s) {
  if (s == null) return null;
  const m = String(s).replace(/,/g, "").match(/([\d.]+)\s*([KMB])?/i);
  if (!m) return null;
  const mult = { K: 1e3, M: 1e6, B: 1e9 }[String(m[2] || "").toUpperCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}

/* ---------------- capture ---------------- */

async function connectedAccount(platform) {
  const ghl = require("./ghl");
  let accounts = [];
  try { accounts = await ghl.listAccounts(); }
  catch { accounts = (store.getCol("linked-accounts", {}).accounts || []); }
  const want = platform === "tiktok" ? ["tiktok", "tiktok-business"] : [platform];
  return accounts.find((a) => want.includes(String(a.platform || "").toLowerCase())) || null;
}

function handleOf(acct) {
  return String(acct.username || "").replace(/^@/, "").trim() || null;
}

function profileUrl(platform, handle, acct) {
  if (platform === "instagram" && handle) return `https://www.instagram.com/${encodeURIComponent(handle)}/`;
  if (platform === "tiktok" && handle) return `https://www.tiktok.com/@${encodeURIComponent(handle)}`;
  if (platform === "youtube") return handle ? `https://www.youtube.com/@${encodeURIComponent(handle)}` : null;
  if (platform === "facebook") return handle ? `https://www.facebook.com/${encodeURIComponent(handle)}` : (acct && acct.id ? null : null);
  return null;
}

async function readPreview(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(9000), redirect: "follow" });
  if (!res.ok) throw new Error("profile page said " + res.status);
  const html = (await res.text()).slice(0, 2_000_000);
  const tag = (name) => {
    const re = new RegExp(`<meta[^>]+(?:property|name)="og:${name}"[^>]+content="([^"]*)"`, "i");
    const m = html.match(re);
    return m ? decode(m[1]) : null;
  };
  return { title: tag("title"), description: tag("description"), image: tag("image") };
}

function parsePreview(platform, og, handle) {
  const out = { name: null, bio: null, followers: null, following: null, posts: null, likes: null };
  const d = og.description || "";
  if (platform === "instagram") {
    out.followers = num((d.match(/([\d.,]+[KMB]?)\s+Followers/i) || [])[1]);
    out.following = num((d.match(/([\d.,]+[KMB]?)\s+Following/i) || [])[1]);
    out.posts = num((d.match(/([\d.,]+[KMB]?)\s+Posts/i) || [])[1]);
    const bio = d.split(/\)\s*:\s*/)[1];
    if (bio) out.bio = bio.replace(/^"|"$/g, "").trim();
    out.name = (og.title || "").replace(/\s*\(&?#?\w*@?.*$/, "").replace(/\s*\(@.*$/, "").trim() || null;
  } else if (platform === "tiktok") {
    out.followers = num((d.match(/([\d.,]+[KMB]?)\s+Followers/i) || [])[1]);
    out.following = num((d.match(/([\d.,]+[KMB]?)\s+Following/i) || [])[1]);
    out.likes = num((d.match(/([\d.,]+[KMB]?)\s+Likes/i) || [])[1]);
    const bio = d.split(/\.\s+/).slice(1).join(". ").replace(/Watch awesome short videos.*$/i, "").trim();
    if (bio) out.bio = bio;
    out.name = (og.title || "").replace(/\s+on TikTok.*$/i, "").trim() || null;
  } else {
    out.name = og.title || null;
    out.bio = d || null;
  }
  return out;
}

const BROWSER_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const okImg = (u) => { try { const x = new URL(u); return x.protocol === "https:" && IMG_HOSTS.test(x.hostname) ? u : null; } catch { return null; } };

/* TikTok's creator embed (what websites use to show someone's latest
   videos) carries the profile and the newest videos with their covers and
   view counts. Null when TikTok doesn't serve it. */
async function readTikTokEmbed(handle) {
  const r = await fetch(`https://www.tiktok.com/embed/@${encodeURIComponent(handle)}`, {
    headers: { "User-Agent": BROWSER_UA, "Accept-Language": "en" }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) return null;
  const html = (await r.text()).slice(0, 3_000_000);
  const m = html.match(/<script id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  let j; try { j = JSON.parse(m[1]); } catch { return null; }
  const d = Object.values((j.source && j.source.data) || {}).find((x) => x && x.userInfo) || null;
  if (!d) return null;
  const u = d.userInfo || {};
  return {
    name: u.nickname || null, handle: u.uniqueId || null, bio: u.signature || null,
    avatar: okImg(u.avatarThumbUrl),
    followers: num(u.followerCount), following: num(u.followingCount), likes: num(u.heartCount),
    videos: (Array.isArray(d.videoList) ? d.videoList : []).filter((v) => v && !v.privateItem).slice(0, 9).map((v) => ({
      id: String(v.id), video: true, cover: okImg(v.coverUrl || v.originCoverUrl), views: num(v.playCount),
      caption: String(v.desc || "").slice(0, 80),
      link: `https://www.tiktok.com/@${encodeURIComponent(handle)}/video/${encodeURIComponent(v.id)}`,
    })),
  };
}

/* A YouTube channel's public feed: its latest uploads with thumbnails. */
async function readYouTubeFeed(channelHtmlUrl) {
  const page = await fetch(channelHtmlUrl, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(9000) });
  const html = (await page.text()).slice(0, 2_000_000);
  const id = (html.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{22})/) || [])[1];
  if (!id) return [];
  const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { signal: AbortSignal.timeout(9000) });
  if (!r.ok) return [];
  const xml = (await r.text()).slice(0, 1_000_000);
  return xml.split("<entry>").slice(1, 10).map((e) => {
    const vid = (e.match(/<yt:videoId>([^<]+)/) || [])[1];
    return vid && {
      id: vid, video: true,
      cover: okImg((e.match(/<media:thumbnail url="([^"]+)"/) || [])[1]),
      views: num((e.match(/views="(\d+)"/) || [])[1]),
      caption: decode((e.match(/<media:title>([^<]*)/) || [])[1] || "").slice(0, 80),
      link: `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`,
    };
  }).filter(Boolean);
}

function gridFor(platform) {
  const want = platform === "tiktok" ? ["tiktok", "tiktok-business"] : [platform];
  return store.getPosts()
    .filter((p) => want.includes(p.platform) && p.status === "published" && (p.mediaFile || p.mediaUrl))
    .sort((a, b) => String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")))
    .slice(0, 9)
    .map((p) => ({ id: p.id, video: !!p.isVideo, file: p.mediaFile || null, url: p.mediaFile ? null : p.mediaUrl, caption: String(p.content || "").slice(0, 80) }));
}

const squash = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/* No handle from the connection: try the obvious ones made from the
   account's own name ("Harper Links" → harperlinks, harper.links,
   harper_links) and keep the first whose public profile carries that same
   name. Nothing is guessed into place without that match. */
async function guessHandle(platform, acct) {
  const words = String(acct.name || "").toLowerCase().match(/[a-z0-9]+/g) || [];
  if (!words.length || !["tiktok", "instagram"].includes(platform)) return null;
  const tries = [...new Set([words.join(""), words.join("."), words.join("_")])].filter((h) => /^[a-z0-9._]{2,30}$/.test(h));
  for (const h of tries) {
    try {
      if (platform === "tiktok") {
        const t = await readTikTokEmbed(h);
        if (t && t.name && squash(t.name) === squash(acct.name)) return t.handle || h;
      } else {
        const og = await readPreview(profileUrl(platform, h, acct));
        const p = parsePreview(platform, og, h);
        if (p.name && squash(p.name) === squash(acct.name)) return h;
      }
    } catch { /* try the next one */ }
  }
  return null;
}

async function capture(platform, { fresh, handle: typed } = {}) {
  if (!SOCIAL.includes(platform)) throw new Error("Makeovers work for Instagram, TikTok, YouTube and Facebook.");
  const c = col();
  const prev = (c.profiles || {})[platform];
  if (!fresh && prev && Date.now() - new Date(prev.capturedAt).getTime() < CAPTURE_TTL) return prev;

  const acct = await connectedAccount(platform);
  if (!acct) throw new Error(`Connect ${platform} first.`);
  // Some connections (TikTok via the posting engine) don't say the handle.
  // Then the owner types it once, and it only counts if that profile's name
  // matches the connected account's name.
  let fromConn = handleOf(acct);
  // A Facebook Page is reachable by its number even with no vanity name.
  if (!fromConn && platform === "facebook" && /^\d{5,25}$/.test(String(acct.platformId || ""))) fromConn = String(acct.platformId);
  const saved = (col().handles || {})[platform] || null;
  if (!fromConn && !typed && !saved) {
    const g = await guessHandle(platform, acct);
    if (g) { fromConn = g; const c1 = col(); c1.handles = Object.assign({}, c1.handles, { [platform]: g }); saveCol(c1); }
  }
  const handle = fromConn || (typed ? String(typed).replace(/^@/, "").trim().slice(0, 40) : saved);
  if (handle && !/^[A-Za-z0-9._-]{1,40}$/.test(handle)) throw new Error("That doesn't look like a handle. Just the part after the @.");
  if (!handle && platform !== "youtube") {
    return { platform, handle: null, needsHandle: true, accountId: acct.id, name: acct.name || null, grid: [], capturedAt: null };
  }
  const url = profileUrl(platform, handle, acct);
  let og = { title: null, description: null, image: null }, readErr = null;
  if (url) {
    try { og = await readPreview(url); } catch (e) { readErr = e.message; }
  }
  const parsed = parsePreview(platform, og, handle);
  // Real videos (and for TikTok the real bio and counts) where the platform
  // shows them publicly; our own published posts otherwise.
  let real = null;
  try {
    if (platform === "tiktok" && handle) {
      const t = await readTikTokEmbed(handle);
      if (t) {
        real = t.videos;
        parsed.name = t.name || parsed.name; parsed.bio = t.bio || parsed.bio;
        ["followers", "following", "likes"].forEach((k) => { if (t[k] != null) parsed[k] = t[k]; });
        if (!og.image && t.avatar) og.image = t.avatar;
        if (!og.title && t.name) og.title = t.name + " (@" + (t.handle || handle) + ")";
      }
    } else if (platform === "youtube" && url) {
      real = await readYouTubeFeed(url);
    }
  } catch { /* the preview tags still stand */ }
  // A bio that's only a web address is the profile's link, shown as one.
  let link = null;
  if (parsed.bio && /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(parsed.bio.trim())) { link = parsed.bio.trim(); parsed.bio = null; }
  const bp = store.getProfile ? store.getProfile() : {};
  // It's theirs if the page we read names the handle the connection gave us.
  const h = String(handle || "").toLowerCase();
  const verified = !!(h && ((og.title || "").toLowerCase().includes(h) || (og.description || "").toLowerCase().includes("@" + h)))
    || !!(platform === "youtube" && og.title && acct.name && og.title.toLowerCase() === String(acct.name).toLowerCase());
  const byName = !!(acct.name && parsed.name && squash(parsed.name) === squash(acct.name));
  if (!fromConn && handle && !byName) {
    if (typed) throw new Error(og.title
      ? `@${handle} is called "${parsed.name || og.title}", but your connected ${PNAME[platform]} is "${acct.name}". Check the handle.`
      : `Couldn't find @${handle} on ${PNAME[platform]}. Check the spelling.`);
  }
  if (typed && !fromConn && byName) {
    const c0 = col(); c0.handles = Object.assign({}, c0.handles, { [platform]: handle }); saveCol(c0);
  }
  const profile = {
    platform, handle, url,
    accountId: acct.id,
    name: parsed.name || acct.name || (bp && bp.name) || handle,
    avatar: og.image && IMG_HOSTS.test(new URL(og.image).hostname) ? og.image : null,
    bio: parsed.bio || null,
    link: link || (bp && bp.sourceUrl) || null,
    followers: parsed.followers, following: parsed.following, posts: parsed.posts, likes: parsed.likes,
    grid: real && real.length ? real : gridFor(platform),
    gridSource: real && real.length ? "platform" : "ours",
    verified: fromConn ? verified : byName,
    readError: readErr,
    capturedAt: new Date().toISOString(),
  };
  const cur = col();
  cur.profiles = Object.assign({}, cur.profiles, { [platform]: profile });
  saveCol(cur);
  return profile;
}

/* ---------------- report ---------------- */

const AUTO_KINDS = ["story", "post", "video"];
const KINDS = ["bio", "name", "link", "highlights", "pin", "remove", "story", "post", "video", "photo"];

function businessBrief() {
  const bp = (store.getProfile && store.getProfile()) || {};
  const k = store.getCol("knowledge", {}) || {};
  const bits = [
    bp.name && `Business: ${bp.name}`,
    bp.businessType && `Type: ${bp.businessType}`,
    bp.tagline && `Tagline: ${bp.tagline}`,
    bp.location && `Location: ${typeof bp.location === "string" ? bp.location : JSON.stringify(bp.location)}`,
    bp.audience && `Audience: ${bp.audience}`,
    bp.services && `Services: ${JSON.stringify(bp.services).slice(0, 600)}`,
    bp.tone && `Tone: ${bp.tone}`,
    bp.sourceUrl && `Website: ${bp.sourceUrl}`,
    k.description && `About: ${String(k.description).slice(0, 600)}`,
    k.brandVoice && `Brand voice: ${String(k.brandVoice).slice(0, 300)}`,
  ].filter(Boolean);
  try { const m = require("./memory").memoryBlock(); if (m) bits.push(String(m).slice(0, 1200)); } catch {}
  return bits.join("\n") || "Nothing known about the business yet.";
}

const PLATFORM_RULES = {
  instagram: "Instagram profile: name field is searchable (put the keyword there), bio max 150 chars with a clear offer + call to action, one link, 3–5 story highlights with short names (Services, Reviews, Prices, About, Book), pin up to 3 posts (best intro, best proof, best offer). Stories daily keep the ring lit.",
  tiktok: "TikTok profile: bio max 80 chars, say what you do + who for + CTA, link needs 1k followers (business accounts can add one), pin up to 3 videos (hook intro, best performer, offer). Consistent posting matters more than polish.",
  youtube: "YouTube channel: description first 100 chars show in search, add links, channel trailer for new visitors, featured video for subscribers, Shorts shelf. Consistent upload rhythm.",
  facebook: "Facebook Page: intro max 101 chars, CTA button (Book / Message), cover photo with offer, pinned post with the main offer, reviews visible.",
};

function parseJson(text) {
  const s = String(text || "");
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

async function analyze(platform, goal) {
  const profile = await capture(platform);
  if (profile.needsHandle) throw new Error("Tell Sage your " + platform + " handle first.");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("The AI isn't switched on for this account yet.");
  const charge = require("./credits/charge");
  const goalText = String(goal || "").trim().slice(0, 300) || "Make this profile look professional and turn visitors into customers.";

  const billed = await charge.run("makeover.analyze", { refId: platform }, async () => {
    const Anthropic = require("@anthropic-ai/sdk");
    const models = require("./models");
    const client = new Anthropic();
    const system =
      "You are Sage, a sharp social media manager for a small business. You audit one social profile and return ONLY the few changes that matter most for the owner's goal. " +
      "Be precise and specific to THIS business: write the actual new bio, the actual highlight names, say exactly which post to pin and why. Never pad. 2 to 5 changes, most valuable first. " +
      "Respect platform limits. Never invent numbers or reviews. If the profile is already good in an area, leave it out. " +
      "Return ONLY JSON with this shape: {\"summary\": one plain sentence on the biggest issue, " +
      "\"changes\": [{\"kind\": one of " + JSON.stringify(KINDS) + ", \"title\": short imperative, \"why\": one sentence, \"value\": exact text to use (bio text, name, highlight names comma-separated, caption idea) or empty}], " +
      "\"after\": {\"name\": string, \"bio\": string, \"highlights\": [{\"label\": max 12 chars, \"emoji\": one emoji}], \"pinned\": [indexes into the grid, 0-based, max 3]}}. " +
      "Kinds story/post/video are things you can make and post yourself; everything else the owner applies on the platform.";
    const user =
      `GOAL: ${goalText}\n\nPLATFORM: ${platform}\n${PLATFORM_RULES[platform] || ""}\n\n` +
      `CURRENT PROFILE (captured ${profile.capturedAt}):\n` + JSON.stringify({
        handle: profile.handle, name: profile.name, bio: profile.bio, link: profile.link,
        followers: profile.followers, following: profile.following, posts: profile.posts, likes: profile.likes,
        grid: profile.grid.map((g, i) => ({ index: i, video: g.video, caption: g.caption })),
        highlights: "unknown (not readable from outside)",
      }) + `\n\nWHAT THE TEAM KNOWS ABOUT THE BUSINESS:\n${businessBrief()}`;
    const resp = await client.messages.create({
      model: models.LIGHT_ID, max_tokens: 4000, ...models.effortParam(models.LIGHT_ID, "low"),
      system, messages: [{ role: "user", content: user }],
    });
    try { require("./budget").record("claude.message", 1, "Profile makeover"); } catch {}
    const text = resp.content.filter((x) => x.type === "text").map((x) => x.text).join("\n");
    const j = parseJson(text);
    if (!j || !Array.isArray(j.changes)) console.error("makeover: unreadable reply", resp.stop_reason, text.slice(0, 300));
    if (!j || !Array.isArray(j.changes)) throw new Error("Sage couldn't read that profile properly. Try again.");
    return j;
  });
  if (!billed.ok) throw new Error(billed.reason || "Not enough credits for a makeover.");
  const j = billed.result;

  const changes = j.changes.slice(0, 5).filter((x) => x && KINDS.includes(x.kind) && x.title).map((x, i) => ({
    id: "c" + (i + 1),
    kind: x.kind,
    title: String(x.title).slice(0, 90),
    why: String(x.why || "").slice(0, 220),
    value: String(x.value || "").slice(0, 600),
    auto: AUTO_KINDS.includes(x.kind),
    status: "todo",
  }));
  const a = j.after || {};
  const report = {
    platform, goal: goalText,
    summary: String(j.summary || "").slice(0, 240),
    changes,
    after: {
      name: String(a.name || profile.name || "").slice(0, 60),
      bio: String(a.bio || profile.bio || "").slice(0, 300),
      highlights: (Array.isArray(a.highlights) ? a.highlights : []).slice(0, 5).map((h) => ({ label: String(h.label || "").slice(0, 14), emoji: String(h.emoji || "").slice(0, 4) })),
      pinned: (Array.isArray(a.pinned) ? a.pinned : []).filter((n) => Number.isInteger(n) && n >= 0 && n < profile.grid.length).slice(0, 3),
    },
    createdAt: new Date().toISOString(),
  };
  const cur = col();
  cur.reports = Object.assign({}, cur.reports, { [platform]: report });
  saveCol(cur);
  store.logActivity("content", `Sage made a ${platform} profile makeover (${changes.length} changes)`);
  return report;
}

/* Mark a manual change done, or have Sage do an automatic one now. */
async function apply(platform, changeId, { uploadId } = {}) {
  const cur = col();
  const report = (cur.reports || {})[platform];
  if (!report) throw new Error("Run the makeover first.");
  const ch = report.changes.find((c) => c.id === changeId);
  if (!ch) throw new Error("That change isn't in the makeover any more.");
  if (!ch.auto) {
    ch.status = "done";
    saveCol(cur);
    return { ok: true, change: ch, said: "Marked done." };
  }
  const p = platform === "tiktok" ? "tiktok" : platform;
  const kindWord = ch.kind === "video" ? "a short video post" : ch.kind === "story" ? "a story" : "a post";
  const msg =
    `From the ${platform} makeover: make ${kindWord} for ${p} now. Idea: ${ch.title}. ${ch.value ? "Use this: " + ch.value + "." : ""} ` +
    (uploadId ? `Use the attached upload (upload id ${uploadId}) as the picture: call create_post with uploadId. ` :
      ch.kind === "story" ? "A story needs a picture: create the post with isStory true, then generate_photo attach_to it. " :
      ch.kind === "video" ? "Create it with isVideo true, then generate_video attach_to it. " : "") +
    "Schedule it for the next good time today. Keep the caption short. Don't ask questions, just do it.";
  const out = await askSage(msg, uploadId ? [uploadId] : undefined);
  ch.status = (out.actions || []).some((a) => a && (a.type === "post" || a.type === "media")) ? "done" : "tried";
  ch.result = String(out.reply || "").slice(0, 400);
  saveCol(cur);
  return { ok: true, change: ch, said: out.reply };
}

/* A picture the owner dropped in, posted as a story. */
async function story(platform, uploadId) {
  if (!uploadId) throw new Error("Drop a picture first.");
  const out = await askSage(
    `Post the attached picture as a story on ${platform}: call create_post with platform ${platform}, isStory true and uploadId ${uploadId}, ` +
    "scheduled for the next good time today. Write a short caption that fits the business. Don't ask questions, just do it, then reply in one short line.",
    [uploadId]);
  store.logActivity("content", `Sage queued a ${platform} story from your picture`);
  return { ok: true, said: out.reply };
}

async function askSage(message, attachments) {
  // A fresh conversation each time: the work is self-contained, and the
  // owner's chat with Sage stays theirs (and can't be broken by this).
  const engine = require("./engine");
  const session = { history: [], transcript: [], last: Date.now() };
  return engine.respond(session, message, "social", null, null, "low", attachments);
}

/* ---------------- posting plan ---------------- */

const PLAN_DEFAULT = { enabled: false, storiesPerDay: 1, videosPerWeek: 2, postsPerWeek: 3, platforms: [], directions: "", lastRunDay: null, lastNote: null };

function getPlan() { return Object.assign({}, PLAN_DEFAULT, col().plan || {}); }

function savePlan(patch) {
  const p = getPlan();
  const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v) || 0)));
  if ("enabled" in patch) p.enabled = !!patch.enabled;
  if ("storiesPerDay" in patch) p.storiesPerDay = clampInt(patch.storiesPerDay, 0, 5);
  if ("videosPerWeek" in patch) p.videosPerWeek = clampInt(patch.videosPerWeek, 0, 14);
  if ("postsPerWeek" in patch) p.postsPerWeek = clampInt(patch.postsPerWeek, 0, 21);
  if (Array.isArray(patch.platforms)) p.platforms = patch.platforms.map(String).filter((x) => SOCIAL.includes(x));
  if ("directions" in patch) p.directions = String(patch.directions || "").slice(0, 600);
  const cur = col(); cur.plan = p; saveCol(cur);
  store.logActivity("content", p.enabled ? `Sage's posting plan: ${p.storiesPerDay} stories a day, ${p.videosPerWeek} videos and ${p.postsPerWeek} posts a week` : "Sage's posting plan paused");
  return p;
}

/* What today's share of the plan costs, and what the balance can afford
   today without running dry before the cycle ends. */
function todaysWork(plan, at = new Date()) {
  const n = Math.max(1, plan.platforms.length);
  const dow = (at.getDay() + 6) % 7;                 // Mon = 0
  const spread = (perWeek) => Math.floor((perWeek * (dow + 1)) / 7) - Math.floor((perWeek * dow) / 7);
  return { stories: plan.storiesPerDay * n, videos: spread(plan.videosPerWeek), posts: spread(plan.postsPerWeek) };
}

function dailyAllowance(at = new Date()) {
  try {
    const ledger = require("./credits/ledger");
    const bal = ledger.balance();
    const s = ledger.summary ? ledger.summary() : null;
    const end = s && s.resetsAt ? new Date(s.resetsAt) : null;
    const daysLeft = end ? Math.max(1, Math.ceil((end - at) / 86400000)) : 30;
    // keep a fifth back for the owner's own requests
    return Math.floor((bal * 0.8) / daysLeft);
  } catch { return Infinity; }
}

function costOf(work) {
  const A = require("./credits/catalog").ACTIONS || {};
  const c = (k, d) => (A[k] && A[k].credits) || d;
  return work.stories * (c("social.photo", 45) + c("social.post", 5)) + work.videos * (c("social.video", 120) + c("social.post", 5)) + work.posts * c("social.post", 5);
}

function fitToAllowance(work, allowance) {
  const w = Object.assign({}, work);
  const order = ["videos", "posts", "stories"];      // drop the dearest first
  let guard = 50;
  while (costOf(w) > allowance && guard--) {
    const k = order.find((x) => w[x] > 0);
    if (!k) break;
    w[k]--;
  }
  return w;
}

async function runPlan(at = new Date()) {
  const plan = getPlan();
  if (!plan.enabled || !plan.platforms.length) return 0;
  const day = at.toLocaleDateString("en-CA");   // the business's own day (TZ), not UTC
  if (plan.lastRunDay === day) return 0;
  if (at.getHours() < 7) return 0;                   // start the day's posts in the morning
  const emp = require("./employees").getEmployees().find((e) => e.id === "social");
  if (!emp || !emp.enabled) return 0;

  const want = todaysWork(plan, at);
  const allowance = dailyAllowance(at);
  const work = fitToAllowance(want, allowance);
  const trimmed = work.stories < want.stories || work.videos < want.videos || work.posts < want.posts;

  const cur = col();
  cur.plan = Object.assign({}, plan, { lastRunDay: day });
  saveCol(cur);
  if (!work.stories && !work.videos && !work.posts) {
    cur.plan.lastNote = trimmed ? "Skipped today to save credits for the rest of the month." : "Nothing due today.";
    saveCol(cur);
    return 0;
  }
  const list = plan.platforms.join(", ");
  const msg =
    `Daily posting plan for today. Platforms: ${list}. ` +
    (work.stories ? `Make ${plan.storiesPerDay} story per platform (${work.stories} in total): create_post with isStory true for each platform, then generate_photo attach_to it. ` : "") +
    (work.videos ? `Make ${work.videos} short video post(s): create_post isVideo true, then generate_video attach_to it. ` : "") +
    (work.posts ? `Make ${work.posts} regular post(s). ` : "") +
    `Spread them across today at good times. ${plan.directions ? "The owner's directions: " + plan.directions + ". " : ""}` +
    `Vary the topics from recent posts. Don't ask questions, just do it, then reply with one short line saying what you made.`;
  try {
    const out = await askSage(msg);
    cur.plan.lastNote = (trimmed ? "Did a smaller day to save credits. " : "") + String(out.reply || "").slice(0, 200);
  } catch (e) {
    cur.plan.lastNote = "Couldn't run today's plan: " + e.message;
  }
  saveCol(cur);
  return 1;
}

/* ---------------- learning score ---------------- */

function learning() {
  const bp = (store.getProfile && store.getProfile()) || {};
  const k = store.getCol("knowledge", {}) || {};
  let facts = 0;
  try { facts = require("./memory").all().length; } catch {}
  const profileFields = ["name", "businessType", "tagline", "services", "audience", "tone", "location"].filter((f) => bp[f] && String(JSON.stringify(bp[f])).length > 4).length;
  const kbFields = ["description", "services", "hours", "faqs", "policies", "brandVoice"].filter((f) => k[f] && String(JSON.stringify(k[f])).length > 10).length;
  const base = Math.round((profileFields / 7) * 25 + (kbFields / 6) * 25 + Math.min(facts, 20));
  const posts = store.getPosts();
  const ids = ["social", "support", "receptionist", "sales", "web", "manager"];
  const out = {};
  ids.forEach((id) => {
    let turns = 0;
    try {
      const c = require("./chatlog").load(id);
      turns = (c.transcript || []).filter((t) => t && t.role === "user" && !t.first).length;
    } catch {}
    const kept = id === "social" ? posts.filter((p) => p.status === "published" || p.status === "scheduled").length : 0;
    const score = Math.min(100, base + Math.min(turns, 20) + Math.min(kept, 10));
    out[id] = {
      score,
      level: score >= 80 ? "Knows you well" : score >= 50 ? "Getting there" : "Still learning",
      next: score >= 80 ? "Ready to run on its own." :
        kbFields < 4 ? "Fill in your business info (hours, prices, FAQs) so they stop guessing." :
        turns < 10 ? "Talk to them more: tell them what you like and don't." :
        "Approve or edit their work so they learn your taste.",
    };
  });
  return out;
}

/* ---------------- image proxy (platform CDNs block hot-linking) ---------------- */

async function proxyImage(u) {
  let url;
  try { url = new URL(String(u)); } catch { throw new Error("bad url"); }
  if (url.protocol !== "https:" || !IMG_HOSTS.test(url.hostname)) throw new Error("not a profile picture");
  const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000), redirect: "error" });
  if (!r.ok) throw new Error("picture said " + r.status);
  const type = r.headers.get("content-type") || "image/jpeg";
  if (!/^image\//.test(type)) throw new Error("not an image");
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 3 * 1024 * 1024) throw new Error("too big");
  return { type, buf };
}

function state(platform) {
  const c = col();
  return { profile: (c.profiles || {})[platform] || null, report: (c.reports || {})[platform] || null, plan: getPlan() };
}

module.exports = { SOCIAL, capture, analyze, apply, story, getPlan, savePlan, runPlan, learning, proxyImage, state, todaysWork, fitToAllowance, _parsePreview: parsePreview, _guessHandle: guessHandle, _readPreview: readPreview };
