// The session-signing key was committed to a public repo, which made every
// session cookie forgeable by anyone who cloned it. These tests are the wall
// for the two halves of the fix: the key must be rotatable without the
// filesystem, and nothing under data/ may ever be tracked by git again.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const REPO = path.join(__dirname, "..");

// auth.js caches the secret at module scope, so each case needs a fresh
// process rather than a cleared require cache.
function inFreshProcess(code, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hl-secret-"));
  return execFileSync(process.execPath, ["-e", code], {
    cwd: REPO,
    encoding: "utf8",
    env: { ...process.env, HARPERLINKS_DATA_DIR: dir, ...env },
  }).trim();
}

const MINT = 'const a=require("./src/auth");process.stdout.write(a.makeToken("u1"));';
const VERIFY =
  'const a=require("./src/auth");' +
  'console.log(a.readToken(process.env.HL_TOKEN) ? "ACCEPTED" : "rejected");';

test("SESSION_SECRET is enough to sign and verify — no key file needed", () => {
  const env = { SESSION_SECRET: "x".repeat(40) };
  const token = inFreshProcess(MINT, env);
  assert.ok(token.length > 0, "a session must be issuable when the secret comes from the environment");
  assert.equal(inFreshProcess(VERIFY, { ...env, HL_TOKEN: token }), "ACCEPTED");
});

test("rotating SESSION_SECRET invalidates tokens signed under the old one", () => {
  const token = inFreshProcess(MINT, { SESSION_SECRET: "a".repeat(40) });
  assert.equal(
    inFreshProcess(VERIFY, { SESSION_SECRET: "b".repeat(40), HL_TOKEN: token }),
    "rejected",
    "if an old token still verified, rotating the leaked key would be theatre",
  );
});

test("a too-short SESSION_SECRET is a hard stop, not a quiet fallback", () => {
  let err = null;
  try {
    inFreshProcess(MINT, { SESSION_SECRET: "tooshort" });
  } catch (e) {
    err = e;
  }
  assert.ok(err, "signing with an 8-character secret must fail, not quietly fall back to the key file");
  // The throw happens in the child, so the reason is on stderr rather than
  // the "Command failed" wrapper message.
  assert.match(
    String(err.stderr || ""),
    /shorter than 32 characters/,
    "falling back silently would let you believe you had rotated the key when you had not",
  );
});

test("nothing under data/ is tracked by git", () => {
  let tracked;
  try {
    tracked = execFileSync("git", ["ls-files", "data"], { cwd: REPO, encoding: "utf8" });
  } catch {
    return; // not a checkout (CI tarball, vendored copy) — nothing to assert
  }
  const offenders = tracked
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((f) => f !== "data/.gitkeep");

  assert.deepEqual(
    offenders,
    [],
    "these are live customer records or secrets and this repo is public:\n  " + offenders.join("\n  "),
  );
});

test(".gitignore ignores the whole data directory, not just its top-level json", () => {
  const rules = fs.readFileSync(path.join(REPO, ".gitignore"), "utf8");
  assert.match(
    rules,
    /^data\/\*$/m,
    "`data/*.json` alone let data/accounts/**, data/backups/ and data/session-secret through",
  );
});
