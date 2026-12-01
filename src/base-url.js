// Where this install lives — according to our own configuration, never
// according to the caller.
//
// A Host header is whatever the client typed. Building a password-reset link
// out of it means an attacker can POST /api/auth/forgot for someone else's
// email with Host: attacker.example, and we email that person a link that
// carries their real, valid reset token to the attacker's server. They click
// it, the attacker has the token, and the account is gone. The victim did
// nothing wrong and the email came from us.
//
// So there is exactly one source for the public origin: PUBLIC_BASE_URL, or
// the domain Railway tells us it is serving. If neither is set we return null
// and the caller must refuse to do whatever needed a link. Failing closed
// here is a missing email; failing open is a stolen account.

function publicBaseUrl() {
  const raw = process.env.PUBLIC_BASE_URL
    || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`)
    || "";
  const base = String(raw).trim().replace(/\/+$/, "");
  if (!base) return null;
  // Only ever an absolute http(s) origin. A half-set value like
  // "harperlinks.com" would otherwise produce "harperlinks.com/reset.html",
  // which is a relative path in an email client — a dead link that looks fine
  // in the logs.
  if (!/^https?:\/\/[^/]+/i.test(base)) return null;
  return base;
}

module.exports = { publicBaseUrl };
