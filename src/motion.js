// Motion-graphics videos: Apple-keynote-style typography in motion.
//
// Every frame is drawn as an SVG (text turned into vector shapes from the
// bundled Inter font, so it looks identical on every machine), rasterised by
// sharp and streamed straight into ffmpeg. No browser, no external service,
// no per-video cost beyond CPU.
//
// What a video is: a list of scenes. The AI writes them; this file decides
// how they move. All of the look lives in THEMES and the timing constants,
// so restyling to a new brief means editing those, not the renderer.
//
//   title  { text, sub }        big words rise in one by one, sub fades in
//   words  { text }             a single line, word by word, larger
//   stat   { value, label }     a number that counts up, label underneath
//   image  { file|upload, caption }  a photo in a rounded card, slow push-in
//   list   { items: [..] }      up to 4 short lines, staggered
//   end    { text, sub }        sign-off: business name + call to action

const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const sharp = require("sharp");
const ffmpegPath = require("ffmpeg-static");
/* Memory this process may still use, in MB: the container's limit when there
   is one (cgroup v2, then v1), else what the machine has free. */
function memBudgetMB() {
  for (const f of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      const v = Number(fs.readFileSync(f, "utf8").trim());
      if (v > 0 && v < 1e15) return Math.max(256, v / 1048576 - process.memoryUsage().rss / 1048576);
    } catch { /* not this one */ }
  }
  return require("os").freemem() / 1048576;
}
const opentype = require("opentype.js");

/* ---------------- fonts ---------------- */
const FONT_DIR = path.join(path.dirname(require.resolve("@fontsource/inter/package.json")), "files");
const fonts = {};
function font(weight) {
  if (!fonts[weight]) {
    const buf = fs.readFileSync(path.join(FONT_DIR, `inter-latin-${weight}-normal.woff`));
    fonts[weight] = opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
  }
  return fonts[weight];
}

// Glyph-by-glyph layout with kerning. (opentype.js's own shaper trips over
// one of Inter's contextual features, and we don't need ligatures here.)
function shape(str, weight, size, track) {
  const f = font(weight);
  const sc = size / f.unitsPerEm;
  let x = 0, prev = null, d = "";
  for (const ch of String(str)) {
    const g = f.charToGlyph(ch);
    if (!g || g.index === 0) continue;   // emoji and anything the font can't draw: skip, never a box
    if (prev) x += f.getKerningValue(prev, g) * sc;
    d += g.getPath(x, 0, size).toPathData(2);   // 1 decimal breaks some glyphs (the "a")
    x += g.advanceWidth * sc + (track || 0) * size;
    prev = g;
  }
  return { d, w: x };
}

// Words laid into centred lines no wider than maxW.
function layoutWords(text, weight, size, track, maxW, lineH) {
  const space = shape(" ", weight, size, track).w;
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).map((w) => ({ t: w, ...shape(w, weight, size, track) }));
  const lines = [];
  let cur = [], curW = 0;
  for (const w of words) {
    const add = (cur.length ? space : 0) + w.w;
    if (cur.length && curW + add > maxW) { lines.push({ words: cur, w: curW }); cur = [w]; curW = w.w; }
    else { cur.push(w); curW += add; }
  }
  if (cur.length) lines.push({ words: cur, w: curW });
  const out = [];
  const totalH = lines.length * lineH;
  lines.forEach((ln, li) => {
    let x = -ln.w / 2;
    ln.words.forEach((w) => { out.push({ d: w.d, x, y: li * lineH - totalH / 2 + size * 0.78, w: w.w }); x += w.w + space; });
  });
  return { words: out, h: totalH, lines: lines.length };
}

// Fit text: shrink the size until it takes no more than maxLines lines.
function fit(text, weight, size, track, maxW, maxLines, lh) {
  let s = size;
  for (let i = 0; i < 12; i++) {
    const l = layoutWords(text, weight, s, track, maxW, s * lh);
    if (l.lines <= maxLines) return { ...l, size: s };
    s *= 0.9;
  }
  return { ...layoutWords(text, weight, s, track, maxW, s * lh), size: s };
}

/* ---------------- look ---------------- */
// Placeholder Apple-ish look until the real style brief arrives.
const THEMES = {
  light: { bg: "#F5F5F7", glow: "#FFFFFF", text: "#1D1D1F", sub: "#6E6E73", accent: "#0071E3", card: "#FFFFFF" },
  dark:  { bg: "#000000", glow: "#1C1C1E", text: "#F5F5F7", sub: "#A1A1A6", accent: "#2997FF", card: "#1C1C1E" },
};
const FORMATS = {
  story: { w: 1080, h: 1920 },
  square: { w: 1080, h: 1080 },
  wide: { w: 1920, h: 1080 },
};
const FPS = 30;
const DUR = { title: 2.8, words: 2.4, stat: 2.6, image: 3.2, list: 3.2, end: 3.0 };
const OUT_S = 0.45;          // scene exit
const STAGGER = 0.075;       // between words

