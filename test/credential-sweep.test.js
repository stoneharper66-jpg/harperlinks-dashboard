// store.js moves any *.json at the data root into accounts/main/ on boot,
// unless the filename is on its GLOBAL allowlist. connector-configs.json went
// in without being added to that list, so every restart carried HarperLinks'
// own Stripe and Google credentials off into the founding account's folder,
// where getGlobal can't see them — the card still said "Connected" and the
// webhook endpoint answered "no signing secret configured".
//
// Two things are proven here: a global credential survives a restart, and one
// already displaced by the old behaviour gets lifted back.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.join(__dirname, "..");

// Each case runs in its own process, because the sweep and the repair both
// happen once at require time — which is the only moment they can be tested.
function inFreshProcess(dataDir, code) {
  return execFileSync(process.execPath, ["-e", code], {
    cwd: ROOT,
    env: { ...process.env, HARPERLINKS_DATA_DIR: dataDir, ENCRYPTION_KEY: "sweep-test-key" },
    encoding: "utf8",
  }).trim();
}

test("an HQ credential is still there after a restart", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hl-sweep-"));
  inFreshProcess(dir, `
    const t = require("./src/tenant"), c = require("./src/credentials");
    t.run("harperlinks", () => c.set("stripe", { secretKey: "rk_x", webhookSecret: "whsec_keepme" }));
  `);
  const out = inFreshProcess(dir, `
    const t = require("./src/tenant"), c = require("./src/credentials");
    console.log(t.run(t.MAIN, () => c.get("stripe").webhookSecret));
  `);
  assert.match(out, /whsec_keepme/);
});

test("one already swept into accounts/main is lifted back", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hl-sweep2-"));
  const mainDir = path.join(dir, "accounts", "main");
  fs.mkdirSync(mainDir, { recursive: true });

  // Exactly the shape the old sweep left behind: HQ's Stripe sitting in the
  // founding account's file, next to a connector that genuinely belongs there.
  fs.writeFileSync(path.join(mainDir, "connector-configs.json"), JSON.stringify({
    stripe: { config: { secretKey: "rk_displaced" }, savedAt: "2026-11-30T00:00:00.000Z" },
    twilio: { config: { accountSid: "AC_main_own" }, savedAt: "2026-11-30T00:00:00.000Z" },
  }));

  const out = inFreshProcess(dir, `
    const t = require("./src/tenant"), c = require("./src/credentials");
    console.log(JSON.stringify({
      stripe: t.run(t.MAIN, () => c.get("stripe").secretKey),
      twilio: t.run(t.MAIN, () => c.get("twilio").accountSid),
    }));
  `);
  const got = JSON.parse(out.split("\n").pop());
  assert.equal(got.stripe, "rk_displaced", "the HQ credential is readable again");
  assert.equal(got.twilio, "AC_main_own", "and the account's own connector wasn't disturbed");

  // It really moved, rather than being read from both places.
  const root = JSON.parse(fs.readFileSync(path.join(dir, "connector-configs.json"), "utf8"));
  const main = JSON.parse(fs.readFileSync(path.join(mainDir, "connector-configs.json"), "utf8"));
  assert.ok(root.stripe, "now at the data root");
  assert.ok(!main.stripe, "and gone from the account folder");
  assert.ok(main.twilio, "the account's own entry stays put");
});
