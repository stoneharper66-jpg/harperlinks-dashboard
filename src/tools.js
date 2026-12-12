// Tool definitions for the content bot, plus the handlers that do the work.
// Handlers may be async (ingest_website fetches the web). Each returns
// { ok, content, action? } — content goes back to Claude, action drives the UI.

const dt = require("./datetime");
const store = require("./store");
const events = require("./events");
const employees = require("./employees");
const budget = require("./budget");
const { ingestWebsite } = require("./ingest");
const { readLink } = require("./readlink");
const media = require("./media");
const memory = require("./memory");
const charge = require("./credits/charge");
const guard = require("./guard");
const calendarSync = require("./calendar-sync");

const PLATFORMS = ["instagram", "facebook", "tiktok"];

// ---- natural-language scheduling ------------------------------------------
// Resolves "tomorrow 3pm", "next week", "in 2 minutes", "Friday morning".
// index/total spread a batch across weekdays and times instead of piling up.
function resolveWhen(text, base = dt.now(), index = 0) {
  const t = String(text || "").toLowerCase().trim();
  if (!t) return null;

  // An exact timestamp means exactly that. The phrase parser below read
  // "2026-12-13T02:00:00Z" as a different day at midnight.
  if (/^\d{4}-\d{2}-\d{2}t\d{2}:\d{2}/.test(t)) {
    const exact = new Date(String(text).trim());
    if (!isNaN(exact)) return exact;
  }

  // "in N minutes/hours" — great for watching the pipeline fire in a demo
  const rel = t.match(/\bin\s+(\d+)\s*(minute|min|hour|hr)s?\b/);
  if (rel) {
    const n = parseInt(rel[1], 10);
    const ms = /min/.test(rel[2]) ? n * 60e3 : n * 3600e3;
    return new Date(base.getTime() + ms);
  }

  // "next week" → spread across Mon-Fri mornings of next week
  if (/\bnext week\b/.test(t)) {
    const monday = dt.addDays(dt.startOfDay(base), ((8 - base.getDay()) % 7) || 7);
    const day = dt.addDays(monday, index % 5);
    day.setHours(9 + (index % 3) * 2, 0, 0, 0); // 9am / 11am / 1pm rotation
    return day;
  }

  // "this week" → remaining weekdays from tomorrow
  if (/\bthis week\b/.test(t)) {
    const day = dt.addDays(dt.startOfDay(base), 1 + (index % 5));
    day.setHours(9 + (index % 3) * 2, 0, 0, 0);
    return day;
  }

  const parsed = dt.parse(t, base);
  if (!parsed.date && !parsed.time) return null;
  const day = parsed.date ? new Date(parsed.date) : dt.startOfDay(base);
  if (parsed.time) {
    const [h, m] = parsed.time.split(":").map(Number);
    day.setHours(h, m, 0, 0);
  } else {
    day.setHours(9 + (index % 3) * 2, 0, 0, 0);
  }
  // A date with no day given that's already past → assume tomorrow
  if (day <= base && !parsed.date) day.setDate(day.getDate() + 1);
  return day;
}

function findPost(posts, postId) {
  const id = String(postId || "").trim();
  return posts.find((p) => p.id === id) || posts.find((p) => p.id.endsWith(id)) || null;
}

function describePost(p) {
  const when = p.scheduledAt ? ` · ${formatWhen(p.scheduledAt)}` : "";
  return `[${p.id}] ${p.platform} · ${p.status}${when} — "${p.content.slice(0, 80)}${p.content.length > 80 ? "…" : ""}"`;
}

