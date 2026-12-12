// Social results: followers, views, likes, comments and posts, from the
// accounts connected in GoHighLevel's Social Planner.
//
// Two GHL endpoints:
//   POST /social-media-posting/statistics          account totals + day-by-day,
//        per platform (scope socialplanner/statistics.readonly)
//   POST /social-media-posting/:loc/posts/list      published posts; each carries
//        `insights` (likes/comments/shares) once GHL has synced them, for
//        Facebook, Instagram, LinkedIn and YouTube (scope socialplanner/post.readonly)
//
// Never a made-up number: a figure GHL doesn't give stays null and the page
// shows a dash. A token missing a scope is reported (needsScope) so the page
// can say exactly what to switch on, instead of failing.

const ghl = require("./ghl");
const store = require("./store");
const tenant = require("./tenant");

const TTL_MS = 10 * 60 * 1000;
const cache = new Map();

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function range(days, back) {
  const end = new Date(Date.now() - back * days * 864e5);
  const start = new Date(end.getTime() - days * 864e5);
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

function scopeMissing(e) {
  return e && (e.status === 401 || e.status === 403 || ghl.SCOPE_REFUSED.test(e.message || ""));
}

/* GHL's statistics answer → totals, change vs the period before, per platform. */
function shapeStats(r) {
  const res = (r && r.results) || {};
  const t = res.totals || {};
  const pt = res.platformTotals || {};
  const br = res.breakdowns || {};
  const names = new Set([
    ...Object.keys(pt.impressions || {}), ...Object.keys(pt.followers || {}), ...Object.keys(pt.likes || {}),
    ...Object.keys((br.posts && br.posts.platforms) || {}), ...Object.keys(br.engagement || {}),
  ]);
  const lastNonZero = (s) => { for (let i = (s || []).length - 1; i >= 0; i--) if (s[i]) return s[i]; return 0; };
  const platforms = [...names].sort().map((p) => {
    const imp = (pt.impressions || {})[p] || {}, fol = (pt.followers || {})[p] || {}, lik = (pt.likes || {})[p] || {};
    const eng = (br.engagement || {})[p] || {};
    const posts = ((br.posts && br.posts.platforms) || {})[p] || {};
    return {
      platform: p,
      // followers is a running count: the latest day, not a sum of days
      followers: num(fol.series && fol.series.length ? lastNonZero(fol.series) || fol.total : fol.total),
      views: num(imp.total),
      likes: num(lik.total != null ? lik.total : eng.likes),
      comments: num(eng.comments),
      shares: num(eng.shares),
      posts: num(posts.value),
      viewsChange: num(((br.impressions && br.impressions.platforms) || {})[p] && br.impressions.platforms[p].change),
      series: { views: imp.series || [], followers: fol.series || [], likes: lik.series || [] },
    };
  });
  const perf = res.postPerformance || {};
  return {
    labels: res.dayRange || [],
    totals: {
      followers: num(t.followers),
      views: num(t.impressions),
      likes: num(t.likes),
      comments: num(t.comments),
      posts: num(t.posts),
    },
    change: {
      views: num(br.impressions && br.impressions.totalChange),
      posts: num(br.posts && br.posts.totalChange),
      reach: num(br.reach && br.reach.totalChange),
    },
    series: { views: perf.impressions || [], likes: perf.likes || [], comments: perf.comments || [] },
    platforms,
  };
}

/* One GHL post → a row. Field names vary by platform; take what's there. */
function shapePost(p, platformOf) {
  const ins = p.insights || null;
  const media = (p.media || [])[0] || {};
  const acct = (p.accountIds || [])[0] || p.accountId;
  return {
    id: p._id || p.id,
    platform: p.platform || platformOf[acct] || null,
    caption: String(p.summary || p.description || p.title || "").trim(),
    at: p.publishedAt || p.displayDate || p.scheduleDate || p.updatedAt || p.createdAt || null,
    thumb: media.thumbnail || (media.type && /image/.test(media.type) ? media.url : null) || null,
    video: media.type && /video/.test(media.type) ? media.url : null,
    link: p.previewLink || null,
    status: p.status || "published",
    views: ins ? num(ins.view != null ? ins.view : ins.views != null ? ins.views : ins.impressions) : null,
    likes: ins ? num(ins.like != null ? ins.like : ins.likes) : null,
    comments: ins ? num(ins.comment != null ? ins.comment : ins.comments) : null,
    shares: ins ? num(ins.share != null ? ins.share : ins.shares) : null,
  };
}

/* What this dashboard made itself: drafts can be edited in Studio; published
   ones are matched to GHL's rows by ghlPostId so a row knows its Studio post. */
function localPosts() {
  const all = store.getPosts().filter((p) => p.studio || p.isVideo);
  const media = (p) => (p.studio && p.studio.cover) || null;
  const row = (p) => ({
    id: p.id, studioId: p.studio ? p.id : null, ghlPostId: p.ghlPostId || null,
    platform: p.platform, caption: String(p.content || "").trim(), status: p.status,
    at: p.publishedAt || p.scheduledAt || p.createdAt, thumb: media(p), video: p.mediaFile || null,
    simulated: p.simulated !== false,
    views: null, likes: null, comments: null, shares: null,
  });
  return {
    drafts: all.filter((p) => (p.status === "draft" || p.status === "scheduled") && p.studio && !(p.studio.rendering)).map(row)
      .sort((a, b) => new Date(b.at) - new Date(a.at)),
    published: all.filter((p) => p.status === "published").map(row),
  };
}

async function fetchGhl(days) {
  const accounts = await ghl.listAccounts();
  const platformOf = Object.fromEntries(accounts.map((a) => [a.id, a.platform]));
  const out = { accounts: accounts.map((a) => ({ platform: a.platform, name: a.name, username: a.username || null, avatar: a.avatar || null })), needsScope: [] };
  if (!accounts.length) return out;
  const loc = ghl.locationId();
  // Statistics want GHL's profileId. Platforms it can't report on make the
  // whole call fail with "Invalid connected account ID", so on that error each
  // profile is tried alone and the call is made again with the ones it accepts.
  const statsFor = (ids) => ghl.apiCall(`/social-media-posting/statistics?locationId=${encodeURIComponent(loc)}`, {
    method: "POST",
    body: { profileIds: ids.slice(0, 100), currentRange: range(days, 0), prevRange: range(days, 1) },
  });
  const ids = [...new Set(accounts.map((a) => a.profileId || a.id).filter(Boolean))];
  try {
    let r;
    try { r = await statsFor(ids); }
    catch (e) {
      if (e.status !== 400 || ids.length < 2) throw e;
      const ok = [];
      for (const id of ids) { try { await statsFor([id]); ok.push(id); } catch (e2) { if (scopeMissing(e2)) throw e2; } }
      if (!ok.length) throw e;
      console.warn(`[social-stats] statistics: ${ids.length - ok.length} of ${ids.length} profiles not supported, showing the rest`);
      r = await statsFor(ok);
    }
    out.stats = shapeStats(r);
  } catch (e) {
    if (scopeMissing(e)) { out.needsScope.push("socialplanner/statistics.readonly"); console.warn(`[social-stats] statistics refused: ${e.status} ${String(e.message).slice(0, 160)}`); }
    else console.warn(`[social-stats] statistics: ${e.message}`);
  }
  try {
    const r = await ghl.apiCall(`/social-media-posting/${loc}/posts/list`, {
      method: "POST",
      body: { type: "published", accounts: accounts.map((a) => a.id).join(","), skip: "0", limit: "50",
        fromDate: new Date(Date.now() - Math.max(days, 90) * 864e5).toISOString(), toDate: new Date().toISOString(), includeUsers: "false" },
    });
    out.posts = ((r && r.results && r.results.posts) || []).map((p) => shapePost(p, platformOf));
  } catch (e) {
    if (scopeMissing(e)) { out.needsScope.push("socialplanner/post.readonly"); console.warn(`[social-stats] posts refused: ${e.status} ${String(e.message).slice(0, 160)}`); }
    else console.warn(`[social-stats] posts: ${e.message}`);
  }
  return out;
}

/** Everything the Results views need for the last `days` days. */
async function get(days) {
  days = [7, 30, 90, 365].includes(Number(days)) ? Number(days) : 30;
  const local = localPosts();
  const base = { days, connected: false, needsScope: [], accounts: [], totals: null, change: {}, labels: [], series: {}, platforms: [], drafts: local.drafts };

  // Local demo account only (src/demo.js): made-up numbers to test the pages with.
  const demo = require("./demo");
  if (demo.on()) {
    const s = demo.socialStats(days);
    return Object.assign(base, { connected: true, accounts: s.platforms.map((p) => ({ platform: p.platform, name: "Demo " + p.platform })), totals: s.totals, change: s.change, labels: s.labels, series: s.series, platforms: s.platforms, posts: demo.socialPosts(days) });
  }

  let remote = null;
  if (ghl.isConfigured()) {
    const key = `${tenant.current()}:${days}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) remote = hit.data;
    else {
      try {
        remote = await fetchGhl(days);
        cache.set(key, { at: Date.now(), data: remote });
      } catch (e) {
        console.warn(`[social-stats] ${e.message}`);
      }
    }
  }

  // posts: GHL's published list (with insights), each tied back to the Studio
  // post that made it; anything published here that GHL doesn't list yet too.
  const byGhl = new Map(local.published.filter((p) => p.ghlPostId).map((p) => [p.ghlPostId, p]));
  let posts = ((remote && remote.posts) || []).map((r) => {
    const mine = byGhl.get(r.id);
    if (mine) byGhl.delete(r.id);
    return Object.assign({}, r, { studioId: mine ? mine.studioId : null, thumb: r.thumb || (mine && mine.thumb) || null, video: r.video || (mine && mine.video) || null });
  });
  const listed = new Set(posts.map((p) => p.id));
  posts = posts.concat(local.published.filter((p) => !listed.has(p.ghlPostId) && (!remote || !remote.posts || !p.ghlPostId)));
  posts.sort((a, b) => new Date(b.at || 0) - new Date(a.at || 0));

  if (!remote) return Object.assign(base, { posts });
  const s = remote.stats || {};
  return Object.assign(base, {
    connected: remote.accounts.length > 0,
    accounts: remote.accounts,
    needsScope: remote.needsScope,
    totals: s.totals || null,
    change: s.change || {},
    labels: s.labels || [],
    series: s.series || {},
    platforms: s.platforms || [],
    posts,
  });
}

module.exports = { get, _shapeStats: shapeStats, _shapePost: shapePost };
