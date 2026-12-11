// Custom connectors: point HarperLinks at any webhook URL (Zapier, Make,
// n8n, GHL webhooks, a client's own site — anything that accepts a POST)
// and workflows can send real events to it. Honest by design: every delivery
// records what actually happened, and the Integrations page shows the last
// real result, never a hopeful green light.

const crypto = require("crypto");
const dns = require("dns").promises;
const net = require("net");
const store = require("./store");

const TIMEOUT_MS = 10000;

function list() {
  return store.getCol("connectors", []);
}
function save(cols) {
  store.saveCol("connectors", cols);
}
function get(id) {
  return list().find((c) => c.id === id) || null;
}

// A webhook target must be a public http(s) address. Server-side requests to
// private ranges would let one tenant probe the machine or network this runs
// on (cloud metadata, localhost services) — so those are refused outright.
// Set ALLOW_LOCAL_WEBHOOKS=1 in dev to test against your own machine.
function isPrivateV4(ip) {
  const p = String(ip).split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true; // unparseable: refuse
  return p[0] === 0 ||                                   // 0.0.0.0/8 "this network"
    p[0] === 10 ||                                       // 10/8
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) ||       // 100.64/10 carrier-grade NAT
    p[0] === 127 ||                                      // loopback
    (p[0] === 169 && p[1] === 254) ||                    // link-local, cloud metadata
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||        // 172.16/12
    (p[0] === 192 && p[1] === 0 && p[2] === 0) ||        // 192.0.0/24 IETF
    (p[0] === 192 && p[1] === 168) ||                    // 192.168/16
    (p[0] === 198 && (p[1] === 18 || p[1] === 19)) ||    // 198.18/15 benchmarking
    p[0] >= 224;                                         // multicast, reserved, broadcast
}

// Expand any IPv6 text form to 8 numbers. Handles "::", embedded dotted
// IPv4 ("::ffff:10.0.0.1") and zone ids ("fe80::1%en0").
function v6Groups(ip) {
  let s = String(ip).toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const m = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) {
    const q = m[2].split(".").map(Number);
    s = m[1] + ((q[0] << 8) | q[1]).toString(16) + ":" + ((q[2] << 8) | q[3]).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const all = head.concat(Array(fill).fill("0"), tail);
  if (all.length !== 8) return null;
  const nums = all.map((h) => parseInt(h, 16));
  return nums.some((n) => !Number.isInteger(n) || n < 0 || n > 0xffff) ? null : nums;
}
function v4From(hi, lo) {
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join(".");
}

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return isPrivateV4(ip);
  const g = v6Groups(ip);
  if (!g) return true;                                             // unparseable: refuse
  const zero = (from, to) => g.slice(from, to).every((n) => n === 0);
  if (zero(0, 8)) return true;                                     // :: unspecified
  if (zero(0, 7) && g[7] === 1) return true;                       // ::1 loopback
  if (zero(0, 5) && g[5] === 0xffff) return isPrivateV4(v4From(g[6], g[7]));  // ::ffff:a.b.c.d mapped
  if (zero(0, 6)) return isPrivateV4(v4From(g[6], g[7]));          // ::a.b.c.d compatible (deprecated)
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return isPrivateV4(v4From(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPrivateV4(v4From(g[1], g[2]));     // 6to4
  if ((g[0] & 0xfe00) === 0xfc00) return true;                     // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true;                     // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true;                     // fec0::/10 site-local (deprecated)
  if ((g[0] & 0xff00) === 0xff00) return true;                     // multicast
  return false;
}

async function assertSafeUrl(raw) {
  let u;
  try { u = new URL(String(raw || "").trim()); } catch { throw new Error("That's not a valid URL."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Only http(s) URLs work here.");
  if (u.username || u.password) throw new Error("Credentials don't belong in the URL.");
  if (process.env.ALLOW_LOCAL_WEBHOOKS === "1") return u;
  // URL keeps IPv6 hosts in brackets ("[::1]"), which net.isIP doesn't know.
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.local)$/i.test(host)) throw new Error("That address points at this machine — connectors need a public URL.");
  let addrs = [];
  if (net.isIP(host)) addrs = [host];
  else {
    try { addrs = (await dns.lookup(host, { all: true })).map((a) => a.address); }
    catch { throw new Error("That domain doesn't resolve — check the URL."); }
  }
  if (addrs.some(isPrivateIp)) throw new Error("That address points inside a private network — connectors need a public URL.");
  return u;
}

/**
 * fetch() that never lets a redirect carry it somewhere assertSafeUrl would
 * refuse. Redirects are followed by hand, each hop re-checked, at most
 * `maxRedirects`. Non-GET/HEAD requests don't follow redirects at all.
 * (A DNS answer can still change between the check and the connect; this
 * closes the redirect hole, not rebinding.)
 */
async function safeFetch(url, init = {}, { maxRedirects = 3 } = {}) {
  let current = String(url || "");
  const method = String(init.method || "GET").toUpperCase();
  for (let hop = 0; ; hop++) {
    await assertSafeUrl(current);
    const res = await fetch(current, { ...init, redirect: "manual" });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc && (method === "GET" || method === "HEAD")) {
      if (hop >= maxRedirects) throw new Error("Too many redirects.");
      try { if (res.body) await res.body.cancel(); } catch { /* ignore */ }
      current = new URL(loc, current).href;
      continue;
    }
    return res;
  }
}