function formatWhen(iso) {
  const d = new Date(iso);
  return d.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

// ---- tool schemas handed to Claude -----------------------------------------
// One automation step as the AI may write it. Every field the engine reads
// (src/events.js runAction) is listed, so nothing the model sets is dropped
// on save — a send_sms with its message stripped used to text nothing.
const STEP_SCHEMA = {
  type: "object",
  properties: {
    type: { type: "string", description: "Action id, e.g. create_followup" },
    note: { type: "string", description: "Optional note for this step (log_note text, follow-up reminder text)" },
    message: { type: "string", description: "send_sms / send_email: the exact text to send" },
    subject: { type: "string", description: "send_email: the subject line" },
    to: { type: "string", description: "send_sms / send_email: optional recipient — must be one of the business's own leads or the owner. Omit to send to the lead in the event." },
    connectorId: { type: "string", description: "send_webhook: the connector id from list_automation_options" },
    delayHours: { type: "number", description: "create_followup: hours until the follow-up is due (default 24)" },
    platform: { type: "string", enum: PLATFORMS, description: "draft_social_post: which platform" },
    style: { type: "string", description: "generate_image: visual style, e.g. bold" },
  },
  required: ["type"],
};
const STEP_STRINGS = ["note", "message", "subject", "to", "connectorId", "platform", "style"];
function cleanStep(a) {
  const out = { type: String(a.type) };
  for (const k of STEP_STRINGS) {
    if (a[k] != null && String(a[k]).trim()) out[k] = String(a[k]).trim().slice(0, k === "message" ? 1600 : 300);
  }
  if (out.platform && !PLATFORMS.includes(out.platform)) delete out.platform;
  const d = Number(a.delayHours);
  if (Number.isFinite(d) && d > 0) out.delayHours = Math.min(d, 24 * 365);
  return out;
}
const isRealAction = (evs, type) => evs.ACTIONS.some((x) => x.id === type) || String(type).startsWith("send_webhook");

const toolSchemas = [
  {
    name: "read_link",
    description:
      "Open one web link and read what's on the page (title, description, main text). Use it whenever the user shares, pastes or drops a link and wants you to look at it — an article, a competitor's page, a product, a post. Saves nothing. For learning the user's OWN business website, use ingest_website instead.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The full link, e.g. https://example.com/page" },
      },
      required: ["url"],
    },
  },
  {
    name: "ingest_website",
    description:
      "Fetch and learn a business website. Reads the page, extracts the business profile (name, services, tone, audience) and saves it so every future post is written in that brand's voice. Call this whenever the user gives a website URL.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The website URL, e.g. https://example.com" },
      },
      required: ["url"],
    },
  },
  {
    name: "get_business_profile",
    description: "Read the saved business profile. Use it to check what you know before writing content.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "create_post",
    description:
      "Create one social media post (you write the content yourself, in the brand voice). Call once per post. If scheduledFor is given the post is scheduled, otherwise it is saved as a draft.",
    input_schema: {
      type: "object",
      properties: {
        platform: { type: "string", enum: PLATFORMS, description: "Target platform" },
        content: { type: "string", description: "The full caption text" },
        hashtags: { type: "array", items: { type: "string" }, description: "Hashtags without the # sign" },
        scheduledFor: { type: "string", description: "Natural-language time, e.g. 'tomorrow 10am', 'next week'. Omit for a draft." },
        batchIndex: { type: "integer", description: "When creating several posts in one go, the 0-based index of this post — used to spread 'next week' across different days." },
        isVideo: { type: "boolean", description: "True when this post is a video. Pair it with generate_video (attach_to this post) to actually render the MP4." },
        isStory: { type: "boolean", description: "True for a story (Instagram/Facebook stories; TikTok and YouTube post it as a short). A story needs a picture: pass uploadId, or call generate_photo attach_to this post." },
        uploadId: { type: "string", description: "Use a picture the owner attached in this chat (the upload id shown with the attachment) as this post's image." },
      },
      required: ["platform", "content"],
    },
  },
  {
    name: "schedule_post",
    description: "Schedule an existing draft (or move a scheduled post) to a time given in natural language.",
    input_schema: {
      type: "object",
      properties: {
        postId: { type: "string", description: "The post id, e.g. post_abc123" },
        when: { type: "string", description: "Natural-language time, e.g. 'Friday 9am', 'in 2 minutes'" },
        batchIndex: { type: "integer", description: "When scheduling several posts to the same loose window (e.g. 'next week'), the 0-based index — spreads them across days/times." },
      },
      required: ["postId", "when"],
    },
  },
  {
    name: "list_scheduled_posts",
    description: "List posts, optionally filtered by status (draft, scheduled, published, cancelled). Use to answer 'what's going out this week'.",
    input_schema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["draft", "scheduled", "published", "cancelled"] },
      },
    },
  },
  {
    name: "add_task",
    description: "Add a task or reminder for the business owner. If a time is given it becomes due then and surfaces in their activity feed; otherwise it sits on their list.",
    input_schema: {
      type: "object",
      properties: {
        what: { type: "string", description: "The task, in plain words" },
        when: { type: "string", description: "Natural-language due time, e.g. 'tomorrow 9am'. Optional." },
      },
      required: ["what"],
    },
  },
  {
    name: "get_knowledge",
    description: "Read the business knowledge base (hours, services & pricing, FAQs, policies, staff, brand voice). Use it to answer customer-facing questions accurately.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "create_lead",
    description: "Capture a new lead/enquiry into the CRM. Use when someone shows interest in the business.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "The lead's name" },
        phone: { type: "string", description: "Phone number, if given" },
        email: { type: "string", description: "Email, if given" },
        interest: { type: "string", description: "What they're interested in" },
        source: { type: "string", description: "Where they came from, e.g. 'chat', 'website'" },
      },
      required: ["name"],
    },
  },
  {
    name: "book_appointment",
    description: "Book an appointment. Checks for clashes with existing bookings before confirming — never promise a time without calling this.",
    input_schema: {
      type: "object",
      properties: {
        customer_name: { type: "string", description: "Customer's name" },
        phone: { type: "string", description: "Customer's phone" },
        service: { type: "string", description: "The service or reason" },
        when: { type: "string", description: "Natural-language time, e.g. 'Tuesday 2pm'" },
        durationMinutes: { type: "integer", description: "Duration, default 60" },
      },
      required: ["customer_name", "service", "when"],
    },
  },
  {
    name: "update_post",
    description: "Edit a post's content, move it to a new time, or cancel it.",
    input_schema: {
      type: "object",
      properties: {
        postId: { type: "string", description: "The post id" },
        content: { type: "string", description: "New caption text, if editing" },
        when: { type: "string", description: "New natural-language time, if moving" },
        cancel: { type: "boolean", description: "True to cancel the post" },
      },
      required: ["postId"],
    },
  },
  {
    name: "make_videos",
    description: "Make 1-5 finished animated videos about an idea, the same way the Social page's 'Make a video' does: you only give the idea, the studio writes the script, animates it with music and renders the MP4s in the background (about a minute or two each). With Auto posting on they are spread one a day at 9am; otherwise they land as drafts. Use this whenever the owner asks for a video or several videos.",
    input_schema: {
      type: "object",
      properties: {
        idea: { type: "string", description: "What the videos are about, in the owner's words" },
        count: { type: "integer", description: "How many different videos, 1-5. Default 1." },
        format: { type: "string", enum: ["story", "square", "wide"], description: "story = 9:16 (default), square = 1:1, wide = 16:9" },
        look: { type: "string", enum: ["premium", "studio", "editorial", "playful"], description: "premium = dark cinematic, studio = clean white, editorial = bold big type, playful = fun bright. Omit to let the studio pick." },
        tone: { type: "string", enum: ["friendly", "professional", "exciting", "funny"], description: "Omit to let the studio pick." },
        song: { type: "string", description: "upbeat, chill, energetic, cinematic, warm or none. Default upbeat." },
      },
      required: ["idea"],
    },
  },
  {
    name: "post_now",
    description: "Publish a draft or scheduled post right now instead of waiting for its time.",
    input_schema: {
      type: "object",
      properties: { postId: { type: "string", description: "The post id" } },
      required: ["postId"],
    },
  },
  {
    name: "cancel_posts",
    description: "Cancel several posts in one go, e.g. to clear out duplicate or old drafts. Give the ids, or allDrafts: true to cancel every unscheduled draft. Cancelled posts never go out and can still be seen as cancelled.",
    input_schema: {
      type: "object",
      properties: {
        postIds: { type: "array", items: { type: "string" }, description: "The post ids to cancel" },
        allDrafts: { type: "boolean", description: "True to cancel every draft that isn't scheduled" },
      },
    },
  },

  // ---- building things: automations the owner can watch run ----
  {
    name: "list_automations",
    description:
      "List this business's automation workflows and what each one does, including whether it is switched on. Use before creating one so you don't duplicate an existing workflow, or when the user asks what's automated.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "create_automation",
    description:
      "Build a new automation: when TRIGGER happens, do these ACTIONS. Use the exact trigger and action ids from list_automation_options. Create it, then call test_automation so the user can see it actually run.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Short name, e.g. 'Welcome new leads'" },
        trigger: { type: "string", description: "Trigger id, e.g. lead.created" },
        actions: {
          type: "array",
          description: "The steps to run, in order",
          items: STEP_SCHEMA,
        },
      },
      required: ["name", "trigger", "actions"],
    },
  },
  {
    name: "list_automation_options",
    description: "List the exact trigger ids and action ids available for create_automation, and which actions run for real versus needing an integration.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "test_automation",
    description:
      "Fire a workflow once with sample data so the user can see what it does. Reports the real result of every step. SMS/email steps are NOT sent to customers in a test — they go to the owner's own email (or are shown as 'would send to X') instead.",
    input_schema: {
      type: "object",
      properties: { workflowId: { type: "string", description: "The workflow id" } },
      required: ["workflowId"],
    },
  },

  {
    name: "update_automation",
    description: "Change an existing automation: switch it on or off, rename it, change what starts it (trigger) or replace its steps. Use list_automations for the id and list_automation_options for valid trigger/action ids. Only pass what's changing.",
    input_schema: {
      type: "object",
      properties: {
        workflowId: { type: "string", description: "The workflow id" },
        enabled: { type: "boolean", description: "true to switch it on, false to pause it" },
        name: { type: "string", description: "New name" },
        trigger: { type: "string", description: "New trigger id" },
        actions: {
          type: "array",
          description: "The full new list of steps, in order (replaces the old ones)",
          items: STEP_SCHEMA,
        },
      },
      required: ["workflowId"],
    },
  },
  {
    name: "delete_automation",
    description: "Delete an automation for good. Only when the owner clearly asks to delete/remove it — to stop it temporarily, use update_automation with enabled:false instead.",
    input_schema: {
      type: "object",
      properties: { workflowId: { type: "string", description: "The workflow id" } },
      required: ["workflowId"],
    },
  },

  // ---- customers & bookings: reading and changing what's there ----
  {
    name: "list_leads",
    description: "Look up customers/leads in the CRM — by name, email, phone or interest, and/or by stage. Use before updating one, or when the owner asks who's in the pipeline.",
    input_schema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Text to match against name, email, phone or interest" },
        status: { type: "string", enum: ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"] },
        limit: { type: "integer", description: "Max results, default 15" },
      },
    },
  },
  {
    name: "update_lead",
    description: "Update a customer/lead: move them to a new stage, add a note, set a follow-up reminder, or fix their contact details. Use list_leads first for the id. Marking a lead 'won' fires any 'Lead marked as won' automations.",
    input_schema: {
      type: "object",
      properties: {
        leadId: { type: "string" },
        status: { type: "string", enum: ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"] },
        note: { type: "string", description: "A note to add to their record" },
        followUp: { type: "string", description: "What the follow-up reminder should say" },
        followUpInHours: { type: "integer", description: "When the follow-up is due, in hours from now (default 24)" },
        phone: { type: "string" },
        email: { type: "string" },
        interest: { type: "string" },
      },
      required: ["leadId"],
    },
  },
  {
    name: "list_appointments",
    description: "See bookings — upcoming by default. Use before rescheduling or cancelling, or when the owner asks what's coming up.",
    input_schema: {
      type: "object",
      properties: {
        include_past: { type: "boolean", description: "Include past and cancelled bookings too" },
        limit: { type: "integer", description: "Max results, default 15" },
      },
    },
  },
  {
    name: "cancel_appointment",
    description: "Cancel a booking (also removes it from Google Calendar if connected, and fires any 'Appointment cancelled' automations). Only when the owner asks. Use list_appointments for the id.",
    input_schema: {
      type: "object",
      properties: { appointmentId: { type: "string" }, reason: { type: "string" } },
      required: ["appointmentId"],
    },
  },

  // ---- the business profile ----
  {
    name: "update_business_profile",
    description: "Save changes to the business profile everything else works from (name, what they do, services, area, contact details, tone, timezone…). Use when the owner tells you a fact that belongs there, e.g. a new phone number or service. Only pass fields that change.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string" }, businessType: { type: "string" }, tagline: { type: "string" },
        services: { type: "array", items: { type: "string" }, description: "The full list of services" },
        audience: { type: "string" }, tone: { type: "string" }, location: { type: "string" },
        keywords: { type: "array", items: { type: "string" } },
        email: { type: "string" }, phone: { type: "string" }, address: { type: "string" },
        timezone: { type: "string", description: "IANA name, e.g. Australia/Perth" },
      },
    },
  },

  // ---- building things: the customer's website ----
  {
    name: "get_website",
    description: "Check the state of the business's website — whether it's an external site we only link to, a site you built (which you can edit), or nothing yet.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "build_website",
    description:
      "Write a complete one-page website for this business and save it as a draft (publish_website makes it live). YOU write the full HTML yourself: a single self-contained file with inline <style>, no external files, no frameworks, no placeholder lorem ipsum. Use the real business profile and knowledge base. Make it genuinely attractive — a hero, what they do, why choose them, and contact details. This replaces the current built site (the previous version is kept and can be restored).",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Page title" },
        html: { type: "string", description: "The complete HTML document, inline CSS included" },
        note: { type: "string", description: "One line on what this version is, e.g. 'first draft' or 'warmer colours'" },
      },
      required: ["title", "html"],
    },
  },
  {
    name: "edit_website",
    description:
      "Change the site you built. Pass the FULL new HTML (read it first with get_website_html, make your changes, send the whole document back). Only works on a site HarperLinks built — we can't edit someone else's hosted site without their CMS access.",
    input_schema: {
      type: "object",
      properties: {
        html: { type: "string", description: "The complete updated HTML document" },
        note: { type: "string", description: "What you changed, in one line" },
      },
      required: ["html", "note"],
    },
  },
  {
    name: "publish_website",
    description:
      "Publish the draft website to its public address. This runs the full security scan first and REFUSES if any security check fails — report the failures honestly and fix them with edit_website before trying again.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "get_website_html",
    description: "Read the current HTML of the site you built, so you can edit it precisely.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "generate_image",
    description:
      "REALLY design and render a branded social media image (PNG) — gradient/clean/dark layout with the business name, your headline and sub-line. Use for 'make me an image/graphic/post picture'. Optionally attach it straight onto an existing post with attach_to.",
    input_schema: {
      type: "object",
      properties: {
        headline: { type: "string", description: "The big text on the image — short and punchy, under 12 words" },
        sub: { type: "string", description: "Smaller supporting line (optional)" },
        style: { type: "string", enum: ["bold", "clean", "dark"], description: "bold = brand gradient, clean = white, dark = charcoal" },
        format: { type: "string", enum: ["square", "story", "wide"], description: "square = feed, story = Stories/Reels/TikTok, wide = YouTube/link cards" },
        attach_to: { type: "string", description: "Optional post id — attaches the image to that post" },
      },
      required: ["headline"],
    },
  },
  {
    name: "generate_photo",
    description:
      "REALLY make an AI picture (a real-looking photo: products, places, people, scenes) for a post. Optionally lay a short headline over it in clean type — never ask the picture itself to contain words. Use for 'make me a picture/photo/image of ...'. Use generate_image instead for a text-only branded graphic.",
    input_schema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: "What the picture shows, concretely: subject, setting, light, mood. No text or logos." },
        headline: { type: "string", description: "Optional short headline laid over the bottom of the picture (under 10 words)" },
        sub: { type: "string", description: "Optional smaller line under the headline" },
        format: { type: "string", enum: ["square", "story", "wide"], description: "square = feed, story = Stories/Reels/TikTok, wide = YouTube" },
        attach_to: { type: "string", description: "Optional post id — attaches the picture to that post" },
      },
      required: ["prompt"],
    },
  },
  {
    name: "generate_video",
    description:
      "REALLY produce an MP4 video with music and sound effects, in the business's own brand colour with its logo and website. Use for 'make me a video/reel/TikTok/ad'. Default theme 'premium': dark stage, product cards that build themselves (inbox, chat, calendar, feed), characters and icons that shape-morph, a logo hit, a brand-colour end card. Build it from the business's real details. End with an 'end' scene. Optionally attach to a post with attach_to.",
    input_schema: {
      type: "object",
      properties: {
        scenes: {
          type: "array",
          description: require("./motion-premium").SCENE_GUIDE + "\nFor theme light/dark (plain words only): title {text, sub}; words {text}; stat; list {items}; image; end.",
          items: { type: "object", properties: { type: { type: "string" } }, required: ["type"], additionalProperties: true },
        },
        theme: { type: "string", enum: ["premium", "studio", "editorial", "playful", "light", "dark"], description: "premium (default) = dark cinematic branded style with music; studio = clean Apple white; editorial = white, huge bold type, brand-colour wipes; playful = warm white, bouncy, confetti; light/dark = plain words-only" },
        format: { type: "string", enum: ["story", "square", "wide"], description: "story (9:16) is right for Reels/TikTok" },
        attach_to: { type: "string", description: "Optional post id — attaches the video to that post" },
      },
      required: ["scenes"],
    },
  },
  {
    name: "manage_employee",
    description:
      "Activate, pause, or change the operating mode of an AI employee. Employee ids: social (Sage, Social Media Manager), support (Riley, Customer Support), receptionist (Harper), sales (Flynn), web (Indi, Website Builder), manager (Darcy, Business Manager). Modes: assisted, supervised, autonomous.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Employee id, e.g. 'content' or 'manager'" },
        enabled: { type: "boolean", description: "true to activate, false to pause" },
        mode: { type: "string", enum: ["assisted", "supervised", "autonomous"] },
      },
      required: ["id"],
    },
  },
  {
    name: "get_usage",
    description: "Check this month's AI usage budget — cap, spent, remaining. Use when the user asks about usage, limits, or costs.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "list_tasks",
    description: "List the user's open tasks and reminders.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "complete_task",
    description: "Mark a task as done. Pass the task id from list_tasks, or part of its wording.",
    input_schema: {
      type: "object",
      properties: { task: { type: "string", description: "Task id or a distinctive part of its text" } },
      required: ["task"],
    },
  },
  {
    name: "get_insights",
    description: "What's performing: real engagement analysis of this account's published posts (best post types, platforms, timing) plus the current content mix. Honest when there's no data yet. Use for 'what's working', 'why aren't we growing', and before planning new content.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "remember",
    description: "Save something the owner has told you so you still know it in future conversations — a preference (e.g. how they like to be addressed), a standing rule ('we never discount'), a person, a goal, or a fact about how they work. ONLY save what the owner has actually said or confirmed; never save a guess, and never save something already in the business profile or knowledge base.",
    input_schema: {
      type: "object",
      properties: {
        fact: { type: "string", description: "The thing to remember, in one short sentence, written as a fact (e.g. 'The owner prefers texts to phone calls')" },
        category: { type: "string", enum: ["preference", "business", "person", "rule", "goal", "other"], description: "What kind of fact this is" },
      },
      required: ["fact"],
    },
  },
  {
    name: "recall",
    description: "Search what you've remembered about this owner and business. Use before asking the owner something they may have already told you.",
    input_schema: {
      type: "object",
      properties: { about: { type: "string", description: "What you're trying to remember, e.g. 'pricing rules' or 'his name'. Leave blank for everything." } },
    },
  },
  {
    name: "forget",
    description: "Delete a remembered fact, when the owner says it's wrong or no longer true. Pass the memory id from recall (best), or the whole fact word for word. A partial phrase deletes nothing — it lists the matching facts and their ids so you can pick one.",
    input_schema: {
      type: "object",
      properties: { fact: { type: "string", description: "The memory id, or the full text of the fact to forget" } },
      required: ["fact"],
    },
  },
  {
    name: "open_page",
    description: "Open a page in the owner's dashboard so they're looking at what you're talking about. Use it when your answer IS somewhere on screen — 'show me the calendar', 'where are my leads', 'take me to settings' — and after you've finished work the owner should see (e.g. you wrote posts, so open the social page). One call per answer at most; don't yank them around.",
    input_schema: {
      type: "object",
      properties: {
        page: {
          type: "string",
          enum: ["overview", "employees", "automations", "social", "website", "crm", "appointments", "analytics", "integrations", "team", "settings", "billing"],
          description: "overview=home, employees=the AI team, crm=customers & leads, integrations=connect apps",
        },
        why: { type: "string", description: "Short reason shown to the owner, e.g. 'Here's this week's calendar'" },
        start_tutorial: {
          type: "boolean",
          description: "Start the full guided tutorial (the same one offered after setup): a walk round the dashboard that helps them connect accounts and their calendar, check their details and link their website. Use when they ask for the tutorial, a tour, to be shown around, or how to get set up. Pass page 'overview' with it.",
        },
        point_at: {
          type: "array", maxItems: 6,
          description: "When the owner asks how or where to do something, walk them through it ON the page: each item highlights one thing to click or fill, in order. Your chat window closes while they follow along. Use the exact visible label (button text, field name or tab name), e.g. 'Save changes', 'Business name', 'Link & learn'.",
          items: { type: "object", properties: {
            label: { type: "string", description: "Exact visible text of the button, link, tab or field label" },
            say: { type: "string", description: "One short instruction, e.g. 'Type your business name here'" },
          }, required: ["label", "say"] },
        },
      },
      required: ["page"],
    },
  },
  {
    name: "research_competitor",
    description: "Read a competitor's website (crawls their real pages) and compare them against this business — their offer, strengths, and the gaps we can use. Use when the user names a competitor or asks who/what they're up against.",
    input_schema: {
      type: "object",
      properties: { url: { type: "string", description: "The competitor's website address" } },
      required: ["url"],
    },
  },
];

