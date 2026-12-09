const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

// HARPERLINKS_DATA_DIR, not DATA_DIR — the store reads the former, so the
// wrong name here silently points the test at the real data directory.
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "hl-backup-"));
process.env.HARPERLINKS_DATA_DIR = DATA;

const store = require("../src/store");
const backup = require("../src/backup");

/* A backup nobody has restored is a guess, so this does the round trip for
   real: write the things a live install has, tar it, wipe the directory,
   extract the archive back, and then check the restored bytes still work —
   specifically that an encrypted credential still decrypts, because that is
   the failure the old backup had and it is completely silent. */

function seedLikeALiveInstall() {
  fs.writeFileSync(path.join(DATA, "users.json"), JSON.stringify([{ id: "u1", email: "a@b.c" }]));
  fs.writeFileSync(path.join(DATA, "session-secret"), Buffer.alloc(32, 7));
  fs.writeFileSync(path.join(DATA, "credential-key"), Buffer.alloc(32, 9));
  fs.writeFileSync(path.join(DATA, "claims.json"), JSON.stringify([{ id: "c1", email: "paid@but.unclaimed" }]));
  fs.writeFileSync(path.join(DATA, "domains.json"), JSON.stringify([{ domain: "x.com", accountId: "a1" }]));
  fs.writeFileSync(path.join(DATA, "password-resets.json"), JSON.stringify([]));
  fs.writeFileSync(path.join(DATA, "email-log.json"), JSON.stringify([]));
  fs.writeFileSync(path.join(DATA, "connector-configs.json"), JSON.stringify({ stripe: { secretKey: "enc" } }));
  fs.mkdirSync(path.join(DATA, "accounts", "acme"), { recursive: true });
  fs.writeFileSync(path.join(DATA, "accounts", "acme", "leads.json"), JSON.stringify([{ id: "l1" }]));
}

function wipeExceptBackups() {
  for (const n of fs.readdirSync(DATA)) {
    if (n === "backups") continue;
    fs.rmSync(path.join(DATA, n), { recursive: true, force: true });
  }
}

test("the backup contains every root file, not a hand-written few", async () => {
  seedLikeALiveInstall();
  const out = await backup.run();
  assert.equal(out.ok, true, out.reason);

  const listed = execFileSync("tar", ["-tzf", path.join(backup.BACKUP_DIR, out.file)], { encoding: "utf8" });
  // credential-key is the one that mattered: without it every saved
  // connector credential becomes permanently unreadable, and the code
  // reads undecryptable as "never configured" rather than erroring.
  for (const must of ["credential-key", "claims.json", "connector-configs.json",
                      "domains.json", "users.json", "session-secret", "accounts/"]) {
    assert.ok(listed.includes(must), `backup is missing ${must}\n${listed}`);
  }
  // and it must not eat its own tail
  assert.ok(!listed.includes("backups/"), "the backup archived the backups directory");
});

test("a restored backup still decrypts a credential saved before it", async () => {
  // Save a real credential through the real module, so the encryption and
  // the key file are whatever the app actually produces.
  const tenant = require("../src/tenant");
  const credentials = require("../src/credentials");
  await tenant.run(tenant.MAIN, async () => {
    credentials.set("stripe", { secretKey: "sk_live_round_trip_canary" });
  });

  const out = await backup.run();
  assert.equal(out.ok, true, out.reason);
  const archive = path.join(backup.BACKUP_DIR, out.file);

  wipeExceptBackups();
  execFileSync("tar", ["-xzf", archive, "-C", DATA]);

  // Fresh require, so nothing is being read out of a module-level cache.
  for (const k of Object.keys(require.cache)) {
    if (/src\/(credentials|store|tenant)\.js$/.test(k)) delete require.cache[k];
  }
  const tenant2 = require("../src/tenant");
  const credentials2 = require("../src/credentials");
  const got = await tenant2.run(tenant2.MAIN, async () => credentials2.get("stripe"));

  assert.equal(got.secretKey, "sk_live_round_trip_canary",
    "the credential did not survive the round trip — this is exactly the silent failure the old backup had");
});

test("a backup of an empty install says so rather than writing an empty archive", async () => {
  wipeExceptBackups();
  fs.rmSync(backup.BACKUP_DIR, { recursive: true, force: true });
  const out = await backup.run();
  assert.equal(out.ok, false);
  assert.match(out.reason, /nothing to back up/i);
});

test.after(() => fs.rmSync(DATA, { recursive: true, force: true }));
