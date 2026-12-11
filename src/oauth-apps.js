// The "sign in with…" apps: Google Analytics, Search Console, Gmail, Outlook,
// Xero and QuickBooks.
//
// Each one is the same three steps, so they share one flow:
//   1. authUrl()   — a consent URL on the provider's own site, with a signed
//                    `state` that names the service and the account
//   2. callback()  — swap the code for tokens, then make one real request
//                    (connect()) before anything is saved. If that request
//                    fails, nothing is stored and the card stays grey.
//   3. summary()   — the numbers the Analytics page shows, read live
//
// Tokens live in the signed-in account's own folder ("oauth-<service>"),
// exactly like Google Calendar's. Each provider needs HarperLinks to have
// registered an app with it first — that's the HQ card named in `app`.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const store = require("./store");
const tenant = require("./tenant");
const credentials = require("./credentials");

const TIMEOUT_MS = 12000;

const PROVIDERS = {
  google: {
    app: "google-app",
    auth: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
  },
  microsoft: {
    app: "microsoft-app",
    auth: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    extra: { prompt: "select_account" },
  },
  xero: {
    app: "xero-app",
    auth: "https://login.xero.com/identity/connect/authorize",
    token: "https://identity.xero.com/connect/token",
    basic: true,
  },
  intuit: {
    app: "intuit-app",
    auth: "https://appcenter.intuit.com/connect/oauth2",
    token: "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer",
    basic: true,
  },
};

/* ---------------------------------------------------------------- http --- */

