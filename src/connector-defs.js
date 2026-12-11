// Every integration HarperLinks can hold credentials for, declared once.
//
// This file is data, not behaviour, so both the credential store
// (src/credentials.js) and the setup API (src/connector-setup.js) can read it
// without requiring each other. Each client (src/twilio.js, src/shopify.js, …)
// asks credentials.get("<id>") and gets back exactly the fields named here.
//
// Field shape:
//   name         the key the client reads, and the key we store
//   label        what the person setting it up sees
//   type         text | password | url | tel | select — drives the input
//   env          the .env variable that fills this field when nothing is saved
//   secret       true  ⇒ encrypted at rest, never sent back to the browser
//   optional     true  ⇒ the connector counts as configured without it
//
// scope:
//   account   each customer holds their own (the normal case)
//   global    one setting for all of HarperLinks — our own plumbing
//
// `needs` names another connector that has to be set up first. Google Calendar
// is the live example: a customer can't authorise anything until HarperLinks
// has registered a Google app, so the card says that instead of showing a
// button that cannot work.

const CONNECTORS = {
  gcal: {
    name: "Google Calendar",
    category: "calendar",
    group: "customer",
    scope: "account",
    description: "Bookings go into your calendar; busy times can't be booked",
    setupMethod: "oauth",
    oauth: { provider: "google", scopes: ["https://www.googleapis.com/auth/calendar"] },
    needs: "google-app",
    instructions: "Click Connect and approve it on Google's own screen. We never see your password.",
    fields: [],
  },

  "google-app": {
    name: "Google app (HQ)",
    category: "calendar",
    group: "hq",
    scope: "global",
    description: "The Google Cloud app every customer's calendar sign-in runs through",
    setupMethod: "api-key",
    instructions:
      "Google Cloud Console → APIs & Services → Credentials → Create OAuth client ID (Web application). " +
      "Add the redirect URI below to the client's Authorised redirect URIs, then paste the ID and secret here. " +
      "Also add <your dashboard address>/api/oauth/callback as a second redirect URI, and switch on the " +
      "Google Analytics Data, Google Analytics Admin, Search Console and Gmail APIs. " +
      "Set this up once and every customer can connect their calendar, Analytics, Search Console and Gmail in one click.",
    fields: [
      { name: "clientId", label: "Client ID", type: "text", env: "GOOGLE_CLIENT_ID", placeholder: "…apps.googleusercontent.com" },
      { name: "clientSecret", label: "Client secret", type: "password", env: "GOOGLE_CLIENT_SECRET", secret: true },
      { name: "redirectUri", label: "Redirect URI", type: "url", env: "GOOGLE_REDIRECT_URI", placeholder: "https://…/api/gcal/callback" },
    ],
  },

  /* ---- sign in with Google / Microsoft / Xero / Intuit ------------------
     The flow, tokens and live checks are in src/oauth-apps.js. Each one
     waits on its HQ app (needs:), the same way Google Calendar does. */
  ga: {
    name: "Google Analytics",
    category: "analytics",
    group: "customer",
    scope: "account",
    description: "Website visitors, sessions and page views on your Analytics page",
    setupMethod: "oauth",
    needs: "google-app",
    instructions: "Click Connect and sign in with the Google account that owns your website's Analytics. Read-only: we can see your numbers, never change them.",
    fields: [],
  },
  gsc: {
    name: "Search Console",
    category: "analytics",
    group: "customer",
    scope: "account",
    description: "How often you show up on Google, and how many people click",
    setupMethod: "oauth",
    needs: "google-app",
    instructions: "Click Connect and sign in with the Google account that verified your site in Search Console. Read-only.",
    fields: [],
  },
  gmail: {
    name: "Gmail",
    category: "email",
    group: "customer",
    scope: "account",
    description: "Your business inbox: see what's waiting and reply from here",
    setupMethod: "oauth",
    needs: "google-app",
    instructions: "Click Connect and sign in with your business Gmail. We read your inbox and send only the replies you approve.",
    fields: [],
  },
  outlook: {
    name: "Outlook",
    category: "email",
    group: "customer",
    scope: "account",
    description: "Your Microsoft 365 or Outlook.com inbox",
    setupMethod: "oauth",
    needs: "microsoft-app",
    instructions: "Click Connect and sign in with your business Microsoft account. We read your inbox and send only the replies you approve.",
    fields: [],
  },
  xero: {
    name: "Xero",
    category: "payments",
    group: "customer",
    scope: "account",
    description: "Your real income, straight from your books",
    setupMethod: "oauth",
    needs: "xero-app",
    instructions: "Click Connect, sign in to Xero and tick your business. Read-only: we never create or change anything in your books.",
    fields: [],
  },
  quickbooks: {
    name: "QuickBooks",
    category: "payments",
    group: "customer",
    scope: "account",
    description: "Your real income, straight from your books",
    setupMethod: "oauth",
    needs: "intuit-app",
    instructions: "Click Connect, sign in to QuickBooks and pick your company.",
    fields: [],
  },
  square: {
    name: "Square",
    category: "payments",
    group: "customer",
    scope: "account",
    description: "Card payments and sales from your Square terminal",
    setupMethod: "api-key",
    instructions:
      "In Square: developer.squareup.com → Applications → open (or create) an app → Credentials → Production access token. " +
      "Paste it here. We only read payments and locations.",
    fields: [
      { name: "accessToken", label: "Access token", type: "password", env: "SQUARE_ACCESS_TOKEN", secret: true, placeholder: "EAAA…" },
    ],
  },

  "microsoft-app": {
    name: "Microsoft app (HQ)",
    category: "email",
    group: "hq",
    scope: "global",
    description: "The Microsoft app every customer's Outlook sign-in runs through",
    setupMethod: "api-key",
    instructions:
      "portal.azure.com → App registrations → New registration. Supported account types: any organisational directory and personal Microsoft accounts. " +
      "Redirect URI (Web): <your dashboard address>/api/oauth/callback. Then Certificates & secrets → New client secret. " +
      "API permissions (Microsoft Graph, delegated): offline_access, User.Read, Mail.ReadWrite, Mail.Send.",
    fields: [
      { name: "clientId", label: "Application (client) ID", type: "text", env: "MS_CLIENT_ID" },
      { name: "clientSecret", label: "Client secret value", type: "password", env: "MS_CLIENT_SECRET", secret: true },
    ],
  },
  "xero-app": {
    name: "Xero app (HQ)",
    category: "payments",
    group: "hq",
    scope: "global",
    description: "The Xero app every customer's Xero sign-in runs through",
    setupMethod: "api-key",
    instructions:
      "developer.xero.com → My Apps → New app → Web app. Redirect URI: <your dashboard address>/api/oauth/callback. " +
      "Then Configuration → Generate a secret, and paste the client ID and secret here.",
    fields: [
      { name: "clientId", label: "Client ID", type: "text", env: "XERO_CLIENT_ID" },
      { name: "clientSecret", label: "Client secret", type: "password", env: "XERO_CLIENT_SECRET", secret: true },
    ],
  },
  "intuit-app": {
    name: "Intuit app (HQ)",
    category: "payments",
    group: "hq",
    scope: "global",
    description: "The Intuit app every customer's QuickBooks sign-in runs through",
    setupMethod: "api-key",
    instructions:
      "developer.intuit.com → Dashboard → Create an app → QuickBooks Online and Payments, scope Accounting. " +
      "Keys & credentials → Production → add the redirect URI <your dashboard address>/api/oauth/callback, then paste the client ID and secret here.",
    fields: [
      { name: "clientId", label: "Client ID", type: "text", env: "INTUIT_CLIENT_ID" },
      { name: "clientSecret", label: "Client secret", type: "password", env: "INTUIT_CLIENT_SECRET", secret: true },
    ],
  },

  twilio: {
    name: "Twilio",
    category: "communication",
    group: "customer",
    // Nothing in the product uses it yet (no AI tool, routes are
    // admin-only), so customers don't see a card that would do nothing.
    notYet: true,
    scope: "account",
    description: "Phone calls and SMS — what Harper answers on",
    setupMethod: "api-key",
    instructions:
      "Twilio Console → Account Info: copy the Account SID and Auth Token. The number must be one you own in Twilio, in +61… form.",
    fields: [
      { name: "accountSid", label: "Account SID", type: "text", env: "TWILIO_ACCOUNT_SID", placeholder: "AC…" },
      { name: "authToken", label: "Auth token", type: "password", env: "TWILIO_AUTH_TOKEN", secret: true },
      { name: "fromNumber", label: "Twilio number", type: "tel", env: "TWILIO_FROM_NUMBER", placeholder: "+61…" },
    ],
  },

  whatsapp: {
    name: "WhatsApp Business",
    category: "communication",
    group: "customer",
    // Nothing in the product uses it yet (no AI tool, routes are
    // admin-only), so customers don't see a card that would do nothing.
    notYet: true,
    scope: "account",
    description: "Customer messaging over WhatsApp",
    setupMethod: "api-key",
    instructions:
      "Meta for Developers → your app → WhatsApp → API Setup. The phone number ID and business account ID are on that page; " +
      "generate a permanent token under System Users rather than using the temporary one.",
    fields: [
      { name: "businessAccountId", label: "Business account ID", type: "text", env: "WHATSAPP_BUSINESS_ACCOUNT_ID" },
      { name: "phoneNumberId", label: "Phone number ID", type: "text", env: "WHATSAPP_PHONE_NUMBER_ID" },
      { name: "apiToken", label: "Permanent token", type: "password", env: "WHATSAPP_BUSINESS_API_TOKEN", secret: true },
      // Meta signs every webhook with this (X-Hub-Signature-256). When set,
      // unsigned or wrongly signed posts are refused.
      { name: "appSecret", label: "App secret", type: "password", env: "WHATSAPP_APP_SECRET", secret: true, optional: true },
    ],
  },

  shopify: {
    name: "Shopify",
    category: "ecommerce",
    group: "customer",
    // Nothing in the product uses it yet (no AI tool, routes are
    // admin-only), so customers don't see a card that would do nothing.
    notYet: true,
    scope: "account",
    description: "Products, orders and customers from your store",
    setupMethod: "api-key",
    instructions:
      "Shopify Admin → Settings → Apps and sales channels → Develop apps → Create an app. " +
      "Give it read access to products, orders and customers, install it, then copy the Admin API access token (shpat_…).",
    fields: [
      { name: "storeUrl", label: "Store URL", type: "url", env: "SHOPIFY_STORE_URL", placeholder: "https://yourshop.myshopify.com" },
      { name: "accessToken", label: "Admin API access token", type: "password", env: "SHOPIFY_ACCESS_TOKEN", secret: true, placeholder: "shpat_…" },
    ],
  },

  wordpress: {
    name: "WordPress",
    category: "website",
    group: "customer",
    // Nothing in the product uses it yet (no AI tool, routes are
    // admin-only), so customers don't see a card that would do nothing.
    notYet: true,
    scope: "account",
    description: "Publishing posts and pages to your site",
    setupMethod: "api-key",
    instructions:
      "In WordPress: Users → Profile → Application Passwords. Add one called HarperLinks and copy the password it shows " +
      "(it is shown once). Use your normal WordPress username.",
    fields: [
      { name: "siteUrl", label: "Site URL", type: "url", env: "WORDPRESS_SITE_URL", placeholder: "https://yoursite.com" },
      { name: "username", label: "Username", type: "text", env: "WORDPRESS_USERNAME" },
      { name: "apiToken", label: "Application password", type: "password", env: "WORDPRESS_API_TOKEN", secret: true },
    ],
  },

  videoai: {
    name: "Video AI",
    category: "media",
    group: "hq",   // see NOT-YET note below — nothing in the product can invoke it
    scope: "account",
    description: "Turning scripts into finished video",
    setupMethod: "api-key",
    instructions: "Paste the API key from whichever video provider you use. Nothing renders until this is set.",
    fields: [
      { name: "apiKey", label: "API key", type: "password", env: "VIDEO_AI_API_KEY", secret: true },
      {
        name: "provider", label: "Provider", type: "select",
        options: ["synthesia", "runway", "elevenlabs"], default: "synthesia", env: "VIDEO_AI_PROVIDER",
      },
    ],
  },

  ghl: {
    name: "Publishing engine (GoHighLevel)",
    category: "publishing",
    // HQ-only on purpose: the white-label rule is that a customer never sees
    // GoHighLevel. They see Instagram and Facebook; this is what makes those
    // work, and the HarperLinks team sets it up during handover.
    group: "hq",
    scope: "account",
    storage: "ghl-legacy",
    // The founding account may fall back to .env — a customer account must
    // never inherit HQ's token, which is what a plain env fallback would do.
    envMainOnly: true,
    description: "What actually posts to Instagram, Facebook, TikTok and the rest",
    setupMethod: "api-key",
    instructions:
      "GoHighLevel → Settings → Private Integrations → create a token with socialplanner/post.write and " +
      "socialplanner/account.readonly. The location id is in the dashboard URL: " +
      "app.gohighlevel.com/v2/location/<THIS>/dashboard. Connect this and the social cards above come alive.",
    fields: [
      { name: "token", label: "Private integration token", type: "password", env: "GHL_TOKEN", secret: true, placeholder: "pit-…" },
      { name: "locationId", label: "Location ID", type: "text", env: "GHL_LOCATION_ID" },
    ],
  },

  stripe: {
    name: "Stripe (HQ)",
    category: "billing",
    group: "hq",
    scope: "global",
    description: "HarperLinks' own payment processing",
    setupMethod: "api-key",
    instructions:
      "Secret key: Stripe → Developers → API keys (a restricted key is enough). " +
      "Signing secret: Stripe → Developers → Webhooks → Add endpoint, URL " +
      "https://harperlinks-dashboard-production.up.railway.app/api/stripe/webhook, " +
      "event checkout.session.completed — then copy the whsec_ it shows.",
    fields: [
      { name: "secretKey", label: "Secret key", type: "password", env: "STRIPE_SECRET_KEY", secret: true, placeholder: "sk_live_… or rk_live_…" },
      // Without this, a payment doesn't create the customer's account — the
      // handler is built and signature-verified, it just has nothing to
      // verify against. Optional so Stripe still counts as connected on the
      // key alone, which is what billing itself needs.
      { name: "webhookSecret", label: "Webhook signing secret", type: "password", env: "STRIPE_WEBHOOK_SECRET", secret: true, optional: true, placeholder: "whsec_…",
        warnWhenEmpty: "Payments work, but a new customer's account won't be created automatically until this is set." },
    ],
  },

  github: {
    name: "GitHub (HQ)",
    category: "websites",
    group: "hq",
    scope: "global",
    description: "Websites HarperLinks builds for done-for-you customers. The dashboard pulls each site from its repo and hosts it with their AI buddy.",
    setupMethod: "api-key",
    instructions:
      "GitHub → Settings → Developer settings → Fine-grained tokens → Generate. " +
      "Give it access to the customer-site repos with Repository permissions → Contents: Read-only. " +
      "Then connect each customer's repo from HQ → Customer Accounts → Manage → Website.",
    fields: [
      { name: "token", label: "Access token", type: "password", env: "GITHUB_TOKEN", secret: true, placeholder: "github_pat_…" },
    ],
  },

  resend: {
    name: "Email (Resend)",
    category: "communication",
    group: "hq",
    scope: "global",
    description: "How HarperLinks' emails actually leave the building",
    setupMethod: "api-key",
    // Railway blocks outbound SMTP, so Gmail can never be reached from the
    // deployed app however correct the password is. Resend goes out over
    // HTTPS, which nothing blocks, and sends from our own domain.
    instructions:
      "resend.com → sign up free → API Keys → Create. Then Domains → Add harperlinks.com and put the " +
      "three records it gives you into Namecheap's Advanced DNS. Until the domain is verified, leave " +
      "the From address as onboarding@resend.dev — it only reaches your own address, which is enough to test.",
    fields: [
      { name: "apiKey", label: "API key", type: "password", env: "RESEND_API_KEY", secret: true, placeholder: "re_…" },
      { name: "from", label: "From address", type: "text", env: "RESEND_FROM",
        default: "HarperLinks <onboarding@resend.dev>", placeholder: "HarperLinks <hello@harperlinks.com>" },
    ],
  },

  smtp: {
    name: "Email (SMTP)",
    category: "communication",
    group: "hq",
    scope: "global",
    description: "A mail server login, if you'd rather not use Resend",
    setupMethod: "api-key",
    // Email predates this registry and keeps its own storage (data/smtp.json),
    // because password resets read it before any account context exists.
    // credentials.js maps this id onto that file rather than copying it.
    storage: "smtp-global",
    instructions:
      "Gmail: 2-Step Verification on, then myaccount.google.com/apppasswords → one for Mail. Host " +
      "smtp.gmail.com, port 465, your full address as the user, the 16-character app password as the pass. " +
      "Note: Railway blocks outbound SMTP, so this times out on the live dashboard however right the details are — " +
      "Resend is the one that works there.",
    fields: [
      { name: "host", label: "SMTP host", type: "text", env: "SMTP_HOST", placeholder: "smtp.gmail.com" },
      { name: "port", label: "Port", type: "text", env: "SMTP_PORT", placeholder: "465" },
      { name: "user", label: "Username", type: "text", env: "SMTP_USER", placeholder: "you@yourbusiness.com" },
      { name: "pass", label: "Password", type: "password", env: "SMTP_PASS", secret: true },
    ],
  },
};

// Every account-scoped connector is envMainOnly. Only the founding (MAIN)
// account may fall back to .env; a customer account inheriting HQ's Twilio,
// Square, Shopify, WhatsApp, WordPress or Video AI keys from .env would send
// and read as HarperLinks. credentials.get also treats scope "account" as
// envMainOnly, so a connector added later can't forget the flag.
for (const id of Object.keys(CONNECTORS)) {
  if (CONNECTORS[id].scope === "account") CONNECTORS[id].envMainOnly = true;
}

// A field counts as secret if it says so, or if its name gives it away. The
// name check is the safety net: a new field called "apiToken" is encrypted
// even if whoever added it forgot the flag.
function isSecretField(field) {
  if (field.secret) return true;
  return /token|key|secret|pass/i.test(field.name);
}

function requiredFields(def) {
  return (def.fields || []).filter((f) => !f.optional);
}

module.exports = { CONNECTORS, isSecretField, requiredFields };
