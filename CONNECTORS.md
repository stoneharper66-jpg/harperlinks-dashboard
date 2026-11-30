# Connectors

How HarperLinks holds a customer's keys, and how to add another service.

## The one rule

**A credential is only ever read through `src/credentials.js`.** Nothing else
reads `process.env` for a service key, and nothing else writes a store of its
own. Three parallel half-systems is how this got broken the first time: the
setup screen encrypted keys into a collection nobody read, each client read
`.env` instead, and so a customer could paste a perfectly good Twilio token,
see "Connected", and be told "Twilio is not configured" a second later.

Resolution order for every field:

1. what this account saved in **Connections**
2. the `.env` variable named in `src/connector-defs.js`
3. the field's default, or empty

## The files

```
src/connector-defs.js    every connector declared once — fields, env names, scope
src/credentials.js       the store: encrypt, decrypt, merge with env, probe
src/connector-setup.js   the API: list, test, save, remove, OAuth URLs
public/connector-setup.js the setup window and the cards on Connections
```

A client (`src/twilio.js`, `src/shopify.js`, …) does exactly one thing:

```js
function config() {
  return require("./credentials").get("twilio");
}
```

## Scope

| scope     | lives in                              | used for                          |
|-----------|---------------------------------------|-----------------------------------|
| `account` | `data/accounts/<id>/connector-configs.json` | the customer's own Twilio, Shopify, WordPress … |
| `global`  | `data/connector-configs.json`         | our Stripe key, our SMTP login, the Google app  |

Account-scoped means one customer's token is unreachable from another
customer's session — the store picks the folder from the authenticated
request's tenant context, so there is no code path that crosses accounts.

## Who can touch what

- `group: "customer"` — the customer connects it themselves, and you can too.
- `group: "hq"` — HarperLinks' own plumbing. Admin only, enforced server-side
  in `appOr403`, and filtered out of `GET /api/apps` for everyone else.

## Testing before saving

`POST /api/apps/:id/setup` never writes first. It runs the connector's real
health check against the credentials being offered — `credentials.probe()`
puts them in front of `get()` for the length of that one call — and only
stores them if the service answered. A failure returns what the service
actually said, with a plain-English line in front of it.

**A health check must use the credentials.** Three of them didn't:

- WordPress fetched `/wp-json` with no auth and ignored the status code, so
  any URL returning JSON passed. It calls `/users/me?context=edit` now.
- Video AI counted finished jobs in our own database. It pings the provider.
- WhatsApp went through `listTemplates()`, which swallows its own errors and
  returns `[]`, so a dead token read as "connected, 0 templates".

If you can't check a credential for real, say so (see `gcal.appHealth`) rather
than returning `connected: true`.

## Encryption

Secret fields are AES-256-CBC encrypted at rest and never sent back to the
browser — the UI gets `isSet: true` and nothing else. The key is
`ENCRYPTION_KEY` if set, otherwise 32 bytes generated once into
`data/credential-key` (mode 0600).

The old code fell back to `crypto.randomBytes()` **per boot**, which silently
made every saved credential undecryptable on the next restart — on Railway,
that's every deploy. A value that won't decrypt now reads as "not set" instead
of throwing.

## Adding a connector

1. Declare it in `src/connector-defs.js` — name, scope, group, fields, the
   `.env` variable each field falls back to, and `secret: true` on anything
   sensitive (the name is also checked, so `apiToken` is encrypted either way).
2. Point `CLIENTS` in `src/connector-setup.js` at a module with an
   `async health()` returning `{ connected, reason }`. Make it use the
   credentials.
3. Have the client's `config()` call `credentials.get("<id>")`.

That's the whole job. The card, the form, encryption, the test-before-save and
the honest status all follow from the declaration.

## API

| route | who | does |
|---|---|---|
| `GET /api/apps` | anyone signed in | every app they may manage, with real status |
| `GET /api/apps/:id` | ″ | one app, fields included, secrets never |
| `POST /api/apps/:id/test` | ″ | check these details, save nothing |
| `POST /api/apps/:id/setup` | ″ | check, then save only if it answered |
| `DELETE /api/apps/:id` | ″ | forget the saved copy (an `.env` value survives, and it says so) |
| `GET /api/apps/:id/oauth-url` | ″ | consent URL for an OAuth connector |
| `GET/POST/DELETE /api/connectors` | admin | outgoing webhooks (Zapier, Make, n8n) |

`/api/connectors` is webhooks, not apps. They used to share the path, and the
app registry won — which is why the webhook list rendered rows of
"Stripe · undefined · never fired yet" and its delete button 400'd.

## Google Calendar

A customer can't authorise anything until HarperLinks has registered a Google
Cloud app, so `gcal` declares `needs: "google-app"` and its card says so
instead of showing a button that cannot work. Set the HQ one up once:

1. Google Cloud Console → APIs & Services → Credentials → Create OAuth client
   ID → Web application
2. Authorised redirect URI:
   `https://harperlinks-dashboard-production.up.railway.app/api/gcal/callback`
3. Paste the client ID and secret into **Connections → HarperLinks HQ →
   Google app**

Google won't confirm a client ID and secret outside a real sign-in, so that
save is a format check and says so. The first real connect is the true test.

## Troubleshooting

**"Connected · set on the server"** — the value came from `.env`, not from the
dashboard. Disconnect won't clear it; change the environment variable.

**Everything disconnected after a deploy** — `ENCRYPTION_KEY` changed, or the
data volume holding `credential-key` was replaced. Credentials read as missing
rather than erroring; they have to be re-entered.

**A customer sees no HQ cards** — that's correct. They're admin-only.