/* ---------------- easing ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const expoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const quartOut = (t) => 1 - Math.pow(1 - t, 4);
const cubicIn = (t) => t * t * t;
const clampN = (v) => Math.max(0, Math.min(1, v));
const inOutN = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
// progress of an animation that starts at `start` and lasts `len`, at time t
const prog = (t, start, len) => clamp((t - start) / len, 0, 1);

/* ---------------- drawing helpers ---------------- */
let filterId = 0;
function blurAttr(defs, px) {
  if (px < 0.4) return "";
  const id = `b${++filterId}`;
  defs.push(`<filter id="${id}" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="${px.toFixed(1)}"/></filter>`);
  return ` filter="url(#${id})"`;
}

// A block of words revealing one by one: rise, sharpen, fade in.
function wordsReveal(defs, layout, cx, cy, t, startAt, fill, rise) {
  let s = "";
  layout.words.forEach((w, i) => {
    const p = expoOut(prog(t, startAt + i * STAGGER, 0.9));
    if (p <= 0) return;
    const dy = (1 - p) * rise;
    const blur = (1 - p) * 14;
    s += `<g opacity="${p.toFixed(3)}"${blurAttr(defs, blur)} transform="translate(${(cx + w.x).toFixed(1)},${(cy + w.y + dy).toFixed(1)})"><path d="${w.d}" fill="${fill}"/></g>`;
  });
  return s;
}

function fadeIn(t, start, len) { return quartOut(prog(t, start, len)); }

