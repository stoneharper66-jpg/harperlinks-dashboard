import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { C, EASE, EASE_IN, EASE_IO, FPS, SANS, SFX_MAP, clamp, ease , useF, S } from './shared';

/* ───────── Apple-style motion primitives ───────── */

/** Per-character rise: blur → sharp, tracking tightens as it settles. */
export const CharRise: React.FC<{
  text: string;
  at: number;
  style?: React.CSSProperties;
  stagger?: number;
  dur?: number;
  out?: number;
}> = ({ text, at, style, stagger = 0.55, dur = 11, out }) => {
  const f = useF();
  const o = out !== undefined ? ease(f, out, 10, 0, 1, EASE_IN) : 0;
  const track = interpolate(f, [at, at + dur + text.length * stagger], [0.08, 0], { ...clamp, easing: EASE });
  return (
    <div style={{ whiteSpace: 'pre-wrap', letterSpacing: `${track - 0.02}em`, opacity: 1 - o, filter: o ? `blur(${o * 16}px)` : undefined, transform: `translateY(${-o * 40}px)`, ...style }}>
      {text.split('').map((ch, i) => {
        const p = ease(f, at + i * stagger, dur);
        return (
          <span
            key={i}
            style={{
              display: 'inline-block',
              opacity: p,
              transform: `translateY(${(1 - p) * 0.45}em) scale(${1.08 - 0.08 * p})`,
              filter: p < 1 ? `blur(${(1 - p) * 12}px)` : undefined,
            }}
          >
            {ch === ' ' ? ' ' : ch}
          </span>
        );
      })}
    </div>
  );
};

