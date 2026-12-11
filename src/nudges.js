"use strict";
/* Teammates message you first.

   When something needs you, the teammate who owns it sends you a chat
   message, unprompted: Flynn when a new enquiry is waiting, Riley when a
   website chat needs you, Sage when posts are drafted, Harper about
   tomorrow's bookings, Darcy with a morning hello.

   No AI is used for these. They're written from templates out of what's in
   the datastore, so they cost nothing however often the dashboard checks.
   Each one is sent once (keyed), lands in that teammate's chat like any other
   message, and stays unread until you open that chat. */

const store = require("./store");
const employees = require("./employees");
const dt = require("./datetime");

const COL = "nudges";
const MAX_LOG = 200;

function load() {
  const d = store.getCol(COL, null);
  return d && Array.isArray(d.log) ? d : { sent: {}, log: [] };
}
function save(d) {
  const keys = Object.keys(d.sent);
  if (keys.length > 2000) keys.slice(0, keys.length - 2000).forEach((k) => delete d.sent[k]);
  d.log = d.log.slice(-MAX_LOG);
  store.saveCol(COL, d);
}

function names(list) {
  const n = list.map((x) => x).filter(Boolean);
  if (n.length <= 1) return n[0] || "";
  if (n.length === 2) return n[0] + " and " + n[1];
  return n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
}
function first(name) { return String(name || "").trim().split(/\s+/)[0] || "Someone"; }
function hhmm(iso) {
  const d = new Date(iso);
  let h = d.getHours(); const m = d.getMinutes();
  const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12;
  return m ? `${h}:${String(m).padStart(2, "0")}${ap}` : `${h}${ap}`;
}
function dayStamp(d) { return d.toISOString().slice(0, 10); }

