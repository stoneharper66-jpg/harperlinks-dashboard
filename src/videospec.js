// VideoSpec: what Sage writes for a house-style ("Signature") video, and the
// gate it has to pass before anything renders.
//
// Sage never writes animation code. It fills the BeatMorph template
// (video/src/beatmorph) by returning JSON, and this file checks every field:
// exact counts, character limits (that's how "no cut-off words" is
// guaranteed, so over-long text is sent back for a rewrite, never silently
// trimmed), no "coming soon", and stat scenes only with a number that is
// really in the business's own data. The brand (name, colour, logo, website)
// is filled in here from the profile, not by the model.

const store = require("./store");
const budget = require("./budget");

const LIMITS = {
  kicker: 28, title: 10, line: 26, chip: 12, badge: 14,
  headLine: 16, panelTitle: 20, done: 14,
  row: [22, 30, 8], msg: 70, label: 26, pre: 2, suf: 5,
  endHead: 18, endSub: 40, cta: 16, endDone: 26, url: 40,
};

const BANNED = /coming\s+soon/i;
// Emoji and pictographs read as cheap in this style; ✓ is the one mark the template uses.
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;

/** The post fields that travel with a spec (caption etc.), cleaned. */
function postFields(raw, idea) {
  const p = (raw && raw.post) || {};
  return {
    title: String(p.title || "").trim().slice(0, 60) || String(idea || "Signature video").slice(0, 60),
    caption: String(p.caption || "").trim().slice(0, 2000),
    hashtags: (Array.isArray(p.hashtags) ? p.hashtags : []).map((h) => String(h).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 8),
  };
}

/** Every number that appears in the text the model was given. */
function factsFrom(...texts) {
  const out = new Set();
  texts.join(" ").replace(/\d[\d,]*(?:\.\d+)?/g, (m) => { const n = Number(m.replace(/,/g, "")); if (Number.isFinite(n)) out.add(n); return m; });
  return out;
}

function hexOk(c) { return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c); }

/**
 * Check a spec the model wrote. Returns { ok, spec, errors } where spec has the
 * brand filled in and harmless normalising done (kicker upper-cased, strings
 * trimmed). Errors are plain sentences the model can act on.
 */
function validate(raw, { brand, facts } = {}) {
  const errors = [];
  const s = (v) => (typeof v === "string" ? v.trim() : "");
  const need = (path, v, max) => {
    const t = s(v);
    if (!t) errors.push(`${path} is missing.`);
    else if (t.length > max) errors.push(`${path} is ${t.length} characters ("${t}"); the limit is ${max}. Rewrite it shorter, don't cut it.`);
    if (t && BANNED.test(t)) errors.push(`${path} says "coming soon". The business is open now; never say coming soon.`);
    if (t && EMOJI.test(t.replace(/\u2713/g, ""))) errors.push(`${path} has an emoji. No emojis.`);
    return t;
  };
  const headline = (path, v) => {
    const t = s(v).replace(/\\n/g, "\n");
    const lines = t.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!lines.length) { errors.push(`${path} is missing.`); return ""; }
    if (lines.length > 2) errors.push(`${path} has ${lines.length} lines; use 2 short lines.`);
    lines.forEach((l, i) => {
      if (l.length > LIMITS.headLine) errors.push(`${path} line ${i + 1} is ${l.length} characters ("${l}"); the limit is ${LIMITS.headLine} per line.`);
      if (BANNED.test(l)) errors.push(`${path} says "coming soon". Never say coming soon.`);
    });
    return lines.slice(0, 2).join("\n");
  };

  const r = raw && typeof raw === "object" ? raw : {};
  const c = r.cover || {};
  const cover = {
    kicker: need("cover.kicker", c.kicker, LIMITS.kicker).toUpperCase(),
    title: need("cover.title", c.title, LIMITS.title),
    line: need("cover.line", c.line, LIMITS.line),
    chips: [],
    badge: null,
  };
  if (!Array.isArray(c.chips) || c.chips.length !== 4) errors.push("cover.chips must be exactly 4 short chips.");
  else cover.chips = c.chips.map((x, i) => need(`cover.chips[${i}]`, x, LIMITS.chip));
  if (c.badge) cover.badge = need("cover.badge", c.badge, LIMITS.badge);

  const scenes = [];
  if (!Array.isArray(r.scenes) || r.scenes.length !== 3) errors.push("scenes must be exactly 3.");
  (Array.isArray(r.scenes) ? r.scenes.slice(0, 3) : []).forEach((sc, i) => {
    const p = `scenes[${i}]`;
    const t = sc && sc.type;
    if (t === "feed") {
      const rows = Array.isArray(sc.rows) ? sc.rows : [];
      if (rows.length !== 3) errors.push(`${p}.rows must be exactly 3 rows.`);
      const out = { type: "feed", headline: headline(`${p}.headline`, sc.headline), title: need(`${p}.title`, sc.title, LIMITS.panelTitle), rows: [] };
      if (sc.done) out.done = need(`${p}.done`, sc.done, LIMITS.done);
      out.rows = rows.slice(0, 3).map((row, j) => {
        if (!Array.isArray(row) || row.length !== 3) { errors.push(`${p}.rows[${j}] must be [title, detail, short tag].`); return ["", "", ""]; }
        return row.map((v, k) => need(`${p}.rows[${j}][${k}]`, v, LIMITS.row[k]));
      });
      scenes.push(out);
    } else if (t === "chat") {
      const msgs = Array.isArray(sc.msgs) ? sc.msgs : [];
      if (msgs.length !== 3) errors.push(`${p}.msgs must be exactly 3 messages.`);
      scenes.push({
        type: "chat", headline: headline(`${p}.headline`, sc.headline), title: need(`${p}.title`, sc.title, LIMITS.panelTitle),
        msgs: msgs.slice(0, 3).map((m, j) => {
          if (!Array.isArray(m) || m.length !== 2) { errors.push(`${p}.msgs[${j}] must be [fromBusiness, text].`); return [false, ""]; }
          return [!!m[0], need(`${p}.msgs[${j}] text`, m[1], LIMITS.msg)];
        }),
      });
    } else if (t === "stat") {
      const value = Number(sc.value);
      if (!Number.isFinite(value) || value < 0) errors.push(`${p}.value must be a number.`);
      else if (!facts || !facts.has(value)) errors.push(`${p}.value ${value} isn't in the business's data. Stat scenes may only use a number you were given; use a feed or chat scene instead.`);
      const out = { type: "stat", headline: headline(`${p}.headline`, sc.headline), value, label: need(`${p}.label`, sc.label, LIMITS.label), trend: sc.trend === "up" ? "up" : null, source: "customer-data" };
      if (sc.pre) out.pre = need(`${p}.pre`, sc.pre, LIMITS.pre);
      if (sc.suf) out.suf = need(`${p}.suf`, sc.suf, LIMITS.suf);
      scenes.push(out);
    } else {
      errors.push(`${p}.type must be "feed", "chat" or "stat".`);
    }
  });

  const e = r.end || {};
  const end = {
    headline: need("end.headline", e.headline || "Available now.", LIMITS.endHead),
    sub: need("end.sub", e.sub, LIMITS.endSub),
    cta: need("end.cta", e.cta, LIMITS.cta),
    done: need("end.done", e.done, LIMITS.endDone),
    url: need("end.url", (brand && brand.url) || e.url, LIMITS.url),
  };

  const b = brand || {};
  const spec = {
    template: "beat-morph",
    brand: { name: String(b.name || "").slice(0, 40) || "Your business", color: hexOk(b.color) ? b.color : "#2F6BF2", logo: b.logo || null },
    audio: { mode: "sfx" },
    cover, scenes, end,
  };
  return { ok: errors.length === 0, spec, errors };
}

