// Regression tests for the security audit fixes: rate-limit keying, HQ .env
// leaking into customer accounts, session revocation, SSRF address checks,
// webhook guards and the async Stripe payment event.

const { test } = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-secfix-"));
process.env.HARPERLINKS_DATA_DIR = TMP;
process.env.ENCRYPTION_KEY = "test-key-for-security-fixes";
delete process.env.ALLOW_LOCAL_WEBHOOKS;

const express = require("express");
const tenant = require("../src/tenant");
const auth = require("../src/auth");
const credentials = require("../src/credentials");
const { CONNECTORS } = require("../src/connector-defs");
const connectors = require("../src/connectors");
const ratelimit = require("../src/ratelimit");
const guards = require("../src/webhook-guards");

// ------------------------------------------------------ rate-limit keying ----

function request(port, headers) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: "127.0.0.1", port, path: "/", headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    r.on("error", reject);
    r.end();
  });
}

test("the limiter keys on req.ip, so a forged X-Forwarded-For can't dodge it", async () => {
  ratelimit.reset();
  const app = express();
  app.set("trust proxy", 1);
  app.get("/", (req, res) => {
    const ip = ratelimit.clientIp(req);
    if (ratelimit.hit("t:" + ip, 3, 60_000)) return res.status(429).send(ip);
    res.send(ip);
  });
  const server = app.listen(0);
  const port = server.address().port;
  try {
    // The proxy appends the real client last; the caller controls the rest.
    const seen = [];
    for (let i = 0; i < 4; i++) {
      seen.push(await request(port, { "X-Forwarded-For": `10.0.0.${i}, 203.0.113.7` }));
    }
    assert.deepEqual(seen.map((s) => s.body), Array(4).fill("203.0.113.7"), "the forged first entry must be ignored");
    assert.deepEqual(seen.map((s) => s.status), [200, 200, 200, 429], "rotating the forged entry must not reset the count");
  } finally {
    server.close();
  }
});

test("ratelimit.hit counts per key and window", () => {
  ratelimit.reset();
  for (let i = 0; i < 5; i++) assert.equal(ratelimit.hit("login-em:a@b.co", 5, 60_000), false);
  assert.equal(ratelimit.hit("login-em:a@b.co", 5, 60_000), true);
  assert.equal(ratelimit.hit("login-em:other@b.co", 5, 60_000), false, "another key has its own count");
});

// ---------------------------------------------- HQ .env vs customer tenants ----

test("every account-scoped connector is envMainOnly", () => {
  for (const [id, d] of Object.entries(CONNECTORS)) {
    if (d.scope === "account") assert.equal(d.envMainOnly, true, `${id} must not fall back to HQ's .env`);
  }
});

test("a customer tenant never reads HQ's .env keys; MAIN still does", () => {
  process.env.TWILIO_ACCOUNT_SID = "AC_hq_sid";
  process.env.TWILIO_AUTH_TOKEN = "hq_token";
  process.env.TWILIO_FROM_NUMBER = "+61400000000";
  process.env.SQUARE_ACCESS_TOKEN = "EAAA_hq";
  try {
    tenant.run("customer1", () => {
      assert.equal(credentials.get("twilio").authToken, "");
      assert.equal(credentials.isConfigured("twilio"), false);
      assert.equal(credentials.get("square").accessToken, "");
    });
    tenant.run(tenant.MAIN, () => {
      assert.equal(credentials.get("twilio").authToken, "hq_token");
      assert.equal(credentials.isConfigured("twilio"), true);
      assert.equal(credentials.get("square").accessToken, "EAAA_hq");
    });
    // A customer's own saved key still works.
    tenant.run("customer1", () => {
      credentials.set("square", { accessToken: "EAAA_customer" });
      assert.equal(credentials.get("square").accessToken, "EAAA_customer");
    });
  } finally {
    delete process.env.TWILIO_ACCOUNT_SID;
    delete process.env.TWILIO_AUTH_TOKEN;
    delete process.env.TWILIO_FROM_NUMBER;
    delete process.env.SQUARE_ACCESS_TOKEN;
  }
});

