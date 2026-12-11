// The render worker: one VideoSpec in, one checked MP4 + cover out.
//
//   node render.mjs <job.json>
//   job = { spec, format: "9x16" | "16x9" | "1x1", out: "/abs/path/basename", lufs?: -15.5, sheet?: bool }
//
// Prints one JSON line: { ok, mp4, cover, sheet?, qa, seconds } or { ok:false, error }.
//
// Same recipe as tools/render.sh (the one that made the approved videos):
//   video and lossless audio are rendered separately, then muxed in ONE AAC encode, so every
//   sound stays on its frame (each extra AAC pass adds ~21ms of drift). The audio is levelled
//   to a fixed loudness and limited, a cover still is taken from frame 0, and the QA gate from
//   tools/qa.sh runs on the result. Anything failing QA is reported, never silently shipped.
//
// Runs as its own process so a crashed browser can't take the dashboard server down with it.
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const FFMPEG = process.env.FFMPEG_PATH || (() => {
  try { return require(path.join(HERE, '..', 'node_modules', 'ffmpeg-static')); } catch { return 'ffmpeg'; }
})();
// On Railway (1 GB on the trial plan) one browser tab at a time is what fits; locally use the cores.
const CONCURRENCY = Number(process.env.VIDEO_CONCURRENCY) || (process.env.RAILWAY_ENVIRONMENT ? 1 : Math.max(1, Math.min(4, os.cpus().length - 1)));

const run = (args) => new Promise((resolve, reject) => {
  execFile(FFMPEG, args, { maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) return reject(new Error(String(stderr || err.message).split('\n').slice(-6).join('\n')));
    resolve({ stdout: String(stdout), stderr: String(stderr) });
  });
});

/* The bundle only changes when the template does: cache it by a hash of src/ + public/. */
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
async function serveUrl() {
  const h = createHash('sha1');
  for (const f of walk(path.join(HERE, 'src')).sort()) h.update(f).update(fs.readFileSync(f));
  for (const f of walk(path.join(HERE, 'public')).sort()) h.update(f).update(String(fs.statSync(f).size));
  const dir = path.join(HERE, '.bundle-cache', h.digest('hex').slice(0, 16));
  if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
  fs.rmSync(path.join(HERE, '.bundle-cache'), { recursive: true, force: true });
  const out = await bundle({ entryPoint: path.join(HERE, 'src', 'index.ts'), outDir: dir });
  fs.writeFileSync(path.join(HERE, '.bundle-cache', 'READY'), new Date().toISOString());
  return out;
}

/* ---- QA gate (tools/qa.sh in Node; ffmpeg only, no ffprobe needed) ---- */
const lastTime = (s) => {
  const m = [...s.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].pop();
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
};
export async function qa(file, want) {
  const vRun = (await run(['-hide_banner', '-i', file, '-map', '0:v', '-c', 'copy', '-f', 'null', '-'])).stderr;
  const probe = vRun;
  const vs = probe.match(/Video: .*?\b(\d{3,5})x(\d{3,5})\b.*?([\d.]+) fps/);
  const size = vs ? [Number(vs[1]), Number(vs[2])] : null;
  const fps = vs ? Number(vs[3]) : null;
  const vDur = lastTime(vRun);
  const aDur = lastTime((await run(['-hide_banner', '-i', file, '-map', '0:a', '-c', 'copy', '-f', 'null', '-'])).stderr);
  const loud = (await run(['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'])).stderr;
  const I = Number((loud.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)[0]);
  const peak = Number((loud.match(/Peak:\s+(-?[\d.]+) dBFS/g) || []).pop()?.match(/-?[\d.]+/)[0]);
  const ys = (await run(['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', 'fps=30,signalstats,metadata=print:key=lavfi.signalstats.YMAX:file=-', '-f', 'null', '-'])).stdout;
  const blank = ys.split('\n').filter((l) => /YMAX=/.test(l) && Number(l.split('=')[1]) < 40).length;
  const checks = {
    size: !!size && size[0] === want.w && size[1] === want.h,
    fps: fps === 60,
    audioToEnd: vDur != null && aDur != null && Math.abs(vDur - aDur) < 0.1,
    loudness: I >= -17 && I <= -13.5,
    peak: peak <= -1.5,
    blankFrames: blank === 0,
  };
  return { ok: Object.values(checks).every(Boolean), checks, size, fps, videoSeconds: vDur, audioSeconds: aDur, lufs: I, peakDb: peak, blankFrames: blank };
}

