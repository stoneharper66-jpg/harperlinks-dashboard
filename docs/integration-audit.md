# Integration audit — why the social connections fail

Written 2026-12-05. Section 6 of the Connections brief asked for the actual
cause, not nicer error text. This is the cause.

## The short version

**Seven of the eight social platforms fail for one reason, and it is not a
bug in this codebase.** HarperLinks' GoHighLevel Private Integration token is
missing two scopes:

```
socialplanner/oauth.readonly
socialplanner/oauth.write
```

Tick those two in the GoHighLevel Private Integration settings and every
Connect button starts working. No code change will fix it without them.

## Why the audit list mostly doesn't apply

The brief asked me to inspect OAuth config, redirect URLs, client IDs, client
secrets, scopes, callback handling, token exchange, token storage, refresh
tokens, account identification and permission validation — per platform.

**None of those exist in this codebase for these platforms.** There is no
Instagram app, no Facebook app, no TikTok app, no LinkedIn app. We hold no
client IDs, no client secrets, and we expose no redirect URL for them.

Every one of the seven goes through a single call in `src/ghl.js`
(`oauthStart`, ~line 281):

```
GET {GHL_API}/social-media-posting/oauth/{platform}/start
    ?locationId=…&userId=…
Authorization: Bearer <HarperLinks Private Integration token>
Version: v3
```

GoHighLevel owns the app registrations, the consent screens, the redirect
URIs, the token exchange, the storage and the refresh. We read the `Location`
header off that response and hand the URL to the browser. That is the whole
integration.

So the only thing on our side of the line is **which scopes our token carries**.

## Why YouTube looks different

YouTube is not connected through a path we control either. It shows as
connected because the channel was linked inside GoHighLevel's own Social
Planner UI, and `linkedPlatforms()` can *read* that list with
`socialplanner/account.readonly` — a scope the token does have.

So the token can **see** accounts but cannot **link** new ones. That is
exactly the symptom: YouTube (linked elsewhere) reads as connected, and every
Connect button fails.

This also means YouTube is not evidence that publishing works. Reading the
account list and publishing to it are different scopes.

## What I found that IS ours to fix

**1. The connection status can be stale, and the brief forbids that.**
`linkedPlatforms()` returns a cached result. Probing the `main` account just
now returned `platforms: ["instagram","youtube"]` with
`checkedAt: "2026-12-02T00:19:02Z"` — three days old — while
`configured: false`, meaning no credentials were available to verify anything.

The brief says a green status should only appear when the connection has been
verified. Today a platform can show as connected on the strength of a
three-day-old probe taken under different credentials. The status needs to
carry its `checkedAt` and degrade to "last checked X ago" rather than
asserting a live green.

**2. Credentials live only on Railway.** `isConfigured()` is false locally, so
nothing about the live connection state can be verified from a developer
machine or the review harness. Any future diagnostic has to run against the
deployed instance, or report honestly that it could not check.

## What each platform needs, precisely

All seven below are blocked on the same two scopes. Beyond that, each carries
platform-side requirements that are GoHighLevel's to satisfy, not ours —
listed so nobody re-investigates them later.

| Platform | Blocked by | Also requires (GoHighLevel's side) |
|---|---|---|
| Instagram | the two scopes | Business or Creator account linked to a Facebook Page |
| Facebook | the two scopes | A Page you manage; Page-level permissions |
| TikTok | the two scopes | TikTok content-posting approval |
| TikTok Business | the two scopes | Business account |
| LinkedIn | the two scopes | Profile or Company Page; posting ≠ analytics permission |
| Pinterest | the two scopes | Business account |
| Threads | the two scopes | Linked to the Instagram login |
| Google Business | the two scopes | Google Business Profile API access |
| YouTube | *not blocked* | already linked in GHL's Social Planner |

## The one instruction that matters

GoHighLevel → Settings → Private Integrations → the HarperLinks integration →
enable:

- `socialplanner/oauth.readonly`
- `socialplanner/oauth.write`

Keep the existing `socialplanner/account.readonly` and
`socialplanner/post.write`.

There is no callback URL to configure on our side, because we do not host one
for these platforms. Any instruction telling you to set a redirect URI in a
Meta or TikTok developer console would be wrong for this architecture.

## Honest note on scope of the rest of the brief

The Connections brief also asks for a nine-tab hub, a marketplace of ~30
integrations, webhooks with signature verification and delivery retries, token
rotation, and health monitoring. Most of those platforms (Slack, Notion,
Trello, Teams, Outlook, Sheets, Drive, WooCommerce) have no implementation
here at all — listing them as cards would be the "fake connection buttons" the
brief rules out.

What exists today and could be surfaced truthfully:
`gcal` (real OAuth, ours), `twilio`, `whatsapp`, `shopify`, `wordpress`,
`videoai`, `ghl`, `stripe`, `resend`, `smtp` — see `src/connector-defs.js`.
