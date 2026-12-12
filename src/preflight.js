// Is this install actually ready for a paying customer?
//
// Every check here is something that fails SILENTLY in production. Nothing
// crashes, nothing 500s, the dashboard looks perfectly fine — and then the
// first real customer hits it and can't get in, or never gets their email,
// or pays and no account appears. The whole point is to find those before a
// person does.
//
// Rules for a check:
//   - it reports what IS, never what we hope is
//   - "fail" means a customer would be hurt; "warn" means we would be
//   - every not-ok check says what to do about it, in one line
//   - no secret values, ever. Whether a key is set, never what it is.

const catalog = require("./credits/catalog");

const OK = "ok", WARN = "warn", FAIL = "fail";

function has(name) {
  return !!String(process.env[name] || "").trim();
}

/**
 * @param {object} deps  injected so this is testable without a live server:
 *   { notify, credentials, ghlHealth, store, auth }
 */
async function run(deps) {
  const { notify, credentials, ghlHealth, store, auth } = deps;
  const checks = [];
  const add = (c) => checks.push(c);

  // ---- the customer can get back in ----------------------------------------
  const baseUrl = require("./base-url").publicBaseUrl();
  add({
    id: "base-url",
    title: "Public address",
    state: baseUrl ? OK : FAIL,
    detail: baseUrl
      ? `Links we email point at ${baseUrl}`
      : "Not configured, so we refuse to send password-reset emails at all and account links have no domain on them.",
    fix: baseUrl ? null : "Set PUBLIC_BASE_URL in Railway to https://your-dashboard-domain (no trailing slash).",
  });

  // ---- we can reach them ---------------------------------------------------
  let emailOk = false;
  try { emailOk = !!notify.configured(); } catch { emailOk = false; }
  add({
    id: "email",
    title: "Sending email",
    state: emailOk ? OK : FAIL,
    detail: emailOk
      ? "Password resets, welcomes and handovers will send."
      : "Nothing we send would reach anyone — including a customer's password reset.",
    fix: emailOk ? null : "Set RESEND_API_KEY in Railway. Railway blocks SMTP, so Resend is the only route out.",
  });

  // ---- money turns into an account ----------------------------------------
  let webhookSecret = false;
  try {
    webhookSecret = !!(credentials.get("stripe") || {}).webhookSecret || has("STRIPE_WEBHOOK_SECRET");
  } catch { webhookSecret = has("STRIPE_WEBHOOK_SECRET"); }
  add({
    id: "stripe-webhook",
    title: "Stripe webhook",
    state: webhookSecret ? OK : WARN,
    detail: webhookSecret
      ? "Signed deliveries from Stripe will be accepted."
      : "No signing secret, so every delivery from Stripe is refused — a card would be charged and no account would appear.",
    fix: webhookSecret ? null : "Only needed if customers buy from the website. Paste the signing secret into HQ → Connections → Stripe.",
  });
  add({
    id: "stripe-key",
    title: "Stripe key",
    state: has("STRIPE_SECRET_KEY") ? OK : WARN,
    detail: has("STRIPE_SECRET_KEY")
      ? "Checkout links and in-dashboard purchases can be created."
      : "Nobody can buy a plan, a top-up or a Launch Pack.",
    fix: has("STRIPE_SECRET_KEY") ? null : "Set STRIPE_SECRET_KEY in Railway. Not needed if you only set accounts up by hand.",
  });

  // ---- the AI team can think ----------------------------------------------
  add({
    id: "anthropic",
    title: "AI engine",
    state: has("ANTHROPIC_API_KEY") ? OK : FAIL,
    detail: has("ANTHROPIC_API_KEY")
      ? "The AI team is live."
      : "Running on the demo brain — every customer gets canned answers, not their own.",
    fix: has("ANTHROPIC_API_KEY") ? null : "Set ANTHROPIC_API_KEY in Railway.",
  });

  // ---- posts can actually leave the building -------------------------------
  let engine = { connected: false };
  try { engine = await ghlHealth(); } catch { engine = { connected: false }; }
  add({
    id: "publishing",
    title: "Publishing engine",
    state: engine.connected ? OK : WARN,
    detail: engine.connected
      ? `Connected${engine.accounts ? ` · ${engine.accounts.length} social account(s) linked` : ""}.`
      : "Not reachable, so Connections offers no Connect buttons and scheduled posts stay as previews.",
    fix: engine.connected ? null : "Check the GoHighLevel token in HQ → Connections.",
  });

  // Being up is not the same as being allowed. Our token could list the
  // accounts already connected and nothing else, so a customer could sign in
  // to Instagram, authorise, and have step 2 of the OAuth refuse them. That
  // looks exactly like the product crashing, and it answered "connected" to
  // every check we had.
  if (deps.ghlCapabilities) {
    let cap = { canConnect: false, missingScopes: [] };
    try { cap = await deps.ghlCapabilities(); } catch { /* reported as not-allowed */ }
    add({
      id: "publishing-scopes",
      title: "Publishing engine permissions",
      state: cap.canConnect ? OK : FAIL,
      detail: cap.canConnect
        ? "The token can finish a social connection."
        : "The token can't finish a social connection. A customer would sign in to Instagram, authorise, and then be refused at the last step.",
      fix: cap.canConnect ? null
        : `In GoHighLevel → Settings → Private Integrations, edit the token and tick: ${
            [...new Set(cap.missingScopes)].join(", ") || "socialplanner/oauth.readonly, socialplanner/oauth.write"
          }. Then paste the new token into HQ → Connections.`,
    });
  }

  // ---- the shared inbox ----------------------------------------------------
  // Separate from the social scopes above: conversations are a different grant
  // on the same token, and the inbox has its own reason to be dark that has
  // nothing to do with permissions (see the isolation rule in src/inbox.js).
  if (deps.inboxAvailability) {
    let inb = { available: false, reason: "unknown" };
    try { inb = await deps.inboxAvailability(); } catch (e) { inb = { available: false, reason: "error", message: e.message }; }
    const shared = inb.reason === "shared-location";
    add({
      id: "inbox",
      title: "Shared inbox (DMs, SMS, email)",
      state: inb.available ? OK : WARN,
      detail: inb.available
        ? "Messages can be read and answered from the dashboard."
        : shared
          ? "Off by design: on HarperLinks' shared location we can't tell one customer's conversations from another's, so we don't read any."
          : inb.message || "Not available.",
      fix: inb.available ? null
        : shared
          ? "Working as intended. A customer needs their own GoHighLevel location for an inbox — nothing to fix here."
          : `Add these scopes to the Private Integration token: ${
              (inb.missingScopes || ["conversations.readonly", "conversations/message.readonly", "conversations/message.write"]).join(", ")
            }.`,
    });
  }

  // ---- their data survives a restart --------------------------------------
  // Railway's filesystem is ephemeral unless a volume is mounted. Without
  // one, every customer's posts, leads and credits vanish on the next deploy
  // — and nothing anywhere says so.
  const dataDir = String(process.env.HARPERLINKS_DATA_DIR || "").trim();
  add({
    id: "data-dir",
    title: "Where customer data lives",
    state: dataDir ? OK : FAIL,
    detail: dataDir
      ? `Writing to ${dataDir}`
      : "Writing inside the app folder, which Railway wipes on every deploy — customers would lose everything on your next push.",
    fix: dataDir ? null : "Mount a Railway volume and set HARPERLINKS_DATA_DIR to its path.",
  });

  // ---- is there a ceiling on the actual bill? ------------------------------
  // The per-account cap is tenant-scoped, so it limits a customer, not the
  // invoice. This is the only number that limits the invoice.
  {
    let plat = null;
    try { plat = require("./budget").platformStatus(); } catch { /* reported as unset */ }
    const capped = plat && plat.configured;
    add({
      id: "platform-cap",
      title: "Total AI spend ceiling",
      state: capped ? OK : WARN,
      detail: capped
        ? `A$${plat.cap} a month across every account — A$${plat.spent.toFixed(2)} used so far.`
        : "No ceiling on the total bill. The A$ cap in Settings is PER ACCOUNT, so five customers is five times it.",
      fix: capped ? null
        : "Set PLATFORM_MONTHLY_CAP_AUD in Railway. Deliberately not defaulted — a guessed number would one day cut off a paying customer.",
    });
  }

  // ---- the paywall is a decision, not an accident --------------------------
  add({
    id: "enforce-credits",
    title: "Credit enforcement",
    state: catalog.FLAGS.enforceCredits ? OK : WARN,
    detail: catalog.FLAGS.enforceCredits
      ? "Customers out of credits are refused non-essential work."
      : "Credits are counted but never refused — a customer on Starter can use an unlimited amount.",
    fix: catalog.FLAGS.enforceCredits ? null : "Deliberate for now. Flip catalog.FLAGS.enforceCredits when you want the paywall real.",
  });

  // ---- every customer account is actually usable ---------------------------
  // The three things a customer notices on day one, checked per account
  // rather than in general: a plan on the record, credits in the ledger, and
  // a team that is switched on.
  const accounts = [];
  try {
    const ledger = require("./credits/ledger");
    const employees = require("./employees");
    const tenant = require("./tenant");
    for (const u of auth.getUsers().filter((x) => x.role !== "admin" && !x.ownerId)) {
      const a = await tenant.run(u.accountId, async () => ({
        credits: ledger.balance(),
        granted: ledger.hasEverBeenGranted(),
        onDuty: employees.getEmployees().filter((e) => e.enabled).length,
      }));
      const problems = [];
      if (!u.plan) problems.push("no plan on the record — they read as the catalog default everywhere");
      if (!a.granted) problems.push("never granted credits — their bar opens on zero");
      if (!a.onDuty) problems.push("no AI employees on duty");
      accounts.push({
        email: u.email,
        accountId: u.accountId,
        plan: u.plan || null,
        planStatus: u.planStatus || null,
        credits: a.credits,
        onDuty: a.onDuty,
        problems,
      });
    }
  } catch (e) {
    accounts.push({ email: "—", problems: [`Couldn't read accounts: ${e.message}`] });
  }

  const broken = accounts.filter((a) => a.problems.length);
  add({
    id: "accounts",
    title: "Customer accounts",
    state: !accounts.length ? WARN : broken.length ? FAIL : OK,
    detail: !accounts.length
      ? "No customer accounts yet."
      : broken.length
        ? `${broken.length} of ${accounts.length} would open to something broken: ` +
          broken.map((a) => `${a.email} (${a.problems.join("; ")})`).join(" · ")
        : `${accounts.length} account(s), all with a plan, credits and a team on duty.`,
    fix: broken.length ? "Open HQ → Customer Accounts, click their plan pill and save it — that writes the plan and grants the first month." : null,
    accounts,
  });

  const worst = checks.some((c) => c.state === FAIL) ? FAIL
    : checks.some((c) => c.state === WARN) ? WARN : OK;

  return {
    ok: worst === OK,
    state: worst,
    ready: !checks.some((c) => c.state === FAIL),
    checks,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = { run, OK, WARN, FAIL };
