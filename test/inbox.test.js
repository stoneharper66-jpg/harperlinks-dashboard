// The shared inbox, and the one rule it must never break.
//
// Every customer publishes through HarperLinks' single GoHighLevel location.
// Social ACCOUNTS survive that because each has an id and src/ghl.js records
// whose it is — test/ghl-sharing.test.js is that wall.
//
// Conversations have no such marker. On a shared location every customer's
// contacts sit in one pile and /conversations/search returns the lot, with
// nothing on the record saying whose is whose. So src/inbox.js refuses to
// read anything at all while the location is shared, and this file is the
// wall for that. If the first test here fails, one business can read another
// business's customer DMs.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-inbox-"));
process.env.HARPERLINKS_DATA_DIR = TMP;
process.env.ENCRYPTION_KEY = "test-key-for-inbox";
delete process.env.GHL_TOKEN;
delete process.env.GHL_LOCATION_ID;

const tenant = require("../src/tenant");
const credentials = require("../src/credentials");

// A stand-in GoHighLevel. It records every request so the tests can assert on
// what was actually asked for, including the Version header — searching
// conversations is still on the dated header while everything else is v3, and
// getting that wrong is a 404 that looks like an empty inbox.
const seen = [];
let scopes = { read: true, write: true };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  seen.push({ method: req.method, path: url.pathname, query: url.search,
              version: req.headers.version, auth: req.headers.authorization });
  res.setHeader("content-type", "application/json");

  const refuse = () => {
    res.statusCode = 401;
    res.end(JSON.stringify({ statusCode: 401, message: "The token is not authorized for this scope." }));
  };

  if (url.pathname === "/conversations/search") {
    if (!scopes.read) return refuse();
    return res.end(JSON.stringify({
      total: 2,
      conversations: [
        { id: "cv1", contactId: "ct1", fullName: "Jas Patel", type: "TYPE_FB_MESSENGER",
          lastMessageType: "TYPE_INSTAGRAM", lastMessageBody: "do you ship to Perth?", unreadCount: 2,
          email: "jas@example.com", phone: "+61400000001" },
        { id: "cv2", contactId: "ct2", fullName: "", contactName: "", type: "TYPE_SMS",
          lastMessageBody: "thanks!", unreadCount: 0, email: "", phone: "+61400000002" },
      ],
    }));
  }
  if (/^\/conversations\/[^/]+\/messages$/.test(url.pathname)) {
    if (!scopes.read) return refuse();
    return res.end(JSON.stringify({ messages: { lastMessageId: "m2", nextPage: false, messages: [
      { id: "m2", body: "yes we do", messageType: "TYPE_INSTAGRAM", direction: "outbound",
        dateAdded: "2026-12-02T03:00:00.000Z", status: "delivered" },
      { id: "m1", body: "do you ship to Perth?", messageType: "TYPE_INSTAGRAM", direction: "inbound",
        dateAdded: "2026-12-02T02:00:00.000Z", status: "read" },
      { id: "m0", body: "", messageType: "TYPE_CALL", direction: "inbound",
        dateAdded: "2026-12-02T01:00:00.000Z", meta: { callStatus: "completed", callDuration: "74" } },
    ] } }));
  }
  if (url.pathname === "/conversations/messages" && req.method === "POST") {
    if (!scopes.write) return refuse();
    let body = "";
    req.on("data", (c) => (body += c));
    return req.on("end", () => {
      seen[seen.length - 1].body = JSON.parse(body || "{}");
      res.end(JSON.stringify({ conversationId: "cv1", messageId: "m3" }));
    });
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ message: "not found" }));
});

let inbox;
test.before(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.GHL_API = `http://127.0.0.1:${server.address().port}`;
  inbox = require("../src/inbox");
});
test.after(() => server.close());

function asOwnLocation() {
  // credentials of this account's own → config().shared is false
  tenant.run("solo-co", () => credentials.set("ghl", { token: "pit-own", locationId: "loc-own" }));
}

// ---------------------------------------------------------------------------

test("the shared location gets no inbox at all", async () => {
  // HQ holds the only credentials, so this account is riding on the shared one.
  tenant.run(tenant.MAIN, () => credentials.set("ghl", { token: "pit-hq", locationId: "loc-hq" }));
  const before = seen.length;

  const out = await tenant.run("rider-co", () => inbox.list());

  assert.equal(out.ok, false, "a shared location must never return conversations");
  assert.equal(out.reason, "shared-location");
  assert.deepEqual(out.conversations, []);
  assert.equal(seen.length, before,
    "it must not even ASK GoHighLevel — the request itself would pull another business's messages back");
});

