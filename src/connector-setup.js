// The setup API behind Connections: list what can be connected, say honestly
// whether each one really is, test credentials before storing them, and store
// them where every client will actually read them (src/credentials.js).
//
// What changed: this file used to own its own encrypted store that nothing
// else read, and "test" called client.health() — which read .env, not the
// credentials being offered. So a correct key failed and a saved key did
// nothing. Both halves now run against the real thing.

const credentials = require("./credentials");
const store = require("./store");
const { CONNECTORS, isSecretField } = require("./connector-defs");

// The client that knows how to reach each service. Kept here rather than in
// connector-defs.js so the definitions stay plain data.
const CLIENTS = {
  stripe: () => require("./stripe"),
  twilio: () => require("./twilio"),
  gcal: () => require("./gcal"),
  "google-app": () => ({ health: () => require("./gcal").appHealth() }),
  videoai: () => require("./videoai"),
  whatsapp: () => require("./whatsapp"),
  shopify: () => require("./shopify"),
  wordpress: () => require("./wordpress"),
  smtp: () => require("./notify"),
  resend: () => require("./notify"),
  ghl: () => require("./ghl"),
  github: () => require("./github"),
  square: () => require("./square"),
  "microsoft-app": () => ({ health: async () => require("./oauth-apps").appHealth("microsoft") }),
  "xero-app": () => ({ health: async () => require("./oauth-apps").appHealth("xero") }),
  "intuit-app": () => ({ health: async () => require("./oauth-apps").appHealth("intuit") }),
};
const oauthApps = require("./oauth-apps");

function getConnector(id) {
  return CONNECTORS[id];
}

// "Configured" means different things for the two kinds of connector. For an
// API-key one it's "we hold every required field". For an OAuth one there are
// no fields at all to hold, so the only honest answer is whether this account
// actually came back from the consent screen with a token — an empty field
// list must never read as connected.
const TOKEN_HELD = {
  gcal: () => !!require("./gcal").getToken(),
};
Object.keys(oauthApps.SERVICES).forEach((id) => { TOKEN_HELD[id] = () => oauthApps.has(id); });

function isConnected(id) {
  if (TOKEN_HELD[id]) return TOKEN_HELD[id]();
  return credentials.isConfigured(id);
}

// Fields as the browser may see them: a secret is never sent back, only the
// fact that one is held.
function publicFields(id) {
  const def = CONNECTORS[id];
  const values = credentials.get(id);
  return (def.fields || []).map((f) => ({
    name: f.name,
    label: f.label,
    type: f.type,
    placeholder: f.placeholder || "",
    options: f.options,
    default: f.default,
    optional: !!f.optional,
    secret: isSecretField(f),
    value: isSecretField(f) ? "" : values[f.name] || "",
    isSet: !!values[f.name],
  }));
}

// One connector's honest state. `blockedBy` is the connector that has to be
// done first — a customer can't authorise Google Calendar until HarperLinks
// has registered its Google app, and a button that can't work is worse than
// a sentence explaining why.
function status(id) {
  const def = CONNECTORS[id];
  const blocked = def.needs && !credentials.isConfigured(def.needs) ? def.needs : null;
  return {
    id,
    name: def.name,
    description: def.description,
    category: def.category,
    group: def.group,
    scope: def.scope,
    setupMethod: def.setupMethod,
    instructions: def.instructions,
    fields: publicFields(id),
    configured: isConnected(id),
    // Which account it's signed in to — "you@business.com", "My Café".
    connectedAs: oauthApps.SERVICES[id] ? oauthApps.label(id) : null,
    missing: def.setupMethod === "oauth" ? [] : credentials.missing(id),
    // An optional field that's worth chasing anyway: the thing still counts
    // as connected, but something it could do isn't happening.
    warnings: (def.fields || [])
      .filter((f) => f.warnWhenEmpty && !credentials.get(id)[f.name])
      .map((f) => f.warnWhenEmpty),
    source: def.setupMethod === "oauth" ? (isConnected(id) ? "saved" : "none") : credentials.source(id),
    savedAt: credentials.savedAt(id),
    blockedBy: blocked,
    blockedReason: blocked
      ? `HarperLinks has to register its ${CONNECTORS[blocked].name.replace(/ \(HQ\)$/, "")} first — that's on us, not you.`
      : null,
  };
}

function list() {
  return Object.keys(CONNECTORS).map(status);
}

