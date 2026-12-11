// The "sign in with…" apps. Nothing turns green unless the provider really
// answered: a failed first request saves nothing, a forged or stale state is
// refused, and tokens refresh before they expire. The providers are faked by
// swapping global fetch; every request they'd get is checked on the way in.

const { test, beforeEach } = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.HARPERLINKS_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "hl-oauth-"));
delete process.env.PUBLIC_BASE_URL;
const tenant = require("../src/tenant");
const credentials = require("../src/credentials");
const oauth = require("../src/oauth-apps");
const setup = require("../src/connector-setup");

const BASE = "https://app.test";
const realFetch = global.fetch;
let calls = [];
function fake(routes) {
  calls = [];
  global.fetch = async (url, opts = {}) => {
    calls.push({ url: String(url), opts });
    for (const [match, reply] of routes) {
      if (String(url).includes(match)) {
        const r = typeof reply === "function" ? reply(String(url), opts) : reply;
        const status = r.status || 200;
        return { ok: status < 300, status, text: async () => JSON.stringify(r.body || {}), json: async () => r.body || {} };
      }
    }
    throw new Error("unexpected request " + url);
  };
}
const inMain = (fn) => tenant.run(tenant.MAIN, fn);
const stateFrom = (url) => new URL(url).searchParams.get("state");

beforeEach(() => {
  global.fetch = realFetch;
  inMain(() => {
    credentials.set("google-app", { clientId: "gid", clientSecret: "gsecret", redirectUri: BASE + "/api/gcal/callback" });
    credentials.set("xero-app", { clientId: "xid", clientSecret: "xsecret" });
    Object.keys(oauth.SERVICES).forEach((s) => oauth.forget(s));
  });
});

