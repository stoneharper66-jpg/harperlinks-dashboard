// Credential tests. These exist because the thing they cover was broken in
// the worst possible way: the dashboard said "Connected", the store held an
// encrypted key, and every client went on reading .env and reporting "not
// configured". So the tests below are mostly about one question — does what
// I saved come back out of the door the clients actually use?

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "hl-creds-"));
process.env.HARPERLINKS_DATA_DIR = TMP;
process.env.ENCRYPTION_KEY = "test-key-for-credentials-suite";

const tenant = require("../src/tenant");
const credentials = require("../src/credentials");
const setup = require("../src/connector-setup");

const as = (acc, fn) => tenant.run(acc, fn);

test("a saved credential is what the client reads back", () => {
  as("acme", () => {
    credentials.set("shopify", { storeUrl: "https://acme.myshopify.com", accessToken: "shpat_secret" });
    const got = credentials.get("shopify");
    assert.equal(got.storeUrl, "https://acme.myshopify.com");
    assert.equal(got.accessToken, "shpat_secret");
    assert.ok(credentials.isConfigured("shopify"));
  });
});

test("the client module itself sees it — not just the store", () => {
  as("acme", () => {
    // src/shopify.js is what every tool call goes through. Before the rewire
    // this returned the .env value (nothing) no matter what had been saved.
    const shopify = require("../src/shopify");
    assert.ok(shopify.isConfigured());
    assert.equal(shopify.config().accessToken, "shpat_secret");
  });
});

test("secrets are encrypted on disk, non-secrets are not", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(TMP, "accounts", "acme", "connector-configs.json"), "utf8"));
  assert.ok(raw.shopify.config.accessToken.startsWith("v2:"), "token should be encrypted");
  assert.ok(!raw.shopify.config.accessToken.includes("shpat_secret"));
  assert.equal(raw.shopify.config.storeUrl, "https://acme.myshopify.com");
});

test("one customer cannot see another's credentials", () => {
  as("other", () => {
    assert.equal(credentials.isConfigured("shopify"), false);
    assert.equal(credentials.get("shopify").accessToken, "");
  });
});

test("saving one field keeps the others", () => {
  as("acme", () => {
    credentials.set("shopify", { storeUrl: "https://moved.myshopify.com" });
    const got = credentials.get("shopify");
    assert.equal(got.storeUrl, "https://moved.myshopify.com");
    assert.equal(got.accessToken, "shpat_secret", "the token should survive a URL-only save");
  });
});

test("env fills a field nothing was saved for, and saved values win over env", () => {
  process.env.WORDPRESS_SITE_URL = "https://from-env.com";
  process.env.WORDPRESS_USERNAME = "envuser";
  process.env.WORDPRESS_API_TOKEN = "envtoken";
  // .env is HQ's own: only the founding account falls back to it. A customer
  // account used to inherit it silently and publish as HarperLinks.
  as("acme", () => {
    assert.equal(credentials.get("wordpress").siteUrl, "", "a customer must never read HQ's .env");
    assert.equal(credentials.isConfigured("wordpress"), false);
  });
  as(tenant.MAIN, () => {
    assert.equal(credentials.get("wordpress").siteUrl, "https://from-env.com");
    assert.equal(credentials.source("wordpress"), "env");

    credentials.set("wordpress", { siteUrl: "https://saved.com" });
    assert.equal(credentials.get("wordpress").siteUrl, "https://saved.com");
    assert.equal(credentials.get("wordpress").username, "envuser", "env still covers the untouched field");
    assert.equal(credentials.source("wordpress"), "saved");
  });
  delete process.env.WORDPRESS_SITE_URL;
  delete process.env.WORDPRESS_USERNAME;
  delete process.env.WORDPRESS_API_TOKEN;
});

test("disconnecting removes the saved copy", () => {
  as("acme", () => {
    credentials.clear("shopify");
    assert.equal(credentials.isConfigured("shopify"), false);
  });
});

test("missing() names the empty fields, so the UI can say what's needed", () => {
  as("acme", () => {
    credentials.set("twilio", { accountSid: "AC123" });
    assert.deepEqual(credentials.missing("twilio"), ["Auth token", "Twilio number"]);
    assert.equal(credentials.isConfigured("twilio"), false);
    credentials.clear("twilio");
  });
});

test("a probe is visible to the client and leaves nothing behind", async () => {
  await as("acme", async () => {
    const wordpress = require("../src/wordpress");
    await credentials.probe("wordpress", { siteUrl: "https://probed.com", username: "u", apiToken: "t" }, () => {
      assert.equal(wordpress.config().siteUrl, "https://probed.com");
    });
    assert.notEqual(credentials.get("wordpress").siteUrl, "https://probed.com");
  });
});

test("a connector that fails its check is not saved", async () => {
  await as("acme", async () => {
    // Nothing is listening on this port, so the health check genuinely fails.
    const out = await setup.setup("wordpress", {
      siteUrl: "http://127.0.0.1:9", username: "u", apiToken: "t",
    });
    assert.equal(out.ok, false);
    assert.equal(out.saved, false);
    assert.ok(out.error, "the real reason should come back");
    assert.notEqual(credentials.get("wordpress").siteUrl, "http://127.0.0.1:9");
  });
});

test("Google Calendar is blocked, with a reason, until the HQ app exists", () => {
  as("acme", () => {
    const st = setup.status("gcal");
    assert.equal(st.blockedBy, "google-app");
    assert.match(st.blockedReason, /Google app/);
    assert.throws(() => setup.getOAuthUrl("gcal", "u1"), /has to be set up first/);
  });
});

