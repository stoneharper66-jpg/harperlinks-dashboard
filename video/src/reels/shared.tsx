import React from 'react';
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  random,
  staticFile,
  useCurrentFrame,
} from 'remotion';

/* ── Brand tokens (harperlinks.com) ── */
export const C = {
  bg: '#F7F6F2',
  ink: '#1A1A1A',
  card: '#FFFEFC',
  line: '#E4E2DC',
  muted: '#6B6A66',
  live: '#2F9E6B',
  night: '#0F0F0E',
  // crown colours from the site's specialist robots
  gold: '#F2C14E',
  green: '#22C55E',
  orange: '#F59E0B',
  blue: '#3B82F6',
  red: '#EF4444',
  pink: '#EC4899',
  purple: '#8B5CF6',
};
export const SERIF = '"EB Garamond", "Iowan Old Style", Palatino, Georgia, serif';
export const SANS = '"Figtree", -apple-system, "Helvetica Neue", Arial, sans-serif';
export const SHADOW = '0 50px 90px -30px rgba(26,26,26,0.28), 0 4px 14px rgba(14,17,22,0.08)';

export const W = 1080;
export const H = 1920;
export const FPS = 30; // animation time units (all timings are authored in 30fps units)
export const K = 2; // render at 60fps: every authored frame becomes 2 real frames
/** current time in 30fps units (fractional at 60fps → buttery smooth sampling) */
export const useF = () => useCurrentFrame() / K;
/** Sequence whose from/duration are given in 30fps units */
export const S: React.FC<{ from?: number; durationInFrames?: number; name?: string; children?: React.ReactNode }> = ({ from = 0, durationInFrames, name, children }) => (
  <Sequence from={Math.round(from * K)} durationInFrames={durationInFrames !== undefined ? Math.round(durationInFrames * K) : undefined} name={name}>
    {children}
  </Sequence>
);

/* ── Fonts ── */
const FONTS: [string, string, string, string][] = [
  ['EB Garamond', 'eb-garamond-latin-400-normal.woff2', '400', 'normal'],
  ['EB Garamond', 'eb-garamond-latin-500-normal.woff2', '500', 'normal'],
  ['EB Garamond', 'eb-garamond-latin-600-normal.woff2', '600', 'normal'],
  ['EB Garamond', 'eb-garamond-latin-400-italic.woff2', '400', 'italic'],
  ['EB Garamond', 'eb-garamond-latin-500-italic.woff2', '500', 'italic'],
  ['Source Serif 4', 'source-serif-4-latin-300-normal.woff2', '300', 'normal'],
  ['Source Serif 4', 'source-serif-4-latin-400-normal.woff2', '400', 'normal'],
  ['Source Serif 4', 'source-serif-4-latin-500-normal.woff2', '500', 'normal'],
  ['Source Serif 4', 'source-serif-4-latin-600-normal.woff2', '600', 'normal'],
  ['Source Serif 4', 'source-serif-4-latin-400-italic.woff2', '400', 'italic'],
  ['Source Serif 4', 'source-serif-4-latin-500-italic.woff2', '500', 'italic'],
  ['Inter', 'inter-latin-400-normal.woff2', '400', 'normal'],
  ['Inter', 'inter-latin-500-normal.woff2', '500', 'normal'],
  ['Inter', 'inter-latin-600-normal.woff2', '600', 'normal'],
  ['Inter', 'inter-latin-700-normal.woff2', '700', 'normal'],
  ['Figtree', 'figtree-latin-400-normal.woff2', '400', 'normal'],
  ['Figtree', 'figtree-latin-500-normal.woff2', '500', 'normal'],
  ['Figtree', 'figtree-latin-600-normal.woff2', '600', 'normal'],
  ['Figtree', 'figtree-latin-700-normal.woff2', '700', 'normal'],
  ['Nunito Sans', 'nunito-sans-latin-600-normal.woff2', '600', 'normal'],
  ['Nunito Sans', 'nunito-sans-latin-700-normal.woff2', '700', 'normal'],
  ['Nunito Sans', 'nunito-sans-latin-800-normal.woff2', '800', 'normal'],
  ['Nunito Sans', 'nunito-sans-latin-900-normal.woff2', '900', 'normal'],
];
let fontsQueued = false;
export const ensureFonts = () => {
  if (fontsQueued || typeof document === 'undefined') return;
  fontsQueued = true;
  const handle = delayRender('fonts');
  Promise.all(
    FONTS.map(([fam, file, weight, style]) =>
      new FontFace(fam, `url(${staticFile('fonts/' + file)})`, { weight, style })
        .load()
        .then((l) => document.fonts.add(l)),
    ),
  ).then(() => continueRender(handle));
};
ensureFonts();

