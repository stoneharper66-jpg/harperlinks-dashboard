// Nightly backups of the whole data directory, tarred into data/backups/.
// Keeps the last 14. A backup that fails says so in the activity feed —
// silence is never mistaken for safety.
//
// WHAT THIS PROTECTS AGAINST, honestly: deleting or corrupting something by
// hand, and a bad migration. The archive lives on the same volume as the
// data, so it does NOT protect against losing that volume. Railway's own
// volume backups are the layer that covers that, and they are worth
// confirming are switched on — this file cannot do it for you.
//
// TO RESTORE, when you need it and are not in the mood to read code:
//   1. stop the service
//   2. tar -xzf harperlinks-YYYY-MM-DD.tgz -C $HARPERLINKS_DATA_DIR
//   3. start it
// Everything is restored relative to the data directory, so that is the
// whole procedure. Round-tripped by test/backup.test.js on every run.

const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");
const store = require("./store");
const tenant = require("./tenant");

const BACKUP_DIR = path.join(store.ROOT_DIR, "backups");
const KEEP = 14;

function stamp() {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
}

/*
 * Everything in the data directory except our own output.
 *
 * This was a hand-written list: accounts, users.json, session-secret. It
 * omitted credential-key — the key every saved connector credential is
 * encrypted with. Restoring from one of those archives brought the accounts
 * and the logins back and then decrypt() returned null for every secret,
 * which the code deliberately treats as "not configured". So every
 * customer's Stripe, GoHighLevel, Twilio and Shopify connection would have
 * come back reading as never set up, with no error anywhere — the quietest
 * possible way to lose data.
 *
 * It also omitted claims.json, which is the record of people who have paid
 * and not yet made their account. Losing that loses their money with no
 * trace of who they were.
 *
 * A list cannot be the right shape here: store.globalFile() will write any
 * <name>.json to this directory, so the set isn't knowable at write time and
 * the next root-level file would have been silently dropped too. Taking
 * everything and excluding only what we produce is the version that cannot
 * drift.
 */
function memberNames() {
  try {
    return fs.readdirSync(store.ROOT_DIR).filter((n) => n !== "backups");
  } catch {
    return [];
  }
}

function run() {
  return new Promise((resolve) => {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const out = path.join(BACKUP_DIR, `harperlinks-${stamp()}.tgz`);
    const members = memberNames();
    if (!members.length) return resolve({ ok: false, reason: "nothing to back up yet" });
    execFile("tar", ["-czf", out, "-C", store.ROOT_DIR, ...members], (err) => {
      if (err) return resolve({ ok: false, reason: err.message });
      // prune the old ones
      try {
        const all = fs.readdirSync(BACKUP_DIR).filter((f) => f.endsWith(".tgz")).sort();
        all.slice(0, Math.max(0, all.length - KEEP)).forEach((f) => fs.unlinkSync(path.join(BACKUP_DIR, f)));
      } catch { /* pruning is best-effort */ }
      const size = Math.round(fs.statSync(out).size / 1024);
      resolve({ ok: true, file: path.basename(out), kb: size });
    });
  });
}

// One backup per calendar day, checked hourly — survives restarts because
// the marker is the file itself.
function todayDone() {
  return fs.existsSync(path.join(BACKUP_DIR, `harperlinks-${stamp()}.tgz`));
}

function start() {
  const tickMs = 60 * 60 * 1000;
  const tick = async () => {
    if (todayDone()) return;
    const out = await run();
    tenant.run(tenant.MAIN, () => {
      store.logActivity("system", out.ok
        ? `Nightly backup done — ${out.file} (${out.kb} KB), last ${KEEP} kept`
        : `Nightly backup FAILED — ${out.reason}`);
    });
    // A failure used to go to the activity feed and nowhere else, which
    // means three weeks of failed backups look exactly like three weeks of
    // working ones unless somebody happens to scroll. The whole point of a
    // backup is the day you need one, so this is the one line that has to
    // reach a human.
    if (!out.ok) {
      try {
        require("./notify").sendToTeam(
          "HarperLinks: nightly backup FAILED",
          `The nightly backup did not run.\n\nReason: ${out.reason}\n\n` +
          `Nothing is lost yet — this is the warning, not the incident. ` +
          `Until it succeeds there is no recent restore point.`
        );
      } catch { /* an alert that throws must not kill the scheduler */ }
    }
  };
  setInterval(tick, tickMs);
  setTimeout(tick, 20 * 1000); // first check shortly after boot
}

module.exports = { start, run, BACKUP_DIR };
