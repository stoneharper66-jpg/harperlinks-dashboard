// The engine: turns a chat message into work (posts, schedules, ingests).
// Two modes, chosen automatically:
//   LIVE — ANTHROPIC_API_KEY set: real Claude with a manual tool-use loop.
//   DEMO — no key: a keyword brain that runs the SAME tools, so the whole
//          pipeline (ingest → write → schedule → publish) works keyless.

const { toolSchemas, makeHandlers, PLATFORMS } = require("./tools");
const { buildSystemPrompt } = require("./prompt");

// A group video call: the reply is read aloud, so it has to sound like speech.
const SITE_NOTE = `
YOU ARE IN THE SMALL CHAT BOX ON THE HARPERLINKS WEBSITE. Your reply is typed out word by word in a tiny window.
- Answer in one or two short sentences, about 40 words at most. Never more.
- Plain text only: no markdown, no asterisks, no bullet lists, no headings.
- If they want more detail, offer it in a few words instead of writing it all out.
- You can still use your tools. If you do something, say what you did in one sentence.`;

const VOICE_NOTE = `
YOU ARE ON A LIVE GROUP VIDEO CALL with the owner and some of your teammates. Your reply is read aloud.
- Answer in one to three short spoken sentences. No markdown, no lists, no headings, no emoji, no links.
- Talk like a colleague on a call: plain, warm, direct. Say numbers and times the way you'd say them out loud.
- If something is better done by a teammate on the call, say so by name ("Flynn can take that").
- You can still use your tools. If you do something, say what you did in a sentence.
`;
const store = require("./store");
const budget = require("./budget");
const dt = require("./datetime");
const charge = require("./credits/charge");
const guard = require("./guard");
const skills = require("./skills");
const uploads = require("./uploads");

const models = require("./models");

const HAS_KEY = !!process.env.ANTHROPIC_API_KEY;
const MODEL = models.DEFAULT_ID;

let anthropic = null;
if (HAS_KEY) {
  const Anthropic = require("@anthropic-ai/sdk");
  anthropic = new Anthropic();
}

function mode() {
  return HAS_KEY ? "live" : "demo";
}

// ---- who gets which tools ---------------------------------------------------
// Six employees used to share one unscoped toolbox, which made them six name
// tags on one bot. Now Sage can't edit the website and Indi can't book
// appointments — each one's powers match their charter. Darcy (and plain
// unattributed chat, e.g. the floating assistant) keeps the full set.
//
// The mapping itself moved to src/skills.js when it became editable there.
// It resolves `stored override ?? preset`, and the presets are the list that
// used to sit here verbatim — so an account that never opens the editor
// behaves exactly as it did before.
const SHARED = skills.SHARED;

function toolsFor(employeeId) {
  // No id at all means the owner's own assistant panel, which is them acting
  // directly — it keeps the full toolbox on purpose.
  if (!employeeId) return toolSchemas;
  // An id we don't recognise used to fall through to all 31 tools, and the id
  // arrives straight off the request body. Unknown still means shared-only:
  // an employee that doesn't exist has no skills, only the floor.
  const known = Object.prototype.hasOwnProperty.call(skills.PRESETS, employeeId);
  const set = new Set(known ? skills.grantedTo(employeeId) : SHARED);
  return toolSchemas.filter((t) => set.has(t.name));
}

/* Cap history without orphaning a tool_result from its tool_use.
   A safe cut point is a user turn that STARTS something. That used to mean
   "content is a string", which was true while every user turn was text —
   but an attachment turn is an array of blocks, and so is a batch of
   tool_results. Treating all arrays as unsafe meant a conversation carrying
   photos could never find a boundary and never trimmed, growing without
   limit in base64. The real distinction is whether the array is a reply to
   the model (tool_result) or a message from the person. */
