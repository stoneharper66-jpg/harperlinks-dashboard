// Which hostname belongs to which customer's site.
//
// Two ways a customer gets an address:
//   <account>.harperlinks.com     — ours, free, works the moment the
//                                   wildcard DNS exists
//   their-own-domain.com.au       — theirs, claimed here, pointed at us
//                                   with a CNAME
//
// The registry is GLOBAL on purpose: a domain is a key into someone's
// business, so two accounts must never be able to hold the same one, and
// looking one up must not require opening every tenant's folder. That also
// means the file MUST be in src/store.js's GLOBAL set — off that list it
// gets swept into accounts/main/ on boot and silently reads back empty
// (that exact bug has happened twice before; see the note in store.js).

const store = require("./store");

const COL = "domains";

// Hostnames that can never be a customer site, whatever the registry says.
// The dashboard itself lives on some of these; the rest are reserved so a
// customer can't claim "www" and swallow the brand.
const RESERVED_SUBS = new Set(["www", "app", "api", "mail", "admin", "dashboard", "hq", "status"]);
const OUR_APEX = "harperlinks.com";

function all() {
  const row = store.getGlobal(COL, { list: [] });
  return Array.isArray(row.list) ? row.list : [];
}

function save(list) {
  store.saveGlobal(COL, { list, updatedAt: new Date().toISOString() });
}

function normalize(domain) {
  return String(domain || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, "");
}

function isValidDomain(domain) {
  const d = normalize(domain);
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(d) && d.length <= 253;
}

/**
 * Claim a domain for an account. Throws if it's malformed, ours, or already
 * someone else's — "already yours" is a no-op, because re-saving settings
 * must never error.
 */
function claim(domain, accountId) {
  const d = normalize(domain);
  if (!isValidDomain(d)) throw new Error("That doesn't look like a domain name. Something like yourbusiness.com.au.");
  if (d === OUR_APEX || d.endsWith("." + OUR_APEX)) {
    throw new Error("harperlinks.com addresses are assigned automatically — you don't need to claim one.");
  }
  const list = all();
  const existing = list.find((x) => x.domain === d);
  if (existing && existing.accountId !== accountId) {
    throw new Error("That domain is already connected to another HarperLinks account.");
  }
  if (!existing) {
    // one custom domain per account: claiming a new one releases the old
    const kept = list.filter((x) => x.accountId !== accountId);
    kept.push({ domain: d, accountId, at: new Date().toISOString() });
    save(kept);
  }
  return d;
}

function release(accountId) {
  save(all().filter((x) => x.accountId !== accountId));
}

function domainOf(accountId) {
  const row = all().find((x) => x.accountId === accountId);
  return row ? row.domain : null;
}

/**
 * hostname → accountId, or null when this host isn't a customer site.
 * This runs on EVERY request, so it has to be fast and it has to be exact:
 * serving account A's site on account B's domain would be the worst kind of
 * wrong. The dashboard's own hosts are excluded before anything else.
 */
function resolveHost(hostname, dashboardHosts) {
  const h = normalize(hostname);
  if (!h) return null;
  if ((dashboardHosts || []).includes(h)) return null;
  if (h === "localhost" || h === "127.0.0.1" || /^[\d.]+$/.test(h)) return null;

  // our wildcard: <account>.harperlinks.com
  if (h.endsWith("." + OUR_APEX)) {
    const sub = h.slice(0, -(OUR_APEX.length + 1));
    if (sub.includes(".") || RESERVED_SUBS.has(sub)) return null;
    const tenant = require("./tenant");
    return tenant.isValidId(sub) ? sub : null;
  }
  if (h === OUR_APEX) return null;   // the marketing site, never a tenant

  const row = all().find((x) => x.domain === h);
  return row ? row.accountId : null;
}

module.exports = { claim, release, domainOf, resolveHost, normalize, isValidDomain, RESERVED_SUBS, OUR_APEX };
