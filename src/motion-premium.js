// The "premium" motion style, modelled on the HarperLinks ad: a deep navy
// stage with soft blue and violet glows, product-style cards that build
// themselves (an inbox filling, a chat typing, a calendar booking, a feed of
// finished jobs), characters that shape-morph from one to the next, a logo
// hit with a light streak, and a brand-colour end card where a cursor
// presses the button and it turns into a tick.
//
// It is brand-aware: every colour comes from the business's own brand
// (ctx.brand.color), their logo is used where it has one, and their name,
// website and team are what the cards show. HarperLinks blue is only the
// fallback.
//
// Each builder returns a draw function (t, defs) => svg, with `.cues`, the
// sound effects to play at local times, which src/soundtrack.js renders.

// (lazy: motion.js requires this file too)
const shape = (...a) => require("./motion").shape(...a);

/* ---------------- easing ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const prog = (t, s, l) => clamp((t - s) / l, 0, 1);
const expoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const quartOut = (t) => 1 - Math.pow(1 - t, 4);
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const backOut = (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const f1 = (n) => n.toFixed(1);
const f3 = (n) => n.toFixed(3);

/* ---------------- colour ---------------- */
function hex(c) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || "").trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const css = (c, a) => (a == null || a >= 1 ? `rgb(${c.map(Math.round).join(",")})` : `rgba(${c.map(Math.round).join(",")},${f3(a)})`);
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
function lum(c) { return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
// a brand colour that reads on the dark stage: lift very dark ones
function onDark(c) { const l = lum(c); return l < 0.32 ? mix(c, [255, 255, 255], (0.32 - l) * 1.6) : c; }

// a brand colour that reads on white: deepen very light ones
function onLight(c) { const l = lum(c); return l > 0.62 ? mix(c, [0, 0, 0], (l - 0.62) * 1.4) : c; }

/* The looks. "premium" is the dark stage from the HarperLinks ad; the other
   three are white-background styles, each with its own type, cards, motion
   and transitions:
     studio    — Apple white: soft shadows, quiet, smooth blur transitions
     editorial — magazine: huge left-aligned type, black outlines with a hard
                 offset shadow, a thin grid, brand-colour wipes between scenes
     playful   — warm white with morphing pastel blobs, bouncy pop-ins, big
                 rounded cards, confetti on every tick                       */
const PAL = {
  bg: [7, 10, 24], card: [19, 24, 43], line: [255, 255, 255], text: [245, 246, 250], sub: [142, 147, 168],
  faint: [96, 102, 126], green: [52, 211, 120], row: [27, 33, 56],
};
const LIGHT = { light: true, card: [255, 255, 255], line: [0, 0, 0], text: [29, 29, 31], sub: [110, 110, 115], faint: [161, 161, 166], green: [40, 180, 90] };
const LOOKS = {
  premium: Object.assign({ name: "premium" }, PAL),
  studio: Object.assign({ name: "studio", bg: [255, 255, 255], row: [245, 245, 247] }, LIGHT),
  editorial: Object.assign({ name: "editorial", bg: [250, 250, 247], row: [241, 240, 236], text: [17, 17, 17], sub: [107, 107, 107] }, LIGHT, { text: [17, 17, 17], sub: [107, 107, 107] }),
  playful: Object.assign({ name: "playful", bg: [255, 253, 248], row: [247, 244, 238] }, LIGHT),
};

/* ---------------- text ---------------- */
function T(str, weight, size, x, y, fill, anchor) {
  const s = shape(String(str), weight, size, -0.01);
  const dx = anchor === "end" ? -s.w : anchor === "middle" ? -s.w / 2 : 0;
  return { svg: `<path transform="translate(${f1(x + dx)},${f1(y)})" d="${s.d}" fill="${fill}"/>`, w: s.w };
}
// shorten to fit a width, with an ellipsis
function clip(str, weight, size, maxW) {
  let s = String(str || "");
  if (shape(s, weight, size, -0.01).w <= maxW) return s;
  while (s.length > 1 && shape(s + "…", weight, size, -0.01).w > maxW) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}
// wrap into lines no wider than maxW
function wrap(str, weight, size, maxW, maxLines) {
  const words = String(str || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of words) {
    const tryS = cur ? cur + " " + w : w;
    if (cur && shape(tryS, weight, size, -0.01).w > maxW) { lines.push(cur); cur = w; } else cur = tryS;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = clip(lines[maxLines - 1] + " …", weight, size, maxW); }
  return lines;
}

// The headline: two lines, the first in the text colour and the second in
// grey, revealed word by word. Each look moves it differently.
function headline(ctx, text, sub, cy, t, at) {
  const { W, u } = ctx;
  const look = ctx.pal.name;
  const ed = look === "editorial", pl = look === "playful";
  const size = (ed ? 92 : pl ? 80 : 74) * u, wt = ed ? 800 : 700, maxW = W * (ed ? 0.86 : 0.84);
  let s = "";
  const lines = [];
  if (text) wrap(text, wt, size, maxW, 2).forEach((l) => lines.push({ l, c: ctx.pal.text }));
  if (sub) wrap(sub, wt - 100, size, maxW, 2).forEach((l) => lines.push({ l, c: ed ? ctx.brandInk : ctx.pal.sub }));
  const lh = size * (ed ? 1.02 : 1.12);
  const y0 = cy - (lines.length * lh) / 2 + size * 0.8;
  const left = (W - maxW) / 2;
  let wi = 0;
  lines.forEach((ln, li) => {
    const words = ln.l.split(" ");
    const full = shape(ln.l, wt, size, -0.03).w;
    let x = ed ? left : W / 2 - full / 2;
    const space = shape(" ", wt, size, -0.03).w;
    const by = y0 + li * lh;
    words.forEach((w) => {
      const sh = shape(w, wt, size, -0.03);
      const st = at + wi * (ed ? 0.045 : pl ? 0.09 : 0.06) + li * 0.08;
      wi++;
      if (ed) {
        // rises out of a mask line, no fade: like type set on a press
        const p = expoOut(prog(t, st, 0.75));
        if (p > 0) {
          const id = `hm${ctx.uid()}`;
          ctx.defs.push(`<clipPath id="${id}"><rect x="${f1(x - 4)}" y="${f1(by - size * 1.0)}" width="${f1(sh.w + 8)}" height="${f1(size * 1.28)}"/></clipPath>`);
          s += `<g clip-path="url(#${id})"><g transform="translate(${f1(x)},${f1(by + (1 - p) * size * 1.15)})"><path d="${sh.d}" fill="${css(ln.c)}"/></g></g>`;
        }
      } else if (pl) {
        // pops in with a bounce and a little tilt, every other word in the brand colour
        const p = prog(t, st, 0.55);
        if (p > 0) {
          const k = backOut(p), rot = (1 - quartOut(p)) * (wi % 2 ? 8 : -8);
          const cx = x + sh.w / 2, cy2 = by - size * 0.35;
          const fill = li === 0 && wi % 3 === 2 ? css(ctx.brandInk) : css(ln.c);
          s += `<g opacity="${f3(clamp(p * 3, 0, 1))}" transform="translate(${f1(cx)},${f1(cy2)}) rotate(${f1(rot)}) scale(${f3(k)}) translate(${f1(-cx)},${f1(-cy2)})"><path transform="translate(${f1(x)},${f1(by)})" d="${sh.d}" fill="${fill}"/></g>`;
        }
      } else {
        const p = expoOut(prog(t, st, 0.9));
        if (p > 0) s += `<g opacity="${f3(p)}" transform="translate(${f1(x)},${f1(by + (1 - p) * 40 * u)})"><path d="${sh.d}" fill="${css(ln.c)}"/></g>`;
      }
      x += sh.w + space;
    });
  });
  // editorial: a thick brand-colour rule wipes in under the headline
  if (ed && lines.length) {
    const p = inOut(prog(t, at + 0.35, 0.6));
    if (p > 0) s += `<rect x="${f1(left)}" y="${f1(y0 + (lines.length - 1) * lh + size * 0.42)}" width="${f1(maxW * 0.34 * p)}" height="${f1(12 * u)}" fill="${css(ctx.brandInk)}"/>`;
  }
  return { svg: s, h: lines.length * lh };
}

// playful: a burst of confetti from a point (a tick, a booking, the button)
function confetti(ctx, x, y, p, seed) {
  if (ctx.pal.name !== "playful" || p <= 0 || p >= 1) return "";
  const { u } = ctx;
  const cols = [ctx.brandInk, [255, 196, 0], [255, 99, 146], [64, 200, 140], [120, 110, 255]];
  let s = "";
  for (let i = 0; i < 14; i++) {
    const r1 = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453, rnd = r1 - Math.floor(r1);
    const a = (i / 14) * Math.PI * 2 + rnd;
    const d = (60 + rnd * 90) * u * quartOut(p);
    const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d + p * p * 60 * u;
    const sz = (7 + rnd * 6) * u * (1 - p * 0.6);
    s += i % 2
      ? `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(sz * 0.6)}" fill="${css(cols[i % cols.length])}" opacity="${f3(1 - p)}"/>`
      : `<rect x="${f1(px - sz / 2)}" y="${f1(py - sz / 4)}" width="${f1(sz)}" height="${f1(sz / 2)}" rx="${f1(sz / 4)}" fill="${css(cols[i % cols.length])}" opacity="${f3(1 - p)}" transform="rotate(${f1(rnd * 360 + p * 300)} ${f1(px)} ${f1(py)})"/>`;
  }
  return s;
}

/* ---------------- shapes (for morphing characters and icons) ---------------- */
const N = 120;
// resample a dense closed polyline to N points evenly spaced along it
function resample(pts) {
  const segs = [];
  let tot = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segs.push(d); tot += d;
  }
  const out = [];
  let si = 0, acc = 0;
  for (let k = 0; k < N; k++) {
    const target = (tot * k) / N;
    while (acc + segs[si] < target && si < segs.length - 1) { acc += segs[si]; si++; }
    const a = pts[si], b = pts[(si + 1) % pts.length], f = segs[si] ? (target - acc) / segs[si] : 0;
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  // same winding (clockwise) for every shape, starting from the top
  let area = 0;
  for (let i = 0; i < N; i++) { const p = out[i], q = out[(i + 1) % N]; area += p[0] * q[1] - q[0] * p[1]; }
  if (area < 0) out.reverse();
  let top = 0;
  out.forEach((p, i) => { if (p[1] < out[top][1] - 1e-6 || (Math.abs(p[1] - out[top][1]) < 1e-6 && Math.abs(p[0]) < Math.abs(out[top][0]))) top = i; });
  return out.slice(top).concat(out.slice(0, top));
}
const polar = (fn, n = 360) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; const r = fn(a); return [Math.cos(a) * r, Math.sin(a) * r]; });
const param = (fn, n = 360) => Array.from({ length: n }, (_, i) => fn((i / n) * Math.PI * 2));
// round off a polygon's corners (Chaikin), then densify
function rounded(poly, it = 3) {
  let p = poly;
  for (let k = 0; k < it; k++) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    p = q;
  }
  return p;
}
const SHAPES = {
  circle: () => polar(() => 1),
  squircle: () => polar((a) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)), 4) + Math.pow(Math.abs(Math.sin(a)), 4), 1 / 4) * 0.9),
  bean: () => polar((a) => 0.95 + 0.07 * Math.cos(2 * a + Math.PI) - 0.04 * Math.sin(a)),
  star: () => rounded(Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 0.5 : 1.08; return [Math.cos(a) * r, Math.sin(a) * r]; }), 2),
  heart: () => param((t) => [16 * Math.pow(Math.sin(t), 3) / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17 - 0.1]),
  drop: () => param((t) => [Math.sin(t) * Math.sin(t / 2) * 0.95, -Math.cos(t) * 1.05 + 0.1]),
  flame: () => param((t) => { const x = Math.sin(t) * Math.pow(Math.sin(t / 2), 1.6) * 0.9; return [x + 0.12 * Math.sin(3 * t) * Math.sin(t / 2), -Math.cos(t) * 1.1 + 0.1]; }),
  gem: () => rounded([[0, -1], [0.62, -0.55], [0.85, 0.05], [0, 1.05], [-0.85, 0.05], [-0.62, -0.55]], 2),
  bubble: () => rounded([[-0.95, -0.75], [0.95, -0.75], [0.95, 0.45], [-0.2, 0.45], [-0.6, 0.95], [-0.55, 0.45], [-0.95, 0.45]], 3),
  bolt: () => rounded([[0.2, -1.05], [-0.62, 0.12], [-0.02, 0.12], [-0.22, 1.05], [0.62, -0.18], [0.02, -0.18]], 1),
  house: () => rounded([[0, -0.98], [0.95, -0.15], [0.72, -0.15], [0.72, 0.9], [-0.72, 0.9], [-0.72, -0.15], [-0.95, -0.15]], 2),
  leaf: () => param((t) => [Math.sin(t) * 0.62 * (1 - 0.15 * Math.cos(t)), -Math.cos(t) * 1.02]),
  shield: () => rounded([[-0.85, -0.85], [0, -1.02], [0.85, -0.85], [0.8, 0.1], [0, 1.02], [-0.8, 0.1]], 3),
  cloud: () => polar((a) => {
    const cs = [[0, -0.2, 0.62], [-0.55, 0.12, 0.45], [0.55, 0.12, 0.45], [-0.22, 0.32, 0.42], [0.25, 0.32, 0.42]];
    let best = 0;
    for (const [cx, cy, r] of cs) {   // furthest hit of the ray from the centre on any circle
      const dx = Math.cos(a), dy = Math.sin(a), b = cx * dx + cy * dy, c = cx * cx + cy * cy - r * r, disc = b * b - c;
      if (disc >= 0) best = Math.max(best, b + Math.sqrt(disc));
    }
    return best * 1.25;
  }),
  sparkle: () => param((t) => { const c = Math.cos(t), s = Math.sin(t); return [Math.sign(c) * Math.pow(Math.abs(c), 3) * 1.05, -Math.sign(s) * Math.pow(Math.abs(s), 3) * 1.05]; }),
  pill: () => polar((a) => 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)) / 1, 6) + Math.pow(Math.abs(Math.sin(a)) / 0.55, 6), 1 / 6) * 0.95),
  sprout: () => polar(() => 0.95),
};
// The AI team's own shapes (matches public/characters.js)
const TEAM_SHAPE = { receptionist: "bean", social: "sprout", sales: "flame", manager: "gem", support: "bubble", web: "star" };
const shapeCache = {};
function shapePts(name) {
  const k = SHAPES[name] ? name : "circle";
  if (!shapeCache[k]) {
    const pts = resample(SHAPES[k]());
    // centre on the shape's middle, normalise to fit a radius of 1
    let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    pts.forEach(([x, y]) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, sc = 2 / Math.max(maxX - minX, maxY - minY);
    shapeCache[k] = pts.map(([x, y]) => [(x - cx) * sc, (y - cy) * sc]);
  }
  return shapeCache[k];
}
function alignTo(from, to) {
  let best = 0, bestD = Infinity;
  for (let off = 0; off < N; off++) {
    let d = 0;
    for (let i = 0; i < N; i += 3) { const a = from[i], b = to[(i + off) % N]; d += (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2; }
    if (d < bestD) { bestD = d; best = off; }
  }
  return to.slice(best).concat(to.slice(0, best));
}
function smoothD(pts, cx, cy, r) {
  const n = pts.length, P = pts.map(([x, y]) => [cx + x * r, cy + y * r]);
  let d = `M${f1(P[0][0])} ${f1(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    d += `C${f1(p1[0] + (p2[0] - p0[0]) / 6)} ${f1(p1[1] + (p2[1] - p0[1]) / 6)} ${f1(p2[0] - (p3[0] - p1[0]) / 6)} ${f1(p2[1] - (p3[1] - p1[1]) / 6)} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d + "Z";
}
// a character: the shape, plus the HarperLinks face (two dot eyes and a smile)
function character(pts, cx, cy, r, color, face, leaf) {
  let s = "";
  if (leaf) s += `<path d="M${f1(cx)} ${f1(cy - r * 0.92)} Q${f1(cx - r * 0.1)} ${f1(cy - r * 1.5)} ${f1(cx + r * 0.38)} ${f1(cy - r * 1.78)} Q${f1(cx + r * 0.55)} ${f1(cy - r * 1.25)} ${f1(cx + r * 0.1)} ${f1(cy - r * 0.9)}Z" fill="${css(mix(color, [0, 0, 0], 0.3))}"/>`;
  s += `<path d="${smoothD(pts, cx, cy, r)}" fill="${css(color)}"/>`;
  if (face) {
    const e = r * 0.15;
    s += `<circle cx="${f1(cx - r * 0.27)}" cy="${f1(cy - r * 0.08)}" r="${f1(e)}" fill="#fff"/><circle cx="${f1(cx + r * 0.27)}" cy="${f1(cy - r * 0.08)}" r="${f1(e)}" fill="#fff"/>` +
      `<path d="M${f1(cx - r * 0.2)} ${f1(cy + r * 0.26)} Q${f1(cx)} ${f1(cy + r * 0.44)} ${f1(cx + r * 0.2)} ${f1(cy + r * 0.26)}" stroke="#fff" stroke-width="${f1(r * 0.09)}" stroke-linecap="round" fill="none"/>`;
  }
  return s;
}

/* ---------------- card chrome ---------------- */
// a soft band of light that crosses a card once, just after it lands
function sweep(ctx, defs, w, h, r) {
  const q = prog(ctx.lt || 0, 0.85, 0.9);
  if (q <= 0 || q >= 1) return "";
  const { u } = ctx;
  const id = `sw${ctx.uid()}`, cl = `sc${ctx.uid()}`;
  const a = ctx.pal.light ? (ctx.pal.name === "editorial" ? 0 : 0.55) : 0.07;
  if (!a) return "";
  defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity="${a}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  defs.push(`<clipPath id="${cl}"><rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(r)}"/></clipPath>`);
  const bw = 220 * u, x = -w / 2 - bw * 1.5 + (w + bw * 3) * inOut(q);
  return `<g clip-path="url(#${cl})"><rect x="${f1(x)}" y="${f1(-h)}" width="${f1(bw)}" height="${f1(h * 2)}" fill="url(#${id})" transform="rotate(18)"/></g>`;
}

function card(ctx, defs, cx, cy, w, h, p) {
  const { u } = ctx;
  const look = ctx.pal.name;
  if (look === "editorial") {
    // black outline, square-ish corners, a solid offset shadow; slides up hard
    const k = expoOut(p);
    return `<g opacity="${f3(clamp(p * 4, 0, 1))}" transform="translate(${f1(cx)},${f1(cy + (1 - k) * 120 * u)})">` +
      `<rect x="${f1(-w / 2 + 14 * u)}" y="${f1(-h / 2 + 14 * u)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(8 * u)}" fill="${css(ctx.pal.text)}"/>` +
      `<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(8 * u)}" fill="${css(ctx.pal.card)}" stroke="${css(ctx.pal.text)}" stroke-width="${f1(4 * u)}"/>`;
  }
  const id = `sh${ctx.uid()}`;
  if (look === "playful") {
    // big round card that bounces in with a tilt, a brand-tinted soft shadow
    defs.push(`<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${f1(26 * u)}"/></filter>`);
    const k = backOut(clamp(p, 0, 1)), rot = (1 - quartOut(p)) * -4;
    return `<g opacity="${f3(clamp(p * 2, 0, 1))}" transform="translate(${f1(cx)},${f1(cy + (1 - p) * 90 * u)}) rotate(${f1(rot)}) scale(${f3(0.86 + 0.14 * k)})">` +
      `<rect x="${f1(-w / 2)}" y="${f1(-h / 2 + 26 * u)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(52 * u)}" fill="${css(ctx.brandInk)}" opacity=".22" filter="url(#${id})"/>` +
      `<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(52 * u)}" fill="${css(ctx.pal.card)}"/>` + sweep(ctx, defs, w, h, 52 * u);
  }
  const light = ctx.pal.light;
  defs.push(`<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${f1((light ? 36 : 30) * u)}"/></filter>`);
  const r = 34 * u;
  return `<g opacity="${f3(p)}" transform="translate(${f1(cx)},${f1(cy + (1 - p) * 70 * u)}) scale(${f3(0.95 + 0.05 * p)})">` +
    `<rect x="${f1(-w / 2)}" y="${f1(-h / 2 + 30 * u)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(r)}" fill="#000" opacity="${light ? ".12" : ".55"}" filter="url(#${id})"/>` +
    `<rect x="${f1(-w / 2)}" y="${f1(-h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(r)}" fill="${css(ctx.pal.card)}" stroke="${light ? "rgba(0,0,0,.06)" : "rgba(255,255,255,.07)"}" stroke-width="${f1(2 * u)}"/>` + sweep(ctx, defs, w, h, r);
}
// one row in the "jobs done" list, dressed for the look
function rowChrome(ctx, defs, x, y, w, h) {
  const { u } = ctx;
  const look = ctx.pal.name, card = css(ctx.pal.card);
  if (look === "editorial") {
    return `<rect x="${f1(x + 8 * u)}" y="${f1(y + 8 * u)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(6 * u)}" fill="${css(ctx.pal.text)}"/>` +
      `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(6 * u)}" fill="${card}" stroke="${css(ctx.pal.text)}" stroke-width="${f1(3 * u)}"/>`;
  }
  if (ctx.pal.light) {
    const id = `rs${ctx.uid()}`;
    defs.push(`<filter id="${id}" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="${f1(16 * u)}"/></filter>`);
    const r = (look === "playful" ? 40 : 24) * u;
    return `<rect x="${f1(x)}" y="${f1(y + 12 * u)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(r)}" fill="${look === "playful" ? css(ctx.brandInk) : "#000"}" opacity="${look === "playful" ? ".16" : ".08"}" filter="url(#${id})"/>` +
      `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(r)}" fill="${card}" stroke="rgba(0,0,0,.05)" stroke-width="${f1(2 * u)}"/>`;
  }
  return `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(24 * u)}" fill="${card}" stroke="rgba(255,255,255,.07)" stroke-width="${f1(2 * u)}"/>`;
}
function checkMark(cx, cy, r, p, color) {
  // circle fills, then the tick draws
  const len = r * 2.2;
  const tp = clamp((p - 0.35) / 0.65, 0, 1);
  return `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r * backOut(clamp(p / 0.5, 0, 1)))}" fill="${css(color)}"/>` +
    (tp > 0 ? `<path d="M${f1(cx - r * 0.42)} ${f1(cy + r * 0.02)} L${f1(cx - r * 0.1)} ${f1(cy + r * 0.34)} L${f1(cx + r * 0.46)} ${f1(cy - r * 0.32)}" fill="none" stroke="#fff" stroke-width="${f1(r * 0.26)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${f1(len)}" stroke-dashoffset="${f1(len * (1 - tp))}"/>` : "");
}