function isTurnStart(m) {
  if (!m || m.role !== "user") return false;
  if (typeof m.content === "string") return true;
  if (!Array.isArray(m.content)) return false;
  return !m.content.some((b) => b && b.type === "tool_result");
}

/* Repair a history the API would refuse. Any tool_use not answered by a
   tool_result in the very next message (a crash or restart mid-tool, an old
   bug) used to make EVERY later turn on that thread 400, so the teammate
   looked dead for good. Unanswered calls are dropped, tool_results with no
   matching call are dropped, and empty messages left behind go too. */
function repairHistory(history) {
  const out = [];
  for (let i = 0; i < history.length; i++) {
    let m = history[i];
    if (m && m.role === "assistant" && Array.isArray(m.content)) {
      const next = history[i + 1];
      const answered = new Set(next && next.role === "user" && Array.isArray(next.content)
        ? next.content.filter((b) => b && b.type === "tool_result").map((b) => b.tool_use_id) : []);
      const content = m.content.filter((b) => !(b && b.type === "tool_use") || answered.has(b.id));
      if (content.length !== m.content.length) m = Object.assign({}, m, { content });
    }
    if (m && m.role === "user" && Array.isArray(m.content)) {
      const prev = out[out.length - 1];
      const asked = new Set(prev && prev.role === "assistant" && Array.isArray(prev.content)
        ? prev.content.filter((b) => b && b.type === "tool_use").map((b) => b.id) : []);
      const content = m.content.filter((b) => !(b && b.type === "tool_result") || asked.has(b.tool_use_id));
      if (content.length !== m.content.length) m = Object.assign({}, m, { content });
    }
    if (m && Array.isArray(m.content) && !m.content.length) continue;
    // two messages in a row from the same side are merged so roles still alternate
    const prev = out[out.length - 1];
    if (prev && m && prev.role === m.role) {
      const asBlocks = (c) => (typeof c === "string" ? [{ type: "text", text: c }] : c);
      out[out.length - 1] = Object.assign({}, prev, { content: asBlocks(prev.content).concat(asBlocks(m.content)) });
      continue;
    }
    out.push(m);
  }
  history.splice(0, history.length, ...out);
  return history;
}

function trimHistory(history, max = 24) {
  if (history.length <= max) return history;
  let start = history.length - max;
  while (start < history.length && !isTurnStart(history[start])) start++;
  if (start < history.length) history.splice(0, start);
  return history;
}

// ---- prompt caching ---------------------------------------------------------
// Up to four cache breakpoints per request; three are used. Copies only —
// the stored history never carries cache_control.
const EPHEMERAL = { type: "ephemeral" };
function cachedTools(tools) {
  if (!Array.isArray(tools) || !tools.length) return tools;
  const out = tools.slice();
  out[out.length - 1] = Object.assign({}, out[out.length - 1], { cache_control: EPHEMERAL });
  return out;
}
// The clock line changes every minute, so it goes AFTER the cached block.
function cachedSystem(text) {
  const m = String(text).match(/Right now it is [^\n]*\n/);
  const steady = m ? text.replace(m[0], "") : text;
  const blocks = [{ type: "text", text: steady, cache_control: EPHEMERAL }];
  if (m) blocks.push({ type: "text", text: m[0] });
  return blocks;
}
/* Haiku 5.5 binds each thinking block to the exact conversation it was
   written in. trimHistory drops old turns from the front, which changes that
   conversation, and the API then refuses the old blocks with a 400 ("bound
   to a different conversation"). Thinking from FINISHED turns is never
   needed again, so it is left out of every request; only the turn still in
   progress (its tool loop) keeps its thinking, which the API does require. */
