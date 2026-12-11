import React from 'react';
import { AbsoluteFill } from 'remotion';
import { Cue, Cursor } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, HMark, ease, useF } from '../reels/shared';
import { snap } from './kit';

/* Shared launch ending: "Coming soon" → Founding 10 (50% off for life) → next 30 (30% off for life) → join the waitlist.
   e1/e2/e3 are the scene frames (30fps units) of the three voice lines; total is the end frame. Sits on the brand-blue backdrop. */
const BLUE = '#3878E8';
const PURPLE = '#8056E8';
const WHITE = '#FFFFFF';
const INK = '#1D1D1F';
const MUTED = '#6E6E73';
const SF = '"Inter", -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif';

export type LaunchTimes = { e1: number; e2: number; e3: number; total: number };
export const launchClick = (L: LaunchTimes) => L.total - 42;

const Dots: React.FC<{ n: number; at: number; size: number; perRow: number; gap: number }> = ({ n, at, size, perRow, gap }) => {
  const f = useF();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${perRow}, ${size}px)`, gap, justifyContent: 'space-between' }}>
      {Array.from({ length: n }).map((_, i) => {
        const s = snap(f, at + i * (n > 12 ? 0.6 : 1.6), 8);
        return <div key={i} style={{ width: size, height: size, borderRadius: size / 2, background: `linear-gradient(135deg, ${BLUE}, ${PURPLE})`, transform: `scale(${Math.max(0, s)})`, boxShadow: `0 4px 10px -4px ${BLUE}` }} />;
      })}
    </div>
  );
};

const Offer: React.FC<{ tag: string; right: string; pct: string; at: number; n: number; small?: boolean; style: React.CSSProperties }> = ({ tag, right, pct, at, n, small, style }) => {
  const f = useF();
  const p = snap(f, at, 12);
  const pctIn = ease(f, at + 4, 10, 0, 1, EASE);
  return (
    <div
      style={{
        position: 'absolute',
        left: 90,
        width: 900,
        borderRadius: 48,
        background: 'rgba(255,255,255,0.97)',
        boxShadow: '0 40px 80px -30px rgba(8,11,24,0.45), 0 10px 24px -14px rgba(8,11,24,0.25)',
        padding: '38px 46px 44px',
        fontFamily: SF,
        opacity: Math.min(1, Math.max(0, p) * 1.6),
        transform: `translateY(${(1 - Math.min(1, p)) * 160}px) scale(${0.92 + 0.08 * Math.min(1.04, p)})`,
        ...style,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ padding: '10px 22px', borderRadius: 999, background: `${BLUE}14`, color: BLUE, fontSize: 28, fontWeight: 600, letterSpacing: '-0.01em' }}>{tag}</span>
        <span style={{ fontSize: 28, color: MUTED, fontWeight: 500 }}>{right}</span>
      </div>
      <div style={{ overflow: 'hidden', marginTop: 14 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 22, transform: `translateY(${(1 - pctIn) * 100}%)` }}>
          <span style={{ fontSize: 132, fontWeight: 700, letterSpacing: '-0.05em', lineHeight: 1.02, backgroundImage: `linear-gradient(90deg, ${BLUE}, ${PURPLE})`, WebkitBackgroundClip: 'text', color: 'transparent' }}>{pct}</span>
          <span style={{ fontSize: 52, fontWeight: 600, letterSpacing: '-0.03em', color: INK }}>off for life</span>
        </div>
      </div>
      <div style={{ marginTop: 22 }}>
        <Dots n={n} at={at + 8} size={small ? 30 : 58} perRow={small ? 15 : 10} gap={small ? 16 : 20} />
      </div>
    </div>
  );
};

export const LaunchEnd: React.FC<{ L: LaunchTimes }> = ({ L }) => {
  const f = useF();
  if (f < L.e1 - 2) return null;
  const t = f - L.e1;
  const logo = ease(t, 4, 12, 0, 1, EASE);
  const soon = ease(t, 10, 12, 0, 1, EASE);
  const up = ease(f, L.e2 - 6, 14, 0, 1, EASE_IO); // hero lockup → compact header
  const pill = ease(f, L.e3 + 24, 10, 0, 1, EASE);
  const click = launchClick(L);
  const press = Math.max(0, 1 - Math.abs(f - click) / 4);
  const done = ease(f, click + 1, 9, 0, 1, EASE_IO);
  const tick = ease(f, click + 6, 7, 0, 1, EASE_IO);
  const url = ease(f, L.e3 + 34, 10);
  const pw = 600 + (720 - 600) * done;
  const lerp = (a: number, b: number) => a + (b - a) * up;
  return (
    <AbsoluteFill>
      {/* soft rings */}
      {[0, 1, 2, 3].map((k) => {
        const r = 260 + k * 170 + ((t * 2.2) % 170);
        return <div key={k} style={{ position: 'absolute', left: 540 - r, top: 900 - r, width: r * 2, height: r * 2, borderRadius: '50%', border: '1.5px solid rgba(255,255,255,0.14)', opacity: (1 - ((t * 2.2) % 170) / 170 / (k + 1)) * ease(t, k * 3, 10) * (1 - up * 0.6) }} />;
      })}
      {/* lockup */}
      <div style={{ position: 'absolute', top: lerp(640, 190), width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 26, opacity: logo, transform: `scale(${(0.94 + 0.06 * logo) * lerp(1, 0.62)})` }}>
        <HMark size={120} color={WHITE} />
        <span style={{ fontFamily: SF, fontWeight: 600, fontSize: 104, letterSpacing: '-0.04em', color: WHITE }}>HarperLinks</span>
      </div>
      <div style={{ position: 'absolute', top: lerp(800, 320), width: '100%', textAlign: 'center', overflow: 'hidden' }}>
        <div style={{ fontFamily: SF, fontWeight: 600, fontSize: lerp(132, 76), letterSpacing: '-0.045em', color: WHITE, lineHeight: 1.05, transform: `translateY(${(1 - soon) * 100}%)` }}>Coming soon.</div>
      </div>
      {/* offers */}
      {f >= L.e2 - 2 && <Offer tag="Founding 10" right="First 10 users" pct="50%" n={10} at={L.e2} style={{ top: 470 }} />}
      {f >= L.e3 - 2 && <Offer tag="Waitlist · Next 30" right="30 more spots" pct="30%" n={30} small at={L.e3} style={{ top: 900 }} />}
      <div style={{ position: 'absolute', top: 1300, width: '100%', textAlign: 'center', fontFamily: SF, fontSize: 36, fontWeight: 500, color: 'rgba(255,255,255,0.78)', opacity: ease(f, L.e3 + 16, 10) }}>Then regular pricing.</div>
      {/* waitlist */}
      <div style={{ position: 'absolute', top: 1400, width: '100%', display: 'flex', justifyContent: 'center', opacity: pill }}>
        <div style={{ width: pw, height: 124, borderRadius: 62, background: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, transform: `translateY(${(1 - pill) * 24}px) scale(${1 - 0.05 * press})`, boxShadow: '0 24px 60px -20px rgba(8,11,24,0.5)', fontFamily: SF, fontWeight: 600, fontSize: 46, letterSpacing: '-0.02em', color: BLUE, whiteSpace: 'nowrap' }}>
          {done > 0.5 && (
            <svg width={46} height={46} viewBox="0 0 24 24" fill="none" stroke={BLUE} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5 10 17.5 19 7" strokeDasharray={22} strokeDashoffset={22 * (1 - tick)} />
            </svg>
          )}
          <span style={{ opacity: done > 0.5 ? Math.min(1, (done - 0.5) * 3) : 1 - done * 2 }}>{done > 0.5 ? "You're on the list" : 'Join the waitlist'}</span>
        </div>
      </div>
      <div style={{ position: 'absolute', top: 1560, width: '100%', textAlign: 'center', fontFamily: SF, fontWeight: 500, fontSize: 42, color: 'rgba(255,255,255,0.9)', opacity: url, transform: `translateY(${(1 - url) * 16}px)` }}>harperlinks.com</div>
      <Cursor keys={[{ f: click - 16, x: 930, y: 1700 }, { f: click, x: 600, y: 1470, click: true }, { f: click + 16, x: 900, y: 1740 }]} ripple="rgba(255,255,255,0.6)" bold />
    </AbsoluteFill>
  );
};

export const launchSfx = (L: LaunchTimes): Cue[] => [
  { at: L.e1 + 4, src: 'a-shimmer', vol: 0.35, dur: 40 },
  { at: L.e2 - 6, src: 'a-swish', vol: 0.4, dur: 11 },
  { at: L.e2, src: 'a-pop2', vol: 0.35, dur: 7 },
  ...Array.from({ length: 5 }).map((_, i) => ({ at: Math.round(L.e2 + 8 + i * 3.2), src: `a-tap${i % 5}`, vol: 0.16, dur: 6 })),
  { at: L.e3 - 4, src: 'a-swish', vol: 0.38, dur: 11 },
  { at: L.e3, src: 'a-pop3', vol: 0.35, dur: 7 },
  ...Array.from({ length: 6 }).map((_, i) => ({ at: Math.round(L.e3 + 8 + i * 3), src: `a-tap${(i + 2) % 5}`, vol: 0.12, dur: 6 })),
  { at: L.e3 + 24, src: 'a-pop1', vol: 0.3, dur: 7 },
  { at: launchClick(L), src: 'a-click', vol: 0.55, dur: 3 },
  { at: launchClick(L) + 1, src: 'a-chime', vol: 0.45, dur: 40 },
];

export const _u = [EASE_IN];
