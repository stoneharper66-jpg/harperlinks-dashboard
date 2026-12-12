// The Signature video engine: a queue in front of the Remotion render worker
// (video/render.mjs).
//
// Renders never run inside a request. A job is queued, one render runs at a
// time in its own process (a crashed browser can't take the server down), the
// result must pass the QA gate (size, 60fps, audio to the end, loudness, peak,
// no blank frames), and only then is it filed in the account's media library
// and handed to whoever queued it. Credits are held for the render and only
// spent if a checked video comes out.
//
// Jobs live in memory. Whoever queues them keeps their own "rendering" marker
// (Studio keeps it on the post) and re-queues on startup, so a deploy restart
// mid-render costs a re-render, not a lost video.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const store = require("./store");
const tenant = require("./tenant");

const VIDEO_DIR = path.join(__dirname, "..", "video");
const SECONDS = 16.4;
const TIMEOUT_MS = 8 * 60 * 1000;
const handlers = {};
const queue = [];
let running = null;
/* Set when a render is killed for lack of memory (a small server can't fit the
   browser). Until the next restart Studio goes straight to the classic engine
   instead of making people wait minutes for the same failure. */
let starved = false;
/* How long a render really takes here, learned from the last few (seconds,
   render only). Seeded for a small shared-CPU server vs a laptop. */
const LOW_MEM = !!(process.env.VIDEO_LOW_MEM || process.env.RAILWAY_ENVIRONMENT);
let avgSeconds = LOW_MEM ? 150 : 45;

/* Installed, and (on a server) prepared by the deploy: railpack.json installs the
   video deps, downloads the browser and pre-builds the bundle, which leaves a READY
   marker. Without it Studio quietly uses the classic engine instead. */
function available() {
  if (starved) return false;
  // The live server is small: the browser-based Signature render gets killed
  // for memory (FFmpeg SIGKILL), sometimes taking the whole app down with it,
  // and then retries after every restart. There it stays off until the server
  // has the room and VIDEO_SIGNATURE=1 is set; the light classic engine runs.
  if (process.env.RAILWAY_ENVIRONMENT && process.env.VIDEO_SIGNATURE !== "1") return false;
  if (!fs.existsSync(path.join(VIDEO_DIR, "render.mjs")) || !fs.existsSync(path.join(VIDEO_DIR, "node_modules", "@remotion", "renderer"))) return false;
  if (process.env.RAILWAY_ENVIRONMENT && !fs.existsSync(path.join(VIDEO_DIR, ".bundle-cache", "READY"))) return false;
  return true;
}

/** Register what happens when a job of this kind finishes: fn(job, result|null, error|null). */
function onDone(kind, fn) { handlers[kind] = fn; }

function key(j) { return `${j.accountId}:${j.ref}`; }

/** Queue a render. job = { kind, ref, spec, format: "9x16"|"16x9"|"1x1" }. Returns the queue position. */
function enqueue(job) {
  const j = Object.assign({ accountId: tenant.current(), queuedAt: Date.now() }, job);
  if ((running && key(running) === key(j)) || queue.some((q) => key(q) === key(j))) {
    // A newer spec for the same thing replaces the waiting one.
    const i = queue.findIndex((q) => key(q) === key(j));
    if (i >= 0) queue[i] = j; else j.superseded = true, queue.push(j);
    return queue.length;
  }
  queue.push(j);
  setImmediate(pump);
  return queue.length;
}

function status(ref) {
  const id = tenant.current();
  const left = running ? Math.max(5, avgSeconds - (Date.now() - running.startedAt) / 1000) : 0;
  if (running && running.accountId === id && running.ref === ref) return { state: "rendering", startedAt: running.startedAt, eta: Math.round(left) };
  const i = queue.findIndex((q) => q.accountId === id && q.ref === ref);
  // eta: seconds until this one's video is ready (what's running, what's ahead, then itself)
  return i >= 0 ? { state: "queued", ahead: i + (running ? 1 : 0), eta: Math.round(left + (i + 1) * avgSeconds) } : null;
}

function worker(jobFile) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(VIDEO_DIR, "render.mjs"), jobFile], {
      cwd: VIDEO_DIR,
      env: Object.assign({}, process.env, { FFMPEG_PATH: require("ffmpeg-static") }),
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "", err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err = (err + d).slice(-4000); });
    const timer = setTimeout(() => child.kill("SIGKILL"), TIMEOUT_MS);
    child.on("close", (code) => {
      clearTimeout(timer);
      const line = out.trim().split("\n").pop();
      try { resolve(JSON.parse(line)); }
      catch { resolve({ ok: false, error: (err.trim().split("\n").slice(-3).join(" ") || `render worker exited (${code})`).slice(0, 600) }); }
    });
  });
}

