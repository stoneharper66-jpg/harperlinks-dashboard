// The first-run setup: the full-screen guide a new owner goes through before
// they reach the dashboard (public/onboard.js), and what it saves.
//
// The idea is that by the time they land on Home the business profile is
// nearly full: the website scan fills most of it, the voice step fills the
// rest from the owner talking about their business for half a minute, and
// the details step lets them fix anything wrong.
//
// The voice recording does two jobs:
//   1. how they talk: the transcript is kept as a style sample, and the AI
//      pulls a short description of their voice plus any facts they mentioned
//      (services, hours, area, staff) into the profile, filling blanks only.
//   2. a clone of their voice, only with their explicit consent, so the AI
//      team can speak as them. Made with ElevenLabs when a key is set;
//      otherwise the recording is kept and the clone is made once it is.

const fs = require("fs");
const path = require("path");
const store = require("./store");
const models = require("./models");

const FILE = "onboarding";
const MAX_AUDIO = 4 * 1024 * 1024;

function get() { return store.getCol(FILE, {}); }
function save(ob) { store.saveCol(FILE, ob); return ob; }

// How full the business profile is, as the owner would judge it: the things
// the AI team actually answers customers from.
function completeness() {
  const p = store.getProfile() || {};
  const kb = store.getKnowledge() || {};
  const ob = get();
  const checks = [
    ["Business name", !!p.name],
    ["What you do", !!(p.businessType || kb.description)],
    ["Services", (p.services || []).length > 0 || (kb.services || []).length > 0],
    ["Who you sell to", !!p.audience],
    ["Area you serve", !!(p.location || kb.locations)],
    ["Opening hours", Object.keys(kb.hours || {}).length > 0],
    ["Phone or email", !!(p.phone || p.email)],
    ["How you sound", !!(kb.brandVoice || p.tone)],
    ["Your voice", !!(ob.voice && ob.voice.transcript)],
    ["Brand colour", !!(p.brand && p.brand.color)],
  ];
  const done = checks.filter((c) => c[1]).length;
  return { percent: Math.round((done / checks.length) * 100), missing: checks.filter((c) => !c[1]).map((c) => c[0]) };
}

function state() {
  const ob = get();
  return {
    ok: true,
    done: !!(ob.completedAt || ob.skippedAt),
    step: ob.step || 0,
    voice: ob.voice ? { transcript: ob.voice.transcript || "", at: ob.voice.at, clone: ob.voice.clone || null } : null,
    cloneAvailable: !!process.env.ELEVENLABS_API_KEY,
    profile: completeness(),
  };
}

function setStep(step) {
  const ob = get();
  ob.step = Math.max(0, Math.min(20, Number(step) || 0));
  ob.startedAt = ob.startedAt || new Date().toISOString();
  return save(ob);
}

function finish(skipped) {
  const ob = get();
  if (skipped) ob.skippedAt = new Date().toISOString();
  else ob.completedAt = new Date().toISOString();
  save(ob);
  store.logActivity("knowledge", skipped ? "Setup skipped for now" : "Setup finished");
  return state();
}

// Open it again (from Settings): clears the done flag, keeps what they saved.
function reopen() {
  const ob = get();
  delete ob.completedAt; delete ob.skippedAt; ob.step = 0;
  save(ob);
  return state();
}

/* ---------------- the voice step ---------------- */

// What the owner said, turned into a description of how they talk plus any
// facts. Fills blanks only: the website scan and the owner's own edits win.
async function learnFromTranscript(transcript) {
  if (!process.env.ANTHROPIC_API_KEY || transcript.length < 20) return null;
  const Anthropic = require("@anthropic-ai/sdk");
  const client = new Anthropic();
  const p = store.getProfile() || {};
  const resp = await client.messages.create({
    model: models.DEFAULT_ID,
    max_tokens: 1200,
    system: `A small business owner recorded themselves talking about their business. From what they said, reply with JSON only (no prose, no code fences):
{"voice":"2-3 sentences describing how they talk, for an AI that will write and speak as them: their words, warmth, formality, humour, slang, sentence length","tone":"3-6 words","businessType":"","description":"one sentence","audience":"","location":"","services":[""],"hours":{"Mon-Fri":"9:00 AM - 5:00 PM"},"staff":[{"name":"","role":""}]}
Only include facts they actually said. Leave a field empty ("" or [] or {}) if they didn't say it. Never guess.`,
    messages: [{ role: "user", content: `Business (from their website, may be empty): ${JSON.stringify({ name: p.name, businessType: p.businessType })}\n\nWhat they said:\n"""${transcript.slice(0, 6000)}"""` }],
  });
  try { require("./budget").record("claude.message", 1, "learning the owner's voice"); } catch { /* fine */ }
  const raw = resp.content.filter((b) => b.type === "text").map((b) => b.text).join("").trim();
  try { return JSON.parse(raw.replace(/^```(?:json)?/m, "").replace(/```\s*$/m, "").trim()); } catch { return null; }
}