/* ---------------- scenes ---------------- */
const DUR = { headline: 2.4, inbox: 3.4, chat: 4.2, calendar: 3.8, feed: 3.8, team: 4.2, icons: 4.2, stat: 2.8, logo: 2.6, end: 3.6 };

function build(sc, ctx) {
  const { W, H, u } = ctx;
  const brand = ctx.brand;
  const cw = Math.min(W * 0.84, 880 * u);
  const cues = [];
  let box = null;   // the main card, so the renderer can morph it into the next scene
  let draw;

  if (sc.type === "headline") {
    cues.push({ t: 0.05, s: "whoosh", v: 0.5 });
    draw = (t) => headline(ctx, sc.text, sc.sub, H / 2, t, 0.1).svg;
  }

  else if (sc.type === "inbox") {
    const items = (sc.items || []).slice(0, 6);
    const rowH = 104 * u, ch = 120 * u + rowH * Math.max(3, items.length);
    const hasHead = !!(sc.text || sc.sub);
    const cy = hasHead ? H * 0.58 : H / 2;
    const start = hasHead ? 0.5 : 0.1;
    items.forEach((_, i) => cues.push({ t: start + 0.35 + i * 0.3, s: "tick", v: 0.9, p: 0 }));
    const base = Number(sc.count) || 30 + items.length * 2;
    box = { cx: W / 2, cy, w: cw, h: ch, r: (ctx.pal.name === "editorial" ? 8 : ctx.pal.name === "playful" ? 52 : 34) * u };
    draw = (t, defs) => {
      let s = hasHead ? headline(ctx, sc.text, sc.sub, H * 0.2, t, 0).svg : "";
      const p = draw.morphed ? 1 : expoOut(prog(t, start, 0.8));
      if (p <= 0) return s;
      s += card(ctx, defs, W / 2, cy, cw, ch, p);
      const left = -cw / 2 + 36 * u, top = -ch / 2;
      s += T(sc.title || "Inbox", 700, 34 * u, left, top + 70 * u, css(ctx.pal.text)).svg;
      const shown = items.filter((_, i) => t > start + 0.35 + i * 0.3).length;
      const badge = `${base + shown} unread`;
      const bw = shape(badge, 600, 24 * u, -0.01).w + 30 * u;
      s += `<rect x="${f1(cw / 2 - 36 * u - bw)}" y="${f1(top + 42 * u)}" width="${f1(bw)}" height="${f1(40 * u)}" rx="${f1(20 * u)}" fill="${css(brand, 0.22)}"/>` +
        T(badge, 600, 24 * u, cw / 2 - 36 * u - bw / 2, top + 70 * u, css(ctx.acc(brand)), "middle").svg;
      // newest arrives at the top and pushes the rest down
      for (let i = 0; i < items.length; i++) {
        const at = start + 0.35 + i * 0.3;
        const ip = expoOut(prog(t, at, 0.6));
        if (ip <= 0) continue;
        const pos = shown - 1 - i - (1 - ip) * 0;   // index from the top
        const slide = expoOut(prog(t, at, 0.5));
        const y = top + 112 * u + pos * rowH - (1 - slide) * rowH * (i === shown - 1 ? 0.6 : 0);
        const it = items[i];
        s += `<g opacity="${f3(ip)}">` +
          `<rect x="${f1(-cw / 2 + 18 * u)}" y="${f1(y)}" width="${f1(cw - 36 * u)}" height="${f1(rowH - 14 * u)}" rx="${f1(18 * u)}" fill="${css(ctx.pal.row)}"/>` +
          `<circle cx="${f1(left + 12 * u)}" cy="${f1(y + 33 * u)}" r="${f1(6 * u)}" fill="${css(ctx.acc(brand))}"/>` +
          T(clip(it.from || "", 700, 28 * u, cw * 0.55), 700, 28 * u, left + 32 * u, y + 43 * u, css(ctx.pal.text)).svg +
          T(clip(it.text || "", 500, 23 * u, cw * 0.7), 500, 23 * u, left + 32 * u, y + 76 * u, css(ctx.pal.sub)).svg +
          T(it.time || "now", 500, 21 * u, cw / 2 - 40 * u, y + 43 * u, css(ctx.pal.faint), "end").svg + "</g>";
      }
      return s + "</g>";
    };
  }

  else if (sc.type === "chat") {
    const msgs = (sc.messages || []).slice(0, 4);
    const bw = cw * 0.72, size = 27 * u, lh = 36 * u, pad = 22 * u;
    const laid = msgs.map((m) => {
      const lines = wrap(m.text, 500, size, bw - pad * 2, 4);
      const w = Math.max(...lines.map((l) => shape(l, 500, size, -0.01).w)) + pad * 2;
      return { mine: m.from !== "customer", lines, w, h: lines.length * lh + pad * 1.4 };
    });
    const ch = Math.max(560 * u, 190 * u + laid.reduce((a, b) => a + b.h + 24 * u, 0));
    const times = [];
    let at = 0.7;
    laid.forEach((m) => { if (m.mine) at += 0.75; times.push(at); at += 0.55 + m.lines.length * 0.12; });
    laid.forEach((m, i) => {
      if (m.mine) cues.push({ t: times[i] - 0.7, s: "type", v: 0.6 });
      cues.push({ t: times[i], s: "pop", v: m.mine ? 1 : 0.8, p: m.mine ? 0.4 : -0.4 });
    });
    const cy = H / 2;
    box = { cx: W / 2, cy, w: cw, h: ch, r: (ctx.pal.name === "editorial" ? 8 : ctx.pal.name === "playful" ? 52 : 34) * u };
    draw = (t, defs) => {
      const p = draw.morphed ? 1 : expoOut(prog(t, 0.05, 0.8));
      let s = card(ctx, defs, W / 2, cy, cw, ch, p);
      const left = -cw / 2 + 36 * u, top = -ch / 2;
      // header: who's talking (the business's own assistant), and "Active"
      s += character(shapePts(sc.shape || "bubble"), left + 26 * u, top + 62 * u, 24 * u, ctx.acc(brand), true);
      s += T(clip(sc.name || "Assistant", 700, 30 * u, cw * 0.5), 700, 30 * u, left + 66 * u, top + 60 * u, css(ctx.pal.text)).svg;
      s += T(sc.role || "Customer support", 500, 22 * u, left + 66 * u, top + 90 * u, css(ctx.pal.sub)).svg;
      s += `<circle cx="${f1(cw / 2 - 128 * u)}" cy="${f1(top + 52 * u)}" r="${f1(7 * u)}" fill="${css(ctx.pal.green)}"/>` + T("Active", 600, 22 * u, cw / 2 - 112 * u, top + 60 * u, css(ctx.pal.green)).svg;
      s += T(sc.channel || "Website chat", 500, 20 * u, left, top + 150 * u, css(ctx.pal.faint)).svg;
      let y = top + 176 * u;
      laid.forEach((m, i) => {
        const bt = times[i];
        // typing dots before the business replies
        if (m.mine && t > bt - 0.7 && t < bt) {
          const dw = 92 * u, dx = cw / 2 - 36 * u - dw;
          s += `<rect x="${f1(dx)}" y="${f1(y)}" width="${f1(dw)}" height="${f1(54 * u)}" rx="${f1(27 * u)}" fill="${css(brand, 0.35)}"/>`;
          for (let k = 0; k < 3; k++) {
            const b = Math.sin((t * 9) - k * 0.9) * 0.5 + 0.5;
            s += `<circle cx="${f1(dx + 28 * u + k * 18 * u)}" cy="${f1(y + 27 * u - b * 5 * u)}" r="${f1(6 * u)}" fill="rgba(255,255,255,${f3(0.5 + b * 0.5)})"/>`;
          }
        }
        const mp = prog(t, bt, 0.45);
        if (mp > 0) {
          const k = backOut(mp);
          const x = m.mine ? cw / 2 - 36 * u - m.w : left;
          const ox = m.mine ? x + m.w : x;
          s += `<g opacity="${f3(clamp(mp * 3, 0, 1))}" transform="translate(${f1(ox)},${f1(y + m.h)}) scale(${f3(0.7 + 0.3 * k)}) translate(${f1(-ox)},${f1(-y - m.h)})">` +
            `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(m.w)}" height="${f1(m.h)}" rx="${f1(26 * u)}" fill="${m.mine ? css(brand) : css(ctx.pal.row)}"/>` +
            m.lines.map((l, li) => T(l, 500, size, x + pad, y + pad * 0.7 + size + li * lh, m.mine && lum(brand) > 0.6 ? "#111" : css(ctx.pal.text)).svg).join("") + "</g>";
        }
        if (t > bt - 0.7 || !m.mine) y += m.h + 24 * u;
      });
      return s + "</g>";
    };
  }

  else if (sc.type === "calendar") {
    const slots = (sc.slots || []).slice(0, 4);
    while (slots.length < 3) slots.push({ time: ["9:00 AM", "10:00 AM", "2:00 PM"][slots.length], taken: slots.length === 0 });
    const pick = clamp(Number.isInteger(sc.pick) ? sc.pick : slots.findIndex((x) => !x.taken), 0, slots.length - 1);
    const day = clamp(Number.isInteger(sc.day) ? sc.day : 5, 0, 6);
    const rowH = 82 * u, ch = 330 * u + rowH * slots.length + 90 * u;
    cues.push({ t: 0.75, s: "tick", v: 0.7 }, { t: 1.15, s: "tick", v: 0.9 });
    slots.forEach((_, i) => cues.push({ t: 1.2 + i * 0.12, s: "tick", v: 0.35 }));
    cues.push({ t: 1.95, s: "click", v: 0.9 }, { t: 2.55, s: "chime", v: 0.8 });
    const today = new Date(); const mon = new Date(today); mon.setDate(today.getDate() - ((today.getDay() + 6) % 7) + 7);
    box = { cx: W / 2, cy: H / 2, w: cw, h: ch, r: (ctx.pal.name === "editorial" ? 8 : ctx.pal.name === "playful" ? 52 : 34) * u };
    draw = (t, defs) => {
      const p = draw.morphed ? 1 : expoOut(prog(t, 0.05, 0.8));
      let s = card(ctx, defs, W / 2, H / 2, cw, ch, p);
      const left = -cw / 2 + 36 * u, top = -ch / 2;
      s += character(shapePts(sc.shape || "bean"), left + 26 * u, top + 62 * u, 24 * u, ctx.acc(brand), true);
      s += T(clip(sc.name || "Bookings", 700, 30 * u, cw * 0.6), 700, 30 * u, left + 66 * u, top + 60 * u, css(ctx.pal.text)).svg;
      s += T(sc.role || "Checking availability", 500, 22 * u, left + 66 * u, top + 90 * u, css(ctx.pal.sub)).svg;
      // week strip, the selector glides to the day
      const dw = (cw - 72 * u) / 7;
      const sel = inOut(prog(t, 0.6, 0.6)) * day;
      const sx = left + dw * sel;
      s += `<rect x="${f1(sx + 6 * u)}" y="${f1(top + 126 * u)}" width="${f1(dw - 12 * u)}" height="${f1(106 * u)}" rx="${f1(22 * u)}" fill="${css(brand)}" opacity="${f3(prog(t, 0.45, 0.3))}"/>`;
      "MTWTFSS".split("").forEach((d, i) => {
        const dt = new Date(mon); dt.setDate(mon.getDate() + i);
        const on = Math.abs(sel - i) < 0.5 && t > 0.6;
        s += T(d, 600, 20 * u, left + dw * i + dw / 2, top + 162 * u, on ? "#fff" : css(ctx.pal.faint), "middle").svg +
          T(String(dt.getDate()), 700, 32 * u, left + dw * i + dw / 2, top + 208 * u, on ? "#fff" : css(ctx.pal.text), "middle").svg;
      });
      // time slots
      slots.forEach((sl, i) => {
        const y = top + 260 * u + i * rowH;
        const ip = quartOut(prog(t, 1.2 + i * 0.12, 0.5));
        if (ip <= 0) return;
        const chosen = i === pick;
        const fill = chosen ? inOut(prog(t, 1.95, 0.4)) : 0;
        s += `<g opacity="${f3(ip)}" transform="translate(0,${f1((1 - ip) * 20 * u)})">` +
          `<rect x="${f1(-cw / 2 + 24 * u)}" y="${f1(y)}" width="${f1(cw - 48 * u)}" height="${f1(rowH - 14 * u)}" rx="${f1(16 * u)}" fill="${css(ctx.pal.row)}"/>` +
          (fill > 0 ? `<rect x="${f1(-cw / 2 + 24 * u)}" y="${f1(y)}" width="${f1((cw - 48 * u) * fill)}" height="${f1(rowH - 14 * u)}" rx="${f1(16 * u)}" fill="${css(brand)}"/>` : "") +
          T(sl.time, 600, 27 * u, left + 6 * u, y + 45 * u, sl.taken ? css(ctx.pal.faint) : css(ctx.pal.text)).svg +
          (sl.taken ? `<line x1="${f1(left + 6 * u)}" x2="${f1(left + 6 * u + shape(sl.time, 600, 27 * u, -0.01).w)}" y1="${f1(y + 36 * u)}" y2="${f1(y + 36 * u)}" stroke="${css(ctx.pal.faint)}" stroke-width="${f1(2 * u)}"/>` : "") +
          T(sl.taken ? "Booked" : chosen && fill > 0.5 ? (sc.who || "Booked") : "Available", 500, 21 * u, cw / 2 - 44 * u, y + 44 * u, sl.taken ? css(ctx.pal.faint) : chosen && fill > 0.5 ? "#fff" : css(ctx.pal.green), "end").svg + "</g>";
      });
      // the confirmation row
      const bp = prog(t, 2.45, 0.7);
      if (bp > 0) {
        const y = top + 260 * u + slots.length * rowH + 40 * u;
        s += confetti(ctx, left + 22 * u, y, prog(t, 2.6, 1), 3) + `<g opacity="${f3(clamp(bp * 2, 0, 1))}">` + checkMark(left + 22 * u, y, 22 * u, bp, ctx.pal.green) +
          T(sc.done || "Booked", 700, 28 * u, left + 62 * u, y + 2 * u, css(ctx.pal.text)).svg +
          T(clip(sc.detail || `${slots[pick].time}`, 500, 21 * u, cw * 0.7), 500, 21 * u, left + 62 * u, y + 32 * u, css(ctx.pal.sub)).svg + "</g>";
      }
      return s + "</g>";
    };
  }

  else if (sc.type === "feed") {
    const items = (sc.items || []).slice(0, 5);
    const rowH = 118 * u, gap = 26 * u;
    const hasHead = !!(sc.text || sc.sub);
    const listH = items.length * rowH + (items.length - 1) * gap;
    const top0 = (hasHead ? H * 0.6 : H / 2) - listH / 2;
    const start = hasHead ? 0.55 : 0.1;
    items.forEach((_, i) => cues.push({ t: start + i * 0.42 + 0.3, s: "tick", v: 1 }));
    const colors = [brand, [245, 158, 11], [62, 123, 234], [34, 197, 94], [168, 85, 247]];
    draw = (t, defs) => {
      let s = hasHead ? headline(ctx, sc.text, sc.sub, H * 0.21, t, 0).svg : "";
      // the line joining the jobs, with a light travelling down it
      const lineP = prog(t, start + 0.2, items.length * 0.42);
      if (items.length > 1 && lineP > 0) {
        const x = W / 2 - cw / 2 + 60 * u, y1 = top0 + rowH / 2, y2 = top0 + listH - rowH / 2;
        s += `<line x1="${f1(x)}" x2="${f1(x)}" y1="${f1(y1)}" y2="${f1(y1 + (y2 - y1) * lineP)}" stroke="${css(brand, 0.45)}" stroke-width="${f1(3 * u)}"/>`;
        const dy = y1 + (y2 - y1) * ((t * 0.6) % 1);
        if (lineP >= 1) s += `<circle cx="${f1(x)}" cy="${f1(dy)}" r="${f1(6 * u)}" fill="${css(ctx.acc(brand))}"/><circle cx="${f1(x)}" cy="${f1(dy)}" r="${f1(16 * u)}" fill="${css(ctx.acc(brand), 0.25)}"/>`;
      }
      items.forEach((it, i) => {
        const at = start + i * 0.42;
        const p = expoOut(prog(t, at, 0.7));
        if (p <= 0) return;
        const y = top0 + i * (rowH + gap);
        const x0 = W / 2 - cw / 2;
        s += `<g opacity="${f3(p)}" transform="translate(${f1((1 - p) * -40 * u)},0)">` +
          rowChrome(ctx, defs, x0, y, cw, rowH) +
          (() => {
            const b = Math.sin(Math.PI * prog(t, at + 0.15, 0.45)), cx = x0 + 60 * u, cy = y + rowH / 2;
            return `<g transform="translate(${f1(cx)},${f1(cy - b * 10 * u)}) scale(${f3(1 - b * 0.08)},${f3(1 + b * 0.12)}) translate(${f1(-cx)},${f1(-cy)})">` +
              character(shapePts(it.shape || "circle"), cx, cy, 28 * u, ctx.acc(hex(it.color) || colors[i % colors.length]), it.face !== false) + "</g>";
          })() +
          T(clip(it.title || "", 700, 29 * u, cw * 0.62), 700, 29 * u, x0 + 112 * u, y + 52 * u, css(ctx.pal.text)).svg +
          T(clip(it.sub || "", 500, 21 * u, cw * 0.62), 500, 21 * u, x0 + 112 * u, y + 84 * u, css(ctx.pal.sub)).svg +
          checkMark(x0 + cw - 56 * u, y + rowH / 2, 20 * u, prog(t, at + 0.3, 0.5), ctx.pal.green) +
          confetti(ctx, x0 + cw - 56 * u, y + rowH / 2, prog(t, at + 0.45, 0.9), i + 1) + "</g>";
      });
      return s;
    };
  }

  else if (sc.type === "team" || sc.type === "icons") {
    // characters (or icons) that morph from one into the next
    const list = (sc.items || []).slice(0, 7).map((x, i) => ({
      shape: SHAPES[x.shape] ? x.shape : ["bean", "sprout", "flame", "gem", "bubble", "star", "circle"][i % 7],
      color: hex(x.color) || [brand, [34, 197, 94], [236, 72, 153], [168, 85, 247], [239, 68, 68], [245, 158, 11], [62, 123, 234]][i % 7],
      label: x.label || "", sub: x.sub || "",
    }));
    if (!list.length) list.push({ shape: "circle", color: brand, label: "", sub: "" });
    const hasHead = !!(sc.text || sc.sub);
    const start = hasHead ? 0.45 : 0.1;
    const hold = Math.max(0.45, (DUR.team - start - 0.6) / list.length);
    const morphLen = Math.min(0.38, hold * 0.6);
    list.forEach((_, i) => { if (i) cues.push({ t: start + i * hold - morphLen, s: "morph", v: 0.9 }); });
    cues.push({ t: start, s: "pop", v: 0.7 });
    const face = sc.type === "team" || sc.faces;
    const aligned = [];
    list.forEach((it, i) => { aligned.push(i ? alignTo(aligned[i - 1], shapePts(it.shape)) : shapePts(it.shape)); });
    const R = 150 * u, cy = hasHead ? H * 0.56 : H * 0.47;
    draw = (t) => {
      let s = hasHead ? headline(ctx, sc.text, sc.sub, H * 0.2, t, 0).svg : "";
      const lt = t - start;
      if (lt < 0) return s;
      let idx = Math.min(list.length - 1, Math.floor(lt / hold));
      const inHold = lt - idx * hold;
      // morph runs over the end of each hold into the next shape
      let pts = aligned[idx], color = list[idx].color, k = 0;
      const next = idx + 1 < list.length ? idx + 1 : -1;
      if (next >= 0 && inHold > hold - morphLen) {
        k = inOut((inHold - (hold - morphLen)) / morphLen);
        pts = aligned[idx].map((p, i) => [p[0] + (aligned[next][i][0] - p[0]) * k, p[1] + (aligned[next][i][1] - p[1]) * k]);
        color = mix(list[idx].color, list[next].color, k);
      }
      const intro = backOut(prog(lt, 0, 0.55));
      const squish = Math.sin(Math.PI * k) * 0.08;
      const bob = Math.sin(t * 2.6) * 8 * u;
      // the glow under the character
      s += `<ellipse cx="${f1(W / 2)}" cy="${f1(cy + R * 1.35)}" rx="${f1(R * 0.9)}" ry="${f1(R * 0.16)}" fill="${css(color, 0.18)}"/>`;
      // the neighbours, dim, either side
      [-1, 1].forEach((d) => {
        const j = (k > 0.5 ? idx + 1 : idx) + d;
        if (j < 0 || j >= list.length) return;
        s += `<g opacity="${f3(0.32 * intro)}">${character(shapePts(list[j].shape), W / 2 + d * W * 0.36, cy + 20 * u, R * 0.34, list[j].color, face, list[j].shape === "sprout")}</g>`;
      });
      s += `<g transform="translate(${f1(W / 2)},${f1(cy + bob)}) scale(${f3(intro * (1 + squish))},${f3(intro * (1 - squish))}) translate(${f1(-W / 2)},${f1(-cy)})">` +
        character(pts, W / 2, cy, R, color, face, list[k > 0.5 && next >= 0 ? next : idx].shape === "sprout" && (k < 0.15 || k > 0.85)) + "</g>";
      // label crossfades with the morph
      const li = k > 0.5 && next >= 0 ? next : idx;
      const lo = 1 - Math.sin(Math.PI * k);
      if (list[li].label) s += `<g opacity="${f3(lo * prog(lt, 0.2, 0.4))}">` + T(clip(list[li].label, 700, 50 * u, W * 0.8), 700, 50 * u, W / 2, cy + R * 1.75, css(ctx.pal.text), "middle").svg +
        (list[li].sub ? T(clip(list[li].sub, 500, 28 * u, W * 0.8), 500, 28 * u, W / 2, cy + R * 1.75 + 46 * u, css(ctx.acc(list[li].color)), "middle").svg : "") + "</g>";
      return s;
    };
  }

  else if (sc.type === "stat") {
    const raw = String(sc.value || "").trim();
    const mm = raw.match(/^([^\d-]*)(-?[\d,.]+)(.*)$/);
    const target = mm ? parseFloat(mm[2].replace(/,/g, "")) : NaN;
    const dec = mm && mm[2].includes(".") ? mm[2].split(".")[1].length : 0;
    cues.push({ t: 0.1, s: "whoosh", v: 0.5 }, { t: 1.45, s: "tick", v: 1 });
    draw = (t) => {
      const p = expoOut(prog(t, 0.1, 1.35));
      let txt = raw;
      if (mm && isFinite(target)) txt = mm[1] + (target * p).toLocaleString("en-AU", { minimumFractionDigits: dec, maximumFractionDigits: dec }) + mm[3];
      const o = quartOut(prog(t, 0.05, 0.5));
      let s = `<g opacity="${f3(o)}">` + T(txt, 800, 230 * u, W / 2, H / 2 + 40 * u, css(ctx.acc(brand)), "middle").svg + "</g>";
      if (sc.label) {
        const lp = quartOut(prog(t, 0.6, 0.7));
        s += `<g opacity="${f3(lp)}">` + wrap(sc.label, 600, 46 * u, W * 0.8, 2).map((l, i) => T(l, 600, 46 * u, W / 2, H / 2 + 150 * u + i * 58 * u + (1 - lp) * 20 * u, css(ctx.pal.sub), "middle").svg).join("") + "</g>";
      }
      return s;
    };
  }

  else if (sc.type === "logo") {
    cues.push({ t: 0, s: "riser", v: 0.9, len: 0.6 }, { t: 0.62, s: "impact", v: 1 });
    ctx.beatAt(0.62);   // the music drops in with the logo
    const name = String(sc.text || ctx.business || "").trim();
    draw = (t, defs) => {
      let s = "";
      const cy = H / 2 - (sc.sub ? 30 * u : 0);
      // the light streak: a thin bright line that shoots out from the middle
      const lp = expoOut(prog(t, 0.05, 0.6));
      const fade = 1 - prog(t, 0.7, 0.6);
      if (lp > 0 && fade > 0) {
        const id = `gl${ctx.uid()}`;
        defs.push(`<linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="${css(ctx.acc(brand))}" stop-opacity="0"/><stop offset=".5" stop-color="${ctx.pal.light ? css(ctx.brandInk) : "#fff"}"/><stop offset="1" stop-color="${css(ctx.acc(brand))}" stop-opacity="0"/></linearGradient>`);
        const lw = W * 1.1 * lp;
        s += `<rect x="${f1(W / 2 - lw / 2)}" y="${f1(cy - 3 * u)}" width="${f1(lw)}" height="${f1(6 * u)}" fill="url(#${id})" opacity="${f3(fade)}"/>` +
          `<rect x="${f1(W / 2 - lw / 2)}" y="${f1(cy - 22 * u)}" width="${f1(lw)}" height="${f1(44 * u)}" fill="url(#${id})" opacity="${f3(fade * 0.25)}"/>`;
      }
      // the mark lands with the hit, then the name slides out from it
      const mp = prog(t, 0.55, 0.55);
      if (mp > 0) {
        const k = 1.25 - 0.25 * expoOut(mp);
        const nameW = name ? shape(name, 700, 76 * u, -0.025).w : 0;
        const slide = inOut(prog(t, 1.0, 0.6));
        const markW = ctx.logo ? 110 * u : 0;
        const total = markW + (name ? 24 * u + nameW : 0);
        const mx = W / 2 - (total / 2) * slide - (markW / 2) * (1 - slide);
        if (ctx.logo) {
          const lh = markW * ctx.logo.h / ctx.logo.w;
          s += `<g opacity="${f3(clamp(mp * 2.5, 0, 1))}" transform="translate(${f1(mx + markW / 2)},${f1(cy)}) scale(${f3(k)})"><image href="${ctx.logo.href}" x="${f1(-markW / 2)}" y="${f1(-lh / 2)}" width="${f1(markW)}" height="${f1(lh)}"/></g>`;
        }
        if (name) {
          const no = ctx.logo ? slide : expoOut(mp);
          s += `<g opacity="${f3(no)}">` + T(name, 700, 76 * u, ctx.logo ? mx + markW + 24 * u : W / 2 - nameW / 2, cy + 27 * u, ctx.pal.light ? css(ctx.pal.text) : "#fff").svg + "</g>";
        }
        if (sc.sub) {
          const sp = quartOut(prog(t, 1.4, 0.7));
          s += `<g opacity="${f3(sp)}">` + T(clip(sc.sub, 600, 38 * u, W * 0.84), 600, 38 * u, W / 2, cy + 110 * u + (1 - sp) * 16 * u, css(ctx.acc(brand)), "middle").svg + "</g>";
        }
      }
      return s;
    };
  }

  else {
    // end: the stage turns brand colour, name + logo, a cursor presses the
    // button, it becomes a tick, and the website appears underneath
    const name = String(sc.text || ctx.business || "").trim();
    const cta = String(sc.sub || "Get started").trim().slice(0, 24);
    const url = String(sc.url || ctx.website || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
    cues.push({ t: 0.0, s: "whoosh", v: 0.8, len: 0.6 }, { t: 1.75, s: "click", v: 1.2 }, { t: 2.05, s: "chime", v: 1 });
    const top = mix(brand, [255, 255, 255], 0.12), bottom = mix(brand, [0, 0, 0], 0.08);
    const white = ctx.pal.light;   // the white looks keep their white background
    const ink = white ? ctx.pal.text : lum(brand) > 0.62 ? [17, 17, 17] : [255, 255, 255];
    const btnFill = white ? ctx.brandInk : [255, 255, 255];
    const btnText = white ? (lum(ctx.brandInk) > 0.62 ? [17, 17, 17] : [255, 255, 255]) : mix(brand, [0, 0, 0], 0.1);
    const tickCol = white ? btnText : brand;
    draw = (t, defs) => {
      const bgp = inOut(prog(t, 0, 0.6));
      const id = `eg${ctx.uid()}`;
      defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${css(top)}"/><stop offset="1" stop-color="${css(bottom)}"/></linearGradient>`);
      let s = white ? "" : `<rect width="${W}" height="${H}" fill="url(#${id})" opacity="${f3(bgp)}"/>`;
      const cy = H / 2 - 40 * u;
      const np = expoOut(prog(t, 0.3, 0.8));
      const nameW = name ? shape(name, 700, 70 * u, -0.025).w : 0;
      const markW = ctx.logo ? 92 * u : 0;
      const total = markW + (name ? (markW ? 20 * u : 0) + nameW : 0);
      let x = W / 2 - total / 2;
      s += `<g opacity="${f3(np)}" transform="translate(0,${f1((1 - np) * 30 * u)})">`;
      if (ctx.logo) {
        const lh = markW * ctx.logo.h / ctx.logo.w;
        s += `<image href="${white ? ctx.logo.href : ctx.logo.white || ctx.logo.href}" x="${f1(x)}" y="${f1(cy - lh / 2)}" width="${f1(markW)}" height="${f1(lh)}"/>`;
        x += markW + 20 * u;
      }
      if (name) s += T(name, 700, 70 * u, x, cy + 25 * u, css(ink)).svg;
      s += "</g>";
      // the button, then the press, then the tick
      const bp = backOut(prog(t, 0.7, 0.55));
      if (bp > 0) {
        const tw = shape(cta, 600, 34 * u, -0.01).w;
        const bw0 = tw + 90 * u, bh = 92 * u, by = cy + 150 * u;
        const press = 1 - 0.08 * Math.sin(Math.PI * prog(t, 1.72, 0.18));
        const morph = inOut(prog(t, 1.85, 0.35));
        const bw = bw0 + (bh - bw0) * morph;
        s += `<g transform="translate(${f1(W / 2)},${f1(by)}) scale(${f3(bp * press)})">` +
          `<rect x="${f1(-bw / 2)}" y="${f1(-bh / 2)}" width="${f1(bw)}" height="${f1(bh)}" rx="${f1(ctx.pal.name === "editorial" ? 10 * u : bh / 2)}" fill="${css(btnFill)}"/>`;
        if (morph < 0.5) s += `<g opacity="${f3(1 - morph * 2)}">` + T(cta, 600, 34 * u, 0, 12 * u, css(btnText), "middle").svg + "</g>";
        const cp = prog(t, 2.0, 0.45);
        if (cp > 0) {
          const len = bh;
          s += `<path d="M${f1(-bh * 0.2)} ${f1(bh * 0.02)} L${f1(-bh * 0.05)} ${f1(bh * 0.17)} L${f1(bh * 0.22)} ${f1(-bh * 0.15)}" fill="none" stroke="${css(tickCol)}" stroke-width="${f1(bh * 0.1)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${f1(len)}" stroke-dashoffset="${f1(len * (1 - expoOut(cp)))}"/>`;
        }
        s += "</g>" + confetti(ctx, W / 2, by, prog(t, 1.9, 1.1), 7);
        // the cursor glides in, clicks, and leaves
        const cin = inOut(prog(t, 0.95, 0.75)), cout = inOut(prog(t, 2.0, 0.5));
        if (cin > 0 && cout < 1) {
          const cx = W / 2 + 120 * u * (1 - cin) + 40 * u * (1 - cin) + 30 * u + cout * 160 * u;
          const cyy = by + 260 * u * (1 - cin) + 22 * u + cout * 200 * u;
          const ck = 1 - 0.12 * Math.sin(Math.PI * prog(t, 1.72, 0.18));
          s += `<g opacity="${f3(1 - cout)}" transform="translate(${f1(cx)},${f1(cyy)}) scale(${f3(ck * u * 1.6)})">` +
            `<path d="M0 0 L0 30 L8 23 L13 34 L18 32 L13 21 L23 21 Z" fill="#111" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></g>`;
        }
        if (url) {
          const up = quartOut(prog(t, 2.2, 0.6));
          s += `<g opacity="${f3(up)}">` + T(url, 600, 32 * u, W / 2, by + 120 * u + (1 - up) * 14 * u, css(ink, 0.9), "middle").svg + "</g>";
        }
      }
      return s;
    };
  }

  draw.cues = cues;
  draw.box = box;
  return draw;
}

// tiny motes drifting up through the scene: light ones on the dark stage,
// soft brand-coloured ones on white
function motes(ctx, t) {
  const { W, H, u } = ctx;
  const col = ctx.pal.light ? css(ctx.brandInk) : "#fff";
  let s = "";
  for (let i = 0; i < 22; i++) {
    const r1 = Math.sin(i * 91.7) * 43758.5453, rnd = r1 - Math.floor(r1);
    const r2 = Math.sin(i * 12.3) * 9631.17, rnd2 = r2 - Math.floor(r2);
    const sp = 0.012 + rnd2 * 0.03;
    const y = H * (1.05 - ((rnd + t * sp) % 1.1));
    const x = W * rnd2 + Math.sin(t * 0.6 + i) * 18 * u;
    const a = (ctx.pal.light ? 0.10 : 0.16) * (0.5 + 0.5 * Math.sin(t * 1.3 + i * 2));
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1((2 + rnd * 4) * u)}" fill="${col}" opacity="${f3(a)}"/>`;
  }
  return s;
}

