// A strict whitelist cleaner for AI-drawn chat characters. These SVGs end up
// on customers' public websites, so nothing survives except plain drawing:
// shapes, groups and gradients. No scripts, no event handlers, no links, no
// external references, no text, no foreignObject, no CSS. The output is
// rebuilt from parsed tokens — nothing is passed through verbatim.

const TAGS = new Set(["svg", "g", "defs", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "lineargradient", "radialgradient", "stop"]);
const ATTRS = new Set([
  "viewbox", "xmlns", "id", "class", "d", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy",
  "width", "height", "points", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
  "opacity", "fill-opacity", "stroke-opacity", "fill-rule", "clip-rule", "transform", "offset", "stop-color", "stop-opacity",
  "gradientunits", "gradienttransform", "spreadmethod",
]);
const CANON = { viewbox: "viewBox", lineargradient: "linearGradient", radialgradient: "radialGradient", gradientunits: "gradientUnits", gradienttransform: "gradientTransform", spreadmethod: "spreadMethod" };
const SAFE_VALUE = /^[#\w\s.,%()\-+:/]*$/;

function cleanValue(name, v) {
  v = String(v).trim();
  if (v.length > 4000) return null;
  if (!SAFE_VALUE.test(v)) return null;
  const low = v.toLowerCase();
  if (/javascript|data:|expression|@import|\\/.test(low)) return null;
  if (low.includes("url(") && !/^url\(#[\w-]+\)$/.test(low)) return null; // only local gradient refs
  if (name === "xmlns" && v !== "http://www.w3.org/2000/svg") return null;
  if (name === "class" && !/^[\w\s-]+$/.test(v)) return null;
  return v;
}

function clean(input) {
  const src = String(input || "");
  const start = src.search(/<svg[\s>]/i);
  const end = src.toLowerCase().lastIndexOf("</svg>");
  if (start < 0 || end < 0) return null;
  const body = src.slice(start, end + 6).replace(/<!--[\s\S]*?-->/g, "");
  if (body.length > 60000) return null;
  const out = [];
  const stack = [];
  const re = /<\s*(\/)?\s*([a-zA-Z]+)([^>]*?)(\/)?\s*>/g;
  let m, svgCount = 0;
  while ((m = re.exec(body))) {
    const closing = !!m[1], tag = m[2].toLowerCase(), self = !!m[4];
    if (!TAGS.has(tag)) {
      // a forbidden element: skip it and everything inside it
      if (!closing && !self) {
        const close = new RegExp("<\\s*/\\s*" + m[2] + "\\s*>", "ig");
        close.lastIndex = re.lastIndex;
        const c = close.exec(body);
        if (c) re.lastIndex = close.lastIndex;
      }
      continue;
    }
    const name = CANON[tag] || tag;
    if (closing) {
      if (stack.length && stack[stack.length - 1] === name) { stack.pop(); out.push("</" + name + ">"); }
      continue;
    }
    if (tag === "svg" && ++svgCount > 1) continue;
    const attrs = [];
    const ar = /([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = ar.exec(m[3]))) {
      const an = a[1].toLowerCase();
      if (!ATTRS.has(an)) continue;
      const v = cleanValue(an, a[3] != null ? a[3] : a[4]);
      if (v != null) attrs.push((CANON[an] || an) + '="' + v + '"');
    }
    if (tag === "svg") {
      const rest = attrs.filter((x) => !/^(viewBox|xmlns|width|height)=/.test(x));
      const vb = (attrs.find((x) => x.startsWith("viewBox=")) || "").slice(9, -1);
      out.push('<svg viewBox="' + (/^-?[\d.]+(\s+-?[\d.]+){3}$/.test(vb.trim()) ? vb.trim() : "0 0 64 64") + '" xmlns="http://www.w3.org/2000/svg"' + (rest.length ? " " + rest.join(" ") : "") + ">");
      stack.push("svg");
      continue;
    }
    out.push("<" + name + (attrs.length ? " " + attrs.join(" ") : "") + (self ? "/>" : ">"));
    if (!self) stack.push(name);
  }
  while (stack.length) out.push("</" + stack.pop() + ">");
  const svg = out.join("");
  // must actually draw something
  if (!/<(path|rect|circle|ellipse|polygon|polyline|line)\b/.test(svg)) return null;
  return svg;
}

module.exports = { clean };