// ------------------------------------------------------ session revocation ----

test("changing the password revokes every existing session", () => {
  const u = auth.createUser({ email: "rev@example.test", name: "Rev", password: "password123", role: "customer", accountId: "revacct" });
  const before = auth.makeToken(u.id);
  assert.ok(auth.readToken(before), "a fresh session works");
  auth.setPassword(u.id, "newpassword456");
  assert.equal(auth.readToken(before), null, "the old session must stop working");
  const after = auth.makeToken(u.id);
  assert.ok(auth.readToken(after), "a session signed after the change works");
  auth.revokeSessions(u.id);
  assert.equal(auth.readToken(after), null, "revokeSessions signs out everywhere");
});

test("a password reset revokes sessions and does not re-enable a disabled account", () => {
  const u = auth.createUser({ email: "reset@example.test", name: "Reset", password: "password123", role: "customer", accountId: "resetacct" });
  const old = auth.makeToken(u.id);
  const started = auth.startReset(u.email);
  assert.ok(started);
  auth.setDisabled(u.id, true);                    // disabled after the link went out
  auth.completeReset(started.token, "brandnew789");
  assert.equal(auth.findByEmail(u.email).disabled, true, "a reset must not undo an admin's disable");
  assert.equal(auth.readToken(old), null, "the reset must sign out existing sessions");
});

// ------------------------------------------------------------------ SSRF ----

test("assertSafeUrl blocks CGNAT, unspecified and mapped/private IPv6", async () => {
  const blocked = [
    "http://100.64.0.1/", "http://100.127.255.254/", "http://0.0.0.0/", "http://0.1.2.3/",
    "http://169.254.169.254/latest/meta-data/", "http://[::ffff:169.254.169.254]/", "http://[::ffff:a9fe:a9fe]/",
    "http://[::ffff:10.0.0.1]/", "http://[::ffff:127.0.0.1]/", "http://[::]/", "http://[::1]/",
    "http://[fc00::1]/", "http://[fd12:3456::1]/", "http://[fe80::1]/", "http://[64:ff9b::a9fe:a9fe]/",
    "http://2130706433/", // decimal 127.0.0.1
  ];
  for (const u of blocked) {
    await assert.rejects(connectors.assertSafeUrl(u), /private network|this machine|not a valid/, `${u} must be refused`);
  }
  await connectors.assertSafeUrl("https://8.8.8.8/");
  await connectors.assertSafeUrl("https://[2606:4700:4700::1111]/");
});

test("isPrivateIp edge cases", () => {
  assert.equal(connectors.isPrivateIp("100.63.255.255"), false);
  assert.equal(connectors.isPrivateIp("100.128.0.1"), false);
  assert.equal(connectors.isPrivateIp("100.64.0.0"), true);
  assert.equal(connectors.isPrivateIp("::ffff:8.8.8.8"), false);
  assert.equal(connectors.isPrivateIp("fe80::1%en0"), true);
});

test("safeFetch re-checks a redirect hop instead of following it blindly", async () => {
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = async (url) => {
    calls.push(url);
    return new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data/" } });
  };
  try {
    await assert.rejects(connectors.safeFetch("https://8.8.8.8/logo.png"), /private network/);
    assert.deepEqual(calls, ["https://8.8.8.8/logo.png"], "the private hop must never be fetched");
  } finally {
    global.fetch = realFetch;
  }
});

test("readCapped stops past the limit without buffering everything", async () => {
  const big = new Response(new Uint8Array(5000));
  await assert.rejects(connectors.readCapped(big, 1000), /too large/);
  const ok = await connectors.readCapped(new Response(new Uint8Array(500)), 1000);
  assert.equal(ok.length, 500);
});

