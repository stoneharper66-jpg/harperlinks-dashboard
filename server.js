// HarperLinks Automation — Express server
// Marketing site at /, business OS dashboard at /app, JSON API under /api/*.
require("dotenv").config();
// The businesses are in Perth and the date code works in server-local time;
// Railway runs UTC, which put "tomorrow at 3pm" at 11pm. Set before anything
// else reads the clock.
process.env.TZ = process.env.TZ || "Australia/Perth";
const path = require("path");
const fs = require("fs");
const express = require("express");

require("./src/credits/meter").install();   // meter every Claude call for the 3x margin floor
const engine = require("./src/engine");
const aiModels = require("./src/models");
const router = require("./src/router");
const guard = require("./src/guard");
const skills = require("./src/skills");
const uploads = require("./src/uploads");
const health = require("./src/health");
const memory = require("./src/memory");
const charge = require("./src/credits/charge");
const claims = require("./src/claims");
const notify = require("./src/notify");
const auth = require("./src/auth");
const tenant = require("./src/tenant");
const siteAgent = require("./src/site-agent");
const store = require("./src/store");
const scheduler = require("./src/scheduler");
const employees = require("./src/employees");
const events = require("./src/events");
const ingest = require("./src/ingest");
const { ingestWebsite } = ingest;
const planner = require("./src/planner");
const budget = require("./src/budget");
const ghl = require("./src/ghl");
const stripe = require("./src/stripe");
const twilio = require("./src/twilio");
const gcal = require("./src/gcal");
const calendarSync = require("./src/calendar-sync");
const videoai = require("./src/videoai");
const whatsapp = require("./src/whatsapp");
const shopify = require("./src/shopify");
const wordpress = require("./src/wordpress");
const connectorSetup = require("./src/connector-setup");
const credentials = require("./src/credentials");
const website = require("./src/website");
const baseUrl = require("./src/base-url");
const inbox = require("./src/inbox");
const { resolveWhen, formatWhen } = require("./src/tools");
const appointments = require("./src/appointments");
const ratelimit = require("./src/ratelimit");
const { clientIp } = ratelimit;

const app = express();
// Behind Railway/Render/Fly the real client sits past one proxy hop — trust it
// so HTTPS detection and the rate-limiter's client IP are right in production.
app.set("trust proxy", 1);
const PORT = process.env.PORT || 4700;
const HAS_KEY = !!process.env.ANTHROPIC_API_KEY;

// Stripe signs the exact bytes it sent, so this one route gets the raw body
// and must be mounted before the JSON parser consumes it.
app.post("/api/stripe/webhook", express.raw({ type: "application/json", limit: "1mb" }), async (req, res) => {
  const stripeHook = require("./src/stripe-hook");
  try {
    // Pasted into Connections → Stripe (HQ), or set as an env var. Read at
    // request time, so switching auto-provisioning on is a save in the
    // dashboard rather than a redeploy.
    const signingSecret = tenant.run(tenant.MAIN, () => credentials.get("stripe").webhookSecret);
    const out = await stripeHook.handle(
      req.body.toString("utf8"),
      req.headers["stripe-signature"],
      signingSecret
    );
    res.status(out.status).json(out.body);
  } catch (e) {
    console.error("stripe webhook error:", e.message);
    // 500 tells Stripe to retry — better than silently losing a customer
    res.status(500).json({ error: "handler failed" });
  }
});

/* ---- customer-site host routing ---------------------------------------
   A request that arrives on <account>.harperlinks.com or on a customer's
   own connected domain is their website, not the dashboard. Decided per
   request from the Host header — which is exactly why the match must be
   exact and the dashboard's own hosts are carved out first: serving one
   business's site on another business's domain is the worst wrong there is.
   Runs before static/auth so a customer domain can never reach the app. */
/* The marketing site has carried a full header set for a while and the app —
   the half with the login form on it — carried none. A login page with no
   X-Frame-Options can be framed and clicked through by a page the user
   cannot see, which is the whole of clickjacking.

   These five are safe on any response, so they go on everything, customer
   sites included. The CSP is further down and deliberately does NOT cover
   customer sites: their HTML is built from whatever the customer put in it
   and I cannot test what a strict policy would break. */
app.use((req, res, next) => {
  res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  // The dashboard itself may ask for the camera and microphone (the group call
  // page). Everything else served from here, customer sites included, may not.
  const appShell = req.path === "/" || req.path === "/app.html";
  res.setHeader("Permissions-Policy", appShell
    ? "camera=(self), microphone=(self), geolocation=()"
    : "camera=(), microphone=(), geolocation=()");
  next();
});

const domains = require("./src/domains");
app.use((req, res, next) => {
  const dashHosts = [
    process.env.RAILWAY_PUBLIC_DOMAIN,
    (process.env.PUBLIC_BASE_URL || "").replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
  ].filter(Boolean).map((h) => h.toLowerCase());
  const acct = domains.resolveHost(req.hostname, dashHosts);
  if (!acct) return next();
  // The AI buddy on the customer's own address: its script and chat API are
  // the dashboard's, so they pass straight through to it.
  if (req.path === "/widget.js" || req.path.startsWith("/api/public/chat/")) return next();
  if (req.method !== "GET" && req.method !== "HEAD") return res.status(404).end();
  const managed = require("./src/managed");
  if (managed.isOffline(acct)) return res.status(503).type("html").send(managed.OFFLINE_PAGE);
  // A site HarperLinks built in GitHub has pages, styles and pictures: serve any path.
  if (managed.hasSite(acct)) return serveManagedFile(acct, req.path, res, false);
  if (req.path !== "/" && req.path !== "/index.html") return res.status(404).send("Not found");
  serveBuiltSite(acct, res);
});

/* Only the dashboard reaches this line; customer sites were served and
   returned above. 'unsafe-inline' is honest rather than ideal — app.html and
   login.html both carry inline <script>, and a policy that silently breaks
   the login is worse than one that admits what it allows. */
app.use((req, res, next) => {
  res.setHeader("Content-Security-Policy", [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    // harperlinks.com: the logo and teammates in the HQ email preview.
    "img-src 'self' data: blob: https://harperlinks.com",
    // blob: so a video dropped into a chat can be opened on the page to take
    // stills from it; it never leaves the browser as a video.
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
    "connect-src 'self' https://harperlinks.com https://www.harperlinks.com",
    "form-action 'self'",
    "upgrade-insecure-requests",
  ].join("; "));
  next();
});

// Provider webhooks that sign the exact bytes (Meta's X-Hub-Signature-256)
// need them kept: the global parser runs first, so a route-level parser
// would never see the body.
const jsonBody = express.json({
  limit: "1mb",
  verify: (req, _res, buf) => { if (String(req.originalUrl || "").startsWith("/api/webhooks/")) req.rawBody = Buffer.from(buf); },
});
// the setup voice recording brings its own bigger limit (see /api/onboarding/voice)
app.use((req, res, next) => (req.path === "/api/onboarding/voice" ? next() : jsonBody(req, res, next)));

/* ---- compressed static assets -------------------------------------------
   The front end ships ~785KB of CSS and JS, and express.static sends it
   uncompressed: app.css alone was 304KB on the wire. Text compresses about
   six to one, so this is the single biggest thing available for load time,
   and it matters most to the person on a phone on site — which is who this
   product is for.

   Compressed once and held in memory rather than per request, keyed on the
   file's mtime so editing a file during development still serves the new
   one. Brotli where the browser takes it, gzip otherwise. */
const zlib = require("zlib");
const PUBLIC_DIR = path.join(__dirname, "public");
const COMPRESSIBLE = /\.(css|js|html|json|svg|map|webmanifest)$/i;
const squeezed = new Map();   // path -> { mtime, br, gz, type, etag }

function compressedAsset(rel) {
  const file = path.join(PUBLIC_DIR, rel);
  // never let a crafted path escape the public directory
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return null;
  let stat;
  try { stat = fs.statSync(file); } catch { return null; }
  if (!stat.isFile()) return null;

  const hit = squeezed.get(file);
  if (hit && hit.mtime === stat.mtimeMs) return hit;

  const raw = fs.readFileSync(file);
  const entry = {
    mtime: stat.mtimeMs,
    raw,
    br: zlib.brotliCompressSync(raw, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 10 },
    }),
    gz: zlib.gzipSync(raw, { level: 8 }),
    etag: 'W/"' + stat.size.toString(16) + "-" + Math.round(stat.mtimeMs).toString(16) + '"',
  };
  squeezed.set(file, entry);
  return entry;
}

app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  if (!COMPRESSIBLE.test(req.path)) return next();
  let rel;
  // a malformed escape like %zz throws in here; that's a bad path, not a crash
  try { rel = decodeURIComponent(req.path.replace(/^\//, "")); } catch { return next(); }
  const entry = compressedAsset(rel);
  if (!entry) return next();

  res.setHeader("Vary", "Accept-Encoding");
  res.setHeader("ETag", entry.etag);
  // Revalidate rather than cache hard: these filenames carry no version, so
  // a long max-age would pin customers to a stale build after a deploy. A
  // 304 is one small round trip and always correct.
  res.setHeader("Cache-Control", "no-cache");
  if (req.headers["if-none-match"] === entry.etag) return res.status(304).end();

  const accept = String(req.headers["accept-encoding"] || "");
  let body = entry.raw;
  if (/\bbr\b/.test(accept)) { res.setHeader("Content-Encoding", "br"); body = entry.br; }
  else if (/\bgzip\b/.test(accept)) { res.setHeader("Content-Encoding", "gzip"); body = entry.gz; }

  res.setHeader("Content-Type", express.static.mime.lookup(req.path) + "; charset=utf-8");
  res.setHeader("Content-Length", body.length);
  return req.method === "HEAD" ? res.end() : res.end(body);
});

app.use(express.static(PUBLIC_DIR));

// Public liveness probe for the host's health checks — no auth, no data.
app.get("/healthz", (_req, res) => res.json({ ok: true }));

// ---- CORS for the marketing site -------------------------------------------
// The site's robot can act as the signed-in owner: when the owner's browser
// already holds a dashboard session, the site may call the real API with
// credentials. That only works for origins on this allowlist — never "*",
// because credentialed CORS with a wildcard is exactly how cookies leak.
// Anonymous visitors never pass the auth gate regardless.
const SITE_ORIGINS = new Set(
  String(process.env.SITE_ORIGINS || "http://localhost:4870,http://127.0.0.1:4870")
    .split(",").map((o) => o.trim()).filter(Boolean)
);
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && SITE_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE");
      return res.status(204).end();
    }
  }
  next();
});

// The dashboard is its own application now — it lives at the root.
// /app is kept as a redirect so old links still land somewhere sensible.
app.get("/", (req, res) => {
  // No one signed in → the sign-in page (or first-boot setup) instead of the app.
  if (!auth.userFromRequest(req)) return res.redirect("/login.html");
  res.sendFile(path.join(__dirname, "public", "app.html"));
});
app.get("/app", (_req, res) => res.redirect(301, "/"));

// ============================= sign in / accounts =============================

// Create the very first admin account — only ever works once, on a fresh
// install, so an attacker can't "set up" an already-running system.
app.post("/api/auth/setup", (req, res) => {
  if (auth.hasAdmin()) return res.status(403).json({ error: "Already set up — sign in instead." });
  try {
    const { name, email, password } = req.body || {};
    const user = auth.createUser({ name, email, password, role: "admin", accountId: tenant.MAIN });
    res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(user.id), req));
    tenant.run(tenant.MAIN, () => store.logActivity("auth", `Admin account created for ${user.email}`));
    res.json({ ok: true, user });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body || {};
  // 10 tries / 15 min per address, 5 / 15 min per email — enough for typos,
  // not for guessing. Both are counted before the password is checked.
  const em = String(email || "").trim().toLowerCase().slice(0, 200);
  const ipOver = ratelimit.hit("login-ip:" + clientIp(req), 10, 15 * 60_000);
  const emOver = em ? ratelimit.hit("login-em:" + em, 5, 15 * 60_000) : false;
  if (ipOver || emOver) return res.status(429).json({ error: "Too many sign-in attempts. Wait 15 minutes, or reset your password." });
  const u = auth.login(email, password);
  if (!u) return res.status(401).json({ error: "Wrong email or password." });
  res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(u.id), req));
  res.json({ ok: true, user: auth.publicUser(u) });
});

/* Local-only one-click sign-in, so testing on localhost needs no password.
   Off unless HL_DEV_LOGIN=1 (set only in the local launch config, never on
   Railway), and even then it only answers requests from this Mac. */
app.get("/dev-login", (req, res) => {
  const ip = req.socket.remoteAddress || "";
  const local = ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
  if (process.env.HL_DEV_LOGIN !== "1" || !local) return res.status(404).send("Not found");
  const u = auth.findByEmail(String(req.query.as || "admin@test.local"));
  if (!u) return res.status(404).send("No such local account");
  res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(u.id), req));
  res.redirect("/#/home");
});

app.post("/api/auth/logout", (req, res) => {
  res.setHeader("Set-Cookie", auth.clearCookie(req));
  res.json({ ok: true });
});

app.get("/api/auth/me", (req, res) => {
  const ctx = auth.contextFromRequest(req);
  if (!ctx) return res.status(401).json({ error: "Not signed in.", needsSetup: !auth.hasAdmin() });
  const out = { user: auth.publicUser(ctx.user) };
  if (ctx.impersonator) out.impersonating = { admin: ctx.impersonator.name };
  // What this business calls things. Sent once at boot so every page can
  // label itself in the customer's own words rather than ours.
  const niches = require("./src/niches");
  const profile = tenant.run(ctx.user.accountId, () => store.getProfile());
  out.niche = niches.niche(profile && profile.niche);
  res.json(out);
});

// ---- forgot password (public — you can't be signed in to use these) --------
// Always answers the same whether the email exists or not, so nobody can use
// it to find out who has an account. The reset link is emailed when email is
// set up; otherwise it's written to the server log for the team to hand over.
app.post("/api/auth/forgot", async (req, res) => {
  const email = (req.body || {}).email;
  const same = { ok: true, message: "If that email has an account, a reset link is on its way." };
  // 3 / hour per email and 10 / 15 min per address. Over the limit answers
  // exactly like success, so the limit can't be used to probe for accounts.
  const fem = String(email || "").trim().toLowerCase().slice(0, 200);
  const fIpOver = ratelimit.hit("forgot-ip:" + clientIp(req), 10, 15 * 60_000);
  const fEmOver = fem ? ratelimit.hit("forgot-em:" + fem, 3, 60 * 60_000) : false;
  if (fIpOver) return res.status(429).json({ error: "Too many requests. Try again in a few minutes." });
  if (fEmOver) return res.json(same);
  try {
    const started = auth.startReset(email);
    if (!started) return res.json(same); // no such account — identical answer
    // The link is built from OUR configuration only. This used to fall back
    // to the request's Host header, which is whatever the caller typed: ask
    // for a reset of someone else's email with a spoofed Host and we'd email
    // them their own valid token pointed at an attacker's domain. No base
    // URL configured now means no email at all — see src/base-url.js.
    const base = baseUrl.publicBaseUrl();
    if (!base) {
      console.error("[password reset] PUBLIC_BASE_URL is not set — refusing to build a reset link from the Host header");
      tenant.run(tenant.MAIN, () => store.logActivity("system",
        `Password reset for ${started.user.email} was NOT sent: PUBLIC_BASE_URL isn't configured. Set it, then ask them to try again.`));
      return res.json(same);
    }
    const link = `${base}/reset.html?token=${started.token}`;

      let out = { sent: false };
    if (notify.configured()) {
      out = await notify.sendTo(started.user.email, "Reset your HarperLinks password",
        `Someone asked to reset the password for your HarperLinks account.\n\nSet a new one here (the link lasts one hour):\n${link}\n\nIf this wasn't you, ignore this email — your password hasn't changed.`,
        notify.wrapHtml({
          title: "Reset your password",
          bodyHtml: `Someone asked to reset the password for your HarperLinks account.<br><br>` +
            `The button below takes you to a page where you choose a new one. The link lasts <b>one hour</b> and works once.<br><br>` +
            `If this wasn't you, just ignore this email — your password hasn't changed.`,
          buttonText: "Choose a new password",
          buttonUrl: link,
        }));
    }
    if (!out.sent) {
      // Email isn't configured (or failed). The operator can retrieve the link
      // from the server log and hand it to the person. Never a public response.
      console.log(`[password reset] ${started.user.email} → ${link}`);
      tenant.run(tenant.MAIN, () => store.logActivity("auth", `Password reset requested for ${started.user.email} — link is in the server log (email not configured)`));
    }
    res.json(same);
  } catch (e) {
    console.error("forgot error:", e.message);
    res.json(same); // never leak whether it worked
  }
});


// ---- inbound provider webhooks ----------------------------------------------
// Registered BEFORE the signed-in gate on purpose: Twilio and Meta call these
// from their own servers with no session cookie, so behind the gate they'd
// only ever collect 401s. Each handler must verify the caller itself.

// The AI phone receptionist (src/voice.js): Twilio webhooks, signature-checked.
require("./src/voice").routes(app, express);

app.post("/api/webhooks/twilio/sms", express.urlencoded({ extended: false }), async (req, res) => {
  // Twilio proves itself with X-Twilio-Signature; anything else is refused.
  const base = require("./src/base-url").publicBaseUrl() || `${req.headers["x-forwarded-proto"] || req.protocol}://${req.headers.host}`;
  if (!require("./src/voice").validSignature(base + req.originalUrl, req.body || {}, req.headers["x-twilio-signature"])) {
    return res.status(403).type("text/plain").send("Bad signature");
  }
  try {
    await twilio.handleSmsWebhook(req.body);
    res.type("text/xml").send('<Response></Response>');
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});


// Video AI: none of the providers sign their callbacks in a way we verify, so
// the guard is (1) an optional shared token — VIDEOAI_WEBHOOK_TOKEN, sent as
// ?token= on the callback URL — (2) the video id must be a job WE created,
// and (3) the download URL must be https. A stranger can't invent jobs or
// point one of ours at an http:// or javascript: address.
const webhookGuards = require("./src/webhook-guards");
app.post("/api/webhooks/videoai/status", express.json(), async (req, res) => {
  const check = webhookGuards.checkVideoAi({
    token: req.query.token,
    expectedToken: process.env.VIDEOAI_WEBHOOK_TOKEN,
    body: req.body,
    jobs: tenant.run(tenant.MAIN, () => store.getCol("video-jobs", [])),
  });
  if (!check.ok) {
    console.error("[videoai webhook] refused:", check.reason);
    return res.status(check.status || 400).json({ error: check.reason });
  }
  try {
    await tenant.run(tenant.MAIN, () => videoai.handleStatusWebhook(req.body));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// WhatsApp: Meta signs every delivery with the app secret
// (X-Hub-Signature-256: sha256=<hmac of the raw body>). With a secret saved
// (Integrations → WhatsApp → App secret, or WHATSAPP_APP_SECRET), unsigned or
// wrongly signed posts are refused. Without one, production refuses
// everything — an unauthenticated inbound-message route is worse than none.
app.post("/api/webhooks/whatsapp/messages", express.json(), async (req, res) => {
  const appSecret = tenant.run(tenant.MAIN, () => credentials.get("whatsapp").appSecret);
  const sig = webhookGuards.checkMetaSignature(req.rawBody, req.headers["x-hub-signature-256"], appSecret, { live: IS_LIVE });
  if (!sig.ok) {
    console.error("[whatsapp webhook] refused:", sig.reason);
    return res.status(sig.status || 403).json({ error: "Bad signature" });
  }
  try {
    await whatsapp.handleMessageWebhook(req.body);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- claiming a paid account ------------------------------------------------
// Paying issues a claim, not an account. These two routes are public on
// purpose — the token IS the proof of purchase — but they never reveal
// anything beyond what the buyer already typed into Stripe.

app.get("/api/claim", (req, res) => {
  const out = claims.find({ token: req.query.token, sessionId: req.query.session });
  if (!out.ok) return res.status(404).json({ error: out.reason, claimed: !!out.claimed });
  res.json({ ok: true, claim: claims.publicView(out.claim) });
});

app.post("/api/claim", async (req, res) => {
  const { token, session, name, password, business } = req.body || {};
  const out = await claims.redeem({ token, sessionId: session, name, password, business });
  if (!out.ok) return res.status(400).json({ error: out.reason, claimed: !!out.claimed });

  // Sign them straight in — they just proved who they are by paying, and
  // making them type the password again on a login screen is pure friction.
  res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(out.user.id), req));
  tenant.run(out.accountId, () => {
    store.logActivity("auth", `${out.user.email} created their account on the ${out.plan} plan`);
  });
  tenant.run(tenant.MAIN, () => {
    store.logActivity("auth", `${out.user.email} claimed their ${out.plan} account ("${out.accountId}")`);
  });
  notify.sendToTeam(
    `✅ ${out.business || out.user.email} is in`,
    `${out.user.email} just created their HarperLinks account on the ${out.plan} plan.\nAccount id: ${out.accountId}\n\nThey're in the dashboard now.`
  ).catch(() => {});
  res.json({ ok: true, user: auth.publicUser(out.user) });
});

app.post("/api/auth/reset", (req, res) => {
  const { token, password } = req.body || {};
  try {
    const user = auth.completeReset(token, password);
    tenant.run(tenant.MAIN, () => store.logActivity("auth", `Password reset completed for ${user.email}`));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ========================= public website endpoints ==========================
// Used by the marketing site's chat widget. No sign-in, no cookies, no tenant
// data — just the sales agent. CORS is wide open because nothing here is
// credentialed; the dashboard APIs below are NOT CORS-enabled.

// 10 a minute per key. Keys are built from clientIp(req) (= req.ip, see
// src/ratelimit.js), never from the raw X-Forwarded-For header.
function rateLimited(key) {
  return ratelimit.hit("pub:" + key, 10, 60_000);
}

app.options("/api/public/ask", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).end();
});
app.post("/api/public/ask", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and ask again." });
  try {
    const out = await tenant.run(tenant.MAIN, () =>
      siteAgent.ask((req.body || {}).visitorId, (req.body || {}).message, (req.body || {}).persona,
        { spot: require("./src/launch-offer").spotByKey((req.body || {}).spotKey), hasKey: !!(req.body || {}).spotKey })
    );
    res.json(out);
  } catch (e) {
    console.error("site agent error:", e.message);
    res.status(500).json({ error: "The assistant hit a snag — try again in a moment." });
  }
});

// Riley's chat bubble on a customer's own website. Public by design: it runs
// inside that one account's tenant and can only see that business's details.
const webchat = require("./src/webchat");
const nudges = require("./src/nudges");
const insights = require("./src/account-insights");
function chatAccount(id) {
  return tenant.isValidId(id) && auth.getUsers().some((u) => u.accountId === id && !u.disabled) &&
    !require("./src/managed").isOffline(id);   // taken offline after cancelling: the AI buddy stops too
}
function chatCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}
app.options("/api/public/chat/:accountId", (_req, res) => { chatCors(res); res.status(204).end(); });
app.post("/api/public/chat/:accountId", async (req, res) => {
  chatCors(res);
  const id = req.params.accountId;
  if (!chatAccount(id)) return res.status(404).json({ error: "This chat isn't set up." });
  const ip = clientIp(req);
  if (rateLimited("chat:" + ip)) return res.status(429).json({ error: "One moment — give it a few seconds and send again." });
  try {
    const b = req.body || {};
    res.json(await tenant.run(id, () => webchat.visitorSays({ visitorId: b.visitorId, chatId: b.chatId, message: b.message })));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    console.error("webchat error:", e.message);
    res.status(500).json({ error: "Sorry, I couldn't send that. Try again in a moment." });
  }
});
app.get("/api/public/chat/:accountId/look", (req, res) => {
  chatCors(res);
  const id = req.params.accountId;
  if (!chatAccount(id)) return res.status(404).json({ error: "Not found" });
  res.setHeader("Cache-Control", "no-cache");
  res.json(tenant.run(id, () => webchat.getLook()));
});
app.get("/api/public/chat/:accountId", (req, res) => {
  chatCors(res);
  const id = req.params.accountId;
  if (!chatAccount(id)) return res.status(404).json({ error: "Not found" });
  res.json(tenant.run(id, () => webchat.visitorPoll({ visitorId: req.query.v, chatId: String(req.query.c || "") })));
});

// Anonymous pageview beacon from the marketing site. Stores one counter per
// day per page in the main account — no IPs, no cookies, nothing personal,
// which is why there's no consent banner to go with it.
app.options("/api/public/ping", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).end();
});
app.post("/api/public/ping", (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited(ip)) return res.status(204).end();
  const page = String((req.body || {}).page || "/").slice(0, 80);
  const day = new Date().toISOString().slice(0, 10);
  tenant.run(tenant.MAIN, () => {
    const stats = store.getCol("site-stats", {});
    stats[day] = stats[day] || {};
    stats[day][page] = (stats[day][page] || 0) + 1;
    // keep 90 days
    Object.keys(stats).sort().slice(0, -90).forEach((k) => delete stats[k]);
    store.saveCol("site-stats", stats);
  });
  res.status(204).end();
});

// New sign-ups from the marketing site land straight in Stone's dashboard
// (the main account's CRM) and try to email the team. Public endpoint:
// rate-limited, validated, and it never reveals whether the email worked.
app.options("/api/public/signup", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).end();
});
// Buying a plan from the website, before you have an account. Built from the
// catalog rather than a pre-made payment link, which is why Starter — the
// entry price — can be bought at all: Stripe only ever had three products
// while the site sold four.
app.post("/api/public/checkout", async (req, res) => {
  // Coming soon: nothing can be bought from the website until SALES_OPEN=1.
  if (process.env.SALES_OPEN !== "1") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    return res.status(403).json({ error: "HarperLinks isn't on sale yet. Claim your launch spot on harperlinks.com." });
  }
  const ip = clientIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and try again." });
  const billing = require("./src/billing");
  const b = req.body || {};
  // The price is looked up from the plan id, never read off the request —
  // a browser claiming Enterprise costs a dollar gets Enterprise's price.
  // No email from the caller. Whoever is paying types it on Stripe's page;
  // accepting it here let an anonymous request decide whose account a
  // completed checkout would create.
  const out = await billing.checkoutPlan({
    planId: String(b.plan || "").trim(),
    origin: process.env.SITE_URL || "https://harperlinks.com",
  });
  res.status(out.ok ? 200 : 400).json(out);
});

