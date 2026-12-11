// The website's chat box is tiny and types each reply out, so replies there
// are kept to a couple of sentences no matter what the model writes. The
// prompt asks for short answers; this makes sure of it.
//
// Keeps whole sentences while they fit under the word limit. If even the
// first sentence is too long, it is cut at the last comma (or word) that
// fits and closed off properly, so it still reads as a finished thought.
function brief(text, maxWords = 45) {
  const clean = String(text || "")
    .replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1")
    .replace(/^#{1,6}\s+/gm, "").replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\s*\n+\s*/g, " ").replace(/\s{2,}/g, " ").trim();
  if (!clean) return clean;
  const words = (s) => (s.match(/\S+/g) || []).length;
  if (words(clean) <= maxWords) return clean;

  const sentences = clean.match(/[^.!?]+[.!?]+(?:["')\]]+)?\s*|[^.!?]+$/g) || [clean];
  let out = "";
  for (const s of sentences) {
    if (words(out + s) > maxWords) break;
    out += s;
  }
  out = out.trim();
  if (out) return out;

  // the first sentence alone is too long: cut it inside
  const first = sentences[0].trim().split(/\s+/).slice(0, maxWords).join(" ");
  const comma = first.lastIndexOf(",");
  const cut = comma > first.length * 0.5 ? first.slice(0, comma) : first.replace(/[,;:\s]+\S*$/, "");
  return cut.replace(/[,;:\s]+$/, "") + ".";
}

module.exports = { brief };
