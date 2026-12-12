// Soundtrack for motion videos: a music bed plus sound effects, all
// synthesised here (no audio files, no licences, no per-video cost).
//
// Modelled on the HarperLinks premium ad: a calm 120 BPM bed (warm pad,
// soft kick, light hats, round sub bass) that drops in with the logo hit,
// and small UI sounds on the animation beats: ticks as rows land, pops as
// chat bubbles appear, whooshes on shape morphs and scene changes, a deep
// impact with a riser for the logo, a click on the button and a bright
// chime on the tick.
//
// render({ seconds, cues:[{t, s, v}], beatFrom }) -> WAV Buffer (44.1kHz stereo, 16-bit)

const SR = 44100;
const TAU = Math.PI * 2;

function noiseGen(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) / 4294967296) * 2 - 1; };
}
const rnd = noiseGen(20261211);

// note name -> frequency (A4 = 440)
function hz(n) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(n);
  const base = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  return 440 * Math.pow(2, (base + (Number(m[3]) - 4) * 12) / 12);
}

/* ---------------- sound effects ---------------- */
// Each writes into the mix at time t (seconds). gain v (default 1).

function add(L, R, i, l, r) {
  if (i < 0 || i >= L.length) return;
  L[i] += l; R[i] += r === undefined ? l : r;
}

const SFX = {
  // a soft high UI tick, as a row lands
  tick(L, R, t, v = 1, pan = 0) {
    const n = Math.round(0.06 * SR), i0 = Math.round(t * SR);
    for (let k = 0; k < n; k++) {
      const x = k / SR, env = Math.exp(-x * 90);
      const s = (Math.sin(TAU * 2350 * x) * 0.6 + Math.sin(TAU * 4700 * x) * 0.15 + rnd() * 0.08 * Math.exp(-x * 400)) * env * 0.22 * v;
      add(L, R, i0 + k, s * (1 - pan * 0.5), s * (1 + pan * 0.5));
    }
  },
  // a rounded bubble pop, rising in pitch
  pop(L, R, t, v = 1, pan = 0) {
    const n = Math.round(0.12 * SR), i0 = Math.round(t * SR);
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const x = k / SR, f = 520 + 900 * (1 - Math.exp(-x * 40));
      ph += TAU * f / SR;
      const env = Math.min(1, x * 400) * Math.exp(-x * 32);
      const s = Math.sin(ph) * env * 0.3 * v;
      add(L, R, i0 + k, s * (1 - pan * 0.5), s * (1 + pan * 0.5));
    }
  },
  // an airy whoosh: noise through a sweeping low-pass, swelling then gone
  whoosh(L, R, t, v = 1, len = 0.45) {
    const n = Math.round(len * SR), i0 = Math.round(t * SR);
    let lp = 0, lp2 = 0;
    for (let k = 0; k < n; k++) {
      const u = k / n, env = Math.sin(Math.PI * Math.pow(u, 0.7)) ** 2;
      const cut = 0.02 + 0.25 * Math.sin(Math.PI * u);
      lp += (rnd() - lp) * cut; lp2 += (lp - lp2) * cut;
      const s = lp2 * env * 0.9 * v;
      const pan = -0.6 + 1.2 * u;   // passes left to right
      add(L, R, i0 + k, s * (1 - pan * 0.5), s * (1 + pan * 0.5));
    }
  },
  // the swell into the logo hit
  riser(L, R, t, v = 1, len = 0.9) {
    const n = Math.round(len * SR), i0 = Math.round(t * SR);
    let lp = 0, ph = 0;
    for (let k = 0; k < n; k++) {
      const u = k / n, env = Math.pow(u, 2.2);
      lp += (rnd() - lp) * (0.03 + 0.4 * u);
      ph += TAU * (180 + 900 * u * u) / SR;
      const s = (lp * 0.7 + Math.sin(ph) * 0.12) * env * 0.5 * v;
      add(L, R, i0 + k, s, s);
    }
  },
  // the logo hit: a deep sub boom, a short bright transient and a long tail
  impact(L, R, t, v = 1) {
    const n = Math.round(1.8 * SR), i0 = Math.round(t * SR);
    let ph = 0, lp = 0;
    for (let k = 0; k < n; k++) {
      const x = k / SR;
      const f = 42 + 80 * Math.exp(-x * 18);
      ph += TAU * f / SR;
      lp += (rnd() - lp) * 0.08;
      const s = (Math.sin(ph) * Math.exp(-x * 2.6) * 0.95 + lp * Math.exp(-x * 9) * 0.7 + rnd() * Math.exp(-x * 70) * 0.25) * v;
      add(L, R, i0 + k, s, s);
    }
  },
  // a crisp button click
  click(L, R, t, v = 1) {
    const n = Math.round(0.05 * SR), i0 = Math.round(t * SR);
    for (let k = 0; k < n; k++) {
      const x = k / SR;
      const s = (rnd() * Math.exp(-x * 900) * 0.5 + Math.sin(TAU * 1250 * x) * Math.exp(-x * 120) * 0.35) * 0.55 * v;
      add(L, R, i0 + k, s, s);
    }
  },
  // the bright success chime (a major triad with shimmer)
  chime(L, R, t, v = 1) {
    const n = Math.round(1.6 * SR), i0 = Math.round(t * SR);
    const notes = [[hz("E6"), 0], [hz("G#6"), 0.06], [hz("B6"), 0.12], [hz("E7"), 0.18]];
    for (let k = 0; k < n; k++) {
      const x = k / SR;
      let s = 0;
      for (const [f, d] of notes) {
        const y = x - d;
        if (y < 0) continue;
        s += (Math.sin(TAU * f * y) + 0.25 * Math.sin(TAU * f * 2 * y)) * Math.exp(-y * 3.2) * Math.min(1, y * 300);
      }
      s *= 0.09 * v;
      add(L, R, i0 + k, s * 0.9, s * 1.1);
    }
  },
  // quick little keyboard taps (typing dots)
  type(L, R, t, v = 1, len = 0.5) {
    for (let x = 0; x < len; x += 0.09 + rnd() * 0.05) SFX.tick(L, R, t + x, 0.35 * v, rnd() * 0.6);
  },
  // a soft "swoop" for a shape morph: a gliding tone wrapped in air
  morph(L, R, t, v = 1) {
    const n = Math.round(0.42 * SR), i0 = Math.round(t * SR);
    let ph = 0;
    for (let k = 0; k < n; k++) {
      const u = k / n, f = 380 + 520 * Math.sin(Math.PI * u * 0.5);
      ph += TAU * f / SR;
      const env = Math.sin(Math.PI * u) ** 2;
      const s = Math.sin(ph) * env * 0.08 * v;
      add(L, R, i0 + k, s, s);
    }
    SFX.whoosh(L, R, t, 0.45 * v, 0.42);
  },
};