const THINK = { thinking: 1, redacted_thinking: 1 };
function withoutOldThinking(history) {
  let cur = -1;
  for (let i = history.length - 1; i >= 0; i--) if (isTurnStart(history[i])) { cur = i; break; }
  return history.map((m, i) => {
    if (i >= cur || m.role !== "assistant" || !Array.isArray(m.content)) return m;
    if (!m.content.some((b) => b && THINK[b.type])) return m;
    const kept = m.content.filter((b) => !(b && THINK[b.type]));
    return Object.assign({}, m, { content: kept.length ? kept : [{ type: "text", text: "(done)" }] });
  });
}
function cachedHistory(history) {
  if (!history.length) return history;
  const out = withoutOldThinking(history);
  const last = out[out.length - 1];
  const content = typeof last.content === "string"
    ? [{ type: "text", text: last.content }]
    : last.content.slice();
  if (!content.length) return out;
  content[content.length - 1] = Object.assign({}, content[content.length - 1], { cache_control: EPHEMERAL });
  out[out.length - 1] = Object.assign({}, last, { content });
  return out;
}

// ---- LIVE ------------------------------------------------------------------

// Every chat turn is one metered job: its Claude calls are priced from their
// real usage, and whatever the tools inside it didn't already pay for is
// billed when the turn finishes (src/credits/meter.js).
async function respondLive(session, userMessage, employeeId, onStep, modelId, effortId, attachments) {
  const meter = require("./credits/meter");
  const gate = turnGate(employeeId);
  if (gate) return { reply: gate, actions: [], steps: [], blockedByCredits: true };
  const botNow = require("./bots").current();
  return meter.job("Chat with " + (botNow ? botNow.name : (employeeId || "your team")), async (j) => {
    const out = await respondTurn(session, userMessage, employeeId, onStep, modelId, effortId, attachments);
    await meter.settle(j);
    return out;
  }, { employee: employeeId });
}

// Out of credits: stop before calling Claude, except Riley answering a
// customer, which is essential and runs on the overdraft buffer.
function turnGate(employeeId) {
  try {
    const catalog = require("./credits/catalog");
    const ledger = require("./credits/ledger");
    if (!catalog.FLAGS.enforceCredits || !ledger.hasEverBeenGranted()) return null;
    const bal = ledger.balance();
    if (bal > 0) return null;
    if (employeeId === "support") {
      const plan = require("./credits/charge").planFor();
      if (bal > -catalog.overdraftFor(plan)) return null;
    }
    return "You're out of credits, so I've stopped before doing any work. Top up in Billing and I'll pick this straight back up.";
  } catch { return null; }
}