async function http(url, { method = "GET", headers = {}, body, form } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const h = { Accept: "application/json", ...headers };
    let payload;
    if (form) { h["Content-Type"] = "application/x-www-form-urlencoded"; payload = new URLSearchParams(form).toString(); }
    else if (body !== undefined) { h["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    const res = await fetch(url, { method, headers: h, body: payload, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* keep the text */ }
    if (!res.ok) {
      const e = json && (json.error_description || (json.error && (json.error.message || json.error)) || json.Detail || json.message
        || (json.Fault && json.Fault.Error && json.Fault.Error[0] && json.Fault.Error[0].Detail));
      throw new Error(`${res.status}: ${typeof e === "string" ? e : text.slice(0, 200) || "request failed"}`);
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

const bearer = (tok, more) => ({ Authorization: `Bearer ${tok}`, ...(more || {}) });
const isoDay = (d) => d.toISOString().slice(0, 10);
function daysAgo(n) { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return d; }

/* Walk a Xero or QuickBooks report for the row whose first cell is `label`
   and hand back its number. Both nest rows inside sections, differently. */
function findTotal(rows, label) {
  for (const r of rows || []) {
    const xeroCells = r.Cells;
    if (xeroCells && xeroCells[0] && String(xeroCells[0].Value).toLowerCase() === label.toLowerCase()) return Number(xeroCells[1] && xeroCells[1].Value) || 0;
    const qbSum = r.Summary && r.Summary.ColData;
    if (qbSum && qbSum[0] && String(qbSum[0].value).toLowerCase() === label.toLowerCase()) return Number(qbSum[1] && qbSum[1].value) || 0;
    const inner = findTotal((r.Rows && (r.Rows.Row || r.Rows)) || [], label);
    if (inner !== null) return inner;
  }
  return null;
}

/* ------------------------------------------------------------ services --- */

const qbBase = () => (process.env.INTUIT_ENV === "sandbox"
  ? "https://sandbox-quickbooks.api.intuit.com" : "https://quickbooks.api.intuit.com");

const SERVICES = {
  ga: {
    provider: "google",
    scopes: ["https://www.googleapis.com/auth/analytics.readonly"],
    // Which property to read: the first one this Google account can see.
    async connect(tok) {
      const j = await http("https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=50", { headers: bearer(tok) });
      const props = [];
      (j && j.accountSummaries || []).forEach((a) => (a.propertySummaries || []).forEach((p) => props.push({ id: p.property, name: p.displayName, account: a.displayName })));
      if (!props.length) throw new Error("That Google account has no Google Analytics property. Sign in with the account that owns your site's Analytics.");
      return { property: props[0].id, label: props[0].name, properties: props.slice(0, 20) };
    },
    async summary(tok, meta) {
      const j = await http(`https://analyticsdata.googleapis.com/v1beta/${meta.property}:runReport`, {
        method: "POST", headers: bearer(tok),
        body: { dateRanges: [{ startDate: "28daysAgo", endDate: "today" }], metrics: [{ name: "activeUsers" }, { name: "sessions" }, { name: "screenPageViews" }] },
      });
      const v = (j && j.rows && j.rows[0] && j.rows[0].metricValues) || [];
      return { period: "Last 28 days", label: meta.label, visitors: Number(v[0] && v[0].value) || 0, sessions: Number(v[1] && v[1].value) || 0, views: Number(v[2] && v[2].value) || 0 };
    },
  },

  gsc: {
    provider: "google",
    scopes: ["https://www.googleapis.com/auth/webmasters.readonly"],
    async connect(tok) {
      const j = await http("https://www.googleapis.com/webmasters/v3/sites", { headers: bearer(tok) });
      const sites = (j && j.siteEntry || []).filter((s) => s.permissionLevel !== "siteUnverifiedUser");
      if (!sites.length) throw new Error("That Google account has no verified site in Search Console yet.");
      return { site: sites[0].siteUrl, label: sites[0].siteUrl.replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/$/, "") };
    },
    async summary(tok, meta) {
      const j = await http(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(meta.site)}/searchAnalytics/query`, {
        method: "POST", headers: bearer(tok), body: { startDate: isoDay(daysAgo(28)), endDate: isoDay(new Date()) },
      });
      const r = (j && j.rows && j.rows[0]) || {};
      return { period: "Last 28 days", label: meta.label, clicks: r.clicks || 0, impressions: r.impressions || 0, position: r.position ? Math.round(r.position * 10) / 10 : null };
    },
  },

  gmail: {
    provider: "google",
    scopes: ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.send"],
    async connect(tok) {
      const j = await http("https://gmail.googleapis.com/gmail/v1/users/me/profile", { headers: bearer(tok) });
      return { label: j.emailAddress };
    },
    async summary(tok, meta) {
      const j = await http("https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX", { headers: bearer(tok) });
      return { label: meta.label, unread: j.messagesUnread || 0, total: j.messagesTotal || 0 };
    },
  },

  outlook: {
    provider: "microsoft",
    scopes: ["offline_access", "User.Read", "Mail.ReadWrite", "Mail.Send"],
    async connect(tok) {
      const j = await http("https://graph.microsoft.com/v1.0/me", { headers: bearer(tok) });
      return { label: j.mail || j.userPrincipalName || j.displayName };
    },
    async summary(tok, meta) {
      const j = await http("https://graph.microsoft.com/v1.0/me/mailFolders/inbox", { headers: bearer(tok) });
      return { label: meta.label, unread: j.unreadItemCount || 0, total: j.totalItemCount || 0 };
    },
  },

  xero: {
    provider: "xero",
    scopes: ["openid", "profile", "email", "offline_access", "accounting.transactions.read", "accounting.reports.read", "accounting.settings.read"],
    async connect(tok) {
      const j = await http("https://api.xero.com/connections", { headers: bearer(tok) });
      const org = (j || []).find((c) => c.tenantType === "ORGANISATION") || (j || [])[0];
      if (!org) throw new Error("Xero didn't share any organisation. Tick your business on Xero's screen and try again.");
      return { tenant: org.tenantId, label: org.tenantName };
    },
    async summary(tok, meta) {
      const q = `fromDate=${isoDay(daysAgo(30))}&toDate=${isoDay(new Date())}`;
      const j = await http(`https://api.xero.com/api.xro/2.0/Reports/ProfitAndLoss?${q}`, { headers: bearer(tok, { "xero-tenant-id": meta.tenant }) });
      const rep = j && j.Reports && j.Reports[0];
      return { period: "Last 30 days", label: meta.label, income: findTotal(rep && rep.Rows, "Total Income") || 0 };
    },
  },

  quickbooks: {
    provider: "intuit",
    scopes: ["com.intuit.quickbooks.accounting"],
    async connect(tok, query) {
      const realm = String(query.realmId || "").replace(/\D/g, "");
      if (!realm) throw new Error("QuickBooks didn't say which company. Try again and pick your company.");
      const j = await http(`${qbBase()}/v3/company/${realm}/companyinfo/${realm}?minorversion=75`, { headers: bearer(tok) });
      return { realm, label: (j && j.CompanyInfo && j.CompanyInfo.CompanyName) || "QuickBooks company" };
    },
    async summary(tok, meta) {
      const q = `start_date=${isoDay(daysAgo(30))}&end_date=${isoDay(new Date())}&minorversion=75`;
      const j = await http(`${qbBase()}/v3/company/${meta.realm}/reports/ProfitAndLoss?${q}`, { headers: bearer(tok) });
      return { period: "Last 30 days", label: meta.label, income: findTotal(j && j.Rows && j.Rows.Row, "Total Income") || 0 };
    },
  },
};

/* --------------------------------------------------------- the HQ apps --- */

function appConfig(provider) {
  return credentials.get(PROVIDERS[provider].app) || {};
}

// The address the provider sends people back to. One for every service, so
// each HQ app only ever needs this one URL registered.
function redirectUri(base) {
  const b = String(process.env.PUBLIC_BASE_URL || base || "").replace(/\/$/, "");
  return `${b}/api/oauth/callback`;
}

// Same honesty as Google's: providers only confirm an app during a real
// sign-in, so this is a "both halves are here" check and says so.
function appHealth(provider) {
  const c = appConfig(provider);
  if (!c.clientId || !c.clientSecret) return { connected: false, reason: "Client ID and secret are both needed." };
  return { connected: true, note: "Saved. The provider only confirms these during the first real sign-in." };
}

/* --------------------------------------------------------------- state --- */

let STATE_KEY = null;
function stateKey() {
  if (STATE_KEY) return STATE_KEY;
  const env = String(process.env.ENCRYPTION_KEY || "").trim();
  if (env) return (STATE_KEY = crypto.createHash("sha256").update("oauth-state:" + env).digest());
  const file = path.join(store.ROOT_DIR, "oauth-state-key");
  try { const k = fs.readFileSync(file); if (k.length === 32) return (STATE_KEY = k); } catch { /* make one */ }
  STATE_KEY = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, STATE_KEY, { mode: 0o600 });
  return STATE_KEY;
}
const sign = (s) => crypto.createHmac("sha256", stateKey()).update(s).digest("base64url");

// `state` carries the service and account, signed, and dies after 15 minutes.
// It's how the callback knows what was being connected, and that it was us
// who started it — not a link someone else sent.
function makeState(service) {
  const body = Buffer.from(JSON.stringify({ s: service, a: tenant.current(), t: Date.now(), n: crypto.randomBytes(6).toString("hex") })).toString("base64url");
  return `${body}.${sign(body)}`;
}
function readState(state) {
  const [body, mac] = String(state || "").split(".");
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(mac);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  let s; try { s = JSON.parse(Buffer.from(body, "base64url").toString()); } catch { return null; }
  if (!s || !SERVICES[s.s] || Date.now() - s.t > 15 * 60 * 1000) return null;
  return s;
}

/* --------------------------------------------------------------- flow --- */

function authUrl(service, base) {
  const svc = SERVICES[service];
  if (!svc) throw new Error(`Unknown app: ${service}`);
  const p = PROVIDERS[svc.provider];
  const c = appConfig(svc.provider);
  if (!c.clientId || !c.clientSecret) throw new Error("HarperLinks hasn't registered this app yet.");
  const params = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: redirectUri(base),
    response_type: "code",
    scope: svc.scopes.join(" "),
    state: makeState(service),
    ...(p.extra || {}),
  });
  return `${p.auth}?${params}`;
}

