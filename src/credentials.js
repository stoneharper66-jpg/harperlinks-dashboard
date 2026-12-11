// The one place integration credentials live.
//
// Before this existed there were three: an encrypted "connector-configs"
// collection that the setup screen wrote and nothing ever read, a handful of
// per-service files like twilio-config.json in the same state, and .env —
// which was the only one that actually worked. So a customer could paste a
// perfectly good Twilio token, see "Connected", and still be told "Twilio is
// not configured" a second later. Every client now reads from here instead.
//
// Resolution order for each field, highest first:
//   1. what this account saved through the dashboard
//   2. the .env variable named in src/connector-defs.js
//   3. the field's default, or empty
//
// Account-scoped connectors land in that customer's own folder, so one
// customer's Shopify token is invisible to every other customer. Global ones
// (our Stripe key, our SMTP login) live at the data root.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { AsyncLocalStorage } = require("async_hooks");

const store = require("./store");
const tenant = require("./tenant");
const { CONNECTORS, isSecretField, requiredFields } = require("./connector-defs");

const COL = "connector-configs";

// ---- the encryption key ----------------------------------------------------
// ENCRYPTION_KEY if it's set, otherwise a key generated once and kept beside
// the session secret. The old code fell back to crypto.randomBytes() per boot,
// which quietly made every saved credential undecryptable on the next restart
// — on Railway, that's every deploy.
const KEY_FILE = path.join(store.ROOT_DIR, "credential-key");
let KEY = null;
function key() {
  if (KEY) return KEY;
  const fromEnv = String(process.env.ENCRYPTION_KEY || "").trim();
  if (fromEnv) {
    // Hash it so any length of configured key yields the 32 bytes AES needs.
    KEY = crypto.createHash("sha256").update(fromEnv).digest();
    return KEY;
  }
  try {
    const onDisk = fs.readFileSync(KEY_FILE);
    if (onDisk.length === 32) { KEY = onDisk; return KEY; }
  } catch { /* first boot */ }
  KEY = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
  fs.writeFileSync(KEY_FILE, KEY, { mode: 0o600 });
  return KEY;
}

function encrypt(plain) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", key(), iv);
  return "v2:" + iv.toString("hex") + ":" + Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]).toString("hex");
}

