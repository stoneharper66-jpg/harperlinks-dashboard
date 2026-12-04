// Domains are keys into someone's business. These tests are the wall for
// the two ways that can go wrong: two accounts holding one domain, and a
// hostname resolving to the wrong tenant's site.

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-domains-"));

const domains = require("../src/domains");
const store = require("../src/store");

const DASH = ["harperlinks-dashboard-production.up.railway.app"];

test("a claimed domain resolves to its account, and only its account", () => {
  domains.claim("rosies-florist.com.au", "rosies-florist");
  assert.equal(domains.resolveHost("rosies-florist.com.au", DASH), "rosies-florist");
  assert.equal(domains.resolveHost("ROSIES-FLORIST.COM.AU", DASH), "rosies-florist");
  assert.equal(domains.resolveHost("https://rosies-florist.com.au/", DASH), "rosies-florist");
});

test("nobody can take a domain another account already holds", () => {
  assert.throws(() => domains.claim("rosies-florist.com.au", "rival-florist"),
    /already connected to another/);
  // and the registry is unchanged by the failed attempt
  assert.equal(domains.resolveHost("rosies-florist.com.au", DASH), "rosies-florist");
});

test("re-claiming your own domain is a quiet no-op", () => {
  assert.equal(domains.claim("rosies-florist.com.au", "rosies-florist"), "rosies-florist.com.au");
});

test("claiming a new domain releases the old one — one per account", () => {
  domains.claim("rosiesflowers.com", "rosies-florist");
  assert.equal(domains.resolveHost("rosiesflowers.com", DASH), "rosies-florist");
  assert.equal(domains.resolveHost("rosies-florist.com.au", DASH), null,
    "the old domain must stop resolving, or a lapsed domain bought by a stranger still serves her site");
});

test("our subdomains resolve by account id", () => {
  assert.equal(domains.resolveHost("rosies-florist.harperlinks.com", DASH), "rosies-florist");
});

test("the dashboard's own hosts are never a customer site", () => {
  for (const h of DASH.concat(["localhost", "127.0.0.1", "harperlinks.com"])) {
    assert.equal(domains.resolveHost(h, DASH), null, h + " must reach the app, not a site");
  }
});

test("reserved subdomains can't be swallowed by an account name", () => {
  for (const sub of ["www", "app", "api", "mail", "admin"]) {
    assert.equal(domains.resolveHost(sub + ".harperlinks.com", DASH), null,
      sub + ".harperlinks.com is brand surface, not a tenant");
  }
});

test("garbage never claims anything", () => {
  for (const bad of ["", "not a domain", "javascript:alert(1)", "a.b", "-x.com", "x-.com"]) {
    assert.throws(() => domains.claim(bad, "someone"), /doesn't look like a domain|assigned automatically/,
      JSON.stringify(bad));
  }
  assert.throws(() => domains.claim("rosie.harperlinks.com", "rosies-florist"),
    /assigned automatically/, "our own apex can't be claimed as a custom domain");
});

test("the registry file is on the GLOBAL list, or a restart empties it", () => {
  // the sweep bug has happened twice; this pins the fix for domains.json
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "store.js"), "utf8");
  assert.match(src, /"domains\.json"/,
    "domains.json missing from store.js GLOBAL set — boot will sweep the registry into accounts/main/ and every customer domain dies");
});