function applyLearned(j, transcript) {
  const p = store.getProfile() || {};
  const kb = store.getKnowledge() || {};
  const s = (v) => String(v == null ? "" : v).trim();
  // the sample itself: their own words, for the writers to copy the style of
  kb.voiceSample = transcript.slice(0, 1500);
  if (j) {
    if (s(j.voice)) kb.brandVoice = s(j.voice).slice(0, 600);   // the point of the step: always theirs
    if (!p.tone && s(j.tone)) p.tone = s(j.tone);
    if (!p.businessType && s(j.businessType)) p.businessType = s(j.businessType);
    if (!kb.description && s(j.description)) kb.description = s(j.description);
    if (!p.audience && s(j.audience)) p.audience = s(j.audience);
    if (!p.location && s(j.location)) p.location = s(j.location);
    const have = new Set((p.services || []).map((x) => x.toLowerCase()));
    (Array.isArray(j.services) ? j.services : []).map(s).filter(Boolean).forEach((x) => {
      if (!have.has(x.toLowerCase())) { (p.services = p.services || []).push(x); have.add(x.toLowerCase()); }
    });
    if (!Object.keys(kb.hours || {}).length && j.hours && typeof j.hours === "object") {
      const h = {};
      Object.entries(j.hours).forEach(([d, t]) => { if (s(d) && s(t)) h[s(d)] = s(t); });
      if (Object.keys(h).length) kb.hours = h;
    }
    if (!(kb.staff || []).length && Array.isArray(j.staff)) {
      kb.staff = j.staff.filter((x) => x && s(x.name)).map((x) => ({ name: s(x.name), role: s(x.role) })).slice(0, 10);
    }
  }
  kb.updatedAt = new Date().toISOString();
  store.saveKnowledge(kb);
  if (p.name) p.configured = true;
  store.saveProfile(p);
}

// ElevenLabs instant voice clone from the recording.
async function makeClone(file, mime, name) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return { status: "waiting", note: "Saved. Your voice clone is made as soon as voice is switched on for your account." };
  const form = new FormData();
  form.append("name", `${name || "Owner"} (HarperLinks)`.slice(0, 60));
  form.append("description", "The business owner's own voice, recorded with their consent during HarperLinks setup.");
  form.append("files", new Blob([fs.readFileSync(file)], { type: mime }), path.basename(file));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch("https://api.elevenlabs.io/v1/voices/add", { method: "POST", headers: { "xi-api-key": key }, body: form, signal: ctl.signal });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !j.voice_id) return { status: "failed", note: "Couldn't make the clone just now. Your recording is saved, so it can be tried again." };
    return { status: "ready", voiceId: j.voice_id, note: "Your AI team can now speak in your voice." };
  } catch {
    return { status: "failed", note: "Couldn't reach the voice service. Your recording is saved, so it can be tried again." };
  } finally { clearTimeout(timer); }
}

async function saveVoice({ transcript, audio, mime, consent }) {
  transcript = String(transcript || "").replace(/\s+/g, " ").trim().slice(0, 8000);
  if (transcript.length < 10 && !audio) throw Object.assign(new Error("Nothing was recorded. Try again, or type it instead."), { status: 400 });
  const ob = get();
  const voice = { transcript, at: new Date().toISOString(), consent: !!consent };

  // keep the recording itself (in the account's own folder, never public)
  let file = null;
  const m = /^audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)/.exec(String(mime || ""));
  if (audio && m) {
    const buf = Buffer.from(String(audio), "base64");
    if (buf.length > MAX_AUDIO) throw Object.assign(new Error("That recording is too long. Keep it under about a minute."), { status: 400 });
    const ext = { webm: "webm", ogg: "ogg", mp4: "m4a", mpeg: "mp3", wav: "wav", "x-m4a": "m4a", aac: "aac" }[m[1]];
    const dir = path.join(store.accountDir(), "voice");
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, `owner-voice.${ext}`);
    fs.writeFileSync(file, buf);
    voice.audioFile = path.basename(file);
    voice.mime = m[0];
  }

  let learned = null;
  try { learned = await learnFromTranscript(transcript); } catch (e) { console.error("voice learn:", e.message); }
  applyLearned(learned, transcript);

  if (consent && file) voice.clone = await makeClone(file, voice.mime, (store.getProfile() || {}).name);
  else if (file) voice.clone = { status: "off", note: "Recording kept for how you talk. No clone made." };

  ob.voice = voice;
  save(ob);
  store.logActivity("knowledge", "Learned the owner's voice");
  return { ok: true, learned: !!learned, voice: { transcript, at: voice.at, clone: voice.clone || null }, brandVoice: (store.getKnowledge() || {}).brandVoice || "", profile: completeness() };
}

module.exports = { state, setStep, finish, reopen, saveVoice, completeness, applyLearned };
