/* Proving a launch-spot claim is a real person: the email has to be a real,
   deliverable address, the phone (optional) has to be a real number, and
   they confirm one of them with a 6-digit code.

   Codes live in memory for 10 minutes (a restart just means "send a new
   code"). A successful check hands back a signed token, good for 2 hours,
   that /api/public/reserve requires. The token is an HMAC over the email,
   so nothing about it needs storing. */
const crypto = require("crypto");
const dns = require("dns").promises;

const CODE_TTL = 10 * 60 * 1000;
const TOKEN_TTL = 2 * 60 * 60 * 1000;
const RESEND_GAP = 30 * 1000;
const MAX_TRIES = 5;
const codes = new Map(); // email -> { hash, exp, tries, channel, sentAt, sends }

/* ---------- email ---------- */
const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
// Throwaway inbox services: an address there isn't someone we can reach later.
const DISPOSABLE = new Set(("mailinator.com guerrillamail.com guerrillamail.net sharklasers.com 10minutemail.com tempmail.com temp-mail.org " +
  "yopmail.com trashmail.com getnada.com nada.email dispostable.com maildrop.cc throwawaymail.com fakeinbox.com mintemail.com " +
  "mohmal.com emailondeck.com tempmailo.com tempr.email moakt.com burnermail.io spamgourmet.com mailnesia.com mytemp.email " +
  "discard.email tempinbox.com 33mail.com mailpoof.com inboxkitten.com").split(" "));
// Common slips in the big providers' names.
const TYPOS = { "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com",
  "gnail.com": "gmail.com", "hotmial.com": "hotmail.com", "hotmail.co": "hotmail.com", "outlok.com": "outlook.com", "yaho.com": "yahoo.com",
  "yahoo.co": "yahoo.com", "icloud.co": "icloud.com", "iclod.com": "icloud.com", "bigpond.co": "bigpond.com" };

const mxCache = new Map();
async function domainTakesMail(domain) {
  const hit = mxCache.get(domain);
  if (hit && Date.now() - hit.at < 6 * 3600 * 1000) return hit.ok;
  let ok = null; // null = couldn't tell (DNS trouble): don't punish the person for it
  try {
    const mx = await Promise.race([dns.resolveMx(domain), new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 4000))]);
    ok = Array.isArray(mx) && mx.some((m) => m.exchange && m.exchange !== ".");
  } catch (e) {
    if (e.code === "ENOTFOUND" || e.code === "ENODATA" || e.code === "NXDOMAIN") {
      // No MX: mail falls back to the domain's own address, if it has one.
      try { ok = (await dns.resolve4(domain)).length > 0; } catch (e2) { ok = e2.code === "ENOTFOUND" || e2.code === "ENODATA" ? false : null; }
    }
  }
  if (ok !== null) mxCache.set(domain, { ok, at: Date.now() });
  return ok;
}

async function checkEmail(raw) {
  const email = String(raw || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 120) return { ok: false, error: "That email doesn't look right." };
  const domain = email.split("@")[1];
  if (TYPOS[domain]) return { ok: false, error: `Did you mean ${email.split("@")[0]}@${TYPOS[domain]}?`, suggest: email.split("@")[0] + "@" + TYPOS[domain] };
  if (DISPOSABLE.has(domain)) return { ok: false, error: "Please use an email you'll keep. Temporary inboxes won't get our launch email." };
  if (/\.(test|example|invalid|localhost)$/.test(domain) && process.env.NODE_ENV === "production") return { ok: false, error: "That email doesn't look right." };
  if (!/\.(test|example)$/.test(domain)) {
    const takes = await domainTakesMail(domain);
    if (takes === false) return { ok: false, error: `We can't find ${domain}. Check the part after the @.` };
  }
  return { ok: true, email };
}