async function renderOne(j) {
  const charge = require("./credits/charge");
  const stamp = store.newId("vid") + require("crypto").randomBytes(6).toString("hex");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hlvj-"));
  const jobFile = path.join(tmp, "job.json");
  fs.writeFileSync(jobFile, JSON.stringify({ spec: j.spec, format: j.format, out: path.join(tmp, stamp), lufs: -15.5 }));
  try {
    const billed = await charge.run("social.video", { units: Math.ceil(SECONDS), refId: j.ref }, async () => {
      // VIDEO_TEST_STARVE=1 pretends the server ran out of memory (tests the classic fallback)
      const r = process.env.VIDEO_TEST_STARVE ? { ok: false, error: "FFmpeg quit with code null (SIGKILL)" } : await worker(jobFile);
      if (!r.ok) {
        const e = new Error(`The video didn't render: ${r.error}`);
        // The OS killed the browser or encoder: this server hasn't the memory for it.
        if (/SIGKILL|out of memory|code null|Target closed|crashed/i.test(r.error || "")) { e.starved = true; starved = true; }
        throw e;
      }
      if (!r.qa || !r.qa.ok) {
        const failed = Object.entries((r.qa && r.qa.checks) || {}).filter(([, v]) => !v).map(([k]) => k).join(", ");
        throw new Error(`The video failed its quality check (${failed || "unknown"}), so it wasn't kept.`);
      }
      return r;
    });
    if (!billed.ok) {
      const e = new Error(billed.reason || "Not enough credits to make a video.");
      e.needsCredits = true;
      throw e;
    }
    const r = billed.result;
    if (r.seconds > 0) avgSeconds = Math.round(avgSeconds * 0.5 + r.seconds * 0.5);
    const dir = path.join(store.ACCOUNTS_DIR, j.accountId, "media");
    fs.mkdirSync(dir, { recursive: true });
    // media.filePath only serves names shaped vid_<letters/digits>.(mp4|png)
    const file = `${stamp}.mp4`, cover = `${stamp}cover.png`;
    fs.copyFileSync(r.mp4, path.join(dir, file));
    fs.copyFileSync(r.cover, path.join(dir, cover));
    const dims = { "16x9": [1920, 1080, "wide"], "1x1": [1080, 1080, "square"] }[j.format] || [1080, 1920, "story"];
    const entry = {
      id: stamp, type: "video", file, cover, kind: "signature",
      headline: String((j.spec.cover && j.spec.cover.line) || j.spec.brand.name || "Signature video").slice(0, 120),
      seconds: SECONDS, style: "signature", format: dims[2], w: dims[0], h: dims[1],
      qa: r.qa, renderSeconds: r.seconds, createdAt: new Date().toISOString(),
    };
    const lib = store.getCol("media", []);
    lib.push(entry);
    while (lib.length > 200) lib.shift();
    store.saveCol("media", lib);
    store.logActivity("media", `Produced a ${SECONDS}s Signature video, "${entry.headline}" (checked: ${r.qa.lufs} LUFS, 60fps)`, entry.id);
    return entry;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function pump() {
  if (running || !queue.length) return;
  const j = queue.shift();
  running = Object.assign(j, { startedAt: Date.now() });
  let result = null, error = null;
  try {
    result = await tenant.run(j.accountId, () => renderOne(j));
  } catch (e) {
    error = e;
    console.warn(`[video] ${j.kind} ${j.ref} failed: ${e.message}`);
  }
  running = null;
  // A newer spec for the same thing is waiting: this result is stale, drop it.
  const stale = queue.some((q) => key(q) === key(j));
  const h = handlers[j.kind];
  if (h && !stale) {
    try { await tenant.run(j.accountId, () => h(j, result, error)); }
    catch (e) { console.warn(`[video] ${j.kind} handler failed: ${e.message}`); }
  }
  setImmediate(pump);
}

/** Every account id on disk, for startup recovery. */
function accounts() {
  try { return fs.readdirSync(store.ACCOUNTS_DIR).filter((d) => tenant.isValidId(d)); } catch { return []; }
}

const FORMAT = { story: "9x16", wide: "16x9", square: "1x1" };

/** Is this ref still queued or rendering (in this account)? */
function has(ref) {
  const id = tenant.current();
  return !!((running && running.accountId === id && running.ref === ref) || queue.some((q) => q.accountId === id && q.ref === ref));
}

module.exports = { _handler: (k) => handlers[k], has, available, enqueue, onDone, status, accounts, FORMAT, SECONDS, _queue: queue };
