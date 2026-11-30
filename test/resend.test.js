// Railway blocks outbound SMTP, so the deployed dashboard can never reach
// Gmail — both 465 and 587 time out with correct credentials. Email goes over
// Resend's HTTPS API instead. These cover the switch: Resend wins when it's
// set up, a bad key is reported rather than retried over a route that can't
// work, and SMTP still carries the mail where SMTP is allowed.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-resend-"));
process.env.HARPERLINKS_DATA_DIR = TMP;
process.env.ENCRYPTION_KEY = "resend-test-key";

const tenant = require("../src/tenant");
const credentials = require("../src/credentials");
const notify = require("../src/notify");

const as = (acc, fn) => tenant.run(acc, fn);

// A stand-in Resend. The real one is reached over https://api.resend.com, so
// the calls are intercepted at fetch rather than by moving a base URL.
const sent = [];
const realFetch = global.fetch;
function fakeResend({ key = "re_good", fail = null } = {}) {
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.startsWith("https://api.resend.com")) return realFetch(url, opts);
    const auth = (opts.headers || {}).Authorization;
    if (auth !== `Bearer ${key}`) {
      return new Response(JSON.stringify({ message: "API key is invalid" }), { status: 401 });
    }
    if (fail) return new Response(JSON.stringify({ message: fail }), { status: 403 });
    if (u.endsWith("/domains")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    if (u.endsWith("/emails")) {
      sent.push(JSON.parse(opts.body));
      return new Response(JSON.stringify({ id: "email_123" }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  };
}

test("with nothing set up, a send fails honestly instead of pretending", async () => {
  await as(tenant.MAIN, async () => {
    assert.equal(notify.configured(), false);
    const out = await notify.sendTo("someone@example.com", "hi", "hello");
    assert.equal(out.sent, false);
    assert.match(out.reason, /isn't set up/);
  });
});

test("a good Resend key verifies without sending anything", async () => {
  fakeResend();
  await as(tenant.MAIN, async () => {
    credentials.set("resend", { apiKey: "re_good", from: "HarperLinks <hello@harperlinks.com>" });
    assert.equal(notify.configured(), true);
    const v = await notify.verify();
    assert.equal(v.ok, true);
    assert.equal(v.via, "resend");
    assert.equal(sent.length, 0, "verifying must not email anybody");
  });
});

test("mail goes out over Resend, from the configured address", async () => {
  fakeResend();
  await as(tenant.MAIN, async () => {
    const out = await notify.sendTo("customer@example.com", "Welcome", "plain", "<b>rich</b>");
    assert.equal(out.sent, true);
    assert.equal(out.via, "resend");
    assert.equal(sent[sent.length - 1].from, "HarperLinks <hello@harperlinks.com>");
    assert.equal(sent[sent.length - 1].to, "customer@example.com");
  });
});

test("a bad key is reported in words Stone can act on", async () => {
  fakeResend({ key: "re_different" });
  await as(tenant.MAIN, async () => {
    const v = await notify.verify();
    assert.equal(v.ok, false);
    assert.match(v.reason, /rejected that key/);
  });
});

test("an unverified domain says which address to use meanwhile", async () => {
  fakeResend({ fail: "The harperlinks.com domain is not verified" });
  await as(tenant.MAIN, async () => {
    const out = await notify.sendTo("c@example.com", "s", "t");
    assert.equal(out.sent, false);
    assert.match(out.reason, /onboarding@resend\.dev/);
  });
});

test("a Resend failure is not quietly retried over SMTP", async () => {
  fakeResend({ key: "re_different" });
  await as(tenant.MAIN, async () => {
    // SMTP configured as well — on Railway this route can't work, so falling
    // through to it would turn a clear error into a two-minute hang.
    credentials.set("smtp", { host: "127.0.0.1", port: "2525", user: "u", pass: "p" });
    const out = await notify.sendTo("c@example.com", "s", "t");
    assert.equal(out.sent, false);
    assert.match(out.reason, /rejected that key/, "the Resend error is what gets reported");
  });
});

test("without Resend, SMTP still carries the mail", async () => {
  global.fetch = realFetch;
  const got = [];
  // A socket that speaks just enough SMTP to accept one message.
  const server = net().createServer((sock) => {
    let stage = 0;
    sock.write("220 test ESMTP\r\n");
    sock.on("data", (d) => {
      const line = d.toString();
      got.push(line);
      if (/^EHLO|^HELO/i.test(line)) return sock.write("250-test\r\n250 AUTH PLAIN LOGIN\r\n");
      if (/^AUTH/i.test(line)) return sock.write("235 ok\r\n");
      if (/^MAIL FROM|^RCPT TO/i.test(line)) return sock.write("250 ok\r\n");
      if (/^DATA/i.test(line)) { stage = 1; return sock.write("354 go\r\n"); }
      if (stage === 1 && /\r\n\.\r\n/.test(line)) { stage = 0; return sock.write("250 queued\r\n"); }
      if (/^QUIT/i.test(line)) return sock.end("221 bye\r\n");
    });
  });
  function net() { return require("net"); }
  await new Promise((r) => server.listen(0, "127.0.0.1", r));

  await as(tenant.MAIN, async () => {
    credentials.clear("resend");
    credentials.set("smtp", { host: "127.0.0.1", port: String(server.address().port), user: "u@x.com", pass: "p" });
    assert.equal(notify.resendReady(), false);
    const out = await notify.sendTo("c@example.com", "Subject here", "body");
    assert.equal(out.sent, true, out.reason);
    assert.equal(out.via, "smtp");
  });
  server.close();
});

test("teardown", () => { global.fetch = realFetch; });

// Resend's quick-start hands out a key that may only send. It can't read
// /domains, which is what the check calls — so the check used to report a
// perfectly good key as rejected, and send someone hunting for a problem
// they didn't have.
test("a send-only key passes, with the limit of the check stated", async () => {
  global.fetch = async (url, opts = {}) => {
    const u = String(url);
    if (!u.startsWith("https://api.resend.com")) return realFetch(url, opts);
    if (u.endsWith("/domains")) {
      return new Response(JSON.stringify({
        statusCode: 401, name: "restricted_api_key",
        message: "This API key is restricted to only send emails",
      }), { status: 401 });
    }
    if (u.endsWith("/emails")) return new Response(JSON.stringify({ id: "email_ok" }), { status: 200 });
    return new Response("{}", { status: 404 });
  };
  await as(tenant.MAIN, async () => {
    credentials.set("resend", { apiKey: "re_sendonly", from: "HarperLinks <onboarding@resend.dev>" });
    const v = await notify.verify();
    assert.equal(v.ok, true, "a narrow key is a working key");
    assert.match(v.note, /send but not read/);

    const out = await notify.sendTo("c@example.com", "s", "t");
    assert.equal(out.sent, true, "and it really does send");
  });
  global.fetch = realFetch;
});