test("a shared location can't read one conversation either", async () => {
  const before = seen.length;
  const out = await tenant.run("rider-co", () => inbox.thread("cv1"));
  assert.equal(out.ok, false);
  assert.equal(out.reason, "shared-location");
  assert.equal(seen.length, before, "guessing a conversation id must not reach the API");
});

test("a shared location can't reply, so it can't answer somebody else's customer", async () => {
  const before = seen.length;
  const out = await tenant.run("rider-co", () => inbox.reply({
    contactId: "ct1", channel: "instagram", message: "hello",
  }));
  assert.equal(out.ok, false);
  assert.equal(out.reason, "shared-location");
  assert.equal(seen.length, before);
});

test("the refusal explains itself without blaming the customer", async () => {
  const out = await tenant.run("rider-co", () => inbox.availability());
  assert.match(out.message, /shared/i);
  assert.ok(!/error|failed|invalid/i.test(out.message), "this isn't a fault, it's a boundary");
});

// ---------------------------------------------------------------------------
// With its own location, the location boundary IS the customer boundary.
// ---------------------------------------------------------------------------

test("an account with its own location gets its conversations", async () => {
  asOwnLocation();
  const out = await tenant.run("solo-co", () => inbox.list());
  assert.equal(out.ok, true);
  assert.equal(out.conversations.length, 2);

  const first = out.conversations[0];
  assert.equal(first.name, "Jas Patel");
  assert.equal(first.channel, "facebook", "TYPE_FB_MESSENGER is a Facebook DM");
  assert.equal(first.unread, 2);
  // a contact with no name at all still has to be addressable
  assert.equal(out.conversations[1].name, "+61400000002");
});

test("conversations search is asked on the dated API version, not v3", async () => {
  const call = seen.filter((s) => s.path === "/conversations/search").pop();
  assert.equal(call.version, "2021-04-15",
    "v3 404s on this endpoint, which would read as an empty inbox rather than an error");
  assert.equal(call.auth, "Bearer pit-own", "it must use THIS account's token, not HQ's");
});

test("a thread reads oldest-first, and a call is not a blank message", async () => {
  const out = await tenant.run("solo-co", () => inbox.thread("cv1"));
  assert.equal(out.ok, true);
  assert.deepEqual(out.messages.map((m) => m.id), ["m0", "m1", "m2"], "people read downwards");
  assert.equal(out.messages[1].inbound, true);
  assert.equal(out.messages[2].inbound, false);
  const call = out.messages[0];
  assert.equal(call.channel, "call");
  assert.deepEqual(call.call, { status: "completed", seconds: 74 });
});

test("a reply goes back out the door it came in", async () => {
  const out = await tenant.run("solo-co", () => inbox.reply({
    contactId: "ct1", channel: "instagram", message: "  yes, we post Australia-wide  ",
  }));
  assert.equal(out.ok, true);
  const sent = seen.filter((s) => s.path === "/conversations/messages").pop();
  assert.equal(sent.body.type, "IG", "an Instagram DM must not be answered by SMS");
  assert.equal(sent.body.contactId, "ct1");
  assert.equal(sent.body.message, "yes, we post Australia-wide", "trimmed, not padded");
});

test("a channel we can read but not send on says so instead of guessing", async () => {
  const out = await tenant.run("solo-co", () => inbox.reply({
    contactId: "ct1", channel: "review", message: "thanks!",
  }));
  assert.equal(out.ok, false);
  assert.match(out.error, /can't reply on it yet/i);
});

test("an empty reply is refused before it reaches anybody", async () => {
  const before = seen.filter((s) => s.path === "/conversations/messages").length;
  const out = await tenant.run("solo-co", () => inbox.reply({ contactId: "ct1", channel: "sms", message: "   " }));
  assert.equal(out.ok, false);
  assert.equal(seen.filter((s) => s.path === "/conversations/messages").length, before);
});

test("a missing scope reads as 'ours to fix', never as the API's own words", async () => {
  scopes = { read: false, write: false };
  try {
    const out = await tenant.run("solo-co", () => inbox.availability({ fresh: true }));
    assert.equal(out.available, false);
    assert.equal(out.reason, "scopes");
    assert.ok(!/scope|401/i.test(out.message), `reads like an API error: "${out.message}"`);
    assert.ok(out.missingScopes.includes("conversations.readonly"), "it has to name what to tick");
  } finally {
    scopes = { read: true, write: true };
  }
});