// ---- writing ---------------------------------------------------------------

const PROMPT = (business) => `You create short promo videos for ${business || "a business"}, in the HarperLinks house style. You output ONLY a VideoSpec JSON object. A renderer turns it into a 16-second video; you never write code.

Style: smooth but fast, Apple-like. Every scene is a white shape that morphs into the next, on the beat. Copy is short, confident and concrete: no hype words, no emojis, no exclamation spam. Headlines are one short sentence broken over 2 lines with "\\n", ending in a full stop, second line lower-case unless it's a name: "Every call,\\nanswered." "Booked in,\\nsame day." "Upfront\\npricing." Australian spelling.

Shape (every limit is in characters and is checked; over the limit gets sent back):
{
  "post": { "title": "3-6 word name for this piece", "caption": "the post caption, 1-3 short sentences, no hashtags", "hashtags": ["3-6 tags without #"] },
  "cover": { "kicker": "≤28, e.g. SUBURB · WHAT THEY DO", "title": "≤10, the big word (often the business's short name)", "line": "≤26, one plain promise", "chips": ["4 chips, each ≤12"], "badge": "optional ≤14, e.g. Open now" },
  "scenes": [ exactly 3, any order, types can repeat:
    { "type": "feed", "headline": "≤16\\n≤16", "title": "≤20 list name", "done": "optional ≤14 pill shown when all rows tick, e.g. All done ✓", "rows": [["≤22 item", "≤30 detail", "≤8 tag"], 3 rows] },
    { "type": "chat", "headline": "≤16\\n≤16", "title": "≤20 e.g. Messages", "msgs": [[false, "customer, ≤70"], [true, "business reply, ≤70"], [false, "customer, ≤70"]] },
    { "type": "stat", "headline": "≤16\\n≤16", "value": number, "pre": "optional ≤2 e.g. $", "suf": "optional ≤5 e.g. %", "label": "≤26", "trend": "up" or null }
  ],
  "end": { "headline": "≤18, default Available now.", "sub": "≤40", "cta": "≤16 the business's real action: Book now, Get a quote, Shop the range", "done": "≤26 what happens after the click, e.g. You're booked in ✓" }
}

Truth:
- A stat scene may only use a number that appears in the business details or the idea. If there isn't one, use feed or chat scenes. Only set "trend": "up" if the data says it went up.
- Never invent reviews, results, prices, awards, opening hours or claims. Prices and offers only exactly as given.
- No customer's personal details (names, emails, phone numbers). Chat customers stay anonymous.
- Never say "coming soon" anywhere: the business is open now.
- Rows and chats should sound like this specific business: its real services, suburb and customers.
Captions on screen complement the post caption; don't repeat it word for word.

Return JSON only.`;

