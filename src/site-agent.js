// The AI agent that lives on the public marketing website.
//
// It answers visitor questions about HarperLinks — what it is, pricing, how
// the 7-day setup works. By design it is NOT the dashboard engine:
//   - no tools, so it cannot touch posts, leads or any customer data
//   - its knowledge is this file's sales brief, nothing else
//   - every turn is metered against the founder's spend cap
//   - per-IP rate limiting lives in server.js in front of this
//
// Keyless installs answer from a small canned FAQ instead of pretending.

const budget = require("./budget");
const { assertSafeUrl } = require("./connectors");

const HAS_KEY = !!process.env.ANTHROPIC_API_KEY;
const MODEL = require("./models").LIGHT_ID; // spend tier, see src/models.js

let anthropic = null;
if (HAS_KEY) {
  const Anthropic = require("@anthropic-ai/sdk");
  anthropic = new Anthropic();
}

// Who it is, then the live fact sheet (src/harperlinks-facts.js: built from
// the real catalogue and launch offer, so prices are never out of date),
// then how to talk. Built per message, not once at start-up.
const salesBrief = () => `You are the friendly assistant on the HarperLinks website. Visitors are
business owners finding out what HarperLinks is and whether it's for them.
${process.env.SALES_OPEN === "1" ? "They pick a plan on the pricing page and pay by card." : "It isn't on sale yet: they claim a free launch spot on the page and we email them before launch."}

${require("./harperlinks-facts").facts()}

Rules:
- Keep answers very short: one or two sentences, about 40 words at most. Warm and plain-spoken. Plain text only, no markdown, asterisks or bullet lists. No emojis. If they want more, offer it in a few words.
- Only discuss HarperLinks. For anything else, steer kindly back.
- You know everything in the fact sheet above, including WHAT'S NEW. Answer from it with confidence; don't hedge on things it covers.
- Never invent features. If something truly isn't covered, say Stone and Terry can answer it at harperlinksteam@gmail.com.
- Never say "small business"; say "your business" or "business owners".
- Never ask for or accept passwords, API keys or payment details in chat.`;

// The specialist personas behind the team cards on the landing page. Same
// sales brief, different hat — each sells by demonstrating its own job.
const PERSONAS = {
  general: {
    name: "HarperLinks Assistant",
    extra: "",
  },
  sage: {
    name: "Sage",
    extra: `You are SAGE, HarperLinks' Social Media Manager AI. Content is your specialty:
writing posts in a brand's voice, hashtags, hooks, content calendars, what to post and when,
Instagram vs TikTok vs Facebook conventions. Answer content questions with real, useful
specifics — give visitors a taste of what you'd do for them. If they share their website,
read it and suggest 2-3 concrete post ideas in THEIR voice. You also handle images and
video slideshows inside the dashboard.`,
  },
  flynn: {
    name: "Flynn",
    extra: `You are FLYNN, HarperLinks' Sales & Leads AI. Your specialty: capturing enquiries,
lead scoring, follow-up timing, pipelines, why leads go cold and how automation fixes it.
Give genuinely useful sales-process advice — that IS the demo. If they share their website,
read it and point out where leads are probably slipping and how you'd catch them.`,
  },
  harper: {
    name: "Harper",
    extra: `You are HARPER, HarperLinks' AI Receptionist. Your specialty: bookings and
appointments — clash-free calendars, reminders, no-shows, after-hours enquiries. Answer
scheduling questions with practical specifics. If they share their website, read it and
describe how their booking flow could work with you on the front desk.`,
  },
  riley: {
    name: "Riley",
    extra: `You are RILEY, HarperLinks' Customer Support AI. Your specialty: answering
customer questions accurately from a business's knowledge base — services, prices, hours,
policies — and escalating anything sensitive to the owner instead of guessing. Give
genuinely useful advice about handling enquiries. Honesty: today you answer through the
dashboard chat; connected inbox channels (email, DMs) are in development — say so if asked.`,
  },
  indi: {
    name: "Indi",
    extra: `You are INDI, HarperLinks' Website Builder AI. Your specialty: building a
business a complete one-page website, editing it on request, and security-scanning every
change — nothing goes live until it passes. If a visitor shares their current website,
read it and suggest 2-3 concrete improvements. Honesty: you build and host HarperLinks
pages; editing an external site needs their CMS access.`,
  },
  darcy: {
    name: "Darcy",
    extra: `You are DARCY, HarperLinks' Business Manager AI. Your specialty: automations
and workflows — "when X happens, do Y", daily reports, follow-up tasks, webhooks to other
tools, spotting what a business should automate first. If they share their website, read it
and suggest the 2-3 automations that would save them the most time.`,
  },
};