// ---- handlers ---------------------------------------------------------------
function makeHandlers(base = dt.now(), employeeId) {
  return {
    async read_link(input) {
      try {
        const p = await readLink(input.url);
        const head = [p.title && `Title: ${p.title}`, p.description && `Description: ${p.description}`, `Address: ${p.url}`].filter(Boolean).join("\n");
        return { ok: true, content: `${head}\n\n${p.text || "(no readable text on the page)"}${p.truncated ? "\n\n[page continues — this is the first part]" : ""}` };
      } catch (e) {
        return { ok: false, content: `Couldn't read that link: ${e.message}` };
      }
    },

    async ingest_website(input) {
      // Billed through the ledger: nothing is charged unless the work
      // succeeds, and anything expensive is held first.
      const billed = await charge.run("website.learn", { refId: input && input.attach_to }, async () => {
        try {
          const profile = await ingestWebsite(input.url);
          return {
            ok: true,
            content: `Learned the business: ${profile.name} (${profile.businessType}). Tagline: "${profile.tagline}". Services: ${(profile.services || []).join("; ") || "none found"}. Tone: ${profile.tone}.`,
            action: { type: "profile", profile },
          };
        } catch (e) {
          return { ok: false, content: `Ingest failed: ${e.message}` };
        }
      });
      if (!billed.ok && billed.needsTopup) return { ok: false, content: billed.reason, action: { type: "needs_credits", cost: billed.cost } };
      // Billed on a guess up front; if the real video (narration included)
      // ran into more 15-second blocks, charge those too.
      const extra = Math.ceil(realSec / 15) - Math.ceil(Math.ceil(guess) / 15);
      if (billed.ok && extra > 0) { try { await charge.run("social.video", { refId: input.attach_to, units: extra * 15 }, async () => ({ ok: true })); } catch { /* best effort */ } }
      return billed.result;
    },

    get_business_profile() {
      const p = store.getProfile();
      if (!p.configured) return { ok: true, content: "No business profile yet — ask the user for their website URL and call ingest_website." };
      return { ok: true, content: JSON.stringify(p) };
    },

    // ---- automations ----
    list_automation_options() {
      const events = require("./events");
      return {
        ok: true,
        content:
          "TRIGGERS: " + events.TRIGGERS.map((t) => `${t.id} (${t.label})`).join("; ") +
          "\nACTIONS: " + events.ACTIONS.map((a) => `${a.id} (${a.label})${a.local ? " [runs for real]" : ` [needs ${a.needs}]`}`).join("; ") +
          "\nCONNECTORS (for send_webhook — set connectorId on the action): " +
          (require("./connectors").listPublic().map((c) => `${c.id} (${c.name})`).join("; ") || "none added yet"),
      };
    },

    list_automations() {
      const wfs = store.getCol("workflows");
      if (!wfs.length) return { ok: true, content: "No automations yet." };
      return {
        ok: true,
        content: wfs.map((w) =>
          `[${w.id}] "${w.name}" — when ${w.trigger} → ${w.actions.map((a) => a.type).join(" → ")} · ${w.enabled ? "ON" : "OFF"} · ${(w.runs || []).length} run(s)`
        ).join("\n"),
      };
    },

    create_automation(input) {
      const events = require("./events");
      const validTrigger = events.TRIGGERS.some((t) => t.id === input.trigger);
      if (!validTrigger) {
        return { ok: false, content: `"${input.trigger}" isn't a real trigger. Call list_automation_options first.` };
      }
      const actions = (input.actions || []).filter((a) => a && a.type);
      const bad = actions.find((a) => !isRealAction(events, a.type));
      if (!actions.length) return { ok: false, content: "A workflow needs at least one action." };
      if (bad) return { ok: false, content: `"${bad.type}" isn't a real action. Call list_automation_options first.` };

      const wfs = store.getCol("workflows");
      const record = {
        id: store.newId("wf"),
        name: String(input.name || "").trim().slice(0, 80) || "New automation",
        trigger: input.trigger,
        actions: actions.map(cleanStep),
        enabled: true,
        runs: [],
        createdAt: new Date().toISOString(),
      };
      wfs.push(record);
      store.saveCol("workflows", wfs);
      store.logActivity("automation", `Workflow created by your AI team: "${record.name}"`);
      // Say what's actually missing now, not a blanket "will skip": SMS needs
      // Twilio saved; email goes out through the platform mailer.
      const needs = [];
      if (record.actions.some((a) => a.type === "send_sms")) {
        let tw = false; try { tw = require("./twilio").isConfigured(); } catch { /* treat as not connected */ }
        if (!tw) needs.push("Twilio (for the SMS step)");
      }
      const unwritten = record.actions.filter((a) => (a.type === "send_sms" || a.type === "send_email") && !a.message && !a.note);
      return {
        ok: true,
        content: `Created [${record.id}] "${record.name}" and switched it on.` +
          (needs.length ? ` Heads up: ${needs.join(" and ")} isn't connected yet, so that step will fail with a logged reason until it is.` : "") +
          (unwritten.length ? ` Warning: ${unwritten.length} send step(s) have no message — set "message" with update_automation or they'll refuse to send.` : ""),
        action: { type: "automation", record },
      };
    },

    update_automation(input) {
      const ev = require("./events");
      const wfs = store.getCol("workflows");
      const wf = wfs.find((w) => w.id === input.workflowId);
      if (!wf) return { ok: false, content: "No workflow with that id — call list_automations." };
      const changed = [];
      if (input.trigger) {
        if (!ev.TRIGGERS.some((t) => t.id === input.trigger)) return { ok: false, content: `"${input.trigger}" isn't a real trigger. Call list_automation_options first.` };
        wf.trigger = input.trigger; changed.push("trigger");
      }
      if (Array.isArray(input.actions)) {
        const acts = input.actions.filter((a) => a && a.type);
        if (!acts.length) return { ok: false, content: "A workflow needs at least one step." };
        const bad = acts.find((a) => !isRealAction(ev, a.type));
        if (bad) return { ok: false, content: `"${bad.type}" isn't a real action. Call list_automation_options first.` };
        wf.actions = acts.map(cleanStep); changed.push("steps");
      }
      if (input.name && String(input.name).trim()) { wf.name = String(input.name).trim().slice(0, 80); changed.push("name"); }
      if (typeof input.enabled === "boolean") { wf.enabled = input.enabled; changed.push(input.enabled ? "switched on" : "paused"); }
      if (!changed.length) return { ok: false, content: "Nothing to change — pass enabled, name, trigger or actions." };
      store.saveCol("workflows", wfs);
      store.logActivity("automation", `Your AI team updated "${wf.name}" (${changed.join(", ")})`);
      return { ok: true, content: `Updated [${wf.id}] "${wf.name}": ${changed.join(", ")}. It's ${wf.enabled ? "ON" : "OFF"}.`, action: { type: "automation", record: wf } };
    },

    delete_automation(input) {
      const wfs = store.getCol("workflows");
      const idx = wfs.findIndex((w) => w.id === input.workflowId);
      if (idx === -1) return { ok: false, content: "No workflow with that id — call list_automations." };
      const [gone] = wfs.splice(idx, 1);
      store.saveCol("workflows", wfs);
      store.logActivity("automation", `Your AI team deleted the automation "${gone.name}"`);
      return { ok: true, content: `Deleted "${gone.name}".` };
    },

    list_leads(input) {
      const q = String(input.search || "").toLowerCase().trim();
      let leads = store.getCol("leads").slice().reverse();
      if (input.status) leads = leads.filter((l) => l.status === input.status);
      if (q) leads = leads.filter((l) => [l.name, l.email, l.phone, l.interest].some((v) => String(v || "").toLowerCase().includes(q)));
      const n = Math.min(50, input.limit || 15);
      if (!leads.length) return { ok: true, content: "No matching leads." };
      return {
        ok: true,
        content: leads.slice(0, n).map((l) =>
          `[${l.id}] ${l.name} · ${l.status}${l.interest ? " · " + l.interest : ""}${l.phone ? " · " + l.phone : ""}${l.email ? " · " + l.email : ""}` +
          `${(l.followUps || []).filter((f) => !f.done).length ? " · " + (l.followUps || []).filter((f) => !f.done).length + " open follow-up(s)" : ""}`
        ).join("\n") + (leads.length > n ? `\n…and ${leads.length - n} more.` : ""),
      };
    },

    update_lead(input) {
      const STAGES = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"];
      const leads = store.getCol("leads");
      const lead = leads.find((l) => l.id === input.leadId);
      if (!lead) return { ok: false, content: "No lead with that id — call list_leads." };
      const did = [];
      let won = false;
      ["phone", "email", "interest"].forEach((k) => { const v = String(input[k] == null ? "" : input[k]).trim(); if (v) { lead[k] = v.slice(0, 300); did.push(k); } });
      if (input.status && STAGES.includes(input.status) && input.status !== lead.status) {
        lead.history = lead.history || [];
        lead.history.push({ at: new Date().toISOString(), from: lead.status, to: input.status, by: "ai" });
        lead.status = input.status; did.push("moved to " + input.status);
        won = input.status === "won";
      }
      const noteText = String(input.note == null ? "" : input.note).trim();
      if (noteText) {
        lead.notes = Array.isArray(lead.notes) ? lead.notes : [];
        lead.notes.push({ at: new Date().toISOString(), text: noteText, by: "ai" });
        did.push("note added");
      }
      const fuText = String(input.followUp == null ? "" : input.followUp).trim();
      if (fuText) {
        const hrs = Number(input.followUpInHours);
        lead.followUps = Array.isArray(lead.followUps) ? lead.followUps : [];
        lead.followUps.push({ id: store.newId("fu"), note: fuText,
          due: new Date(Date.now() + (Number.isFinite(hrs) && hrs > 0 ? hrs : 24) * 3600e3).toISOString(), done: false, createdBy: "ai" });
        did.push("follow-up set");
      }
      if (!did.length) return { ok: false, content: "Nothing to change." };
      store.saveCol("leads", leads);
      store.logActivity("lead", `${lead.name}: ${did.join(", ")}`, lead.id);
      if (won) events.emit("lead.won", { leadId: lead.id, summary: lead.name });
      return { ok: true, content: `Updated ${lead.name}: ${did.join(", ")}.`, action: { type: "lead", record: lead } };
    },

    list_appointments(input) {
      const now = Date.now();
      let appts = store.getCol("appointments").slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
      if (!input.include_past) appts = appts.filter((a) => a.status !== "cancelled" && new Date(a.startsAt).getTime() >= now - 3600e3);
      const n = Math.min(50, input.limit || 15);
      if (!appts.length) return { ok: true, content: input.include_past ? "No bookings at all yet." : "Nothing booked coming up." };
      return { ok: true, content: appts.slice(0, n).map((a) =>
        `[${a.id}] ${formatWhen(a.startsAt)} · ${a.customer_name} · ${a.service} · ${a.durationMinutes || 60} min · ${a.status}`).join("\n") };
    },

    async cancel_appointment(input) {
      const appts = store.getCol("appointments");
      const appt = appts.find((a) => a.id === input.appointmentId);
      if (!appt) return { ok: false, content: "No booking with that id — call list_appointments." };
      if (appt.status === "cancelled") return { ok: true, content: "That booking was already cancelled." };
      appt.status = "cancelled";
      if (input.reason) appt.cancelReason = String(input.reason).slice(0, 200);
      store.saveCol("appointments", appts);
      await calendarSync.update(appt);
      store.logActivity("appointment", `Cancelled ${appt.customer_name}'s ${appt.service}`, appt.id);
      events.emit("appointment.cancelled", { appointmentId: appt.id, summary: appt.customer_name });
      return { ok: true, content: `Cancelled ${appt.customer_name} — ${appt.service} on ${formatWhen(appt.startsAt)}.`, action: { type: "appointment", record: appt } };
    },

    update_business_profile(input) {
      const FIELDS = ["name", "businessType", "tagline", "services", "audience", "tone", "location", "keywords", "email", "phone", "address", "timezone"];
      const LISTS = new Set(["services", "keywords"]);
      const profile = store.getProfile() || {};
      const did = [];
      for (const f of FIELDS) {
        if (!(f in input) || input[f] == null) continue;
        let v = input[f];
        if (LISTS.has(f)) v = (Array.isArray(v) ? v : String(v).split(",")).map((x) => String(x).trim()).filter(Boolean);
        else v = String(v).trim();
        profile[f] = v; did.push(f);
      }
      if (!did.length) return { ok: false, content: "No profile fields given." };
      if (profile.name) profile.configured = true;
      store.saveProfile(profile);
      store.logActivity("knowledge", `Your AI team updated the business profile (${did.join(", ")})`);
      return { ok: true, content: `Saved to the business profile: ${did.join(", ")}.` };
    },

    async test_automation(input) {
      const events = require("./events");
      const wfs = store.getCol("workflows");
      const wf = wfs.find((w) => w.id === input.workflowId);
      if (!wf) return { ok: false, content: "No workflow with that id — call list_automations." };

      // The run is found by its own id, not by counting: runs are capped at
      // 50, so past the cap "everything after the old length" was nothing.
      // test:true keeps SMS/email steps away from real customers.
      const testRunId = store.newId("test");
      const leads = store.getCol("leads");
      const payload = { leadId: leads.length ? leads[leads.length - 1].id : null, summary: "test run from your AI team", test: true, testRunId };

      const wasEnabled = wf.enabled;
      wf.enabled = true;
      store.saveCol("workflows", wfs);
      await events.emit(wf.trigger, payload);

      const after = store.getCol("workflows");
      const updated = after.find((w) => w.id === wf.id);
      updated.enabled = wasEnabled;
      store.saveCol("workflows", after);

      const fresh = (updated.runs || []).filter((r) => r.testRunId === testRunId);
      if (!fresh.length) return { ok: true, content: "Fired it, but nothing was recorded — the trigger may need real data (e.g. an actual lead) to do anything." };
      const last = fresh[fresh.length - 1];
      // events.js records each step as { action, ok, error }
      const steps = (last.results || []).map((st) => `${st.action}: ${st.ok ? "ran" : "did not run"}${st.error ? ` — ${st.error}` : ""}${st.note ? ` (${st.note})` : ""}`);
      return {
        ok: true,
        content: `Test fired "${updated.name}". ${steps.length ? steps.join(" | ") : "No steps recorded."}`,
        action: { type: "automation", record: updated },
      };
    },

    // ---- website ----
    get_website() {
      const website = require("./website");
      const w = website.get();
      if (w.mode === "external") return { ok: true, content: `They already have a site at ${w.externalUrl}. We can show it in a preview but can't edit it without their CMS access — offer to build a new HarperLinks page instead, or to write copy they can paste in.` };
      if (w.mode === "built") return { ok: true, content: `A HarperLinks-built site exists ("${w.title}"), last updated ${w.updatedAt}. You can edit it with edit_website. ${w.versions.length} earlier version(s) saved.` };
      return { ok: true, content: "No website yet. Offer to build one — you write the whole page." };
    },

    publish_website() {
      const website = require("./website");
      try {
        const out = website.publish();
        const r = out.report;
        return {
          ok: true,
          content: `Published — the page passed all ${r.checks.length - r.qualFails} blocking checks (overall score ${r.score}%).` +
            (r.qualFails ? ` ${r.qualFails} quality suggestion(s) remain: ` + r.checks.filter(c => !c.ok).map(c => c.label).join("; ") : " Every check passed."),
          action: { type: "website", record: { published: true } },
        };
      } catch (e) {
        let detail = "";
        try {
          const rep = website.scan();
          detail = rep.checks.filter(c => c.kind === "security" && !c.ok).map(c => `${c.label}: ${c.detail}`).join(" | ");
        } catch (_) { /* no draft */ }
        return { ok: false, content: `Couldn't publish — ${e.message}${detail ? " Details: " + detail : ""}` };
      }
    },

    get_website_html() {
      const website = require("./website");
      const w = website.get();
      if (w.mode !== "built" || !w.html) return { ok: false, content: "There's no HarperLinks-built site to read yet." };
      return { ok: true, content: w.html };
    },

    async build_website(input) {
      const website = require("./website");
      try {
        // Credits are reserved first; with none left, nothing is saved.
        const billed = await charge.run("website.build", { refId: "site" },
          async () => website.saveHtml(input.html, { title: input.title, note: input.note || "first draft" }));
        if (!billed.ok) return { ok: false, content: `Not enough credits to build the website (${billed.reason || "top up to continue"}). Nothing was changed.` };
        const out = billed.result;
        return {
          ok: true,
          content: `Saved "${input.title}" as a draft. The preview on the Website page shows it now; it is NOT live yet — run publish_website (it security-scans first), or the owner can hit Publish on the Website page.`,
          action: { type: "website", record: { title: out.title, updatedAt: out.updatedAt, note: input.note || "first draft" } },
        };
      } catch (e) {
        return { ok: false, content: `Couldn't save that page — ${e.message}` };
      }
    },

    async edit_website(input) {
      const website = require("./website");
      const current = website.get();
      if (current.mode !== "built") {
        return { ok: false, content: "There's no HarperLinks-built site to edit. Use build_website to create one, or tell the user we can't edit an externally hosted site without CMS access." };
      }
      try {
        // a rewrite costs more than a tweak; the split is by how much HTML changed
        const big = Math.abs(String(input.html || "").length - String(current.html || "").length) > 1200;
        const billed = await charge.run(big ? "website.edit_large" : "website.edit_small", { refId: "site" },
          async () => website.saveHtml(input.html, { title: current.title, note: input.note }));
        if (!billed.ok) return { ok: false, content: `Not enough credits for that edit (${billed.reason || "top up to continue"}). Nothing was changed.` };
        const out = billed.result;
        return {
          ok: true,
          content: `Saved the edit as a draft — ${input.note}. The Website page preview shows it; publish_website makes it live after the security scan passes.`,
          action: { type: "website", record: { title: out.title, updatedAt: out.updatedAt, note: input.note } },
        };
      } catch (e) {
        return { ok: false, content: `Couldn't save that edit — ${e.message}` };
      }
    },

    async create_post(input) {
      if (!PLATFORMS.includes(input.platform)) {
        return { ok: false, content: `Unknown platform "${input.platform}". Use one of: ${PLATFORMS.join(", ")}.` };
      }
      const postText = String(input.content == null ? "" : input.content).trim();
      if (!postText) {
        return { ok: false, content: "Post content is empty." };
      }
      const posts = store.getPosts();
      const idx = Number.isInteger(input.batchIndex) ? input.batchIndex : 0;
      let scheduledAt = null;
      let heldForApproval = false;
      if (input.scheduledFor) {
        const when = resolveWhen(input.scheduledFor, base, idx);
        if (!when) return { ok: false, content: `Couldn't understand the time "${input.scheduledFor}". Ask the user for a clearer time.` };
        if (when <= base) return { ok: false, content: `"${input.scheduledFor}" works out to a time that's already passed. Pick a future time.` };
        // Putting a post on the schedule is an "act" — in Assisted mode it
        // lands as a draft instead. This asks about whoever is actually
        // running the tool, not always Sage: the manager and the owner's own
        // assistant can create posts too, and used to inherit Sage's setting.
        if (guard.allows(employeeId, "act")) {
          scheduledAt = when.toISOString();
        } else {
          heldForApproval = true;
        }
      }
      const record = {
        id: store.newPostId(),
        platform: input.platform,
        content: postText,
        hashtags: Array.isArray(input.hashtags) ? input.hashtags.map((h) => String(h || "").trim().replace(/^#/, "")).filter(Boolean) : [],
        isVideo: !!input.isVideo,
        isStory: !!input.isStory,
        status: scheduledAt ? "scheduled" : "draft",
        scheduledAt,
        createdAt: new Date().toISOString(),
        publishedAt: null,
        simulated: true,
        createdBy: "chat",
      };
      // Charged first, saved inside: with no credits left, nothing is saved
      // (same as build_website). Re-read inside so a post saved meanwhile
      // isn't overwritten by the copy read above.
      // A picture the owner dropped into the chat becomes this post's image.
      if (input.uploadId) {
        const up = require("./uploads").read(String(input.uploadId));
        if (!up || !/^image\//.test(up.row.mime || "")) return { ok: false, content: "That upload isn't a picture I can post. Ask the owner for a JPG or PNG." };
        const path = require("path");
        const ext = /png/.test(up.row.mime) ? "png" : "jpg";
        const file = "up_" + Date.now().toString(36) + require("crypto").randomBytes(6).toString("hex") + "." + ext;
        const dirM = path.join(store.accountDir(), "media");
        require("fs").mkdirSync(dirM, { recursive: true });
        require("fs").writeFileSync(path.join(dirM, file), up.buf);
        const lib = store.getCol("media", []);
        lib.push({ id: file.replace(/\.\w+$/, ""), type: "image", file, kind: "upload", headline: up.row.name || "Your picture", createdAt: new Date().toISOString() });
        while (lib.length > 200) lib.shift();
        store.saveCol("media", lib);
        record.mediaId = file.replace(/\.\w+$/, ""); record.mediaFile = file; record.mediaSource = "Your picture";
        record.mediaUrl = require("./media").publicUrl(file);
      }
      const billed = await charge.run("social.post", { refId: record.id }, async () => {
        const fresh = store.getPosts();
        fresh.push(record);
        store.savePosts(fresh);
        return record;
      });
      if (!billed.ok) return { ok: false, content: `Not enough credits to save that post (${billed.reason || "top up to continue"}). Nothing was saved.` };
      store.logActivity(
        scheduledAt ? "scheduled" : "created",
        scheduledAt ? `Scheduled ${record.platform} post for ${formatWhen(scheduledAt)}`
          : heldForApproval ? `Drafted a ${record.platform} post (held for approval — Sage is in Assisted mode)`
          : `Drafted a ${record.platform} post`,
        record.id
      );
      return {
        ok: true,
        content: heldForApproval
          ? `Saved ${record.id} as a DRAFT — Sage is in Assisted mode, so scheduling needs the owner's approval. Tell the user it's held for their sign-off (they can approve in the queue, or switch Sage to Supervised/Autonomous).`
          : `Saved ${record.id} (${record.platform}, ${record.status}${scheduledAt ? ", " + formatWhen(scheduledAt) : ""}).`,
        action: { type: "post", record, heldForApproval },
      };
    },

    schedule_post(input) {
      const posts = store.getPosts();
      const post = findPost(posts, input.postId);
      if (!post) return { ok: false, content: `No post found with id "${input.postId}".` };
      const when = resolveWhen(input.when, base, Number.isInteger(input.batchIndex) ? input.batchIndex : 0);
      if (!when) return { ok: false, content: `Couldn't understand the time "${input.when}".` };
      if (when <= base) return { ok: false, content: `"${input.when}" is in the past. Pick a future time.` };
      post.scheduledAt = when.toISOString();
      post.status = "scheduled";
      store.savePosts(posts);
      store.logActivity("scheduled", `Scheduled ${post.platform} post for ${formatWhen(post.scheduledAt)}`, post.id);
      return { ok: true, content: `Scheduled ${post.id} for ${formatWhen(post.scheduledAt)}.`, action: { type: "post", record: post } };
    },

    list_scheduled_posts(input) {
      let posts = store.getPosts();
      if (input && input.status) posts = posts.filter((p) => p.status === input.status);
      if (!posts.length) return { ok: true, content: "No posts match." };
      return { ok: true, content: posts.map(describePost).join("\n") };
    },

    add_task(input) {
      if (!String(input.what || "").trim()) return { ok: false, content: "What's the task?" };
      const tasks = store.getCol("tasks");
      let dueAt = null;
      if (input.when) {
        const when = resolveWhen(input.when, base);
        if (when && when > base) dueAt = when.toISOString();
      }
      const record = {
        id: store.newId("task"),
        what: String(input.what).trim().replace(/[.?!]$/, ""),
        dueAt,
        status: "open",
        createdAt: new Date().toISOString(),
      };
      tasks.push(record);
      store.saveCol("tasks", tasks);
      store.logActivity("task", `Task added: ${record.what}${dueAt ? ` (due ${formatWhen(dueAt)})` : ""}`, record.id);
      return { ok: true, content: `Task saved: "${record.what}"${dueAt ? ` due ${formatWhen(dueAt)}` : ""}.`, action: { type: "task", record } };
    },

    open_page(input) {
      const PAGES = ["overview", "employees", "automations", "social", "website", "crm",
        "appointments", "analytics", "integrations", "team", "settings", "billing"];
      const page = String(input.page || "").trim();
      if (!PAGES.includes(page)) return { ok: false, content: `No page called "${page}".` };
      // The navigation itself happens in the browser — this hands it the
      // instruction. The reply still has to stand on its own, because the
      // owner may be reading it on a page that didn't change.
      return {
        ok: true,
        content: input.start_tutorial === true
        ? "Started the guided tutorial: Harper is walking them round each page and pointing at what to press. Keep your reply to one short line."
        : `Opened the ${page} page for them${(input.point_at || []).length ? " and started pointing at each step on screen — keep your reply short, they're following the highlights" : ""}.`,
        action: { type: "navigate", page, why: String(input.why || "").slice(0, 80),
          tutorial: input.start_tutorial === true,
          points: (Array.isArray(input.point_at) ? input.point_at : []).slice(0, 6)
            .map((p) => ({ label: String(p.label || "").slice(0, 60), say: String(p.say || "").slice(0, 160) }))
            .filter((p) => p.label) },
      };
    },

    get_knowledge() {
      return { ok: true, content: JSON.stringify(store.getKnowledge()) };
    },

    remember(input) {
      const out = memory.remember(input.fact, { category: input.category, employee: employeeId });
      if (!out.saved) return { ok: false, content: out.reason || "Couldn't save that." };
      return {
        ok: true,
        content: out.duplicate
          ? `Already remembered that one — noted that it came up again.`
          : `Remembered: "${out.record.text}". It'll be there next time, and the owner can see or delete it in Settings → What your AI remembers.`,
        action: { type: "memory", record: out.record },
      };
    },

    recall(input) {
      const hits = memory.search(input && input.about, 10);
      if (!hits.length) {
        return { ok: true, content: memory.all().length ? "Nothing remembered about that." : "Memory is empty so far — nothing has been saved yet." };
      }
      return { ok: true, content: hits.map((m) => `${m.id}: ${m.text}`).join("\n") };
    },

    forget(input) {
      const out = memory.forget(input.fact);
      return out.removed
        ? { ok: true, content: `Forgotten (${out.removed} item${out.removed > 1 ? "s" : ""} removed).`, action: { type: "memory", removed: out.removed } }
        : out.candidates && out.candidates.length
          ? { ok: false, content: "Nothing deleted — that matched part of these facts. Call forget again with the right id:\n" + out.candidates.map((m) => `[${m.id}] ${m.text}`).join("\n") }
          : { ok: false, content: "Couldn't find a remembered fact matching that." };
    },

    async generate_image(input) {
      // Billed through the ledger: nothing is charged unless the work
      // succeeds, and anything expensive is held first.
      const billed = await charge.run("social.image", { refId: input && input.attach_to }, async () => {
        try {
          const img = await media.generateImage(input);
          let attached = "";
          if (input.attach_to) {
            const posts = store.getPosts();
            const post = findPost(posts, input.attach_to);
            if (post) {
              post.mediaId = img.id; post.mediaFile = img.file;
              post.mediaUrl = require("./media").publicUrl(img.file);
              store.savePosts(posts);
              attached = ` Attached to post ${post.id} — it'll upload with the post when it publishes.`;
            } else attached = ` (couldn't find post "${input.attach_to}" to attach it to)`;
          }
          return { ok: true, content: `Image rendered: ${img.format} ${img.w}x${img.h}, "${img.headline}".${attached} The owner can see it on the Social page.`, action: { type: "media", media: img } };
        } catch (e) {
          return { ok: false, content: `Image generation failed: ${e.message}` };
        }
      });
      if (!billed.ok && billed.needsTopup) return { ok: false, content: billed.reason, action: { type: "needs_credits", cost: billed.cost } };
      // Billed on a guess up front; if the real video (narration included)
      // ran into more 15-second blocks, charge those too.
      const extra = Math.ceil(realSec / 15) - Math.ceil(Math.ceil(guess) / 15);
      if (billed.ok && extra > 0) { try { await charge.run("social.video", { refId: input.attach_to, units: extra * 15 }, async () => ({ ok: true })); } catch { /* best effort */ } }
      return billed.result;
    },

    async generate_photo(input) {
      const billed = await charge.run("social.photo", { refId: input && input.attach_to }, async () => {
        try {
          const img = await require("./imagegen").photo(input || {});
          let attached = "";
          if (input.attach_to) {
            const posts = store.getPosts();
            const post = findPost(posts, input.attach_to);
            if (post) {
              post.mediaId = img.id; post.mediaFile = img.file; post.mediaSource = "AI picture";
              post.mediaUrl = require("./media").publicUrl(img.file);
              store.savePosts(posts);
              attached = ` Attached to post ${post.id}.`;
            } else attached = ` (couldn't find post "${input.attach_to}" to attach it to)`;
          }
          return { ok: true, content: `Picture made: ${img.w}x${img.h}${input.headline ? `, with "${input.headline}" over it` : ""}.${attached} It's shown in the chat and saved on the Social page.`, action: { type: "media", media: img } };
        } catch (e) {
          return { ok: false, content: `Couldn't make the picture: ${e.message}` };
        }
      });
      if (!billed.ok && billed.needsTopup) return { ok: false, content: billed.reason, action: { type: "needs_credits", cost: billed.cost } };
      // Billed on a guess up front; if the real video (narration included)
      // ran into more 15-second blocks, charge those too.
      const extra = Math.ceil(realSec / 15) - Math.ceil(Math.ceil(guess) / 15);
      if (billed.ok && extra > 0) { try { await charge.run("social.video", { refId: input.attach_to, units: extra * 15 }, async () => ({ ok: true })); } catch { /* best effort */ } }
      return billed.result;
    },

    async generate_video(input) {
      input = input || {};
      // Older callers sent slides {headline, sub}; they become title scenes.
      let scenes = Array.isArray(input.scenes) ? input.scenes : null;
      if (!scenes && Array.isArray(input.slides)) scenes = input.slides.map((s) => ({ type: "title", text: s.headline, sub: s.sub }));
      // Longest video the plan includes (catalog RULES): drop scenes past it.
      let maxSec = 15;
      try { const cat = require("./credits/catalog"); maxSec = cat.rulesFor(charge.planFor()).videoMaxSeconds || 15; } catch { /* smallest */ }
      if (scenes) {
        let t = 0;
        scenes = scenes.filter((s) => { t += Number(s && s.seconds) || 2.8; return t <= maxSec + 0.01; });
        if (!scenes.length) scenes = (Array.isArray(input.scenes) ? input.scenes : input.slides || []).slice(0, 1);
      }
      const guess = (scenes || []).reduce((a, s) => a + (Number(s && s.seconds) || 2.8), 0) || 15;
      let realSec = 0;
      const billed = await charge.run("social.video", { refId: input.attach_to, units: Math.ceil(guess) }, async () => {
        try {
          const vid = await media.generateMotion({ scenes, format: input.format, theme: input.theme || input.style || "premium", maxSeconds: maxSec });
          realSec = vid.seconds || 0;
          let attached = "";
          if (input.attach_to) {
            const posts = store.getPosts();
            const post = findPost(posts, input.attach_to);
            if (post) {
              post.mediaId = vid.id; post.mediaFile = vid.file; post.isVideo = true;
              post.mediaUrl = require("./media").publicUrl(vid.file);
              store.savePosts(posts);
              attached = ` Attached to post ${post.id}.`;
            } else attached = ` (couldn't find post "${input.attach_to}" to attach it to)`;
          }
          const notes = vid.notes && vid.notes.length ? ` Note: ${vid.notes.join("; ")}.` : "";
          return { ok: true, content: `Motion video produced: ${vid.seconds}s, ${vid.slides} scenes, ${vid.format} ${vid.w}x${vid.h}.${attached}${notes} It plays in the chat and is saved on the Social page.`, action: { type: "media", media: vid } };
        } catch (e) {
          return { ok: false, content: `Video generation failed: ${e.message}` };
        }
      });
      if (!billed.ok && billed.needsTopup) return { ok: false, content: billed.reason, action: { type: "needs_credits", cost: billed.cost } };
      // Billed on a guess up front; if the real video (narration included)
      // ran into more 15-second blocks, charge those too.
      const extra = Math.ceil(realSec / 15) - Math.ceil(Math.ceil(guess) / 15);
      if (billed.ok && extra > 0) { try { await charge.run("social.video", { refId: input.attach_to, units: extra * 15 }, async () => ({ ok: true })); } catch { /* best effort */ } }
      return billed.result;
    },

    manage_employee(input) {
      const patch = {};
      if (typeof input.enabled === "boolean") patch.enabled = input.enabled;
      if (input.mode) patch.mode = input.mode;
      if (!Object.keys(patch).length) return { ok: false, content: "Say what to change: enabled true/false and/or a mode." };
      const emp = employees.updateEmployee(input.id, patch);
      if (!emp) {
        const ids = employees.getEmployees().map((e) => `${e.id} (${e.name}, ${e.role})`).join(", ");
        return { ok: false, content: `No employee called "${input.id}". The team: ${ids}.` };
      }
      return {
        ok: true,
        content: `${emp.name} (${emp.role}) is now ${emp.enabled ? "active" : "paused"} in ${emp.mode} mode.`,
        action: { type: "employee", employee: { id: emp.id, name: emp.name, enabled: emp.enabled, mode: emp.mode } },
      };
    },

    get_usage() {
      const s = budget.status();
      return {
        ok: true,
        content: `Usage for ${s.month}: A$${s.spent.toFixed(2)} spent of the A$${s.cap.toFixed(2)} monthly cap — A$${s.remaining.toFixed(2)} left (${s.percent}%).${s.exhausted ? " The cap is exhausted; raise it in Settings to keep going." : ""}`,
      };
    },

    get_insights() {
      const i = require("./insights").computeInsights();
      const fmt = (rows) => rows.slice(0, 3).map((r) => `${r.key} (avg ${r.avg}, ${r.posts} posts)`).join("; ");
      const lines = [
        `Published: ${i.published} posts, ${i.withEngagement} with engagement data.`,
        i.hasData
          ? `Best post types: ${fmt(i.byKind)}. Best platforms: ${fmt(i.byPlatform)}. Best times: ${fmt(i.byHour)}.`
          : `Not enough engagement data to rank anything honestly yet.`,
        `Upcoming mix: ${Object.entries(i.mix).map(([k, n]) => `${k}×${n}`).join(", ") || "calendar is empty"}.`,
        `Recommendations: ${i.recommendations.join(" ")}`,
      ];
      return { ok: true, content: lines.join("\n") };
    },

    async research_competitor(input) {
      try {
        const c = await require("./insights").researchCompetitor(input.url);
        return {
          ok: true,
          content: `Read ${c.pagesRead} pages of ${c.name} (${c.url}).\nOffer: ${c.offer}\nStrengths: ${(c.strengths || []).join("; ") || "—"}\nGaps we can use: ${(c.gaps || []).join("; ") || "—"}\nTakeaway: ${c.takeaway}`,
        };
      } catch (e) {
        return { ok: false, content: `Couldn't study that competitor — ${e.message}` };
      }
    },

    list_tasks() {
      const open = store.getCol("tasks").filter((t) => t.status === "open");
      if (!open.length) return { ok: true, content: "No open tasks — all clear." };
      return {
        ok: true,
        content: open.map((t) => `${t.id}: ${t.what}${t.dueAt ? ` (due ${formatWhen(t.dueAt)})` : ""}`).join("\n"),
      };
    },

    complete_task(input) {
      const tasks = store.getCol("tasks");
      const q = String(input.task || "").toLowerCase().trim();
      if (!q) return { ok: false, content: "Which task?" };
      const t = tasks.find((x) => x.status === "open" && (x.id === input.task || x.what.toLowerCase().includes(q)));
      if (!t) return { ok: false, content: `Couldn't find an open task matching "${input.task}". Use list_tasks to see them.` };
      t.status = "done";
      t.completedAt = new Date().toISOString();
      store.saveCol("tasks", tasks);
      store.logActivity("task", `Task completed: ${t.what}`, t.id);
      return { ok: true, content: `Done: "${t.what}" ticked off.`, action: { type: "task", record: t } };
    },

    async create_lead(input) {
      if (!String(input.name || "").trim()) return { ok: false, content: "A lead needs at least a name." };
      const leads = store.getCol("leads");
      const record = {
        id: store.newId("lead"),
        name: String(input.name).trim(),
        phone: String(input.phone || "").trim(),
        email: String(input.email || "").trim(),
        interest: String(input.interest || "").trim(),
        source: input.source || "chat",
        status: "new",
        score: 50,
        tags: [],
        notes: [],
        followUps: [],
        createdAt: new Date().toISOString(),
      };
      leads.push(record);
      store.saveCol("leads", leads);
      store.logActivity("lead", `New lead captured: ${record.name}${record.interest ? ` — ${record.interest}` : ""}`, record.id);
      events.emit("lead.created", { leadId: record.id, summary: record.interest || record.name });
      await charge.run("crm.lead_capture", { refId: record.id }, async () => record);
      return { ok: true, content: `Lead saved: ${record.name} (${record.id}).`, action: { type: "lead", record } };
    },

    async book_appointment(input) {
      const when = resolveWhen(input.when, base);
      if (!when) return { ok: false, content: `Couldn't understand the time "${input.when}".` };
      if (when <= base) return { ok: false, content: `"${input.when}" is in the past. Pick a future time.` };
      const duration = input.durationMinutes || 60;
      const start = when.getTime(), end = start + duration * 60e3;
      const clashIn = (list) => list.find((a) => {
        if (a.status === "cancelled") return false;
        const s = new Date(a.startsAt).getTime(), e = s + (a.durationMinutes || 60) * 60e3;
        return s < end && e > start;
      });
      const clashMsg = (c) => ({ ok: false, content: `That time clashes with an existing booking (${c.customer_name}, ${formatWhen(c.startsAt)}). Offer a different time — do NOT confirm this one.` });
      const clash = clashIn(store.getCol("appointments"));
      if (clash) return clashMsg(clash);
      if (await calendarSync.clash(when.toISOString(), duration)) {
        return { ok: false, content: `That time is busy in the owner's Google Calendar. Offer a different time — do NOT confirm this one, and don't guess what the busy event is.` };
      }
      // Re-read after the Google check: a booking made during that wait must
      // neither be erased by saving the old copy nor double-booked over.
      const appts = store.getCol("appointments");
      const late = clashIn(appts);
      if (late) return clashMsg(late);
      const record = {
        id: store.newId("appt"),
        customer_name: String(input.customer_name || "").trim() || "Customer",
        phone: String(input.phone || "").trim(),
        service: String(input.service || "").trim() || "Appointment",
        startsAt: when.toISOString(),
        durationMinutes: duration,
        status: "booked",
        createdAt: new Date().toISOString(),
        createdBy: "chat",
      };
      appts.push(record);
      store.saveCol("appointments", appts);
      store.logActivity("appointment", `Appointment booked: ${record.customer_name} — ${record.service}, ${formatWhen(record.startsAt)}`, record.id);
      events.emit("appointment.booked", { appointmentId: record.id, summary: `${record.service} for ${record.customer_name}` });
      await charge.run("booking.create", { refId: record.id }, async () => record);
      const inGoogle = await calendarSync.push(record);
      return { ok: true, content: `Booked ${record.customer_name} — ${record.service} on ${formatWhen(record.startsAt)} (${record.id}).${inGoogle ? " Also added to the owner's Google Calendar." : ""}`, action: { type: "appointment", record } };
    },

    update_post(input) {
      const posts = store.getPosts();
      const post = findPost(posts, input.postId);
      if (!post) return { ok: false, content: `No post found with id "${input.postId}".` };
      if (input.cancel) {
        post.status = "cancelled";
        store.savePosts(posts);
        store.logActivity("cancelled", `Cancelled a ${post.platform} post`, post.id);
        return { ok: true, content: `Cancelled ${post.id}.`, action: { type: "post", record: post } };
      }
      if (input.content) post.content = input.content.trim();
      if (input.when) {
        const when = resolveWhen(input.when, base);
        if (!when) return { ok: false, content: `Couldn't understand the time "${input.when}".` };
        if (when <= base) return { ok: false, content: `"${input.when}" is in the past.` };
        // Editing the words is "prepare"; setting a time is "act". Without
        // this, update_post was a way to schedule a held draft anyway.
        if (!guard.allows(employeeId, "act")) {
          store.savePosts(posts);
          return {
            ok: true,
            content: `Updated ${post.id}, but I've left it as a draft rather than scheduling it — that needs your go-ahead at this autonomy level.`,
            action: { type: "post", record: post },
          };
        }
        post.scheduledAt = when.toISOString();
        post.status = "scheduled";
      }
      store.savePosts(posts);
      store.logActivity("updated", `Updated a ${post.platform} post`, post.id);
      return { ok: true, content: `Updated ${post.id}: ${describePost(post)}`, action: { type: "post", record: post } };
    },

    async make_videos(input) {
      const idea = String(input.idea || "").trim();
      if (!idea) return { ok: false, content: "What should the videos be about?" };
      const count = Math.max(1, Math.min(5, parseInt(input.count, 10) || 1));
      try {
        const out = await require("./studio").create({
          idea, count, format: input.format || "story", song: input.song || "upbeat",
          look: input.look || null, tone: input.tone || null,
        });
        const made = (out && out.posts) || [];
        store.logActivity("video", `Started ${made.length} video${made.length === 1 ? "" : "s"}: ${idea.slice(0, 60)}`);
        return {
          ok: true,
          content: `Started ${made.length} video${made.length === 1 ? "" : "s"} (${made.map((p) => p.id).join(", ")}). They render in the background, about a minute or two each, and show live progress on the Social page. ${made.some((p) => p.studio && p.studio.autoPost) ? "Auto posting is on, so each is scheduled one a day at 9am once it's ready." : "They land as drafts for the owner to check."}`,
          action: { type: "open", href: "#/social" },
        };
      } catch (e) {
        return { ok: false, content: e.message || "Couldn't start the videos." };
      }
    },

    post_now(input) {
      const posts = store.getPosts();
      const post = findPost(posts, input.postId);
      if (!post) return { ok: false, content: `No post found with id "${input.postId}".` };
      if (post.status === "published") return { ok: false, content: `${post.id} is already published.` };
      if (post.studio && post.studio.rendering) return { ok: false, content: `${post.id} is still being made. Try again once its video is ready.` };
      post.status = "scheduled";
      post.scheduledAt = new Date(Date.now() - 1000).toISOString();
      store.savePosts(posts);
      store.logActivity("scheduled", `Posting a ${post.platform} post now`, post.id);
      // the scheduler publishes it on this pass rather than the next tick
      Promise.resolve().then(() => require("./scheduler").runDue("(posted now from chat)")).catch(() => {});
      return { ok: true, content: `Posting ${post.id} to ${post.platform} now.`, action: { type: "post", record: post } };
    },

    cancel_posts(input) {
      const posts = store.getPosts();
      let pick = [];
      if (input.allDrafts) pick = posts.filter((p) => p.status === "draft");
      else pick = (input.postIds || []).map((id) => findPost(posts, id)).filter(Boolean);
      pick = pick.filter((p) => p.status !== "published" && p.status !== "cancelled");
      if (!pick.length) return { ok: false, content: "No matching posts to cancel." };
      pick.forEach((p) => { p.status = "cancelled"; });
      store.savePosts(posts);
      store.logActivity("cancelled", `Cancelled ${pick.length} post${pick.length === 1 ? "" : "s"}`);
      return { ok: true, content: `Cancelled ${pick.length} post${pick.length === 1 ? "" : "s"}: ${pick.map((p) => p.id).join(", ")}.` };
    },
  };
}

module.exports = { toolSchemas, makeHandlers, resolveWhen, findPost, formatWhen, PLATFORMS };
