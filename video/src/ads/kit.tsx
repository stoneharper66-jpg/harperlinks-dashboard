import React from 'react';
import { AbsoluteFill, interpolate, interpolateColors } from 'remotion';
import { CharRise } from '../reels/apple';
import { C, SANS, clamp, ease, useF } from '../reels/shared';

/** Snappy bounce: fast overshoot, settles within ~1 duration. */
export const bounce = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-7 * t) * Math.cos(10.5 * t));
export const snap = (f: number, at: number, d = 9) => bounce((f - at) / d);

export type MK = { f: number; x: number; y: number; w: number; h: number; r: number; bg?: string; o?: number };
/** state of a morphing shape at time f: each key morphs from the previous state with a snappy bounce */
export const morphState = (keys: MK[], f: number, d = 11) => {
  let cur = { ...keys[0], bg: keys[0].bg ?? '#FFFEFC', o: keys[0].o ?? 1 };
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    const p = bounce((f - k.f) / d);
    const pc = Math.min(1, Math.max(0, (f - k.f) / (d * 0.6)));
    const L = (a: number, b: number) => a + (b - a) * p;
    cur = {
      f: k.f,
      x: L(cur.x, k.x),
      y: L(cur.y, k.y),
      w: Math.max(0, L(cur.w, k.w)),
      h: Math.max(0, L(cur.h, k.h)),
      r: Math.max(0, L(cur.r, k.r)),
      bg: interpolateColors(pc, [0, 1], [cur.bg, k.bg ?? cur.bg]),
      o: cur.o + ((k.o ?? cur.o) - cur.o) * pc,
    };
  }
  return cur;
};

export const MorphBox: React.FC<{ keys: MK[]; d?: number; shadow?: boolean; children?: (f: number) => React.ReactNode }> = ({ keys, d = 11, shadow = true, children }) => {
  const f = useF();
  const s = morphState(keys, f, d);
  if (s.o <= 0.001) return null;
  return (
    <div
      style={{
        position: 'absolute',
        left: s.x - s.w / 2,
        top: s.y - s.h / 2,
        width: s.w,
        height: s.h,
        borderRadius: s.r,
        background: s.bg,
        opacity: s.o,
        overflow: 'hidden',
        boxShadow: shadow ? '0 40px 90px -30px rgba(26,26,26,0.28), 0 0 0 1px rgba(0,0,0,0.04)' : undefined,
      }}
    >
      {children?.(f)}
    </div>
  );
};

/** content layer that pops in/out snappily inside a morph state window */
export const Phase: React.FC<{ from: number; to: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ from, to, children, style }) => {
  const f = useF();
  const i = ease(f, from, 6);
  const o = ease(f, to - 4, 4);
  if (f < from - 1 || f > to + 1) return null;
  return <AbsoluteFill style={{ opacity: i * (1 - o), transform: `scale(${0.96 + 0.04 * i})`, ...style }}>{children}</AbsoluteFill>;
};

/** Title that snaps in (fast char rise) and snaps out. */
export const Title: React.FC<{ at: number; out?: number; text: string; top: number; size?: number; color?: string; italicSerif?: boolean; serif?: boolean }> = ({
  at,
  out,
  text,
  top,
  size = 96,
  color = C.ink,
  serif,
}) => {
  const f = useF();
  if (f < at - 1 || (out !== undefined && f > out + 8)) return null;
  return (
    <div style={{ position: 'absolute', top, width: '100%', textAlign: 'center', fontFamily: serif ? '"EB Garamond", serif' : SANS, fontWeight: serif ? 500 : 700, letterSpacing: serif ? '-0.02em' : '-0.04em', fontSize: size, color, lineHeight: 1.02 }}>
      <CharRise text={text} at={at} out={out} stagger={0.35} dur={8} />
    </div>
  );
};

export const lerp = (f: number, a: number, b: number, from: number, to: number) => interpolate(f, [a, b], [from, to], clamp);