async function respondTurn(session, userMessage, employeeId, onStep, modelId, effortId, attachments) {
  const emit = typeof onStep === "function" ? onStep : () => {};
  let planId = null;
  try { planId = require("./credits/charge").planFor(); } catch { /* no plan: Haiku */ }
  const model = models.resolve(modelId, planId);
  // A model that rejects output_config has no effort to speak of, so the
  // level is pinned to the default and never sent.
  const effort = model.effort ? models.resolveEffort(effortId) : null;
  // Paid work — check the monthly ceiling before calling out. Priced per
  // model AND per effort: a flat rate would bill a Haiku turn as if it were
  // an Opus one, and an Ultracode turn as if it were a Low one.
  const allowed = budget.canSpend("claude.message", 1, model.id, effort && effort.id);
  if (!allowed.ok) {
    return {
      reply: `I've hit the spend limit, so I can't think properly right now. ${allowed.reason}`,
      actions: [],
      steps: [],
      blockedByBudget: true,
    };
  }
  const base = dt.now();
  const handlers = makeHandlers(base, employeeId);
  const system = buildSystemPrompt(store.getProfile(), base, employeeId) + (session.voice ? VOICE_NOTE : "") + (session.site && !session.voice ? SITE_NOTE : "");
  const empTools = toolsFor(employeeId);

  /* Attachments ride with the text as vision blocks. The image goes FIRST:
     the API reads blocks in order, and a question that arrives before its
     picture reads as a question about nothing.

     Only this turn's images are inlined. They stay in history as base64,
     which is what makes a follow-up ("what about the one on the left?")
     work — and is also why trimHistory matters more now than it did: a
     handful of photos is a far bigger context than a handful of sentences. */
  repairHistory(session.history);
  const imgs = uploads.blocksFor(attachments);
  session.history.push({
    role: "user",
    // The ids go along with the pictures so a video scene can use them
    // (generate_video image scene: { upload: id }).
    content: imgs.length
      ? imgs.concat([{ type: "text", text: `[Attached ${imgs.length === 1 ? "file" : "files"} (${imgs.map((b) => (b.type === "document" ? "PDF" : "photo")).join(", ")}), in order — upload ids: ${(attachments || []).filter((id) => uploads.read(id)).join(", ")}]\n\n${userMessage}` }])
      : userMessage,
  });
  trimHistory(session.history);
  const actions = [];
  const steps = [];

  for (let i = 0; i < 10; i++) {
    // Re-check before each round. The pre-loop check only ever covered the
    // first call, so a turn that crossed the ceiling on round two still ran
    // the remaining eight.
    if (i > 0) {
      const still = budget.canSpend("claude.message", 1, model.id, effort && effort.id);
      if (!still.ok) {
        return {
          reply: (steps.length
            ? "I got part of the way through that and then hit the spend limit, so I stopped rather than half-finish it. "
            : "") + still.reason,
          actions, steps, blockedByBudget: true,
        };
      }
    }
    // "I'm deciding what to do" — the gap before a tool call, which is most of
    // the wait. Told as it happens, not guessed at afterwards.
    emit({ phase: "model", round: i });

    const resp = await anthropic.messages.create(Object.assign({
      model: model.id,
      // Big enough to write a whole web page in one tool call. At 2048 the
      // model would start a build_website/edit_website call, run out of room
      // mid-HTML, and we'd hand back its preamble as if it were the answer.
      // The harder effort levels get more room — capped at 21,000 because
      // this is a non-streaming call; see the note in src/models.js.
      max_tokens: effort ? effort.maxTokens : 16000,
      // Prompt caching: tools, the steady part of the system prompt, and the
      // conversation so far are cached, so each tool round and each follow-up
      // re-reads them at a tenth of the price instead of paying in full.
      system: cachedSystem(system),
      tools: cachedTools(empTools),
      messages: cachedHistory(session.history),
    // output_config.effort is rejected outright by Haiku 4.5, so it is sent
    // only for the models that accept it rather than always.
    }, effort ? { output_config: { effort: effort.api } } : {}));

    /* Bill this call now, not at the end of the turn.
       canSpend ran once before this loop and record() ran once after it, so
       a tool-heavy turn made up to ten API calls — each carrying a longer
       history than the last, and attachments are in that history too — and
       was charged as one. The meter could read a tenth of the real invoice,
       which is the worst direction for a number whose whole job is to stop
       spending. Each round is one chargeable call and is recorded as one. */
    budget.record("claude.message", 1,
      i === 0 ? "chat turn" : `chat turn (tool round ${i + 1})`,
      model.id, effort && effort.id);

    if (process.env.DEBUG_USAGE) console.log("usage", model.id, "served-by:", resp.model, JSON.stringify(resp.usage));

    // Ran out of output room: say so instead of passing off a half-finished
    // thought as a completed job.
    if (resp.stop_reason === "max_tokens") {
      const partial = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
      // A tool call cut off part-way would sit in history with no
      // tool_result, and every later turn on this thread would 400. Keep only
      // what was actually said — nothing ran, so there is nothing to report.
      const kept = resp.content.filter((b) => b.type !== "tool_use" && b.type !== "server_tool_use" &&
        !(b.type === "text" && !String(b.text || "").trim()));
      session.history.push({
        role: "assistant",
        content: kept.concat(partial ? [] : [{ type: "text", text: "(I ran out of room before finishing that.)" }]),
      });
      // already billed at the top of this round
      return {
        reply: (partial ? partial + "\n\n" : "") +
          "— I ran out of room part-way through that one and stopped rather than leave it half-done. Ask me again, or break it into smaller changes.",
        actions,
        steps,
      };
    }

    session.history.push({ role: "assistant", content: resp.content });

    if (resp.stop_reason === "tool_use") {
      const results = [];
      for (const block of resp.content) {
        if (block.type !== "tool_use") continue;
        const handler = handlers[block.name];
        // announce before running, so a slow tool (a website fetch) shows as
        // in-progress rather than appearing only once it has finished
        emit({ phase: "tool-start", tool: block.name });
        // Autonomy and the on/off switch are decided here, before anything
        // runs — the model only ever sees that it wasn't allowed, and why.
        const verdict = guard.check(employeeId, block.name);
        // The tool_use is already in history, so it must get a tool_result
        // back whatever happens — a throw here used to leave it orphaned and
        // the thread 400'd on every turn after.
        let out;
        try {
          out = !verdict.ok
            ? { ok: false, content: verdict.content }
            : handler ? await handler(block.input || {}) : { ok: false, content: "Tool not found." };
        } catch (e) {
          console.error(`tool ${block.name} threw:`, e && e.message);
          out = { ok: false, content: `That didn't work: ${(e && e.message) || "unexpected error"}` };
        }
        if (!out || typeof out !== "object") out = { ok: false, content: "That didn't work: the tool returned nothing." };
        if (out.content == null) out.content = "";
        else if (typeof out.content !== "string" && !Array.isArray(out.content)) out.content = String(out.content);
        steps.push({ tool: block.name, ok: out.ok !== false });
        emit({ phase: "step", tool: block.name, ok: out.ok !== false });
        if (out.action) actions.push(out.action);
        results.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: out.content,
          is_error: out.ok === false,
        });
      }
      session.history.push({ role: "user", content: results });
      continue;
    }

    const reply = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    // already billed at the top of this round
    // Riley answering a customer IS the support reply — it isn't a tool call,
    // it's the turn itself. Essential, so it keeps working on the buffer.
    if (employeeId === "support") {
      await charge.run("support.reply", {}, async () => true);
    }
    return { reply, actions, steps };
  }

  return { reply: "That turned into a bigger job than expected — could you say it again, maybe in smaller steps?", actions, steps };
}