test("website.setExternal refuses an internal address", async () => {
  const website = require("../src/website");
  await tenant.run("siteacct", async () => {
    await assert.rejects(website.setExternal("http://169.254.169.254/"), /can't be linked/);
    await assert.rejects(website.setExternal("http://100.64.1.1/"), /can't be linked/);
  });
});

// --------------------------------------------------------- webhook guards ----

test("WhatsApp webhook: signature required when an app secret is set", () => {
  const body = Buffer.from(JSON.stringify({ entry: [] }));
  const good = "sha256=" + crypto.createHmac("sha256", "appsecret").update(body).digest("hex");
  assert.equal(guards.checkMetaSignature(body, good, "appsecret").ok, true);
  assert.equal(guards.checkMetaSignature(body, "", "appsecret").ok, false);
  assert.equal(guards.checkMetaSignature(body, "sha256=" + "0".repeat(64), "appsecret").ok, false);
  assert.equal(guards.checkMetaSignature(body, "", "", { live: true }).ok, false, "production refuses with no secret");
  assert.equal(guards.checkMetaSignature(body, "", "", { live: false }).ok, true, "local dev may run unsigned");
});

test("Video AI webhook: token, known job id and https-only URL", () => {
  const jobs = [{ id: "vj1", providerId: "prov_1" }];
  assert.equal(guards.checkVideoAi({ body: { video_id: "prov_1", download_url: "https://cdn.example/v.mp4" }, jobs }).ok, true);
  assert.equal(guards.checkVideoAi({ body: { video_id: "prov_x" }, jobs }).ok, false, "unknown job");
  assert.equal(guards.checkVideoAi({ body: { video_id: "prov_1", download_url: "http://x/v.mp4" }, jobs }).ok, false);
  assert.equal(guards.checkVideoAi({ body: { video_id: "prov_1", download_url: "javascript:alert(1)" }, jobs }).ok, false);
  assert.equal(guards.checkVideoAi({ token: "nope", expectedToken: "tok", body: { video_id: "prov_1" }, jobs }).ok, false);
  assert.equal(guards.checkVideoAi({ token: "tok", expectedToken: "tok", body: { video_id: "prov_1" }, jobs }).ok, true);
});

// ------------------------------------------------- Stripe async payments ----

test("checkout.session.async_payment_succeeded grants a delayed top-up, once", async () => {
  const hook = require("../src/stripe-hook");
  const ledger = require("../src/credits/ledger");
  const SECRET = "whsec_secfix";
  const sign = (b) => {
    const t = Math.floor(Date.now() / 1000);
    return `t=${t},v1=${crypto.createHmac("sha256", SECRET).update(`${t}.${b}`).digest("hex")}`;
  };
  const u = auth.createUser({ email: "becs@example.test", name: "Becs", password: "password123", role: "customer", accountId: "becsacct" });
  auth.setPlan(u.id, { plan: "business", planStatus: "active" });
  const session = { id: "cs_becs1", customer: "cus_becs1", customer_details: { email: u.email }, metadata: { credit_kind: "topup", pack_id: "small" } };

  const pending = JSON.stringify({ type: "checkout.session.completed", data: { object: { ...session, payment_status: "unpaid" } } });
  const p = await hook.handle(pending, sign(pending), SECRET);
  assert.equal(p.body.result.ok, false, "nothing granted while unpaid");

  const settled = JSON.stringify({ type: "checkout.session.async_payment_succeeded", data: { object: { ...session, payment_status: "paid" } } });
  const s1 = await hook.handle(settled, sign(settled), SECRET);
  assert.equal(s1.body.result.ok, true);
  const s2 = await hook.handle(settled, sign(settled), SECRET);
  assert.equal(s2.body.result.granted, false, "a retry grants nothing more");
  await tenant.run("becsacct", async () => assert.equal(ledger.balance(), 1000));
});
