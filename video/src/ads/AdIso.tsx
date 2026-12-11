import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile } from 'remotion';
import { Cue, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';

/* HarperLinks — "Your new office" · 16:9 isometric diorama. Voice + sound design, no music. */
const R = 'iso';
const C = [0, 1, 2, 3, 4].map((i) => vf(R, i) - 1);
export const AD_ISO_TOTAL = voEnd(R) + 80;

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const INK = '#111114';
const GREY = '#6E6E73';

/* isometric projection: unit grid → screen px (before camera) */
const K = 120;
const iso = (x: number, y: number, z = 0) => ({ sx: (x - y) * 0.866 * K, sy: (x + y) * 0.5 * K - z * K });
const pts = (a: { sx: number; sy: number }[]) => a.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ');
/* a box on the floor: x,y origin, w (along x), d (along y), h height */
const Box: React.FC<{ x: number; y: number; w: number; d: number; h: number; z0?: number; top: string; left: string; right: string; o?: number }> = ({ x, y, w, d, h, z0 = 0, top, left, right, o = 1 }) => {
  const T = [iso(x, y, h), iso(x + w, y, h), iso(x + w, y + d, h), iso(x, y + d, h)];
  const L = [iso(x, y + d, h), iso(x + w, y + d, h), iso(x + w, y + d, z0), iso(x, y + d, z0)];
  const Rr = [iso(x + w, y, h), iso(x + w, y + d, h), iso(x + w, y + d, z0), iso(x + w, y, z0)];
  return (
    <g opacity={o}>
      <polygon points={pts(L)} fill={left} />
      <polygon points={pts(Rr)} fill={right} />
      <polygon points={pts(T)} fill={top} />
    </g>
  );
};

const DESKS = [
  { b: 'riley', n: 'Riley', x: 0.6, y: 0.6, task: 'Call answered', sub: 'New enquiry · 9:41', c: '#EF4444' },
  { b: 'harper', n: 'Harper', x: 3.0, y: 0.6, task: 'Booked · Sat 10am', sub: 'Added to calendar', c: BLUE },
  { b: 'flynn', n: 'Flynn', x: 5.4, y: 0.6, task: 'Lead followed up', sub: '6 drafts ready', c: '#F59E0B' },
  { b: 'sage', n: 'Sage', x: 5.4, y: 3.0, task: 'Post scheduled', sub: 'Instagram · Fri 9am', c: '#22C55E' },
  { b: 'indi', n: 'Indi', x: 3.0, y: 3.0, task: 'Website updated', sub: 'New prices live', c: '#EC4899' },
  { b: 'darcy', n: 'Darcy', x: 0.6, y: 3.0, task: 'Daily report sent', sub: '214 leads this month', c: '#8056E8' },
];
/* when each desk's task card pops (30fps frames) */
const TASK_AT = [C[1] + 4, C[1] + 26, C[2] + 4, C[2] + 30, C[3] + 4, C[3] + 30];

/* camera keys: centre point in floor units + zoom */
const CAM = [
  { f: 0, x: 3.6, y: 2.2, z: 0.78 },
  { f: C[1] - 10, x: 3.6, y: 2.2, z: 0.85 },
  { f: C[1] + 8, x: 2.4, y: 1.3, z: 1.35 },
  { f: C[2] - 6, x: 2.6, y: 1.3, z: 1.38 },
  { f: C[2] + 10, x: 6.0, y: 2.4, z: 1.35 },
  { f: C[3] - 6, x: 6.0, y: 2.6, z: 1.38 },
  { f: C[3] + 10, x: 2.4, y: 3.6, z: 1.35 },
  { f: C[4] - 8, x: 2.2, y: 3.6, z: 1.38 },
  { f: C[4] + 12, x: 3.6, y: 2.2, z: 0.8 },
];
const cam = (f: number) => {
  let a = CAM[0];
  let b = CAM[CAM.length - 1];
  for (let i = 0; i < CAM.length - 1; i++) if (f >= CAM[i].f && f < CAM[i + 1].f) { a = CAM[i]; b = CAM[i + 1]; break; }
  if (f >= CAM[CAM.length - 1].f) a = b;
  const p = a === b ? 1 : EASE_IO((f - a.f) / (b.f - a.f));
  return { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, z: a.z + (b.z - a.z) * p };
};

const Office: React.FC = () => {
  const f = useF();
  const c = cam(f);
  const ctr = iso(c.x, c.y, 0.4);
  const rise = ease(f, 0, 22, 0, 1, EASE);
  const leave = ease(f, C[4] + 30, 22, 0, 1, EASE_IO);
  return (
    <AbsoluteFill style={{ transform: `translate(${960}px, ${560}px) scale(${c.z * (1 - leave * 0.15)}) translate(${-ctr.sx}px, ${-ctr.sy}px)`, transformOrigin: '0 0', opacity: 1 - leave }}>
      <svg width={1} height={1} style={{ position: 'absolute', overflow: 'visible' }}>
        {/* platform */}
        <g transform={`translate(0 ${(1 - rise) * 120})`} opacity={rise}>
          <Box x={-0.3} y={-0.3} w={7.8} d={5.4} h={0.3} top="#FFFFFF" left="#D9DEEA" right="#C9D0E0" />
          {/* floor grid */}
          {Array.from({ length: 8 }).map((_, i) => (
            <line key={'a' + i} x1={iso(-0.3 + i * 1.1, -0.3, 0.3).sx} y1={iso(-0.3 + i * 1.1, -0.3, 0.3).sy} x2={iso(-0.3 + i * 1.1, 5.1, 0.3).sx} y2={iso(-0.3 + i * 1.1, 5.1, 0.3).sy} stroke="#EDF0F6" strokeWidth={2} />
          ))}
          {Array.from({ length: 6 }).map((_, i) => (
            <line key={'b' + i} x1={iso(-0.3, -0.3 + i * 1.08, 0.3).sx} y1={iso(-0.3, -0.3 + i * 1.08, 0.3).sy} x2={iso(7.5, -0.3 + i * 1.08, 0.3).sx} y2={iso(7.5, -0.3 + i * 1.08, 0.3).sy} stroke="#EDF0F6" strokeWidth={2} />
          ))}
        </g>
        {/* desks rise in one by one */}
        {DESKS.map((d, i) => ({ d, i })).sort((a, b) => a.d.x + a.d.y - (b.d.x + b.d.y)).map(({ d, i }) => {
          const p = ease(f, 6 + i * 4, 16, 0, 1, EASE);
          const lit = ease(f, TASK_AT[i], 10);
          return (
            <g key={d.b} transform={`translate(0 ${(1 - p) * 60})`} opacity={p}>
              <Box x={d.x} y={d.y} w={1.5} d={1.0} h={0.62} top={lit > 0.5 ? '#F7F9FF' : '#F3F4F8'} left="#DCE1EC" right="#CDD4E3" />
              {/* stand + monitor sitting on the desk top */}
              <Box x={d.x + 0.68} y={d.y + 0.2} w={0.14} d={0.1} h={0.78} z0={0.62} top="#C8CEDB" left="#B9C0CF" right="#AEB6C6" />
              <Box x={d.x + 0.3} y={d.y + 0.16} w={0.9} d={0.06} h={1.28} z0={0.76} top="#2A2D36" left="#1E2028" right="#262932" />
              <polygon points={pts([iso(d.x + 0.33, d.y + 0.22, 1.24), iso(d.x + 1.17, d.y + 0.22, 1.24), iso(d.x + 1.17, d.y + 0.22, 0.8), iso(d.x + 0.33, d.y + 0.22, 0.8)])} fill={lit > 0 ? d.c : '#3A3E4A'} opacity={0.35 + 0.65 * lit} />
              {/* a little plant / mug detail */}
              <Box x={d.x + 1.22} y={d.y + 0.55} w={0.14} d={0.14} h={0.78} z0={0.62} top="#FFFFFF" left="#E4E7EF" right="#D6DAE4" />
            </g>
          );
        })}
      </svg>
      {/* bots stand at their desks (billboarded) */}
      {DESKS.map((d, i) => {
        const p = ease(f, 10 + i * 4, 16, 0, 1, EASE);
        const pos = iso(d.x + 0.75, d.y + 1.4, 0.3);
        const hop = Math.max(0, Math.sin(((f - TASK_AT[i]) / 10) * Math.PI)) * (f > TASK_AT[i] && f < TASK_AT[i] + 10 ? 22 : 0);
        return <Img key={d.b} src={staticFile(`bots/${d.b}-${f > TASK_AT[i] ? 'happy' : 'normal'}.svg`)} style={{ position: 'absolute', left: pos.sx - 48, top: pos.sy - 96 - hop, width: 96, height: 96, opacity: p, transform: `translate3d(0, ${(1 - p) * 30}px, 0)`, filter: 'drop-shadow(0 10px 8px rgba(20,24,60,0.18))' }} />;
      })}
      {/* task cards float above each desk */}
      {DESKS.map((d, i) => {
        const p = ease(f, TASK_AT[i], 14, 0, 1, EASE);
        if (p <= 0) return null;
        const pos = iso(d.x + 0.75, d.y + 0.4, 2.0);
        const tick = ease(f, TASK_AT[i] + 8, 8, 0, 1, EASE_IO);
        const pairEnd = [C[2] - 6, C[3] - 6, C[4] - 8][Math.floor(i / 2)];
        const shrink = ease(f, pairEnd, 14, 0, 1, EASE_IO); // card → tick badge once the camera moves on
        if (shrink > 0.5) {
          const q = (shrink - 0.5) * 2;
          return (
            <div key={'t' + d.b} style={{ position: 'absolute', left: pos.sx - 28, top: pos.sy - 20, width: 56, height: 56, borderRadius: 28, background: d.c, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 10px 24px -8px ${d.c}`, transform: `scale(${0.6 + 0.4 * q})`, opacity: q }}>
              <svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5 10 17.5 19 7" /></svg>
            </div>
          );
        }
        return (
          <div key={'t' + d.b} style={{ position: 'absolute', left: pos.sx - 150, top: pos.sy - 70 - (1 - p) * 30, width: 300, opacity: p * (1 - shrink * 2), transform: `scale(${(0.85 + 0.15 * p) * (1 - shrink * 0.6)})`, fontFamily: SF }}>
            <div style={{ background: '#fff', borderRadius: 18, padding: '14px 16px', boxShadow: '0 18px 40px -16px rgba(30,40,90,0.35)', display: 'flex', alignItems: 'center', gap: 12 }}>
              <svg width={34} height={34} viewBox="0 0 40 40"><circle cx={20} cy={20} r={18} fill={d.c} /><path d="M12.5 20.5 L18 26 L28 15" fill="none" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={24} strokeDashoffset={24 * (1 - tick)} /></svg>
              <div>
                <div style={{ fontSize: 20, fontWeight: 600, color: INK }}>{d.task}</div>
                <div style={{ fontSize: 15, color: GREY }}>{d.n} · {d.sub}</div>
              </div>
            </div>
            <div style={{ width: 2, height: 26, margin: '0 auto', background: `linear-gradient(${d.c}, transparent)` }} />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/* opening title + end card */
const Words: React.FC = () => {
  const f = useF();
  const a = ease(f, 4, 16, 0, 1, EASE);
  const o = ease(f, C[1] - 12, 10, 0, 1, EASE_IN);
  return (
    <div style={{ position: 'absolute', left: 120, top: 110, fontFamily: SF, fontWeight: 800, fontSize: 84, letterSpacing: '-0.045em', color: INK, lineHeight: 1, opacity: a * (1 - o), transform: `translate3d(0, ${(1 - a) * 30}px, 0)` }}>
      Your new<br /><span style={{ color: BLUE }}>office.</span>
    </div>
  );
};
const End: React.FC = () => {
  const f = useF();
  const at = C[4] + 34;
  if (f < at) return null;
  const t = f - at;
  const p = (d: number, l = 16) => ease(t, d, l, 0, 1, EASE);
  return (
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 34, fontFamily: SF }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, opacity: p(0), transform: `translate3d(0, ${(1 - p(0)) * 24}px, 0)` }}>
        <HMarkSvg size={84} color={INK} />
        <span style={{ fontWeight: 600, fontSize: 84, letterSpacing: '-0.04em', color: INK }}>HarperLinks</span>
      </div>
      <div style={{ fontSize: 40, color: GREY, opacity: p(6) }}>Your AI team. Coming soon.</div>
      <div style={{ display: 'flex', gap: 18, opacity: p(10) }}>
        {DESKS.map((d, i) => <Img key={d.b} src={staticFile(`bots/${d.b}-normal.svg`)} style={{ width: 86, height: 86, opacity: ease(t, 10 + i * 2, 12), transform: `translate3d(0, ${(1 - ease(t, 10 + i * 2, 14, 0, 1, EASE)) * 30}px, 0)` }} />)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, opacity: p(20), transform: `scale(${0.94 + 0.06 * p(20)})` }}>
        <div style={{ padding: '24px 54px', borderRadius: 999, background: BLUE, color: '#fff', fontWeight: 600, fontSize: 38, boxShadow: `0 20px 50px -18px ${BLUE}` }}>Join the waitlist</div>
        <div style={{ fontSize: 34, fontWeight: 500, color: INK }}>harperlinks.com</div>
      </div>
    </AbsoluteFill>
  );
};

const SFX: Cue[] = [
  { at: 0, src: 'a-air1', vol: 0.35, dur: 18 },
  ...DESKS.map((_, i) => ({ at: 6 + i * 4, src: `a-knock${i % 4}`, vol: 0.4, dur: 6 })),
  ...DESKS.map((_, i) => ({ at: 10 + i * 4, src: `a-bloop${i}`, vol: 0.22, dur: 7 })),
  { at: C[1] - 10, src: 'a-air0', vol: 0.4, dur: 14 },
  { at: C[2] - 16, src: 'a-air2', vol: 0.3, dur: 12 },
  { at: C[3] - 16, src: 'a-air2', vol: 0.3, dur: 12 },
  ...TASK_AT.map((t, i) => ({ at: t, src: 'a-slide', vol: i % 2 ? 0.3 : 0.14, dur: 10 })),
  ...TASK_AT.map((t, i) => ({ at: t + (i % 2 ? 8 : 20), src: `a-glass${i % 6}`, vol: i % 2 ? 0.35 : 0.28, dur: 8 })),
  { at: C[4] - 8, src: 'a-air1', vol: 0.45, dur: 18 },
  { at: C[4] + 34, src: 'a-calm', vol: 0.4, dur: 60 },
  { at: C[4] + 54, src: 'a-success', vol: 0.35, dur: 28 },
];

export const AdIso: React.FC<{ vo?: boolean }> = ({ vo = true }) => (
  <AbsoluteFill style={{ background: 'radial-gradient(120% 90% at 50% 40%, #FFFFFF 0%, #EEF1F8 60%, #E3E8F3 100%)' }}>
    <Office />
    <Words />
    <End />
    {vo && <Narration reel={R} />}
    <SfxTrack list={SFX} />
  </AbsoluteFill>
);

export const _u = [interpolate, clamp];