/* Small servers (Railway trial: 1 GB): x264 sizes its threads and lookahead from the
   host's CPU count, which in a container is the whole machine, and gets OOM-killed.
   Cap it. Same crf, so quality is unchanged; only encode speed differs. */
const LOW_MEM = !!(process.env.VIDEO_LOW_MEM || process.env.RAILWAY_ENVIRONMENT);
const LOW_MEM_OPTS = LOW_MEM ? {
  x264Preset: 'veryfast',
  chromiumOptions: { disableWebSecurity: false, gl: 'swangle' },
  ffmpegOverride: ({ args }) => {
    const out = args[args.length - 1];
    return [...args.slice(0, -1), '-threads', '2', '-x264-params', 'rc-lookahead=10:threads=2', out];
  },
} : {};

async function main() {
  const t0 = Date.now();
  const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const id = { '16x9': 'BeatMorphW', '1x1': 'BeatMorphS' }[job.format] || 'BeatMorph';
  const want = { '16x9': { w: 1920, h: 1080 }, '1x1': { w: 1080, h: 1080 } }[job.format] || { w: 1080, h: 1920 };
  const inputProps = { spec: job.spec };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hlv-'));
  try {
    const url = await serveUrl();
    const composition = await selectComposition({ serveUrl: url, id, inputProps, logLevel: 'error' });
    const common = { composition, serveUrl: url, inputProps, logLevel: 'error', timeoutInMilliseconds: 240000 };
    await renderMedia({ ...common, codec: 'h264', crf: 16, muted: true, concurrency: CONCURRENCY, outputLocation: path.join(tmp, 'v.mp4'), imageFormat: 'jpeg', jpegQuality: 92, ...LOW_MEM_OPTS });
    await renderMedia({ ...common, codec: 'wav', outputLocation: path.join(tmp, 'a.wav') });

    const tgt = typeof job.lufs === 'number' ? job.lufs : -15.5;
    const meas = (await run(['-hide_banner', '-nostats', '-i', path.join(tmp, 'a.wav'), '-af', 'ebur128', '-f', 'null', '-'])).stderr;
    const I = Number((meas.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)[0]);
    const gain = Number.isFinite(I) ? Math.round((tgt - I) * 100) / 100 : 0;
    const mp4 = `${job.out}.mp4`;
    fs.mkdirSync(path.dirname(mp4), { recursive: true });
    await run(['-y', '-loglevel', 'error', '-i', path.join(tmp, 'v.mp4'), '-i', path.join(tmp, 'a.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
      '-af', `volume=${gain}dB,alimiter=limit=0.7:attack=1:release=40:level=disabled`, '-ar', '48000', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', mp4]);
    const cover = `${job.out}-cover.png`;
    await renderStill({ ...common, frame: 0, output: cover });
    let sheet = null;
    if (job.sheet) {
      sheet = `${job.out}-sheet.png`;
      await run(['-y', '-loglevel', 'error', '-i', mp4, '-vf', `fps=1,scale=${want.w > want.h ? 320 : want.w === want.h ? 240 : 180}:-1,tile=9x2`, '-frames:v', '1', sheet]);
    }
    const check = await qa(mp4, want);
    process.stdout.write(JSON.stringify({ ok: true, mp4, cover, sheet, qa: check, seconds: Math.round((Date.now() - t0) / 100) / 10 }) + '\n');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  // `node render.mjs --bundle`: build the template bundle ahead of time (the deploy does this).
  (process.argv[2] === '--bundle' ? serveUrl().then((d) => process.stdout.write(JSON.stringify({ ok: true, bundle: d }) + '\n')) : main()).catch((e) => {
    process.stdout.write(JSON.stringify({ ok: false, error: String(e && e.message || e).slice(0, 800) }) + '\n');
    process.exit(1);
  });
}