/* ── Motion helpers ── */
export const EASE = Easing.bezier(0.16, 1, 0.3, 1); // expo-out: fast start, long soft glide
export const EASE_IN = Easing.bezier(0.7, 0, 0.84, 0); // expo-in
export const EASE_IO = Easing.bezier(0.87, 0, 0.13, 1); // expo in-out (Apple graph-editor curve)
export const ease = (f: number, a: number, d: number, from = 0, to = 1, e = EASE) =>
  interpolate(f, [a, a + d], [from, to], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: e,
  });
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

/* ── Shared components ── */
export const Shot: React.FC<{
  src: string;
  width: number;
  radius?: number;
  style?: React.CSSProperties;
  shadow?: string;
}> = ({ src, width, radius = 24, style, shadow = SHADOW }) => (
  <Img
    src={staticFile('shots/' + src)}
    style={{ width, display: 'block', borderRadius: radius, boxShadow: shadow, ...style }}
  />
);

/** Pixel robot (from the site) — crisp nearest-neighbour scaling. */
export const Robot: React.FC<{ who: string; size: number; style?: React.CSSProperties }> = ({ who, size, style }) => (
  <Img
    src={staticFile(`shots/px-${who}.png`)}
    style={{ width: size, height: size, objectFit: 'contain', imageRendering: 'pixelated', display: 'block', ...style }}
  />
);

const ACCENT: Record<string, string> = {
  harper: '#F2C14E', sage: '#22C55E', flynn: '#F59E0B', bookings: '#3B82F6', riley: '#EF4444', indi: '#EC4899', darcy: '#8B5CF6',
};
/** The site's AI-employee avatar (new design), drawn as vector so it is crisp at any size. */
export const RobotTile: React.FC<{ who: string; size: number; style?: React.CSSProperties; glow?: string }> = ({ who, size, style, glow }) => {
  const isH = who === 'harper';
  const acc = ACCENT[who] ?? '#999';
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        background: isH ? 'linear-gradient(160deg,#FFFBF0,#F3EBD8)' : '#FFFEFC',
        boxShadow: glow ?? `0 ${size * 0.08}px ${size * 0.18}px -${size * 0.06}px rgba(26,26,26,0.22), inset 0 0 0 ${Math.max(1, size * 0.012)}px ${isH ? '#F2D58A' : 'rgba(0,0,0,0.08)'}`,
        display: 'flex', alignItems: 'center', justifyContent: 'center', ...style,
      }}
    >
      <svg width={size * 0.72} height={size * 0.72} viewBox="0 0 100 100">
        <rect x={34} y={18} width={32} height={6} rx={3} fill={acc} />
        <rect x={6} y={30} width={88} height={56} rx={28} fill="#1E1E1E" />
        <rect x={13} y={37} width={74} height={42} rx={21} fill="#F1F0EC" />
        <rect x={20} y={45} width={60} height={26} rx={13} fill="#161616" />
        <rect x={37} y={51} width={6} height={14} rx={3} fill="#fff" />
        <rect x={57} y={51} width={6} height={14} rx={3} fill="#fff" />
      </svg>
    </div>
  );
};

export const HMark: React.FC<{ size: number; color?: string; assemble?: number }> = ({
  size,
  color = C.ink,
  assemble = 1,
}) => {
  const k = 1 - assemble;
  return (
    <svg width={size} height={size} viewBox="24 20 52 60" style={{ overflow: 'visible', display: 'block' }}>
      <g fill={color}>
        <polygon points="30,32 46,24 45,46 29,50" transform={`translate(${-6 * k},${-14 * k})`} />
        <polygon points="29,53 45,49 44,70 27,76" transform={`translate(${-6 * k},${14 * k})`} />
        <polygon points="55,32 71,24 70,42 54,46" transform={`translate(${6 * k},${-14 * k})`} />
        <polygon points="54,49 70,45 69,70 52,76" transform={`translate(${6 * k},${14 * k})`} />
        <polygon points="44.6,47.2 54.6,44.6 54.6,47.6 44.6,50.2" opacity={assemble} />
      </g>
    </svg>
  );
};