// ---- DEMO ------------------------------------------------------------------

const URL_RE = /\b((?:https?:\/\/)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)+(?:\/[^\s"']*)?)/i;
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function wantCount(text) {
  const digit = text.match(/\b(\d{1,2})\s*(posts?|captions?|pieces)\b/);
  if (digit) return Math.min(10, parseInt(digit[1], 10));
  const word = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\s*(posts?|captions?)\b/);
  if (word) return NUM_WORDS[word[1]];
  return /\bposts\b/.test(text) ? 3 : 1;
}

// Templated-but-plausible captions from the profile, so DEMO feels real.
function demoCaption(profile, platform, i) {
  const name = profile.name;
  const service = (profile.services || [])[i % Math.max(1, (profile.services || []).length)] || profile.tagline || "what we do";
  const tags = (profile.keywords || []).slice(0, platform === "facebook" ? 2 : 5).map((k) => k.replace(/\s+/g, ""));
  const shapes = [
    `${service} — it's what we do best at ${name}. Come see for yourself.`,
    `Did you know? ${profile.tagline || `${name} has you covered.`} Drop in or message us today.`,
    `Behind the scenes at ${name}: ${service}. This is why people keep coming back.`,
    `Your week just got easier — ${name} takes care of ${String(service).toLowerCase()}. Book today!`,
    `We love what we do at ${name}. ${service}. Tell us what you'd like to see next.`,
  ];
  return { content: shapes[i % shapes.length], hashtags: tags };
}

async function respondDemo(session, userMessage, onStep, employeeId, attachments) {
  /* Keyless, so there is no model and nothing can look at a photo. Saying
     that plainly is the whole job here — accepting an upload and replying as
     though it had been read is the one outcome worse than refusing it. */
  const seen = uploads.describe(attachments);
  if (seen.length) {
    return {
      reply: "I can see you attached " + (seen.length === 1 ? seen[0].name
        : seen.length + " images") + ", and it's saved — but this account has no "
        + "API key, so there's no model running that can actually look at it. "
        + "Add a key in Settings and ask me again.",
      actions: [], steps: [], mode: "demo",
    };
  }
  const emit = typeof onStep === "function" ? onStep : () => {};
  const base = dt.now();
  // The employee has to reach the handlers, not just the guard above: tools
  // like create_post ask the guard themselves about whoever is running them,
  // and without this they saw `undefined` and assumed the owner.
  const handlers = makeHandlers(base, employeeId);
  const text = userMessage.toLowerCase();
  const actions = [];
  const steps = [];
  const say = (reply) => ({ reply, actions, steps });
  const run = async (name, input) => {
    emit({ phase: "tool-start", tool: name });
    // Demo mode runs the same tools against the same data, so it has to pass
    // the same gate — otherwise an account with no API key is the way round
    // every autonomy setting.
    const verdict = guard.check(employeeId, name);
    const out = verdict.ok ? await handlers[name](input) : { ok: false, content: verdict.content };
    steps.push({ tool: name, ok: out.ok !== false });
    emit({ phase: "step", tool: name, ok: out.ok !== false });
    if (out.action) actions.push(out.action);
    return out;
  };

  // 1) A URL anywhere → ingest it
  const url = userMessage.match(URL_RE);
  if (url && !/\b(what|how|why)\b.*\?/.test(text)) {
    const out = await run("ingest_website", { url: url[1] });
    if (!out.ok) return say(`Hmm — ${out.content.replace(/^Ingest failed: /, "")} Double-check the address and try again?`);
    const p = store.getProfile();
    return say(`Got it! I've learned ${p.name} — ${p.tagline ? `"${p.tagline}"` : p.businessType}. Now ask me to write some posts and I'll do them in your voice.`);
  }

  // 2a) video request → write a real script, honest about rendering
  if (/\b(video|reel|clip)s?\b/.test(text) && /\b(make|create|generate|write|do|film)\b/.test(text)) {
    const profile = store.getProfile();
    if (!profile.configured) {
      return say(`I can script that — but first let me learn your business. What's your website address?`);
    }
    const service = (profile.services || [])[0] || profile.tagline || "what you do";
    const script =
      `VIDEO SCRIPT — ${profile.name}\n` +
      `HOOK (0-3s): "Stop scrolling — this is how ${profile.name} does ${String(service).toLowerCase().slice(0, 40)}."\n` +
      `SHOT 1: Quick cuts of the work happening, upbeat track.\n` +
      `SHOT 2: One real result or happy customer moment.\n` +
      `SHOT 3: You to camera: "${profile.tagline || "Here's why people choose us."}"\n` +
      `CTA: "DM us or hit the link — ${profile.name}."`;
    const timing = /\b(next week|this week|tomorrow|today|in \d+ (minutes?|mins?|hours?)|at \d)/.test(text) ? userMessage : null;
    const out = await run("create_post", {
      platform: "tiktok", content: script, hashtags: (profile.keywords || []).slice(0, 4),
      scheduledFor: timing || undefined, isVideo: true,
    });
    if (!out.ok) return say(`Couldn't save the video draft — ${out.content}`);
    return say(`Done — I've written the video script and shot list${timing ? " and scheduled it" : ""}. Rendering the actual footage needs a video AI connection (Integrations → Video AI), so for now you or your phone camera are the film crew — the script makes it a 10-minute job.`);
  }

  // 2b) reminders / tasks
  if (/\bremind me\b|\badd (a )?task\b|\bto-?do\b|\bdon'?t let me forget\b/.test(text)) {
    const what = userMessage.replace(/^.*?\b(remind me to|remind me|add a task to|add a task|to-do:?|don'?t let me forget to)\b/i, "").trim() || userMessage;
    const out = await run("add_task", { what, when: userMessage });
    if (!out.ok) return say(out.content);
    return say(`Got it — task added${out.action && out.action.record.dueAt ? " for " + new Date(out.action.record.dueAt).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" }) : ""}. It'll pop up in your activity feed when it's due.`);
  }

  // 2c) "what's my day / what's on"
  if (/\bwhat'?s? (my|on|happening|the plan|my day|today|tomorrow)\b|\bmy (day|schedule|week)\b/.test(text) && !/\bgoing out\b/.test(text)) {
    const appts = store.getCol("appointments").filter((a) => a.status === "booked" && new Date(a.startsAt) > base)
      .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)).slice(0, 4);
    const posts = store.getPosts().filter((p) => p.status === "scheduled").slice(0, 4);
    const tasks = store.getCol("tasks").filter((t) => t.status === "open").slice(0, 4);
    if (!appts.length && !posts.length && !tasks.length) {
      return say(`Clean slate — nothing booked, queued or due. Want me to write some content or line up your week?`);
    }
    const bits = [];
    if (appts.length) bits.push("Appointments: " + appts.map((a) => `${a.customer_name} (${a.service}) ${new Date(a.startsAt).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" })}`).join("; "));
    if (posts.length) bits.push(`Content: ${posts.length} post${posts.length > 1 ? "s" : ""} queued to publish`);
    if (tasks.length) bits.push("Tasks: " + tasks.map((t) => t.what).join("; "));
    return say(`Here's what's coming up:\n${bits.join("\n")}`);
  }

  // 2) "write/make/create N posts" → generate from the profile
  if (/\b(write|make|create|generate|draft|do)\b.*\b(post|caption|content)/.test(text) || /\bposts?\b.*\b(for|about)\b/.test(text)) {
    const profile = store.getProfile();
    if (!profile.configured) {
      return say(`First let me learn your business — what's your website address? Paste it here or use the Ingest box on the right.`);
    }
    const n = wantCount(text);
    const timing = /\b(next week|this week|tomorrow|today|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|in \d+ (minutes?|mins?|hours?|hrs?)|at \d)/.test(text)
      ? userMessage : null;
    let made = 0;
    let lastRefusal = null;
    for (let i = 0; i < n; i++) {
      const platform = PLATFORMS[i % PLATFORMS.length];
      const cap = demoCaption(profile, platform, i);
      const out = await run("create_post", {
        platform, content: cap.content, hashtags: cap.hashtags,
        scheduledFor: timing || undefined, batchIndex: i,
      });
      if (out.ok) made++;
      else if (out.content) lastRefusal = out.content;
    }
    // When the guard stops the work, say what stopped it. "Try again?" sent
    // the owner round in circles when the real answer was that the employee
    // was switched off or set to ask first.
    if (!made) return say(lastRefusal || `I couldn't save those posts — try again?`);
    const held = actions.some((a) => a.heldForApproval);
    if (timing && held) {
      return say(`Done — ${made} post${made > 1 ? "s" : ""} written for ${profile.name} and held as drafts for your approval, since Sage is in Assisted mode. Approve them in the queue, or switch Sage to Supervised/Autonomous in AI Employees and I'll schedule straight in.`);
    }
    return say(timing
      ? `Done! I've written ${made} post${made > 1 ? "s" : ""} for ${profile.name} and scheduled them — check the calendar on the right.`
      : `Done! ${made} post${made > 1 ? "s" : ""} drafted for ${profile.name}. Say "schedule them for next week" and I'll spread them out for you.`);
  }

  // 3) "schedule ..." → schedule drafts (or everything mentioned)
  if (/\bschedule|queue|line (them |these )?up\b/.test(text)) {
    const posts = store.getPosts();
    const drafts = posts.filter((p) => p.status === "draft");
    if (!drafts.length) {
      const scheduled = posts.filter((p) => p.status === "scheduled");
      if (scheduled.length) return say(`Everything's already scheduled — ${scheduled.length} post${scheduled.length > 1 ? "s" : ""} in the queue. Want more content first?`);
      return say(`There's nothing to schedule yet — ask me to write some posts first!`);
    }
    const phrase = whenPhrase(userMessage) || "next week";
    let count = 0;
    for (let i = 0; i < drafts.length; i++) {
      const out = await run("schedule_post", { postId: drafts[i].id, when: phrase, batchIndex: i });
      if (out.ok) count++;
    }
    return say(`Scheduled ${count} post${count > 1 ? "s" : ""} — they're on the calendar now and will go out automatically.`);
  }

  // 4) "what's going out / scheduled"
  if (/\bwhat'?s? (going out|coming up|scheduled|in the queue|next)\b|\bshow me\b.*\b(queue|calendar|posts)\b/.test(text)) {
    const out = await run("list_scheduled_posts", { status: "scheduled" });
    if (out.content === "No posts match.") return say(`Nothing's scheduled yet. Ask me to write and schedule some posts — e.g. "write 5 posts for next week".`);
    return say(`Here's what's lined up:\n${out.content}`);
  }

  // 5) small talk / help
  if (/\b(hi|hello|hey|g'day|yo)\b/.test(text) && userMessage.length < 25) {
    return say(`G'day! Paste your website address and I'll learn your business, or ask me to write some posts.`);
  }
  if (/\b(thank|cheers|legend|awesome|perfect)\b/.test(text)) {
    return say(`Anytime! Want me to line up more content?`);
  }
  if (/\b(really post|actually post|live|for real|connected)\b/.test(text)) {
    return say(`Straight answer: the pipeline schedules and fires posts on time, but live connections to Instagram/Facebook/TikTok are still rolling out — right now publishes run in preview mode and show up in the activity log.`);
  }

  return say(`I can learn your website, write posts in your brand voice, and schedule them. Try: "Ingest mysite.com", "write 5 posts for next week", or "what's going out this week?"`);
}

// Pull the timing phrase out of a message for schedule_post's parser.
function whenPhrase(message) {
  const m = message.match(/\b(next week|this week|tomorrow( at [\w: ]+)?|today( at [\w: ]+)?|in \d+ (minutes?|mins?|hours?|hrs?)|(mon|tues|wednes|thurs|fri|satur|sun)day( at [\w: ]+| morning| afternoon| evening)?|at \d[\w: ]*(am|pm)?)\b/i);
  return m ? m[0] : null;
}

// onStep (optional) is called as the work happens, for the streaming route.
// Callers that just want the finished answer can ignore it entirely.
async function respond(session, userMessage, employeeId, onStep, modelId, effortId, attachments) {
  // "bot:<id>" from the Bot shop: runs as its base teammate (tools, switches,
  // guard) with the bot's own instructions in the prompt.
  const bots = require("./bots");
  const bot = bots.resolve(employeeId);
  if (bot) return bots.run(bot, () => respond(session, userMessage, bot.base, onStep, modelId, effortId, attachments));
  // the sidebar shows this teammate working on their page while the turn runs
  return require("./work").during(employeeId, "Working", () => {
    if (HAS_KEY) return respondLive(session, userMessage, employeeId, onStep, modelId, effortId, attachments);
    // The demo brain runs the same tools without an API call, so there is no
    // model to pick and nothing to bill — modelId is simply not used here.
    return respondDemo(session, userMessage, onStep, employeeId, attachments);
  });
}

module.exports = { repairHistory, respond, mode, MODEL, toolsFor, SHARED };
