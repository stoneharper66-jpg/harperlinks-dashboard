// Email. Honest by design: with SMTP configured it really sends; without it,
// it says so and the work still lands safely in the dashboard — email is the
// bonus, the dashboard is the record.
//
// SMTP settings come from the Settings page (stored globally, admin-only)
// first, then fall back to .env:
//   SMTP_HOST=smtp.gmail.com  SMTP_PORT=465
//   SMTP_USER=harperlinksteam@gmail.com
//   SMTP_PASS=<a Gmail App Password — never the real account password>

const nodemailer = require("nodemailer");
const store = require("./store");

const NOTIFY_EMAIL = process.env.NOTIFY_EMAIL || "harperlinksteam@gmail.com";

function smtpConfig() {
  const c = require("./credentials").get("smtp");
  return { host: c.host, port: parseInt(c.port || "465", 10), user: c.user, pass: c.pass };
}

function smtpReady() {
  const c = smtpConfig();
  return !!(c.host && c.user && c.pass);
}

// Email is "set up" if either route can carry it.
function configured() {
  return resendReady() || smtpReady();
}

function transport() {
  const c = smtpConfig();
  return nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.port === 465,
    auth: { user: c.user, pass: c.pass },
    // Without these, a mail server that simply never answers — a blocked
    // outbound port, a wrong host — leaves the caller hanging for minutes.
    // The Connections window sat on "Testing…" forever because of it.
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
  });
}

/* ---- Resend: the route that actually leaves Railway ------------------------
   Railway blocks outbound SMTP, so a perfectly correct Gmail App Password
   still times out on the deployed app — we proved that on both 465 and 587.
   Resend goes out over HTTPS, which nothing blocks. SMTP stays supported for
   anyone running this somewhere that allows it. */

function resendConfig() {
  return require("./credentials").get("resend");
}

function resendReady() {
  const c = resendConfig();
  return !!(c.apiKey && c.from);
}