// Service errors are written for whoever wrote the API. The person reading
// this is a business owner who pasted a key, so say what to do about it — and
// keep what the service actually said, because that's the honest part.
function friendly(name, raw) {
  const m = String(raw || "");
  if (/\b(401|403)\b|unauthor|authentication|invalid (username|api key|token)|forbidden/i.test(m)) {
    return `${name} rejected those details. Check the key is the current one and copied in full — no spaces at the ends.`;
  }
  if (/ENOTFOUND|EAI_AGAIN|getaddrinfo/i.test(m)) {
    return "Couldn't find that address — check the web address is right.";
  }
  if (/ETIMEDOUT|ECONNREFUSED|ECONNRESET|abort|socket hang up|fetch failed/i.test(m)) {
    return `Couldn't reach ${name}. It may be down, or the address may be wrong.`;
  }
  if (/\b404\b|not found/i.test(m)) {
    return `Reached that address, but ${name} isn't answering there. Check the URL.`;
  }
  if (/\b429\b|rate limit/i.test(m)) {
    return `${name} is rate-limiting us. Wait a minute and try again.`;
  }
  return m;
}

// Try the credentials being offered, for real, before anything is written.
// credentials.probe puts them in front of get() for the length of the call,
// so the client makes a genuine request with them and we report what the
// service itself said.
async function testConnectorConfig(id, config) {
  const def = CONNECTORS[id];
  if (!def) return { ok: false, error: `Unknown connector: ${id}` };

  const client = CLIENTS[id] && CLIENTS[id]();
  if (!client || typeof client.health !== "function") {
    return { ok: true, message: "Saved. There's no live check for this one yet." };
  }

  try {
    const result = await credentials.probe(id, config, () => client.health());
    if (result && result.connected === false) {
      const raw = result.reason || "";
      const said = friendly(def.name, raw);
      return { ok: false, error: said, detail: said === raw ? null : raw };
    }
    return {
      ok: true,
      message: `Connected — we reached ${def.name} with those details.`,
      detail: (result && result.note) || null,
    };
  } catch (e) {
    const said = friendly(def.name, e.message);
    return { ok: false, error: said, detail: said === e.message ? null : e.message };
  }
}

// Test first, save only if it answered. A connector with no health check of
// its own saves straight away and says so, rather than claiming a check it
// never ran.
async function setup(id, config) {
  const def = CONNECTORS[id];
  if (!def) throw new Error(`Unknown connector: ${id}`);
  if (def.needs && !credentials.isConfigured(def.needs)) {
    throw new Error(`${CONNECTORS[def.needs].name} has to be set up first.`);
  }

  const test = await testConnectorConfig(id, config);
  if (!test.ok) return { ok: false, error: test.error, detail: test.detail, saved: false };

  credentials.set(id, config);
  store.logActivity("integration", `${def.name} connected`);
  return { ok: true, message: test.message, saved: true, status: status(id) };
}

function removeConnectorConfig(id) {
  const def = CONNECTORS[id];
  if (!def) throw new Error(`Unknown connector: ${id}`);
  credentials.clear(id);
  if (oauthApps.SERVICES[id]) oauthApps.forget(id);
  store.logActivity("integration", `${def.name} disconnected`);
  // A value in .env outlives a disconnect — say so rather than letting the
  // card flip back to green with no explanation.
  return { ok: true, stillSetByEnv: credentials.isConfigured(id) };
}

function getOAuthUrl(id, userId, base) {
  const def = CONNECTORS[id];
  if (!def || def.setupMethod !== "oauth") throw new Error(`${id} does not support OAuth`);
  if (def.needs && !credentials.isConfigured(def.needs)) {
    throw new Error(`${CONNECTORS[def.needs].name} has to be set up first.`);
  }
  if (id === "gcal") return require("./gcal").getAuthUrl(userId);
  if (oauthApps.SERVICES[id]) return oauthApps.authUrl(id, base);
  throw new Error(`OAuth not configured for ${id}`);
}

module.exports = {
  CONNECTORS,
  getConnector,
  list,
  status,
  setup,
  testConnectorConfig,
  removeConnectorConfig,
  getOAuthUrl,
  isConnected,
  // kept so older callers keep working
  isConfigured: (id) => isConnected(id),
  getConnectorConfig: (id) => credentials.get(id),
  saveConnectorConfig: (id, config) => credentials.set(id, config),
};
