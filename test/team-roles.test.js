const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

// Team members are real logins inside one customer account. This stands the
// real server up and signs in as each role, because the rules only mean
// anything if the server enforces them — hiding a button is not security.
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-team-"));
process.env.HARPERLINKS_DATA_DIR = DIR;
const auth = require("../src/auth");

const PORT = 47000 + Math.floor(Math.random() * 900);
const BASE = "http://127.0.0.1:" + PORT;
let srv;

async function call(method, url, body, cookie) {
  const r = await fetch(BASE + url, {
    method, headers: Object.assign({ "content-type": "application/json" }, cookie ? { cookie } : {}),
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try { json = await r.json(); } catch { /* not json */ }
  return { status: r.status, json, setCookie: r.headers.get("set-cookie") };
}
async function login(email, password) {
  const r = await call("POST", "/api/auth/login", { email, password });
  assert.equal(r.status, 200, "sign-in failed for " + email + ": " + JSON.stringify(r.json));
  return r.setCookie.split(";")[0];
}

test.before(async () => {
  const olive = auth.createUser({ email: "owner@shop.com", name: "Olive", password: "owner-pass-123", role: "customer", accountId: "olives" });
  auth.setPlan(olive.id, { plan: "business" });   // 5 seats (catalog RULES)
  auth.createUser({ email: "other@else.com", name: "Otto", password: "other-pass-123", role: "customer", accountId: "ottos" });
  srv = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: Object.assign({}, process.env, { PORT: String(PORT), NODE_ENV: "test", HARPERLINKS_DATA_DIR: DIR }),
    stdio: "ignore",
  });
  for (let i = 0; i < 80; i++) {
    try { await fetch(BASE + "/api/auth/me"); return; } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  throw new Error("server didn't start");
});
test.after(() => { if (srv) srv.kill(); });

test("an owner adds staff and view-only people who can sign in to the same account", async () => {
  const owner = await login("owner@shop.com", "owner-pass-123");
  let r = await call("POST", "/api/team", { name: "Sam", email: "sam@shop.com", password: "staff-pass-123", role: "staff" }, owner);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.member.teamRole, "staff");
  r = await call("POST", "/api/team", { name: "Vic", email: "vic@shop.com", password: "viewer-pass-123", role: "viewer" }, owner);
  assert.equal(r.status, 200);

  // bad input is refused with a reason, never a crash
  r = await call("POST", "/api/team", { name: "X", email: "nope", password: "staff-pass-123", role: "staff" }, owner);
  assert.equal(r.status, 400); assert.match(r.json.error, /email/i);
  r = await call("POST", "/api/team", { name: "X", email: "x@shop.com", password: "short", role: "staff" }, owner);
  assert.equal(r.status, 400); assert.match(r.json.error, /8 characters/);
  r = await call("POST", "/api/team", { name: "X", email: "x@shop.com", password: "long-enough-1", role: "god" }, owner);
  assert.equal(r.status, 400);
  r = await call("POST", "/api/team", { name: "Sam again", email: "sam@shop.com", password: "staff-pass-123", role: "staff" }, owner);
  assert.equal(r.status, 400); assert.match(r.json.error, /already/);

  r = await call("GET", "/api/team", null, owner);
  assert.deepEqual(r.json.members.map((m) => m.teamRole).sort(), ["owner", "staff", "viewer"]);

  const staff = await login("sam@shop.com", "staff-pass-123");
  const me = await call("GET", "/api/auth/me", null, staff);
  assert.equal(me.json.user.accountId, "olives", "staff land in the owner's account");
  assert.equal(me.json.user.teamRole, "staff");

  // members are not customers of their own in HQ's sense
  assert.equal(auth.ownerOf("olives").email, "owner@shop.com");
});

test("view-only people can look but not change anything", async () => {
  const viewer = await login("vic@shop.com", "viewer-pass-123");
  assert.equal((await call("GET", "/api/memory", null, viewer)).status, 200);
  const r = await call("POST", "/api/memory", { fact: "We open at 9" }, viewer);
  assert.equal(r.status, 403);
  assert.ok(r.json.viewOnly);
  assert.equal((await call("POST", "/api/leads", { name: "A" }, viewer)).status, 403);
  // they can still change their own password and sign out
  assert.notEqual((await call("POST", "/api/auth/password", { current: "viewer-pass-123", next: "viewer-pass-456" }, viewer)).status, 403);
});

test("staff do the work but can't touch billing, account setup or the team", async () => {
  const staff = await login("sam@shop.com", "staff-pass-123");
  assert.equal((await call("POST", "/api/memory", { fact: "Staff note: we open at 9" }, staff)).status, 200);
  for (const [m, u] of [["POST", "/api/team"], ["DELETE", "/api/team/x"], ["PATCH", "/api/team/x"], ["POST", "/api/billing/checkout"], ["POST", "/api/profile"], ["POST", "/api/knowledge"]]) {
    const r = await call(m, u, {}, staff);
    assert.equal(r.status, 403, m + " " + u + " should be owner-only");
    assert.ok(r.json.ownerOnly);
  }
});

test("owners change roles and remove people; the owner can't be removed and other accounts are off-limits", async () => {
  const owner = await login("owner@shop.com", "owner-pass-123");
  const list = (await call("GET", "/api/team", null, owner)).json.members;
  const vic = list.find((m) => m.email === "vic@shop.com");
  const me = list.find((m) => m.isYou);

  let r = await call("PATCH", "/api/team/" + vic.id, { role: "staff" }, owner);
  assert.equal(r.status, 200); assert.equal(r.json.member.teamRole, "staff");
  r = await call("PATCH", "/api/team/" + me.id, { role: "viewer" }, owner);
  assert.equal(r.status, 400, "the owner's own login can't be demoted");
  r = await call("DELETE", "/api/team/" + me.id, null, owner);
  assert.equal(r.status, 400);

  // someone in another account can't touch this team
  const otto = await login("other@else.com", "other-pass-123");
  r = await call("DELETE", "/api/team/" + vic.id, null, otto);
  assert.equal(r.status, 400);
  assert.ok(auth.findByEmail("vic@shop.com"), "still there");

  r = await call("DELETE", "/api/team/" + vic.id, null, owner);
  assert.equal(r.status, 200);
  assert.equal(auth.findByEmail("vic@shop.com"), null);
  r = await call("POST", "/api/auth/login", { email: "vic@shop.com", password: "viewer-pass-456" });
  assert.equal(r.status, 401, "a removed person can't sign in");
});

test("a disabled owner locks their team out too", async () => {
  const o = auth.findByEmail("owner@shop.com");
  auth.setDisabled(o.id, true);
  const r = await call("POST", "/api/auth/login", { email: "sam@shop.com", password: "staff-pass-123" });
  // login itself succeeds on the password, but every request after is refused
  if (r.status === 200) {
    const c = r.setCookie.split(";")[0];
    assert.equal((await call("GET", "/api/team", null, c)).status, 401);
  }
  auth.setDisabled(o.id, false);
});