// The stage behind every scene, per look.
function background(ctx, t, total, defs) {
  return backgroundBase(ctx, t, total, defs) + (ctx.pal.name === "editorial" ? "" : motes(ctx, t));
}
function backgroundBase(ctx, t, total, defs) {
  const { W, H, u } = ctx;
  const look = ctx.pal.name;
  const bg = `<rect width="${W}" height="${H}" fill="${css(ctx.pal.bg)}"/>`;
  if (look === "studio") {
    // white, with the faintest brand glow drifting at the top
    const x1 = W * (0.4 + 0.2 * Math.sin(t * 0.3));
    defs.push(`<radialGradient id="pg1" cx="${f1(x1)}" cy="${f1(-H * 0.05)}" r="${f1(H * 0.6)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${css(ctx.brandInk)}" stop-opacity=".10"/><stop offset="1" stop-color="${css(ctx.brandInk)}" stop-opacity="0"/></radialGradient>`);
    return bg + `<rect width="${W}" height="${H}" fill="url(#pg1)"/>`;
  }
  if (look === "editorial") {
    // paper with a thin grid, and a running folio line at the top
    let g = "";
    const step = 90 * u;
    for (let x = step; x < W; x += step) g += `<line x1="${f1(x)}" x2="${f1(x)}" y1="0" y2="${H}" stroke="rgba(0,0,0,.045)" stroke-width="${f1(1.5 * u)}"/>`;
    for (let y = step; y < H; y += step) g += `<line y1="${f1(y)}" y2="${f1(y)}" x1="0" x2="${W}" stroke="rgba(0,0,0,.045)" stroke-width="${f1(1.5 * u)}"/>`;
    const name = String(ctx.business || "").toUpperCase();
    const folio = name ? T(clip(name, 700, 22 * u, W * 0.5), 700, 22 * u, W * 0.07, 90 * u, css(ctx.pal.text)).svg : "";
    const no = T(String(Math.min(9, Math.floor(t / Math.max(1, total) * 6) + 1)).padStart(2, "0") + " / 06", 600, 22 * u, W * 0.93, 90 * u, css(ctx.pal.sub), "end").svg;
    return bg + g + `<rect x="${f1(W * 0.07)}" y="${f1(108 * u)}" width="${f1(W * 0.86)}" height="${f1(3 * u)}" fill="${css(ctx.pal.text)}"/>` + folio + no;
  }
  if (look === "playful") {
    // three pastel blobs that slowly morph between soft shapes and drift
    const tints = [mix(ctx.brandInk, [255, 255, 255], 0.78), [255, 226, 170], [255, 205, 225]];
    const names = ["bean", "cloud", "circle", "drop", "heart"];
    let s = bg;
    [[0.1, 0.1, 0.2], [0.92, 0.52, 0.17], [0.16, 0.9, 0.21]].forEach(([fx, fy, fr], i) => {
      const ph = t * 0.22 + i * 1.7;
      const a = names[Math.floor(ph) % names.length], b2 = names[(Math.floor(ph) + 1) % names.length];
      const k = inOut(ph - Math.floor(ph));
      const A = shapePts(a), B = alignTo(A, shapePts(b2));
      const pts = A.map((q, j) => [q[0] + (B[j][0] - q[0]) * k, q[1] + (B[j][1] - q[1]) * k]);
      const cx = W * fx + Math.sin(t * 0.4 + i) * 30 * u, cy = H * fy + Math.cos(t * 0.35 + i) * 30 * u;
      s += `<path d="${smoothD(pts, cx, cy, W * fr)}" fill="${css(tints[i])}" opacity=".5" transform="rotate(${f1(t * 6 * (i % 2 ? 1 : -1))} ${f1(cx)} ${f1(cy)})"/>`;
    });
    return s;
  }
  const b = ctx.acc(ctx.brand);
  const g1 = mix(b, [40, 70, 200], 0.4), g2 = mix(b, [110, 60, 200], 0.6);
  const x1 = W * (0.35 + 0.15 * Math.sin(t * 0.35)), y1 = H * (0.05 + 0.03 * Math.cos(t * 0.3));
  const x2 = W * (0.65 + 0.12 * Math.cos(t * 0.27)), y2 = H * (0.92 + 0.03 * Math.sin(t * 0.33));
  defs.push(`<radialGradient id="pg1" cx="${f1(x1)}" cy="${f1(y1)}" r="${f1(H * 0.55)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${css(g1)}" stop-opacity=".42"/><stop offset="1" stop-color="${css(g1)}" stop-opacity="0"/></radialGradient>`);
  defs.push(`<radialGradient id="pg2" cx="${f1(x2)}" cy="${f1(y2)}" r="${f1(H * 0.5)}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${css(g2)}" stop-opacity=".32"/><stop offset="1" stop-color="${css(g2)}" stop-opacity="0"/></radialGradient>`);
  return bg + `<rect width="${W}" height="${H}" fill="url(#pg1)"/><rect width="${W}" height="${H}" fill="url(#pg2)"/>`;
}

