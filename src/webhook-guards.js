// Checks for inbound provider webhooks that have no session to lean on.
// Pure functions so they can be tested without a server.

const crypto = require("crypto");

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ""), "utf8");
  const y = Buffer.from(String(b || ""), "utf8");
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

/**
 * Meta (WhatsApp Cloud API) signs the raw body with the app secret:
 *   X-Hub-Signature-256: sha256=<hex hmac>
 * With a secret: the signature must match. Without one: refuse in production
 * (log it so the operator knows to set it), allow only in local dev.
 */
function checkMetaSignature(rawBody, header, appSecret, { live } = {}) {
  if (!appSecret) {
    if (live) return { ok: false, status: 503, reason: "WhatsApp app secret not configured — refusing unsigned webhook" };
    return { ok: true, unsigned: true };
  }
  const h = String(header || "");
  if (!h.startsWith("sha256=")) return { ok: false, status: 403, reason: "missing X-Hub-Signature-256" };
  if (!rawBody) return { ok: false, status: 400, reason: "no raw body to verify" };
  const expect = "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  return safeEqual(h, expect) ? { ok: true } : { ok: false, status: 403, reason: "signature mismatch" };
}

/**
 * Video AI status callbacks. The token is required when one is configured.
 * The video id must belong to a job we created; any download URL must be https.
 */
function checkVideoAi({ token, expectedToken, body, jobs }) {
  if (expectedToken && !safeEqual(token, expectedToken)) return { ok: false, status: 403, reason: "bad webhook token" };
  const b = body && typeof body === "object" ? body : {};
  const id = b.video_id;
  if (!id || typeof id !== "string") return { ok: false, status: 400, reason: "no video id" };
  if (!(jobs || []).some((j) => j && j.providerId && j.providerId === id)) {
    return { ok: false, status: 404, reason: "unknown video id" };
  }
  if (b.download_url !== undefined && b.download_url !== null && b.download_url !== "") {
    let u;
    try { u = new URL(String(b.download_url)); } catch { return { ok: false, status: 400, reason: "bad download url" }; }
    if (u.protocol !== "https:") return { ok: false, status: 400, reason: "download url must be https" };
  }
  return { ok: true };
}

module.exports = { checkMetaSignature, checkVideoAi, safeEqual };