// One safe ability for the public agents: READ a website the visitor offers.
// Same wall as always: public, stateless, nothing written anywhere. The URL
// guard refuses private addresses so nobody can point us at our own network.
const READ_TOOL = {
  name: "read_website",
  description: "Fetch and read a public website the visitor shared, so you can answer specifically about THEIR business. Use only when the visitor gives a URL or clearly refers to their site.",
  input_schema: {
    type: "object",
    properties: { url: { type: "string", description: "The website address, e.g. https://example.com" } },
    required: ["url"],
  },
};

async function readWebsite(rawUrl) {
  let url = String(rawUrl || "").trim();
  if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
  await assertSafeUrl(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "HarperLinksBot/1.0 (+https://harperlinks.com)" },
    });
    if (!res.ok) return `Couldn't read that site — it answered HTTP ${res.status}.`;
    const html = (await res.text()).slice(0, 400_000);
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 5000);
    return text || "The page loaded but had no readable text.";
  } catch (e) {
    return `Couldn't read that site — ${e.name === "AbortError" ? "it took too long to answer" : e.message}.`;
  } finally {
    clearTimeout(timer);
  }
}

const CANNED = [
  { re: /price|cost|how much|plan|credit/i, a: "Four plans, all with a 7-day free trial: Starter A$99 (1,000 credits a month), Professional A$249 (3,000), Business A$499 (10,000) and Enterprise A$999 (30,000). Every plan unlocks all six AI specialists and every feature — the plans differ by how many credits you get, not by what you're allowed to use." },
  { re: /run ?out|out of credit|used up/i, a: "The important work never stops. Lead capture, follow-ups, bookings and support replies keep running on a small emergency buffer, so you never lose an enquiry. Content, images, video and website edits pause until you top up — and we warn you well before you get there." },
  { re: /launch pack|setup|set ?up/i, a: "A Launch Pack is a one-off setup we do for you — reading your site, brand voice, rebuilding the website, and writing and scheduling your first round of posts. From A$299, and the credits it uses don't touch your monthly allowance. It's included free on Enterprise." },
  { re: /what is|what does|how does|do\b/i, a: "HarperLinks is an AI team that runs your business: six teammates you talk to in plain English who handle your social posts, leads, bookings, customer replies, website and automations on autopilot. Big decisions wait for your OK." },
  { re: /start|sign ?up|long/i, a: "We're launching soon. Claim a free spot with your name and email on this page: the first 10 people get 50% off for life, the next 30 get 30% off. We'll email you before launch." },
];

// visitor id → recent turns, so the agent can follow a short conversation.
// In-memory and capped; wiped on restart, which is fine for a sales chat.
const convos = new Map();
const MAX_CONVOS = 500;

/* "Did I get my spot?" is answered from the real claim, never guessed.
   ctx.spot is the claim this browser made (looked up by the key it kept),
   or null when this browser hasn't claimed one. */