// The live launch offer, for the website's pricing section.
// Bot shop catalogue, public: the website's Bots page reads it.
app.get("/api/public/bots", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json(require("./src/bots").catalog());
});

app.get("/api/public/launch-offer", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");
  res.json(require("./src/launch-offer").publicStatus());
});

// Coming-soon page: claim a launch spot (first 10 get 50% off for life, the
// next 30 get 30%). Nothing is charged. The spot is counted straight away so
// the page's counter is honest, and the person lands in the CRM.
app.options("/api/public/reserve", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).end();
});
/* Verify before a spot is saved: a real email, an optional real phone, and
   a 6-digit code sent to whichever one they pick. See src/verify.js. */
const IS_LIVE = !!(process.env.RAILWAY_PUBLIC_DOMAIN || process.env.NODE_ENV === "production");
function verifyChannels() {
  return tenant.run(tenant.MAIN, () => ({ email: !!notify.configured(), sms: !!twilio.isConfigured() }));
}
app.options("/api/public/verify/:step", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.status(204).end();
});
app.get("/api/public/verify/options", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.json(verifyChannels());
});
app.post("/api/public/verify/start", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited("verify:" + ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and try again." });
  const V = require("./src/verify");
  const b = req.body || {};
  const em = await V.checkEmail(b.email);
  if (!em.ok) return res.status(400).json({ error: em.error, field: "email", suggest: em.suggest });
  const ph = V.checkPhone(b.phone);
  if (!ph.ok) return res.status(400).json({ error: ph.error, field: "phone" });
  const channel = b.channel === "sms" ? "sms" : "email";
  if (channel === "sms" && !ph.e164) return res.status(400).json({ error: "Add your mobile number to get a text.", field: "phone" });
  if (channel === "sms" && !ph.mobile) return res.status(400).json({ error: "That's a landline, so it can't get a text. Use a mobile, or verify by email.", field: "phone" });
  // 3 texts an hour per number, whatever IP asks: stops SMS-pumping one
  // number (or a premium range) from a pool of addresses.
  if (channel === "sms" && ratelimit.hit("verify-phone:" + ph.e164, 3, 60 * 60_000)) {
    return res.status(429).json({ error: "That number has had a few codes already. Try again in an hour, or verify by email.", field: "phone" });
  }
  const gate = V.canSend(em.email);
  if (!gate.ok) return res.status(429).json({ error: "Give it " + Math.ceil(gate.wait / 1000) + " seconds before asking for another code.", wait: gate.wait });
  const code = V.issue(em.email, channel);
  const to = channel === "sms" ? ph.e164 : em.email;
  let sent = { sent: false, reason: "" };
  await tenant.run(tenant.MAIN, async () => {
    if (channel === "sms") {
      if (!twilio.isConfigured()) { sent.reason = "texts aren't set up yet"; return; }
      try { await twilio.sendSMS(to, "Your HarperLinks code is " + code + ". It expires in 10 minutes."); sent.sent = true; }
      catch (e) { sent.reason = e.message; }
    } else {
      const text = "Your HarperLinks code is " + code + ".\n\nType it on the page to save your launch spot. It expires in 10 minutes.\n\nIf this wasn't you, you can ignore this email.";
      const html = notify.wrapHtml({ title: "Here's your code", code, buttonText: "Fill in my code", buttonUrl: "https://harperlinks.com/?code=" + code, preheader: "Your HarperLinks code is " + code + ". It expires in 10 minutes.", bodyHtml: "Type it on the page to save your HarperLinks launch spot.<br><span style=\"font-size:13px;color:#A1A1A6\">It expires in 10 minutes. If this wasn't you, ignore this email.</span>" });
      sent = await notify.sendTo(to, "Your HarperLinks code: " + code, text, html);
    }
  });
  if (!sent.sent) {
    if (!IS_LIVE) { console.log("[verify] dev code for " + to + ": " + code + " (" + (sent.reason || "not sent") + ")"); }
    else {
      console.error("[verify] couldn't send code via " + channel + ":", sent.reason);
      return res.status(503).json({ error: channel === "sms" ? "We couldn't text that number. Try email instead." : "We couldn't send the email just now. Try again in a minute.", field: channel === "sms" ? "phone" : "email" });
    }
  }
  res.json({ ok: true, channel, sentTo: V.mask(channel, to), email: em.email });
});
app.post("/api/public/verify/check", (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited("verify:" + ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and try again." });
  const V = require("./src/verify");
  const b = req.body || {};
  const out = V.check(String(b.email || "").trim().toLowerCase(), b.code);
  if (!out.ok) return res.status(400).json({ error: out.error });
  res.json({ ok: true, token: out.token, channel: out.channel });
});

app.post("/api/public/reserve", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and try again." });
  const b = req.body || {};
  const LO = require("./src/launch-offer");
  const name = String(b.name || "").trim().slice(0, 80);
  const email = String(b.email || "").trim().slice(0, 120);
  const business = String(b.business || "").trim().slice(0, 120);
  const description = String(b.description || "").trim().slice(0, 600);
  const phone = String(b.phone || "").trim().slice(0, 40);
  let website = String(b.website || "").trim().slice(0, 200);
  const noWebsite = !!b.noWebsite;
  const needs = (Array.isArray(b.needs) ? b.needs : []).filter((n) => LO.NEEDS.includes(n));
  // Everything is asked up front now; a spot isn't saved without it.
  if (!name) return res.status(400).json({ error: "What's your name?", field: "name" });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "That email doesn't look right.", field: "email" });
  const V = require("./src/verify");
  const ph = V.checkPhone(phone);
  if (!ph.ok) return res.status(400).json({ error: ph.error, field: "phone" });
  const proof = V.readToken(b.verifyToken, email);
  if (!proof) return res.status(401).json({ error: "Please verify your email or phone first.", field: "verify" });
  if (!business) return res.status(400).json({ error: "What's your business called?", field: "business" });
  if (description.length < 10) return res.status(400).json({ error: "Tell us a little about what your business does.", field: "description" });
  if (!noWebsite && !/\.[a-z]{2,}/i.test(website)) return res.status(400).json({ error: "Add your website, or tick that you don't have one yet.", field: "website" });
  if (noWebsite) website = "none yet";
  if (!needs.length) return res.status(400).json({ error: "Pick at least one thing you'd like help with.", field: "needs" });
  const details = { company: business, description, phone: ph.e164, website, needs, verifiedBy: proof.c };
  const out = await LO.reserve({ name, email, business, details });
  if (!out.ok) return res.status(409).json({ error: "Every launch spot has been claimed. We'll still let you know when we open.", full: true });
  if (!out.already) welcomeApplicant(out.clientNo).catch((e) => console.error("[welcome]", e.message));
  if (!out.already || out.filled) {
    await tenant.run(tenant.MAIN, async () => {
      const leads = store.getCol("leads");
      const about = [`Client ${out.clientNo}`, `About: ${description}`, `Website: ${website}`, `Wants help with: ${needs.join(", ")}`].join("\n");
      let record = leads.find((l) => String(l.email || "").toLowerCase() === email.toLowerCase());
      if (!record) {
        record = {
          id: store.newId("lead"), name, phone, email,
          interest: `${business} — claimed launch spot ${out.clientNo} (${out.percent}% off for life)`,
          source: "coming soon page", status: "new", score: 85,
          tags: ["launch-spot", out.tier, out.clientNo], notes: [], followUps: [], createdAt: new Date().toISOString(),
        };
        leads.push(record);
      }
      Object.assign(record, { phone: phone || record.phone, business, website, clientNo: out.clientNo });
      record.notes = (record.notes || []).concat([{ at: new Date().toISOString(), text: about }]);
      store.saveCol("leads", leads);
      store.logActivity("lead", `${name} (${business}) claimed launch spot ${out.clientNo}, ${out.percent}% off`, record.id);
      events.emit("lead.created", { leadId: record.id, summary: record.interest });
      if (out.token) LO.addDetails(out.token, { leadId: record.id });
      Promise.resolve().then(() => notify.sendToTeam(`New applicant ${out.clientNo}: ${name} — ${business}`,
        `${name} claimed a ${out.percent}% off for life launch spot.\n\nClient number: ${out.clientNo}\nEmail: ${email}\nPhone: ${phone}\nBusiness: ${business}\nWebsite: ${website}\nWants help with: ${needs.join(", ")}\n\nWhat they do:\n${description}\n\nSpots left in this tier: ${out.spotsLeft}\nSee them in HQ → Customer Accounts → Applying.`)).catch(() => {});
    });
  }
  res.json({ ok: true, percent: out.percent, tier: out.tier, spotsLeft: out.spotsLeft, clientNo: out.clientNo, already: !!out.already && !out.filled, detailsDone: !!out.detailsDone, token: out.token || null, viewKey: out.viewKey || null });
});

// "Is my spot saved?" The coming-soon page asks on load with the key it kept
// when the spot was claimed, so a refresh still shows their client number.
app.options("/api/public/reserve/status", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).end();
});
app.post("/api/public/reserve/status", (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (ratelimit.hit("pubstat:" + clientIp(req), 30, 60_000)) return res.status(429).json({ error: "Easy on! Give it a few seconds." });
  const spot = require("./src/launch-offer").spotByKey((req.body || {}).key);
  if (!spot || spot.released) return res.status(404).json({ found: false });
  res.json({ found: true, clientNo: spot.clientNo, percent: spot.percent, first: spot.first, email: spot.email, detailsDone: spot.detailsDone });
});

// The questions after claiming: what the business does, its name, website,
// category and anything else. Needs the token from the claim, so only the
// browser that claimed the spot can fill these in.
app.options("/api/public/reserve/details", (_req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.status(204).end();
});
app.post("/api/public/reserve/details", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and try again." });
  const b = req.body || {};
  const details = { description: b.description, website: b.website, company: b.company, category: b.category, extra: b.extra };
  const r = require("./src/launch-offer").addDetails(b.token, details);
  if (!r) return res.status(404).json({ error: "We couldn't find your spot. Try claiming again." });
  const dd = r.details || {};
  await tenant.run(tenant.MAIN, async () => {
    const leads = store.getCol("leads");
    const lead = leads.find((l) => l.id === dd.leadId) || leads.find((l) => String(l.email).toLowerCase() === r.email);
    if (lead) {
      if (dd.company) lead.interest = `${dd.company} — claimed a launch spot`;
      lead.business = dd.company || lead.business;
      lead.website = dd.website || lead.website;
      lead.category = dd.category || lead.category;
      lead.notes = (lead.notes || []).concat([{ at: new Date().toISOString(), text:
        [dd.description && `About: ${dd.description}`, dd.category && `Category: ${dd.category}`, dd.website && `Website: ${dd.website}`, dd.extra && `Also: ${dd.extra}`].filter(Boolean).join("\n") }]);
      store.saveCol("leads", leads);
    }
    store.logActivity("lead", `${r.name}${dd.company ? ` (${dd.company})` : ""} told us about their business`, lead ? lead.id : null);
  });
  Promise.resolve().then(() => notify.sendToTeam(`Launch spot details: ${r.name}${dd.company ? ` — ${dd.company}` : ""}`,
    `Name: ${r.name}\nEmail: ${r.email}\nBusiness: ${dd.company || "—"}\nCategory: ${dd.category || "—"}\nWebsite: ${dd.website || "—"}\n\nWhat they do:\n${dd.description || "—"}\n\nAnything else:\n${dd.extra || "—"}`)).catch(() => {});
  res.json({ ok: true });
});

app.post("/api/public/signup", async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const ip = clientIp(req);
  if (rateLimited(ip)) return res.status(429).json({ error: "Easy on! Give it a few seconds and try again." });
  const b = req.body || {};
  const name = String(b.name || "").trim().slice(0, 80);
  const email = String(b.email || "").trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: "What's your name?" });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "That email doesn't look right." });
  const phone = String(b.phone || "").trim().slice(0, 40);
  const business = String(b.business || "").trim().slice(0, 80);
  // Read from the catalog rather than typed out, so adding a plan there
  // cannot silently turn into "not sure" here. Starter was missing from the
  // hand-written list the moment the website started offering it.
  const PLAN_CHOICES = require("./src/credits/catalog").PLAN_IDS.concat(["not sure"]);
  const plan = PLAN_CHOICES.includes(b.plan) ? b.plan : "not sure";
  const message = String(b.message || "").trim().slice(0, 500);

  await tenant.run(tenant.MAIN, async () => {
    const leads = store.getCol("leads");
    const record = {
      id: store.newId("lead"),
      name, phone, email,
      interest: `${business ? business + " — " : ""}${plan} plan${message ? ` · "${message}"` : ""}`,
      source: "website signup",
      status: "new", score: 80,
      tags: ["signup", plan.replace(" ", "-")],
      notes: [], followUps: [],
      createdAt: new Date().toISOString(),
    };
    leads.push(record);
    store.saveCol("leads", leads);
    store.logActivity("lead", `Website sign-up: ${name}${business ? ` (${business})` : ""} wants the ${plan} plan`, record.id);
    events.emit("lead.created", { leadId: record.id, summary: record.interest });

    const mail = await notify.sendToTeam(
      `HarperLinks sign-up: ${name}${business ? ` — ${business}` : ""}`,
      `New sign-up from the website\n\nName: ${name}\nBusiness: ${business || "—"}\nEmail: ${email}\nPhone: ${phone || "—"}\nPlan: ${plan}\nMessage: ${message || "—"}\n\nThey're in your CRM (Customers page) as a new lead. Reach out within a day — that's the promise on the site.`
    );
    store.logActivity("lead", mail.sent
      ? `Sign-up email sent to ${notify.NOTIFY_EMAIL}`
      : `Sign-up email NOT sent — ${mail.reason}. The lead is safe in the CRM.`, record.id);
  });
  res.json({ ok: true });
});

// ---------------- the customer's built website, served publicly ----------------
// A site the AI built for an account is a real public page, reachable three
// ways that all land here: /site/<accountId>, <accountId>.harperlinks.com,
// and the customer's own domain once they've pointed it at us.
function serveBuiltSite(accountId, res, onDashboardOrigin) {
  const managed = require("./src/managed");
  if (managed.isOffline(accountId)) return res.status(503).type("html").send(managed.OFFLINE_PAGE);
  if (managed.hasSite(accountId)) return serveManagedFile(accountId, "/", res, !!onDashboardOrigin);
  tenant.run(accountId, () => {
    const w = website.get();
    if (w.mode !== "built" || !w.html) return res.status(404).send("No site here yet.");
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    // the page is authored by the AI for this account; stop it pulling in
    // anything remote and stop it being framed by other sites
    // The only script allowed is our own Riley chat bubble (same origin) —
    // the AI-written page itself still can't run any code.
    res.setHeader("Content-Security-Policy", "default-src 'self' data:; style-src 'unsafe-inline' 'self'; img-src 'self' data:; script-src 'self'; connect-src 'self'; frame-ancestors 'self'");
    const tag = `<script src="/widget.js" data-account="${accountId}" defer></script>`;
    res.send(/<\/body>/i.test(w.html) ? w.html.replace(/<\/body>/i, tag + "</body>") : w.html + tag);
  });
}

