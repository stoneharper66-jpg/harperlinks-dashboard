// Songs for Sage's videos: a built-in library plus the owner's own uploads.
//
// The built-in songs are synthesised by soundtrack.js, so they have no
// copyright owner and no licence to break. Uploads are the owner's own files,
// accepted only once they tick that they own the rights or the song is
// royalty-free. Every upload is checked by its bytes (mp3, wav, m4a, ogg),
// kept inside the account's own folder and capped in size and number.

const fs = require("fs");
const path = require("path");
const store = require("./store");
const tenant = require("./tenant");

const BUILTIN = [
  { id: "upbeat", name: "Bright Morning", mood: "Upbeat" },
  { id: "chill", name: "Slow Sunday", mood: "Chill" },
  { id: "energetic", name: "Fast Lane", mood: "Energetic" },
  { id: "cinematic", name: "Big Reveal", mood: "Cinematic" },
  { id: "warm", name: "Golden Hour", mood: "Warm" },
  { id: "none", name: "No music", mood: "Sound effects only" },
];
const MAX_BYTES = 15 * 1024 * 1024;
const MAX_SONGS = 20;

function dir() {
  const id = tenant.current();
  if (!tenant.isValidId(id)) throw new Error("Bad account id");
  const d = path.join(store.ACCOUNTS_DIR, id, "media", "songs");
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** What the bytes are, or null. Header and filename are not trusted. */
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf.slice(0, 3).toString("latin1") === "ID3") return "mp3";
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return "mp3";
  if (buf.slice(0, 4).toString("latin1") === "RIFF" && buf.slice(8, 12).toString("latin1") === "WAVE") return "wav";
  if (buf.slice(4, 8).toString("latin1") === "ftyp") return "m4a";
  if (buf.slice(0, 4).toString("latin1") === "OggS") return "ogg";
  return null;
}

const own = () => store.getCol("songs", []);

function list() {
  return {
    builtin: BUILTIN,
    uploads: own().map((s) => ({ id: s.id, name: s.name, mood: "Your song" })),
  };
}

function add(buf, name, rights) {
  if (!rights) throw Object.assign(new Error("Tick that you own this song or it's royalty-free first."), { status: 400 });
  if (!buf || !buf.length) throw Object.assign(new Error("That file was empty."), { status: 400 });
  if (buf.length > MAX_BYTES) throw Object.assign(new Error("Songs can be up to 15MB."), { status: 400 });
  const ext = sniff(buf);
  if (!ext) throw Object.assign(new Error("That isn't a song file. Use MP3, WAV, M4A or OGG."), { status: 400 });
  const songs = own();
  if (songs.length >= MAX_SONGS) throw Object.assign(new Error("You can keep up to 20 songs. Delete one first."), { status: 400 });
  const id = "song_" + store.newId("s").replace(/[^a-z0-9]/gi, "").toLowerCase();
  const file = `${id}.${ext}`;
  fs.writeFileSync(path.join(dir(), file), buf);
  const clean = String(name || "My song").replace(/\.[a-z0-9]+$/i, "").replace(/[^\w .'()&-]/g, "").trim().slice(0, 60) || "My song";
  songs.push({ id, name: clean, file, at: new Date().toISOString() });
  store.saveCol("songs", songs);
  return { id, name: clean, mood: "Your song" };
}

function remove(id) {
  const songs = own();
  const s = songs.find((x) => x.id === id);
  if (!s) throw Object.assign(new Error("No such song."), { status: 404 });
  try { fs.unlinkSync(path.join(dir(), s.file)); } catch { /* already gone */ }
  store.saveCol("songs", songs.filter((x) => x.id !== id));
  return { ok: true };
}

/** Path of an uploaded song in this account, or null. */
function songPath(id) {
  const s = own().find((x) => x.id === id);
  if (!s || !/^song_[a-z0-9]+\.(mp3|wav|m4a|ogg)$/.test(s.file)) return null;
  const p = path.join(dir(), s.file);
  return fs.existsSync(p) ? p : null;
}

const TYPES = { mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg" };
const previews = {};
/** { type, buf } or { type, path } to play in the picker. */
function play(id) {
  if (BUILTIN.some((b) => b.id === id && id !== "none")) {
    if (!previews[id]) previews[id] = require("./soundtrack").render({ seconds: 12, track: id, beatFrom: 1.5 });
    return { type: "audio/wav", buf: previews[id] };
  }
  const p = songPath(id);
  if (!p) return null;
  return { type: TYPES[p.split(".").pop()] || "audio/mpeg", path: p };
}

/** What a video should use: { track } for built-in, { songPath } for uploads. */
function resolve(id) {
  if (!id) return { track: "upbeat" };
  if (BUILTIN.some((b) => b.id === id)) return { track: id };
  const p = songPath(id);
  return p ? { songPath: p, track: "none" } : { track: "upbeat" };
}

module.exports = { list, add, remove, play, resolve, sniff, BUILTIN, MAX_BYTES };
