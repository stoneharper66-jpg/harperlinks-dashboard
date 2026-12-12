// Automation engine: business events flow through here and matching enabled
// workflows execute. v1 actions are LOCAL and real (they create records,
// drafts and log entries in this app). SMS and email steps really send, but
// only to the lead in the event or to the account's own contacts (see
// recipientFor), and never to a customer during a test run.

const store = require("./store");
const charge = require("./credits/charge");
const employees = require("./employees");
const media = require("./media");
const connectors = require("./connectors");
const ghl = require("./ghl");

// Trigger types the engine can actually fire today.
const TRIGGERS = [
  { id: "lead.created", label: "New lead captured" },
  { id: "lead.won", label: "Lead marked as won" },
  { id: "appointment.booked", label: "Appointment booked" },
  { id: "appointment.cancelled", label: "Appointment cancelled" },
  { id: "post.published", label: "Social post published" },
  { id: "website.ingested", label: "Website ingested / knowledge updated" },
  { id: "sms.received", label: "Text message received" },
  { id: "call.received", label: "Phone call received" },
  { id: "whatsapp.message", label: "WhatsApp message received" },
];

// Actions. `local: true` executes for real; others need an integration.
const ACTIONS = [
  { id: "log_note", label: "Add a note to the activity feed", local: true },
  { id: "create_followup", label: "Create a follow-up task on the lead", local: true },
  { id: "draft_social_post", label: "AI-draft a social post about it", local: true },
  { id: "draft_reply", label: "AI-draft an outreach message (saved to the lead)", local: true },
  { id: "generate_image", label: "AI-design a branded image for the post", local: true },
  { id: "publish_everywhere", label: "Publish the post to every connected social account", local: true },
  { id: "send_webhook", label: "Send the event to a connector (webhook)", local: true },
  { id: "send_sms", label: "Send an SMS to the lead (needs Twilio)", local: false, needs: "Twilio" },
  { id: "send_email", label: "Send an email to the lead", local: false, needs: "Email" },
];

// Which employee does each step. AI-powered steps are staffed: Flynn handles
// lead outreach, Sage drafts content. If that employee is switched off the
// step waits honestly instead of running — see runAction below.
//
// This is also the only honest answer to "whose workflow is this?", so the
// AI Team page reads it through /api/workflow-options rather than keeping a
// second copy that would drift from the one the engine enforces.
const STAFF = {
  draft_reply: "sales",
  create_followup: "sales",
  draft_social_post: "social",
  generate_image: "social",
  publish_everywhere: "social",
};

// One short piece of writing from Claude for an automation step. Returns
// null (and the step falls back to a plain template) with no key or budget.
async function aiWrite(system, user, note) {
  try {
    if (!process.env.ANTHROPIC_API_KEY) return null;
    const budget = require("./budget");
    if (!budget.canSpend("claude.message").ok) return null;
    const Anthropic = require("@anthropic-ai/sdk");
    const models = require("./models");
    const client = new Anthropic();
    const resp = await client.messages.create({ model: models.LIGHT_ID, max_tokens: 300, ...models.effortParam(models.LIGHT_ID, "low"), system, messages: [{ role: "user", content: user }] });
    budget.record("claude.message", 1, note);
    return resp.content.filter((x) => x.type === "text").map((x) => x.text).join("\n").trim() || null;
  } catch (e) { console.error("automation write:", e.message); return null; }
}

/* ---- who an automation may message ----------------------------------------
   A workflow step can only reach (a) the lead the event is about, or (b) an
   explicit "to" that is one of this account's own leads or the owner's login
   email. Anything else is refused: a step the AI (or a prompt-injected lead
   message) writes must never turn the business's Twilio/mailer into a way to
   message strangers. */