/**
 * Read a response body, refusing past `maxBytes` without buffering the rest.
 * Returns a Buffer, or throws "too large".
 */
async function readCapped(res, maxBytes) {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared && declared > maxBytes) {
    try { if (res.body) await res.body.cancel(); } catch { /* ignore */ }
    throw new Error("Response too large.");
  }
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* ignore */ }
      throw new Error("Response too large.");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function create({ name, url, secret }) {
  const n = String(name || "").trim().slice(0, 60);
  if (!n) throw new Error("Give the connector a name.");
  await assertSafeUrl(url);
  const cols = list();
  if (cols.length >= 20) throw new Error("20 connectors is the cap — remove one first.");
  const record = {
    id: store.newId("conn"),
    name: n,
    url: String(url).trim(),
    secret: String(secret || "").trim() || null,
    addedAt: new Date().toISOString(),
    lastStatus: null, // filled by real deliveries only
  };
  cols.push(record);
  save(cols);
  store.logActivity("integration", `Connector "${n}" added`);
  return publicConnector(record);
}

function remove(id) {
  const cols = list();
  const c = cols.find((x) => x.id === id);
  if (!c) throw new Error("No such connector.");
  save(cols.filter((x) => x.id !== id));
  store.logActivity("integration", `Connector "${c.name}" removed`);
}

// What the browser sees — the URL's host (so you know which is which) but
// never the full URL or the signing secret.
function publicConnector(c) {
  let host = "";
  try { host = new URL(c.url).hostname; } catch { /* leave blank */ }
  return { id: c.id, name: c.name, host, hasSecret: !!c.secret, addedAt: c.addedAt, lastStatus: c.lastStatus };
}
function listPublic() {
  return list().map(publicConnector);
}

// POST the event for real. Returns { ok, code?, error? } and records it on
// the connector so the UI can show what genuinely happened last time.
async function fire(id, event, data) {
  const c = get(id);
  if (!c) return { ok: false, error: "connector not found" };
  const body = JSON.stringify({
    event,
    at: new Date().toISOString(),
    business: store.getProfile().name || null,
    data: data || {},
  });
  const headers = { "Content-Type": "application/json", "User-Agent": "HarperLinks-Connector/1.0" };
  if (c.secret) headers["X-HarperLinks-Signature"] = crypto.createHmac("sha256", c.secret).update(body).digest("hex");

  let out;
  try {
    await assertSafeUrl(c.url); // re-check every send — DNS can change
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(c.url, { method: "POST", headers, body, signal: ctrl.signal, redirect: "manual" });
      out = res.ok ? { ok: true, code: res.status } : { ok: false, code: res.status, error: `HTTP ${res.status}` };
    } finally {
      clearTimeout(timer);
    }
  } catch (e) {
    out = { ok: false, error: e.name === "AbortError" ? "timed out after 10s" : e.message };
  }
  // The delivery awaited the network; another request may have added, removed
  // or delivered to a connector meanwhile. Re-read and touch only this row —
  // saving the list read before the fetch would undo those changes.
  const lastStatus = Object.assign({ at: new Date().toISOString(), event }, out);
  const fresh = list();
  const row = fresh.find((x) => x.id === id);
  if (row) {
    row.lastStatus = lastStatus;
    save(fresh);
  }
  return out;
}

async function test(id) {
  const c = get(id);
  if (!c) throw new Error("No such connector.");
  const out = await fire(id, "connector.test", { note: "Test delivery from your HarperLinks dashboard" });
  store.logActivity("integration", out.ok
    ? `Connector "${c.name}" test delivery worked (HTTP ${out.code})`
    : `Connector "${c.name}" test delivery FAILED — ${out.error}`);
  return out;
}

module.exports = { list, listPublic, get, create, remove, fire, test, publicConnector, assertSafeUrl, isPrivateIp, safeFetch, readCapped };
