// GoHighLevel publishing.
//
// This is how posts actually reach Instagram / Facebook / TikTok / LinkedIn /
// YouTube. Rather than getting each platform's publishing permission approved
// ourselves (Meta app review, TikTok content-posting audit — weeks of
// paperwork), we hand the post to GoHighLevel, which already holds those
// approvals, and let it publish.
//
// Setup, once:
//   1. Connect the social accounts in GHL → Marketing → Social Planner
//   2. Settings → Private Integrations → create a token with
//      scope `socialplanner/post.write` (and `socialplanner/account.readonly`)
//   3. Put GHL_TOKEN and GHL_LOCATION_ID in .env
//
// Until those exist this module reports "not configured" and the scheduler
// falls back to preview mode. It never pretends a post went out.

// GHL_API only moves for tests, which stand up a stub location so the
// sharing rules can be proven without touching the real account.
const API = process.env.GHL_API || "https://services.leadconnectorhq.com";
const TIMEOUT_MS = 20000;

const store = require("./store");
const tenant = require("./tenant");

// Each customer account carries its own GHL token + location (set by the
// admin during white-glove setup). The founding account can still fall back
// to .env so Stone's original single-tenant config keeps working.
/* ---- one engine, shared, with the wall drawn here ------------------------
   GoHighLevel sells isolation by location, and a location per customer needs
   the paid agency tier. Until that's worth paying for, every customer runs on
   HarperLinks' one location — which means nothing but the code below keeps
   one customer's Instagram out of another's dashboard.

   So: every social account in that shared location has exactly one owner,
   recorded the moment it's attached, and every read, post and disconnect goes
   through that list. A customer sees what they connected. Nothing else. */

function ownConfig() {
  return require("./credentials").get("ghl");
}

function config() {
  const own = ownConfig();
  if (own.token && own.locationId) return { ...own, shared: false };
  // Nothing of their own: run on HarperLinks' engine. This is what lets a
  // customer connect Instagram the minute they sign up, with no setup call.
  const hq = tenant.run(tenant.MAIN, () => require("./credentials").get("ghl"));
  if (hq.token && hq.locationId) return { ...hq, shared: true };
  return { token: "", locationId: "", shared: false };
}

// ---- who owns which social account --------------------------------------
const OWNED = "ghl-owned";

// null means this account has never looked, which is different from owning
// nothing — the first look is where a grandfather claim can happen.
function ownedIds() {
  const row = store.getCol(OWNED, null);
  return row && Array.isArray(row.ids) ? row.ids : null;
}

function writeOwned(ids) {
  store.saveCol(OWNED, { ids: [...new Set(ids)], updatedAt: new Date().toISOString() });
}

function claim(ids) {
  if (!ids.length) return;
  writeOwned([...(ownedIds() || []), ...ids]);
}

function release(id) {
  writeOwned((ownedIds() || []).filter((x) => x !== id));
}

function owns(id) {
  return (ownedIds() || []).includes(id);
}

function saveConfig({ token, locationId }) {
  const patch = {};
  if (token !== undefined) patch.token = String(token || "").trim();
  if (locationId !== undefined) patch.locationId = String(locationId || "").trim();
  require("./credentials").set("ghl", patch);
}

function saveConfig({ token, locationId }) {
  const patch = {};
  if (token !== undefined) patch.token = String(token || "").trim();
  if (locationId !== undefined) patch.locationId = String(locationId || "").trim();
  require("./credentials").set("ghl", patch);
}

function isConfigured() {
  const c = config();
  return !!(c.token && c.locationId);
}