test("consent URL carries the service's scopes, our callback and a signed state", () => inMain(() => {
  const u = new URL(oauth.authUrl("ga", BASE));
  assert.strictEqual(u.origin + u.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.strictEqual(u.searchParams.get("redirect_uri"), BASE + "/api/oauth/callback");
  assert.match(u.searchParams.get("scope"), /analytics\.readonly/);
  assert.strictEqual(u.searchParams.get("access_type"), "offline");
  assert.strictEqual(oauth.readState(u.searchParams.get("state")).s, "ga");
}));

test("a tampered state is refused", () => inMain(() => {
  const st = stateFrom(oauth.authUrl("gmail", BASE));
  const [body, mac] = st.split(".");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url")), s: "xero" })).toString("base64url");
  assert.strictEqual(oauth.readState(forged + "." + mac), null);
  assert.strictEqual(oauth.readState("nonsense"), null);
}));

test("no HQ app registered: the card says it's blocked, and there's no URL", () => inMain(() => {
  credentials.clear("xero-app");
  assert.throws(() => oauth.authUrl("xero", BASE), /registered/);
  const st = setup.status("xero");
  assert.strictEqual(st.blockedBy, "xero-app");
  assert.strictEqual(st.configured, false);
}));

test("callback saves only after a real request works, and shows who it's connected to", async () => {
  await inMain(async () => {
    const state = stateFrom(oauth.authUrl("ga", BASE));
    fake([
      ["oauth2.googleapis.com/token", (u, o) => {
        const f = new URLSearchParams(o.body);
        assert.strictEqual(f.get("code"), "c1");
        assert.strictEqual(f.get("redirect_uri"), BASE + "/api/oauth/callback");
        assert.strictEqual(f.get("client_secret"), "gsecret");
        return { body: { access_token: "AT1", refresh_token: "RT1", expires_in: 3600 } };
      }],
      ["accountSummaries", (u, o) => {
        assert.strictEqual(o.headers.Authorization, "Bearer AT1");
        return { body: { accountSummaries: [{ displayName: "Acme", propertySummaries: [{ property: "properties/42", displayName: "acme.com.au" }] }] } };
      }],
    ]);
    const out = await oauth.callback({ code: "c1", state }, BASE);
    assert.deepStrictEqual(out, { service: "ga", label: "acme.com.au" });
    assert.ok(oauth.has("ga"));
    const st = setup.status("ga");
    assert.strictEqual(st.configured, true);
    assert.strictEqual(st.connectedAs, "acme.com.au");

    fake([["analyticsdata.googleapis.com/v1beta/properties/42:runReport", { body: { rows: [{ metricValues: [{ value: "120" }, { value: "180" }, { value: "450" }] }] } }]]);
    const sum = await oauth.summary("ga");
    assert.strictEqual(sum.visitors, 120);
    assert.strictEqual(sum.views, 450);
  });
});

test("callback whose first request fails stores nothing", async () => {
  await inMain(async () => {
    const state = stateFrom(oauth.authUrl("ga", BASE));
    fake([
      ["oauth2.googleapis.com/token", { body: { access_token: "AT", expires_in: 3600 } }],
      ["accountSummaries", { body: { accountSummaries: [] } }],
    ]);
    await assert.rejects(oauth.callback({ code: "c", state }, BASE), /no Google Analytics property/);
    assert.strictEqual(oauth.has("ga"), false);
  });
});

test("a sign-in started by another account is refused", async () => {
  const state = inMain(() => stateFrom(oauth.authUrl("gmail", BASE)));
  await tenant.run("someone-else", async () => {
    fake([]);
    await assert.rejects(oauth.callback({ code: "c", state }, BASE), /different account/);
    assert.strictEqual(calls.length, 0, "no token was even requested");
  });
});

test("saying no on the provider's screen reads as a sentence", async () => {
  await inMain(async () => {
    await assert.rejects(oauth.callback({ error: "access_denied" }, BASE), /You said no/);
  });
});

test("an expired token is refreshed first, and Xero's rotated refresh token is kept", async () => {
  await inMain(async () => {
    const state = stateFrom(oauth.authUrl("xero", BASE));
    fake([
      ["identity.xero.com/connect/token", (u, o) => {
        assert.strictEqual(o.headers.Authorization, "Basic " + Buffer.from("xid:xsecret").toString("base64"));
        return { body: { access_token: "X1", refresh_token: "XR1", expires_in: -10 } };
      }],
      ["api.xero.com/connections", { body: [{ tenantId: "T9", tenantName: "Bean Café", tenantType: "ORGANISATION" }] }],
    ]);
    await oauth.callback({ code: "c", state }, BASE);
    assert.strictEqual(oauth.label("xero"), "Bean Café");

    fake([
      ["identity.xero.com/connect/token", (u, o) => {
        const f = new URLSearchParams(o.body);
        assert.strictEqual(f.get("grant_type"), "refresh_token");
        assert.strictEqual(f.get("refresh_token"), "XR1");
        return { body: { access_token: "X2", refresh_token: "XR2", expires_in: 1800 } };
      }],
      ["Reports/ProfitAndLoss", (u, o) => {
        assert.strictEqual(o.headers.Authorization, "Bearer X2");
        assert.strictEqual(o.headers["xero-tenant-id"], "T9");
        return { body: { Reports: [{ Rows: [
          { RowType: "Header", Cells: [{ Value: "" }, { Value: "Nov" }] },
          { RowType: "Section", Title: "Income", Rows: [
            { RowType: "Row", Cells: [{ Value: "Sales" }, { Value: "8200.50" }] },
            { RowType: "SummaryRow", Cells: [{ Value: "Total Income" }, { Value: "8200.50" }] },
          ] },
        ] }] } };
      }],
    ]);
    const sum = await oauth.summary("xero");
    assert.strictEqual(sum.income, 8200.5);
    assert.strictEqual(require("../src/store").getCol("oauth-xero", {}).token.refresh_token, "XR2");
  });
});

test("QuickBooks reads the company from realmId and the income total from its report", async () => {
  await inMain(async () => {
    credentials.set("intuit-app", { clientId: "qid", clientSecret: "qs" });
    const state = stateFrom(oauth.authUrl("quickbooks", BASE));
    fake([
      ["oauth.platform.intuit.com", { body: { access_token: "Q1", refresh_token: "QR", expires_in: 3600 } }],
      ["/companyinfo/123", { body: { CompanyInfo: { CompanyName: "Ace Plumbing" } } }],
    ]);
    await assert.rejects(oauth.callback({ code: "c", state }, BASE), /which company/);
    const again = stateFrom(oauth.authUrl("quickbooks", BASE));
    const out = await oauth.callback({ code: "c", state: again, realmId: "123" }, BASE);
    assert.strictEqual(out.label, "Ace Plumbing");

    fake([["/reports/ProfitAndLoss", { body: { Rows: { Row: [
      { group: "Income", Rows: { Row: [{ ColData: [{ value: "Services" }, { value: "5000" }] }] }, Summary: { ColData: [{ value: "Total Income" }, { value: "5000.00" }] } },
    ] } } }]]);
    assert.strictEqual((await oauth.summary("quickbooks")).income, 5000);
  });
});

test("disconnecting forgets the token", async () => {
  await inMain(async () => {
    const state = stateFrom(oauth.authUrl("gmail", BASE));
    fake([
      ["oauth2.googleapis.com/token", { body: { access_token: "G", expires_in: 3600 } }],
      ["gmail/v1/users/me/profile", { body: { emailAddress: "hi@acme.com.au" } }],
    ]);
    await oauth.callback({ code: "c", state }, BASE);
    assert.strictEqual(setup.status("gmail").configured, true);
    setup.removeConnectorConfig("gmail");
    assert.strictEqual(setup.status("gmail").configured, false);
  });
});

test("Square: a bad token never saves; a good one sums completed payments less refunds", async () => {
  await inMain(async () => {
    fake([["/v2/locations", { status: 401, body: { errors: [{ code: "UNAUTHORIZED", detail: "This request could not be authorized." }] } }]]);
    const bad = await setup.setup("square", { accessToken: "nope" });
    assert.strictEqual(bad.ok, false);
    assert.strictEqual(credentials.isConfigured("square"), false);

    fake([["/v2/locations", { body: { locations: [{ business_name: "Bean Café" }] } }]]);
    const good = await setup.setup("square", { accessToken: "EAAAgood" });
    assert.strictEqual(good.ok, true);

    fake([
      ["/v2/payments", { body: { payments: [
        { status: "COMPLETED", amount_money: { amount: 1500, currency: "AUD" } },
        { status: "COMPLETED", amount_money: { amount: 2000, currency: "AUD" }, refunded_money: { amount: 500 } },
        { status: "FAILED", amount_money: { amount: 9999 } },
      ] } }],
      ["/v2/locations", { body: { locations: [{ business_name: "Bean Café" }] } }],
    ]);
    const sum = await require("../src/square").summary();
    assert.strictEqual(sum.income, 30);
    assert.strictEqual(sum.payments, 2);
    assert.strictEqual(sum.label, "Bean Café");
  });
});

test.after(() => { global.fetch = realFetch; });