/* ---------------- scenes ---------------- */
// Each scene builder gets (ctx) and returns a function (t, defs) => svg string
// for its own local time t (0 .. its duration).
function buildScene(sc, ctx) {
  const { W, H, theme, images } = ctx;
  // tall videos are watched on a phone held upright: type a touch bigger
  const m = Math.min(W, H) * (H > W ? 1.18 : 1);
  const maxW = W * 0.84;
  const type = DUR[sc.type] ? sc.type : "title";

  if (type === "title" || type === "words") {
    const big = type === "words" ? m * 0.13 : m * 0.105;
    const head = fit(sc.text, 700, big, -0.03, maxW, type === "words" ? 3 : 4, 1.08);
    const sub = sc.sub ? fit(sc.sub, 500, m * 0.042, -0.01, maxW * 0.9, 3, 1.3) : null;
    const gap = sub ? m * 0.06 : 0;
    const total = head.h + (sub ? gap + sub.h : 0);
    const headY = H / 2 - total / 2 + head.h / 2;
    const subY = headY + head.h / 2 + gap + (sub ? sub.h / 2 : 0);
    const subAt = 0.25 + head.words.length * STAGGER;
    return (t, defs) => {
      let s = wordsReveal(defs, head, W / 2, headY, t, 0.15, theme.text, m * 0.05);
      if (sub) {
        const p = fadeIn(t, subAt, 0.8);
        s += `<g opacity="${p.toFixed(3)}" transform="translate(${W / 2},${(subY + (1 - p) * m * 0.02).toFixed(1)})">` +
          sub.words.map((w) => `<path transform="translate(${w.x.toFixed(1)},${w.y.toFixed(1)})" d="${w.d}" fill="${theme.sub}"/>`).join("") + "</g>";
      }
      return s;
    };
  }

  if (type === "stat") {
    const raw = String(sc.value || "").trim();
    const mm = raw.match(/^([^\d-]*)(-?[\d,.]+)(.*)$/);
    const target = mm ? parseFloat(mm[2].replace(/,/g, "")) : NaN;
    const decimals = mm && mm[2].includes(".") ? mm[2].split(".")[1].length : 0;
    const label = sc.label ? fit(sc.label, 500, m * 0.045, -0.01, maxW, 2, 1.3) : null;
    const size = m * 0.24;
    return (t, defs) => {
      const p = expoOut(prog(t, 0.1, 1.4));
      let txt = raw;
      if (mm && isFinite(target)) {
        const v = target * p;
        txt = mm[1] + v.toLocaleString("en-AU", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) + mm[3];
      }
      const num = fit(txt, 700, size, -0.04, maxW, 1, 1);
      const w0 = num.words.length ? num.words : [];
      const scale = 0.92 + 0.08 * p;
      const o = fadeIn(t, 0.05, 0.5);
      const cy = H / 2 - (label ? m * 0.06 : 0);
      let s = `<g opacity="${o.toFixed(3)}"${blurAttr(defs, (1 - o) * 12)} transform="translate(${W / 2},${cy}) scale(${scale.toFixed(4)})">` +
        w0.map((w) => `<path transform="translate(${w.x.toFixed(1)},${w.y.toFixed(1)})" d="${w.d}" fill="${theme.accent}"/>`).join("") + "</g>";
      if (label) {
        const lp = fadeIn(t, 0.7, 0.8);
        s += `<g opacity="${lp.toFixed(3)}" transform="translate(${W / 2},${(cy + num.h / 2 + m * 0.07 + label.h / 2 + (1 - lp) * m * 0.02).toFixed(1)})">` +
          label.words.map((w) => `<path transform="translate(${w.x.toFixed(1)},${w.y.toFixed(1)})" d="${w.d}" fill="${theme.sub}"/>`).join("") + "</g>";
      }
      return s;
    };
  }

  if (type === "list") {
    const items = (sc.items || []).slice(0, 4).map((x) => fit(String(x), 600, m * 0.062, -0.02, maxW * 0.86, 2, 1.15));
    const gap = m * 0.05;
    const total = items.reduce((a, b) => a + b.h, 0) + gap * Math.max(0, items.length - 1);
    let y = H / 2 - total / 2;
    const rows = items.map((it) => { const r = { it, y: y + it.h / 2 }; y += it.h + gap; return r; });
    return (t, defs) => rows.map((r, i) => {
      const p = expoOut(prog(t, 0.15 + i * 0.28, 1));
      if (p <= 0) return "";
      return `<g opacity="${p.toFixed(3)}"${blurAttr(defs, (1 - p) * 10)} transform="translate(${(W / 2 - (1 - p) * m * 0.05).toFixed(1)},${r.y.toFixed(1)})">` +
        r.it.words.map((w) => `<path transform="translate(${w.x.toFixed(1)},${w.y.toFixed(1)})" d="${w.d}" fill="${theme.text}"/>`).join("") + "</g>";
    }).join("");
  }

  if (type === "image") {
    const img = images[sc._imgKey];
    const cap = sc.caption ? fit(sc.caption, 600, m * 0.05, -0.02, maxW, 2, 1.2) : null;
    const cw = W * 0.8, ch = Math.min(H * (cap ? 0.56 : 0.66), cw * (img ? img.h / img.w : 1));
    const cy = H / 2 - (cap ? m * 0.07 : 0);
    const r = m * 0.04;
    return (t, defs) => {
      const p = expoOut(prog(t, 0.05, 1.2));
      const push = 1.08 - 0.06 * p - 0.02 * (t / DUR.image);   // settle, then a slow push
      const id = `c${++filterId}`;
      defs.push(`<clipPath id="${id}"><rect x="${-cw / 2}" y="${-ch / 2}" width="${cw}" height="${ch}" rx="${r}"/></clipPath>`);
      let s = `<g opacity="${p.toFixed(3)}"${blurAttr(defs, (1 - p) * 16)} transform="translate(${W / 2},${(cy + (1 - p) * m * 0.04).toFixed(1)}) scale(${(0.94 + 0.06 * p).toFixed(4)})">` +
        `<g clip-path="url(#${id})"><rect x="${-cw / 2}" y="${-ch / 2}" width="${cw}" height="${ch}" fill="${theme.card}"/>`;
      if (img) {
        // cover-fit the photo inside the card, then the slow push-in
        const k = Math.max(cw / img.w, ch / img.h) * push;
        s += `<image href="${img.href}" x="${(-img.w * k / 2).toFixed(1)}" y="${(-img.h * k / 2).toFixed(1)}" width="${(img.w * k).toFixed(1)}" height="${(img.h * k).toFixed(1)}" preserveAspectRatio="none"/>`;
      }
      s += "</g></g>";
      if (cap) {
        const cp = fadeIn(t, 0.6, 0.8);
        s += `<g opacity="${cp.toFixed(3)}" transform="translate(${W / 2},${(cy + ch / 2 + m * 0.08 + cap.h / 2 + (1 - cp) * m * 0.02).toFixed(1)})">` +
          cap.words.map((w) => `<path transform="translate(${w.x.toFixed(1)},${w.y.toFixed(1)})" d="${w.d}" fill="${theme.text}"/>`).join("") + "</g>";
      }
      return s;
    };
  }

  // end card: name big, call to action in an accent pill
  const name = fit(sc.text || ctx.business || "", 700, m * 0.09, -0.03, maxW, 2, 1.1);
  const ctaText = String(sc.sub || "").trim();
  const cta = ctaText ? shape(ctaText, 600, m * 0.04, -0.01) : null;
  return (t, defs) => {
    let s = wordsReveal(defs, name, W / 2, H / 2 - (cta ? m * 0.05 : 0), t, 0.1, theme.text, m * 0.04);
    if (cta) {
      const p = expoOut(prog(t, 0.6, 1));
      const pw = cta.w + m * 0.09, ph = m * 0.09;
      const y = H / 2 + name.h / 2 + m * 0.05;
      s += `<g opacity="${p.toFixed(3)}" transform="translate(${W / 2},${(y + ph / 2 + (1 - p) * m * 0.03).toFixed(1)}) scale(${(0.9 + 0.1 * p).toFixed(4)})">` +
        `<rect x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" rx="${ph / 2}" fill="${theme.accent}"/>` +
        `<path transform="translate(${(-cta.w / 2).toFixed(1)},${(m * 0.04 * 0.36).toFixed(1)})" d="${cta.d}" fill="#FFFFFF"/></g>`;
    }
    return s;
  };
}