/* ---------------- music bed ---------------- */
// A gentle loop in F: Fmaj7 - Am7 - Dm7 - Bbmaj7, one chord per bar.
const CHORDS = [
  ["F3", "A3", "C4", "E4"], ["A3", "C4", "E4", "G4"],
  ["D3", "F3", "A3", "C4"], ["Bb2", "D3", "F3", "A3"],
];
const ROOTS = ["F1", "A1", "D2", "Bb1"];

/* The built-in songs. All synthesised here: nobody owns them, so they can go
   on any post. drums: "full" kick+hats+clap, "soft" kick+hats, "drive" full
   with sixteenth hats, "none" pad and bass only. */
const TRACKS = {
  upbeat: { bpm: 120, chords: CHORDS, roots: ROOTS, drums: "full", pad: 1 },
  chill: { bpm: 88, drums: "soft", pad: 1.15,
    chords: [["C3", "E3", "G3", "B3"], ["A2", "C3", "E3", "G3"], ["F2", "A2", "C3", "E3"], ["G2", "B2", "D3", "F3"]], roots: ["C2", "A1", "F1", "G1"] },
  energetic: { bpm: 128, drums: "drive", pad: 0.9,
    chords: [["A3", "C4", "E4", "G4"], ["F3", "A3", "C4", "E4"], ["G3", "B3", "D4", "F4"], ["E3", "G3", "B3", "D4"]], roots: ["A1", "F1", "G1", "E1"] },
  cinematic: { bpm: 72, drums: "none", pad: 1.5,
    chords: [["D3", "F3", "A3", "C4"], ["Bb2", "D3", "F3", "A3"], ["G2", "Bb2", "D3", "F3"], ["A2", "C#3", "E3", "G3"]], roots: ["D1", "Bb0", "G1", "A1"] },
  warm: { bpm: 100, drums: "soft", pad: 1.1,
    chords: [["G3", "B3", "D4", "F#4"], ["E3", "G3", "B3", "D4"], ["C3", "E3", "G3", "B3"], ["D3", "F#3", "A3", "C4"]], roots: ["G1", "E1", "C2", "D2"] },
};

