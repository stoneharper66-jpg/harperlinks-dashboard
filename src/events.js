// Automation engine: business events flow through here and matching enabled
// workflows execute. v1 actions are LOCAL and real (they create records,
// drafts and log entries in this app). Actions that need external services
// (SMS, email, live DMs) are marked needs_integration and are skipped with an
// honest log line instead of pretending to send anything.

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
  { id: "send_sms", label: "Send an SMS (needs Twilio)", local: false, needs: "Twilio" },
  { id: "send_email", label: "Send an email (needs Gmail/SMTP)", local: false, needs: "Email" },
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
  const billed = await charge.run("workflow.run", { refId: workflow && workflow.id }, async () => true);
  if (!billed.ok) return { ok: false, detail: billed.reason };
  if (action.type === "draft_reply" || action.type === "create_followup") {
    const f = await charge.run("crm.follow_up", { refId: workflow && workflow.id }, async () => true);
    if (!f.ok) return { ok: false, detail: f.reason };
  }
  const actionType = String(action.type || "").startsWith("send_webhook") ? "send_webhook" : action.type;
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
      const lead = payload && payload.leadId ? (store.getCol("leads") || []).find((l) => l.id === payload.leadId) : null;
      const to = action.to || (lead && (action.type === "send_sms" ? lead.phone : lead.email));
      const text = action.message || action.text || (payload && payload.summary) || "";
      if (!to) return { ok: false, error: `no ${action.type === "send_sms" ? "phone number" : "email"} to send to` };
      if (!text) return { ok: false, error: "no message written for this step" };
      try {
        if (action.type === "send_sms") await require("./twilio").sendSMS(to, text);
        else await require("./notify").sendTo(to, action.subject || ((store.getProfile() || {}).name || "A message from us"), text);
      } catch (e) {
        store.logActivity("automation", `Workflow "${workflow.name}" couldn't send the ${action.type === "send_sms" ? "text" : "email"} — ${e.message}`);
        return { ok: false, error: e.message };
      }
      store.logActivity("automation", `Workflow "${workflow.name}" sent a ${action.type === "send_sms" ? "text" : "email"} to ${to}`, lead && lead.id);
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
    const run = { at: new Date().toISOString(), event, results: [] };
    for (const action of wf.actions || []) {
      try {
        const out = await runAction(action, event, payload, wf);
        run.results.push({ action: action.type, ok: out.ok, error: out.error || null });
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