test("status never leaks a secret back to the browser", () => {
  as("acme", () => {
    credentials.set("twilio", { accountSid: "AC9", authToken: "super-secret", fromNumber: "+61400000000" });
    const st = setup.status("twilio");
    const token = st.fields.find((f) => f.name === "authToken");
    assert.equal(token.value, "", "the secret must not be sent");
    assert.equal(token.isSet, true, "but the UI needs to know one is held");
    assert.ok(!JSON.stringify(st).includes("super-secret"));
  });
});

test("a credential written with a different key reads as missing, not as a crash", () => {
  as("acme", () => {
    const file = path.join(TMP, "accounts", "acme", "connector-configs.json");
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    raw.twilio.config.authToken = "v2:" + "0".repeat(32) + ":" + "ab".repeat(16);
    fs.writeFileSync(file, JSON.stringify(raw));
    assert.equal(credentials.get("twilio").authToken, "");
    assert.equal(credentials.isConfigured("twilio"), false);
  });
});

test("global connectors are shared, not per-account", () => {
  as("acme", () => credentials.set("stripe", { secretKey: "rk_test_hq" }));
  as("someone-else", () => {
    assert.equal(credentials.get("stripe").secretKey, "rk_test_hq");
  });
});

test("an OAuth connector with no fields is not 'connected' just because it has nothing to fill", () => {
  as("acme", () => {
    // gcal declares no fields, so a plain field check calls it configured.
    // What matters is whether this account holds a Google token.
    assert.equal(setup.status("gcal").configured, false);
    assert.deepEqual(setup.status("gcal").missing, []);
  });
});

// A health check that doesn't use the credentials isn't a health check. The
// WordPress one used to fetch /wp-json with no auth and never look at the
// status code, so any URL returning JSON passed — wrong password included.
test("WordPress: a wrong application password is rejected, a right one saves", async () => {
  const http = require("http");
  const good = "Basic " + Buffer.from("stone:right").toString("base64");
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if ((req.headers.authorization || "") !== good) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ message: "Invalid username or password." }));
    }
    res.end(JSON.stringify({ name: "Test Site" }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;

  try {
    await as("wptest", async () => {
      const bad = await setup.setup("wordpress", { siteUrl: url, username: "stone", apiToken: "wrong" });
      assert.equal(bad.ok, false);
      assert.equal(bad.saved, false);
      assert.match(bad.detail || bad.error, /401|Invalid username/);

      const ok = await setup.setup("wordpress", { siteUrl: url, username: "stone", apiToken: "right" });
      assert.equal(ok.ok, true);
      assert.equal(credentials.get("wordpress").apiToken, "right");
    });
  } finally {
    server.close();
  }
});

// GoHighLevel is the publishing engine behind every social card, and it has
// held its credentials in ghl-config.json since before this registry existed.
// Reading it through credentials must not change where it lives, and must not
// hand HQ's token to a customer account.
test("GoHighLevel: still reads and writes its own file, and env is HQ-only", () => {
  process.env.GHL_TOKEN = "pit-hq-only";
  process.env.GHL_LOCATION_ID = "loc-hq";
  const ghl = require("../src/ghl");
  try {
    as(tenant.MAIN, () => {
      assert.equal(credentials.get("ghl").token, "pit-hq-only", "the founding account may fall back to .env");
    });
    as("acme", () => {
      assert.equal(credentials.get("ghl").token, "",
        "the credential store hands a customer nothing of HQ's");
      // ghl.config() does deliberately fall back to HQ's engine so a customer
      // can connect socials with no setup call — who may see which account is
      // enforced by ownership, and that's covered in ghl-sharing.test.js.

      ghl.saveConfig({ token: "pit-acme", locationId: "loc-acme" });
      assert.equal(credentials.get("ghl").token, "pit-acme");
      assert.ok(ghl.isConfigured());
    });
    // the file the publishing path has always read
    const raw = JSON.parse(fs.readFileSync(path.join(TMP, "accounts", "acme", "ghl-config.json"), "utf8"));
    assert.ok(raw.token.startsWith("v2:"), "the token is encrypted now");
    assert.equal(raw.locationId, "loc-acme");
  } finally {
    delete process.env.GHL_TOKEN;
    delete process.env.GHL_LOCATION_ID;
  }
});

// The Stripe webhook secret is the switch for auto-provisioning: without it a
// payment arrives and nobody's account gets built. It's optional so billing
// still counts as connected, which is exactly why it needs to nag.
test("Stripe stays connected without the webhook secret, but says what's off", () => {
  as(tenant.MAIN, () => {
    credentials.set("stripe", { secretKey: "rk_test_hq" });
    const st = setup.status("stripe");
    assert.equal(st.configured, true);
    assert.deepEqual(st.missing, [], "an optional field is not 'missing'");
    assert.match(st.warnings[0], /won't be created automatically/);

    credentials.set("stripe", { webhookSecret: "whsec_test" });
    assert.deepEqual(setup.status("stripe").warnings, []);
    assert.equal(credentials.get("stripe").secretKey, "rk_test_hq", "the key survives");
  });
});

// Pressing Test on an app that's already connected is the common case — you
// changed one field and want to check it. The password box is deliberately
// left blank there, and reading that as "no password" made the check fail on
// every working app.
test("a probe layers over what's stored instead of replacing it", async () => {
  await as("acme", async () => {
    credentials.set("wordpress", { siteUrl: "https://a.com", username: "u", apiToken: "secret-token" });
    await credentials.probe("wordpress", { siteUrl: "https://b.com" }, () => {
      const seen = credentials.get("wordpress");
      assert.equal(seen.siteUrl, "https://b.com", "the changed field is the new one");
      assert.equal(seen.apiToken, "secret-token", "the untouched secret is still there");
      assert.equal(seen.username, "u");
    });
  });
});