async function tokenRequest(provider, form) {
  const p = PROVIDERS[provider];
  const c = appConfig(provider);
  const headers = {};
  if (p.basic) headers.Authorization = "Basic " + Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64");
  else { form.client_id = c.clientId; form.client_secret = c.clientSecret; }
  const t = await http(p.token, { method: "POST", headers, form });
  if (!t || !t.access_token) throw new Error("The provider didn't hand back an access token.");
  return t;
}

const col = (service) => "oauth-" + service;
function held(service) { return store.getCol(col(service), {}); }
function has(service) { const d = held(service); return !!(d.token && d.token.access_token); }

function keep(service, t, meta, previous) {
  const token = {
    access_token: t.access_token,
    // Xero and Intuit hand out a new refresh token each time; Google often
    // doesn't send one on refresh, so the old one is kept.
    refresh_token: t.refresh_token || (previous && previous.refresh_token) || null,
    expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
  };
  const d = held(service);
  store.saveCol(col(service), { token, meta: meta || d.meta || {}, savedAt: d.savedAt && !meta ? d.savedAt : new Date().toISOString() });
}

// A working access token, refreshed a minute before it runs out.
async function accessToken(service) {
  const d = held(service);
  if (!d.token || !d.token.access_token) return null;
  if (d.token.expires_at && d.token.expires_at - Date.now() > 60 * 1000) return d.token.access_token;
  if (!d.token.refresh_token) return d.token.access_token;
  const t = await tokenRequest(SERVICES[service].provider, { grant_type: "refresh_token", refresh_token: d.token.refresh_token });
  keep(service, t, null, d.token);
  return t.access_token;
}

// The provider sent the person back. Swap the code, make one real request,
// and only then save. Returns { service, label } or throws a readable error.
async function callback(query, base) {
  if (query.error) throw new Error(query.error_description || (query.error === "access_denied" ? "You said no on the sign-in screen." : query.error));
  const st = readState(query.state);
  if (!st) throw new Error("That sign-in link has expired. Start again from Connections.");
  if (st.a !== tenant.current()) throw new Error("That sign-in was started from a different account.");
  if (!query.code) throw new Error("The provider didn't send a code back.");
  const svc = SERVICES[st.s];
  const t = await tokenRequest(svc.provider, { grant_type: "authorization_code", code: String(query.code), redirect_uri: redirectUri(base) });
  const meta = await svc.connect(t.access_token, query);
  keep(st.s, t, meta);
  return { service: st.s, label: meta.label };
}

function forget(service) { store.saveCol(col(service), {}); }

// What it's connected to, for the card: "you@business.com", "My Site".
function label(service) { const d = held(service); return (d.meta && d.meta.label) || null; }

async function health(service) {
  if (!has(service)) return { connected: false, reason: "Not signed in yet." };
  try {
    await SERVICES[service].summary(await accessToken(service), held(service).meta || {});
    return { connected: true, note: label(service) };
  } catch (e) {
    return { connected: false, reason: e.message };
  }
}

async function summary(service) {
  return SERVICES[service].summary(await accessToken(service), held(service).meta || {});
}

module.exports = { SERVICES, PROVIDERS, authUrl, callback, has, label, forget, health, summary, appHealth, redirectUri, readState, makeState, findTotal };
