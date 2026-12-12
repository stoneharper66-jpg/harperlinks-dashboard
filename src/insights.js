// What's working, what isn't, and who else is out there.
//
// The honesty rule shapes everything here: we only ever analyse numbers we
// actually have. Until a customer's platforms are connected and engagement
// flows back, the insights say so plainly instead of inventing a chart.
// What we CAN always do is analyse the mix (platforms, post types, timing),
// and read competitors' websites with the same crawler that read the
// customer's own site.

const store = require("./store");
const budget = require("./budget");

const HAS_KEY = !!process.env.ANTHROPIC_API_KEY;
const MODEL = require("./models").LIGHT_ID; // spend tier, see src/models.js

// ---- performance ------------------------------------------------------------

function score(e) {
  if (!e) return null;
  // Weighted the way platforms weight them: a comment beats a like.
  return (e.likes || 0) + (e.comments || 0) * 3 + (e.shares || 0) * 5 + (e.clicks || 0) * 2;
}

/**
 * The learning loop. Groups published posts by kind / platform / hour and
 * ranks the groups by real engagement where it exists.
 */
function computeInsights() {
  const posts = store.getPosts();
  const published = posts.filter((p) => p.status === "published");
  const withData = published.filter((p) => score(p.engagement) !== null);

  const by = (key) => {
    const groups = {};
    withData.forEach((p) => {
      const k = key(p) || "other";
      (groups[k] = groups[k] || []).push(score(p.engagement));
    });
    return Object.entries(groups)
      .map(([k, arr]) => ({ key: k, posts: arr.length, avg: Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) }))
      .sort((a, b) => b.avg - a.avg);
  };

  const out = {
    posts: posts.length,
    published: published.length,
    withEngagement: withData.length,
    hasData: withData.length >= 3, // one lucky post is noise, not a lesson
    byKind: by((p) => p.kind),
    byPlatform: by((p) => p.platform),
    byHour: by((p) => { const h = new Date(p.publishedAt || p.scheduledAt || 0).getHours(); return h + ":00"; }),
    mix: {},
    recommendations: [],
  };

  // The content mix is always real — it's our own calendar.
  posts.filter((p) => p.status === "scheduled" || p.status === "draft").forEach((p) => {
    out.mix[p.kind || "post"] = (out.mix[p.kind || "post"] || 0) + 1;
  });

  if (out.hasData) {
    const topKind = out.byKind[0], topPlat = out.byPlatform[0], topHour = out.byHour[0];
    if (topKind) out.recommendations.push(`"${topKind.key}" posts are your best performers (avg score ${topKind.avg}) — lean the calendar toward them.`);
    if (topPlat) out.recommendations.push(`${topPlat.key} is where your audience actually responds — worth an extra slot a day there.`);
    if (topHour) out.recommendations.push(`Posts around ${topHour.key} do best — the planner should bias toward that window.`);
    const worst = out.byKind[out.byKind.length - 1];
    if (worst && out.byKind.length > 1 && worst.avg * 2 < topKind.avg) {
      out.recommendations.push(`"${worst.key}" posts land flat — swap most of them for "${topKind.key}".`);
    }
  } else {
    out.recommendations.push(
      published.length
        ? "No engagement numbers have come back yet, so there's nothing honest to rank. Once the platforms are connected and a week of posts has run, the winners show up here and the planner adapts to them."
        : "Nothing has published yet — the learning loop starts with the first real post."
    );
  }
  return out;
}

/** A compact prompt block so Sage and the planner write toward what works. */
/* The first week (Dec 12). Every teammate learns this business the same way:
   days 1-3 test on purpose, days 4-7 compare and lean in, then run on what
   works while still testing a little, so nobody ever stops learning or gets
   stuck repeating one thing. Day 1 = the day the account was activated. */