// What the AI is told it can use. Every scene is built from the business's
// real details: their team, services, hours and customers' typical questions.
const SCENE_GUIDE = `Scene types (the "premium" style: dark stage, product-style cards that build themselves, characters that shape-morph, sound on every beat):
- {"type":"headline","text":"white line, under 5 words","sub":"grey second line, under 5 words"}
- {"type":"inbox","text":"headline","sub":"second line","title":"Inbox","items":[{"from":"a customer's first name or 'Website form'","text":"what they asked, under 6 words","time":"11:58 PM"}]} (3-5 items: the messages piling up)
- {"type":"chat","name":"the assistant's name","role":"e.g. Customer support","shape":"bubble","messages":[{"from":"customer","text":"..."},{"from":"business","text":"..."}]} (2-4 short messages: a customer asks, the business answers with real info)
- {"type":"calendar","name":"e.g. Harper","role":"Checking availability","slots":[{"time":"9:00 AM","taken":true},{"time":"10:00 AM"}],"pick":1,"who":"customer first name","detail":"Sat · 10:00 AM · Sarah"} (3-4 slots; one gets booked)
- {"type":"feed","text":"headline","sub":"second line","items":[{"title":"Booked · Sat 10am","sub":"who did it · where","shape":"bean"}]} (3-5 finished jobs, each gets a tick)
- {"type":"team","text":"headline","sub":"second line","items":[{"shape":"bean","label":"name","sub":"role"}]} (2-6 characters that morph into each other: the AI team, or the business's own staff)
- {"type":"icons","text":"headline","sub":"second line","items":[{"shape":"heart","label":"a service","sub":"short detail"}]} (2-6 services as morphing icons)
- {"type":"stat","value":"e.g. 24/7 or 4.9★ or $49","label":"what it means"} (only real numbers)
- {"type":"logo","text":"business name","sub":"their tagline or a 3-6 word promise"} (the logo hit: the music drops here, use it 2nd or 3rd)
- {"type":"image","caption":"short line","photo":"describe an AI picture"} or with "upload"/"file" for their own photo
- {"type":"end","text":"business name","sub":"button text, 1-3 words","url":"their website"} (always last)
Every scene also takes "say": the voiceover line a woman narrator speaks over that scene. Under 14 words, natural and spoken, in the business's own tone; together the lines make one flowing script (a hook first, the business's name at the logo, a call to action with the website at the end). Never just read out the on-screen words.
Shapes: ${Object.keys(SHAPES).join(", ")}. The AI team's own shapes: receptionist bean, social sprout, sales flame, manager gem, support bubble, web star.
A great video: a hook (headline or inbox), the logo hit, then 2-3 scenes showing the business actually working for its customers, then the end card. 5-7 scenes, about 15-25 seconds.`;

module.exports = { build, SCENE_GUIDE, LOOKS, onDark, onLight, background, DUR, SHAPES: Object.keys(SHAPES), TEAM_SHAPE, hex };