const normEmail = (e) => String(e || "").trim().toLowerCase();
function normPhone(n) {
  let d = String(n || "").replace(/\D/g, "");
  if (d.startsWith("61")) d = "0" + d.slice(2);     // +61 4xx == 04xx
  return d.length >= 8 ? d : "";
}
function ownerEmails() {
  try {
    const tenant = require("./tenant");
    const id = tenant.current();
    return require("./auth").getUsers()
      .filter((u) => u.accountId === id && u.role !== "admin" && u.email && !u.ownerId)
      .map((u) => normEmail(u.email));
  } catch { return []; }
}
function recipientFor(action, payload) {
  const sms = action.type === "send_sms";
  const field = sms ? "phone" : "email";
  const norm = sms ? normPhone : normEmail;
  const leads = store.getCol("leads") || [];
  const lead = payload && payload.leadId ? leads.find((l) => l.id === payload.leadId) : null;
  if (!action.to) {
    const to = lead && lead[field];
    if (!to || !norm(to)) return { error: `no ${sms ? "phone number" : "email"} to send to` };
    return { to: String(to).trim(), lead };
  }
  const want = norm(action.to);
  if (!want) return { error: `"${action.to}" isn't a valid ${sms ? "phone number" : "email address"}` };
  const match = leads.find((l) => norm(l[field]) === want);
  if (match) return { to: String(action.to).trim(), lead: match };
  if (!sms && ownerEmails().includes(want)) return { to: String(action.to).trim(), lead: null, owner: true };
  return { error: `refused: ${action.to} isn't one of your leads or the account owner — automations only message your own contacts` };
}
function messageFor(action) {
  return String(action.message || action.note || "").trim();
}

/* Can this step do anything at all? Checked BEFORE a credit is charged, so a
   step with no lead / nothing to publish / no number refuses for free. */
function precheck(action, actionType, payload) {
  switch (actionType) {
    case "create_followup":
      if (payload && !payload.leadId && payload.appointmentId) return null;
      if (!payload || !payload.leadId) return "no lead in this event";
      if (!(store.getCol("leads") || []).some((l) => l.id === payload.leadId)) return "lead not found";
      return null;
    case "draft_reply":
      if (!payload || !payload.leadId) return "no lead in this event";
      if (!(store.getCol("leads") || []).some((l) => l.id === payload.leadId)) return "lead not found";
      return null;
    case "generate_image": {
      const pid = (payload && (payload.lastPostId || payload.postId)) || null;
      if (pid && store.getPosts().some((p) => p.id === pid)) return null;
      return payload && payload.summary ? null : "nothing to design an image from";
    }
    case "publish_everywhere": {
      const pid = (payload && (payload.lastPostId || payload.postId)) || null;
      if (!pid || !store.getPosts().some((p) => p.id === pid)) return "no post in this event to publish";
      if (!ghl.isConfigured()) return "publishing engine not connected";
      return null;
    }
    case "send_webhook": {
      const connId = action.connectorId || String(action.type).split(":")[1] || null;
      if (!connId) return "no connector chosen for this step";
      if (!connectors.get(connId)) return "that connector no longer exists";
      return null;
    }
    case "send_sms":
    case "send_email": {
      if (!messageFor(action)) return "no message written for this step";
      const r = recipientFor(action, payload);
      if (r.error) return r.error;
      if (actionType === "send_sms" && !(payload && payload.test)) {
        let ok = false; try { ok = require("./twilio").isConfigured(); } catch { /* not connected */ }
        if (!ok) return "Twilio isn't connected (Connections → Twilio)";
      }
      return null;
    }
    default:
      return null;
  }
}