function brandFor(profile) {
  const p = profile || store.getProfile() || {};
  const b = p.brand || {};
  return {
    name: p.name || "",
    color: hexOk(b.color) ? b.color : "#2F6BF2",
    url: String(p.sourceUrl || "").replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "").slice(0, LIMITS.url) || null,
    logoUrl: b.logo || null,
  };
}

/* Nothing usable from the model: an honest spec from the profile alone (no stat scene). */
function fallbackSpec(idea, brand) {
  const p = store.getProfile() || {};
  const short = (t, n) => { t = String(t || "").trim(); if (t.length <= n) return t; const cut = t.slice(0, n + 1); const i = cut.lastIndexOf(" "); return (i > 3 ? cut.slice(0, i) : t.slice(0, n)).replace(/[,.;:\s]+$/, ""); };
  const svc = (p.services || []).map((x) => short(String(x).split(/[(,]/)[0], LIMITS.chip)).filter(Boolean);
  const name = brand.name || "Our team";
  const chips = svc.concat(["Friendly", "Local", "Fast", "Trusted"]).slice(0, 4);
  return {
    cover: { kicker: short(p.location || p.businessType || "Local and trusted", LIMITS.kicker), title: short(name.split(/\s+/)[0], LIMITS.title), line: short(p.tagline || "Here when you need us.", LIMITS.line), chips, badge: "Open now" },
    scenes: [
      { type: "feed", headline: "What we\ndo best.", title: "Services", rows: chips.slice(0, 3).map((c) => [short(c, 22), short(name, 30), ""]).map((r) => [r[0], r[1], "✓"]) },
      { type: "chat", headline: "Quick\nanswers.", title: "Messages", msgs: [[false, "Hi, are you taking new bookings?"], [true, "We are! When suits you best?"], [false, "Great, thank you."]] },
      { type: "feed", headline: "Easy to\nget started.", title: "How it works", rows: [["Get in touch", "Message or call us", "1"], ["We sort it", "Fast and friendly", "2"], ["All done", "Simple as that", "3"]] },
    ],
    end: { headline: "Available now.", sub: short(p.tagline || name, LIMITS.endSub), cta: "Get in touch", done: "We'll be in touch ✓" },
  };
}

function parseJson(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "").trim();
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t);
}

/**
 * Ask the model for a VideoSpec. Validates, sends the errors back for a
 * rewrite (twice at most), then falls back to a plain honest spec.
 * `ask` is the request (an idea, or a change on top of `current`).
 */
async function write({ ask, details, current, idea }) {
  const profile = store.getProfile() || {};
  const brand = brandFor(profile);
  let logo = null;
  try { const l = await require("./media").brandLogo(brand.logoUrl); logo = l && l.href; } catch { /* monogram instead */ }
  const fullBrand = { name: brand.name, color: brand.color, logo, url: brand.url };
  const detailText = JSON.stringify(details || {});
  const facts = factsFrom(detailText, String(idea || ""), String(ask || ""));

  const fb = () => ({ spec: validate(fallbackSpec(idea, brand), { brand: fullBrand, facts }).spec, post: postFields({ post: { caption: String(idea || "").slice(0, 280) } }, idea), fallback: true });
  if (!process.env.ANTHROPIC_API_KEY) return fb();

  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic();
  const MODEL = require("./models").DEFAULT_ID;
  const messages = [{
    role: "user",
    content: `Business details:\n${detailText}\n\n${current ? `Current video spec:\n${JSON.stringify(current)}\n\n` : ""}${ask}`,
  }];
  for (let attempt = 0; attempt < 3; attempt++) {
    const resp = await client.messages.create(Object.assign({
      model: MODEL, max_tokens: 3000, system: PROMPT(brand.name), messages,
    }, require("./models").effortParam(MODEL, "low")));
    budget.record("claude.message", 1, "writing a Signature video");
    const text = resp.content.filter((x) => x.type === "text").map((x) => x.text).join("");
    let raw = null;
    try { raw = parseJson(text); } catch { /* treated as a failed attempt */ }
    if (raw) {
      const v = validate(raw, { brand: fullBrand, facts });
      if (v.ok) return { spec: v.spec, post: postFields(raw, idea), attempts: attempt + 1 };
      messages.push({ role: "assistant", content: text }, { role: "user", content: `That spec failed the checks:\n- ${v.errors.slice(0, 12).join("\n- ")}\nReturn the whole corrected JSON.` });
    } else {
      messages.push({ role: "assistant", content: text || "(empty)" }, { role: "user", content: "That wasn't valid JSON. Return only the JSON object." });
    }
  }
  return fb();
}

module.exports = { validate, write, postFields, factsFrom, fallbackSpec, brandFor, LIMITS, PROMPT };