/* ---------- phone ---------- */
// Australian numbers in any common shape, or any international number in +
// form. Returned in E.164 so a text can actually be sent to it.
function checkPhone(raw) {
  const s = String(raw || "").trim();
  if (!s) return { ok: true, phone: "", e164: "" };
  if (/[^\d\s()+.-]/.test(s)) return { ok: false, error: "A phone number only has digits." };
  let d = s.replace(/[^\d+]/g, "");
  if (d.startsWith("00")) d = "+" + d.slice(2);
  let e164;
  if (d.startsWith("+61")) e164 = "+61" + d.slice(3).replace(/^0/, "");
  else if (d.startsWith("+")) e164 = d;
  else if (/^0[2-478]\d{8}$/.test(d)) e164 = "+61" + d.slice(1);
  else if (/^61[2-478]\d{8}$/.test(d)) e164 = "+" + d;
  else if (/^[2-478]\d{8}$/.test(d)) e164 = "+61" + d;
  else return { ok: false, error: "That doesn't look like a phone number. Try 04xx xxx xxx." };
  if (e164.startsWith("+61")) {
    const n = e164.slice(3);
    if (!/^[2-478]\d{8}$/.test(n)) return { ok: false, error: "That doesn't look like an Australian number. Try 04xx xxx xxx." };
  } else if (!/^\+[1-9]\d{7,14}$/.test(e164)) {
    return { ok: false, error: "That doesn't look like a phone number." };
  }
  if (/^(\d)\1+$/.test(e164.replace(/^\+61/, "").slice(1))) return { ok: false, error: "That doesn't look like a real number." };
  const mobile = /^\+614\d{8}$/.test(e164) || !e164.startsWith("+61");
  return { ok: true, phone: s, e164, mobile };
}

/* ---------- codes ---------- */
function hash(code) { return crypto.createHash("sha256").update(String(code)).digest("hex"); }
function makeCode() { return String(crypto.randomInt(0, 1e6)).padStart(6, "0"); }

function mask(channel, to) {
  if (channel === "sms") return to.slice(0, 4) + " ••• " + to.slice(-3);
  const [u, d] = to.split("@");
  return u.slice(0, 2) + "•••@" + d;
}

// Returns { ok, wait } — wait is ms until another send is allowed.
function canSend(email) {
  const c = codes.get(email);
  if (!c) return { ok: true };
  const wait = c.sentAt + RESEND_GAP - Date.now();
  if (wait > 0) return { ok: false, wait };
  if (c.sends >= 5 && Date.now() < c.exp) return { ok: false, wait: c.exp - Date.now() };
  return { ok: true };
}

function issue(email, channel) {
  const prev = codes.get(email);
  const code = makeCode();
  codes.set(email, { hash: hash(code), exp: Date.now() + CODE_TTL, tries: 0, channel, sentAt: Date.now(), sends: (prev && Date.now() < prev.exp ? prev.sends : 0) + 1 });
  return code;
}

function check(email, code) {
  const c = codes.get(email);
  if (!c || Date.now() > c.exp) return { ok: false, error: "That code has expired. Send a new one." };
  if (c.tries >= MAX_TRIES) return { ok: false, error: "Too many tries. Send a new code." };
  c.tries++;
  const a = Buffer.from(hash(String(code || "").replace(/\D/g, ""))), b = Buffer.from(c.hash);
  if (!crypto.timingSafeEqual(a, b)) return { ok: false, error: c.tries >= MAX_TRIES ? "Too many tries. Send a new code." : "That code isn't right. Check it and try again." };
  codes.delete(email);
  return { ok: true, channel: c.channel, token: sign(email, c.channel) };
}

/* ---------- tokens ---------- */
function key() { return require("./auth").secret(); }
function sign(email, channel) {
  const body = Buffer.from(JSON.stringify({ e: email, c: channel, x: Date.now() + TOKEN_TTL })).toString("base64url");
  return body + "." + crypto.createHmac("sha256", key()).update("verify:" + body).digest("base64url");
}
function readToken(token, email) {
  const [body, mac] = String(token || "").split(".");
  if (!body || !mac) return null;
  const want = crypto.createHmac("sha256", key()).update("verify:" + body).digest("base64url");
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try {
    const t = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (Date.now() > t.x) return null;
    if (email && t.e !== String(email).trim().toLowerCase()) return null;
    return t;
  } catch (e) { return null; }
}

function _reset() { codes.clear(); mxCache.clear(); }

module.exports = { checkEmail, checkPhone, canSend, issue, check, sign, readToken, mask, _reset };