function music(L, R, seconds, beatFrom, bpm, trk) {
  trk = trk || TRACKS.upbeat;
  const chords = trk.chords, roots = trk.roots;
  const beat = 60 / bpm, bar = beat * 4, N = L.length;
  const fadeOut = Math.max(0, seconds - 1.3);
  let lpL = 0, lpR = 0;
  for (let i = 0; i < N; i++) {
    const x = i / SR;
    const ci = Math.floor(x / bar) % 4;
    const inBar = (x % bar) / bar;
    // pad: detuned soft saw-ish (a few harmonics), slow swell per chord
    let pl = 0, pr = 0;
    const sw = Math.min(1, inBar * 6) * (0.85 + 0.15 * Math.cos(TAU * inBar));
    for (const n of chords[ci]) {
      const f = hz(n);
      for (let h = 1; h <= 3; h++) {
        pl += Math.sin(TAU * f * h * 0.998 * x) / (h * h);
        pr += Math.sin(TAU * f * h * 1.002 * x) / (h * h);
      }
    }
    lpL += (pl - lpL) * 0.08; lpR += (pr - lpR) * 0.08;
    // before the beat drops the bed is just the pad, quieter
    const pre = x < beatFrom;
    let amp = (pre ? 0.022 : 0.03) * (trk.pad || 1);
    if (x < 0.6) amp *= x / 0.6;
    const out = x > fadeOut ? Math.max(0, 1 - (x - fadeOut) / 1.3) : 1;
    // sidechain duck on each beat once the drums are in
    const bpos = (x - beatFrom) / beat;
    const duck = pre ? 1 : 0.55 + 0.45 * Math.min(1, (bpos - Math.floor(bpos)) * 4);
    L[i] += lpL * amp * duck * out;
    R[i] += lpR * amp * duck * out;
    if (pre) continue;
    // sub bass: round sine on the root, eighth-note pulse
    const e8 = ((x - beatFrom) / (beat / 2)) % 1;
    const sub = Math.sin(TAU * hz(roots[ci]) * 2 * x) * Math.exp(-e8 * 3) * 0.16 * out;
    L[i] += sub; R[i] += sub;
  }
  // drums from the drop
  if (trk.drums === "none") return;
  const kickG = trk.drums === "soft" ? 0.3 : 0.42;
  for (let bt = beatFrom; bt < seconds - 0.2; bt += beat) {
    const k = Math.round((bt - beatFrom) / beat);
    const out = bt > fadeOut ? Math.max(0, 1 - (bt - fadeOut) / 1.3) : 1;
    // soft kick on every beat
    const n = Math.round(0.35 * SR), i0 = Math.round(bt * SR);
    let ph = 0;
    for (let j = 0; j < n; j++) {
      const y = j / SR;
      ph += TAU * (48 + 110 * Math.exp(-y * 30)) / SR;
      const s = Math.sin(ph) * Math.exp(-y * 9) * kickG * out;
      add(L, R, i0 + j, s, s);
    }
    // closed hats on the off-beats, a light clap on 2 and 4
    hat(L, R, bt + beat / 2, (trk.drums === "soft" ? 0.35 : 0.5) * out);
    if (trk.drums === "drive") { hat(L, R, bt + beat / 4, 0.3 * out); hat(L, R, bt + beat * 3 / 4, 0.3 * out); }
    if (k % 2 === 1 && trk.drums !== "soft") clap(L, R, bt, 0.5 * out);
  }
}
function hat(L, R, t, v) {
  const n = Math.round(0.05 * SR), i0 = Math.round(t * SR);
  let prev = 0;
  for (let k = 0; k < n; k++) {
    const r = rnd(), hp = r - prev; prev = r;
    const s = hp * Math.exp(-k / SR * 80) * 0.12 * v;
    add(L, R, i0 + k, s * 0.8, s * 1.2);
  }
}
function clap(L, R, t, v) {
  const n = Math.round(0.18 * SR), i0 = Math.round(t * SR);
  let lp = 0;
  for (let k = 0; k < n; k++) {
    const x = k / SR;
    lp += (rnd() - lp) * 0.5;
    const env = Math.exp(-x * 28) + 0.5 * Math.exp(-Math.abs(x - 0.012) * 300);
    const s = (rnd() - lp) * env * 0.14 * v;
    add(L, R, i0 + k, s, s);
  }
}