// `version` is per-endpoint, not per-API. The social planner is v3; searching
// conversations is still on the dated 2021-04-15 header and answers 404 to v3.
// Defaulting it and letting callers override is the only way both work.
async function call(path, { method = "GET", body, version = "v3" } = {}) {
  const { token } = config();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(API + path, {
      method,
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        Version: version,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* keep raw text */ }
    if (!res.ok) {
      const msg = (json && (json.message || json.error)) || text.slice(0, 200) || `HTTP ${res.status}`;
      const err = new Error(`GHL ${res.status}: ${msg}`);
      err.status = res.status;
      // the raw answer, for logs only (tokens never come back in errors)
      err.body = text.slice(0, 600);
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/** Social accounts connected inside GHL's Social Planner. */
// Everything in the location, whoever it belongs to. Only the attach and
// disconnect paths need this; nothing user-facing may use it.
async function listAllAccounts() {
  const { locationId } = config();
  const out = await call(`/social-media-posting/${locationId}/accounts`);
  const accounts = (out && out.results && out.results.accounts) || [];
  const meta = (a) => a.meta || {};
  return accounts.map((a) => ({
    id: a.id,
    // GHL's own id for the connected profile: the statistics endpoint wants
    // this one ("Invalid connected account ID" if sent the account id)
    profileId: a.profileId || a.profile_id || null,
    name: a.name,
    platform: a.platform,
    // the face and handle, so Connections can show WHICH account it is
    avatar: findPicture(a),
    username: meta(a).username || meta(a).userName || meta(a).handle || a.username || findHandle(a),
    // The platform's own number for it (a Facebook Page's id). GHL's
    // profileId is its own internal id, but the account id carries the real
    // one: <oauthId>_<platform id>_<page|profile|business>.
    platformId: String(a.id || "").split("_").filter((s) => /^\d{5,25}$/.test(s)).pop() || null,
  }));
}

/* The handle under whatever name the platform files it (unique_id,
   screen_name, customUrl "@x", vanity, or a profile link to read it from).
   Logs the meta field NAMES once when none is found, so the next platform's
   name can be added. */
const HANDLE_KEY = /^(user_?name|handle|unique_?id|screen_?name|custom_?url|vanity(_?url)?|display_?id)$/i;
const LINK_KEY = /(profile_?)?(deep_?)?(link|url)$/i;
const loggedNoHandle = new Set();
function findHandle(acct) {
  let found = null;
  (function walk(o, depth) {
    if (found || !o || typeof o !== "object" || depth > 4) return;
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (typeof v === "string") {
        if (HANDLE_KEY.test(k) && /^@?[A-Za-z0-9._-]{2,40}$/.test(v.trim())) { found = v.trim().replace(/^@/, ""); return; }
        if (LINK_KEY.test(k)) {
          const m = v.match(/(?:tiktok\.com\/@|instagram\.com\/|youtube\.com\/@|facebook\.com\/)([A-Za-z0-9._-]{2,40})\/?(?:[?#]|$)/i);
          if (m && !/^(profile\.php|pages|people|channel)$/i.test(m[1])) { found = m[1]; return; }
        }
      } else walk(v, depth + 1);
    }
  })(acct.meta || {}, 0);
  if (!found && !loggedNoHandle.has(acct.id)) {
    loggedNoHandle.add(acct.id);
    const keys = (o, p) => Object.keys(o || {}).map((k) => (o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) ? keys(o[k], p + k + ".") : p + k)).flat();
    console.warn(`[connect] no handle on ${acct.platform} account; meta fields: ${keys(acct.meta, "").join(", ") || "none"}`);
  }
  return found;
}

/* Each platform files the profile picture under its own name (avatar,
   picture, profile_pic_url, avatar_url, thumbnails.default.url, ...), and GHL
   passes them through in `meta`. Look for any field whose name says picture
   and whose value is a web address, a few levels deep, rather than guessing
   one name per platform. Logs the field names once when nothing is found. */
const PIC_KEY = /avatar|picture|photo|image|thumbnail|profile_?pic|logo|icon/i;
const loggedNoPic = new Set();
function findPicture(acct) {
  let found = null;
  (function walk(o, keyHint, depth) {
    if (found || o == null || depth > 4) return;
    if (typeof o === "string") {
      if (keyHint && /^https:\/\//i.test(o)) found = o;
      return;
    }
    if (Array.isArray(o)) { o.forEach((v) => walk(v, keyHint, depth + 1)); return; }
    if (typeof o === "object") {
      Object.keys(o).forEach((k) => walk(o[k], keyHint || PIC_KEY.test(k), depth + 1));
    }
  })(acct, false, 0);
  if (!found && !loggedNoPic.has(acct.id)) {
    loggedNoPic.add(acct.id);
    const keys = (o, p) => Object.keys(o || {}).map((k) => (o[k] && typeof o[k] === "object" && !Array.isArray(o[k]) ? keys(o[k], p + k + ".") : p + k)).flat();
    console.warn(`[connect] no picture on ${acct.platform} account; fields: ${keys(acct, "").join(", ")}`);
  }
  return found;
}

/** This account's social accounts — never anybody else's. */
async function listAccounts() {
  const all = await listAllAccounts();

  let ids = ownedIds();
  if (ids === null) {
    // First look. An account running its own engine owns what's already in
    // its location — that's the world before sharing existed, and it's how
    // HQ keeps the channels it connected. A customer on the shared engine
    // starts owning nothing and claims as it connects.
    ids = config().shared ? [] : all.map((a) => a.id);
    writeOwned(ids);
  }
  const mine = all.filter((a) => ids.includes(a.id));

  // Remembered so chat and the home page can tell the truth about what's
  // connected without a network round-trip on every turn.
  store.saveCol("linked-accounts", { accounts: mine, checkedAt: new Date().toISOString() });
  return mine;
}

/** Last-known connection state — cheap, honest about its age. */
function linkedPlatforms() {
  const cache = store.getCol("linked-accounts", {});
  return {
    configured: isConfigured(),
    platforms: [...new Set((cache.accounts || []).map((a) => String(a.platform || "").toLowerCase()))],
    checkedAt: cache.checkedAt || null,
  };
}

// Our platform names vs the ones GHL reports.
const PLATFORM_ALIASES = {
  instagram: ["instagram"],
  facebook: ["facebook"],
  tiktok: ["tiktok", "tiktok-business"],
  linkedin: ["linkedin"],
  youtube: ["youtube"],
};

function matchAccounts(accounts, platform) {
  const want = PLATFORM_ALIASES[platform] || [platform];
  return accounts.filter((a) => want.includes(String(a.platform || "").toLowerCase()));
}

/**
 * Publish (or schedule) one of our posts through GHL.
 *
 * Returns { ok, id?, accounts?, reason? }. Never throws — the scheduler needs
 * to keep running and log an honest failure rather than crash.
 */
async function publishPost(post, { scheduleAt } = {}) {
  if (!isConfigured()) {
    return { ok: false, reason: "The publishing engine isn't switched on, so this stayed in preview." };
  }
  const { locationId } = config();

  let accounts;
  try {
    accounts = await listAccounts();
  } catch (e) {
    return { ok: false, reason: `Couldn't read connected accounts — ${e.message}` };
  }

  const targets = matchAccounts(accounts, post.platform);
  if (!targets.length) {
    return {
      ok: false,
      reason: `No ${post.platform} account connected in GHL's Social Planner. Connect one there and it'll publish next time.`,
    };
  }

  const caption = [post.content, (post.hashtags || []).map((h) => "#" + h).join(" ")]
    .filter(Boolean)
    .join("\n\n")
    .trim();

  const body = {
    accountIds: targets.map((t) => t.id),
    summary: caption,
    // a video script with no rendered file is still just text
    type: post.isStory && post.mediaUrl ? "story" : post.isVideo && post.mediaUrl ? "reel" : "post",
    status: scheduleAt ? "scheduled" : "published",
  };
  if (scheduleAt) body.scheduleDate = new Date(scheduleAt).toISOString();
  if (post.mediaUrl) {
    body.media = [{
      url: post.mediaUrl,
      type: post.mediaType || (post.isVideo ? "video/mp4" : "image/jpeg"),
      caption: (post.content || "").slice(0, 120),
    }];
  }

  try {
    const out = await call(`/social-media-posting/${locationId}/posts`, { method: "POST", body });
    const id = (out && (out.id || (out.results && out.results.id))) || null;
    return { ok: true, id, accounts: targets.map((t) => `${t.platform}:${t.name}` ) };
  } catch (e) {
    return { ok: false, reason: e.message };
  }
}

// ---- one-click social connect ----------------------------------------------
//
// The customer clicks Connect, logs in to Instagram (or wherever) in a popup,
// taps Authorise, picks which page, and they're live. No API keys, no tokens,
// no developer account — because the OAuth app on the other end is GHL's,
// and GHL already holds the publishing approvals from Meta/TikTok/LinkedIn
// that would otherwise take us weeks of app review to get.
//
// GHL's flow is three steps:
//   1. /oauth/:platform/start  → 302 to the platform's own consent screen.
//      The redirect needs an Authorization header, which a browser popup
//      can't send — so we make that call here, server-side, and hand the
//      browser only the final consent URL.
//   2. /oauth/:locationId/:platform/accounts/:accountId → the pages/channels
//      that login can post to.
//   3. POST the same path → attach the chosen one to this account.
//
// Platforms GHL can genuinely connect. X/Twitter is deliberately absent:
// GHL dropped support on 2024-12-04 and the endpoint returns a 500 saying so.
const OAUTH_PLATFORMS = {
  instagram: { label: "Instagram", note: "Business or Creator account linked to a Facebook Page" },
  facebook: { label: "Facebook", note: "Posts to a Page you manage" },
  tiktok: { label: "TikTok", note: "Personal account" },
  "tiktok-business": { label: "TikTok Business", note: "Business account" },
  linkedin: { label: "LinkedIn", note: "Profile or Company Page" },
  youtube: { label: "YouTube", note: "Channel — for video posts" },
  pinterest: { label: "Pinterest", note: "Boards on a business account" },
  threads: { label: "Threads", note: "Linked to your Instagram login" },
  google: { label: "Google Business", note: "Your Google Business Profile" },
};

function oauthPlatforms() {
  return OAUTH_PLATFORMS;
}

/**
 * Step 1. Returns the platform's real consent URL for the browser to open.
 * We follow nothing — we read the Location header and hand it over.
 */
async function oauthStart(platform, userId) {
  if (!OAUTH_PLATFORMS[platform]) throw new Error(`${platform} can't be connected this way.`);
  if (!isConfigured()) throw new Error("HarperLinks' publishing engine isn't switched on yet — we're on it.");
  const { token, locationId } = config();
  // Instagram defaults to "via Facebook", which only works when the Instagram
  // account is linked to a Facebook Page the person manages, and otherwise
  // comes back with nothing to post to. Direct Instagram login signs in on
  // instagram.com and needs no Facebook Page.
  const url = `${API}/social-media-posting/oauth/${platform}/start` +
    `?locationId=${encodeURIComponent(locationId)}&userId=${encodeURIComponent(userId || locationId)}` +
    (platform === "instagram" ? "&loginType=instagram" : "");

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res;
  try {
    res = await fetch(url, {
      redirect: "manual",
      signal: ctrl.signal,
      headers: { Authorization: `Bearer ${token}`, Version: "v3", Accept: "application/json" },
    });
  } finally {
    clearTimeout(timer);
  }
  const location = res.headers.get("location");
  if (!location) {
    const body = await res.text();
    let msg = `HTTP ${res.status}`;
    try { msg = JSON.parse(body).message || msg; } catch { /* keep the status */ }
    throw new Error(msg);
  }
  return { url: location, platform };
}

/** Step 2. Which pages / channels that login can actually post to. */
async function oauthAccounts(platform, accountId) {
  const { locationId } = config();
  // GHL's LinkedIn lookup sometimes fails with a bare 500 straight after the
  // sign-in and works a moment later, so a server error gets two more tries.
  let out;
  for (let attempt = 0; ; attempt++) {
    try {
      out = await call(`/social-media-posting/oauth/${locationId}/${platform}/accounts/${encodeURIComponent(accountId)}`);
      break;
    } catch (e) {
      if (e.body) console.warn(`[connect] ${platform} accounts try ${attempt + 1}: ${e.status} ${e.body.replace(/\s+/g, " ")}`);
      if (!(e.status >= 500) || attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
  const r = (out && out.results) || {};
  if (r.error && r.error.code) throw new Error(`${platform} refused the connection (${r.error.code}).`);
  // GHL names these lists differently per platform, and some send more than
  // one: LinkedIn returns `pages` (company pages, often empty) AND `profile`
  // (the person). Taking only the first list made a personal LinkedIn look
  // like it had nowhere to post. Read every list, and a lone object too.
  const KEYS = { pages: "page", profile: "profile", profiles: "profile", accounts: null, channels: null,
    boards: null, locations: "location", groups: "group", businesses: "business" };
  const raw = [];
  Object.keys(KEYS).forEach((k) => {
    const v = r[k];
    const list = Array.isArray(v) ? v : v && typeof v === "object" && v.id ? [v] : [];
    list.forEach((p) => raw.push(Object.assign({ _kind: KEYS[k] }, p)));
  });
  // An empty answer is the one we can't diagnose from the customer's side,
  // so log the SHAPE GHL sent (key names and counts, never tokens or names).
  if (!raw.length) {
    const shape = Object.keys(r).map((k) => `${k}:${Array.isArray(r[k]) ? "list(" + r[k].length + ")" : typeof r[k]}`).join(", ");
    console.warn(`[connect] ${platform} accounts came back empty: { ${shape || "no results"} }`);
  }
  const seen = new Set();
  return raw.filter((p) => p && p.id && !seen.has(p.id) && seen.add(p.id)).map((p) => ({
    id: p.id,
    name: p.name || p.username || p.displayName || "Account",
    avatar: p.avatar || p.picture || null,
    alreadyConnected: !!p.isConnected,
    type: p.type || p._kind || null,
    // LinkedIn identifies a profile or company page by its urn, and the
    // attach call refuses without it ("urn should not be empty").
    urn: typeof p.urn === "string" ? p.urn : null,
  }));
}

/** Step 3. Attach the chosen page — after this it's genuinely live. */
async function oauthAttach(platform, accountId, page) {
  const { locationId } = config();
  const body = {
    type: page.type || (platform === "facebook" || platform === "instagram" ? "page" : "profile"),
    originId: page.id,
    name: page.name,
  };
  if (page.avatar) body.avatar = page.avatar;
  if (typeof page.urn === "string" && page.urn) body.urn = page.urn.slice(0, 200);

  // Snapshot first. On a shared location the only reliable way to know which
  // account is this customer's is to see which one wasn't there before.
  let before = [];
  try { before = (await listAllAccounts()).map((a) => a.id); } catch { /* the attach is still worth trying */ }

  await call(`/social-media-posting/oauth/${locationId}/${platform}/accounts/${encodeURIComponent(accountId)}`, {
    method: "POST",
    body,
  });

  const seen = new Set(before);
  const fresh = (await listAllAccounts()).filter((a) => !seen.has(a.id));
  claim(fresh.map((a) => a.id));
  // The page picked in step 2 carries its own picture and name. Keep them
  // against the new account ids in case GHL's account list leaves them out.
  if (fresh.length) {
    const faces = store.getCol("account-faces", {});
    fresh.forEach((a) => { faces[a.id] = { avatar: page.avatar || null, name: page.name || null }; });
    store.saveCol("account-faces", faces);
  }

  // Nothing new, and we don't already own a matching one: that page is
  // attached to HarperLinks under somebody else. Say so instead of quietly
  // handing over an account that isn't theirs.
  if (!fresh.length && !matchAccounts(await listAccounts(), platform).length) {
    return {
      ok: false,
      connected: false,
      reason: `That ${OAUTH_PLATFORMS[platform].label} page is already connected to HarperLinks under another business. Get in touch and we'll move it across.`,
      accounts: await listAccounts(),
    };
  }

  // Re-read from GHL so what we report is what GHL actually holds, not what
  // we hoped the POST did.
  const accounts = await listAccounts();
  // Only call it connected if GHL now lists an account for that platform.
  // Trusting the POST's own 200 would let a silently-dropped attach show a
  // green light on a dead connection.
  const live = matchAccounts(accounts, platform).length > 0;
  store.logActivity("integration", live
    ? `${OAUTH_PLATFORMS[platform].label} connected — ${page.name}`
    : `${OAUTH_PLATFORMS[platform].label} authorised but didn't attach — ${page.name}`);
  return { ok: true, connected: live, accounts };
}

/** Disconnect a connected account. */
async function removeAccount(id) {
  const { locationId } = config();
  // The id arrives from the browser. On a shared location an unchecked id is
  // a button that disconnects another customer's Instagram.
  if (!owns(id)) throw new Error("That account isn't connected to this business.");
  await call(`/social-media-posting/${locationId}/accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
  release(id);
  const accounts = await listAccounts();
  store.logActivity("integration", "A social account was disconnected");
  return accounts;
}

/** Connection check for the Integrations page. */
async function health() {
  if (!isConfigured()) return { connected: false, reason: "No token or location id set." };
  try {
    const accounts = await listAccounts();
    return { connected: true, accounts };
  } catch (e) {
    return { connected: false, reason: e.message };
  }
}

// ---- what this token is actually allowed to do ------------------------------
//
// A HighLevel Private Integration token carries a fixed set of scopes, chosen
// when it was created. Ours could list the accounts already connected and
// nothing else — so Connections offered eight Connect buttons, the customer
// signed into Instagram, authorised, and only THEN did step 2 of the OAuth
// come back "401: The token is not authorized for this scope". They had done
// everything right and got a raw API error for it.
//
// Listing and connecting are different scopes, so "the engine is up" was never
// the same question as "a customer can connect something". This asks the
// second one, by making the call that was failing and reading which kind of no
// comes back: a scope refusal is a 401 carrying that exact message, while a
// bad account id gets past the permission layer and fails differently.
const SCOPE_REFUSED = /not authorized for this scope/i;
const CAP_TTL_MS = 5 * 60 * 1000;
let capCache = null;

async function capabilities(opts = {}) {
  if (!opts.fresh && capCache && Date.now() - capCache.at < CAP_TTL_MS) return capCache.value;

  const value = { canList: false, canConnect: false, missingScopes: [], reason: null };
  if (!isConfigured()) {
    value.reason = "No token or location id set.";
  } else {
    try {
      await listAllAccounts();
      value.canList = true;
    } catch (e) {
      if (SCOPE_REFUSED.test(e.message)) value.missingScopes.push("socialplanner/account.readonly");
      value.reason = e.message;
    }

    const { locationId } = config();
    try {
      // A deliberately impossible account id: this asks the permission layer a
      // question, it does not ask for data. Anything that is not a scope
      // refusal means the scope is there.
      await call(`/social-media-posting/oauth/${locationId}/facebook/accounts/hl-capability-probe`);
      value.canConnect = true;
    } catch (e) {
      if (SCOPE_REFUSED.test(e.message)) {
        value.missingScopes.push("socialplanner/oauth.readonly", "socialplanner/oauth.write");
        value.reason = "The publishing engine's token can't complete a connection.";
      } else {
        value.canConnect = true;   // it refused the fake id, not the permission
      }
    }
  }

  capCache = { at: Date.now(), value };
  return value;
}

/** Say it the way a customer should hear it, not the way an API said it. */
function friendlyError(message) {
  if (/during get accounts/i.test(String(message || ""))) {
    return "LinkedIn signed you in, but our publishing engine couldn't read your profile back. Give it a minute and press Connect again.";
  }
  if (SCOPE_REFUSED.test(String(message || ""))) {
    return "We can't finish connecting that yet — it's a permission on our publishing engine, not anything you've done. We're on it.";
  }
  return String(message || "That didn't work.").replace(/^GHL \d+:\s*/, "");
}

// For the admin's fast-connect button only — never sent to customers.
function connectInfo() {
  const { locationId } = config();
  return { locationId };
}

/** True when this account is riding on HarperLinks' shared location. */
function isShared() {
  return !!config().shared;
}

module.exports = {
  findPicture,
  isConfigured, saveConfig, listAccounts, listAllAccounts, owns, linkedPlatforms, publishPost, health, connectInfo,
  oauthPlatforms, oauthStart, oauthAccounts, oauthAttach, removeAccount,
  capabilities, friendlyError, isShared,
  // for sibling integrations that speak to the same location (src/inbox.js)
  apiCall: call, locationId: () => config().locationId, SCOPE_REFUSED,
};
