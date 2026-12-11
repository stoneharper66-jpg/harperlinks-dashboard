// GitHub, for the websites HarperLinks builds by hand for customers on the
// done-for-you plans. HQ-only: one token (HarperLinks' own), read-only.
//
// The site lives in a repo HarperLinks controls. The dashboard downloads it
// and hosts it on the customer's address with their AI buddy added, so a
// push to GitHub plus "Sync" in HQ is the whole publishing step, and taking
// a site offline never touches the repo.
//
// Token: a fine-grained personal access token with "Contents: read" on the
// customer-site repos. Set it in HQ → Connections → GitHub, or GITHUB_TOKEN.

const fs = require("fs");
const path = require("path");

const API = "https://api.github.com";
const LIMITS = { files: 400, totalBytes: 30 * 1024 * 1024, fileBytes: 10 * 1024 * 1024 };
const SKIP = /(^|\/)(\.git|\.github|node_modules|\.DS_Store|\.env[^/]*)(\/|$)/;

function config() {
  return require("./credentials").get("github");
}
function isConfigured() { return !!config().token; }

async function call(p, { raw } = {}) {
  const { token } = config();
  if (!token) throw new Error("GitHub isn't connected yet. Add a token in HQ → Connections → GitHub.");
  const res = await fetch(API + p, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "HarperLinks" },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    let msg = t.slice(0, 160);
    try { msg = JSON.parse(t).message || msg; } catch { /* keep text */ }
    if (res.status === 404) msg = "Repo or branch not found (or the token can't see it).";
    throw new Error(`GitHub ${res.status}: ${msg}`);
  }
  return raw ? res : res.json();
}

const REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
function validRepo(r) { return REPO_RE.test(String(r || "")); }

async function health() {
  if (!isConfigured()) return { connected: false, reason: "No GitHub token yet." };
  try {
    const me = await call("/user");
    return { connected: true, account: me.login };
  } catch (e) {
    return { connected: false, reason: e.message };
  }
}

/** Repos the token can see, newest first, for the picker in HQ. */
async function listRepos() {
  const list = await call("/user/repos?per_page=100&sort=pushed");
  return list.map((r) => ({ fullName: r.full_name, branch: r.default_branch, private: r.private, pushedAt: r.pushed_at }));
}

/**
 * Download the site at repo@branch (optionally one folder of it) into destDir,
 * replacing what was there only once the whole download has succeeded.
 * Returns { commit, files, bytes, hasIndex }.
 */
async function downloadSite({ repo, branch, dir }, destDir) {
  if (!validRepo(repo)) throw new Error("That doesn't look like owner/repo.");
  const ref = String(branch || "main").replace(/[^A-Za-z0-9_./-]/g, "");
  const folder = String(dir || "").replace(/^\/+|\/+$/g, "").replace(/\.\.+/g, "");
  const commit = await call(`/repos/${repo}/commits/${encodeURIComponent(ref)}`);
  const tree = await call(`/repos/${repo}/git/trees/${commit.sha}?recursive=1`);
  const prefix = folder ? folder + "/" : "";
  const blobs = tree.tree.filter((e) => e.type === "blob" && e.path.startsWith(prefix) && !SKIP.test(e.path));
  if (!blobs.length) throw new Error(folder ? `Nothing in the "${folder}" folder.` : "The repo is empty.");
  if (blobs.length > LIMITS.files) throw new Error(`That's ${blobs.length} files; the limit is ${LIMITS.files}. Point it at the built site folder.`);
  const total = blobs.reduce((n, b) => n + (b.size || 0), 0);
  if (total > LIMITS.totalBytes) throw new Error(`The site is ${Math.round(total / 1048576)} MB; the limit is 30 MB.`);

  const tmp = destDir + ".incoming-" + process.pid + "-" + Date.now();
  fs.mkdirSync(tmp, { recursive: true });
  try {
    for (const b of blobs) {
      if ((b.size || 0) > LIMITS.fileBytes) throw new Error(`${b.path} is over 10 MB.`);
      const rel = b.path.slice(prefix.length);
      const out = path.join(tmp, rel);
      if (!out.startsWith(tmp + path.sep)) continue;              // never write outside
      const blob = await call(`/repos/${repo}/git/blobs/${b.sha}`);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, Buffer.from(blob.content || "", blob.encoding === "base64" ? "base64" : "utf8"));
    }
    const hasIndex = fs.existsSync(path.join(tmp, "index.html"));
    if (!hasIndex) throw new Error(`No index.html at the top of ${folder || "the repo"}.`);
    const old = destDir + ".old-" + Date.now();
    if (fs.existsSync(destDir)) fs.renameSync(destDir, old);
    fs.renameSync(tmp, destDir);
    if (fs.existsSync(old)) fs.rmSync(old, { recursive: true, force: true });
    return { commit: commit.sha.slice(0, 7), message: (commit.commit && commit.commit.message || "").split("\n")[0].slice(0, 120),
      files: blobs.length, bytes: total, hasIndex };
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
}

module.exports = { config, isConfigured, health, listRepos, downloadSite, validRepo };