/** What's worth messaging about right now: [{ key, employee, text }]. */
function due(now) {
  now = now || dt.now();
  const on = {};
  employees.getEmployees().forEach((e) => { on[e.id] = !!e.enabled; });
  const out = [];
  const today = dayStamp(dt.startOfDay(now));

  // Flynn — new enquiries nobody has contacted yet
  if (on.sales) {
    const fresh = store.getCol("leads").filter((l) => l.status === "new");
    if (fresh.length) {
      const key = "leads:" + fresh.map((l) => l.id).sort().join(",");
      const who = names(fresh.slice(0, 3).map((l) => first(l.name)));
      const more = fresh.length > 3 ? ` and ${fresh.length - 3} more` : "";
      const noteText = (n) => (Array.isArray(n) ? n.map((x) => (x && typeof x === "object" ? x.text : x)).filter(Boolean).join(" / ") : String(n || "")).trim();
      const ctx = fresh.slice(0, 8).map((l) => { const nt = noteText(l.notes) || String(l.interest || ""); return `- ${l.name}${l.phone ? " " + l.phone : ""}${nt ? ": " + nt.slice(0, 120) : ""}`; }).join("\n");
      out.push({ key, employee: "sales", context: "New enquiries nobody has contacted yet:\n" + ctx, text: fresh.length === 1
        ? `Hey! ${who} came in and nobody's got back to them yet. Want me to draft a follow-up for you to check?`
        : `Hey! ${who}${more} came in and haven't heard back yet. Want me to draft a follow-up for each of them?` });
    }
  }

  // Riley — website chats waiting on the owner
  if (on.support) {
    let chats = [];
    try { chats = require("./webchat").list().filter((c) => c.needsYou); } catch (e) { chats = []; }
    if (chats.length) {
      const key = "chats:" + chats.map((c) => c.id).sort().join(",");
      const c0 = chats[0];
      const who = first(c0.contact && c0.contact.name) || "A visitor";
      const ctx = chats.slice(0, 6).map((c) => `- ${(c.contact && c.contact.name) || "a visitor"} (${c.topic || "question"}): last said "${(c.last && c.last.text) || ""}"`).join("\n");
      out.push({ key, employee: "support", context: "Website chats waiting on the owner (from the Inbox):\n" + ctx, text: chats.length === 1
        ? `${who} asked something on your website I couldn't answer (${c0.topic || "a question"}). Can you have a look in the Inbox?`
        : `${chats.length} website chats need you. I answered what I could and kept the rest for you in the Inbox.` });
    }
  }

  // Sage — posts drafted and waiting for an OK
  if (on.social) {
    const drafts = store.getPosts().filter((p) => p.status === "draft");
    if (drafts.length) {
      const ctx = drafts.slice(0, 6).map((p) => `- ${(p.platform || "post")}: "${String(p.content || p.caption || p.text || "").slice(0, 100)}"`).join("\n");
      out.push({ key: `drafts:${today}:${drafts.length}`, employee: "social", context: "Drafted posts waiting for approval:\n" + ctx, text: drafts.length === 1
        ? "I've drafted a post and it's waiting for your OK. Want to have a look?"
        : `I've got ${drafts.length} posts drafted and waiting for your OK. Want to run through them?` });
    }
  }

  // Harper — tomorrow's bookings, sent from 3pm
  if (on.receptionist && now.getHours() >= 15) {
    const t0 = dt.addDays(dt.startOfDay(now), 1), t1 = dt.addDays(t0, 1);
    const appts = store.getCol("appointments")
      .filter((a) => a.status !== "cancelled" && new Date(a.startsAt) >= t0 && new Date(a.startsAt) < t1)
      .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
    if (appts.length) {
      const a = appts[0];
      const ctx = appts.map((x) => `- ${hhmm(x.startsAt)} ${x.customer_name}, ${x.service || "job"}`).join("\n");
      out.push({ key: "tomorrow:" + dayStamp(t0), employee: "receptionist", context: "Tomorrow's bookings:\n" + ctx, text: appts.length === 1
        ? `Heads up for tomorrow: ${first(a.customer_name)} is booked in at ${hhmm(a.startsAt)} for ${a.service || "a job"}. Reminder's sorted.`
        : `You've got ${appts.length} booked tomorrow. First up is ${first(a.customer_name)} at ${hhmm(a.startsAt)}. Reminders are sorted.` });
    }
  }

  // Darcy — a morning hello with yesterday in one line (from 6am)
  if (on.manager && now.getHours() >= 6) {
    const y0 = dt.addDays(dt.startOfDay(now), -1), y1 = dt.startOfDay(now);
    const inY = (iso) => iso && new Date(iso) >= y0 && new Date(iso) < y1;
    const leads = store.getCol("leads").filter((l) => inY(l.createdAt)).length;
    const booked = store.getCol("appointments").filter((a) => inY(a.createdAt)).length;
    const waiting = out.length;
    const bits = [];
    bits.push(leads === 1 ? "1 new enquiry" : `${leads} new enquiries`);
    bits.push(booked === 1 ? "1 booking" : `${booked} bookings`);
    out.push({ key: "morning:" + today, employee: "manager", text:
      `Morning! Yesterday: ${bits.join(" and ")}. ` +
      (waiting ? `${waiting === 1 ? "One teammate has" : waiting + " teammates have"} messaged you about things that need you.` : "Nothing needs you right now, so enjoy the coffee.") });
  }

  return out;
}

/** Send anything due that hasn't been sent. `post(employee, text)` writes the
 *  message into that teammate's chat. Returns the newly sent nudges. */
function run(post, now) {
  const d = load();
  const fresh = [];
  due(now).forEach((n) => {
    if (d.sent[n.key]) return;
    d.sent[n.key] = new Date().toISOString();
    const entry = { id: "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), employee: n.employee, text: n.text, at: new Date().toISOString(), read: false };
    d.log.push(entry);
    fresh.push(Object.assign({ context: n.context || "" }, entry));
  });
  if (fresh.length) {
    save(d);
    fresh.forEach((n) => { try { post(n.employee, n.text, n.context); } catch (e) { /* the log still has it */ } });
  }
  return fresh;
}

function unread() {
  return load().log.filter((n) => !n.read);
}
function markRead(employee) {
  const d = load();
  let changed = false;
  d.log.forEach((n) => { if (!n.read && (!employee || n.employee === employee)) { n.read = true; changed = true; } });
  if (changed) save(d);
}

module.exports = { due, run, unread, markRead };
