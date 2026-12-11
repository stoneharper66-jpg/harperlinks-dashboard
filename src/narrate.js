// The narrator: a woman's voice reading each scene's voiceover line ("say").
//
// Two ways to make the voice, best first:
//   ElevenLabs   when ELEVENLABS_API_KEY is set (works anywhere, including the
//                live server). NARRATOR_VOICE_ID picks the voice.
//   Ava (Premium) the Mac's own voice, used for the HarperLinks promo. Free,
//                but only exists on a Mac, so it works on localhost and not on
//                the live Linux server.
// With neither, videos render without narration (music and effects only).
//
// speak(text) -> Float32Array, mono, 44.1kHz, cached by text so re-renders
// and revisions don't pay twice.

const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { execFile, execFileSync } = require("child_process");
const ffmpegPath = require("ffmpeg-static");

const SR = 44100;
const MAC_VOICE = process.env.NARRATOR_MAC_VOICE || "Ava (Premium)";
const CACHE = path.join(os.tmpdir(), "hl-narration");

let macOk = null;
function macAvailable() {
  if (macOk != null) return macOk;
  macOk = false;
  if (process.platform !== "darwin") return macOk;
  try { macOk = execFileSync("say", ["-v", "?"], { encoding: "utf8" }).includes(MAC_VOICE); } catch { /* no say */ }
  return macOk;
}

function provider() {
  if (process.env.ELEVENLABS_API_KEY) return "elevenlabs";
  if (macAvailable()) return "mac";
  return null;
}

// any audio file -> mono float samples at 44.1kHz
function decode(file) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, ["-v", "error", "-i", file, "-ac", "1", "-ar", String(SR), "-f", "f32le", "pipe:1"],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 }, (err, out) => {
        if (err) return reject(err);
        resolve(new Float32Array(out.buffer, out.byteOffset, Math.floor(out.length / 4)).slice());
      });
  });
}

// trim the silence the voices leave at each end, so timing is exact
function trim(pcm) {
  let a = 0, b = pcm.length - 1;
  while (a < b && Math.abs(pcm[a]) < 0.004) a++;
  while (b > a && Math.abs(pcm[b]) < 0.004) b--;
  return pcm.slice(Math.max(0, a - 400), Math.min(pcm.length, b + 2200));
}

async function viaMac(text, file) {
  await new Promise((res, rej) => execFile("say", ["-v", MAC_VOICE, "-r", "178", "-o", file, text], (e) => (e ? rej(e) : res())));
}

async function viaEleven(text, file) {
  const voice = process.env.NARRATOR_VOICE_ID || "21m00Tcm4TlvDq8ikWAM";   // a warm female voice
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2", voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.3 } }),
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error(`voice service ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  } finally { clearTimeout(timer); }
}

async function speak(text) {
  text = String(text || "").replace(/\s+/g, " ").trim().slice(0, 300);
  const how = provider();
  if (!text || !how) return null;
  fs.mkdirSync(CACHE, { recursive: true });
  const key = crypto.createHash("sha1").update(how + "|" + (how === "mac" ? MAC_VOICE : process.env.NARRATOR_VOICE_ID || "") + "|" + text).digest("hex").slice(0, 16);
  const file = path.join(CACHE, key + (how === "mac" ? ".aiff" : ".mp3"));
  if (!fs.existsSync(file)) {
    if (how === "mac") await viaMac(text, file); else await viaEleven(text, file);
  }
  return trim(await decode(file));
}

module.exports = { speak, provider, SR };