async function runAction(action, event, payload, workflow) {
  // Every workflow step that actually fires is a billable run. Flynn's
  // follow-up draft is priced separately on top, because the spec lists it
  // as its own action.
  // A paused or off-shift teammate's step is skipped before anything is
  // charged, so the customer never pays for work that didn't happen.
  const staffId = STAFF[action.type];
  if (staffId) {
    const emp = employees.getState(staffId);
    if (!emp.enabled) {
      store.logActivity("automation", `Workflow "${workflow.name}" skipped "${action.type}" — ${emp.name} (${emp.role}) is switched off`);
      return { ok: false, error: `${emp.name} is switched off` };
    }
    // Working hours are a real fence for automations too: a teammate who is
    // off shift doesn't do their step until they're back on.
    const v = require("./guard").verdict(staffId, "prepare");
    if (!v.ok && v.why === "offhours") {
      store.logActivity("automation", `Workflow "${workflow.name}" skipped "${action.type}" — ${emp.name} is outside their working hours`);
      return { ok: false, error: `${emp.name} is outside their working hours` };
    }
  }
  const actionType = String(action.type || "").startsWith("send_webhook") ? "send_webhook" : action.type;
  // Validate first, charge second: a step that can't do anything is free.
  const why = precheck(action, actionType, payload);
  if (why) {
    if (actionType === "publish_everywhere" && why === "publishing engine not connected") {
      store.logActivity("automation", `Workflow "${workflow.name}" skipped publish-everywhere — the publishing engine isn't connected yet`);
    } else if (why.startsWith("refused:")) {
      store.logActivity("automation", `Workflow "${workflow.name}" ${why}`);
    }
    return { ok: false, error: why };
  }
  const billed = await charge.run("workflow.run", { refId: workflow && workflow.id }, async () => true);
  if (!billed.ok) return { ok: false, error: billed.reason || "not enough credits" };
  if (action.type === "draft_reply" || action.type === "create_followup") {
    const f = await charge.run("crm.follow_up", { refId: workflow && workflow.id }, async () => true);
    if (!f.ok) return { ok: false, error: f.reason || "not enough credits" };
  }
  switch (actionType) {
    case "log_note": {
      store.logActivity("automation", `Workflow "${workflow.name}": ${action.note || "step executed"} (${event})`);
      return { ok: true };
    }
    case "create_followup": {
      // A booking has no lead attached, but "put a reminder on me" is exactly
      // what the Confirm-a-booking starter promises — so it becomes a task on
      // the owner's list instead of failing every time.
      if (payload && !payload.leadId && payload.appointmentId) {
        const tasks = store.getCol("tasks");
        tasks.push({
          id: store.newId("task"),
          what: action.note || `Confirm the booking: ${payload.summary || "new appointment"}`,
          dueAt: null,
          status: "open",
          createdAt: new Date().toISOString(),
          createdBy: `workflow:${workflow.name}`,
        });
        store.saveCol("tasks", tasks);
        store.logActivity("automation", `Workflow "${workflow.name}" added a task to confirm ${payload.summary || "the booking"}`, payload.appointmentId);
        return { ok: true };
      }
      if (!payload || !payload.leadId) return { ok: false, error: "no lead in this event" };
      const leads = store.getCol("leads");
      const lead = leads.find((l) => l.id === payload.leadId);
      if (!lead) return { ok: false, error: "lead not found" };
      lead.followUps = lead.followUps || [];
      lead.followUps.push({
        id: store.newId("fu"),
        note: action.note || "Follow up with this lead",
        due: new Date(Date.now() + (action.delayHours || 24) * 3600e3).toISOString(),
        done: false,
        createdBy: `workflow:${workflow.name}`,
      });
      store.saveCol("leads", leads);
      store.logActivity("automation", `Workflow "${workflow.name}" added a follow-up for ${lead.name}`, lead.id);
      return { ok: true };
    }
    case "draft_social_post": {
      const profile = store.getProfile();
      const posts = store.getPosts();
      const subject = payload && payload.summary ? payload.summary : "some news from the business";
      const record = {
        id: store.newPostId(),
        platform: action.platform || "instagram",
        content: (await aiWrite(
          `You are Sage, writing one social media post for ${profile.configured ? profile.name : "a business"}${profile.industry ? " (" + profile.industry + ")" : ""}. Plain, warm, specific, no emojis, no hashtags, under 60 words. Reply with the post text only.`,
          `Write a ${action.platform || "instagram"} post about: ${subject}`, "Sage — automation post")) ||
          `${profile.configured ? profile.name : "We"}'ve got news — ${subject}. More soon!`,
        hashtags: (profile.keywords || []).slice(0, 4),
        status: "draft",
        scheduledAt: null,
        createdAt: new Date().toISOString(),
        publishedAt: null,
        simulated: true,
        createdBy: `workflow:${workflow.name}`,
      };
      // re-read after the AI call so posts saved meanwhile aren't lost
      const freshPosts = store.getPosts();
      freshPosts.push(record);
      store.savePosts(freshPosts);
      if (payload) payload.lastPostId = record.id; // later steps in this run pick it up
      store.logActivity("automation", `Workflow "${workflow.name}" drafted a ${record.platform} post (awaiting your review)`, record.id);
      return { ok: true };
    }
    case "draft_reply": {
      if (!payload || !payload.leadId) return { ok: false, error: "no lead in this event" };
      const lead0 = store.getCol("leads").find((l) => l.id === payload.leadId);
      if (!lead0) return { ok: false, error: "lead not found" };
      const first = String(lead0.name || "there").split(" ")[0];
      const prof = store.getProfile() || {};
      const written = await aiWrite(
        `You are Flynn, writing a short first reply to a new enquiry for ${prof.name || "the business"}. Friendly, specific to what they asked, 2-3 sentences, ask one clear next step. No emojis. Never invent prices or availability. Reply with the message only.`,
        `Their name: ${lead0.name}. What they want: ${lead0.interest || lead0.message || payload.summary || "not stated"}.`, "Flynn — enquiry reply");
      const leads = store.getCol("leads");
      const lead = leads.find((l) => l.id === payload.leadId);
      if (!lead) return { ok: false, error: "lead not found" };
      lead.notes = lead.notes || [];
      lead.notes.push({
        at: new Date().toISOString(),
        text: written ? `[AI draft — review before sending] ${written}`
          : `[Draft — review before sending] Hi ${first}, thanks for getting in touch! We'd love to help — when suits you for a quick chat?`,
        by: `workflow:${workflow.name}`,
      });
      store.saveCol("leads", leads);
      store.logActivity("automation", `Workflow "${workflow.name}" drafted an outreach message for ${lead.name} (in their notes)`, lead.id);
      return { ok: true };
    }
    case "generate_image": {
      const posts = store.getPosts();
      const pid = (payload && (payload.lastPostId || payload.postId)) || null;
      const post = pid ? posts.find((p) => p.id === pid) : null;
      const headline = post ? post.content.split(/[.!?\n]/)[0].slice(0, 90)
        : (payload && payload.summary ? String(payload.summary).slice(0, 90) : null);
      if (!headline) return { ok: false, error: "nothing to design an image from" };
      const img = await media.generateImage({ headline, sub: "", style: action.style || "bold", format: action.format || "square" });
      // Re-read after the await: another workflow may have saved posts while
      // the image was being made, and writing back the copy from before the
      // wait would delete whatever it added.
      const fresh = store.getPosts();
      const target = post ? fresh.find((p) => p.id === post.id) : null;
      if (target) {
        target.mediaId = img.id;
        target.mediaFile = img.file;
        target.mediaUrl = require("./media").publicUrl(img.file);
        store.savePosts(fresh);
      }
      store.logActivity("automation", `Workflow "${workflow.name}" designed an image${target ? " and attached it to the draft post" : ""}`, img.id);
      return { ok: true };
    }
    case "publish_everywhere": {
      const posts = store.getPosts();
      const pid = (payload && (payload.lastPostId || payload.postId)) || null;
      const post = pid ? posts.find((p) => p.id === pid) : null;
      if (!post) return { ok: false, error: "no post in this event to publish" };
      if (!ghl.isConfigured()) {
        store.logActivity("automation", `Workflow "${workflow.name}" skipped publish-everywhere — the publishing engine isn't connected yet`);
        return { ok: false, error: "publishing engine not connected" };
      }
      let accounts;
      try { accounts = await ghl.listAccounts(); }
      catch (e) { return { ok: false, error: `couldn't read connected accounts — ${e.message}` }; }
      const platforms = [...new Set(accounts.map((a) => String(a.platform || "").toLowerCase().replace("tiktok-business", "tiktok")))];
      if (!platforms.length) return { ok: false, error: "no social accounts connected in the publishing engine" };
      const sent = [], failed = [];
      for (const plat of platforms) {
        const out = await ghl.publishPost(Object.assign({}, post, { platform: plat }));
        if (out.ok) sent.push(plat); else failed.push(`${plat} (${out.reason})`);
      }
      if (sent.length) {
        // re-read: the publishing calls took a while and other posts may have been saved
        const fresh = store.getPosts();
        const live = fresh.find((p) => p.id === post.id) || post;
        live.status = "published";
        live.publishedAt = new Date().toISOString();
        live.simulated = false;
        store.savePosts(fresh);
      }
      store.logActivity("automation",
        `Workflow "${workflow.name}" published to ${sent.length ? sent.join(", ") : "nothing"}${failed.length ? ` — failed: ${failed.join("; ")}` : ""}`, post.id);
      return sent.length ? { ok: true } : { ok: false, error: failed.join("; ") || "nothing connected" };
    }
    case "send_webhook": {
      // built from the UI as "send_webhook:<connectorId>", or by the AI with
      // an explicit connectorId — accept both
      const connId = action.connectorId || String(action.type).split(":")[1] || null;
      if (!connId) return { ok: false, error: "no connector chosen for this step" };
      const conn = connectors.get(connId);
      if (!conn) return { ok: false, error: "that connector no longer exists" };
      const out = await connectors.fire(connId, event, payload || {});
      store.logActivity("automation", out.ok
        ? `Workflow "${workflow.name}" delivered the event to connector "${conn.name}" (HTTP ${out.code})`
        : `Workflow "${workflow.name}" couldn't reach connector "${conn.name}" — ${out.error}`);
      return out.ok ? { ok: true } : { ok: false, error: out.error };
    }
    case "send_sms":
    case "send_email": {
      const sms = action.type === "send_sms";
      const kind = sms ? "text" : "email";
      const r = recipientFor(action, payload);
      if (r.error) return { ok: false, error: r.error };
      const text = messageFor(action);
      const prof = store.getProfile() || {};
      const subject = action.subject || (prof.name ? `A message from ${prof.name}` : "A message from us");
      // A test run never reaches a real customer: the email goes to the
      // owner's own inbox instead, and a text is only described.
      if (payload && payload.test) {
        const owner = ownerEmails()[0];
        if (sms || !owner) {
          return { ok: true, note: `test — not sent. Would ${kind} ${r.to}: "${text.slice(0, 160)}"` };
        }
        const t = await charge.run("automation.email", { refId: workflow && workflow.id }, async () => {
          const out = await require("./notify").sendTo(owner, `[Test] ${subject}`, `(Test run of "${workflow.name}" — this would go to ${r.to})\n\n${text}`);
          return out && out.sent === false ? { ok: false, reason: out.reason } : out;
        }).catch((e) => ({ ok: false, reason: e.message }));
        if (!t.ok) return { ok: false, error: (t.result && t.result.reason) || t.reason || "couldn't send the test email" };
        return { ok: true, note: `test — sent to your own inbox (${owner}) instead of ${r.to}` };
      }
      let out;
      try {
        out = await charge.run(sms ? "automation.sms" : "automation.email", { refId: workflow && workflow.id }, async () => {
          if (sms) return require("./twilio").sendSMS(r.to, text);
          const sent = await require("./notify").sendTo(r.to, subject, text);
          return sent && sent.sent === false ? { ok: false, reason: sent.reason } : sent;
        });
      } catch (e) {
        store.logActivity("automation", `Workflow "${workflow.name}" couldn't send the ${kind} — ${e.message}`);
        return { ok: false, error: e.message };
      }
      if (!out.ok) {
        const reason = (out.result && out.result.reason) || out.reason || `couldn't send the ${kind}`;
        store.logActivity("automation", `Workflow "${workflow.name}" didn't send the ${kind} — ${reason}`);
        return { ok: false, error: reason };
      }
      store.logActivity("automation", `Workflow "${workflow.name}" sent a${sms ? "" : "n"} ${kind} to ${r.to}`, r.lead && r.lead.id);
      return { ok: true };
    }
    default:
      return { ok: false, error: `unknown action "${action.type}"` };
  }
}