// Returns null when the value can't be read — a key change, or a value written
// by the old code. Null means "treat as not set", never a thrown request.
function decrypt(stored) {
  const s = String(stored || "");
  if (!s.startsWith("v2:")) return s;           // plain value from before encryption
  const [, ivHex, dataHex] = s.split(":");
  try {
    const d = crypto.createDecipheriv("aes-256-cbc", key(), Buffer.from(ivHex, "hex"));
    return Buffer.concat([d.update(Buffer.from(dataHex, "hex")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

// ---- where a connector's saved values sit ----------------------------------
function def(id) {
  const d = CONNECTORS[id];
  if (!d) throw new Error(`Unknown connector: ${id}`);
  return d;
}

function readSaved(id) {
  const d = def(id);
  if (d.storage === "smtp-global") return store.getGlobal("smtp", {}) || {};
  // GoHighLevel predates this registry and its file is read by the publishing
  // path on every scheduled post. Map onto it rather than migrating live data.
  if (d.storage === "ghl-legacy") return store.getCol("ghl-config", {}) || {};
  const all = d.scope === "global" ? store.getGlobal(COL, {}) : store.getCol(COL, {});
  const row = all && all[id];
  return (row && row.config) || {};
}

function writeSaved(id, values) {
  const d = def(id);
  if (d.storage === "smtp-global") {
    store.saveGlobal("smtp", values);
    return;
  }
  if (d.storage === "ghl-legacy") {
    store.saveCol("ghl-config", values);
    return;
  }
  const all = (d.scope === "global" ? store.getGlobal(COL, {}) : store.getCol(COL, {})) || {};
  all[id] = { config: values, savedAt: new Date().toISOString() };
  if (d.scope === "global") store.saveGlobal(COL, all); else store.saveCol(COL, all);
}

function dropSaved(id) {
  const d = def(id);
  if (d.storage === "smtp-global") { store.saveGlobal("smtp", {}); return; }
  if (d.storage === "ghl-legacy") { store.saveCol("ghl-config", {}); return; }
  const all = (d.scope === "global" ? store.getGlobal(COL, {}) : store.getCol(COL, {})) || {};
  delete all[id];
  if (d.scope === "global") store.saveGlobal(COL, all); else store.saveCol(COL, all);
}

// ---- putting back what the sweep took --------------------------------------
// Before connector-configs.json was named in store.js's GLOBAL list, every
// restart moved it into accounts/main/. Anyone who saved an HQ credential
// between then and now has it sitting in the wrong file, reading as empty.
// Lift those entries back out; a customer's own connectors in that same file
// are account-scoped and stay exactly where they are.
(function repairSweptGlobals() {
  const globalIds = Object.keys(CONNECTORS).filter((id) => CONNECTORS[id].scope === "global" && !CONNECTORS[id].storage);
  let stray;
  try { stray = tenant.run(tenant.MAIN, () => store.getCol(COL, {})) || {}; } catch { return; }

  const moving = globalIds.filter((id) => stray[id]);
  if (!moving.length) return;

  const root = store.getGlobal(COL, {}) || {};
  for (const id of moving) {
    if (!root[id]) root[id] = stray[id];   // never clobber a newer save
    delete stray[id];
  }
  store.saveGlobal(COL, root);
  tenant.run(tenant.MAIN, () => store.saveCol(COL, stray));
  console.log(`Credentials: recovered ${moving.length} HQ credential(s) displaced by the old data sweep`);
})();

// ---- probing an unsaved config ---------------------------------------------
// "Verify before you save" only means something if the verification runs
// against the values being offered. A probe puts them in front of get() for
// the length of one call, so the real client — real network request, real
// error message — tests the real credentials without writing them first.
const probes = new AsyncLocalStorage();

function probe(id, values, fn) {
  const current = probes.getStore() || {};
  return probes.run({ ...current, [id]: clean(id, values) }, fn);
}

function clean(id, values) {
  const out = {};
  (def(id).fields || []).forEach((f) => {
    const v = values && values[f.name];
    if (v !== undefined && v !== null) out[f.name] = String(v).trim();
  });
  return out;
}

// ---- the thing every client calls ------------------------------------------
function get(id) {
  const d = def(id);
  const override = (probes.getStore() || {})[id];
  const saved = readSaved(id);
  const out = {};
  for (const f of d.fields || []) {
    let v;
    // A probe LAYERS over what's stored, it doesn't replace it. Testing a
    // connected app means leaving the password box alone — and reading that
    // blank box as "no password" made Test fail on every app that was
    // already working, which is exactly when people press it.
    const offered = override && override[f.name];
    if (offered) {
      v = offered;                     // as typed, never encrypted
    } else {
      v = saved[f.name];
      if (v && isSecretField(f)) {
        const plain = decrypt(v);
        v = plain === null ? "" : plain;
      }
    }
    // Account-scoped connectors never fall back to HQ's .env outside MAIN.
    const mainOnly = d.envMainOnly || d.scope === "account";
    if (!v && f.env && !(mainOnly && tenant.current() !== tenant.MAIN)) v = process.env[f.env];
    if (!v && f.default) v = f.default;
    out[f.name] = String(v == null ? "" : v).trim();
  }
  return out;
}

function isConfigured(id) {
  const values = get(id);
  return requiredFields(def(id)).every((f) => !!values[f.name]);
}

// Which fields are still blank — so the UI can say what's missing rather than
// just refusing.
function missing(id) {
  const values = get(id);
  return requiredFields(def(id)).filter((f) => !values[f.name]).map((f) => f.label);
}

// Did this come from the dashboard or from .env? Worth showing: a key in .env
// can only be changed by whoever can reach the server.
function source(id) {
  if (!isConfigured(id)) return "none";
  const saved = readSaved(id);
  return requiredFields(def(id)).some((f) => saved[f.name]) ? "saved" : "env";
}

function savedAt(id) {
  const d = def(id);
  if (d.storage === "smtp-global") return null;
  const all = (d.scope === "global" ? store.getGlobal(COL, {}) : store.getCol(COL, {})) || {};
  return (all[id] && all[id].savedAt) || null;
}

function set(id, values) {
  const d = def(id);
  const incoming = clean(id, values);
  // Keep what's already there for any field left blank, so re-saving one
  // field of a three-field connector doesn't wipe the other two.
  const existing = readSaved(id);
  const next = { ...existing };
  for (const f of d.fields || []) {
    const v = incoming[f.name];
    if (v === undefined) continue;
    if (v === "") { delete next[f.name]; continue; }
    next[f.name] = isSecretField(f) ? encrypt(v) : v;
  }
  writeSaved(id, next);
}

function clear(id) {
  dropSaved(id);
}

module.exports = { get, set, clear, isConfigured, missing, source, savedAt, probe, CONNECTORS };