// A blank stage running the real chat widget, for the dashboard's live preview.
app.get("/chat-preview/:accountId", (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(404).send("Not found");
  res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'unsafe-inline' 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'");
  res.send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:linear-gradient(160deg,#F7F6F2,#EEF1F6);overflow:hidden}</style></head><body><script src="/widget.js" data-account="${id}" data-preview defer></script></body></html>`);
});

app.get("/site/:accountId", (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(404).send("Not found");
  // GitHub sites link to their files relatively, so they need the trailing slash.
  if (require("./src/managed").hasSite(id) && !req.originalUrl.split("?")[0].endsWith("/")) return res.redirect(301, `/site/${id}/`);
  serveBuiltSite(id, res, true);
});
app.get("/site/:accountId/*", (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(404).send("Not found");
  const managed = require("./src/managed");
  if (managed.isOffline(id)) return res.status(503).type("html").send(managed.OFFLINE_PAGE);
  if (!managed.hasSite(id)) return res.status(404).send("Not found");
  serveManagedFile(id, "/" + (req.params[0] || ""), res, true);
});

// A file from a site HarperLinks built in GitHub. HTML pages get the
// customer's AI buddy added. On the dashboard's own address (/site/<id>/) the
// page is sandboxed, so its scripts can never reach a signed-in dashboard
// session; on the customer's own address it runs normally.
function serveManagedFile(accountId, reqPath, res, onDashboardOrigin) {
  const managed = require("./src/managed");
  const hit = managed.fileFor(accountId, reqPath);
  if (!hit) {
    const nf = managed.fileFor(accountId, "/404.html");
    if (!nf) return res.status(404).send("Not found");
    return sendManaged(accountId, nf, res.status(404), onDashboardOrigin);
  }
  return sendManaged(accountId, hit, res, onDashboardOrigin);
}
function sendManaged(accountId, hit, res, onDashboardOrigin) {
  res.setHeader("Content-Type", hit.type);
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  if (onDashboardOrigin) res.setHeader("Content-Security-Policy", "sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox; frame-ancestors 'self'");
  else res.removeHeader("Content-Security-Policy");
  if (!/^text\/html/.test(hit.type)) return res.sendFile(hit.file, { maxAge: "5m" });
  const html = require("fs").readFileSync(hit.file, "utf8");
  const tag = `<script src="/widget.js" data-account="${accountId}" defer></script>`;
  res.setHeader("Cache-Control", "no-cache");
  res.send(/<\/body>/i.test(html) ? html.replace(/<\/body>/i, tag + "</body>") : html + tag);
}

// Generated media, served publicly — these files exist to be uploaded to
// social platforms, and GHL fetches them by URL when the dashboard is hosted.
// Filenames are unguessable generated ids and the pattern is strictly checked.
app.get("/media/:accountId/:name", (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(404).end();
  tenant.run(id, () => {
    const media = require("./src/media");
    const p = media.filePath(req.params.name);
    if (!p) return res.status(404).end();
    res.setHeader("Content-Type", p.endsWith(".mp4") ? "video/mp4" : "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(p);
  });
});

// ============================== the sign-in gate =============================
// Everything under /api from here on requires a signed-in user, and runs
// inside that user's account context — the store physically can't read
// another customer's folder for the rest of the request.

app.use("/api", (req, res, next) => {
  const ctx = auth.contextFromRequest(req);
  if (!ctx) return res.status(401).json({ error: "Please sign in.", authRequired: true });
  req.user = ctx.user;
  req.impersonator = ctx.impersonator;
  tenant.run(ctx.user.accountId, next);
});

// ---- what each team role may do (enforced here, not just hidden in the UI) ----
// owner: everything. staff: day-to-day work, but not billing, account setup or
// the team. viewer: can look at everything and change nothing.
// HQ admins and an admin working inside an account always count as owner.
const ROLE_ANY = /^\/(auth\/|nudges\/read$|checklist\/dismiss$)/;
const ROLE_OWNER_ONLY = /^\/(billing|account\/|team(\/|$)|settings\/|credits\/settings|budget|profile|knowledge|niche|ingest|reset|setup|connectors|apps\/|connect\/|stripe\/|website\/domain|onboarding\/|accounts)/;
function teamRoleOf(req) {
  if (req.impersonator || (req.user && req.user.role === "admin")) return "owner";
  return (req.user && req.user.ownerId) ? (req.user.teamRole || "viewer") : "owner";
}
app.use("/api", (req, res, next) => {
  const role = teamRoleOf(req);
  if (role === "owner" || req.method === "GET" || req.method === "HEAD" || ROLE_ANY.test(req.path)) return next();
  if (role === "viewer") return res.status(403).json({ error: "You have view-only access. Ask the account owner if you need to change something.", viewOnly: true });
  if (ROLE_OWNER_ONLY.test(req.path)) return res.status(403).json({ error: "Only the account owner can change that.", ownerOnly: true });
  next();
});

// ---- what this business calls things ---------------------------------------
// Behind the gate on purpose: saving writes into the signed-in account's own
// folder. Registered in the public section, it wrote every customer's choice
// into HarperLinks' own account instead.
app.get("/api/niches", (_req, res) => res.json(require("./src/niches").list()));

app.post("/api/niche", (req, res) => {
  const niches = require("./src/niches");
  const id = String((req.body || {}).niche || "").trim();
  if (!niches.NICHES.some((n) => n.id === id)) return res.status(400).json({ error: "Unknown business type." });
  const profile = store.getProfile() || {};
  profile.niche = id;
  store.saveProfile(profile);
  store.logActivity("system", `Business type set to ${niches.niche(id).label}`);
  res.json({ ok: true, niche: niches.niche(id) });
});

function adminOnly(req, res, next) {
  if (req.user.role !== "admin") return res.status(403).json({ error: "Only the HarperLinks team can do that." });
  next();
}

/* Can a completed payment actually become an account?
   The secret key creates the checkout; the signing secret is what lets us
   believe Stripe when it says the money arrived. Same two sources the
   preflight check reads, so the Connections card and the readiness panel
   can't disagree with each other. */
function stripeWebhookReady() {
  try {
    const saved = require("./src/credentials").get("stripe") || {};
    return !!saved.webhookSecret || !!process.env.STRIPE_WEBHOOK_SECRET;
  } catch {
    return !!process.env.STRIPE_WEBHOOK_SECRET;
  }
}

// Change your own password (any signed-in user).
app.post("/api/auth/password", (req, res) => {
  const { current, next: newPass } = req.body || {};
  if (!auth.login(req.user.email, current)) return res.status(400).json({ error: "Current password is wrong." });
  try {
    auth.setPassword(req.user.id, newPass);
    // setPassword signed out every session, this one included. Hand the person
    // who just proved the current password a fresh one (not when an admin is
    // working inside the account — their own session is separate).
    if (!req.impersonator) res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(req.user.id), req));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- admin: email (SMTP) setup ----------------------------------------------
// So Stone can finish email from the Settings page instead of editing .env.
// The password is write-only: the GET never returns it, only whether one is set.

app.get("/api/settings/email", adminOnly, (_req, res) => {
  const c = notify.smtpConfig();
  res.json({
    configured: notify.configured(),
    host: c.host, port: c.port, user: c.user, hasPass: !!c.pass,
    // What really happened on the last few sends. A send that failed used to
    // fail silently; now it's on screen.
    recent: notify.recentSends().slice(0, 6),
  });
});

app.post("/api/settings/email", adminOnly, async (req, res) => {
  const { host, port, user, pass } = req.body || {};
  const current = credentials.get("smtp");
  const next = {
    host: String(host || current.host || "").trim(),
    port: String(port || current.port || "465").trim(),
    user: String(user || current.user || "").trim(),
  };
  if (pass) next.pass = String(pass);   // blank = keep the password already stored
  if (!next.host || !next.user) return res.status(400).json({ error: "Host and email are both needed." });
  credentials.set("smtp", next);
  tenant.run(tenant.MAIN, () => store.logActivity("system", "Email (SMTP) settings updated"));

  // Actually log in to the mail server before calling it saved. Catching a
  // wrong App Password here beats discovering it when a paying customer
  // never receives their welcome email.
  const check = await notify.verify();
  tenant.run(tenant.MAIN, () => store.logActivity("system",
    check.ok ? "Email credentials verified — sending is live" : `Email credentials REJECTED — ${check.reason}`));
  res.json({ ok: true, configured: !!(next.host && next.user && next.pass), verified: check.ok, reason: check.reason });
});

// Prove it works: send a real test email to the team address, report honestly.
app.post("/api/settings/email/test", adminOnly, async (_req, res) => {
  const out = await notify.sendTo(notify.NOTIFY_EMAIL, "HarperLinks test email",
    "This is the test email from your HarperLinks dashboard. If you're reading it, email is working.",
    notify.wrapHtml({
      title: "Email is working",
      bodyHtml: "This is the test email from your HarperLinks dashboard.<br><br>Password resets, customer welcome emails and your daily handovers will all send from here now.",
    }));
  res.status(out.sent ? 200 : 400).json(out);
});

// ---- admin: customer accounts ----------------------------------------------

// HQ: everyone who has applied for a launch spot, and what they need.
/* The pipeline moves by itself:
     New        → they applied
     Contacted  → Harper's welcome email went out (right after they apply)
     Approved   → HQ sent the "You're in" email
     Onboarded  → they have a HarperLinks account
   Only Declined is set by hand. */
async function welcomeApplicant(no) {
  const LO = require("./src/launch-offer");
  const a = LO.getApplicant(no);
  if (!a || a.welcomedAt || a.released || a.status !== "new") return;
  const tier = LO.TIERS.find((t) => t.id === a.tier);
  const mail = require("./src/emails").welcome({ name: a.name, clientNo: a.clientNo, percent: tier ? tier.percent : 0, business: (a.details || {}).company || a.business });
  const sent = await tenant.run(tenant.MAIN, () => notify.sendTo(a.email, mail.subject, mail.text, mail.html));
  if (!sent.sent) { console.error("[welcome] " + no + " not sent:", sent.reason); return; }
  await LO.updateApplicant(no, { status: "contacted", welcomedAt: new Date().toISOString(), note: "Harper emailed a welcome" });
}
async function syncOnboarded() {
  const LO = require("./src/launch-offer");
  for (const a of LO.applicants()) {
    if (a.released || a.status === "onboarded" || a.status === "declined") continue;
    if (auth.findByEmail(a.email)) await LO.updateApplicant(a.clientNo, { status: "onboarded", onboardedAt: new Date().toISOString(), note: "They have a HarperLinks account" });
  }
}
app.get("/api/hq/applicants", adminOnly, async (_req, res) => {
  try { await syncOnboarded(); } catch (e) { console.error("[onboarded]", e.message); }
  res.json({ applicants: require("./src/launch-offer").applicants(), statuses: require("./src/launch-offer").STATUSES });
});
app.post("/api/hq/applicants/:no", adminOnly, async (req, res) => {
  try {
    const b = req.body || {};
    // Status moves on its own; by hand you can only decline, or undo a decline.
    if (b.status !== undefined && b.status !== "declined" && b.status !== "undecline") return res.status(400).json({ error: "Status updates by itself. You can only decline someone." });
    if (b.status === "undecline") {
      const a = require("./src/launch-offer").getApplicant(req.params.no);
      b.status = !a ? "new" : a.onboardedAt ? "onboarded" : a.acceptedEmailAt ? "approved" : a.welcomedAt ? "contacted" : "new";
    }
    const r = await require("./src/launch-offer").updateApplicant(req.params.no, b);
    if (!r) return res.status(404).json({ error: "No applicant with that number." });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
// HQ: the "You're in" email for an applicant, previewed and then sent.
function acceptanceFor(no, note) {
  const a = require("./src/launch-offer").getApplicant(no);
  if (!a) return null;
  const d = a.details || {};
  const tier = require("./src/launch-offer").TIERS.find((t) => t.id === a.tier);
  return { a, mail: require("./src/emails").acceptance({ name: a.name, clientNo: a.clientNo, percent: tier ? tier.percent : 0, business: d.company || a.business, note }) };
}
app.get("/api/hq/applicants/:no/acceptance", adminOnly, (req, res) => {
  const out = acceptanceFor(req.params.no, String(req.query.note || "").slice(0, 1000));
  if (!out) return res.status(404).json({ error: "No applicant with that number." });
  res.json({ to: out.a.email, subject: out.mail.subject, html: out.mail.html, sentAt: out.a.acceptedEmailAt || null });
});
app.post("/api/hq/applicants/:no/accept", adminOnly, async (req, res) => {
  const LO = require("./src/launch-offer");
  const b = req.body || {};
  const note = String(b.note || "").trim().slice(0, 1000);
  const out = acceptanceFor(req.params.no, note);
  if (!out) return res.status(404).json({ error: "No applicant with that number." });
  if (out.a.released) return res.status(400).json({ error: "They were removed from the list." });
  if (b.send === false) {
    await LO.updateApplicant(out.a.clientNo, { status: "approved" });
    return res.json({ ok: true, sent: false });
  }
  const sent = await tenant.run(tenant.MAIN, () => notify.sendTo(out.a.email, out.mail.subject, out.mail.text, out.mail.html));
  if (!sent.sent) return res.status(502).json({ error: "The email didn't send (" + (sent.reason || "unknown reason") + "). Nothing changed." });
  const at = new Date().toISOString();
  await LO.updateApplicant(out.a.clientNo, { status: "approved", acceptedEmailAt: at, note: "Sent the You're in email" + (note ? ", with a note: " + note : "") });
  res.json({ ok: true, sent: true, at });
});
app.delete("/api/hq/applicants/:no", adminOnly, async (req, res) => {
  const ok = await require("./src/launch-offer").removeApplicant(req.params.no);
  if (!ok) return res.status(404).json({ error: "No applicant with that number." });
  res.json({ ok: true });
});

app.get("/api/accounts", adminOnly, (_req, res) => {
  // each customer row carries whether their publishing engine is connected —
  // a yes/no only, never the credentials themselves
  const ledger = require("./src/credits/ledger");
  const catalog = require("./src/credits/catalog");
  // team members (extra logins inside an account) are not separate customers
  const users = auth.getUsers().filter((u) => !u.ownerId).map(auth.publicUser);
  users.forEach((u) => {
    if (u.role === "admin") return;
    try {
      const s = tenant.run(u.accountId, () => ({
        configured: ghl.isConfigured(),
        status: store.getCol("ghl-status", null),
        // Read per account, the same way the publishing status is. HQ needs to
        // see who is about to run dry on this page — before the customer emails
        // to ask why their team stopped working.
        credits: ledger.summary(u.plan || catalog.DEFAULT_PLAN),
      }));
      u.ghlConfigured = s.configured;
      u.ghlConnected = !!(s.configured && s.status && s.status.connected);
      try {
        const sv = require("./src/managed").status(u.accountId, u);
        u.service = { doneForYou: sv.doneForYou, progress: sv.progress, setupDue: sv.setupDue,
          stepsDone: sv.checklist.filter((c) => c.done).length, steps: sv.checklist.length,
          offline: sv.site.offline, cancel: sv.cancel, github: !!sv.github };
      } catch { u.service = null; }
      u.credits = {
        balance: s.credits.balance,
        allowance: s.credits.allowance,
        used: s.credits.used,
      };
      // HQ's at-a-glance verdict, money and growth for the card (src/account-insights.js)
      try {
        u.insight = tenant.run(u.accountId, () => insights.forAccount(u, { configured: s.configured, connected: u.ghlConnected }));
      } catch (e) { console.error("insight", u.accountId, e.message); u.insight = null; }
    } catch { u.ghlConfigured = false; u.ghlConnected = false; u.credits = null; }
  });
  res.json(users);
});

// Manage a customer from HQ without logging in as them: bonus credits,
// their AI spend cap, which teammates are switched on.
app.post("/api/accounts/:accountId/manage", adminOnly, (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(400).json({ error: "Bad account id." });
  try {
    const out = tenant.run(id, () => insights.manage(String((req.body || {}).action || ""), req.body || {}));
    res.json(out);
  } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

// ---- Done-for-you service (HQ only): checklist, GitHub site, online/offline ----
function svcUser(id) { return auth.ownerOf(id); }
app.get("/api/accounts/:accountId/service", adminOnly, (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id) || !svcUser(id)) return res.status(404).json({ error: "No such customer." });
  res.json(require("./src/managed").status(id, svcUser(id)));
});
app.post("/api/accounts/:accountId/service", adminOnly, async (req, res) => {
  const id = req.params.accountId;
  const user = svcUser(id);
  if (!tenant.isValidId(id) || !user) return res.status(404).json({ error: "No such customer." });
  const m = require("./src/managed");
  const b = req.body || {};
  try {
    switch (String(b.action || "")) {
      case "tick": m.tick(id, String(b.item || ""), !!b.done); break;
      case "repo": m.connectRepo(id, { repo: String(b.repo || "").trim(), branch: String(b.branch || "main").trim(), dir: String(b.dir || "").trim() }); break;
      case "sync": await m.sync(id); break;
      case "offline": m.takeOffline(id, { reason: b.reason, user }); break;
      case "online": m.bringOnline(id, { user }); break;
      default: return res.status(400).json({ error: "Unknown action." });
    }
    res.json(m.status(id, user));
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/github/repos", adminOnly, async (_req, res) => {
  try { res.json(await require("./src/github").listRepos()); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// ---- Bot shop -------------------------------------------------------------------
app.get("/api/bots", (_req, res) => res.json(require("./src/bots").forAccount()));
app.post("/api/bots/:id", (req, res) => {
  try { require("./src/bots").add(String(req.params.id)); res.json(require("./src/bots").forAccount()); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
app.delete("/api/bots/:id", (req, res) => {
  require("./src/bots").remove(String(req.params.id));
  res.json(require("./src/bots").forAccount());
});

// Where to link this customer's socials (their engine's Social Planner).
app.get("/api/accounts/:accountId/connect-info", adminOnly, (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(400).json({ error: "Bad account id." });
  const info = tenant.run(id, () => ghl.connectInfo());
  if (!info.locationId) return res.json({ configured: false });
  res.json({ configured: true, url: `https://app.gohighlevel.com/v2/location/${info.locationId}/marketing/social-planner/` });
});

// Step into a customer's account: same browser, new signed session that says
// "admin X acting as customer Y". Capped at 4 hours, audited in the
// customer's own activity feed, and the admin's role is re-checked on every
// request while it lasts.
app.post("/api/accounts/:userId/impersonate", adminOnly, (req, res) => {
  const target = auth.getUsers().find((x) => x.id === req.params.userId);
  if (!target) return res.status(404).json({ error: "No such user." });
  if (target.role === "admin") return res.status(400).json({ error: "You can't impersonate another admin." });
  if (target.disabled) return res.status(400).json({ error: "That account is disabled — re-enable it first." });
  tenant.run(target.accountId, () =>
    store.logActivity("auth", `${req.user.name} (HarperLinks team) signed into this account to help out`)
  );
  res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(req.user.id, { actAs: target.id, hours: 4 }), req));
  res.json({ ok: true, user: auth.publicUser(target) });
});

// Step back out to HQ. Only means anything while impersonating.
app.post("/api/auth/return", (req, res) => {
  if (!req.impersonator) return res.status(400).json({ error: "You're not inside a customer account." });
  store.logActivity("auth", `${req.impersonator.name} (HarperLinks team) signed back out of this account`);
  res.setHeader("Set-Cookie", auth.cookieFor(auth.makeToken(req.impersonator.id), req));
  res.json({ ok: true, user: auth.publicUser(req.impersonator) });
});

// What HQ may put a customer on. Built from the catalog, never hand-listed —
// the hand-written list on the Customer Accounts page had only three of the
// four plans in it, so Starter could not be chosen at all and every Starter
// customer's pill read "Professional · A$249".
app.get("/api/plans", adminOnly, (_req, res) => {
  const catalog = require("./src/credits/catalog");
  res.json({
    ok: true,
    defaultPlan: catalog.DEFAULT_PLAN,
    plans: catalog.PLAN_IDS.map((id) => ({
      id,
      name: catalog.PLANS[id].name,
      priceAUD: catalog.PLANS[id].priceAUD,
      monthlyCredits: catalog.PLANS[id].monthlyCredits,
    })),
  });
});

// Is this install ready for a paying customer? Every check in here is for
// something that fails silently — see src/preflight.js.
app.get("/api/preflight", adminOnly, async (_req, res) => {
  try {
    const out = await require("./src/preflight").run({
      notify,
      credentials: { get: (id) => tenant.run(tenant.MAIN, () => credentials.get(id)) },
      ghlHealth: () => ghl.health(),
      ghlCapabilities: () => ghl.capabilities({ fresh: true }),
      inboxAvailability: () => inbox.availability({ fresh: true }),
      store,
      auth,
    });
    res.json(out);
  } catch (e) {
    console.error("preflight failed:", e.message);
    res.status(500).json({ ok: false, error: e.message });
  }
});

app.post("/api/accounts", adminOnly, async (req, res) => {
  try {
    const { name, email, password, business } = req.body || {};
    // the account id comes from the business name: "Bella's Cafe" → bellas-cafe
    let slug = String(business || name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
    if (!tenant.isValidId(slug)) return res.status(400).json({ error: "Give the business a simple name (letters and numbers)." });
    const taken = new Set([...store.listAccountIds(), ...auth.getUsers().map((u) => u.accountId)]);
    let id = slug, n = 2;
    while (taken.has(id)) id = `${slug}-${n++}`;
    // The plan they actually bought, written onto the record. This used to
    // read `user.plan` off a record that had only just been created and never
    // had a plan set, so it silently resolved to the catalog default and was
    // never stored: every customer set up by hand became Starter-on-a-trial
    // no matter which tier they bought at the seminar.
    const catalog = require("./src/credits/catalog");
    const planId = catalog.PLAN_IDS.includes((req.body || {}).plan)
      ? (req.body || {}).plan
      : catalog.DEFAULT_PLAN;
    const user = auth.createUser({ name, email, password, role: "customer", accountId: id });
    // An account made here is one HQ created because somebody paid, so it is
    // active, not a trial sitting on a clock nobody is watching. setPlan
    // hands back the record as it now stands, which is what HQ needs to see.
    const saved = auth.setPlan(user.id, { plan: planId, planStatus: "active" });
    // Credits up front. Without this the customer signs in to a dashboard
    // with content, images and website edits already paused, because credits
    // used to arrive only with a paid invoice.
    await tenant.run(id, () =>
      require("./src/credits/ledger").grantWelcomeCredits({ planId, accountId: id }));
    // And put the team on duty. Credits with nobody switched on is still a
    // dashboard that does nothing on day one.
    tenant.run(id, () => require("./src/employees").activateSafeDefaults());
    tenant.run(id, () => store.logActivity("auth",
      `Account created for ${business || user.name} by the HarperLinks team — ${planId} credits granted`));
    // `saved`, not `user`: createUser hands back the record as it was BEFORE
    // the plan was attached, so replying with that told HQ "starter" for a
    // customer who had just been put on Business. Same trap claims.redeem()
    // already fell into. publicUser both times, so no salt or hash goes out.
    res.json({ ok: true, user: saved });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.patch("/api/accounts/:userId", adminOnly, async (req, res) => {
  try {
    const body = req.body || {};
    if (body.password !== undefined) auth.setPassword(req.params.userId, body.password);
    if (body.disabled !== undefined) auth.setDisabled(req.params.userId, body.disabled);
    if (body.plan !== undefined || body.planStatus !== undefined) {
      auth.setPlan(req.params.userId, { plan: body.plan, planStatus: body.planStatus });
    }
    const u = auth.getUsers().find((x) => x.id === req.params.userId);
    if (!u) return res.status(404).json({ error: "No such user." });

    // Heal an account that has never been granted anything. Accounts made
    // before HQ granted credits on creation have no ledger at all, so they
    // open on "0 of 1,000" on day one — nothing is blocked, because
    // enforcement skips an account that was never granted, but the customer
    // is looking at a bar that says they have nothing. Putting a plan on
    // them here is the moment we know which allowance they should have had.
    // grantWelcomeCredits is idempotent per account, so this can never
    // double-grant someone who already has their month.
    let granted = null;
    if (body.plan !== undefined) {
      const ledger = require("./src/credits/ledger");
      const planId = u.plan || require("./src/credits/catalog").DEFAULT_PLAN;
      await tenant.run(u.accountId, async () => {
        if (ledger.hasEverBeenGranted()) return;
        await ledger.grantWelcomeCredits({ planId, accountId: u.accountId });
        granted = planId;
        store.logActivity("system",
          `${require("./src/credits/catalog").plan(planId).name} credits granted — account had never been given any`);
      });
    }
    res.json({ ok: true, user: auth.publicUser(u), granted });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Admin drops a customer's GoHighLevel credentials in during white-glove
// setup. Written into THAT account's folder; never echoed back.
app.post("/api/accounts/:accountId/ghl", adminOnly, async (req, res) => {
  const id = req.params.accountId;
  if (!tenant.isValidId(id)) return res.status(400).json({ error: "Bad account id." });
  await tenant.run(id, async () => {
    ghl.saveConfig({ token: (req.body || {}).token, locationId: (req.body || {}).locationId });
    const status = await ghl.health();
    // remember the verified outcome so account lists can show honest state
    // ("working" vs "saved but broken") without re-hitting GHL every time
    store.saveCol("ghl-status", { connected: !!status.connected, reason: status.reason || null, at: new Date().toISOString() });
    store.logActivity("integration", status.connected
      ? "GoHighLevel connected by the HarperLinks team"
      : `GoHighLevel details saved but not working yet — ${status.reason}`);
    res.json({ ok: true, connected: status.connected, detail: status.connected ? (status.accounts || []).map((a) => a.platform).join(", ") : status.reason });
  });
});

// ---- Apps you connect ------------------------------------------------------
// Everything HarperLinks can hold credentials for. These used to live at
// /api/connectors, which the webhook connectors below also claimed — the
// registry won, so the webhook list rendered rows of "Stripe · undefined".
// Apps are /api/apps now and webhooks kept their own name.
//
// A customer manages their own apps (group "customer"); the HQ ones — our
// Stripe key, our mail login, the Google app every customer signs in through
// — are ours, so those need admin.
function appOr403(req, res) {
  const app_ = connectorSetup.getConnector(req.params.id);
  if (!app_) { res.status(404).json({ error: "Unknown app" }); return null; }
  if (!customerMaySee(req.params.id) && (!req.user || req.user.role !== "admin")) {
    res.status(403).json({ error: "That one is managed by HarperLinks." });
    return null;
  }
  return app_;
}

// HQ cards are ours to run, and "not yet" cards connect to nothing the AI
// team can use — neither belongs in front of a customer.
function customerMaySee(id) {
  const c = connectorSetup.getConnector(id);
  return !!c && c.group !== "hq" && !c.notYet;
}

app.get("/api/apps", (req, res) => {
  const isAdmin = req.user && req.user.role === "admin";
  res.json(connectorSetup.list().filter((c) => isAdmin || customerMaySee(c.id)));
});

app.get("/api/apps/:id", (req, res) => {
  if (!appOr403(req, res)) return;
  res.json(connectorSetup.status(req.params.id));
});

app.post("/api/apps/:id/setup", async (req, res) => {
  if (!appOr403(req, res)) return;
  try {
    const config = (req.body || {}).config;
    if (!config || typeof config !== "object") return res.status(400).json({ error: "No details were sent." });
    const out = await connectorSetup.setup(req.params.id, config);
    if (!out.ok) return res.status(400).json({ error: out.error, detail: out.detail });
    res.json(out);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Check without saving — "does this key work?" on its own.
app.post("/api/apps/:id/test", async (req, res) => {
  if (!appOr403(req, res)) return;
  try {
    const config = (req.body || {}).config || {};
    res.json(await connectorSetup.testConnectorConfig(req.params.id, config));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete("/api/apps/:id", (req, res) => {
  if (!appOr403(req, res)) return;
  try {
    res.json(connectorSetup.removeConnectorConfig(req.params.id));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/apps/:id/oauth-url", (req, res) => {
  if (!appOr403(req, res)) return;
  try {
    res.json({ url: connectorSetup.getOAuthUrl(req.params.id, req.user?.id, `${req.protocol}://${req.get("host")}`) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- "Sign in with…" apps: Analytics, Search Console, Gmail, Outlook, Xero, QuickBooks
/* The provider sends the person's browser here, inside the popup the
   Connections page opened. It answers with a tiny page that tells the page
   behind what happened and closes itself — never raw JSON on a white page.
   It sits behind the /api session gate, so the token lands in the signed-in
   account's own folder, and the signed state must name that same account. */
app.get("/api/oauth/callback", async (req, res) => {
  const oauthApps = require("./src/oauth-apps");
  let ok = false, text;
  try {
    const out = await oauthApps.callback(req.query || {}, `${req.protocol}://${req.get("host")}`);
    const name = connectorSetup.getConnector(out.service).name;
    store.logActivity("integration", `${name} connected${out.label ? " (" + out.label + ")" : ""}`);
    ok = true; text = `${name} is connected${out.label ? " to " + out.label : ""}.`;
  } catch (e) {
    store.logActivity("integration", "A connection didn't complete — " + e.message);
    text = e.message;
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  res.type("html").send(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>HarperLinks</title>
<body style="font:15px -apple-system,BlinkMacSystemFont,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;color:#111;text-align:center">
<div><div style="font-size:34px">${ok ? "&#10003;" : "&#9888;"}</div><p style="max-width:320px;line-height:1.5">${esc(text)}</p>
<a href="/#/integrations" style="color:#2563eb">Back to HarperLinks</a></div>
<script>try{if(window.opener){window.opener.postMessage({hlOauth:${ok ? "true" : "false"}},location.origin);setTimeout(function(){window.close()},${ok ? 900 : 4000});}}catch(e){}</script>`);
});

/* The live numbers from every connected app, for the Analytics page. Each
   one is read separately: one broken connection says so on its own card and
   doesn't blank the rest. */
app.get("/api/connected-data", async (req, res) => {
  const oauthApps = require("./src/oauth-apps");
  const jobs = Object.keys(oauthApps.SERVICES).filter((id) => oauthApps.has(id))
    .map((id) => [id, () => oauthApps.summary(id)]);
  if (require("./src/credentials").isConfigured("square")) jobs.push(["square", () => require("./src/square").summary()]);
  const out = {};
  await Promise.all(jobs.map(async ([id, run]) => {
    try { out[id] = { ok: true, ...(await run()) }; } catch (e) { out[id] = { ok: false, error: e.message }; }
  }));
  res.json(out);
});

// ---- Stripe billing --------------------------------------------------------
app.get("/api/stripe/health", adminOnly, async (req, res) => {
  try {
    const status = await stripe.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/stripe/products", adminOnly, async (req, res) => {
  try {
    const products = await stripe.listProducts();
    res.json(products);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/stripe/prices/:productId", adminOnly, async (req, res) => {
  try {
    const prices = await stripe.listPrices(req.params.productId);
    res.json(prices);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/stripe/subscription/:customerId", adminOnly, async (req, res) => {
  try {
    const sub = await stripe.getSubscription(req.params.customerId);
    res.json(sub || { status: "none" });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/stripe/payment-link", adminOnly, async (req, res) => {
  try {
    const { prices } = req.body || {};
    if (!prices || !Array.isArray(prices)) {
      return res.status(400).json({ error: "prices array required" });
    }
    const link = await stripe.createPaymentLink(prices);
    stripe.savePaymentLinks(Object.assign(stripe.getPaymentLinks(), {
      [prices[0]]: link.url,
    }));
    res.json(link);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- Twilio voice and SMS --------------------------------------------------
// ---- the AI phone receptionist: the owner's side ----
app.get("/api/phone", (req, res) => {
  const voice = require("./src/voice");
  const accountId = tenant.current();
  const line = voice.lineOf(accountId);
  const planOk = voice.planAllows(accountId);
  if (!planOk) return res.json({ ok: true, notOnPlan: true, line: null, calls: [] });
  res.json({ ok: true, line: line ? { number: line.number, forwardTo: line.forwardTo, greeting: line.greeting, enabled: line.enabled } : null, calls: voice.listCalls(50) });
});
app.put("/api/phone", express.json(), (req, res) => {
  try {
    const b = req.body || {};
    if (!require("./src/voice").planAllows(tenant.current())) throw Object.assign(new Error("The phone receptionist comes with Professional and up. Move up a plan in Billing to switch it on."), { status: 403 });
    const line = require("./src/voice").updateMine(tenant.current(), {
      forwardTo: b.forwardTo !== undefined ? String(b.forwardTo) : undefined,
      greeting: b.greeting !== undefined ? String(b.greeting) : undefined,
      enabled: b.enabled !== undefined ? !!b.enabled : undefined,
    });
    res.json({ ok: true, line: { number: line.number, forwardTo: line.forwardTo, greeting: line.greeting, enabled: line.enabled } });
  } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
});
// HarperLinks HQ gives an account its number (bought in our Twilio account).
app.post("/api/hq/phone-line", adminOnly, express.json(), (req, res) => {
  try {
    const b = req.body || {};
    if (!tenant.isValidId(String(b.accountId || ""))) throw Object.assign(new Error("Which account?"), { status: 400 });
    if (!require("./src/voice").planAllows(b.accountId)) throw Object.assign(new Error("This account's plan doesn't include the phone receptionist (Professional and up)."), { status: 400 });
    res.json({ ok: true, line: require("./src/voice").setLine(b.accountId, { number: b.number, forwardTo: b.forwardTo, greeting: b.greeting }) });
  } catch (e) { res.status(e.status || 400).json({ ok: false, error: e.message }); }
});

app.get("/api/twilio/health", adminOnly, async (req, res) => {
  try {
    const status = await twilio.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/twilio/numbers", adminOnly, async (req, res) => {
  try {
    const numbers = await twilio.listPhoneNumbers();
    res.json(numbers);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/twilio/sms", adminOnly, async (req, res) => {
  try {
    const { to, message } = req.body || {};
    if (!to || !message) return res.status(400).json({ error: "to and message required" });
    const result = await twilio.sendSMS(to, message);
    store.logActivity("sms", `SMS sent to ${to}`);
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/twilio/messages", adminOnly, async (req, res) => {
  try {
    const messages = await twilio.listMessages();
    res.json(messages);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});


// Webhooks from Twilio (inbound calls/SMS)


// ---- Google Calendar -------------------------------------------------------
/* The CALLBACK is the one that had to open. Google redirects the person's
   browser to it, so it is reached by whoever is connecting — and that is the
   customer now, not only HarperLinks staff.

   The other gcal routes keep adminOnly: the flow starts at
   /api/apps/:id/oauth-url, which appOr403 already gates by group, so opening
   health/auth-url/calendar would widen the surface for nothing.

   Opening the callback is safe for reasons that do not depend on this guard:
   connect a calendar — a customer pressing Connect got "Only the HarperLinks
   team can do that", while the Connections card told them it was theirs to do.
   Customers connect their own now.

   Safe to open because the isolation is already there and does not depend on
   this guard: the /api gate above refuses anyone without a session and runs
   the whole request inside tenant.run(their accountId), and gcal-auth is a
   per-account collection, so a token physically lands in the caller's own
   folder. The google-app credentials are global scope, which is what lets a
   customer's context read the one shared client ID. */
app.get("/api/gcal/health", adminOnly, async (req, res) => {
  try {
    const status = await gcal.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/gcal/auth-url", adminOnly, (req, res) => {
  try {
    const url = gcal.getAuthUrl(req.user.id);
    res.json({ url });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

/* Google sends the PERSON's browser here, not a fetch() — so this has to
   land them back in the app. It used to answer {"ok":true} and the customer
   finished a successful connection staring at raw JSON on a white page,
   with no way back and no idea whether it had worked. It had; it just
   never said so anywhere they were looking. */
app.get("/api/gcal/callback", async (req, res) => {
  const back = (status) => res.redirect("/#/integrations?gcal=" + status);
  try {
    const { code } = req.query;
    if (!code) return back("nocode");
    const tokens = await gcal.exchangeCode(code);
    gcal.saveToken(tokens);
    store.logActivity("integration", "Google Calendar connected");
    back("connected");
  } catch (e) {
    // The reason is worth keeping — "it failed" is not a thing anyone can act on.
    store.logActivity("integration", "Google Calendar connection failed — " + e.message);
    back("failed");
  }
});

app.get("/api/gcal/calendar", adminOnly, async (req, res) => {
  try {
    const token = gcal.getToken();
    if (!token) return res.status(401).json({ error: "Not authenticated with Google Calendar." });
    const calendar = await gcal.getPrimaryCalendar((await gcal.accessToken()));
    res.json(calendar);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/gcal/events", adminOnly, async (req, res) => {
  try {
    const token = gcal.getToken();
    if (!token) return res.status(401).json({ error: "Not authenticated." });
    const { startTime, endTime } = req.query;
    const cal = await gcal.getPrimaryCalendar((await gcal.accessToken()));
    const events = await gcal.listEvents(cal.id, {
      startTime: startTime || new Date().toISOString(),
      endTime: endTime || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      accessToken: (await gcal.accessToken()),
    });
    res.json(events);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/gcal/events", adminOnly, async (req, res) => {
  try {
    const token = gcal.getToken();
    if (!token) return res.status(401).json({ error: "Not authenticated." });
    const { title, description, startTime, endTime, attendees } = req.body || {};
    if (!title || !startTime || !endTime) return res.status(400).json({ error: "title, startTime, endTime required." });
    const cal = await gcal.getPrimaryCalendar((await gcal.accessToken()));
    const event = await gcal.createEvent(cal.id, {
      title, description, startTime, endTime, attendees,
      accessToken: (await gcal.accessToken()),
    });
    store.logActivity("calendar", `Event created: ${title}`);
    res.json(event);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/gcal/availability", adminOnly, async (req, res) => {
  try {
    const token = gcal.getToken();
    if (!token) return res.status(401).json({ error: "Not authenticated." });
    const { startTime, endTime } = req.query;
    if (!startTime || !endTime) return res.status(400).json({ error: "startTime and endTime required." });
    const cal = await gcal.getPrimaryCalendar((await gcal.accessToken()));
    const availability = await gcal.checkAvailability(cal.id, { startTime, endTime, accessToken: (await gcal.accessToken()) });
    res.json(availability);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- Video AI ---------------------------------------------------------------
app.get("/api/videoai/health", adminOnly, async (req, res) => {
  try {
    const status = await videoai.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/videoai/generate", adminOnly, async (req, res) => {
  try {
    const { script, shotList, music, voiceOver, options } = req.body || {};
    if (!script) return res.status(400).json({ error: "script required" });
    const job = await videoai.generateVideo(script, { shotList, music, voiceOver, options });
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/videoai/jobs/:jobId", adminOnly, async (req, res) => {
  try {
    const status = await videoai.getVideoStatus(req.params.jobId);
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/videoai/jobs", adminOnly, async (req, res) => {
  try {
    const { status } = req.query;
    const jobs = videoai.listJobs(status);
    res.json(jobs);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Webhook from video AI provider

// ---- WhatsApp Business -----------------------------------------------------
app.get("/api/whatsapp/health", adminOnly, async (req, res) => {
  try {
    const status = await whatsapp.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/whatsapp/send", adminOnly, async (req, res) => {
  try {
    const { to, message, templateName, parameters } = req.body || {};
    if (!to) return res.status(400).json({ error: "to number required" });
    const result = await whatsapp.sendMessage(to, { message, templateName, parameters });
    store.logActivity("whatsapp", `Message sent to ${to}`);
    res.json(result);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/whatsapp/templates", adminOnly, async (req, res) => {
  try {
    const templates = await whatsapp.listTemplates();
    res.json(templates);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/whatsapp/messages", adminOnly, async (req, res) => {
  try {
    const messages = whatsapp.listMessages();
    res.json(messages);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/whatsapp/contacts", adminOnly, async (req, res) => {
  try {
    const contacts = whatsapp.getContacts();
    res.json(contacts);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Webhook from WhatsApp for incoming messages

// ---- Shopify ---------------------------------------------------------------
app.get("/api/shopify/health", adminOnly, async (req, res) => {
  try {
    const status = await shopify.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/shopify/shop", adminOnly, async (req, res) => {
  try {
    const shop = await shopify.getShop();
    res.json(shop);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/shopify/products", adminOnly, async (req, res) => {
  try {
    const { limit, status } = req.query;
    const products = await shopify.listProducts({ limit: parseInt(limit) || 50, status: status || "active" });
    res.json(products);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/shopify/products/:productId", adminOnly, async (req, res) => {
  try {
    const product = await shopify.getProduct(req.params.productId);
    res.json(product);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/shopify/orders", adminOnly, async (req, res) => {
  try {
    const { limit, status } = req.query;
    const orders = await shopify.listOrders({ limit: parseInt(limit) || 50, status: status || "any" });
    res.json(orders);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/shopify/customers", adminOnly, async (req, res) => {
  try {
    const { limit } = req.query;
    const customers = await shopify.listCustomers({ limit: parseInt(limit) || 50 });
    res.json(customers);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/shopify/analytics", adminOnly, async (req, res) => {
  try {
    const analytics = await shopify.getAnalytics();
    res.json(analytics);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/shopify/sync", adminOnly, async (req, res) => {
  try {
    const count = await shopify.syncProducts();
    store.logActivity("integration", `Shopify products synced: ${count} products`);
    res.json({ ok: true, synced: count });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- WordPress ----------------------------------------------------------
app.get("/api/wordpress/health", adminOnly, async (req, res) => {
  try {
    const status = await wordpress.health();
    res.json(status);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/wordpress/site", adminOnly, async (req, res) => {
  try {
    const site = await wordpress.getSite();
    res.json(site);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/wordpress/posts", adminOnly, async (req, res) => {
  try {
    const { limit, status } = req.query;
    const posts = await wordpress.listPosts({ limit: parseInt(limit) || 10, status: status || "publish" });
    res.json(posts);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/wordpress/posts/:postId", adminOnly, async (req, res) => {
  try {
    const post = await wordpress.getPost(req.params.postId);
    res.json(post);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/wordpress/posts", adminOnly, async (req, res) => {
  try {
    const { title, content, excerpt, status, categories, tags } = req.body || {};
    if (!title || !content) return res.status(400).json({ error: "title and content required" });
    const post = await wordpress.createPost({ title, content, excerpt, status: status || "draft", categories, tags });
    store.logActivity("wordpress", `Post published: ${title}`);
    res.json(post);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.patch("/api/wordpress/posts/:postId", adminOnly, async (req, res) => {
  try {
    const { title, content, excerpt, status, categories, tags } = req.body || {};
    const post = await wordpress.updatePost(req.params.postId, { title, content, excerpt, status, categories, tags });
    store.logActivity("wordpress", `Post updated: ${title || "unknown"}`);
    res.json(post);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete("/api/wordpress/posts/:postId", adminOnly, async (req, res) => {
  try {
    await wordpress.deletePost(req.params.postId);
    store.logActivity("wordpress", `Post deleted`);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/wordpress/pages", adminOnly, async (req, res) => {
  try {
    const { limit } = req.query;
    const pages = await wordpress.listPages({ limit: parseInt(limit) || 10 });
    res.json(pages);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/wordpress/categories", adminOnly, async (req, res) => {
  try {
    const categories = await wordpress.getCategories();
    res.json(categories);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get("/api/wordpress/tags", adminOnly, async (req, res) => {
  try {
    const tags = await wordpress.getTags();
    res.json(tags);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- chat sessions ----------------------------------------------------------
// The Map is only a cache now; the conversation itself lives on disk (see
// src/chatlog.js). That's the difference between "the bot forgot because the
// page reloaded" and a thread you can come back to tomorrow.
//
// One thread per employee rather than per browser tab: Sage's conversation
// and Indi's stay separate, and both survive a restart.
const chatlog = require("./src/chatlog");
const sessions = new Map();
const SESSION_TTL = 30 * 60 * 1000; // how long we keep it hot in memory

function threadFor(req) {
  const body = req.body || {};
  const raw = body.thread || body.employee || "main";
  return String(raw).toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "main";
}

function getSession(accountId, thread) {
  const key = accountId + ":" + thread;
  let s = sessions.get(key);
  if (!s) {
    const saved = chatlog.load(thread);
    s = { history: saved.history, transcript: saved.transcript, last: Date.now() };
    sessions.set(key, s);
  }
  s.last = Date.now();
  return s;
}

// Persist the finished exchange. Wrapped because a write failure must not
// lose the answer the owner is already reading.
function keepTurn(thread, session, message, out) {
  try {
    chatlog.record(session, message, out);
    chatlog.save(thread, session);
    noteThread(thread, message);
  } catch (e) {
    console.error("chat save failed:", e.message);
  }
}

// Activation: the welcome screen's button, and the 3-day follow-up emails.
app.post("/api/account/activate", (req, res) => {
  try {
    const u = auth.userFromRequest(req);
    if (!u) return res.status(401).json({ error: "Sign in first." });
    res.json({ ok: true, user: auth.markActivated(u.id) });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/account/activation", (req, res) => {
  const u = auth.userFromRequest(req);
  const full = u && auth.getUsers().find((x) => x.id === u.id);
  res.json({ needsActivation: require("./src/activation").needsActivation(full) });
});
if (process.env.NODE_ENV !== "test") {
  setInterval(() => {
    require("./src/activation").run()
      .then((out) => { if (out.length) console.log("[activation] nudged", out.map((o) => o.email + (o.sent ? "" : " (" + o.reason + ")")).join(", ")); })
      .catch((e) => console.error("[activation]", e.message));
  }, 60 * 60 * 1000).unref();
}

setInterval(() => {
  const cutoff = Date.now() - SESSION_TTL;
  for (const [k, s] of sessions) if (s.last < cutoff) sessions.delete(k);
}, 5 * 60 * 1000);

// ---- core -------------------------------------------------------------------

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    mode: engine.mode(),
    activeSessions: sessions.size,
    scheduledCount: store.getPosts().filter((p) => p.status === "scheduled").length,
  });
});

/* Who answers a turn. An explicit pick from the @ menu is honoured as-is —
   the owner asking for Sage gets Sage, even if Sage then hits the guard. Only
   an unaddressed turn is routed, and the router hands back the whole team
   whenever it isn't sure or the best match can't act. See src/router.js. */
function pickEmployee(body, text) {
  const asked = (body || {}).employee;
  if (asked) return { employee: asked, auto: false, why: null, name: null };
  const r = router.route(text);
  if (!r.employee) return { employee: null, auto: false, why: r.why, name: null };
  const def = employees.getEmployees().find((e) => e.id === r.employee);
  return { employee: r.employee, auto: true, why: r.why, name: def ? def.name : r.employee };
}

// The models a customer may choose between, and which one is the default.
app.get("/api/models", (_req, res) => res.json({
  models: aiModels.list(require("./src/credits/charge").planFor()),
  efforts: aiModels.listEfforts(),
  live: engine.mode() === "live",
}));

app.post("/api/chat", async (req, res) => {
  const { message } = req.body || {};
  if (!message || !String(message).trim()) return res.status(400).json({ error: "Message is empty." });
  try {
    const thread = threadFor(req);
    const session = getSession(req.user.accountId, thread);
    const text = String(message).slice(0, 4000);
    const picked = pickEmployee(req.body, text);
    const out = await engine.respond(session, text, picked.employee, null,
      (req.body || {}).model, (req.body || {}).effort, (req.body || {}).attachments);
    keepTurn(thread, session, text, out);
    res.json({
      reply: out.reply, actions: out.actions, steps: out.steps || [],
      mode: engine.mode(), routed: picked,
    });
  } catch (e) {
    console.error("chat error:", e.message);
    res.status(500).json({ error: "The bot hit a snag — try that again." });
  }
});

// Who a reply passes the work to, if anyone. Only clear hand-offs count —
// "for Sage", "to Sage", "Sage can/will/should", "Sage's department" — so a
// passing mention ("Sage posted that yesterday") doesn't pull them in.
function handoffTarget(reply, candidates) {
  const text = String(reply || "");
  for (const e of candidates) {
    const n = e.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b(?:for|to|over to|ask|get|grab|loop in)\\s+${n}\\b|\\b${n}(?:'s| can| will| should| is better| handles)\\b`, "i");
    if (re.test(text)) return e;
  }
  return null;
}

// Group video call. One shared "call" thread, so everyone on the call hears
// everything that's been said. Who answers: the teammate you named, else the
// one the router would pick (if they're on the call), else whoever spoke last,
// else Darcy if invited, else the first person invited.
app.post("/api/call/turn", async (req, res) => {
  const b = req.body || {};
  const text = String(b.message || "").trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: "Say something first." });
  const all = employees.getEmployees();
  const invited = (Array.isArray(b.invited) ? b.invited : []).filter((id) => all.some((e) => e.id === id));
  if (!invited.length) return res.status(400).json({ error: "Invite at least one teammate to the call." });
  let who = invited.includes(b.to) ? b.to : null;
  if (!who) {
    const low = text.toLowerCase();
    const named = all.find((e) => invited.includes(e.id) && new RegExp("\\b" + e.name.toLowerCase() + "\\b").test(low));
    if (named) who = named.id;
  }
  if (!who) {
    const r = router.route(text);
    if (r.employee && invited.includes(r.employee)) who = r.employee;
  }
  if (!who) who = invited.includes(b.last) ? b.last : (invited.includes("manager") ? "manager" : invited[0]);
  try {
    const session = getSession(req.user.accountId, "call");
    session.voice = true;
    // calls are short spoken replies: the light model at low effort is plenty
    const out = await engine.respond(session, text, who, null, aiModels.LIGHT_ID, "low");
    keepTurn("call", session, text, out);
    const def = all.find((e) => e.id === who);
    const turns = [{ employee: who, name: def ? def.name : who, reply: out.reply, actions: out.actions || [] }];

    // Hand-off: "that one's for Sage", "over to Sage", "Sage can take that".
    // If the teammate named is on the call, they pick it up straight away.
    const other = handoffTarget(out.reply, all.filter((e) => invited.includes(e.id) && e.id !== who));
    if (other) {
      const note = `${def ? def.name : "Your teammate"} just handed this to you on the call. The owner asked: "${text}"`;
      const out2 = await engine.respond(session, note, other.id, null, aiModels.LIGHT_ID, "low");
      keepTurn("call", session, note, out2);
      turns.push({ employee: other.id, name: other.name, reply: out2.reply, actions: out2.actions || [], handedBy: who });
    }
    const lastTurn = turns[turns.length - 1];
    res.json(Object.assign({}, lastTurn, { turns }));
  } catch (e) {
    console.error("call error:", e.message);
    res.status(500).json({ error: "Lost them for a second — say that again." });
  }
});

// Same work as /api/chat, but the thinking is reported while it happens rather
// than summarised once it's over. Server-sent events over a POST, so the chat
// can show real progress during the wait instead of a spinner.
app.post("/api/chat/stream", async (req, res) => {
  const { message } = req.body || {};
  if (!message || !String(message).trim()) return res.status(400).json({ error: "Message is empty." });

  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // don't let a proxy sit on the chunks
  });
  const send = (obj) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(obj)}\n\n`);
  };

  // If the user closes the tab mid-turn, stop writing — the work itself still
  // finishes, so nothing is left half-done in the datastore.
  // Listen on the RESPONSE, not the request: for a POST, `req` emits "close"
  // as soon as the body has been read, which would mute every event.
  let gone = false;
  res.on("close", () => { gone = true; });

  try {
    const thread = threadFor(req);
    const session = getSession(req.user.accountId, thread);
    // The website's little chat box: short, plain replies (see SITE_NOTE)
    session.site = (req.body || {}).surface === "site";
    const text = String(message).slice(0, 4000);
    // Who takes this turn. An explicit choice from the @ menu always wins;
    // otherwise the router decides, and says so before any work starts.
    const picked = pickEmployee(req.body, text);
    if (picked.auto) send({ phase: "routed", employee: picked.employee, name: picked.name, why: picked.why });
    const out = await engine.respond(
      session,
      text,
      picked.employee,
      (ev) => { if (!gone) send(ev); },
      (req.body || {}).model,
      (req.body || {}).effort,
      (req.body || {}).attachments
    );
    if (session.site && out.reply) out.reply = require("./src/brief").brief(out.reply);
    keepTurn(thread, session, text, out);
    send({ phase: "done", reply: out.reply, actions: out.actions, steps: out.steps || [], mode: engine.mode() });
  } catch (e) {
    console.error("chat stream error:", e.message);
    send({ phase: "error", error: "The bot hit a snag — try that again." });
  }
  if (!res.writableEnded) res.end();
});

// The assistant starts a fresh conversation each time it's opened; each one
// is its own thread ("a-…"), listed here so an old chat can be reopened.
function noteThread(thread, message) {
  if (!/^a-/.test(thread)) return;
  const list = store.getCol("chat-index", []).filter((t) => t.thread !== thread);
  const prev = store.getCol("chat-index", []).find((t) => t.thread === thread);
  const title = (prev && prev.title) || String(message || "").replace(/\n\n\(I'm on that page now[\s\S]*$/, "").replace(/\s+/g, " ").trim().slice(0, 60) || "Chat";
  list.unshift({ thread, title, updatedAt: new Date().toISOString() });
  store.saveCol("chat-index", list.slice(0, 50));
}
app.get("/api/chat/threads", (req, res) => {
  const list = store.getCol("chat-index", []).slice();
  // the single thread the assistant used before chats were split up
  const legacy = chatlog.transcript("assistant");
  if (legacy.length) {
    const first = legacy.find((m) => m.role === "user");
    list.push({ thread: "assistant", title: first ? String(first.text).slice(0, 60) : "Earlier chat", updatedAt: null });
  }
  res.json({ ok: true, threads: list });
});

// The conversation so far, so a reloaded page draws the thread back instead
// of greeting the owner as a stranger.
// ---- teammates message you first (src/nudges.js) ----
// Writes an unprompted message into a teammate's chat. The model's history
// gets a stand-in user turn first, so the conversation still alternates and
// the teammate knows what it said when you reply.
function postFirst(accountId, employee, text, context) {
  const session = getSession(accountId, employee);
  session.history.push({ role: "user", content: "[Automatic check-in: you are messaging the owner first. They haven't said anything yet."
    + (context ? " What you're messaging about:\n" + context : "") + "]" });
  session.history.push({ role: "assistant", content: text });
  session.transcript = session.transcript || [];
  session.transcript.push({ role: "bot", text, first: true, at: new Date().toISOString() });
  chatlog.save(employee, session);
}
app.get("/api/nudges", (req, res) => {
  try {
    const fresh = nudges.run((emp, text, ctx) => postFirst(req.user.accountId, emp, text, ctx))
      .map(({ context, ...n }) => n);
    res.json({ ok: true, fresh, unread: nudges.unread() });
  } catch (e) {
    console.error("nudges:", e.message);
    res.json({ ok: true, fresh: [], unread: [] });
  }
});
// Help (Dec 12): "Contact us" from the Help popup emails the HarperLinks team.
const helpSent = new Map();
app.post("/api/help/contact", async (req, res) => {
  const b = req.body || {};
  const kind = ["question", "problem", "idea", "billing"].includes(b.kind) ? b.kind : "question";
  const message = String(b.message || "").trim().slice(0, 4000);
  if (message.length < 5) return res.status(400).json({ error: "Tell us a little more, so we can help." });
  const who = (req.user && req.user.email) || "unknown";
  const last = helpSent.get(who) || 0;
  if (Date.now() - last < 30 * 1000) return res.status(429).json({ error: "Got it already. Give us a moment before sending another." });
  helpSent.set(who, Date.now());
  const name = (req.user && req.user.name) || who;
  const text = [`From: ${name} <${who}>`, `Account: ${tenant.current() || "?"}`, `Type: ${kind}`, `Page: ${String(b.page || "").slice(0, 80)}`, "", message].join("\n");
  try { await notify.sendToTeam(`Help request (${kind}) from ${name}`, text); }
  catch (e) { console.warn("[help] email failed:", e.message); }
  try { store.logActivity("help", `${name} asked for help (${kind})`); } catch { /* fine */ }
  res.json({ ok: true });
});

app.post("/api/nudges/read", (req, res) => {
  nudges.markRead(String((req.body || {}).employee || "") || null);
  res.json({ ok: true, unread: nudges.unread() });
});

app.get("/api/chat/history", (req, res) => {
  const thread = String(req.query.thread || req.query.employee || "main")
    .toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || "main";
  res.json({ ok: true, thread, transcript: chatlog.transcript(thread) });
});

// Start fresh — clears both the model's history and what's drawn on screen.
// Deliberately does NOT touch memory: forgetting the chat is not the same as
// forgetting the business, and conflating them would lose real facts.
app.post("/api/chat/clear", (req, res) => {
  const thread = threadFor(req);
  chatlog.clear(thread);
  sessions.delete(req.user.accountId + ":" + thread);
  res.json({ ok: true, thread });
});

app.post("/api/reset", (req, res) => {
  const thread = threadFor(req);
  chatlog.clear(thread);
  sessions.delete(req.user.accountId + ":" + thread);
  res.json({ ok: true });
});

// ---- memory -----------------------------------------------------------------
// Everything the AI has saved, visible and deletable by the owner. A memory
// the owner can't see is a memory they can't correct.
/* Riley's website chats, owner side. */
app.get("/api/webchats", (_req, res) => res.json({ ok: true, items: webchat.list(), account: _req.user.accountId }));
app.get("/api/chat-look", (_req, res) => res.json(webchat.getLook()));
app.put("/api/chat-look", (req, res) => res.json(webchat.setLook(req.body || {})));
app.post("/api/chat-look/ai", async (_req, res) => {
  try { res.json(await webchat.aiLook()); } catch (e) { res.status(500).json({ error: "Couldn't redesign it right now." }); }
});
app.post("/api/chat-look/generate", express.json({ limit: "1.5mb" }), async (req, res) => {
  try { res.json(await webchat.generateLook(req.body || {})); }
  catch (e) { console.error("chat-look generate:", e.message); res.status(e.status || 500).json({ error: e.status ? e.message : "Couldn't generate one right now — try again." }); }
});
app.get("/api/webchats/:id", (req, res) => {
  const c = webchat.get(req.params.id);
  if (!c) return res.status(404).json({ error: "Not found." });
  res.json(c);
});
app.post("/api/webchats/:id/reply", (req, res) => {
  try { res.json(webchat.ownerReply(req.params.id, (req.body || {}).text)); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
app.post("/api/webchats/:id/done", (req, res) => {
  try { res.json(webchat.setDone(req.params.id, (req.body || {}).done !== false)); }
  catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});

/* Saved hour templates — the owner's own presets for the Hours grid. */
app.get("/api/hour-templates", (_req, res) => {
  res.json({ ok: true, items: store.getCol("hourTemplates", []) });
});
app.post("/api/hour-templates", (req, res) => {
  const { name, schedule } = req.body || {};
  const nm = String(name || "").trim().slice(0, 40);
  if (!nm) return res.status(400).json({ error: "Give the template a name." });
  if (!schedule || typeof schedule !== "object" || typeof schedule.days !== "object") return res.status(400).json({ error: "That template has no hours in it." });
  const days = {};
  for (const d of ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]) {
    const spans = Array.isArray(schedule.days[d]) ? schedule.days[d] : [];
    const ok = spans.filter((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[1] <= 24 && p[0] < p[1]);
    if (ok.length) days[d] = ok;
  }
  const items = store.getCol("hourTemplates", []).filter((t) => t.name.toLowerCase() !== nm.toLowerCase());
  const t = { id: store.newId("ht"), name: nm, schedule: { days }, createdAt: new Date().toISOString() };
  items.push(t);
  store.saveCol("hourTemplates", items.slice(-20));
  res.json({ ok: true, item: t });
});
app.delete("/api/hour-templates/:id", (req, res) => {
  const items = store.getCol("hourTemplates", []);
  const next = items.filter((t) => t.id !== req.params.id);
  if (next.length === items.length) return res.status(404).json({ error: "Not found." });
  store.saveCol("hourTemplates", next);
  res.json({ ok: true });
});

app.get("/api/memory", (_req, res) => {
  res.json({ ok: true, items: memory.all(), max: memory.MAX });
});

app.post("/api/memory", (req, res) => {
  const { fact, category } = req.body || {};
  const out = memory.remember(fact, { category, employee: "owner", pinned: true });
  if (!out.saved) return res.status(400).json({ error: out.reason || "Couldn't save that." });
  res.json({ ok: true, record: out.record, duplicate: !!out.duplicate });
});

app.delete("/api/memory/:id", (req, res) => {
  const out = memory.forget(req.params.id);
  if (!out.removed) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true, removed: out.removed });
});

app.patch("/api/memory/:id", (req, res) => {
  const b = req.body || {};
  if (typeof b.text === "string") {
    const out = memory.edit(req.params.id, b.text);
    if (!out.ok) return res.status(out.missing ? 404 : 400).json({ error: out.reason });
    if (b.pinned === undefined) return res.json({ ok: true, record: out.record });
  }
  const m = memory.pin(req.params.id, !!b.pinned);
  if (!m) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true, record: m });
});

// Teach your AI: whatever the owner gave (typed, spoken, pasted code, photos,
// PDFs) turned into short notes they check before anything is saved.
app.post("/api/memory/draft", async (req, res) => {
  const b = req.body || {};
  const text = String(b.text || "").trim().slice(0, 12000);
  const ids = Array.isArray(b.attachments) ? b.attachments.slice(0, uploads.MAX_PER_MESSAGE) : [];
  if (!text && !ids.length) return res.status(400).json({ error: "Type, say or attach something first." });
  const clean = (arr) => (Array.isArray(arr) ? arr : [])
    .map((n) => ({
      text: String((n && n.text) || n || "").replace(/\s+/g, " ").trim().slice(0, memory.MAX_LEN),
      category: memory.CATEGORIES.includes(n && n.category) ? n.category : "other",
    }))
    .filter((n) => n.text.length >= 3).slice(0, 12);
  // No AI key (local demo): split what they typed into sentences, honestly.
  if (!process.env.ANTHROPIC_API_KEY) {
    const parts = text.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter((x) => x.length >= 3);
    return res.json({ ok: true, notes: clean(parts.length ? parts : [text]), ai: false });
  }
  try {
    const Anthropic = require("@anthropic-ai/sdk");
    const client = new Anthropic();
    const models = require("./src/models");
    const content = uploads.blocksFor(ids).concat([{ type: "text", text: text || "(See the attached file.)" }]);
    const resp = await client.messages.create({
      model: models.DEFAULT_ID, max_tokens: 1200,
      system: `A small-business owner is teaching their AI staff something. Turn what they gave you (their words, a voice transcript, pasted code or text, photos or documents) into short standalone notes the staff should remember. Each note: one clear fact or rule, written plainly in the owner's voice ("We never discount", "Ring Dave for plumbing jobs"), at most ${memory.MAX_LEN} characters. Skip filler and anything not worth remembering. Never invent facts. Reply with JSON only, no prose or code fences: {"notes":[{"text":"","category":"preference|business|person|rule|goal|other"}]}`,
      messages: [{ role: "user", content }],
    });
    try { require("./src/budget").record("claude.message", 1, "teaching the team"); } catch { /* fine */ }
    const raw = resp.content.filter((x) => x.type === "text").map((x) => x.text).join("").trim();
    let j = null;
    try { j = JSON.parse(raw.replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "").trim()); } catch { /* below */ }
    const notes = clean(j && j.notes);
    if (!notes.length) return res.json({ ok: true, notes: text ? clean([text]) : [], ai: true, empty: true });
    res.json({ ok: true, notes, ai: true });
  } catch (e) {
    res.status(502).json({ error: "Couldn't read that just now. Try again in a moment." });
  }
});

// ---- profile / knowledge ------------------------------------------------------

// Reading a whole site takes a minute, so this answers straight away and the
// dashboard watches /api/scan. Holding the request open just means a spinner
// that can't say anything useful — and a gateway timeout on a slow site.
app.post("/api/ingest", async (req, res) => {
  const url = (req.body || {}).url;
  const accountId = tenant.current();
  const scan = ingest.getScan();
  if (scan.status === "crawling" || scan.status === "thinking") {
    return res.status(409).json({ ok: false, error: "A scan is already running." });
  }
  if ((req.body || {}).wait) {
    try { return res.json({ ok: true, profile: await ingestWebsite(url) }); }
    catch (e) { return res.status(400).json({ ok: false, error: e.message }); }
  }
  res.json({ ok: true, started: true });
  tenant.run(accountId, () => {
    ingestWebsite(url)
      .then((profile) => planner.onboard(profile).catch((e) => console.error("auto-plan:", e.message)))
      .catch((e) => console.error("ingest:", e.message));
  });
});

// What the scan is doing right now — polled by the dashboard while it runs.
app.get("/api/scan", (_req, res) => res.json({ scan: ingest.getScan(), plan: planner.getPlan() }));

// Plan (or re-plan) a month of content on demand, without re-reading the site.
app.post("/api/plan", (req, res) => {
  const profile = store.getProfile();
  if (!profile.configured) return res.status(400).json({ error: "Read the business's website first." });
  const accountId = tenant.current();
  res.json({ ok: true, started: true });
  tenant.run(accountId, () => {
    planner.onboard(profile, { count: Number((req.body || {}).count) || undefined })
      .catch((e) => console.error("plan:", e.message));
  });
});

// ---- layout: the owner's own arrangement -------------------------------------
// ---- credits -----------------------------------------------------------------
// Everything the credit bar needs in one call, so the bar can sit on every
// page without making the dashboard chatty.
app.get("/api/credits", (req, res) => {
  const ledger = require("./src/credits/ledger");
  const catalog = require("./src/credits/catalog");
  const planId = req.user.plan || catalog.DEFAULT_PLAN;
  const s = ledger.summary(planId);

  // Projected run-out: balance ÷ average daily spend over the last 7 days.
  // Hidden when there isn't enough history to mean anything, or when the
  // projection lands past the reset date — a guess dressed as a date is worse
  // than no date.
  const since = new Date(Date.now() - 7 * 864e5);
  const recent = ledger.history({ limit: 2000, since: since.toISOString() })
    .filter((e) => e.delta < 0 && (e.type === "usage" || e.type === "reserve"));
  const days = new Set(recent.map((e) => e.created_at.slice(0, 10))).size;
  let runOut = null;
  if (days >= 3 && s.balance > 0) {
    const perDay = recent.reduce((a, e) => a + -e.delta, 0) / days;
    if (perDay > 0) {
      const d = new Date(Date.now() + (s.balance / perDay) * 864e5);
      if (!s.resetsAt || d < new Date(s.resetsAt)) runOut = d.toISOString();
    }
  }

  res.json({
    ok: true,
    enforcing: catalog.FLAGS.enforceCredits,
    plan: catalog.plan(planId),
    balance: s.balance,
    allowance: s.allowance,
    used: s.used,
    percentUsed: s.percentUsed,
    resetsAt: s.resetsAt,
    byEmployee: s.byEmployee,
    overdraft: s.overdraft,
    runOutAt: runOut,
    topups: Object.values(catalog.TOPUP_PACKS).map((t) => Object.assign({}, t,
      { yourPrice: catalog.topupPriceAUD(t.id, planId) })),
  });
});

/* ---- buying credits ------------------------------------------------------
   The /api/credits route already tells the page what a top-up costs this
   plan. These two let somebody actually buy one, which nothing did before. */

// Everything buyable, priced for the signed-in plan.
app.get("/api/billing/catalog", (req, res) => {
  const billing = require("./src/billing");
  const catalog = require("./src/credits/catalog");
  res.json(Object.assign({ ok: true }, billing.catalogFor(req.user.plan || catalog.DEFAULT_PLAN)));
});

// Hand back a Stripe Checkout URL for one purchase.
app.post("/api/billing/checkout", async (req, res) => {
  const billing = require("./src/billing");
  const { kind, packId } = req.body || {};
  const origin = process.env.PUBLIC_BASE_URL
    || `${req.protocol}://${req.get("host")}`;
  const out = await billing.checkout({ kind, packId, user: req.user, origin });
  // A refusal is a 400 with the reason in it, so the page can say what went
  // wrong instead of "something went wrong".
  res.status(out.ok ? 200 : 400).json(out);
});

// The ledger itself, for the usage history page.
app.get("/api/credits/history", (req, res) => {
  const ledger = require("./src/credits/ledger");
  res.json({
    ok: true,
    entries: ledger.history({
      limit: Math.min(500, Number(req.query.limit) || 200),
      type: req.query.type || undefined,
      employee: req.query.employee || undefined,
    }),
  });
});

// A quote before anything expensive, for the confirm dialog.
app.get("/api/credits/preview", (req, res) => {
  const charge = require("./src/credits/charge");
  const p = charge.preview(String(req.query.action || ""), {
    planId: req.user.plan, units: Number(req.query.units) || undefined,
  });
  res.json({ ok: true, preview: p });
});

// The owner's own settings: auto top-up and per-employee ceilings.
app.get("/api/credits/settings", (_req, res) => {
  res.json({ ok: true, settings: store.getCol("credit-settings", {
    autoTopup: { on: false, thresholdPercent: 20, pack: "small", monthlyCapAUD: 60 },
    employeeLimits: {},
  }) });
});
app.put("/api/credits/settings", (req, res) => {
  const body = req.body || {};
  const cur = store.getCol("credit-settings", {});
  const at = Object.assign({ on: false, thresholdPercent: 20, pack: "small", monthlyCapAUD: 60 },
    cur.autoTopup, body.autoTopup || {});
  at.on = !!at.on;
  at.thresholdPercent = Math.min(90, Math.max(5, Number(at.thresholdPercent) || 20));
  at.monthlyCapAUD = Math.max(0, Number(at.monthlyCapAUD) || 0);
  const limits = {};
  Object.entries(body.employeeLimits || cur.employeeLimits || {}).forEach(([k, v]) => {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) limits[String(k).slice(0, 20)] = Math.round(n);
  });
  const next = { autoTopup: at, employeeLimits: limits };
  store.saveCol("credit-settings", next);
  res.json({ ok: true, settings: next });
});

// ---- setup checklist ---------------------------------------------------------
// Every step's "done" is read from real account state, never from a flag we
// set when someone clicked something. A step can't be ticked by pretending.
app.get("/api/setup", (req, res) => {
  const profile = store.getProfile();
  const kb = store.getKnowledge();
  const link = ghl.linkedPlatforms();
  const posts = store.getPosts();
  const site = store.getCol("website", {});
  const state = store.getCol("setup-state", {});

  const steps = [
    {
      id: "website",
      title: "Point us at your website",
      body: "Paste your address and your AI team reads it — what you sell, how you talk, who you serve.",
      done: !!profile.configured,
      detail: profile.configured ? `Learned ${profile.name}` : null,
      cta: "Add my website", page: "website",
    },
    {
      id: "knowledge",
      title: "Check what they learned",
      body: "The scan fills most of this in. Fix anything that's off and add your prices.",
      done: !!(kb.description && (kb.services || []).length),
      detail: kb.updatedAt ? "Last edited " + kb.updatedAt.slice(0, 10) : null,
      cta: "Open Settings", page: "settings",
    },
    {
      id: "connect",
      title: "Connect where you post",
      body: "Sign in to Instagram or Facebook and tap Authorise. Until then, posts are written and scheduled but held back.",
      done: link.platforms.length > 0,
      detail: link.platforms.length ? "Live on " + link.platforms.join(", ") : null,
      cta: "Connect an account", page: "integrations",
    },
    {
      id: "content",
      title: "Approve your first posts",
      body: "Your team plans a month of content. Have a read and change anything you don't like.",
      done: posts.some((p) => p.status === "scheduled" || p.status === "published"),
      detail: (() => {
        const n = posts.filter((p) => p.status === "scheduled").length;
        return n ? n + " scheduled" : null;
      })(),
      cta: "See the calendar", page: "social",
    },
  ];

  // No website of their own? Then "point us at your website" becomes "we'll
  // build you one", and the step is satisfied by a published HarperLinks site.
  if (state.noWebsite) {
    steps[0] = Object.assign(steps[0], {
      title: "Get a website built",
      body: "You told us you haven't got one. Your AI website builder can write and publish you a one-page site.",
      done: !!(site.publishedAt || profile.configured),
      detail: site.publishedAt ? "Published" : null,
      cta: "Build my site",
    });
  }

  const done = steps.filter((s) => s.done).length;
  res.json({
    ok: true,
    // the HarperLinks team isn't onboarding itself
    applies: req.user.role !== "admin",
    steps,
    done,
    total: steps.length,
    complete: done === steps.length,
    dismissed: !!state.dismissed,
    noWebsite: !!state.noWebsite,
  });
});

// Only two things the customer can actually set: "I haven't got a website"
// and "stop showing me this".
app.post("/api/setup", (req, res) => {
  const state = store.getCol("setup-state", {});
  const body = req.body || {};
  if (body.noWebsite !== undefined) state.noWebsite = !!body.noWebsite;
  if (body.dismissed !== undefined) state.dismissed = !!body.dismissed;
  store.saveCol("setup-state", state);
  res.json({ ok: true, state });
});

app.get("/api/profile", (_req, res) => res.json(store.getProfile()));

// The Brand Profile page edits these. Until now the profile could only be
// written by the website ingest, so anything it got wrong was stuck — and
// Sage writes from this, so a wrong tone or audience poisons every post.
//
// Allowlisted on purpose: the profile also carries ingest bookkeeping
// (sourceUrl, ingestedAt, pagesRead, photos) that the form has no business
// overwriting, and `configured` decides whether onboarding is complete.
const LIST_PROFILE_FIELDS = new Set(["services", "keywords"]);
const PROFILE_FIELDS = ["name", "businessType", "tagline", "services", "audience",
  "tone", "location", "keywords",
  // Contact details the AI quotes and the website uses.
  "email", "phone", "address",
  // The timezone is the important one. The app had none anywhere, so every
  // "9am" meant 9am wherever the Node process runs — Railway, not Perth.
  // Opening hours, booking rules and reminders are meaningless without it,
  // so it lives here once and they read it.
  "timezone"];
app.put("/api/profile", (req, res) => {
  const body = req.body || {};
  const profile = store.getProfile() || {};
  for (const f of PROFILE_FIELDS) {
    if (!(f in body)) continue;
    let v = body[f];
    // services and keywords are lists everywhere they're read (the AI's
    // prompt joins them). Saved as one string, every chat for the account
    // crashed — so a comma-separated string becomes the list it means.
    if (LIST_PROFILE_FIELDS.has(f) && !Array.isArray(v)) v = String(v == null ? "" : v).split(",");
    profile[f] = Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : String(v == null ? "" : v).trim();
  }
  // Filling this in by hand counts as teaching the team the business — the
  // onboarding step checks `configured`, and it would be odd to complete the
  // form and still be told to do it.
  if (profile.name) profile.configured = true;
  store.saveProfile(profile);
  store.logActivity("knowledge", "Brand profile updated");
  res.json(profile);
});

app.get("/api/knowledge", (_req, res) => res.json(store.getKnowledge()));
app.put("/api/knowledge", (req, res) => {
  const kb = Object.assign(store.getKnowledge(), req.body || {});
  store.saveKnowledge(kb);
  store.logActivity("knowledge", "Business knowledge base updated");
  events.emit("website.ingested", { summary: "knowledge base updated" });
  res.json(kb);
});

// ---- posts --------------------------------------------------------------------

app.get("/api/posts", (req, res) => {
  let posts = store.getPosts();
  if (req.query.status) posts = posts.filter((p) => p.status === req.query.status);
  res.json(posts);
});

app.post("/api/posts", (req, res) => {
  const { platform, content, hashtags, scheduledFor } = req.body || {};
  if (!platform || !content) return res.status(400).json({ error: "platform and content are required." });
  const posts = store.getPosts();
  let scheduledAt = null;
  if (scheduledFor) {
    const when = resolveWhen(scheduledFor, new Date());
    if (!when || when <= new Date()) return res.status(400).json({ error: `Couldn't use the time "${scheduledFor}".` });
    scheduledAt = when.toISOString();
  }
  const record = {
    id: store.newPostId(),
    platform,
    content: String(content).trim(),
    hashtags: Array.isArray(hashtags) ? hashtags : [],
    status: scheduledAt ? "scheduled" : "draft",
    scheduledAt,
    createdAt: new Date().toISOString(),
    publishedAt: null,
    simulated: true,
    createdBy: "manual",
  };
  posts.push(record);
  store.savePosts(posts);
  store.logActivity(scheduledAt ? "scheduled" : "created", `${scheduledAt ? "Scheduled" : "Drafted"} a ${platform} post (manual)`, record.id);
  res.json(record);
});

app.patch("/api/posts/:id", (req, res) => {
  const posts = store.getPosts();
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found." });
  const { content, hashtags, scheduledFor, scheduledAt, status, platform, kind, engagement } = req.body || {};
  if (content) post.content = String(content).trim();
  if (Array.isArray(hashtags)) post.hashtags = hashtags.map((h) => String(h).replace(/^#/, "").trim()).filter(Boolean).slice(0, 8);
  if (platform && ["instagram", "facebook", "linkedin", "tiktok", "youtube"].includes(platform)) post.platform = platform;
  if (kind) post.kind = String(kind).slice(0, 30);
  if (scheduledFor || scheduledAt) {
    // scheduledAt comes from the editor's date picker (exact ISO);
    // scheduledFor is natural language from chat ("tomorrow 9am").
    const when = scheduledAt ? new Date(scheduledAt) : resolveWhen(scheduledFor, new Date());
    if (!when || isNaN(when) || when <= new Date()) {
      return res.status(400).json({ error: `That time needs to be in the future.` });
    }
    post.scheduledAt = when.toISOString();
    post.status = "scheduled";
  }
  if (status === "cancelled" || status === "draft") {
    post.status = status;
    if (status === "draft") post.scheduledAt = null;   // "unschedule" means it
  }
  // Real numbers only — this is what the learning loop feeds on.
  if (engagement && typeof engagement === "object") {
    const clean = {};
    ["likes", "comments", "shares", "clicks", "reach"].forEach((k) => {
      const n = Number(engagement[k]);
      if (Number.isFinite(n) && n >= 0) clean[k] = Math.round(n);
    });
    if (Object.keys(clean).length) post.engagement = Object.assign(post.engagement || {}, clean);
  }
  store.savePosts(posts);
  res.json(post);
});

app.delete("/api/posts/:id", (req, res) => {
  const posts = store.getPosts();
  const idx = posts.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Post not found." });
  const [removed] = posts.splice(idx, 1);
  store.savePosts(posts);
  store.logActivity("deleted", `Deleted a ${removed.platform} post`, removed.id);
  res.json({ ok: true });
});

// ---- social creator (src/studio.js) ------------------------------------------
const studio = require("./src/studio");
function studioRoute(fn) {
  return async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) {
      if (e.needsCredits) return res.status(402).json({ error: e.message, needsCredits: true });
      res.status(e.status || 500).json({ error: e.status ? e.message : `Something went wrong making that: ${e.message}` });
    }
  };
}
app.get("/api/studio/settings", (_req, res) => res.json(Object.assign({}, studio.settings(), { estimate: studio.estimate() })));
app.patch("/api/studio/settings", (req, res) => res.json(studio.saveSettings(req.body || {})));
app.get("/api/studio/:id", studioRoute((req) => studio.get(req.params.id)));
app.post("/api/studio/create", studioRoute((req) => studio.create(req.body || {})));
app.post("/api/studio/:id/revise", studioRoute((req) => studio.revise(req.params.id, (req.body || {}).instruction)));
app.post("/api/studio/:id/plan", studioRoute((req) => studio.changePlan(req.params.id, (req.body || {}).instruction)));
app.post("/api/studio/:id/approve", studioRoute((req) => studio.approve(req.params.id)));
app.post("/api/studio/:id/edit", studioRoute((req) => studio.edit(req.params.id, req.body || {})));
app.post("/api/studio/:id/undo", studioRoute((req) => studio.undo(req.params.id)));
app.post("/api/studio/:id/more", studioRoute((req) => studio.more(req.params.id, req.body || {})));
app.post("/api/studio/:id/discard", studioRoute((req) => studio.discard(req.params.id)));
app.post("/api/studio/publish", studioRoute((req) => studio.publish(req.body || {})));

// Songs for Sage's videos: built-in (no copyright) plus the owner's own uploads.
const music = require("./src/music");
app.get("/api/music", (_req, res) => res.json(music.list()));
app.post("/api/music",
  express.raw({ type: ["audio/*", "application/octet-stream"], limit: music.MAX_BYTES }),
  studioRoute((req) => music.add(req.body, req.query.name, req.query.rights === "1")));
app.delete("/api/music/:id", studioRoute((req) => music.remove(req.params.id)));
app.get("/api/music/:id/play", (req, res) => {
  const got = music.play(req.params.id);
  if (!got) return res.status(404).json({ error: "No such song." });
  res.setHeader("Content-Type", got.type);
  res.setHeader("Cache-Control", "private, max-age=3600");
  if (got.buf) return res.send(got.buf);
  res.sendFile(got.path);
});

// ---- CRM / leads ----------------------------------------------------------------

const LEAD_STATUSES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"];

app.get("/api/leads", (_req, res) => res.json(store.getCol("leads")));

app.post("/api/leads", (req, res) => {
  const b = req.body || {};
  if (!b.name || !String(b.name).trim()) return res.status(400).json({ error: "Name is required." });
  const leads = store.getCol("leads");
  const record = {
    id: store.newId("lead"),
    name: String(b.name).trim(),
    phone: b.phone || "",
    email: b.email || "",
    interest: b.interest || "",
    source: b.source || "manual",
    status: LEAD_STATUSES.includes(b.status) ? b.status : "new",
    score: typeof b.score === "number" ? b.score : 50,
    tags: Array.isArray(b.tags) ? b.tags : [],
    notes: [],
    followUps: [],
    // The CRM needs these; the lead record never had them. All optional, so
    // every existing lead keeps working untouched.
    company: b.company ? String(b.company).trim() : "",
    value: typeof b.value === "number" && isFinite(b.value) ? Math.max(0, b.value) : null,
    assignedTo: b.assignedTo ? String(b.assignedTo).trim() : "",
    // A stage trail. Status used to be overwritten in place with no record,
    // so "how long has this sat in Proposal" was unanswerable.
    history: [{ at: new Date().toISOString(), to: LEAD_STATUSES.includes(b.status) ? b.status : "new", by: "you" }],
    createdAt: new Date().toISOString(),
  };
  leads.push(record);
  store.saveCol("leads", leads);
  store.logActivity("lead", `New lead captured: ${record.name}`, record.id);
  events.emit("lead.created", { leadId: record.id, summary: record.interest || record.name });
  res.json(record);
});

app.patch("/api/leads/:id", (req, res) => {
  const leads = store.getCol("leads");
  const lead = leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  const b = req.body || {};
  ["name", "phone", "email", "interest", "source"].forEach((k) => { if (b[k] !== undefined) lead[k] = b[k]; });
  if (typeof b.score === "number") lead.score = Math.max(0, Math.min(100, b.score));
  if (Array.isArray(b.tags)) lead.tags = b.tags;
  // Dec 12: archive hides a contact (junk, tests) without deleting it
  if (typeof b.archived === "boolean" && b.archived !== !!lead.archived) {
    lead.archived = b.archived;
    lead.archivedAt = b.archived ? new Date().toISOString() : null;
    store.logActivity("lead", `${lead.name} ${b.archived ? "archived" : "restored"}`, lead.id);
  }
  if (typeof b.company === "string") lead.company = b.company.trim();
  if (typeof b.assignedTo === "string") lead.assignedTo = b.assignedTo.trim();
  if ("value" in b) {
    const v = Number(b.value);
    lead.value = b.value === null || b.value === "" || !isFinite(v) ? null : Math.max(0, v);
  }
  for (const f of ["name", "email", "phone", "interest"]) {
    if (typeof b[f] === "string" && b[f].trim()) lead[f] = b[f].trim();
  }
  if (b.status && LEAD_STATUSES.includes(b.status) && b.status !== lead.status) {
    // record the move before overwriting, so the timeline can show how long
    // it sat in the previous stage
    lead.history = (lead.history || []).concat([
      { at: new Date().toISOString(), from: lead.status, to: b.status, by: "you" },
    ]);
    lead.status = b.status;
    store.logActivity("lead", `${lead.name} moved to ${b.status}`, lead.id);
    if (b.status === "won") events.emit("lead.won", { leadId: lead.id, summary: lead.name });
  }
  if (b.note) {
    lead.notes = lead.notes || [];
    lead.notes.push({ at: new Date().toISOString(), text: String(b.note), by: "you" });
  }
  if (b.followUpDone) {
    (lead.followUps || []).forEach((f) => {
      if (f.id !== b.followUpDone) return;
      f.done = true;
      // There was no completedAt, so "follow-ups completed this week" could
      // never be answered. Stamping it makes that a real question.
      f.completedAt = new Date().toISOString();
    });
    store.logActivity("lead", `Follow-up completed for ${lead.name}`, lead.id);
    events.emit("followup.completed", { leadId: lead.id, summary: lead.name });
  }
  store.saveCol("leads", leads);
  res.json(lead);
});

// ---- follow-ups ---------------------------------------------------------
// These lived only inside the workflow engine: a follow-up could be created
// by an automation but never by a person, never rescheduled and never
// deleted. Businesses lose customers to forgotten follow-ups, so the CRM
// needs to own them properly.
const FU_PRIORITIES = ["low", "medium", "high", "urgent"];

app.post("/api/leads/:id/followups", (req, res) => {
  const b = req.body || {};
  const leads = store.getCol("leads");
  const lead = leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  const due = new Date(b.due);
  if (!b.due || isNaN(due)) return res.status(400).json({ error: "A due date is required." });
  const fu = {
    id: store.newId("fu"),
    note: String(b.note || "Follow up").trim(),
    due: due.toISOString(),
    priority: FU_PRIORITIES.includes(b.priority) ? b.priority : "medium",
    assignedTo: b.assignedTo ? String(b.assignedTo).trim() : "",
    done: false,
    createdBy: "you",
    createdAt: new Date().toISOString(),
  };
  lead.followUps = (lead.followUps || []).concat([fu]);
  store.saveCol("leads", leads);
  store.logActivity("lead", `Follow-up set for ${lead.name}`, lead.id);
  res.json(fu);
});

app.patch("/api/leads/:id/followups/:fid", (req, res) => {
  const b = req.body || {};
  const leads = store.getCol("leads");
  const lead = leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  const fu = (lead.followUps || []).find((f) => f.id === req.params.fid);
  if (!fu) return res.status(404).json({ error: "Follow-up not found." });
  if (b.due) {
    const d = new Date(b.due);
    if (isNaN(d)) return res.status(400).json({ error: "That date doesn't look right." });
    fu.due = d.toISOString();
  }
  if (typeof b.note === "string" && b.note.trim()) fu.note = b.note.trim();
  if (FU_PRIORITIES.includes(b.priority)) fu.priority = b.priority;
  if (typeof b.done === "boolean") {
    fu.done = b.done;
    fu.completedAt = b.done ? new Date().toISOString() : null;
    if (b.done) events.emit("followup.completed", { leadId: lead.id, summary: lead.name });
  }
  store.saveCol("leads", leads);
  res.json(fu);
});

app.delete("/api/leads/:id/followups/:fid", (req, res) => {
  const leads = store.getCol("leads");
  const lead = leads.find((l) => l.id === req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found." });
  const before = (lead.followUps || []).length;
  lead.followUps = (lead.followUps || []).filter((f) => f.id !== req.params.fid);
  if (lead.followUps.length === before) return res.status(404).json({ error: "Follow-up not found." });
  store.saveCol("leads", leads);
  res.json({ ok: true });
});

app.delete("/api/leads/:id", (req, res) => {
  const leads = store.getCol("leads");
  const idx = leads.findIndex((l) => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Lead not found." });
  leads.splice(idx, 1);
  store.saveCol("leads", leads);
  res.json({ ok: true });
});

// ---- appointments ------------------------------------------------------------------

app.get("/api/appointments", (_req, res) => res.json(store.getCol("appointments")));

app.post("/api/appointments", async (req, res) => {
  let appts = store.getCol("appointments");
  const { record, error } = appointments.buildNew(
    appts, req.body || {}, new Date(), () => store.newId("appt")
  );
  // A clash is the caller asking for a slot that's taken, not a malformed
  // request — 409 so the UI can say "that time is gone" rather than "bad input".
  if (error) return res.status(/^Clashes with /.test(error) ? 409 : 400).json({ error });
  const busy = await calendarSync.clash(record.startsAt, record.durationMinutes);
  if (busy) return res.status(409).json({ error: `Clashes with something in your Google Calendar at ${formatWhen(busy.start)}.` });

  appts = store.getCol("appointments"); // re-read: the Google check was a wait
  appts.push(record);
  store.saveCol("appointments", appts);
  store.logActivity("appointment", `Appointment booked: ${record.customer_name} — ${record.service}, ${formatWhen(record.startsAt)}`, record.id);
  events.emit("appointment.booked", { appointmentId: record.id, summary: `${record.service} for ${record.customer_name}` });
  await calendarSync.push(record);
  res.json(record);
});

app.patch("/api/appointments/:id", async (req, res) => {
  const appts = store.getCol("appointments");
  const appt = appts.find((a) => a.id === req.params.id);
  if (!appt) return res.status(404).json({ error: "Appointment not found." });

  const before = { startsAt: appt.startsAt, service: appt.service, name: appt.customer_name };
  const { changes, error } = appointments.applyEdit(appt, appts, req.body || {}, new Date());
  if (error) return res.status(/^Clashes with /.test(error) ? 409 : 400).json({ error });
  if (!changes.length) return res.json(appt);
  // applyEdit only changed the copy in memory, so refusing here saves nothing.
  if (changes.includes("time") || changes.includes("duration")) {
    const busy = await calendarSync.clash(appt.startsAt, appt.durationMinutes, appt.gcalEventId);
    if (busy) return res.status(409).json({ error: `Clashes with something in your Google Calendar at ${formatWhen(busy.start)}.` });
  }

  // Save onto a fresh read in case the Google check above was a wait.
  const latest = store.getCol("appointments");
  const idx = latest.findIndex((a) => a.id === appt.id);
  if (idx === -1) return res.status(404).json({ error: "Appointment not found." });
  latest[idx] = appt;
  store.saveCol("appointments", latest);
  await calendarSync.update(appt);

  // One line per thing that actually changed, so the activity feed reads like
  // a history instead of repeating "updated" after every save.
  if (changes.includes("time")) {
    store.logActivity("appointment", `Rescheduled ${before.name} to ${formatWhen(appt.startsAt)}`, appt.id);
  }
  if (changes.includes("status:cancelled")) {
    store.logActivity("appointment", `Cancelled ${appt.customer_name}'s ${appt.service}`, appt.id);
    events.emit("appointment.cancelled", { appointmentId: appt.id, summary: appt.customer_name });
  }
  if (changes.includes("status:completed")) {
    store.logActivity("appointment", `Completed ${appt.customer_name} — ${appt.service}`, appt.id);
  }
  const detail = changes.filter((c) => ["customer_name", "phone", "service", "duration"].includes(c));
  if (detail.length) {
    store.logActivity("appointment", `Updated ${appt.customer_name}'s booking (${detail.join(", ")})`, appt.id);
  }
  res.json(appt);
});

// ---- AI employees --------------------------------------------------------------------

app.get("/api/employees", (_req, res) => res.json(employees.getEmployees()));

// ---- social makeover, posting plan, learning scores (src/makeover.js) ----
const makeover = require("./src/makeover");
const mkPlatform = (req, res) => {
  const p = String(req.params.platform || "").toLowerCase();
  if (!makeover.SOCIAL.includes(p)) { res.status(404).json({ error: "Makeovers work for Instagram, TikTok, YouTube and Facebook." }); return null; }
  return p;
};
app.get("/api/makeover/img", async (req, res) => {
  try {
    const { type, buf } = await makeover.proxyImage(req.query.u);
    res.set("Content-Type", type).set("Cache-Control", "private, max-age=3600").send(buf);
  } catch (e) { res.status(404).end(); }
});
app.get("/api/makeover/:platform", (req, res) => {
  const p = mkPlatform(req, res); if (!p) return;
  res.json(Object.assign({ ok: true, learning: makeover.learning().social }, makeover.state(p)));
});
app.post("/api/makeover/:platform/capture", async (req, res) => {
  const p = mkPlatform(req, res); if (!p) return;
  const typed = (req.body || {}).handle ? String(req.body.handle) : undefined;
  try { res.json({ ok: true, profile: await makeover.capture(p, { fresh: true, handle: typed }) }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/makeover/:platform/analyze", async (req, res) => {
  const p = mkPlatform(req, res); if (!p) return;
  try { res.json({ ok: true, report: await makeover.analyze(p, (req.body || {}).goal) }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/makeover/:platform/apply", async (req, res) => {
  const p = mkPlatform(req, res); if (!p) return;
  const b = req.body || {};
  try { res.json(await makeover.apply(p, String(b.changeId || ""), { uploadId: b.uploadId ? String(b.uploadId) : null })); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/makeover/:platform/story", async (req, res) => {
  const p = mkPlatform(req, res); if (!p) return;
  try { res.json(await makeover.story(p, String((req.body || {}).uploadId || ""))); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/posting-plan", (_req, res) => res.json({ ok: true, plan: makeover.getPlan() }));
app.put("/api/posting-plan", (req, res) => {
  try { res.json({ ok: true, plan: makeover.savePlan(req.body || {}) }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.get("/api/learning", (_req, res) => res.json({ ok: true, team: makeover.learning() }));
app.patch("/api/employees/:id", (req, res) => {
  let out;
  try {
    out = employees.updateEmployee(req.params.id, req.body || {});
  } catch (e) {
    // a malformed week from the timetable editor — better a 400 than a stored
    // schedule the guard can't read
    return res.status(400).json({ error: e.message });
  }
  if (!out) return res.status(404).json({ error: "Unknown employee." });
  res.json(out);
});

// What an employee is actually allowed to do, read out of the real
// enforcement rather than described separately.
//
// The two halves of the permission model are now different in kind. WHICH
// skills an employee holds is the owner's call — that is the editor on
// #/skills, and it writes the list this view reads. HOW FAR those skills may
// go is not: the level ceiling in src/guard.js is enforced server-side before
// any tool runs, and no screen offers to change it. So a skill can be granted
// and still be refused at the moment of use, which is why this view keeps
// showing the ceiling alongside the list.
//
// The labels come from src/skills.js. They used to be a second hand-kept copy
// of the roster here, which is the kind of duplicate that silently rots the
// moment a tool is added.
const TOOL_LABELS = Object.fromEntries(
  Object.entries(skills.CATALOGUE).map(([k, v]) => [k, v.label])
);

/* Team health. Five checks per employee, each read out of a real record —
   stored state, the working-hours calendar, the guard's own ceiling, and the
   activity log. src/health.js does the work; see the note there about why it
   is computed server-side rather than assembled in the browser. */
app.get("/api/team-health", (_req, res) => {
  res.json(health.teamHealth());
});

app.get("/api/employees/:id/permissions", (req, res) => {
  const id = req.params.id;
  const def = employees.DEFINITIONS.find((d) => d.id === id);
  if (!def) return res.status(404).json({ error: "Unknown employee." });

  const state = employees.getState(id);
  const granted = new Set(skills.forEmployee(id));
  const ceiling = guard.CEILING[state.mode] || "prepare";

  // Every editable skill, granted or not, grouped by what it can reach.
  // Sending the ungranted ones is what makes this an editor rather than a
  // receipt: you cannot add an ability to someone if the page only ever
  // lists the ones they already have.
  const groups = guard.ORDER.map((level) => ({
    level,
    allowedNow: guard.ORDER.indexOf(level) <= guard.ORDER.indexOf(ceiling),
    abilities: skills.editableTools()
      .filter((n) => guard.levelOf(n) === level)
      .map((n) => ({ key: n, label: TOOL_LABELS[n] || n, granted: granted.has(n) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  })).filter((g) => g.abilities.length);

  res.json({
    id, name: def.name, mode: state.mode, enabled: state.enabled,
    ceiling, groups,
    grantedCount: granted.size,
    customised: skills.isCustomised(id),
    generalist: skills.isGeneralist(id),
    // The eleven everybody holds. Shown rather than hidden, so "where did Read
    // the knowledge base go?" has an answer on the page.
    shared: skills.SHARED
      .map((n) => ({ key: n, label: TOOL_LABELS[n] || n, level: guard.levelOf(n) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  });
});

// ---- automations ------------------------------------------------------------------------

app.get("/api/workflows", (_req, res) => res.json(store.getCol("workflows")));
app.get("/api/workflow-options", (_req, res) => {
  const connectors = require("./src/connectors");
  // the generic send_webhook entry is replaced by one concrete entry per
  // connector, so the builder reads "Send the event to Zapier" not jargon
  const actions = events.ACTIONS.filter((a) => a.id !== "send_webhook")
    .concat(connectors.listPublic().map((c) => ({ id: `send_webhook:${c.id}`, label: `Send the event to ${c.name}`, local: true })));
  // `staff` is the engine's own map of which employee performs which step.
  // The AI Team page reads it from here so "whose workflow is this?" is
  // answered by the thing that enforces it, not a second copy in the client.
  res.json({ triggers: events.TRIGGERS, actions, staff: events.STAFF });
});

// ---- custom connectors (webhooks) -------------------------------------------
const connectorsMod = require("./src/connectors");
app.get("/api/connectors", (_req, res) => res.json(connectorsMod.listPublic()));
app.post("/api/connectors", async (req, res) => {
  try { res.json(await connectorsMod.create(req.body || {})); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete("/api/connectors/:id", (req, res) => {
  try { connectorsMod.remove(req.params.id); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/connectors/:id/test", async (req, res) => {
  try { res.json(await connectorsMod.test(req.params.id)); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

/* A send_email / send_sms step with an explicit "to" may only name one of
   this account's own leads, or (email) the account owner's login. Checked at
   save and test time so a workflow can't be stored that turns HQ's mailer or
   Twilio into a way to message strangers; src/events.js re-checks at run
   time. Normalisation matches events.js (+61 4xx == 04xx). */
function wfNormEmail(e) { return String(e || "").trim().toLowerCase(); }
function wfNormPhone(n) {
  let d = String(n || "").replace(/\D/g, "");
  if (d.startsWith("61")) d = "0" + d.slice(2);
  return d.length >= 8 ? d : "";
}
function badWorkflowRecipient(actions, accountId) {
  const list = Array.isArray(actions) ? actions : [];
  const sends = list.filter((a) => a && (a.type === "send_email" || a.type === "send_sms"));
  if (!sends.length) return null;
  const leads = store.getCol("leads") || [];
  const owners = auth.getUsers().filter((u) => u.accountId === accountId && u.email && !u.ownerId).map((u) => wfNormEmail(u.email));
  for (const a of sends) {
    const to = String(a.to == null ? "" : a.to).trim();
    if (!to) continue;                                  // empty = the lead the event is about
    if (a.type === "send_sms") {
      const want = wfNormPhone(to);
      if (want && leads.some((l) => wfNormPhone(l.phone) === want)) continue;
    } else {
      const want = wfNormEmail(to);
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(want) &&
          (leads.some((l) => wfNormEmail(l.email) === want) || owners.includes(want))) continue;
    }
    return `"${to}" isn't one of your leads${a.type === "send_email" ? " or your own login email" : ""}. Automations only message your own contacts — leave "to" empty to message the lead the event is about.`;
  }
  return null;
}

app.post("/api/workflows", (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.trigger || !Array.isArray(b.actions) || !b.actions.length) {
    return res.status(400).json({ error: "A workflow needs a name, a trigger and at least one action." });
  }
  const badTo = badWorkflowRecipient(b.actions, req.user.accountId);
  if (badTo) return res.status(400).json({ error: badTo });
  const workflows = store.getCol("workflows");
  const record = {
    id: store.newId("wf"),
    name: String(b.name).trim(),
    trigger: b.trigger,
    actions: b.actions,
    enabled: b.enabled !== false,
    runs: [],
    createdAt: new Date().toISOString(),
  };
  workflows.push(record);
  store.saveCol("workflows", workflows);
  store.logActivity("automation", `Workflow created: "${record.name}"`);
  res.json(record);
});

app.patch("/api/workflows/:id", (req, res) => {
  const workflows = store.getCol("workflows");
  const wf = workflows.find((w) => w.id === req.params.id);
  if (!wf) return res.status(404).json({ error: "Workflow not found." });
  const b = req.body || {};
  if (Array.isArray(b.actions) && b.actions.length) {
    const badTo = badWorkflowRecipient(b.actions, req.user.accountId);
    if (badTo) return res.status(400).json({ error: badTo });
  }
  if (typeof b.enabled === "boolean") wf.enabled = b.enabled;
  if (b.name) wf.name = b.name;
  if (b.trigger) wf.trigger = b.trigger;
  if (Array.isArray(b.actions) && b.actions.length) wf.actions = b.actions;
  store.saveCol("workflows", workflows);
  res.json(wf);
});

app.delete("/api/workflows/:id", (req, res) => {
  const workflows = store.getCol("workflows");
  const idx = workflows.findIndex((w) => w.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: "Workflow not found." });
  workflows.splice(idx, 1);
  store.saveCol("workflows", workflows);
  res.json({ ok: true });
});

// Test-fire a workflow with a sample payload (clearly labelled in the log).
app.post("/api/workflows/:id/test", async (req, res) => {
  const workflows = store.getCol("workflows");
  const wf = workflows.find((w) => w.id === req.params.id);
  if (!wf) return res.status(404).json({ error: "Workflow not found." });
  const badTo = badWorkflowRecipient(wf.actions, req.user.accountId);
  if (badTo) return res.status(400).json({ error: badTo });
  const leads = store.getCol("leads");
  const payload = { leadId: leads.length ? leads[leads.length - 1].id : null, summary: "test run" };
  const wasEnabled = wf.enabled;
  wf.enabled = true;
  store.saveCol("workflows", workflows);
  await events.emit(wf.trigger, payload);
  const after = store.getCol("workflows");
  const updated = after.find((w) => w.id === wf.id);
  updated.enabled = wasEnabled;
  store.saveCol("workflows", after);
  res.json(updated);
});

// ---- team: real logins inside this account ------------------------------------
// Owners add people with an email, a starting password and a role. Members sign
// in at the normal sign-in page and land in this same account. The old
// name-only roster ("team" collection) is still shown so nobody's list vanishes.

app.get("/api/team", (req, res) => {
  const me = req.user;
  const members = auth.membersOf(me.accountId)
    .map((m) => Object.assign({}, m, { isYou: m.id === me.id }))
    .sort((x, y) => (x.teamRole === "owner" ? -1 : 0) - (y.teamRole === "owner" ? -1 : 0));
  // HQ's own account has no customer owner: show the admin, offer no adding
  if (!members.some((m) => m.id === me.id)) members.unshift(Object.assign({}, auth.publicUser(me), { isYou: true, teamRole: "owner" }));
  const ownerU = auth.ownerOf(me.accountId);
  const seats = ownerU ? require("./src/credits/catalog").rulesFor(ownerU.plan).seats : null;
  res.json({ members, roster: store.getCol("team"), canAdd: !!ownerU, seats, seatsUsed: ownerU ? auth.membersOf(me.accountId).length : null, you: { id: me.id, teamRole: teamRoleOf(req) } });
});
app.post("/api/team", (req, res) => {
  const b = req.body || {};
  const owner = auth.ownerOf(req.user.accountId);
  if (!owner) return res.status(400).json({ error: "This account has no owner login to add people under." });
  const rules = require("./src/credits/catalog").rulesFor(owner.plan);
  const used = auth.membersOf(req.user.accountId).length;
  if (used >= rules.seats) {
    return res.status(400).json({ error: `Your ${rules.name} plan includes ${rules.seats} seat${rules.seats > 1 ? "s" : ""}, and ${used === 1 ? "it's" : "they're all"} in use. Move up a plan in Billing to add more people.`, seatsFull: true });
  }
  try {
    const m = auth.addMember({
      accountId: req.user.accountId, ownerId: owner.id,
      name: String(b.name || "").trim(), email: b.email, password: b.password,
      teamRole: String(b.role || ""),
    });
    store.logActivity("team", `Added ${m.name} (${m.email}) as ${m.teamRole === "viewer" ? "view only" : m.teamRole}`);
    res.json({ ok: true, member: m });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.patch("/api/team/:id", (req, res) => {
  try {
    const m = auth.setTeamRole(req.user.accountId, req.params.id, String((req.body || {}).role || ""));
    store.logActivity("team", `${m.name} is now ${m.teamRole === "viewer" ? "view only" : m.teamRole}`);
    res.json({ ok: true, member: m });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete("/api/team/:id", (req, res) => {
  const id = req.params.id;
  // old name-only roster rows
  const roster = store.getCol("team");
  if (roster.some((t) => t.id === id)) {
    store.saveCol("team", roster.filter((t) => t.id !== id));
    return res.json({ ok: true });
  }
  if (id === req.user.id) return res.status(400).json({ error: "You can't remove yourself." });
  try {
    auth.removeMember(req.user.accountId, id);
    store.logActivity("team", "Removed a team member");
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// ---- integrations (honest status only) ------------------------------------------------------

app.get("/api/integrations", async (req, res) => {
  // HQ sees its suppliers by name; a customer sees what they bought.
  const isAdmin = req.user && req.user.role === "admin";
  // White-label rule: customers see the apps they care about, never the
  // plumbing. GoHighLevel does the publishing and holds the platform
  // approvals, but it has no row of its own — the Instagram/Facebook/TikTok
  // rows show the REAL connection state of this account's hidden engine, and
  // "Connect" runs the platform's own OAuth through it.
  //
  // Three honest states, and nothing in between:
  //   connectable + connected      — authorised, and GHL lists the account
  //   connectable + not connected  — one click away, nothing faked
  //   soon                         — no working integration exists yet, so
  //                                  there is no button to press
  const engineStatus = await ghl.health();
  // "The engine is up" and "a customer can connect something" are different
  // scopes on the same token, and we used to only ask the first. So every
  // platform showed a Connect button, the customer signed in and authorised,
  // and step 2 of the OAuth died on a permission. A button that cannot
  // finish is worse than a sentence saying why.
  const engineCan = await ghl.capabilities();
  const linked = (engineStatus.connected ? engineStatus.accounts || [] : []);
  const byPlatform = {};
  const faces = store.getCol("account-faces", {});
  linked.forEach((a) => {
    const k = String(a.platform || "").toLowerCase();
    const face = faces[a.id] || {};
    (byPlatform[k] = byPlatform[k] || []).push({
      id: a.id, name: a.name || face.name,
      avatar: a.avatar || face.avatar || null,
      username: a.username || null,
    });
  });

  const platforms = ghl.oauthPlatforms();
  const social = (id, desc, ...ghlNames) => {
    const accounts = ghlNames.flatMap((n) => byPlatform[n] || []);
    return {
      id,
      name: platforms[id] ? platforms[id].label : id,
      desc,
      group: "social",
      // Up AND allowed to finish the job, not just up.
      connectable: engineStatus.connected && engineCan.canConnect,
      connected: accounts.length > 0,
      accounts,
      detail: accounts.length
        ? `Posting to ${accounts.map((a) => a.name).join(", ")}`
        : platforms[id] && platforms[id].note,
      how: engineStatus.connected && engineCan.canConnect
        ? "Click Connect, sign in, tap Authorise. No passwords are shared with HarperLinks and no API keys are needed."
        : engineStatus.connected
          ? "Signing in would work, but our publishing engine isn't permitted to finish the connection yet. That's on us and we're fixing it — nothing for you to do."
          : "Our publishing engine is between keys right now — nothing for you to do, we're fixing it.",
    };
  };

  const soon = (id, name, desc, note, group) => ({
    id, name, desc, group: group || "other", connectable: false, connected: false, soon: true, how: note,
  });

  res.json([
    social("instagram", "Posts, reels and carousels to your feed.", "instagram"),
    social("facebook", "Page posts and updates.", "facebook"),
    social("tiktok", "Short-form video.", "tiktok", "tiktok-business"),
    // LinkedIn is hidden: GoHighLevel's LinkedIn get-accounts call fails with
    // a 500 on their side every time (Dec 2026). Put it back once they fix it.
    social("youtube", "Video uploads to your channel.", "youtube"),
    social("pinterest", "Pins to your boards.", "pinterest"),
    social("threads", "Posts to Threads.", "threads"),
    social("google", "Google Business Profile posts.", "google"),
    {
      // Named for HQ, white-labelled for customers — the same rule that took
      // "Claude" out of every customer's sidebar badge. A customer is buying
      // an AI team from HarperLinks, not a reseller's view of our supplier.
      id: "anthropic",
      name: isAdmin ? "Claude (Anthropic)" : "AI engine",
      desc: "Powers your AI team's writing and thinking.",
      group: "engine", connectable: false, connected: HAS_KEY,
      detail: HAS_KEY ? "Live — your AI team is thinking with it right now." : undefined,
      how: isAdmin
        ? "Set ANTHROPIC_API_KEY in the environment. Every account's AI team runs on this one key."
        : "Included in your plan and paid for by HarperLinks — nothing for you to set up.",
    },
    {
      id: "email", name: "Email", desc: "Password resets, welcomes and your daily handover.",
      group: "engine", connectable: false, connected: notify.configured(),
      detail: notify.configured() ? "Sending" : undefined,
      // Settings → Email is an admin-only panel, so this sent every customer
      // who clicked "Why not?" looking for a section that isn't on their
      // Settings page. It's our email to fix, not theirs.
      how: isAdmin
        ? "Set up in Settings → Email."
        : "Ours to run, and it's down right now — we're on it. Nothing for you to set up.",
    },
    {
      id: "gcal", name: "Google Calendar", desc: "Bookings go into your calendar; busy times can't be booked.",
      group: "calendar", connectable: gcal.isConfigured(), connected: !!gcal.getToken(),
      // The access token is refreshed on use (gcal.accessToken), so this
      // keeps working past the first hour without a reconnect.
      detail: gcal.getToken() ? "Connected" : undefined,
      how: gcal.isConfigured()
        ? (gcal.getToken() ? "New bookings are added to your Google Calendar, and anything busy there can't be double-booked." : "Click Connect to authorize.")
        : "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI in your environment.",
    },
    {
      id: "stripe", name: "Stripe", desc: "Subscriptions & billing.",
      group: "billing", connectable: false, connected: stripe.isConfigured(),
      // "billing is live" used to show on the secret key alone. The key is
      // what creates a checkout; the WEBHOOK is what turns a completed
      // payment into an account. With the key set and the secret missing a
      // card gets charged, Stripe's delivery is rejected, and nobody is
      // provisioned — the exact shape of a chargeback.
      detail: stripe.isConfigured()
        ? (stripeWebhookReady() ? "Connected — people can buy and get an account"
                                : "Key set, but no webhook secret — payments would be taken and nobody set up")
        : undefined,
      how: stripe.isConfigured()
        ? (stripeWebhookReady()
            ? "Connected to Stripe. Customers can purchase plans from the marketing site."
            : "Checkout works, but without the signing secret every delivery from Stripe is rejected, so a payment creates no account. Add the webhook signing secret.")
        : "Set STRIPE_SECRET_KEY in your environment to enable billing.",
    },
    {
      id: "twilio", name: "Twilio", desc: "AI phone calls & SMS.",
      group: "communication", connectable: false, connected: twilio.isConfigured(),
      // Harper answers calls through src/voice.js once a number is assigned
      // to the account; sending SMS goes through src/twilio.js.
      detail: twilio.isConfigured() ? "Connected · Harper answers calls, SMS sending works" : undefined,
      how: twilio.isConfigured()
        ? "Connected to Twilio. Harper answers calls on any number assigned to this account, and texts can be sent."
        : "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_FROM_NUMBER in your environment to turn on calls and SMS.",
    },
    {
      id: "videoai", name: "Video AI", desc: "Turns video scripts into filmed footage.",
      group: "media", connectable: false, connected: videoai.isConfigured(),
      // "Connected — rendering videos" became a lie the moment a key existed.
      // Nothing in the product can invoke this: no UI, no AI tool, and the
      // status poller that would mark a render finished was never built, so
      // a job would sit on "processing" forever.
      detail: videoai.isConfigured() ? "Key saved — nothing can use it yet" : undefined,
      how: videoai.isConfigured()
        ? "The key is stored, but nothing in HarperLinks can start a render yet. Saving it changes nothing today."
        : "Set VIDEO_AI_API_KEY and VIDEO_AI_PROVIDER in your environment.",
    },
    {
      id: "whatsapp", name: "WhatsApp Business", desc: "Customer messaging.",
      group: "communication", connectable: false, connected: whatsapp.isConfigured(),
      // Points at graph.instagram.com, which is not where the WhatsApp
      // Cloud API lives. Nothing it sends can succeed, and there is no
      // GET handshake route for Meta to verify the webhook against.
      detail: whatsapp.isConfigured() ? "Key saved — not working yet (wrong API endpoint)" : undefined,
      how: whatsapp.isConfigured()
        ? "Connected to WhatsApp Business. Messages can be sent and received."
        : "Set WHATSAPP_BUSINESS_ACCOUNT_ID, WHATSAPP_PHONE_NUMBER_ID, and WHATSAPP_BUSINESS_API_TOKEN in your environment.",
    },
    {
      id: "shopify", name: "Shopify", desc: "Store data & customers.",
      group: "ecommerce", connectable: false, connected: shopify.isConfigured(),
      detail: shopify.isConfigured() ? "Connected — syncing store data" : undefined,
      how: shopify.isConfigured()
        ? "Connected to your Shopify store. Product and customer data is available."
        : "Set SHOPIFY_STORE_URL and SHOPIFY_ACCESS_TOKEN in your environment.",
    },
    {
      id: "wordpress", name: "WordPress", desc: "Push website edits live.",
      group: "website", connectable: false, connected: wordpress.isConfigured(),
      detail: wordpress.isConfigured() ? "Connected — publishing to your site" : undefined,
      how: wordpress.isConfigured()
        ? "Connected to your WordPress site. Posts and pages can be published directly."
        : "Set WORDPRESS_SITE_URL, WORDPRESS_USERNAME, and WORDPRESS_API_TOKEN in your environment.",
    },
  ]);
});

// ---- one-click social connect ----------------------------------------------
// Three calls mirroring the three real OAuth steps. Nothing here reports a
// connection it hasn't re-read back from the publishing engine.

app.get("/api/connect/:platform/start", async (req, res) => {
  try {
    const out = await ghl.oauthStart(req.params.platform, req.user.id);
    res.json({ ok: true, url: out.url });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// After the popup comes back with an accountId: what can that login post to?
// These two run AFTER the customer has signed in to the platform and tapped
// Authorise, so an unreadable failure here is the worst possible moment for
// one. ghl.friendlyError turns "GHL 401: The token is not authorized for this
// scope" into a sentence that tells them it isn't their fault.
app.get("/api/connect/:platform/accounts/:accountId", async (req, res) => {
  try {
    const pages = await ghl.oauthAccounts(req.params.platform, req.params.accountId);
    res.json({ ok: true, pages });
  } catch (e) {
    console.error(`connect/${req.params.platform}/accounts failed:`, e.message);
    res.status(400).json({ error: ghl.friendlyError(e.message) });
  }
});

app.post("/api/connect/:platform/attach", async (req, res) => {
  const { accountId, page } = req.body || {};
  if (!accountId || !page || !page.id) return res.status(400).json({ error: "Pick which page to post to." });
  try {
    const out = await ghl.oauthAttach(req.params.platform, accountId, page);
    res.json(out);
  } catch (e) {
    console.error(`connect/${req.params.platform}/attach failed:`, e.message);
    res.status(400).json({ error: ghl.friendlyError(e.message) });
  }
});

// A connected account's profile picture, fetched here and passed on. The
// page's security policy only allows images from this site, so a picture
// on a platform's CDN can't be shown directly. Only for accounts this
// business owns, images only, small, cached for an hour.
app.get("/api/connect/avatar/:id", async (req, res) => {
  const id = req.params.id;
  if (!ghl.owns(id)) return res.status(404).end();
  const cached = (store.getCol("linked-accounts", {}).accounts || []).find((a) => a.id === id) || {};
  const url = cached.avatar || (store.getCol("account-faces", {})[id] || {}).avatar;
  if (!url || !/^https:\/\//i.test(url)) return res.status(404).end();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: "follow" });
    const type = String(r.headers.get("content-type") || "");
    if (!r.ok || !/^image\//i.test(type)) return res.status(404).end();
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 3 * 1024 * 1024) return res.status(404).end();
    res.setHeader("Content-Type", type);
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(buf);
  } catch {
    res.status(404).end();
  } finally {
    clearTimeout(timer);
  }
});

app.delete("/api/connect/account/:id", async (req, res) => {
  try {
    res.json({ ok: true, accounts: await ghl.removeAccount(req.params.id) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- shared inbox (Instagram/Facebook DMs, SMS, WhatsApp, email) -----------
// Everything here refuses on HarperLinks' shared GoHighLevel location — see
// the isolation rule at the top of src/inbox.js. The refusal is the feature.

app.get("/api/inbox", async (req, res) => {
  try {
    res.json(await inbox.list({ limit: Number(req.query.limit) || 25, status: req.query.status || "all" }));
  } catch (e) {
    console.error("inbox list failed:", e.message);
    res.status(400).json({ ok: false, error: ghl.friendlyError(e.message) });
  }
});

app.get("/api/inbox/:id", async (req, res) => {
  try {
    res.json(await inbox.thread(req.params.id));
  } catch (e) {
    console.error("inbox thread failed:", e.message);
    res.status(400).json({ ok: false, error: ghl.friendlyError(e.message) });
  }
});

app.post("/api/inbox/reply", async (req, res) => {
  const { contactId, channel, message } = req.body || {};
  const out = await inbox.reply({ contactId, channel, message });
  if (out.ok) {
    tenant.run(req.user.accountId, () => store.logActivity("message",
      `Replied on ${channel} to ${contactId}`));
  }
  res.status(out.ok ? 200 : 400).json(out);
});

// ---- insights & competitors --------------------------------------------------

// Cheap, cached connection state — the home page and chat read this instead of
// hitting the publishing engine's API on every load.
app.get("/api/connections", (_req, res) => res.json(ghl.linkedPlatforms()));

app.get("/api/insights", (_req, res) => {
  const insights = require("./src/insights");
  res.json({ insights: insights.computeInsights(), competitors: insights.listCompetitors() });
});

// "Who's my competition?" — proposes rivals, then verifies each by actually
// crawling their site; only survivors are saved. Slow (real fetches), so the
// UI gets an immediate ack and polls /api/insights.
app.post("/api/competitors/find", (req, res) => {
  const accountId = tenant.current();
  res.json({ ok: true, started: true });
  tenant.run(accountId, () => {
    require("./src/insights").findCompetitors()
      .then((out) => tenant.run(accountId, () => store.logActivity("research", `Competitor hunt finished — ${out.verified.length} verified of ${out.suggested} suggested`)))
      .catch((e) => console.error("find competitors:", e.message));
  });
});

app.post("/api/competitors", async (req, res) => {
  try {
    res.json({ ok: true, competitor: await require("./src/insights").researchCompetitor((req.body || {}).url) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// A competitor's site icon, fetched here so the page's image policy stays tight.
// Only a bare domain goes to a fixed icon service; cached for the day.
const favCache = new Map();
app.get("/api/favicon", async (req, res) => {
  const d = String(req.query.domain || "").toLowerCase();
  if (!/^[a-z0-9.-]{3,253}$/.test(d) || !d.includes(".")) return res.status(400).end();
  const hit = favCache.get(d);
  const send = (x) => { res.set("Cache-Control", "public, max-age=86400"); res.type(x.type); res.send(x.buf); };
  if (hit && Date.now() - hit.at < 864e5) return hit.buf ? send(hit) : res.status(404).end();
  try {
    const r = await fetch(`https://icons.duckduckgo.com/ip3/${d}.ico`, { signal: AbortSignal.timeout(5000) });
    const buf = Buffer.from(await r.arrayBuffer());
    if (!r.ok || !buf.length || buf.length > 200000) throw new Error("no icon");
    const x = { at: Date.now(), buf, type: r.headers.get("content-type") || "image/x-icon" };
    favCache.set(d, x);
    send(x);
  } catch {
    favCache.set(d, { at: Date.now(), buf: null });
    res.status(404).end();
  }
});

app.delete("/api/competitors", (req, res) => {
  const url = String((req.body && req.body.url) || req.query.url || "");
  res.json({ ok: require("./src/insights").removeCompetitor(url) });
});

// ---- website orders: HarperLinks builds the customer's site (Dec 12) ----------
// Prices come from src/site-offer.js; the browser never sends an amount.
app.get("/api/site-offer", (req, res) => {
  const o = require("./src/site-offer");
  const wf = require("./src/site-requests").websiteFree(req.user && req.user.accountId, req.user);
  const planId = wf.planId;
  const base = Object.assign({}, o.BASE, { priceAUD: o.basePrice(planId, wf.free), includedWithPlan: wf.free, freeFrom: wf.freeFrom || null });
  const plans = require("./src/credits/catalog").PLANS;
  res.json({ deliveryDays: o.DELIVERY_DAYS, planName: (plans[planId] && plans[planId].name) || "", base, pages: o.PAGES, addons: o.ADDONS, includedPages: o.INCLUDED_PAGES, extraPageAUD: o.EXTRA_PAGE_AUD });
});
// The half-filled order form, kept on the account so it survives a refresh,
// another device, or a trip to Stripe and back. Cleared once the order is paid.
app.get("/api/site-draft", (_req, res) => res.json({ draft: store.getCol("siteDraft", null) }));
app.put("/api/site-draft", (req, res) => {
  const raw = JSON.stringify(req.body || {});
  if (raw.length > 20000) return res.status(413).json({ error: "That's too long to save." });
  store.saveCol("siteDraft", req.body || null);
  res.json({ ok: true });
});
app.get("/api/site-request", (req, res) => res.json({ request: require("./src/site-requests").mine(req.user.accountId) }));
app.post("/api/site-request", async (req, res) => {
  const origin = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
  const out = await require("./src/site-requests").create({ user: req.user, body: req.body, origin });
  res.status(out.ok ? 200 : 400).json(out);
});
// Local dev only: stands in for Stripe so the whole flow can be tried without real money.
if (process.env.HL_DEV_PAY === "1" && !process.env.RAILWAY_ENVIRONMENT) {
  app.get("/api/dev/site-pay/:id", (req, res) => {
    require("./src/site-requests").markPaid(req.params.id, {});
    res.redirect("/#/website?paid=1");
  });
}
app.post("/api/site-request/confirm", async (req, res) => res.json(await require("./src/site-requests").confirm(req.user.accountId)));
app.get("/api/hq/site-requests", adminOnly, (_req, res) => res.json({ items: require("./src/site-requests").hqList() }));
app.post("/api/hq/site-requests/:id", adminOnly, (req, res) => {
  const out = require("./src/site-requests").hqUpdate(req.params.id, req.body);
  res.status(out.ok ? 200 : 400).json(out);
});

// ---- website ---------------------------------------------------------------
app.get("/api/website", (req, res) => {
  const w = website.get();
  res.json(Object.assign({}, w, { publicPath: w.mode === "built" ? "/site/" + req.user.accountId : null }));
});

// Before a fresh build the Website studio asks a few quick tap-to-answer
// questions, the way a good designer would, so the first draft is close.
// Tailored by a small fast model when there's a key; a solid fixed set when
// not (or if the model is slow or returns junk) — never blocks the build.
const WEB_Q_FALLBACK = [
  { id: "goal", q: "What should the site do first?", options: ["Get bookings", "Get enquiries", "Show our work", "Sell products"] },
  { id: "style", q: "What feel are you after?", options: ["Clean and minimal", "Bold and modern", "Warm and friendly", "Premium and luxe"] },
  { id: "colour", q: "Colours?", options: ["Match my logo/brand", "Light and airy", "Dark and moody", "Surprise me"] },
  { id: "sections", q: "Anything it must include?", multi: true, options: ["Services and prices", "Reviews", "Opening hours", "Photo gallery", "Contact form"] },
];
app.post("/api/website/questions", async (req, res) => {
  const prompt = String((req.body || {}).prompt || "").slice(0, 600);
  if (!process.env.ANTHROPIC_API_KEY) return res.json({ ok: true, questions: WEB_Q_FALLBACK, source: "fixed" });
  try {
    const Anthropic = require("@anthropic-ai/sdk");
    const client = new Anthropic();
    const p = store.getProfile() || {};
    const brief = { name: p.name, businessType: p.businessType, services: p.services, location: p.location, tagline: p.tagline };
    const call = client.messages.create({
      model: aiModels.LIGHT_ID,
      max_tokens: 700,
      system: "You help a business owner brief a one-page website build. Write 3 or 4 short multiple-choice questions that would most change the design, tailored to their business and request. Skip anything already answered by the request or the profile. Each question: under 9 words; 3-5 options, each under 5 words; set multi:true only when several answers make sense. Reply with ONLY JSON: [{\"id\":\"...\",\"q\":\"...\",\"options\":[\"...\"],\"multi\":false}]",
      messages: [{ role: "user", content: "Business: " + JSON.stringify(brief) + "\nRequest: " + (prompt || "Build me a website") }],
    });
    const resp = await Promise.race([call, new Promise((_, no) => setTimeout(() => no(new Error("slow")), 9000))]);
    budget.record("claude.message", 1, "website questions");
    const raw = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    const arr = JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1));
    const qs = (Array.isArray(arr) ? arr : []).filter((x) => x && x.q && Array.isArray(x.options) && x.options.length >= 2)
      .slice(0, 4).map((x, i) => ({ id: String(x.id || "q" + i).slice(0, 30), q: String(x.q).slice(0, 90),
        options: x.options.slice(0, 5).map((o) => String(o).slice(0, 40)), multi: !!x.multi }));
    res.json({ ok: true, questions: qs.length >= 2 ? qs : WEB_Q_FALLBACK, source: qs.length >= 2 ? "model" : "fixed" });
  } catch (e) {
    res.json({ ok: true, questions: WEB_Q_FALLBACK, source: "fixed" });
  }
});

app.post("/api/website/link", async (req, res) => {
  try {
    res.json(await website.setExternal((req.body || {}).url));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Can the linked site be shown in our iframe at all? Most hosted builders
// (Squarespace, Wix, Shopify) send X-Frame-Options or frame-ancestors that
// forbid it, and the browser gives us no way to tell a blocked frame from a
// slow one — the page just stays white. So the server asks the site for its
// headers and answers the question honestly, and the page shows a proper
// site card instead of a void with an apology under it.
app.get("/api/website/embeddable", async (req, res) => {
  try {
    const site = website.get();
    const url = site && site.externalUrl;
    if (!url) return res.json({ ok: true, embeddable: false, reason: "no external site" });
    // Every hop re-checked: a saved URL (or a redirect from it) must never
    // reach this server's network or the cloud metadata address.
    const r = await require("./src/connectors").safeFetch(url, { signal: AbortSignal.timeout(7000),
      headers: { "User-Agent": "HarperLinks-preview-check" } }, { maxRedirects: 3 });
    try { if (r.body) await r.body.cancel(); } catch { /* headers are all we need */ }
    const xfo = String(r.headers.get("x-frame-options") || "").toLowerCase();
    const csp = String(r.headers.get("content-security-policy") || "").toLowerCase();
    const blocked = xfo.includes("deny") || xfo.includes("sameorigin")
      || (csp.includes("frame-ancestors") && !csp.includes("frame-ancestors *"));
    res.json({ ok: true, embeddable: !blocked, reason: blocked ? (xfo ? "x-frame-options " + xfo : "frame-ancestors") : null });
  } catch (e) {
    // Unreachable is its own honest answer — the iframe would hang anyway.
    res.json({ ok: true, embeddable: false, reason: "unreachable: " + e.message });
  }
});

// ---- the site's address: ours free, or their own domain --------------------
app.get("/api/website/domain", (req, res) => {
  const railway = process.env.RAILWAY_PUBLIC_DOMAIN || "";
  res.json({
    ok: true,
    ours: req.user.accountId + "." + domains.OUR_APEX,
    domain: domains.domainOf(req.user.accountId),
    // what their DNS has to point at for a custom domain
    target: railway || (process.env.PUBLIC_BASE_URL || "").replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
  });
});

app.post("/api/website/domain", (req, res) => {
  try {
    const d = domains.claim((req.body || {}).domain, req.user.accountId);
    store.logActivity("system", `Custom domain connected: ${d}`);
    res.json({ ok: true, domain: d });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

app.delete("/api/website/domain", (req, res) => {
  domains.release(req.user.accountId);
  res.json({ ok: true });
});

// Has their DNS actually been pointed at us yet? Checked from our side, so
// the page can say "working" or "not yet" instead of leaving them guessing
// at a propagation delay.
app.get("/api/website/domain/check", async (req, res) => {
  const d = domains.domainOf(req.user.accountId);
  if (!d) return res.json({ ok: true, state: "none" });
  const dns = require("dns").promises;
  const target = (process.env.RAILWAY_PUBLIC_DOMAIN || "").toLowerCase();
  try {
    let cname = [];
    try { cname = await dns.resolveCname(d); } catch { /* A record instead is fine */ }
    const pointed = cname.some((c) => c.toLowerCase().replace(/\.$/, "") === target);
    if (pointed) return res.json({ ok: true, state: "pointed", domain: d, target });
    const a = await dns.resolve4(d).catch(() => []);
    return res.json({
      ok: true, domain: d, target,
      state: cname.length || a.length ? "wrong-target" : "no-dns",
      found: cname[0] || a[0] || null,
    });
  } catch (e) {
    res.json({ ok: true, state: "no-dns", domain: d, target, detail: e.message });
  }
});

/* ---- first-login checklist --------------------------------------------
   Four steps, each computed from what is actually true in the account —
   never from a flag the UI set. Ticks appear because the thing happened. */
// ---- first-run setup (src/onboarding.js, public/onboard.js) ------------------
const onboarding = require("./src/onboarding");
app.get("/api/onboarding", (_req, res) => res.json(onboarding.state()));
app.post("/api/onboarding/step", (req, res) => { onboarding.setStep((req.body || {}).step); res.json({ ok: true }); });
app.post("/api/onboarding/done", (req, res) => res.json(onboarding.finish(!!(req.body || {}).skipped)));
app.post("/api/onboarding/reopen", (_req, res) => res.json(onboarding.reopen()));
// a 30-60 second recording, base64, so it needs more room than the usual 1mb
app.post("/api/onboarding/voice", express.json({ limit: "6mb" }), async (req, res) => {
  try { res.json(await onboarding.saveVoice(req.body || {})); }
  catch (e) { res.status(e.status || 500).json({ ok: false, error: e.status ? e.message : "Couldn't save your voice. Try again." }); }
});
// their logo, fetched once (safely) and served from here, because the
// dashboard's own rules won't load pictures from other websites
app.get("/api/onboarding/logo", async (_req, res) => {
  const p = store.getProfile() || {};
  const logo = p.brand && p.brand.logo ? await require("./src/media").brandLogo(p.brand.logo) : null;
  if (!logo) return res.status(404).end();
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.end(Buffer.from(logo.href.split(",")[1], "base64"));
});
// their brand colour, confirmed or changed during setup
app.post("/api/onboarding/brand", (req, res) => {
  const c = String((req.body || {}).color || "").trim();
  if (!/^#[0-9a-f]{6}$/i.test(c)) return res.status(400).json({ ok: false, error: "That isn't a colour." });
  const p = store.getProfile() || {};
  p.brand = Object.assign({}, p.brand || {}, { color: c.toLowerCase() });
  store.saveProfile(p);
  res.json({ ok: true, brand: p.brand });
});

app.get("/api/checklist", (req, res) => {
  const w = website.get();
  const profile = store.getProfile();
  const linked = ghl.linkedPlatforms();
  const posts = store.getPosts();
  const ob = store.getCol("onboarding", {});
  const steps = [
    { id: "learn", title: "Teach your AI team your business",
      how: "Fill in your Business Profile and press Save changes — they answer customers from it.",
      guide: "This page is Settings → Business Profile. Fill in Business name, Industry, Business email, Business phone, Area you serve and Products and services (separate them with commas), pick the right Timezone, then write a line each for Who you sell to and How you sound. Press Save changes at the bottom. Shortcut if they already have a website: the Website page has a box under 'Already have a website?' — paste the address there and press Link & learn, and the team reads it and fills most of this in.",
      done: !!profile.configured, go: "#/settings" },
    { id: "voice", title: "Teach the team your voice",
      how: "Talk for 30 seconds about your business. They learn how you sound.",
      done: !!(ob.voice && ob.voice.transcript), open: "voice" },
    { id: "website", title: "Your website",
      how: "Link the one you have, or ask your team to build you one.",
      guide: "This page is Website. Already have a site: paste its address into the box under 'Already have a website?' and press Link & learn. No site yet: press Build it now (or type what they want in the 'Describe the site you want' box and press Build it) — the team writes all four sections in about a minute. Nothing goes live until they press publish.",
      done: w.mode !== "none", go: "#/website" },
    { id: "socials", title: "Connect your socials",
      how: "One tap per platform — you approve on their own screen.",
      guide: "This page is Connections. Under 'Where your content goes' every platform has its own row with a Connect button. Press Connect on the one they post to most, approve on that platform's own screen (no password is given to HarperLinks), and they come back here connected — the row turns green. If the rows say the publishing engine is between keys, there is nothing for them to do yet: the HarperLinks team is fixing it, so tell them that plainly and move on to the next step.",
      done: !!(linked.platforms || []).length, go: "#/integrations" },
    { id: "content", title: "Get your first week of posts",
      how: "Ask on the Home page — they'll draft, you approve.",
      done: posts.length > 0, chat: "Write me 5 posts for next week" },
  ];
  res.json({
    ok: true, steps,
    done: steps.filter((s) => s.done).length,
    total: steps.length,
    dismissed: !!ob.checklistDismissed,
  });
});

app.post("/api/checklist/dismiss", (req, res) => {
  const ob = store.getCol("onboarding", {});
  ob.checklistDismissed = true;
  ob.dismissedAt = new Date().toISOString();
  store.saveCol("onboarding", ob);
  res.json({ ok: true });
});

app.get("/api/website/scan", (_req, res) => {
  try {
    res.json(website.scan());
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post("/api/website/publish", (_req, res) => {
  try {
    res.json(website.publish());
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// The DRAFT, visible only to the signed-in account — the public /site/<id>
// address never shows unpublished work.
app.get("/api/website/draft", (req, res) => {
  const html = website.draftHtml();
  if (!html) return res.status(404).send("No draft yet.");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Content-Security-Policy", "default-src 'self' data:; style-src 'unsafe-inline' 'self'; img-src 'self' data:; script-src 'none'; frame-ancestors 'self'");
  res.send(html);
});

app.post("/api/website/restore", (req, res) => {
  try {
    res.json(website.restore((req.body || {}).index));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---- activity / stats / report ---------------------------------------------------------------

app.get("/api/activity", (_req, res) => res.json(store.getActivity()));

// ---- spend cap ---------------------------------------------------------------
app.get("/api/budget", (_req, res) => {
  res.json(Object.assign(budget.status(), { config: budget.getConfig(), prices: budget.PRICES }));
});
/* adminOnly, which it was not.
   budget.getConfig() reads the signed-in account's own folder, so this was a
   customer editing their own spending limit. The engine's own refusal told
   them how: "Raise the cap in Settings to continue." One PUT with a large
   number and the ceiling was gone — the instruction was in the error
   message. The platform ceiling in src/budget.js is the one they cannot
   reach, and this is now the one they cannot reach either. */
app.put("/api/budget", adminOnly, (req, res) => {
  const cap = Number((req.body || {}).monthlyCapAUD);
  if (!Number.isFinite(cap) || cap < 0) return res.status(400).json({ error: "monthlyCapAUD must be a positive number." });
  budget.setConfig({ monthlyCapAUD: cap });
  res.json(Object.assign(budget.status(), { config: budget.getConfig() }));
});

// ---- GoHighLevel publishing ---------------------------------------------------
// ---- media studio ------------------------------------------------------------

const media = require("./src/media");

app.get("/api/media", (_req, res) => res.json(media.list()));

// Stream a generated file to the signed-in owner (thumbnails, previews).
app.get("/api/media/file/:name", (req, res) => {
  const p = media.filePath(req.params.name);
  if (!p) return res.status(404).json({ error: "No such file." });
  res.setHeader("Content-Type", p.endsWith(".mp4") ? "video/mp4" : "image/png");
  res.sendFile(p);
});

// Make an image or video by hand from the dashboard (the AI uses its tools).
app.post("/api/media/image", async (req, res) => {
  try { res.json(await media.generateImage(req.body || {})); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/media/video", async (req, res) => {
  try { res.json(await media.generateVideo(req.body || {})); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

/* ---- chat attachments ----------------------------------------------------
   Raw body rather than multipart: the app has no multipart parser and adding
   one for a single image route is a dependency and an attack surface for no
   gain. The browser PUTs the bytes with the file's own Content-Type, which
   src/uploads.js then ignores in favour of the magic bytes.

   The 6MB cap is declared here as well as enforced in the module, because
   express.raw buffers the whole body before any handler runs — a limit only
   inside save() would mean reading 200MB into memory first and refusing it
   afterwards. */
app.post("/api/uploads",
  express.raw({ type: ["image/*", "application/pdf", "application/octet-stream"], limit: uploads.MAX_BYTES }),
  (req, res) => {
    try {
      const out = uploads.save(req.body, req.get("X-Filename"));
      store.logActivity("media", `Attached ${out.name} to a chat message`);
      res.json(out);
    } catch (e) {
      res.status(400).json({ error: e.message });
    }
  });

// Reading one back, for the thumbnail in the composer and the transcript.
// find() reads this account's index, so an id from another account is a 404
// rather than someone else's photo.
app.get("/api/uploads/:id", (req, res) => {
  const got = uploads.read(req.params.id);
  if (!got) return res.status(404).json({ error: "No such attachment." });
  res.set("Content-Type", got.row.mime);
  res.set("Cache-Control", "private, max-age=86400");
  res.set("Content-Disposition", "inline");
  res.send(got.buf);
});

// The one fast path for Stone: where to open this account's publishing engine
// to link socials. Admin-only — customers never see the engine.
// Purchases nobody has claimed yet — so the team can chase, or hand over the
// link by WhatsApp when email isn't sending.
app.get("/api/claims/pending", adminOnly, (_req, res) => res.json({ ok: true, claims: claims.pending() }));

app.post("/api/claims/:id/link", adminOnly, (req, res) => {
  const out = claims.reissue(req.params.id);
  if (!out) return res.status(404).json({ error: "No open claim with that id." });
  // No base passed, so linkFor falls through to PUBLIC_BASE_URL. It used to
  // build the link out of the Host header, which meant the link you copied
  // depended on which address you happened to have the dashboard open on:
  // open it on the railway.app address and you hand a paying customer a
  // railway.app link. Same single source of truth as the reset link.
  //
  // And refuse outright with nothing configured, rather than returning
  // "/claim.html?token=..." — a relative path reads as a perfectly good
  // link right up until it is pasted into a text message, where it is
  // nothing at all. Password resets already fail closed for this reason.
  const link = claims.linkFor(out.token);
  if (!/^https?:\/\//i.test(link)) {
    return res.status(503).json({
      error: "No public address is set, so any link made here would be broken. Set PUBLIC_BASE_URL and try again.",
    });
  }
  res.json({ ok: true, link, email: out.claim.email });
});

app.get("/api/ghl/connect-info", adminOnly, (req, res) => {
  const info = ghl.connectInfo();
  if (!info.locationId) return res.json({ configured: false });
  res.json({
    configured: true,
    url: `https://app.gohighlevel.com/v2/location/${info.locationId}/marketing/social-planner/`,
  });
});

app.get("/api/ghl/health", async (_req, res) => {
  res.json(await ghl.health());
});
app.post("/api/ghl/publish/:id", async (req, res) => {
  const posts = store.getPosts();
  const post = posts.find((p) => p.id === req.params.id);
  if (!post) return res.status(404).json({ error: "Post not found." });
  if (!ghl.isConfigured()) return res.status(400).json({ error: "GoHighLevel isn't connected." });
  // A double click (or the scheduler firing at the same moment) used to post
  // twice. Claim the post first — saved before the network call — and refuse
  // one that is already out or on its way.
  // a claim older than 10 minutes means the server died mid-publish; let it go again
  const stuck = post.status === "publishing" && (!post.publishingAt || Date.now() - new Date(post.publishingAt).getTime() > 10 * 60 * 1000);
  if (post.status === "published" || (post.status === "publishing" && !stuck)) {
    return res.status(409).json({ error: post.status === "published" ? "That post is already published." : "That post is being published right now." });
  }
  const prevStatus = post.status;
  post.status = "publishing";
  post.publishingAt = new Date().toISOString();
  store.savePosts(posts);
  let out;
  try {
    out = await ghl.publishPost({ ...post, status: prevStatus });
  } catch (e) {
    out = { ok: false, reason: e.message };
  }
  // Re-read: other posts may have changed while we waited. Touch only this one.
  const fresh = store.getPosts();
  const row = fresh.find((p) => p.id === req.params.id);
  if (!row) return res.status(out.ok ? 200 : 502).json(out.ok ? { ok: true, deleted: true } : { error: out.reason });
  delete row.publishingAt;
  if (!out.ok) {
    row.status = prevStatus;
    store.savePosts(fresh);
    return res.status(502).json({ error: out.reason });
  }
  row.status = "published";
  row.publishedAt = new Date().toISOString();
  row.simulated = false;
  row.ghlPostId = out.id || null;
  store.savePosts(fresh);
  store.logActivity("published", `Published ${row.platform} post via GoHighLevel (manual) — ${(out.accounts||[]).join(", ")}`, row.id);
  res.json(row);
});

app.get("/api/tasks", (_req, res) => res.json(store.getCol("tasks")));
app.patch("/api/tasks/:id", (req, res) => {
  const tasks = store.getCol("tasks");
  const t = tasks.find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: "Task not found." });
  if ((req.body || {}).done) {
    t.status = "done";
    store.logActivity("task", `Task done: ${t.what}`, t.id);
  }
  store.saveCol("tasks", tasks);
  res.json(t);
});

// Who on the AI team is working on which page right now (sidebar faces).
app.get("/api/working", (_req, res) => res.json(require("./src/work").now()));

// Social results (followers, views, likes, comments, posts) from GoHighLevel.
app.get("/api/social/stats", async (req, res) => {
  try { res.json(await require("./src/social-stats").get(req.query.days)); }
  catch (e) { console.warn(`[social-stats] ${e.message}`); res.json({ days: 30, connected: false, needsScope: [], posts: [], drafts: [], platforms: [] }); }
});

app.get("/api/stats", (req, res) => {
  const days = Math.max(7, Math.min(365, parseInt(req.query.days, 10) || 30));
  const now = new Date();
  const dayKey = (d) => d.toISOString().slice(0, 10);
  const series = [];
  const idx = {};
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400e3);
    const k = dayKey(d);
    idx[k] = series.length;
    series.push({ day: k, published: 0, scheduled: 0, leads: 0, appointments: 0, automations: 0, tasks: 0, media: 0 });
  }
  const posts = store.getPosts();
  posts.forEach((p) => {
    if (p.publishedAt && idx[dayKey(new Date(p.publishedAt))] !== undefined) series[idx[dayKey(new Date(p.publishedAt))]].published++;
    if (p.createdAt && idx[dayKey(new Date(p.createdAt))] !== undefined && p.status === "scheduled") series[idx[dayKey(new Date(p.createdAt))]].scheduled++;
  });
  const leads = store.getCol("leads");
  leads.forEach((l) => {
    if (idx[dayKey(new Date(l.createdAt))] !== undefined) series[idx[dayKey(new Date(l.createdAt))]].leads++;
  });
  const appts = store.getCol("appointments");
  appts.forEach((a) => {
    if (idx[dayKey(new Date(a.createdAt))] !== undefined) series[idx[dayKey(new Date(a.createdAt))]].appointments++;
  });
  // pictures and videos the team made, on the day they were made
  store.getCol("media", []).forEach((m) => {
    if (m && m.createdAt && idx[dayKey(new Date(m.createdAt))] !== undefined) series[idx[dayKey(new Date(m.createdAt))]].media++;
  });
  // jobs the team finished (tasks marked done), counted on the day they were done
  store.getCol("tasks").forEach((t) => {
    if (t.status === "done" && t.completedAt && idx[dayKey(new Date(t.completedAt))] !== undefined) series[idx[dayKey(new Date(t.completedAt))]].tasks++;
  });
  store.getActivity().forEach((a) => {
    if (a.type === "automation" && idx[dayKey(new Date(a.at))] !== undefined) series[idx[dayKey(new Date(a.at))]].automations++;
  });

  const won = leads.filter((l) => l.status === "won").length;
  const activeEmployees = employees.getEmployees().filter((e) => e.enabled).length;
  res.json({
    series,
    totals: {
      leads: leads.length,
      leadsNew: leads.filter((l) => l.status === "new").length,
      won,
      conversion: leads.length ? Math.round((won / leads.length) * 100) : null,
      appointments: appts.filter((a) => a.status !== "cancelled").length,
      upcoming: appts.filter((a) => a.status === "booked" && new Date(a.startsAt) > now).length,
      postsPublished: posts.filter((p) => p.status === "published").length,
      postsScheduled: posts.filter((p) => p.status === "scheduled").length,
      drafts: posts.filter((p) => p.status === "draft").length,
      // Failures are the one genuinely queryable "needs a human" signal in
      // the product — markFailed stamps failedAt and failureReason, so this
      // is real rather than inferred.
      postsFailed: posts.filter((p) => p.status === "failed").length,
      activeEmployees,
      workflows: store.getCol("workflows").filter((w) => w.enabled).length,
      callsHandled: (() => { try { return require("./src/voice").listCalls(500).filter((c) => new Date(c.at || c.startedAt || 0).getTime() > Date.now() - 30 * 864e5).length; } catch { return 0; } })(),
      revenue: null,   // honest: no payments integration yet
    },
  });
});

// Daily report: written by Claude in live mode, deterministic from real data otherwise.
// This is Darcy's job — switched off means no report.
// Darcy's prose comes from Claude, which takes seconds. The Command Centre asks
// for ?quick=1 first so the page can paint immediately off the same facts, then
// asks again without it and swaps the prose in when it lands.
app.get("/api/report", async (req, res) => {
  const darcy = employees.getState("manager");
  if (!darcy.enabled) {
    return res.json({ report: "Darcy (your Business Manager) is switched off — enable them in AI Employees and the daily report comes back.", facts: null, by: "off" });
  }
  const posts = store.getPosts();
  const leads = store.getCol("leads");
  const appts = store.getCol("appointments");
  const now = new Date();
  const dayAgo = new Date(now.getTime() - 86400e3);
  const facts = {
    business: store.getProfile().configured ? store.getProfile().name : null,
    publishedToday: posts.filter((p) => p.publishedAt && new Date(p.publishedAt) > dayAgo).length,
    scheduledAhead: posts.filter((p) => p.status === "scheduled").length,
    drafts: posts.filter((p) => p.status === "draft").length,
    newLeads: leads.filter((l) => new Date(l.createdAt) > dayAgo).length,
    staleLeads: leads.filter((l) => ["new", "contacted"].includes(l.status) && new Date(l.createdAt) < new Date(now - 3 * 86400e3)).length,
    overdueFollowUps: leads.reduce((n, l) => n + (l.followUps || []).filter((f) => !f.done && new Date(f.due) < now).length, 0),
    upcomingAppts: appts.filter((a) => a.status === "booked" && new Date(a.startsAt) > now && new Date(a.startsAt) < new Date(now.getTime() + 7 * 86400e3)).length,
  };

  // The written report is a billable action; the quick facts-only version
  // (which the Command Centre hits on every load) is free, so simply opening
  // the dashboard never costs the customer anything.
  if (engine.mode() === "live" && !req.query.quick) {
    try {
      /* This called Anthropic with no budget check — the only AI call in the
         product that did. There is no rate limit on authenticated routes
         either, so a loop on this endpoint was an uncapped Opus loop. */
      const reportModel = require("./src/models").LIGHT_ID; // a short report: the light tier is plenty
      const allowed = budget.canSpend("claude.message", 1, reportModel);
      if (!allowed.ok) {
        return res.json({ report: `I can't write today's report right now — ${allowed.reason}`, facts });
      }
      const Anthropic = require("@anthropic-ai/sdk");
      const client = new Anthropic();
      const resp = await client.messages.create({
        model: reportModel,
        max_tokens: 400,
        output_config: { effort: "low" },
        system: "You write a short, friendly daily report for a business owner. 3 short paragraphs max: what happened, what needs attention, one opportunity. Use ONLY the facts given — never invent numbers. Australian tone, no fluff.",
        messages: [{ role: "user", content: JSON.stringify(facts) }],
      });
      budget.record("claude.message", 1, "daily report", reportModel);
      await charge.run("report.generate", { refId: new Date().toISOString().slice(0, 10) }, async () => true);
      return res.json({ report: resp.content.filter((b) => b.type === "text").map((b) => b.text).join("\n"), facts, by: "claude" });
    } catch (e) {
      console.error("report error:", e.message);
    }
  }

  const lines = [];
  lines.push(facts.business ? `Here's where ${facts.business} stands today.` : `Here's where things stand today. (Tip: ingest your website so I can personalise this.)`);
  lines.push(`Last 24h: ${facts.publishedToday} post${facts.publishedToday === 1 ? "" : "s"} published, ${facts.newLeads} new lead${facts.newLeads === 1 ? "" : "s"}. You have ${facts.scheduledAhead} post${facts.scheduledAhead === 1 ? "" : "s"} queued and ${facts.upcomingAppts} appointment${facts.upcomingAppts === 1 ? "" : "s"} in the next 7 days.`);
  const attention = [];
  if (facts.overdueFollowUps) attention.push(`${facts.overdueFollowUps} overdue follow-up${facts.overdueFollowUps === 1 ? "" : "s"}`);
  if (facts.staleLeads) attention.push(`${facts.staleLeads} lead${facts.staleLeads === 1 ? "" : "s"} sitting untouched 3+ days`);
  if (facts.drafts) attention.push(`${facts.drafts} draft post${facts.drafts === 1 ? "" : "s"} awaiting review`);
  lines.push(attention.length ? `Needs attention: ${attention.join(", ")}.` : `Nothing overdue — pipeline and calendar are clean.`);
  if (!facts.scheduledAhead) lines.push(`Opportunity: the posting queue is empty — ask Sage to write next week's content.`);
  else if (facts.newLeads === 0) lines.push(`Opportunity: no new leads in 24h — a fresh post or a follow-up round usually shakes some loose.`);
  res.json({ report: lines.join("\n\n"), facts, by: "rules" });
});

// ---- start -------------------------------------------------------------------

scheduler.start();
require("./src/backup").start();

// ---- crash alerting ----------------------------------------------------------
// A crash gets logged, and (when SMTP is set up) emailed to the team — at
// most one email per 10 minutes so a crash-loop doesn't flood the inbox.
let lastAlert = 0;
function alertError(kind, err) {
  const msg = `${kind}: ${err && err.stack ? err.stack.split("\n").slice(0, 4).join("\n") : err}`;
  console.error(msg);
  try {
    // The activity log is a 500-entry ring buffer holding the business's own
    // history. This used to write one entry per crash with no limit, so a
    // crash loop wiped it: on 2026-12-05 the HQ account's entire log became
    // 500 identical EPIPE lines written inside 670ms, and every lead, post
    // and appointment event in it was evicted. The email was already
    // rate-limited; the write was not. Repeats of the same error now collapse
    // to one entry a minute, so operational noise can't bury the record of
    // what the business actually did.
    const text = `Server error — ${String((err && err.message) || err).slice(0, 140)}`;
    tenant.run(tenant.MAIN, () => store.logActivityThrottled("system", text));
    if (Date.now() - lastAlert > 10 * 60 * 1000) {
      lastAlert = Date.now();
      require("./src/notify").sendToTeam("HarperLinks server error", msg).catch(() => {});
    }
  } catch { /* alerting must never crash the crash handler */ }
}
process.on("uncaughtException", (e) => alertError("uncaughtException", e));
process.on("unhandledRejection", (e) => alertError("unhandledRejection", e));

const httpServer = app.listen(PORT, () => {
  console.log(`HarperLinks Automation running at http://localhost:${PORT}`);
  console.log(`Mode: ${engine.mode() === "live" ? "LIVE (Claude)" : "DEMO (no API key — demo brain active)"}`);
});
require("./src/voice").attach(httpServer);
