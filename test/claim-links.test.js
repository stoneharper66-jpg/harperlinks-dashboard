const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// HARPERLINKS_DATA_DIR, not DATA_DIR — the store reads the former, so the
// wrong name here silently points the test at the real data directory.
process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-claimlink-"));

const claims = require("../src/claims");

/* The rescue link an admin copies out of HQ and sends to somebody who has
   already paid. Everything here is about it being a link that works when
   pasted somewhere else, which is the only place it is ever used. */

function withBase(value, fn) {
  const before = process.env.PUBLIC_BASE_URL;
  const rail = process.env.RAILWAY_PUBLIC_DOMAIN;
  if (value === null) { delete process.env.PUBLIC_BASE_URL; delete process.env.RAILWAY_PUBLIC_DOMAIN; }
  else process.env.PUBLIC_BASE_URL = value;
  try { return fn(); } finally {
    if (before === undefined) delete process.env.PUBLIC_BASE_URL; else process.env.PUBLIC_BASE_URL = before;
    if (rail !== undefined) process.env.RAILWAY_PUBLIC_DOMAIN = rail;
  }
}

test("the rescue link is absolute, and points at the configured address", () => {
  withBase("https://app.harperlinks.com", () => {
    const link = claims.linkFor("tok_123");
    assert.ok(link.startsWith("https://app.harperlinks.com/claim.html?token="),
      `got ${link}`);
  });
});

test("the address comes from configuration, not from wherever the admin is browsing", () => {
  withBase("https://app.harperlinks.com", () => {
    // The route used to pass the request's Host header in as the base, so
    // an admin on the railway.app address copied a railway.app link and
    // sent it to a customer. Passing a base still works — it is how the
    // tests and any future caller override it — but the ROUTE must not,
    // which is asserted by the shape of the no-base call above.
    const fromHost = claims.linkFor("tok_123", "http://localhost:4711");
    const configured = claims.linkFor("tok_123");
    assert.notEqual(fromHost, configured);
    assert.ok(configured.startsWith("https://app.harperlinks.com/"));
  });
});

test("with nothing configured it produces a path, not a link — which is why the route refuses", () => {
  withBase(null, () => {
    const link = claims.linkFor("tok_123");
    // This is the fact the route's guard depends on. "/claim.html?token=..."
    // reads as a perfectly good link in a dashboard and is nothing at all
    // once pasted into a text message, so the route returns 503 rather than
    // handing it over. If this ever starts returning something absolute,
    // that guard is silently dead and this test is the warning.
    assert.ok(!/^https?:\/\//i.test(link),
      `expected a bare path with no origin configured, got ${link}`);
  });
});

test("the token is URL-encoded, so a link survives being pasted", () => {
  withBase("https://app.harperlinks.com", () => {
    const link = claims.linkFor("a+b/c=d");
    assert.ok(link.includes("token=a%2Bb%2Fc%3Dd"), `got ${link}`);
  });
});

test("only unclaimed, unexpired purchases show up as waiting", () => {
  const fresh = claims.create({
    email: "waiting@buyer.com", name: "W", business: "W Co",
    plan: "starter", trialing: true, sessionId: "cs_waiting",
  });
  const done = claims.create({
    email: "already@buyer.com", name: "A", business: "A Co",
    plan: "starter", trialing: true, sessionId: "cs_already",
  });

  let ids = claims.pending().map((c) => c.id);
  assert.ok(ids.includes(fresh.claim.id), "a new purchase should be waiting");
  assert.ok(ids.includes(done.claim.id));

  // Mark one used, the way redeeming does.
  const file = path.join(process.env.HARPERLINKS_DATA_DIR, "claims.json");
  const all = JSON.parse(fs.readFileSync(file, "utf8"));
  all.find((c) => c.id === done.claim.id).usedAt = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(all));

  ids = claims.pending().map((c) => c.id);
  assert.ok(ids.includes(fresh.claim.id));
  assert.ok(!ids.includes(done.claim.id),
    "somebody who has already made their account must not sit in the rescue list forever");
});

test.after(() => fs.rmSync(process.env.HARPERLINKS_DATA_DIR, { recursive: true, force: true }));