function startOf() {
  try {
    const id = require("./tenant").current();
    const u = require("./auth").getUsers().find((x) => x.accountId === id && x.role !== "admin");
    return Date.parse((u && (u.activatedAt || u.createdAt)) || 0) || null;
  } catch { return null; }
}
function learningDay(now = Date.now(), start = startOf()) {
  if (!start) return null;
  return Math.max(1, Math.floor((now - start) / 86400000) + 1);
}
function learningBlock(now, start) {
  const day = learningDay(now, start);
  if (!day) return "";
  const stage = day <= 3
    ? `TESTING (day ${day} of 7). You don't know this audience yet, so test on purpose: every batch mixes formats, hooks, lengths, posting times and platforms, one difference at a time, and each idea's title says what it is testing. Sage: make the first batch varied, not five of the same. Flynn, Riley, Harper: try a couple of styles of reply and follow-up. Tell the owner, once, that week one is for testing.`
    : day <= 7
    ? `LEARNING (day ${day} of 7). Compare what has run (see WHAT'S WORKING when it appears). Put about 70% of new work into what is winning and keep about 30% for new tests. When you find something real, save it with remember (category "business", e.g. "Short before/after videos get 3x the views of talking videos").`
    : `AUTOMATIC (day ${day}). Week one is done: run the business on what works, about 80% proven and 20% new tests so the results keep improving. Never post the same thing twice and never stop testing completely. If results drop for a week, go back to testing.`;
  return `HOW YOU LEARN THIS BUSINESS — ${stage}
  - Check search_memory for what the team already learned before you start, so nobody re-learns or contradicts it.
`;
}

function insightsBlock() {
  const i = computeInsights();
  const learn = learningBlock();
  if (!i.hasData) return learn;
  const lines = ["WHAT'S WORKING (from this account's real engagement numbers)"];
  if (i.byKind[0]) lines.push(`  - Best post type: ${i.byKind[0].key} (avg ${i.byKind[0].avg}); weakest: ${i.byKind[i.byKind.length - 1].key}`);
  if (i.byPlatform[0]) lines.push(`  - Strongest platform: ${i.byPlatform[0].key}`);
  if (i.byHour[0]) lines.push(`  - Best posting window: around ${i.byHour[0].key}`);
  lines.push("  Shape new content toward these. Don't mention the numbers in posts.");
  return learn + lines.join("\n") + "\n";
}

// ---- competitors --------------------------------------------------------------

/**
 * Read a competitor's website with the same crawler that read the customer's,
 * and have Claude compare the two honestly. Nothing is invented: if we can't
 * reach the site, we say so.
 */