// Fire an event through all enabled workflows. Never throws.
async function emit(event, payload) {
  let workflows;
  try {
    workflows = store.getCol("workflows");
  } catch {
    return;
  }
  for (const wf of workflows) {
    if (!wf.enabled || wf.trigger !== event) continue;
    const run = { id: store.newId("run"), at: new Date().toISOString(), event, results: [] };
    if (payload && payload.testRunId) run.testRunId = payload.testRunId;
    for (const action of wf.actions || []) {
      try {
        const out = await runAction(action, event, payload, wf);
        run.results.push(Object.assign({ action: action.type, ok: !!out.ok, error: out.error || out.detail || null }, out.note ? { note: out.note } : {}));
      } catch (e) {
        run.results.push({ action: action.type, ok: false, error: e.message });
      }
    }
    // Save this run against a fresh read, not the copy loaded before the
    // steps ran. Steps await the AI, so two events firing together used to
    // each write back their own stale list and the later one erased the
    // other's run (and any workflow edited in the meantime).
    const latest = store.getCol("workflows");
    const live = latest.find((w) => w.id === wf.id);
    if (live) {
      live.runs = live.runs || [];
      live.runs.push(run);
      while (live.runs.length > 50) live.runs.shift();
      store.saveCol("workflows", latest);
    }
  }
}

module.exports = { emit, TRIGGERS, ACTIONS, STAFF };