/* ---------------- render ---------------- */
/**
 * Render scenes to an MP4.
 *   scenes  as above
 *   opts    { format, theme, business, resolveImage(scene) -> Buffer|null, outPath }
 * Returns { seconds, w, h, frames }.
 */
async function render(scenes, opts) {
  const FPS_ = Math.max(15, Math.min(30, Number(opts.fps) || FPS));
  const list = (Array.isArray(scenes) ? scenes : []).filter((s) => s && typeof s === "object").slice(0, 10);
  if (!list.length) throw new Error("The video needs at least one scene.");
  const { w: W, h: H } = FORMATS[opts.format] || FORMATS.story;
  const theme = THEMES[opts.theme] || THEMES.light;

  // photos: decoded once, shrunk to what the card can show, embedded as data
  const images = {};
  for (let i = 0; i < list.length; i++) {
    const sc = list[i];
    if (sc.type !== "image" || !opts.resolveImage) continue;
    const buf = await opts.resolveImage(sc);
    if (!buf) continue;
    const jpg = await sharp(buf).rotate().resize({ width: Math.round(W * 1.1), height: Math.round(H * 1.1), fit: "inside" }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
    sc._imgKey = "i" + i;
    images[sc._imgKey] = { href: `data:image/jpeg;base64,${jpg.data.toString("base64")}`, w: jpg.info.width, h: jpg.info.height };
  }

  const LOOKS = require("./motion-premium").LOOKS;
  const premium = !!LOOKS[opts.theme];
  const look = premium ? LOOKS[opts.theme] : null;
  const P = require("./motion-premium");
  const brand = P.hex(opts.brandColor) || [62, 123, 234];
  let uidN = 0;
  let beatFrom = null;
  const ctx = { W, H, theme, images, business: opts.business || "", website: opts.website || "",
    brand, logo: opts.logo || null, pal: look, defs: [],
    acc: look && look.light ? P.onLight : P.onDark,
    brandInk: look ? (look.light ? P.onLight : P.onDark)(brand) : brand, u: Math.min(W, H) / 1080, uid: () => ++uidN, beatAt: (t) => { if (beatFrom == null) beatFrom = t; } };
  const timeline = [];
  const cues = [];
  const voice = [];
  // the narrator: each scene's "say" line, spoken first so the scene can be
  // long enough for it. Skipped quietly when no voice is available.
  const lines = premium && opts.narrate !== false
    ? await Promise.all(list.map((sc) => (sc.say ? require("./narrate").speak(sc.say).catch(() => null) : null)))
    : list.map(() => null);
  // The plan's longest video (opts.maxSeconds) is about the REAL length,
  // narration included, so work each scene's length out first and drop middle
  // scenes until it fits. The opening and the end card always stay.
  if (opts.maxSeconds > 0 && list.length > 2) {
    const lens = list.map((sc, i) => sceneLen(sc, lines[i], premium, P));
    const keep = new Set([0, list.length - 1]);
    let sum = lens[0] + lens[list.length - 1];
    for (let i = 1; i < list.length - 1; i++) {
      if (sum + lens[i] <= opts.maxSeconds) { keep.add(i); sum += lens[i]; }
    }
    if (keep.size < list.length) {
      const idx = [...keep].sort((a, b) => a - b);
      const l2 = idx.map((i) => list[i]), v2 = idx.map((i) => lines[i]);
      list.length = 0; list.push(...l2);
      lines.length = 0; lines.push(...v2);
    }
  }
  let at = 0;
  list.forEach((sc, i) => {
    let draw, type, len;
    if (premium && sc.type === "image") {
      type = "image";
      draw = buildScene({ ...sc, type }, { ...ctx, theme: look.light ? THEMES.light : THEMES.dark });
      len = Math.min(6, Math.max(1.6, Number(sc.seconds) || DUR.image));
      draw.cues = [{ t: 0.05, s: "whoosh", v: 0.6 }];
    } else if (premium) {
      type = P.DUR[sc.type] ? sc.type : (sc.type === "title" || sc.type === "words" ? "headline" : sc.type === "list" ? "feed" : "headline");
      const s2 = { ...sc, type };
      if (type === "headline" && !s2.text) s2.text = sc.value || "";
      if (type === "feed" && !s2.items && sc.items) s2.items = sc.items;
      if (sc.type === "list") s2.items = (sc.items || []).map((x) => (typeof x === "string" ? { title: x } : x));
      const pending = beatFrom;
      draw = P.build(s2, ctx);
      // a logo scene drops the beat at its own local time; make it global
      if (beatFrom != null && pending == null) beatFrom += at;
      // punchier: a touch shorter than before, stretched to fit her line,
      // and snapped to the half-second beat so every cut lands on the music
      const vo = lines[i];
      const voAt = type === "logo" ? 0.9 : 0.3;
      let base = Math.min(7, Math.max(1.5, Number(sc.seconds) || P.DUR[type] * 0.88));
      if (vo) {
        base = Math.max(base, voAt + vo.length / 44100 + 0.45);
        voice.push({ t: at + voAt, pcm: vo });
      }
      len = Math.min(9, Math.ceil(base * 2) / 2);
    } else {
      type = DUR[sc.type] ? sc.type : "title";
      draw = buildScene({ ...sc, type }, ctx);
      len = Math.min(6, Math.max(1.6, Number(sc.seconds) || DUR[type]));
      draw.cues = [{ t: 0.05, s: "whoosh", v: 0.45 }].concat(type === "end" ? [{ t: 0.6, s: "pop", v: 0.8 }] : type === "stat" ? [{ t: 1.4, s: "tick" }] : []);
    }
    (draw.cues || []).forEach((c) => cues.push({ ...c, t: c.t + at }));
    timeline.push({ start: at, len, draw, last: i === list.length - 1, box: draw.box || null });
    at += len;
  });
  const total = at;
  // How each scene hands over to the next (premium looks): a card morphs
  // straight into the next card ("move"), grows out of a dot ("grow") or
  // shrinks into one ("shrink"); otherwise the look's own transition.
  if (premium) {
    for (let i = 0; i < timeline.length - 1; i++) {
      const A = timeline[i], B = timeline[i + 1];
      const kind = A.box && B.box ? "move" : B.box ? "grow" : A.box ? "shrink" : "look";
      A.exit = kind; B.enter = kind;
      if (kind === "move" || kind === "grow") B.draw.morphed = true;   // its card arrives by morph, not by sliding in
      if (kind !== "look") cues.push({ t: B.start - 0.3, s: "morph", v: 0.8 });
    }
  }
  // the wipe and the pop-away get their own sounds
  if (premium && (look.name === "editorial" || look.name === "playful")) {
    timeline.forEach((sc) => { if (!sc.last && sc.exit === "look") cues.push(look.name === "editorial" ? { t: sc.start + sc.len - 0.3, s: "whoosh", v: 0.75, len: 0.5 } : { t: sc.start + sc.len - 0.2, s: "pop", v: 0.6, p: 0.6 }); });
  }
  const frames = Math.round(total * FPS_);

  // The camera: every scene slowly pushes in and drifts up, so it feels
  // filmed rather than flat. cam(sc, lt) -> { k, dy }.
  const cam = (sc, lt) => { const q = clampN(lt / sc.len); return { k: 1 + 0.08 * (0.5 - 0.5 * Math.cos(Math.PI * q)), dy: -16 * ctx.u * q }; };
  const camBox = (sc, lt) => {
    const b = sc.box, c = cam(sc, lt);
    return { cx: W / 2 + (b.cx - W / 2) * c.k, cy: H / 2 + (b.cy - H / 2) * c.k + c.dy, w: b.w * c.k, h: b.h * c.k, r: b.r * c.k };
  };
  function premiumScene(sc, lt, defs) {
    ctx.lt = lt;
    ctx.morphIn = (sc.enter === "move" || sc.enter === "grow") && lt < 0.6;
    const inner = sc.draw(lt, defs);
    ctx.morphIn = false;
    if (!inner) return "";
    const c = cam(sc, lt);
    let op = 1, k2 = 1, blur = 0;
    if (sc.exit === "move" || sc.exit === "shrink") op = 1 - cubicIn(prog(lt, sc.len - 0.3, 0.16));
    else if (sc.exit === "look" && look.name !== "editorial") {
      const out = cubicIn(prog(lt, sc.len - 0.38, 0.38));
      op = 1 - out;
      // Dec 12, the reference style: zoom through to the next scene
      if (look.name === "playful") k2 = 1 - 0.16 * out; else { k2 = 1 + 0.22 * out; blur = out * 7; }
    }
    if (sc.enter === "look" && look.name !== "editorial" && look.name !== "playful") {
      const zin = prog(lt, 0, 0.42);
      k2 *= 0.88 + 0.12 * (1 - Math.pow(1 - zin, 3));
      op *= Math.min(1, zin * 2.2);
    }
    if (sc.enter === "grow" || sc.enter === "move") op *= prog(lt, 0.02, 0.14);
    if (op <= 0) return "";
    const k = c.k * k2;
    return `<g opacity="${op.toFixed(3)}"${blur ? blurAttr(defs, blur) : ""} transform="translate(${W / 2},${(H / 2 + c.dy).toFixed(1)}) scale(${k.toFixed(4)}) translate(${-W / 2},${-H / 2})">${inner}</g>`;
  }
  // the card that travels between scenes: drawn on top during a hand-over
  function morphLayer(t) {
    let s = "";
    for (let i = 0; i < timeline.length - 1; i++) {
      const A = timeline[i], B = timeline[i + 1];
      if (A.exit === "look" || !A.exit) continue;
      const t0 = B.start - 0.3, t1 = B.start + 0.06, t2 = B.start + 0.22;
      if (t < t0 || t > t2) continue;
      const e = inOutN(prog(t, t0, t1 - t0));
      const dot = (b) => ({ cx: b.cx, cy: b.cy, w: 70 * ctx.u, h: 70 * ctx.u, r: 35 * ctx.u });
      const a = A.box ? camBox(A, A.len) : dot(camBox(B, 0));
      const b = B.box ? camBox(B, 0) : dot(a);
      const L = (x, y) => x + (y - x) * e;
      const r = { cx: L(a.cx, b.cx), cy: L(a.cy, b.cy), w: L(a.w, b.w), h: L(a.h, b.h), rr: L(a.r, b.r) };
      // a little liquid squash in the middle of the move
      const sq = Math.sin(Math.PI * e) * 0.04;
      r.w *= 1 + sq; r.h *= 1 - sq;
      const fade = A.exit === "shrink" ? 1 - prog(t, B.start - 0.02, 0.2) : 1 - prog(t, t1, t2 - t1);
      if (fade <= 0) continue;
      const ed = look.name === "editorial";
      const fill = `rgb(${look.card.map(Math.round).join(",")})`;
      const stroke = ed ? ` stroke="rgb(17,17,17)" stroke-width="${(4 * ctx.u).toFixed(1)}"` : look.light ? ` stroke="rgba(0,0,0,.06)" stroke-width="${(2 * ctx.u).toFixed(1)}"` : ` stroke="rgba(255,255,255,.08)" stroke-width="${(2 * ctx.u).toFixed(1)}"`;
      s += `<g opacity="${fade.toFixed(3)}">` +
        (ed ? `<rect x="${(r.cx - r.w / 2 + 14 * ctx.u).toFixed(1)}" y="${(r.cy - r.h / 2 + 14 * ctx.u).toFixed(1)}" width="${r.w.toFixed(1)}" height="${r.h.toFixed(1)}" rx="${r.rr.toFixed(1)}" fill="rgb(17,17,17)"/>` : "") +
        `<rect x="${(r.cx - r.w / 2).toFixed(1)}" y="${(r.cy - r.h / 2).toFixed(1)}" width="${r.w.toFixed(1)}" height="${r.h.toFixed(1)}" rx="${r.rr.toFixed(1)}" fill="${fill}"${stroke}/></g>`;
    }
    return s;
  }

  const bg = premium ? "" : `<rect width="${W}" height="${H}" fill="${theme.bg}"/>`;
  const glowR = Math.max(W, H) * 0.7;

  // the soundtrack: a music bed (the beat drops with the logo, or after the
  // first scene) plus a sound effect on every animation beat
  const wavPath = opts.outPath.replace(/\.mp4$/, "") + ".wav";
  let audioArgs = ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=44100"];
  if (opts.sound !== false) {
    try {
      const firstLen = timeline[0] ? timeline[0].len : 0;
      const wav = require("./soundtrack").render({ seconds: total, cues, voice, beatFrom: beatFrom != null ? beatFrom : Math.min(firstLen, 2.4), track: opts.songPath ? "none" : opts.track });
      fs.writeFileSync(wavPath, wav);
      audioArgs = ["-i", wavPath];
    } catch { /* silent video rather than no video */ }
  }

  // the owner's own song: looped under the effects, quieter, fading out at the end
  const song = opts.songPath && fs.existsSync(opts.songPath) && audioArgs[0] === "-i";
  const songArgs = song ? ["-stream_loop", "-1", "-i", opts.songPath] : [];
  const mixArgs = song ? ["-filter_complex",
    `[2:a]volume=0.4,afade=t=in:d=0.6,afade=t=out:st=${Math.max(0, total - 1.3).toFixed(2)}:d=1.3[m];[1:a][m]amix=inputs=2:duration=first:normalize=0[a]`,
    "-map", "0:v", "-map", "[a]"] : [];
  const S = Math.max(0.4, Math.min(1, Number(opts.renderScale) || 1));
  const RW = Math.round((W * S) / 2) * 2, RH = Math.round((H * S) / 2) * 2;
  const upscale = RW !== W ? ["-vf", `scale=${W}:${H}:flags=bicubic`] : [];
  const ff = spawn(ffmpegPath, [
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${RW}x${RH}`, "-r", String(FPS_), "-i", "-",
    ...audioArgs, ...songArgs, ...mixArgs,
    ...upscale,
    "-shortest", "-c:v", "libx264", "-preset", opts.fast ? "ultrafast" : "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", "-y", opts.outPath,
  ], { stdio: ["pipe", "ignore", "pipe"] });
  let errTail = "";
  ff.stderr.on("data", (d) => { errTail = (errTail + d).slice(-600); });
  const done = new Promise((resolve, reject) => {
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${errTail.slice(-300)}`))));
  });
  // If drawing a frame fails we throw that (the real reason) below, and
  // ffmpeg's own failure must not escape as an unhandled rejection.
  done.catch(() => {});
  let pipeErr = null;
  ff.stdin.on("error", (e) => { pipeErr = e; });
  // Dec 12: if ffmpeg dies mid-video (live: killed for memory) "drain" never
  // comes, and the render used to hang at 23% until it was called interrupted.
  // Now its exit fails the write straight away, with ffmpeg's own words.
  let ffGone = null;
  ff.on("close", (code) => { ffGone = new Error(`ffmpeg stopped (code ${code}): ${errTail.slice(-300)}`); });
  const write = (buf) => new Promise((resolve, reject) => {
    if (pipeErr) return reject(pipeErr);
    if (ffGone) return reject(ffGone);
    if (ff.stdin.write(buf)) return resolve();
    const onDrain = () => { ff.removeListener("close", onClose); resolve(); };
    const onClose = () => { ff.stdin.removeListener("drain", onDrain); reject(ffGone || new Error("ffmpeg stopped")); };
    ff.stdin.once("drain", onDrain);
    ff.once("close", onClose);
  });

  // Frames are built in order (cheap), but turning each one into pixels is
  // the slow part, so several are drawn at once on sharp's thread pool and
  // still written to ffmpeg strictly in order.
  // On a small server (Railway) twelve frames in flight ran it out of memory,
  // so the number in flight follows the memory the box really has.
  const AHEAD = opts.ahead || Math.max(2, Math.min(12, require("os").cpus().length, Math.floor(memBudgetMB() / 220)));
  // A watchdog: no frame for 90 s means something is stuck. Stop ffmpeg so
  // the render fails with a reason instead of waiting forever.
  let lastFrameAt = Date.now();
  const watchdog = setInterval(() => {
    if (Date.now() - lastFrameAt > 90 * 1000) { errTail += " | no frame for 90s"; try { ff.kill("SIGKILL"); } catch { /* gone */ } }
  }, 10 * 1000);
  if (watchdog.unref) watchdog.unref();
  const pending = [];
  // Real progress: how many frames are in the file, which scene that is, and
  // now and then a small picture of the frame just made, for the live preview.
  let wrote = 0;
  const PREVIEW_EVERY = Math.max(6, Math.round((FPS_ * 1.2) / 6) * 6);
  const emit = async (buf) => {
    await write(buf);
    wrote++;
    lastFrameAt = Date.now();
    if (!opts.onProgress || (wrote % 6 && wrote !== frames)) return;
    const t = (wrote - 1) / FPS_;
    const si = timeline.findIndex((sc) => t >= sc.start && t <= sc.start + sc.len);
    let preview = false;
    if (opts.previewPath && (wrote % PREVIEW_EVERY === 0 || wrote === 6)) {
      try { await sharp(buf, { raw: { width: RW, height: RH, channels: 3 } }).resize({ width: 300 }).png({ compressionLevel: 3 }).toFile(opts.previewPath); preview = true; }
      catch { /* no picture this time */ }
    }
    try { opts.onProgress({ pct: wrote / frames, scene: Math.max(0, si) + 1, scenes: timeline.length, preview }); } catch { /* never stop the render */ }
  };
  try {
    for (let f = 0; f < frames; f++) {
      const t = f / FPS_;
      const defs = [];
      ctx.defs = defs;   // the premium looks add clip paths from inside their headlines
      let body;
      if (premium) body = P.background(ctx, t, total, defs);
      else {
        // a soft glow that drifts slowly across the whole video
        const gx = W * (0.3 + 0.4 * (t / total)), gy = H * 0.35;
        defs.push(`<radialGradient id="glow" cx="${gx}" cy="${gy}" r="${glowR}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${theme.glow}" stop-opacity=".9"/><stop offset="1" stop-color="${theme.glow}" stop-opacity="0"/></radialGradient>`);
        body = `<rect width="${W}" height="${H}" fill="url(#glow)"/>`;
      }
      for (const sc of timeline) {
        const lt = t - sc.start;
        if (lt < 0 || lt > sc.len) continue;
        if (premium) { body += premiumScene(sc, lt, defs); continue; }
        // exit: fade, shrink a touch and blur, over the last OUT_S seconds
        const out = cubicIn(prog(lt, sc.len - OUT_S, OUT_S));
        const inner = sc.draw(lt, defs);
        if (!inner) continue;
        if (out > 0) {
          const k = 1 - 0.04 * out;
          body += `<g opacity="${(1 - out).toFixed(3)}"${blurAttr(defs, out * 18)} transform="translate(${W / 2},${H / 2}) scale(${k.toFixed(4)}) translate(${-W / 2},${-H / 2})">${inner}</g>`;
        } else body += inner;
      }
      if (premium) body += morphLayer(t);
      // editorial: a brand-colour panel sweeps across every scene change,
      // covering the screen at the exact moment of the cut
      if (premium && look.name === "editorial") {
        for (const sc of timeline) {
          if (sc.last || sc.exit !== "look") continue;
          const B = sc.start + sc.len, q = (t - (B - 0.32)) / 0.64;
          if (q <= 0 || q >= 1) continue;
          const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
          const x = -W + e * 2 * W;
          body += `<rect x="${x.toFixed(1)}" y="0" width="${W}" height="${H}" fill="rgb(${ctx.brandInk.map(Math.round).join(",")})"/>` +
            `<rect x="${(x - 26 * ctx.u).toFixed(1)}" y="0" width="${(26 * ctx.u).toFixed(1)}" height="${H}" fill="rgb(17,17,17)"/>`;
        }
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${RW}" height="${RH}" viewBox="0 0 ${W} ${H}"><defs>${defs.join("")}</defs>${bg}${body}</svg>`;
      pending.push(sharp(Buffer.from(svg)).removeAlpha().raw().toBuffer());
      if (pending.length >= AHEAD) await emit(await pending.shift());
    }
    while (pending.length) await emit(await pending.shift());
  } finally {
    clearInterval(watchdog);
    pending.forEach((p) => p.catch(() => {}));
    ff.stdin.end();
  }
  try { await done; } finally { try { fs.unlinkSync(wavPath); } catch { /* none */ } }
  return { seconds: Math.round(total * 10) / 10, w: W, h: H, frames, narrated: voice.length > 0 };
}

// How long a scene runs, the same sums render() uses below.
function sceneLen(sc, vo, premium, P) {
  if (premium && sc.type === "image") return Math.min(6, Math.max(1.6, Number(sc.seconds) || DUR.image));
  if (premium) {
    const type = P.DUR[sc.type] ? sc.type : (sc.type === "title" || sc.type === "words" ? "headline" : sc.type === "list" ? "feed" : "headline");
    let base = Math.min(7, Math.max(1.5, Number(sc.seconds) || P.DUR[type] * 0.88));
    if (vo) base = Math.max(base, (type === "logo" ? 0.9 : 0.3) + vo.length / 44100 + 0.45);
    return Math.min(9, Math.ceil(base * 2) / 2);
  }
  const type = DUR[sc.type] ? sc.type : "title";
  return Math.min(6, Math.max(1.6, Number(sc.seconds) || DUR[type]));
}

module.exports = { render, sceneLen, THEMES, FORMATS, DUR, shape, font, _buildScene: buildScene };