/** A line that rises out of an invisible mask. */
export const MaskLine: React.FC<{
  at: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
  dur?: number;
  out?: number;
}> = ({ at, children, style, dur = 16, out }) => {
  const f = useF();
  const p = ease(f, at, dur);
  const o = out !== undefined ? ease(f, out, 10, 0, 1, EASE_IN) : 0;
  return (
    <div style={{ overflow: 'hidden', paddingBottom: '0.14em', marginBottom: '-0.14em', ...style }}>
      <div
        style={{
          transform: `translateY(${(1 - p) * 110 - o * 110}%)`,
          opacity: interpolate(p, [0, 0.3, 1], [0, 1, 1]) * (1 - o),
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** Per-word blur-in, Apple keynote style. */
export const WordsIn: React.FC<{ text: string; at: number; stagger?: number; style?: React.CSSProperties; italicFrom?: number }> = ({
  text,
  at,
  stagger = 3,
  style,
  italicFrom,
}) => {
  const f = useF();
  const words = text.split(' ');
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '0.26em', ...style }}>
      {words.map((w, i) => {
        const p = ease(f, at + i * stagger, 14);
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: p,
              filter: `blur(${(1 - p) * 14}px)`,
              transform: `translateY(${(1 - p) * 30}px)`,
              fontStyle: italicFrom !== undefined && i >= italicFrom ? 'italic' : undefined,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
};

/** Lift + blur + fade out used between scenes. */
export const exitStyle = (f: number, start: number, dur = 8, dy = -80, scaleUp = 0.05): React.CSSProperties => {
  const p = ease(f, start, dur, 0, 1, EASE_IN);
  return {
    opacity: 1 - p,
    transform: `translateY(${p * dy}px) scale(${1 + p * scaleUp})`,
    filter: p > 0 ? `blur(${p * 14}px)` : undefined,
  };
};

/** Film grain: a static noise tile jittered every 2 frames (deterministic). */
export const Grain: React.FC<{ opacity?: number }> = ({ opacity = 0.07 }) => {
  const f = useF();
  const seed = Math.floor(f / 2);
  const x = Math.floor(random(`gx${seed}`) * 512);
  const y = Math.floor(random(`gy${seed}`) * 512);
  return (
    <AbsoluteFill
      style={{
        pointerEvents: 'none',
        opacity,
        mixBlendMode: 'overlay',
        backgroundImage: `url(${staticFile('shots/grain.png')})`,
        backgroundPosition: `${x}px ${y}px`,
      }}
    />
  );
};

/* ── Audio ── */
export type Sfx = { at: number; src: string; vol: number; trim?: number; dur?: number };
const OFFSET = 1; // AAC priming compensation (~1 frame)
/** Every legacy cue name → custom synthesized sound (public/sfx2) + gain + its peak time (s). */
export const SFX_MAP: Record<string, { f: string; g: number; peak: number; ignoreTrim?: boolean }> = {
  'switch-click-quick': { f: 'syn-click', g: 1.0, peak: 0 },
  'click-camera': { f: 'syn-click', g: 1.0, peak: 0 },
  'switch-tap': { f: 'syn-tap', g: 0.9, peak: 0 },
  pop: { f: 'syn-pop', g: 0.9, peak: 0 },
  'clock-tick-single': { f: 'syn-key', g: 1.2, peak: 0 },
  keyboard: { f: 'syn-typing', g: 1.4, peak: 0 },
  'swoosh-quick': { f: 'syn-whoosh-s', g: 0.9, peak: 0.27 },
  'sweep-short': { f: 'syn-whoosh-s', g: 0.6, peak: 0.27 },
  'sweep-fast-small': { f: 'syn-whoosh-s', g: 0.7, peak: 0.27 },
  'wind-swoosh-short': { f: 'syn-whoosh-s', g: 0.8, peak: 0.27 },
  'transition-snap': { f: 'syn-whoosh-s', g: 0.9, peak: 0.27 },
  'paper-slide': { f: 'syn-whoosh-s', g: 0.5, peak: 0.27 },
  'glass-plate-slide': { f: 'syn-whoosh-s', g: 0.35, peak: 0.27 },
  'zoom-air-fast': { f: 'syn-whoosh-m', g: 1.0, peak: 0.48 },
  'whoosh-fast': { f: 'syn-whoosh-m', g: 0.9, peak: 0.48 },
  'transition-soft': { f: 'syn-whoosh-m', g: 0.7, peak: 0.48 },
  'air-woosh-quick': { f: 'syn-whoosh-m', g: 0.9, peak: 0.48 },
  'air-woosh-deep': { f: 'syn-whoosh-l', g: 1.0, peak: 0.72 },
  'whoosh-big': { f: 'syn-whoosh-l', g: 0.9, peak: 0.72 },
  'whoosh-swirl': { f: 'syn-whoosh-l', g: 0.8, peak: 0.72 },
  'bass-hit-short': { f: 'syn-thump', g: 1.0, peak: 0 },
  'impact-zoom-quick': { f: 'syn-thump', g: 0.9, peak: 0 },
  'impact-cine-big': { f: 'syn-thump', g: 1.2, peak: 0 },
  'hit-fast-exciting': { f: 'syn-thump', g: 0.9, peak: 0 },
  'riser-cine': { f: 'syn-riser', g: 1.0, peak: 2.0, ignoreTrim: true },
  'sparkle-touch': { f: 'syn-shimmer', g: 0.9, peak: 0 },
  'shimmer-sparkle-sweep': { f: 'syn-shimmer', g: 0.8, peak: 0 },
  'light-aura': { f: 'syn-shimmer', g: 1.0, peak: 0 },
  'light-transition-magic': { f: 'syn-shimmer', g: 0.8, peak: 0, ignoreTrim: true },
};
export const SfxTrack: React.FC<{ list: Sfx[] }> = ({ list }) => (
  <>
    {list.map((s, i) => {
      const m = SFX_MAP[s.src];
      const src = s.src.startsWith('x-') || s.src.startsWith('a-') || s.src.startsWith('f-') || s.src.startsWith('p-') ? `sfx3/${s.src}.wav` : m ? `sfx2/${m.f}.wav` : `sfx/${s.src}.mp3`;
      const trim = m?.ignoreTrim ? undefined : m ? undefined : s.trim;
      return (
        <S key={i} from={Math.max(0, s.at - OFFSET)} durationInFrames={s.dur ?? 60} name={`sfx ${m?.f ?? s.src}`}>
          <Audio src={staticFile(src)} volume={Math.min(1, s.vol * (m?.g ?? 1) * 1.3)} trimBefore={trim} />
        </S>
      );
    })}
  </>
);

import LINES from '../../public/vo/lines.json';
type Line = { file: string; text: string; frames: number };
const VO = LINES as Record<string, Line[]>;

/** Narration: [startFrame, lineIndex] pairs for one reel (lines from public/vo/lines.json). */
export const voIntervals = (reel: string, cues: [number, number][]) =>
  cues.map(([at, i]) => [at, at + VO[reel][i].frames] as [number, number]);

export const Voice: React.FC<{ reel: string; cues: [number, number][]; vol?: number }> = ({ reel, cues, vol = 1 }) => (
  <>
    {cues.map(([at, i]) => (
      <S key={i} from={at} durationInFrames={VO[reel][i].frames + 4} name={`vo: ${VO[reel][i].text}`}>
        <Audio src={staticFile('vo/' + VO[reel][i].file)} volume={vol} />
      </S>
    ))}
  </>
);

/**
 * Music bed, starting `startSec` into the track, ducked under narration.
 */
export const Music: React.FC<{ src?: string; startSec?: number; total: number; vol?: number; duck?: [number, number][]; duckAmt?: number }> = ({
  src,
  startSec = 25,
  total,
  vol = 0.6,
  duck = [],
  duckAmt = 0.55,
}) =>
  src ? (
    <Audio
      src={staticFile(src)}
      trimBefore={Math.round(startSec * FPS * K)}
      volume={(f0) => {
        const f = f0 / K;
        const env = interpolate(f, [0, 6, total - 30, total], [0, vol, vol, 0], clamp);
        // smooth duck: 6-frame ramps around every spoken line
        let d = 0;
        for (const [a, b] of duck) d = Math.max(d, Math.min(interpolate(f, [a - 6, a], [0, 1], clamp), interpolate(f, [b, b + 8], [1, 0], clamp)));
        return env * (1 - duckAmt * d);
      }}
    />
  ) : null;

export type ReelProps = { music?: string; musicStart?: number };