async function researchCompetitor(url) {
  const ingest = require("./ingest");
  const clean = ingest.normalizeUrl(url);
  if (!clean) throw new Error("That doesn't look like a valid website address.");

  const site = await ingest.crawl(clean);
  if (!site.pages.length) throw new Error("Their site loaded but had no readable text.");

  const profile = store.getProfile();
  let analysis;
  if (HAS_KEY && budget.canSpend("claude.message", 1).ok) {
    const Anthropic = require("@anthropic-ai/sdk");
    const client = new Anthropic();
    const resp = await client.messages.create({
      model: MODEL,
      max_tokens: 1400,
      ...require("./models").effortParam(MODEL, "low"),
      system:
        "You compare a competitor's website against your client's business. Reply with ONLY JSON: " +
        '{ "name": string, "offer": string (what they sell, 1 sentence), "strengths": [max 4 short strings], ' +
        '"gaps": [max 3 short strings — things the CLIENT offers or could say that the competitor doesn\'t], ' +
        '"risks": [max 3 short strings — where this competitor could take customers from the CLIENT], ' +
        '"pricing": string or null (only if their site states prices; quote it plainly, else null), ' +
        '"audience": string (who they sell to, a few words), ' +
        '"takeaway": string (one plain-English sentence on how the client should respond) }. ' +
        "Write strengths, risks, gaps and takeaway speaking to the business owner as \"you\" and \"your\" (never \"the client\"). Base everything strictly on the two texts given. Never invent prices, reviews or claims.",
      messages: [{
        role: "user",
        content: `MY CLIENT:\n${JSON.stringify({ name: profile.name, services: profile.services, audience: profile.audience, location: profile.location })}\n\nCOMPETITOR SITE (${clean}):\n${site.text.slice(0, 12000)}`,
      }],
    });
    budget.record("claude.message", 1, "competitor research");
    try {
      const raw = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
      analysis = JSON.parse(raw.replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "").trim());
    } catch { /* fall through */ }
  }
  if (!analysis) {
    analysis = {
      name: site.pages[0].title.split(/[|–—-]/)[0].trim() || new URL(clean).hostname,
      offer: site.pages[0].metaDescription || site.pages[0].text.slice(0, 140),
      strengths: [], gaps: [], risks: [], pricing: null, audience: null,
      takeaway: null, analysed: false,
    };
  } else analysis.analysed = true;

  const record = Object.assign({ url: clean, pagesRead: site.pages.length, at: new Date().toISOString() }, analysis);
  const all = store.getCol("competitors").filter((c) => c.url !== clean);
  all.unshift(record);
  store.saveCol("competitors", all.slice(0, 12));
  store.logActivity("research", `Studied competitor ${record.name} (${site.pages.length} pages)`);
  return record;
}

function listCompetitors() {
  return store.getCol("competitors");
}

function removeCompetitor(url) {
  const all = store.getCol("competitors");
  store.saveCol("competitors", all.filter((c) => c.url !== url));
  return all.length !== store.getCol("competitors").length;
}

/**
 * Find competitors without being handed a URL. Claude proposes likely rivals
 * for this business type and area; we then CRAWL each candidate and throw away
 * any site that doesn't load or isn't really a competitor. Nothing reaches the
 * list unless its actual website was fetched and read — that's the guard
 * against made-up names.
 */
async function findCompetitors(max = 3) {
  const profile = store.getProfile();
  if (!profile.configured) throw new Error("Read the business's website first.");
  if (!HAS_KEY) throw new Error("Finding competitors needs the live AI.");
  if (!budget.canSpend("claude.message", 1).ok) throw new Error("Monthly AI budget reached.");

  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic();
  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 500,
    ...require("./models").effortParam(MODEL, "low"),
    system: 'List real businesses that compete with the client described. Reply ONLY a JSON array of up to 6 items: [{"name": string, "url": "https://their-real-website"}]. Only include businesses you are confident actually exist with that website. If you are not sure of any, return [].',
    messages: [{ role: "user", content: JSON.stringify({ businessType: profile.businessType, location: profile.location, services: profile.services, notTheirOwnSite: profile.sourceUrl }) }],
  });
  budget.record("claude.message", 1, "competitor hunt");
  let candidates = [];
  try {
    const raw = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
    candidates = JSON.parse(raw.replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "").trim());
  } catch { candidates = []; }

  const found = [];
  const own = new URL(profile.sourceUrl).hostname.replace(/^www\./, "");
  for (const c of candidates) {
    if (found.length >= max) break;
    if (!c || !c.url) continue;
    try {
      if (new URL(c.url).hostname.replace(/^www\./, "") === own) continue; // not themselves
      found.push(await researchCompetitor(c.url)); // crawls for real; throws if the site isn't there
    } catch { /* candidate didn't survive contact with reality — drop it silently */ }
  }
  return { suggested: candidates.length, verified: found };
}

module.exports = { learningDay, learningBlock, computeInsights, insightsBlock, researchCompetitor: (url) => require("./work").during("manager", "Studying a competitor", () => researchCompetitor(url)), listCompetitors, removeCompetitor, findCompetitors: (max) => require("./work").during("manager", "Finding competitors", () => findCompetitors(max)), score };
