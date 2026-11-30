// Every customer posts through HarperLinks' one GoHighLevel location, because
// a location each needs the paid agency tier. That makes these tests the wall:
// GoHighLevel isn't keeping one customer's Instagram out of another customer's
// dashboard, src/ghl.js is. If something here fails, a business can see — or
// post to, or disconnect — an account that isn't theirs.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-ghl-"));
process.env.HARPERLINKS_DATA_DIR = TMP;
process.env.ENCRYPTION_KEY = "test-key-for-ghl-sharing";
delete process.env.GHL_TOKEN;
delete process.env.GHL_LOCATION_ID;

const tenant = require("../src/tenant");
const credentials = require("../src/credentials");

// A stand-in GoHighLevel holding one shared location's social accounts.
const accounts = [];
let nextId = 1;
const server = http.createServer((req, res) => {
  res.setHeader("content-type", "application/json");
  // Only HQ's token is real here, so a request made with anything else
  // proves which credentials the code actually reached for.
  if ((req.headers.authorization || "") !== "Bearer pit-hq") {
    res.statusCode = 401;
    return res.end(JSON.stringify({ message: "Invalid Private Integration token" }));
  }
  const url = new URL(req.url, "http://x");
  // attach: POST /social-media-posting/oauth/<loc>/<platform>/accounts/<id>
  const attach = url.pathname.match(/^\/social-media-posting\/oauth\/[^/]+\/([^/]+)\/accounts\/[^/]+$/);
  if (attach && req.method === "POST") {
    let body = "";
    req.on("data", (c) => (body += c));
    return req.on("end", () => {
      const page = JSON.parse(body || "{}");
      accounts.push({ id: "acct" + nextId++, name: page.name, platform: attach[1] });
      res.end(JSON.stringify({ results: { ok: true } }));
    });
  }
  const del = url.pathname.match(/^\/social-media-posting\/[^/]+\/accounts\/([^/]+)$/);
  if (del && req.method === "DELETE") {
    const i = accounts.findIndex((a) => a.id === del[1]);
    if (i >= 0) accounts.splice(i, 1);
    return res.end(JSON.stringify({ ok: true }));
  }
  if (/^\/social-media-posting\/[^/]+\/accounts$/.test(url.pathname)) {
    return res.end(JSON.stringify({ results: { accounts } }));
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ message: "not found" }));
});

let ghl;
const as = (acc, fn) => tenant.run(acc, fn);

test("setup: point the engine at a stub GoHighLevel", async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.GHL_API = `http://127.0.0.1:${server.address().port}`;
  ghl = require("../src/ghl");
  as(tenant.MAIN, () => ghl.saveConfig({ token: "pit-hq", locationId: "loc-hq" }));
});

test("HQ keeps the channels that were already in its location", async () => {
  accounts.push({ id: "acct-legacy", name: "Harper Links", platform: "youtube" });
  await as(tenant.MAIN, async () => {
    const mine = await ghl.listAccounts();
    assert.deepEqual(mine.map((a) => a.id), ["acct-legacy"],
      "an account connected before ownership existed still belongs to HQ");
  });
});

test("a new customer inherits the engine but owns nothing in it", async () => {
  await as("florist", async () => {
    assert.ok(ghl.isConfigured(), "they can connect socials the minute they sign up");
    assert.deepEqual(await ghl.listAccounts(), [],
      "HQ's YouTube must not show up in a customer's dashboard");
  });
});

test("what a customer connects is theirs, and only theirs", async () => {
  await as("florist", async () => {
    const out = await ghl.oauthAttach("instagram", "oauth1", { id: "pg1", name: "South Perth Flowers" });
    assert.equal(out.connected, true);
    assert.deepEqual((await ghl.listAccounts()).map((a) => a.name), ["South Perth Flowers"]);
  });
  await as("cafe", async () => {
    assert.deepEqual(await ghl.listAccounts(), [],
      "the florist's Instagram is invisible to the next customer");
  });
  await as(tenant.MAIN, async () => {
    assert.deepEqual((await ghl.listAccounts()).map((a) => a.id), ["acct-legacy"],
      "and it doesn't drift into HQ's list either");
  });
});

test("two customers each see exactly their own", async () => {
  await as("cafe", async () => {
    await ghl.oauthAttach("instagram", "oauth2", { id: "pg2", name: "Mount Lawley Coffee" });
    assert.deepEqual((await ghl.listAccounts()).map((a) => a.name), ["Mount Lawley Coffee"]);
  });
  await as("florist", async () => {
    assert.deepEqual((await ghl.listAccounts()).map((a) => a.name), ["South Perth Flowers"]);
  });
});

test("a customer cannot disconnect someone else's account", async () => {
  const cafesAccount = accounts.find((a) => a.name === "Mount Lawley Coffee");
  await as("florist", async () => {
    await assert.rejects(() => ghl.removeAccount(cafesAccount.id), /isn't connected to this business/);
  });
  // and it's still there
  assert.ok(accounts.some((a) => a.id === cafesAccount.id));
});

test("a customer can disconnect their own, and it stops being theirs", async () => {
  await as("florist", async () => {
    const mine = (await ghl.listAccounts())[0];
    await ghl.removeAccount(mine.id);
    assert.deepEqual(await ghl.listAccounts(), []);
    assert.equal(ghl.owns(mine.id), false);
  });
});

test("posting only ever reaches this customer's accounts", async () => {
  await as("florist", async () => {
    // The florist has nothing connected now, and the cafe's Instagram is
    // sitting in the same GoHighLevel location.
    const out = await ghl.publishPost({ platform: "instagram", content: "hello" });
    assert.equal(out.ok, false);
    assert.match(out.reason, /No instagram account connected/);
  });
});

test("a customer with their own engine is not on the shared one", async () => {
  await as("bigclient", async () => {
    ghl.saveConfig({ token: "pit-their-own", locationId: "loc-theirs" });
    // Their own token is wrong for the stub, which proves it's being used
    // rather than HQ's.
    const h = await ghl.health();
    assert.equal(h.connected, false);
    assert.match(h.reason, /401|Invalid Private Integration token/);
  });
});

test("teardown", () => {
  server.close();
  delete process.env.GHL_API;
});