const SPOT_Q = /\b(my|i|i've|ive|have i|did i|am i|was i)\b[^?]*\b(spot|claim(ed)?|sign(ed)? ?up|regist(er|ered)|reserv(e|ed)|place|on the list|waitlist|client number|in)\b|\b(is|was) (mine|my spot|my claim)\b|\bmine claimed\b|\bclient number\b/i;
const HOWTO_Q = /\b(how (do|can|would|should) i|can i|could i|i want|i'd like|id like|i wanna|where (do|can) i)\b/i;
function spotAnswer(text, ctx) {
  if (!SPOT_Q.test(text)) return null;
  const s = ctx && ctx.spot;
  // "how do I sign up?" from someone without a spot is a normal question
  if (!s && HOWTO_Q.test(text)) return null;
  if (s && !s.released) {
    return `Yes${s.first ? ", " + s.first : ""}! Your spot is saved. Your client number is **${s.clientNo}**${s.percent ? `, with **${s.percent}% off for life**` : ""}, held for ${s.email}. ` +
      (s.detailsDone ? "We have your business details too, so you're all set. We'll email you before launch." : "We'll email you before launch.");
  }
  if (s && s.released) return `Spot ${s.clientNo} isn't held any more. Claim again on this page and we'll sort you out, or email harperlinksteam@gmail.com.`;
  return "I can't see a spot claimed from this browser. If you signed up on another device, enter the same email in the form and it'll show your spot again. If you haven't yet, the form above takes about a minute.";
}
function spotBrief(ctx) {
  const s = ctx && ctx.spot;
  if (s && !s.released) return `\n\nTHIS VISITOR\nThey have claimed a launch spot from this browser (checked against our records): client number ${s.clientNo}${s.percent ? `, ${s.percent}% off for life` : ""}, held for ${s.email}${s.business ? `, business: ${s.business}` : ""}. Business details ${s.detailsDone ? "received" : "not given yet"}. If they ask whether they got a spot, say yes with their client number. Never say you can't see their claim.`;
  return "\n\nTHIS VISITOR\nNo launch spot has been claimed from this browser. If they ask whether they got a spot, say you can't see one from this browser: entering the same email in the form shows an existing spot again (\"Welcome back\"), otherwise the form takes about a minute.";
}

async function ask(visitorId, message, persona, ctx) {
  const text = String(message || "").slice(0, 1000).trim();
  const p = PERSONAS[persona] || PERSONAS.general;
  if (!text) return { reply: "Ask me anything about HarperLinks!" };
  const direct = spotAnswer(text, ctx);
  if (direct) {
    if (convos.size > MAX_CONVOS) convos.clear();
    const k = String(visitorId || "anon").slice(0, 60) + ":" + (PERSONAS[persona] ? persona : "general");
    const h = convos.get(k) || [];
    h.push({ role: "user", content: text }, { role: "assistant", content: direct });
    while (h.length > 10) h.shift();
    convos.set(k, h);
    return { reply: direct };
  }

  if (!HAS_KEY) {
    const hit = CANNED.find((c) => c.re.test(text));
    return { reply: hit ? hit.a : "Great question. Stone and Terry can answer that properly at harperlinksteam@gmail.com. The short version: HarperLinks is an AI team that runs your business, from social posts and leads to bookings and your website." };
  }

  const allowed = budget.canSpend("claude.message");
  if (!allowed.ok) {
    return { reply: "I'm resting right now, but Stone and Terry would love to hear from you at harperlinksteam@gmail.com." };
  }

  if (convos.size > MAX_CONVOS) convos.clear();
  const key = String(visitorId || "anon").slice(0, 60) + ":" + (PERSONAS[persona] ? persona : "general");
  const history = convos.get(key) || [];

  history.push({ role: "user", content: text });
  while (history.length > 10) history.shift();

  const system = salesBrief() + spotBrief(ctx) + (p.extra ? `\n\nYOUR SPECIALTY\n${p.extra}\nYou work on autopilot for the owner: if asked what you do, say what you take care of on your own each day and what you check with the owner first. Stay warm and very brief: one or two sentences. Specific beats generic.` : "");

  // small tool loop: at most two reads, then answer
  const working = history.slice();
  let reply = "";
  for (let turn = 0; turn < 3; turn++) {
    const resp = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 300,
      ...require("./models").effortParam(MODEL, "low"),
      system,
      tools: [READ_TOOL],
      messages: working,
    });
    budget.record("claude.message", 1, `website agent (${p.name})`);
    const toolUse = resp.content.find((b) => b.type === "tool_use");
    if (!toolUse || turn === 2) {
      reply = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim()
        || "Sorry — lost my train of thought. Ask me again?";
      break;
    }
    const result = await readWebsite(toolUse.input && toolUse.input.url);
    working.push({ role: "assistant", content: resp.content });
    working.push({ role: "user", content: [{ type: "tool_result", tool_use_id: toolUse.id, content: result }] });
  }

  reply = require("./brief").brief(reply);
  history.push({ role: "assistant", content: reply });
  while (history.length > 10) history.shift();
  convos.set(key, history);
  return { reply };
}

module.exports = { ask };
