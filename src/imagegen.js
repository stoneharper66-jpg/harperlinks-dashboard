// Real AI photographs for posts.
//
// Claude doesn't generate images, so this calls out to an image provider. It
// is OFF until a key is set, and everything degrades gracefully without it:
// the planner falls back to the business's own photos, then to branded cards.
//
// Turn it on with two variables:
//   IMAGEGEN_PROVIDER=openai | stability
//   IMAGEGEN_KEY=<the provider's key>
//
// Costs real money per image, so it's metered against the same monthly budget
// as everything else and refuses rather than overspends.

const fs = require("fs");
const path = require("path");
const store = require("./store");
const budget = require("./budget");

const PROVIDER = String(process.env.IMAGEGEN_PROVIDER || "").toLowerCase();
const KEY = process.env.IMAGEGEN_KEY || "";
const TIMEOUT_MS = 60000;

function configured() {
  return !!(KEY && (PROVIDER === "openai" || PROVIDER === "stability"));
}

function mediaDir() {
  const dir = path.join(store.accountDir(), "media");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

// A photo brief, not an advert. Text rendered into images always comes out
// mangled, and a stock-looking composite reads as fake — so we ask for neither.
function brief(prompt, profile) {
  const place = profile && profile.location ? ` in ${profile.location}` : "";
  return `Editorial photograph for a business${place}. ${prompt}. ` +
    `Natural light, realistic, shallow depth of field, authentic and unposed. ` +
    `No text, no logos, no watermarks, no collage, no borders.`;
}

async function callOpenAI(prompt, size) {
  const res = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    // medium quality: about 6c a picture, which is what the budget assumes
    body: JSON.stringify({ model: process.env.IMAGEGEN_MODEL || "gpt-image-2", prompt, size, n: 1, quality: "medium" }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    let why = ""; try { const e = await res.json(); why = e && e.error && e.error.message ? ": " + e.error.message : ""; } catch {}
    throw new Error(`image provider said ${res.status}${why}`);
  }
  const j = await res.json();
  const b64 = j.data && j.data[0] && j.data[0].b64_json;
  if (!b64) throw new Error("image provider returned nothing usable");
  return Buffer.from(b64, "base64");
}

async function callStability(prompt, size) {
  const [w, h] = size.split("x").map(Number);
  const form = new FormData();
  form.append("prompt", prompt);
  form.append("output_format", "png");
  form.append("aspect_ratio", w === h ? "1:1" : "16:9");
  const res = await fetch("https://api.stability.ai/v2beta/stable-image/generate/core", {
    method: "POST",
    headers: { Authorization: `Bearer ${KEY}`, Accept: "image/*" },
    body: form,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`image provider said ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Generate one photo. Returns the saved filename, or null if generation is
 * off, over budget, or the provider failed — callers fall back, never crash.
 */
async function generate(prompt, profile, opts = {}) {
  if (!configured()) return null;
  if (!budget.canSpend("image.generate", 1).ok) {
    store.logActivity("system", "Skipped generating a photo — monthly AI budget reached");
    return null;
  }
  const size = opts.format === "wide" ? "1536x1024" : opts.format === "story" ? "1024x1536" : "1024x1024";
  let buf;
  try {
    buf = PROVIDER === "openai"
      ? await callOpenAI(brief(prompt, profile), size)
      : await callStability(brief(prompt, profile), size);
  } catch (e) {
    store.logActivity("system", `Couldn't generate a photo — ${e.message}`);
    if (opts.throwOnError) throw new Error(`The picture service didn't make it (${e.message}).`);
    return null;
  }
  // Served publicly by name, so a random tail makes it unguessable (store.newId
  // alone is a timestamp + counter).
  const name = `${store.newId("img")}${require("crypto").randomBytes(6).toString("hex")}.png`;
  fs.writeFileSync(path.join(mediaDir(), name), buf);
  budget.record("image.generate", 1, "AI photo for a post");
  return name;
}

/* ---- "both": an AI picture with Apple-style type laid over it ----------
   The words are drawn as shapes from the bundled Inter font (src/motion.js),
   never by the picture service — AI-written text in images comes out
   garbled. A soft dark fade at the bottom keeps them readable on any photo. */
async function overlay(file, { headline, sub }) {
  const sharp = require("sharp");
  const motion = require("./motion");
  const p = path.join(mediaDir(), file);
  const meta = await sharp(p).metadata();
  const W = meta.width, H = meta.height, m = Math.min(W, H);
  const maxW = W * 0.84;
  function lines(text, weight, size, maxLines) {
    let s = size;
    for (let k = 0; k < 10; k++) {
      const words = String(text).trim().split(/\s+/);
      const space = motion.shape(" ", weight, s, -0.02).w;
      const out = []; let cur = [], cw = 0;
      words.forEach((w) => {
        const sh = motion.shape(w, weight, s, -0.02);
        const add = (cur.length ? space : 0) + sh.w;
        if (cur.length && cw + add > maxW) { out.push({ cur, cw }); cur = [sh]; cw = sh.w; } else { cur.push(sh); cw += add; }
      });
      if (cur.length) out.push({ cur, cw });
      if (out.length <= maxLines) return { rows: out, size: s, space };
      s *= 0.9;
    }
    return null;
  }
  const head = headline ? lines(headline, 700, m * 0.085, 3) : null;
  const subL = sub ? lines(sub, 500, m * 0.04, 2) : null;
  if (!head && !subL) return;
  let paths = "";
  let y = H - m * 0.07;
  const draw = (blk, fill, lh) => {
    for (let i = blk.rows.length - 1; i >= 0; i--) {
      let x = (W - blk.rows[i].cw) / 2;
      blk.rows[i].cur.forEach((sh) => { paths += `<path transform="translate(${x.toFixed(1)},${y.toFixed(1)})" d="${sh.d}" fill="${fill}"/>`; x += sh.w + blk.space; });
      y -= blk.size * lh;
    }
  };
  if (subL) { draw(subL, "rgba(255,255,255,.82)", 1.3); y -= m * 0.02; }
  if (head) draw(head, "#FFFFFF", 1.06);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".45" stop-color="#000" stop-opacity=".55"/><stop offset="1" stop-color="#000" stop-opacity=".82"/></linearGradient></defs>
    <rect x="0" y="${Math.max(0, y - m * 0.22)}" width="${W}" height="${H}" fill="url(#s)"/>${paths}</svg>`;
  const out = await sharp(p).composite([{ input: Buffer.from(svg) }]).png().toBuffer();
  fs.writeFileSync(p, out);
}

/**
 * An AI picture for the Social page, optionally with a headline laid over
 * it, recorded in the media library like every other image. Throws with a
 * plain reason when it can't (switched off, over budget, provider failed).
 */
async function photo({ prompt, format, headline, sub }) {
  if (!String(prompt || "").trim()) throw new Error("Describe the picture you want.");
  if (!configured()) throw new Error("AI pictures aren't switched on yet. Ask HarperLinks to turn them on.");
  if (!budget.canSpend("image.generate", 1).ok) throw new Error("This month's AI budget is used up, so no new pictures until it resets.");
  const fmt = ["square", "story", "wide"].includes(format) ? format : "square";
  const file = await generate(String(prompt).slice(0, 900), store.getProfile(), { format: fmt, throwOnError: true });
  if (!file) throw new Error("The picture service didn't return a picture.");
  if (headline || sub) await overlay(file, { headline: String(headline || "").slice(0, 120), sub: String(sub || "").slice(0, 160) });
  const meta = await require("sharp")(path.join(mediaDir(), file)).metadata();
  const entry = {
    id: file.replace(/\.png$/, ""), type: "image", file, kind: "ai-photo",
    headline: String(headline || prompt).trim().slice(0, 120), prompt: String(prompt).slice(0, 300),
    format: fmt, w: meta.width, h: meta.height, createdAt: new Date().toISOString(),
  };
  const lib = store.getCol("media", []);
  lib.push(entry);
  while (lib.length > 200) lib.shift();
  store.saveCol("media", lib);
  store.logActivity("media", `Made an AI picture — "${entry.headline}"`, entry.id);
  return entry;
}

module.exports = { configured, generate, photo, overlay, PROVIDER };
