// A password-reset link must not be built out of the Host header.
//
// The handler used to fall back to `req.headers.host` when PUBLIC_BASE_URL
// wasn't set. Host is just a line the caller types. So: POST
// /api/auth/forgot with somebody else's email and `Host: attacker.example`,
// and HarperLinks emails that person — from our verified domain, about their
// real account — a link carrying their genuine, working reset token, pointed
// at the attacker's server. They click it because the email is legitimate,
// the attacker reads the token out of their own access log, and the account
// is gone.
//
// The fix is to fail closed: the link comes from configuration or it is not
// sent at all. These tests boot the real server and lie to it about Host.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const net = require("node:net");
const path = require("node:path");
const http = require("node:http");
const { spawn } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
// HARPERLINKS_DATA_DIR, not DATA_DIR — the wrong name writes into the real
// data/ and leaves test users in users.json.
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "hl-resetlink-"));
process.env.HARPERLINKS_DATA_DIR = DATA;

const auth = require("../src/auth");
const tenant = require("../src/tenant");

const VICTIM = "victim@example.com";
const SPOOFED = "attacker.example";

auth.createUser({
  email: VICTIM, name: "Victim", password: "sandbox-pass-123",
  role: "customer", accountId: tenant.MAIN,
});

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Boot the real server.js on its own port and data dir. */
async function boot(extraEnv) {
  const port = await freePort();
  const child = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      HARPERLINKS_DATA_DIR: DATA,
      ANTHROPIC_API_KEY: "",          // demo brain; no outbound calls
      PUBLIC_BASE_URL: "",            // each case sets what it needs
      RAILWAY_PUBLIC_DOMAIN: "",
      ...extraEnv,
    },
  });
  let output = "";
  child.stdout.on("data", (d) => { output += d; });
  child.stderr.on("data", (d) => { output += d; });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server never started:\n${output}`)), 20000);
    const watch = () => {
      if (/running at http/.test(output)) { clearTimeout(timer); resolve(); }
    };
    child.stdout.on("data", watch);
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited (${code}):\n${output}`));
    });
  });

  return {
    port,
    out: () => output,
    stop: () => new Promise((r) => { child.once("exit", r); child.kill("SIGKILL"); }),
  };
}

/** Raw http, because this is a test about a header fetch() won't let us forge. */
function forgot(port, email, hostHeader) {
  const body = JSON.stringify({ email });
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1", port, method: "POST", path: "/api/auth/forgot",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body), Host: hostHeader },
    }, (res) => {
      let text = "";
      res.on("data", (d) => { text += d; });
      res.on("end", () => resolve({ status: res.statusCode, text }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

// Give the child a moment to flush the log line written while responding.
const settle = () => new Promise((r) => setTimeout(r, 300));

test("with no base URL configured, a spoofed Host gets no reset link at all", async () => {
  const server = await boot({});
  try {
    const res = await forgot(server.port, VICTIM, SPOOFED);
    await settle();

    // The answer is the same whether or not the account exists, and the same
    // whether or not we sent anything — it must not become an oracle.
    assert.equal(res.status, 200);
    assert.match(res.text, /on its way/i);

    assert.ok(!server.out().includes(SPOOFED),
      `the server built a link from the Host header:\n${server.out()}`);
    assert.match(server.out(), /PUBLIC_BASE_URL is not set/,
      "refusing to send should say why, so it's fixable");
  } finally {
    await server.stop();
  }
});

test("with a base URL configured, the link uses it and ignores Host", async () => {
  const server = await boot({ PUBLIC_BASE_URL: "https://harperlinks.com" });
  try {
    await forgot(server.port, VICTIM, SPOOFED);
    await settle();

    // Email isn't configured here, so the handler logs the link for the team
    // to hand over — which is exactly the link the customer would receive.
    assert.match(server.out(), /\[password reset\].*https:\/\/harperlinks\.com\/reset\.html\?token=/,
      `expected a link on our own domain:\n${server.out()}`);
    assert.ok(!server.out().includes(SPOOFED),
      "the Host header must not appear in the link");
  } finally {
    await server.stop();
  }
});

test("a half-set base URL is treated as no base URL", () => {
  const baseUrl = require("../src/base-url");
  const real = process.env.PUBLIC_BASE_URL;
  const realRailway = process.env.RAILWAY_PUBLIC_DOMAIN;
  delete process.env.RAILWAY_PUBLIC_DOMAIN;
  try {
    // "harperlinks.com" with no scheme would build "harperlinks.com/reset.html"
    // — a relative path in an email client, i.e. a dead link that reads fine
    // in the logs. Better to refuse and say so.
    process.env.PUBLIC_BASE_URL = "harperlinks.com";
    assert.equal(baseUrl.publicBaseUrl(), null);

    process.env.PUBLIC_BASE_URL = "  https://harperlinks.com/  ";
    assert.equal(baseUrl.publicBaseUrl(), "https://harperlinks.com");

    process.env.PUBLIC_BASE_URL = "";
    assert.equal(baseUrl.publicBaseUrl(), null, "nothing configured must fail closed");
  } finally {
    if (real === undefined) delete process.env.PUBLIC_BASE_URL;
    else process.env.PUBLIC_BASE_URL = real;
    if (realRailway !== undefined) process.env.RAILWAY_PUBLIC_DOMAIN = realRailway;
  }
});