/** Big-to-settled zoom title (Apple keynote "slam" but soft). */
export const ZoomTitle: React.FC<{ at: number; children: React.ReactNode; style?: React.CSSProperties; out?: number; from?: number }> = ({
  at,
  children,
  style,
  out,
  from = 1.6,
}) => {
  const f = useF();
  const p = ease(f, at, 12);
  const o = out !== undefined ? ease(f, out, 9, 0, 1, EASE_IN) : 0;
  return (
    <div
      style={{
        opacity: p * (1 - o),
        transform: `scale(${from - (from - 1) * p + o * 0.4})`,
        filter: p < 1 || o ? `blur(${(1 - p) * 24 + o * 18}px)` : undefined,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/**
 * Real directional motion blur: blurs along the velocity of an element
 * (position functions are evaluated at f and f-1).
 */
export const Moving: React.FC<{
  id: string;
  x?: (f: number) => number;
  y?: (f: number) => number;
  s?: (f: number) => number;
  r?: (f: number) => number;
  o?: (f: number) => number;
  k?: number;
  style?: React.CSSProperties;
  children: React.ReactNode;
}> = ({ id, x = () => 0, y = () => 0, s = () => 1, r = () => 0, o = () => 1, k = 0.35, style, children }) => {
  const f = useF();
  const vx = Math.abs(x(f) - x(f - 1)) * k;
  const vy = Math.abs(y(f) - y(f - 1)) * k + Math.abs(s(f) - s(f - 1)) * 300 * k;
  const blur = vx > 0.05 || vy > 0.05;
  return (
    <div
      style={{
        position: 'absolute',
        transform: `translate(${x(f)}px, ${y(f)}px) scale(${s(f)}) rotate(${r(f)}deg)`,
        opacity: o(f),
        filter: blur ? `url(#${id})` : undefined,
        ...style,
      }}
    >
      {blur && (
        <svg width={0} height={0} style={{ position: 'absolute' }}>
          <filter id={id} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={`${Math.min(vx, 40)} ${Math.min(vy, 40)}`} />
          </filter>
        </svg>
      )}
      {children}
    </div>
  );
};

/* ───────── Devices ───────── */

/** iPhone-style device (titanium frame, Dynamic Island) showing a scrolled screenshot. */
export const IPhone: React.FC<{
  width?: number;
  src?: string; // screenshot (1179px wide)
  scroll?: number; // px in screenshot space (1179 wide)
  children?: React.ReactNode; // custom screen content instead of src
  dark?: boolean;
}> = ({ width = 560, src, scroll = 0, children, dark }) => {
  const bez = width * 0.034;
  const sw = width - bez * 2;
  const sh = sw / 0.4613;
  const scale = sw / 1179;
  return (
    <div
      style={{
        width,
        height: sh + bez * 2,
        borderRadius: width * 0.165,
        padding: bez,
        boxSizing: 'border-box',
        background: dark ? 'linear-gradient(145deg,#3b3a38,#141414 40%,#2a2928)' : 'linear-gradient(145deg,#d9d6cf,#8d8a84 30%,#cfccc4 60%,#77746e)',
        boxShadow: '0 80px 140px -40px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,255,255,0.25)',
        position: 'relative',
      }}
    >
      <div style={{ width: sw, height: sh, borderRadius: width * 0.135, overflow: 'hidden', background: '#000', position: 'relative' }}>
        {src ? (
          <Img src={staticFile('shots/hi/' + src)} style={{ width: sw, display: 'block', transform: `translateY(${-scroll * scale}px)` }} />
        ) : (
          children
        )}
        <div style={{ position: 'absolute', top: sw * 0.028, left: '50%', width: sw * 0.3, height: sw * 0.085, marginLeft: -sw * 0.15, borderRadius: 999, background: '#000' }} />
      </div>
    </div>
  );
};

/** MacBook-style laptop showing a scrolled desktop screenshot (2880px wide). */
export const MacBook: React.FC<{ width?: number; src: string; scroll?: number; children?: React.ReactNode }> = ({ width = 980, src, scroll = 0, children }) => {
  const sw = width * 0.9;
  const sh = sw / 1.6;
  const scale = sw / 2880;
  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ width: sw + 28, padding: 14, paddingBottom: 26, borderRadius: '30px 30px 8px 8px', background: '#141414', boxShadow: 'inset 0 0 0 2px #3a3a3a' }}>
        <div style={{ width: sw, height: sh, overflow: 'hidden', borderRadius: 6, background: '#fff', position: 'relative' }}>
          <Img src={staticFile('shots/hi/' + src)} style={{ width: sw, display: 'block', transform: `translateY(${-scroll * scale}px)` }} />
          {children}
        </div>
      </div>
      <div style={{ width, height: 30, borderRadius: '0 0 26px 26px', background: 'linear-gradient(#dcd9d2,#a9a59e)', boxShadow: '0 50px 80px -20px rgba(0,0,0,0.4)', position: 'relative' }}>
        <div style={{ position: 'absolute', left: '50%', top: 0, width: 160, height: 10, marginLeft: -80, borderRadius: '0 0 10px 10px', background: '#9c988f' }} />
      </div>
    </div>
  );
};

/** iOS-style notification banner. */
export const Notif: React.FC<{ title: string; body: string; time?: string; dark?: boolean; width?: number }> = ({ title, body, time = 'now', dark = true, width = 900 }) => (
  <div
    style={{
      width,
      boxSizing: 'border-box',
      display: 'flex',
      gap: 26,
      alignItems: 'center',
      padding: '26px 30px',
      borderRadius: 44,
      background: dark ? 'rgba(48,48,46,0.82)' : 'rgba(255,255,255,0.85)',
      backdropFilter: 'blur(30px)',
      color: dark ? '#F4F2EC' : C.ink,
      boxShadow: '0 30px 60px -20px rgba(0,0,0,0.6)',
      fontFamily: SANS,
    }}
  >
    <div style={{ width: 84, height: 84, borderRadius: 22, background: '#30D158', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <svg width={48} height={48} viewBox="0 0 24 24">
        <path d="M12 3C6.5 3 2 6.8 2 11.5c0 2.6 1.4 4.9 3.6 6.5L5 22l4.3-2.4c.9.2 1.8.3 2.7.3 5.5 0 10-3.8 10-8.5S17.5 3 12 3z" fill="#fff" />
      </svg>
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: 36 }}>
        <span>{title}</span>
        <span style={{ fontWeight: 500, fontSize: 28, opacity: 0.6 }}>{time}</span>
      </div>
      <div style={{ fontWeight: 500, fontSize: 34, opacity: 0.85, marginTop: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{body}</div>
    </div>
  </div>
);

/** Soft animated "mesh" background. */
export const Aurora: React.FC<{ base: string; blobs: { c: string; x: number; y: number; r: number }[]; speed?: number }> = ({ base, blobs, speed = 1 }) => {
  const f = useF() * speed;
  return (
    <AbsoluteFill style={{ background: base, overflow: 'hidden' }}>
      {blobs.map((b, i) => (
        <div
          key={i}
          style={{
            position: 'absolute',
            left: b.x + Math.sin(f / 60 + i * 2) * 80 - b.r,
            top: b.y + Math.cos(f / 70 + i) * 80 - b.r,
            width: b.r * 2,
            height: b.r * 2,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${b.c} 0%, rgba(0,0,0,0) 65%)`,
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

/** Single sheen sweep, clipped by the parent's overflow. */
export const Sheen: React.FC<{ at: number; dur?: number; strength?: number }> = ({ at, dur = 24, strength = 0.45 }) => {
  const f = useF();
  const p = ease(f, at, dur, -0.3, 1.3);
  if (f < at || f > at + dur) return null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        background: `linear-gradient(110deg, rgba(255,255,255,0) ${p * 100 - 14}%, rgba(255,255,255,${strength}) ${p * 100}%, rgba(255,255,255,0) ${p * 100 + 14}%)`,
      }}
    />
  );
};

/* ───────── Voice + sfx helpers ───────── */
import VO2 from '../../public/vo/vo2.json';
type Chunk = { text: string; start: number; dur: number; onsets: number[] };
export const VO = VO2 as Record<string, { file: string; total: number; chunks: Chunk[] }>;
/** frame at which chunk i (optionally + seconds) is spoken */
export const vf = (reel: string, i: number, plus = 0, offset = 0) => Math.round((VO[reel].chunks[i].start + plus) * FPS) + offset;
export const voEnd = (reel: string, offset = 6) => Math.round(VO[reel].total * FPS) + offset;

export const Narration: React.FC<{ reel: string; offset?: number; vol?: number }> = ({ reel, offset = 6, vol = 1 }) => (
  <S from={offset} name="voiceover">
    <Audio src={staticFile('vo/' + VO[reel].file)} volume={vol} />
  </S>
);

/** seconds from file start to its loudest moment — so the peak lands on the cue frame */
const PEAK: Record<string, number> = {
  'zoom-air-fast': 0.48,
  'swoosh-slow': 2.15,
  'air-woosh-deep': 0.49,
  'light-transition-magic': 2.65,
  'bass-hit-short': 0.09,
  'glass-plate-slide': 0.21,
};
export type Cue = { at: number; src: string; vol: number; dur?: number; trim?: number };
/** Shift a cue so the sample's peak lands exactly on `at`. */
export const hit = (at: number, src: string, vol: number, dur?: number): Cue => ({ at: at - Math.round((SFX_MAP[src]?.peak ?? PEAK[src] ?? 0) * FPS), src, vol, dur });

export const _e = EASE;


/* ───────── Cursor & touch (Apple-ad style interaction) ───────── */
export type CursorKey = { f: number; x: number; y: number; click?: boolean };
/** macOS pointer gliding along eased keyframes; clicks press + ripple. */
export const Cursor: React.FC<{ keys: CursorKey[]; show?: [number, number]; ripple?: string; bold?: boolean }> = ({ keys, show, ripple = 'rgba(26,26,26,0.25)', bold }) => {
  const f = useF();
  const fs = keys.map((k) => k.f);
  const x = interpolate(f, fs, keys.map((k) => k.x), { ...clamp, easing: EASE_IO });
  const y = interpolate(f, fs, keys.map((k) => k.y), { ...clamp, easing: EASE_IO });
  const [a, b] = show ?? [keys[0].f, keys[keys.length - 1].f + 14];
  const op = ease(f, a, 6) * (1 - ease(f, b - 6, 6));
  let press = 0;
  const ripples: React.ReactNode[] = [];
  keys.forEach((k, i) => {
    if (!k.click) return;
    const d = f - k.f;
    if (d >= -3 && d < 6) press = Math.max(press, d < 0 ? (d + 3) / 3 : 1 - d / 6);
    if (d >= 0 && d < 18) {
      const p = d / 18;
      ripples.push(<div key={i} style={{ position: 'absolute', left: k.x - 60 * (0.3 + p), top: k.y - 60 * (0.3 + p), width: 120 * (0.3 + p), height: 120 * (0.3 + p), borderRadius: '50%', border: `4px solid ${ripple}`, opacity: 1 - p }} />);
    }
  });
  if (op <= 0) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none', zIndex: 50 }}>
      {ripples}
      {bold ? (
        <svg width={120} height={120} viewBox="0 0 24 24" style={{ position: 'absolute', left: x - 10, top: y - 6, opacity: op, transform: `scale(${1 - 0.14 * press})`, transformOrigin: '10px 6px', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.3))' }}>
          <path d="M3.5 2.5 L20.5 9.5 L12.6 12.6 L9.5 20.5 Z" fill="#111" stroke="#fff" strokeWidth={1.6} strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width={64} height={64} viewBox="0 0 24 24" style={{ position: 'absolute', left: x - 6, top: y - 3, opacity: op, transform: `scale(${1 - 0.14 * press})`, transformOrigin: '6px 3px', filter: 'drop-shadow(0 6px 8px rgba(0,0,0,0.28))' }}>
          <path d="M4 2 L4 20 L9 15 L12.5 22 L15.5 20.5 L12 13.8 L19 13.8 Z" fill="#fff" stroke="#1A1A1A" strokeWidth={1.5} strokeLinejoin="round" />
        </svg>
      )}
    </AbsoluteFill>
  );
};

/** iPhone-style touch: a soft disc that presses, optionally drags, then lifts. */
export const Touch: React.FC<{ at: number; x: number; y: number; toX?: number; toY?: number; dur?: number }> = ({ at, x, y, toX, toY, dur = 10 }) => {
  const f = useF();
  const d = f - at;
  if (d < -4 || d > dur + 10) return null;
  const down = ease(f, at - 4, 4);
  const up = ease(f, at + dur, 8);
  const m = ease(f, at + 2, dur - 2, 0, 1, EASE_IO);
  const cx = x + ((toX ?? x) - x) * m;
  const cy = y + ((toY ?? y) - y) * m;
  const r = 46 * (1.25 - 0.25 * down) * (1 + up * 0.6);
  return (
    <div style={{ position: 'absolute', left: cx - r, top: cy - r, width: r * 2, height: r * 2, borderRadius: '50%', background: 'rgba(255,255,255,0.55)', border: '3px solid rgba(26,26,26,0.25)', boxShadow: '0 8px 24px rgba(0,0,0,0.2)', opacity: down * (1 - up), zIndex: 50, pointerEvents: 'none' }} />
  );
};

/* ───────── Morph bridge: a shape that morphs (with bounce) into the next hero element ───────── */
export type Box = { x: number; y: number; w: number; h: number; r: number };
export const Morph: React.FC<{ at: number; from: Box; to: Box; color?: string; dur?: number; hold?: number }> = ({ at, from, to, color = '#FFFEFC', dur = 16, hold = 4 }) => {
  const f = useF();
  if (f < at - 1 || f > at + dur + hold + 10) return null;
  // bounce expression: damped overshoot toward 1
  const tt = Math.max(0, f - at) / dur;
  const p = tt >= 1 ? 1 : 1 - Math.exp(-6 * tt) * Math.cos(9 * tt);
  const L = (a: number, b: number) => a + (b - a) * p;
  const w = L(from.w, to.w), h = L(from.h, to.h), x = L(from.x, to.x), y = L(from.y, to.y), r = L(from.r, to.r);
  const fade = ease(f, at + dur * 0.55 + hold, 9);
  return (
    <div style={{ position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: r, background: color, boxShadow: '0 50px 100px -30px rgba(26,26,26,0.3)', opacity: ease(f, at - 1, 3) * (1 - fade), zIndex: 40, pointerEvents: 'none' }} />
  );
};
export const DOT = (x = 540, y = 960, s = 90): Box => ({ x, y, w: s, h: s, r: s / 2 });
