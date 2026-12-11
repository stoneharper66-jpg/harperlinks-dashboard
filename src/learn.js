// What the AI team learns from every change we ship.
//
// Both repos are public on GitHub, so the newest commit messages ARE the
// changelog. Every hour this pulls the latest ones (dashboard + website) and
// hands them to the fact sheet (src/harperlinks-facts.js). Push a change and
// within the hour every teammate and the website chat knows about it, with
// nobody typing a "what's new" list by hand.
//
// facts() is synchronous, so this keeps a cache and refreshes it in the
// background. Offline, rate-limited or in tests it just knows nothing new.

const REPOS = ["stoneharper66-jpg/harperlinks-dashboard", "stoneharper66-jpg/harperlinks-website"];
const EVERY = 60 * 60 * 1000;
const KEEP = 25;

let cache = [], fetchedAt = 0, inFlight = null;

// Commit subjects that say nothing a customer would care about.
const NOISE = /^(merge|wip|revert|bump|chore|test|tests|fix typo|lint|format|ci)\b|^readme|^\.?gitignore|package-lock/i;

function tidy(c, repo) {
  const msg = String((c.commit && c.commit.message) || "").split("\n");
  const subject = msg[0].trim();
  if (!subject || NOISE.test(subject)) return null;
  // The body's bullet points often say what changed in plain words.
  const detail = msg.slice(1).map((l) => l.trim()).filter((l) => /^[-*•]\s/.test(l)).slice(0, 4).map((l) => l.replace(/^[-*•]\s*/, ""));
  return {
    at: String((c.commit.committer || c.commit.author || {}).date || ""),
    date: String((c.commit.committer || c.commit.author || {}).date || "").slice(0, 10),
    where: /website/.test(repo) ? "website" : "dashboard",
    subject: subject.slice(0, 160),
    detail,
  };
}

async function refresh() {
  if (process.env.NODE_TEST_CONTEXT || process.env.HL_NO_LEARN === "1" || typeof fetch !== "function") return cache;
  const lists = await Promise.all(REPOS.map(async (repo) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 6000);
    try {
      const r = await fetch(`https://api.github.com/repos/${repo}/commits?per_page=30`, {
        signal: ctrl.signal, headers: { "User-Agent": "HarperLinks-learn", Accept: "application/vnd.github+json" },
      });
      if (!r.ok) return null;
      return (await r.json()).map((c) => tidy(c, repo)).filter(Boolean);
    } catch { return null; } finally { clearTimeout(t); }
  }));
  if (lists.some(Boolean)) {
    cache = lists.filter(Boolean).flat().sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, KEEP);
  }
  fetchedAt = Date.now();
  return cache;
}

/** Recent changes we know about right now (and quietly fetch newer ones). */
function recent() {
  if (Date.now() - fetchedAt > EVERY && !inFlight) {
    inFlight = refresh().catch(() => cache).finally(() => { inFlight = null; });
  }
  return cache;
}

/** Plain-text block for a system prompt, or "" before the first fetch lands. */
function whatsNew() {
  const list = recent();
  if (!list.length) return "";
  return "WHAT'S NEW (the latest changes we've shipped, newest first, straight from our build history. Use them to answer confidently about new features. Explain them in plain words for a business owner; skip anything that's only behind-the-scenes code):\n" +
    list.map((c) => `- ${c.date} (${c.where}): ${c.subject}${c.detail.length ? " — " + c.detail.join("; ") : ""}`).join("\n");
}

module.exports = { recent, whatsNew, refresh, _tidy: tidy };
