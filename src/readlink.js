/* read_link: open one web page and hand its words to the AI.

   For links people paste or drag into a chat — an article, a competitor's
   page, a product listing, a YouTube description. Unlike ingest_website it
   saves nothing; it just reads.

   Same rule as the webhook connectors: only public http(s) addresses. Each
   redirect hop is checked again, because "public URL that redirects to
   169.254.169.254" is the classic way round a check done once. */
const { assertSafeUrl } = require("./connectors");

const MAX_BYTES = 1.5 * 1024 * 1024;
const MAX_CHARS = 14000;
const HOPS = 4;

function textOf(html) {
  const pick = (re) => ((html.match(re) || [])[1] || "").trim();
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const desc = pick(/<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]+content=["']([^"']*)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["'](?:og:)?description["']/i);
  const main = (html.match(/<(article|main)\b[\s\S]*?<\/\1>/i) || [html])[0];
  const body = main
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|p|div|li|h[1-6]|tr|section)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return { title: decode(title), description: decode(desc), text: tidy(decode(body)) };
}
function decode(s) {
  return String(s || "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return " "; } })
    .replace(/&[a-z]+;/gi, " ");
}
function tidy(s) {
  return s.split("\n").map((l) => l.replace(/[ \t\r\f\v]+/g, " ").trim()).filter(Boolean).join("\n").replace(/\n{3,}/g, "\n\n");
}

async function readLink(raw) {
  let url = String(raw || "").trim();
  if (!url) throw new Error("No link given.");
  if (!/^https?:\/\//i.test(url)) url = "https://" + url;
  let res = null;
  for (let hop = 0; hop <= HOPS; hop++) {
    try { await assertSafeUrl(url); }
    catch (e) { throw new Error(/private|this machine/.test(e.message) ? "That link points inside a private network, so it can't be opened from here." : e.message); }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5",
        },
      });
    } catch (e) {
      clearTimeout(timer);
      throw new Error(e.name === "AbortError" ? "That page took too long to answer." : "Couldn't reach that page.");
    }
    clearTimeout(timer);
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = new URL(res.headers.get("location"), url).toString();
      res = null;
      continue;
    }
    break;
  }
  if (!res) throw new Error("That link redirects too many times.");
  if (!res.ok) throw new Error(`The page answered ${res.status}${res.status === 403 || res.status === 401 ? " — it's behind a login or blocks robots" : ""}.`);

  const type = (res.headers.get("content-type") || "").toLowerCase();
  if (!/text\/|html|xml|json/.test(type)) {
    try { res.body && res.body.cancel(); } catch { /* fine */ }
    throw new Error(`That link is a ${type.split(";")[0] || "file"}, not a page — drag the file itself into the chat instead.`);
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    size += value.length;
  }
  reader.cancel().catch(() => {});
  const raw2 = Buffer.concat(chunks).toString("utf8");
  const page = /html|xml/.test(type) ? textOf(raw2) : { title: "", description: "", text: tidy(raw2) };
  const cut = page.text.length > MAX_CHARS;
  return {
    url,
    title: page.title,
    description: page.description,
    text: cut ? page.text.slice(0, MAX_CHARS) : page.text,
    truncated: cut,
  };
}

module.exports = { readLink, textOf };
