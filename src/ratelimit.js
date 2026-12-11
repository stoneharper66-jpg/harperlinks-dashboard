// Small in-memory rate limiter, shared by the public and sign-in routes.
//
// Keys on req.ip. With `app.set("trust proxy", 1)` Express takes the address
// the ONE proxy in front of us (Railway's edge) saw — the last entry of
// X-Forwarded-For — rather than the first entry, which is whatever the caller
// typed. Keying on the first entry let anyone reset their own limit with a
// made-up header on every request.

const buckets = new Map(); // key → timestamps inside the longest window used

function clientIp(req) {
  return String((req && (req.ip || (req.socket && req.socket.remoteAddress))) || "?");
}

/**
 * Record one hit for `key` and say whether it is over `max` within `windowMs`.
 * Returns true when the caller should be refused.
 */
function hit(key, max, windowMs) {
  const now = Date.now();
  const k = `${windowMs}:${key}`;
  const hits = (buckets.get(k) || []).filter((t) => now - t < windowMs);
  hits.push(now);
  buckets.set(k, hits);
  if (buckets.size > 20000) {
    // Drop anything whose newest hit is outside its window; clear if still huge.
    for (const [bk, ts] of buckets) {
      const w = Number(bk.split(":")[0]);
      if (!ts.length || now - ts[ts.length - 1] >= w) buckets.delete(bk);
    }
    if (buckets.size > 20000) buckets.clear();
  }
  return hits.length > max;
}

/** Say whether `key` is already over without recording a hit. */
function over(key, max, windowMs) {
  const now = Date.now();
  const hits = (buckets.get(`${windowMs}:${key}`) || []).filter((t) => now - t < windowMs);
  return hits.length >= max;
}

function reset() { buckets.clear(); }

module.exports = { clientIp, hit, over, reset };
