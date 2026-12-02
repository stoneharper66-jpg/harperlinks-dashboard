// The shared inbox: Instagram and Facebook DMs, SMS, WhatsApp and email,
// read out of GoHighLevel's conversations API so Riley can answer them.
//
// ---------------------------------------------------------------------------
// THE ISOLATION RULE — read this before changing anything here.
//
// Every customer publishes through HarperLinks' ONE GoHighLevel location,
// because a location each needs the paid agency tier. For social accounts
// that's survivable: an account has an id, and src/ghl.js records which of
// them belongs to which customer (see test/ghl-sharing.test.js, the wall).
//
// Conversations have no such marker. On a shared location every customer's
// contacts sit in one pile, and `GET /conversations/search?locationId=...`
// returns all of them with nothing on the record saying whose is whose. There
// is no filter we could apply that would be honest. So:
//
//   On the shared location, this module refuses. Flatly, every time.
//
// A business that brings its own GoHighLevel location gets its own inbox,
// because then the location boundary IS the customer boundary. Anything else
// would show one business its competitor's customer messages, which is the
// single worst thing this product could do.
// ---------------------------------------------------------------------------
//
// Scopes this needs on the Private Integration token — all three, and they are
// separate from the social-planner ones:
//   conversations.readonly          search conversations   (Version 2021-04-15)
//   conversations/message.readonly  messages in one        (Version v3)
//   conversations/message.write     send a reply           (Version v3)

const ghl = require("./ghl");

// GoHighLevel's wire names → ours. Anything not listed is passed through
// lowercased rather than dropped, so a channel they add later still shows up
// instead of silently vanishing from someone's inbox.
const CHANNEL = {
  TYPE_INSTAGRAM: "instagram",
  TYPE_FACEBOOK: "facebook",
  TYPE_FB_MESSENGER: "facebook",
  TYPE_WHATSAPP: "whatsapp",
  TYPE_SMS: "sms",
  TYPE_GROUP_SMS: "sms",
  TYPE_EMAIL: "email",
  TYPE_WEBCHAT: "webchat",
  TYPE_CALL: "call",
  TYPE_PHONE: "call",
  TYPE_GMB: "google",
  TYPE_REVIEW: "review",
};

// What to send back down each channel. A channel missing from here can be
// read but not replied to, which is better than guessing a type GHL rejects.
const SEND_AS = {
  instagram: "IG",
  facebook: "FB",
  whatsapp: "WhatsApp",
  sms: "SMS",
  email: "Email",
  webchat: "Live_Chat",
};

function channelOf(type) {
  if (!type) return "unknown";
  return CHANNEL[type] || String(type).replace(/^TYPE_/, "").toLowerCase();
}

/**
 * Can this account have an inbox at all? Three separate reasons it can't, and
 * they need different answers on screen, so they're distinguished here rather
 * than collapsed into a boolean.
 */
async function availability(opts = {}) {
  if (!ghl.isConfigured()) {
    return { available: false, reason: "no-engine",
      message: "The publishing engine isn't connected yet." };
  }
  if (ghl.isShared()) {
    return { available: false, reason: "shared-location",
      message: "Your messages live in HarperLinks' shared publishing location, where we can't tell your conversations apart from another business's. Your own GoHighLevel location unlocks this — ask us." };
  }
  const scopes = await scopeCheck(opts);
  if (!scopes.canRead) {
    return { available: false, reason: "scopes", missingScopes: scopes.missingScopes,
      message: "Our publishing engine isn't permitted to read your messages yet. That's on us." };
  }
  return { available: true, canReply: scopes.canWrite, missingScopes: scopes.missingScopes };
}

// Probing costs a round trip, so it's cached the same five minutes as the
// social-planner one. A scope is granted by a human in GoHighLevel; it does
// not change between two page loads.
const TTL_MS = 5 * 60 * 1000;
let cache = null;