/* ---------------- space ---------------- */
// A small stereo room: a few feedback delays, so effects sit in the bed.
function room(L, R, mix) {
  const taps = [[0.0297, 0.6], [0.0371, 0.55], [0.0411, 0.5], [0.0437, 0.45]];
  const outL = new Float32Array(L.length), outR = new Float32Array(R.length);
  for (const [d, fb] of taps) {
    const n = Math.round(d * SR), bufL = new Float32Array(n), bufR = new Float32Array(n);
    let p = 0;
    for (let i = 0; i < L.length; i++) {
      const yl = bufL[p], yr = bufR[p];
      bufL[p] = L[i] + yr * fb; bufR[p] = R[i] + yl * fb;
      outL[i] += yl; outR[i] += yr;
      p = (p + 1) % n;
    }
  }
  for (let i = 0; i < L.length; i++) { L[i] += outL[i] * mix * 0.25; R[i] += outR[i] * mix * 0.25; }
}

/* ---------------- render ---------------- */
// voice: [{ t, pcm: Float32Array mono at SR }] — the narrator, mixed in the
// middle, with the music (and a little of the effects) ducking under her
function render({ seconds, cues = [], beatFrom = 0, bpm, voice = [], track }) {
  const trk = TRACKS[track] || TRACKS.upbeat;
  bpm = bpm || trk.bpm;
  const N = Math.ceil((seconds + 0.05) * SR);
  const L = new Float32Array(N), R = new Float32Array(N);
  // effects first, through the room
  const fxL = new Float32Array(N), fxR = new Float32Array(N);
  for (const c of cues) {
    const fn = SFX[c.s];
    if (!fn || !(c.t >= 0) || c.t > seconds) continue;
    fn(fxL, fxR, c.t, c.v == null ? 1 : c.v, c.len != null ? c.len : c.p);
  }
  room(fxL, fxR, 0.8);
  if (track !== "none") music(L, R, seconds, Math.max(0, Math.min(seconds, beatFrom)), bpm, trk);
  // the narrator: placed, levelled, and a ducking envelope from her loudness
  const V = new Float32Array(N);
  for (const v of voice) {
    if (!v || !v.pcm || !(v.t >= 0)) continue;
    let peak = 0;
    for (let j = 0; j < v.pcm.length; j++) peak = Math.max(peak, Math.abs(v.pcm[j]));
    const g = peak > 0 ? 0.8 / peak : 1;
    const o = Math.round(v.t * SR);
    for (let j = 0; j < v.pcm.length && o + j < N; j++) V[o + j] += v.pcm[j] * g;
  }
  const duck = new Float32Array(N);
  let env = 0;
  const att = 1 - Math.exp(-1 / (0.02 * SR)), rel = 1 - Math.exp(-1 / (0.35 * SR));
  for (let i = 0; i < N; i++) {
    const a = Math.min(1, Math.abs(V[i]) * 4);
    env += (a - env) * (a > env ? att : rel);
    duck[i] = env;
  }
  // mix, gentle limiter, 16-bit
  const pcm = Buffer.alloc(N * 4);
  for (let i = 0; i < N; i++) {
    const dm = 1 - 0.62 * duck[i], df = 1 - 0.3 * duck[i];
    const l = Math.tanh((L[i] * dm + fxL[i] * df + V[i] * 0.95) * 1.1) * 0.9, r = Math.tanh((R[i] * dm + fxR[i] * df + V[i] * 0.95) * 1.1) * 0.9;
    pcm.writeInt16LE(Math.round(l * 32767), i * 4);
    pcm.writeInt16LE(Math.round(r * 32767), i * 4 + 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.length, 4); head.write("WAVE", 8);
  head.write("fmt ", 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34);
  head.write("data", 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

module.exports = { render, SFX: Object.keys(SFX), TRACKS: Object.keys(TRACKS) };