async function resendCall(path, { method = "GET", body } = {}) {
  const { apiKey } = resendConfig();
  const res = await fetch(`https://api.resend.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* keep the raw text */ }
  if (!res.ok) {
    const err = new Error((json && (json.message || json.error)) || text.slice(0, 200) || `HTTP ${res.status}`);
    // Resend names its errors, and the names matter: restricted_api_key is a
    // working key with narrow permissions, not a wrong one.
    err.name_ = (json && json.name) || "";
    err.status = res.status;
    throw err;
  }
  return json;
}

async function resendSend(to, subject, text, html) {
  const { from } = resendConfig();
  const out = await resendCall("/emails", { method: "POST", body: { from, to, subject, text, html: html || undefined } });
  return out && out.id;
}

// ---- the look ----------------------------------------------------------------
// One simple branded shell for every email. Table layout and inline styles,
// because email clients still live in 2003. Nothing clever: logo wordmark,
// one card, one button.
/* The HarperLinks email: soft grey page, the six teammates standing on top
   of a white card, one blue button. Pictures are hosted on harperlinks.com
   because email apps won't draw the characters themselves. Pass `code` for
   a one-time code shown big in its own boxes. */
const SITE = "https://harperlinks.com";
function wrapHtml({ title, bodyHtml, buttonText, buttonUrl, code, preheader }) {
  const F = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const button = buttonText && buttonUrl
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:26px auto 4px"><tr><td style="border-radius:14px;background:#2F6BFF">
         <a href="${buttonUrl}" style="display:inline-block;padding:14px 32px;font-family:${F};font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:14px">${buttonText}</a>
       </td></tr></table>`
    : "";
  // One piece of text, not six boxes, so a long-press copies the whole code.
  const digits = code
    ? `<div style="margin:22px auto 4px;display:inline-block;padding:14px 22px 14px 32px;border-radius:16px;background:#F5F5F7;border:1px solid #E8E8ED;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#1D1D1F;-webkit-user-select:all;user-select:all">${code}</div>
       <div style="font-family:${F};font-size:12.5px;color:#A1A1A6;margin-top:6px">Press and hold the code to copy it</div>`
    : "";
  const pre = preheader || (code ? "Your HarperLinks code is " + code : "");
  return `<!doctype html><html><head><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:#F5F5F7">
  ${pre ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${pre}</div>` : ""}
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F5F5F7;padding:40px 16px 32px">
    <tr><td align="center">
      <table role="presentation" width="460" cellspacing="0" cellpadding="0" style="max-width:460px;width:100%">
        <tr><td align="center" style="padding-bottom:22px">
          <img src="${SITE}/assets/logo-mark.png" width="30" height="30" alt="HarperLinks" style="display:block;border:0;width:30px;height:auto">
        </td></tr>
        <tr><td align="center" style="line-height:0">
          <img src="${SITE}/assets/email-bots.png" width="300" alt="The HarperLinks team" style="display:block;border:0;width:300px;max-width:80%;height:auto;margin:0 auto -2px">
        </td></tr>
        <tr><td style="background:#FFFFFF;border:1px solid #ECECF0;border-radius:24px;padding:34px 30px 30px;text-align:center;box-shadow:0 10px 30px -12px rgba(0,0,0,.12)">
          <div style="font-family:${F};font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#1D1D1F;line-height:1.25">${title}</div>
          <div style="font-family:${F};font-size:15px;line-height:1.6;color:#6E6E73;margin-top:10px">${bodyHtml}</div>
          ${digits}
          ${button}
        </td></tr>
        <tr><td align="center" style="padding-top:22px;font-family:${F};font-size:12.5px;line-height:1.6;color:#A1A1A6">
          Your business, run by an AI team.<br>
          <a href="${SITE}" style="color:#A1A1A6;text-decoration:underline">harperlinks.com</a>
        </td></tr>
      </table>
    </td></tr>
  </table></body></html>`;
}

/**
 * Check the credentials actually work — connect and authenticate, send
 * nothing. Used by the Settings page so a wrong App Password is caught the
 * moment it's saved, rather than discovered weeks later by a customer who
 * never got their welcome email.
 */
async function verify() {
  if (resendReady()) {
    try {
      // Lists the domains on the account: proves the key is real without
      // sending anything to anybody.
      await resendCall("/domains");
      return { ok: true, via: "resend" };
    } catch (e) {
      // A sending-only key — which is what Resend's quick-start hands you —
      // is refused here and still sends mail perfectly. Calling that "wrong
      // key" would send someone hunting for a problem they don't have.
      if (isSendOnly(e)) {
        return { ok: true, via: "resend", note: "This key can send but not read your account, so that's as far as the check goes. The first email will prove the rest." };
      }
      return { ok: false, reason: friendlyResend(e), via: "resend" };
    }
  }
  if (!smtpReady()) return { ok: false, reason: "No email settings saved yet." };
  try {
    await transport().verify();
    return { ok: true, via: "smtp" };
  } catch (e) {
    return { ok: false, reason: friendly(e), via: "smtp" };
  }
}

// A key that may only send. Valid, just narrow.
function isSendOnly(e) {
  const name = String((e && e.name_) || "");
  const m = String((e && e.message) || e);
  return name === "restricted_api_key" || /restricted to only send|only send emails/i.test(m);
}

function friendlyResend(e) {
  const m = String((e && e.message) || e);
  if (/API key is invalid|401|403|unauthor/i.test(m)) {
    return "Resend rejected that key. Copy it again from resend.com → API Keys — it's only shown in full once.";
  }
  if (/domain is not verified|not verified/i.test(m)) {
    return "That From address uses a domain Resend hasn't verified yet. Use onboarding@resend.dev until the DNS records are in.";
  }
  if (/timed out|abort/i.test(m)) return "Resend didn't answer in time. Try again in a moment.";
  return m;
}

// SMTP errors are written for sysadmins. Stone is not a sysadmin.
function friendly(e) {
  const m = String((e && e.message) || e);
  if (/Invalid login|535|BadCredentials/i.test(m)) {
    return "Gmail rejected the login. The password has to be a 16-letter App Password (not your normal Gmail password), and 2-Step Verification must be on.";
  }
  if (/ENOTFOUND|EAI_AGAIN/i.test(m)) return "Couldn't find that mail server — check the address.";
  if (/Greeting never received|Connection timeout|ETIMEDOUT/i.test(m)) {
    return "The mail server never answered. Port 465 is the one Gmail wants — and some hosts block outbound mail entirely, which looks exactly like this.";
  }
  if (/ECONNREFUSED|ESOCKET/i.test(m)) return "Couldn't reach the mail server. Check the host and port (smtp.gmail.com, 465 for Gmail).";
  if (/self signed|certificate/i.test(m)) return "The mail server's security certificate didn't check out.";
  return m;
}

// The last few sends, so a silent failure can't stay silent. Kept globally
// (email is a system-wide setting, not a per-customer one).
function logSend(entry) {
  try {
    const log = store.getGlobal("email-log", []);
    log.unshift(Object.assign({ at: new Date().toISOString() }, entry));
    store.saveGlobal("email-log", log.slice(0, 40));
  } catch { /* logging must never break a send */ }
}
function recentSends() {
  return store.getGlobal("email-log", []);
}

async function sendTo(to, subject, text, html) {
  if (!configured()) {
    const reason = "email isn't set up yet (Connections → Email)";
    logSend({ to, subject, ok: false, reason });
    return { sent: false, reason };
  }

  if (resendReady()) {
    try {
      const id = await resendSend(to, subject, text, html);
      logSend({ to, subject, ok: true, via: "resend", id });
      return { sent: true, to, via: "resend" };
    } catch (e) {
      const reason = friendlyResend(e);
      logSend({ to, subject, ok: false, reason, via: "resend" });
      // No silent fall-through to SMTP: on Railway that just hangs, and the
      // real failure is the one worth reporting.
      return { sent: false, reason };
    }
  }

  try {
    const c = smtpConfig();
    await transport().sendMail({
      from: `"HarperLinks" <${c.user}>`,
      to,
      subject,
      text,                      // the plain version — always included
      html: html || undefined,   // the pretty version — when provided
    });
    logSend({ to, subject, ok: true, via: "smtp" });
    return { sent: true, to, via: "smtp" };
  } catch (e) {
    const reason = friendly(e);
    logSend({ to, subject, ok: false, reason });
    return { sent: false, reason };
  }
}

function sendToTeam(subject, text) {
  return sendTo(NOTIFY_EMAIL, subject, text);
}

// The shape every connector's health check returns, so Connections can treat
// email the same as the rest.
async function health() {
  const v = await verify();
  return { connected: v.ok, reason: v.reason, note: v.note };
}

module.exports = { sendTo, sendToTeam, configured, smtpConfig, smtpReady, resendReady, wrapHtml, verify, health, recentSends, NOTIFY_EMAIL };