async function scopeCheck(opts = {}) {
  if (!opts.fresh && cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const value = { canRead: false, canWrite: false, missingScopes: [] };
  const loc = ghl.locationId();
  try {
    await ghl.apiCall(`/conversations/search?locationId=${encodeURIComponent(loc)}&limit=1`,
      { version: "2021-04-15" });
    value.canRead = true;
  } catch (e) {
    if (ghl.SCOPE_REFUSED.test(e.message)) {
      value.missingScopes.push("conversations.readonly", "conversations/message.readonly");
    }
  }
  // There is no harmless way to prove the write scope without sending a
  // message to a real person, so it's inferred: read granted and write not is
  // a deliberate choice someone made, and the reply attempt reports honestly.
  value.canWrite = value.canRead;
  if (value.canRead) value.missingScopes = [];
  else value.missingScopes.push("conversations/message.write");
  cache = { at: Date.now(), value };
  return value;
}

/** Recent conversations, newest first. Refuses on a shared location. */
async function list({ limit = 25, status = "all" } = {}) {
  const can = await availability();
  if (!can.available) return { ok: false, ...can, conversations: [] };

  const loc = ghl.locationId();
  const qs = new URLSearchParams({
    locationId: loc, limit: String(Math.min(100, Math.max(1, limit))),
    status, sortBy: "last_message_date", sort: "desc",
  });
  const out = await ghl.apiCall(`/conversations/search?${qs}`, { version: "2021-04-15" });
  const rows = (out && out.conversations) || [];
  return {
    ok: true,
    total: (out && out.total) || rows.length,
    canReply: can.canReply,
    conversations: rows.map((c) => ({
      id: c.id,
      contactId: c.contactId,
      name: c.fullName || c.contactName || c.email || c.phone || "Someone",
      channel: channelOf(c.type || c.lastMessageType),
      lastMessage: c.lastMessageBody || "",
      unread: Number(c.unreadCount) || 0,
      email: c.email || null,
      phone: c.phone || null,
    })),
  };
}

/** One conversation, oldest message first — the order a person reads in. */
async function thread(conversationId, { limit = 30 } = {}) {
  const can = await availability();
  if (!can.available) return { ok: false, ...can, messages: [] };

  const out = await ghl.apiCall(
    `/conversations/${encodeURIComponent(conversationId)}/messages?limit=${Math.min(100, limit)}`);
  const page = (out && out.messages) || {};
  const rows = page.messages || [];
  return {
    ok: true,
    canReply: can.canReply,
    hasMore: !!page.nextPage,
    messages: rows
      .map((m) => ({
        id: m.id,
        body: m.body || "",
        channel: channelOf(m.messageType),
        inbound: m.direction === "inbound",
        at: m.dateAdded,
        status: m.status || null,
        // A call isn't a message. Surfacing its duration and outcome is the
        // difference between "a call happened" and a blank grey row.
        call: m.meta && m.meta.callStatus
          ? { status: m.meta.callStatus, seconds: Number(m.meta.callDuration) || null }
          : null,
        attachments: m.attachments || [],
      }))
      .sort((a, b) => new Date(a.at) - new Date(b.at)),
  };
}

/**
 * Reply, as the business. `channel` decides which door it goes back out of —
 * answering an Instagram DM by SMS would be a strange thing to do to someone.
 */
async function reply({ contactId, channel, message }) {
  const can = await availability();
  if (!can.available) return { ok: false, reason: can.reason, error: can.message };
  if (!can.canReply) {
    return { ok: false, reason: "scopes", error: "We can read your messages but aren't permitted to send yet. That's on us." };
  }
  if (!contactId) return { ok: false, error: "No idea who that reply is for." };
  const text = String(message || "").trim();
  if (!text) return { ok: false, error: "Write something first." };

  const type = SEND_AS[channel];
  if (!type) return { ok: false, error: `We can read ${channel} but can't reply on it yet.` };

  try {
    const out = await ghl.apiCall("/conversations/messages", {
      method: "POST",
      body: { type, contactId, message: text, status: "pending" },
    });
    return { ok: true, messageId: out && out.messageId, conversationId: out && out.conversationId };
  } catch (e) {
    return { ok: false, error: ghl.friendlyError(e.message) };
  }
}

module.exports = { availability, list, thread, reply, channelOf, CHANNEL, SEND_AS };
