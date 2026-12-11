import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile } from 'remotion';
import { Cue, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';

/* HarperLinks — "Orbit" · 16:9 cinematic. The H glows at the centre; six teammates orbit it in 3D,
   connect into one network, then the camera dives into the logo. Voice + sound design. */
const R = 'orb';
const C = [0, 1, 2, 3].map((i) => vf(R, i) - 1);
export const AD_ORB_TOTAL = voEnd(R) + 80;

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const PURPLE = '#8056E8';
const WHITE = '#FFFFFF';
const TEAM = [
  { b: 'riley', n: 'Riley', r: 'Customer support', c: '#EF4444' },
  { b: 'harper', n: 'Harper', r: 'Bookings', c: BLUE },
  { b: 'flynn', n: 'Flynn', r: 'Sales', c: '#F59E0B' },
  { b: 'sage', n: 'Sage', r: 'Social media', c: '#22C55E' },
  { b: 'indi', n: 'Indi', r: 'Website', c: '#EC4899' },
  { b: 'darcy', n: 'Darcy', r: 'Reports', c: PURPLE },
];
const CX = 960;
const CY = 540;
const DIVE = C[3] - 18;

/* orbit angle (radians) over time; spins in, settles, keeps drifting */
const spin = (f: number) => -1.2 + 6.4 * (1 - Math.exp(-f / 40)) + f * 0.012;
const orbitPos = (f: number, i: number) => {
  const a = spin(f) + (i / 6) * Math.PI * 2;
  const arrive = ease(f, 4 + i * 3, 30, 0, 1, EASE);
  const Rx = 620 * (0.3 + 0.7 * arrive) + 900 * (1 - arrive);
  const Ry = 210 * (0.3 + 0.7 * arrive) + 300 * (1 - arrive);
  const depth = Math.sin(a); // -1 back, +1 front
  return { x: CX + Math.cos(a) * Rx, y: CY + depth * Ry, depth, arrive, a };
};

const Stars: React.FC = () => {
  const f = useF();
  return (
    <AbsoluteFill>
      {Array.from({ length: 90 }).map((_, i) => {
        const x = (i * 397) % 1920;
        const y = (i * 211) % 1080;
        const tw = 0.25 + 0.55 * Math.abs(Math.sin((f + i * 13) / 18));
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: i % 7 ? 2 : 3, height: i % 7 ? 2 : 3, borderRadius: 2, background: WHITE, opacity: tw * (1 - ease(f, DIVE, 20)) }} />;
      })}
    </AbsoluteFill>
  );
};

const Orbit: React.FC = () => {
  const f = useF();
  const dive = ease(f, DIVE, 26, 0, 1, EASE_IN);
  const net = ease(f, C[2] - 4, 26, 0, 1, EASE_IO); // network lines between teammates
  const spokes = ease(f, C[1], 22, 0, 1, EASE_IO);
  const P = TEAM.map((_, i) => orbitPos(f, i));
  const glow = 0.55 + 0.25 * Math.sin(f / 12) + 0.4 * ease(f, C[2], 20);
  const order = P.map((p, i) => ({ p, i })).sort((a, b) => a.p.depth - b.p.depth);
  /* which teammate is nearest the front (gets its label) */
  const front = P.reduce((best, p, i) => (p.depth > P[best].depth ? i : best), 0);
  return (
    <AbsoluteFill style={{ transform: `scale(${1 + dive * dive * 6})`, transformOrigin: `${CX}px ${CY}px`, opacity: 1 - ease(f, DIVE + 16, 10) }}>
      {/* orbit ring */}
      <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <radialGradient id="core" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor={BLUE} stopOpacity="0.9" /><stop offset="0.45" stopColor={PURPLE} stopOpacity="0.35" /><stop offset="1" stopColor={PURPLE} stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse cx={CX} cy={CY} rx={620} ry={210} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={2} opacity={ease(f, 20, 20)} />
        <circle cx={CX} cy={CY} r={300 * glow} fill="url(#core)" />
        {/* spokes from the core to each teammate */}
        {P.map((p, i) => (
          <line key={'s' + i} x1={CX} y1={CY} x2={CX + (p.x - CX) * spokes} y2={CY + (p.y - CY) * spokes} stroke={TEAM[i].c} strokeOpacity={0.35 + 0.25 * (p.depth + 1) / 2} strokeWidth={2} />
        ))}
        {/* the network ring: teammate to teammate */}
        {P.map((p, i) => {
          const q = P[(i + 1) % 6];
          return <line key={'n' + i} x1={p.x} y1={p.y} x2={p.x + (q.x - p.x) * net} y2={p.y + (q.y - p.y) * net} stroke="rgba(160,190,255,0.75)" strokeWidth={2.5} />;
        })}
        {/* pulses travelling along the network */}
        {net > 0.95 &&
          P.map((p, i) => {
            const q = P[(i + 1) % 6];
            const u = ((f * 0.04 + i * 0.17) % 1);
            return <circle key={'p' + i} cx={p.x + (q.x - p.x) * u} cy={p.y + (q.y - p.y) * u} r={6} fill={WHITE} opacity={0.9} />;
          })}
      </svg>
      {/* the H at the centre */}
      <div style={{ position: 'absolute', left: CX - 70, top: CY - 84, filter: `drop-shadow(0 0 ${30 * glow}px ${BLUE})`, opacity: ease(f, 0, 18), transform: `scale(${0.8 + 0.2 * ease(f, 0, 24, 0, 1, EASE)})` }}>
        <HMarkSvg size={140} color={WHITE} />
      </div>
      {/* teammates, sorted back-to-front */}
      {order.map(({ p, i }) => {
        const s = 0.62 + 0.38 * (p.depth + 1) / 2;
        const lit = 0.55 + 0.45 * (p.depth + 1) / 2;
        return (
          <div key={TEAM[i].b} style={{ position: 'absolute', left: p.x - 70 * s, top: p.y - 70 * s, width: 140 * s, height: 140 * s, opacity: Math.min(1, p.arrive * 1.6), filter: `brightness(${lit}) drop-shadow(0 0 ${18 * s}px ${TEAM[i].c}88)` }}>
            <Img src={staticFile(`bots/${TEAM[i].b}-${f > C[2] ? 'happy' : 'normal'}.svg`)} style={{ width: '100%', height: '100%' }} />
          </div>
        );
      })}
      {/* label for the teammate swinging past the front (during "one team, built around your business") */}
      {f > C[1] - 4 && f < C[2] + 4 && (() => {
        const p = P[front];
        const show = Math.max(0, (p.depth - 0.75) / 0.25);
        return (
          <div style={{ position: 'absolute', left: p.x - 140, top: p.y + 82, width: 280, textAlign: 'center', fontFamily: SF, opacity: show * (1 - ease(f, C[2] - 6, 8)) }}>
            <div style={{ fontSize: 34, fontWeight: 700, color: WHITE, letterSpacing: '-0.02em' }}>{TEAM[front].n}</div>
            <div style={{ fontSize: 22, color: TEAM[front].c }}>{TEAM[front].r}</div>
          </div>
        );
      })()}
    </AbsoluteFill>
  );
};

/* captions: left-aligned, one per line of narration */
const CAPS = [
  { at: C[0] + 2, to: C[1] - 6, a: 'Six AI', b: 'employees.' },
  { at: C[1] + 2, to: C[2] - 6, a: 'One team, built', b: 'around your business.' },
  { at: C[2] + 2, to: DIVE - 2, a: 'Always connected.', b: 'Always on.' },
];
const Caps: React.FC = () => {
  const f = useF();
  return (
    <AbsoluteFill>
      {CAPS.map((c) => {
        if (f < c.at - 2 || f > c.to + 12) return null;
        const p = ease(f, c.at, 16, 0, 1, EASE);
        const o = ease(f, c.to, 10, 0, 1, EASE_IN);
        return (
          <div key={c.a} style={{ position: 'absolute', left: 110, bottom: 110, fontFamily: SF, fontWeight: 800, fontSize: 72, letterSpacing: '-0.04em', lineHeight: 1.02, color: WHITE, opacity: p * (1 - o), transform: `translate3d(0, ${(1 - p) * 24 - o * 12}px, 0)` }}>
            {c.a}<br /><span style={{ color: 'rgba(255,255,255,0.5)' }}>{c.b}</span>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

/* end: out of the light, the lockup on deep navy */
const End: React.FC = () => {
  const f = useF();
  const at = DIVE + 18;
  if (f < at) return null;
  const t = f - at;
  const p = (d: number, l = 16) => ease(t, d, l, 0, 1, EASE);
  const flash = Math.max(0, 1 - t / 14);
  return (
    <AbsoluteFill style={{ background: 'radial-gradient(90% 80% at 50% 45%, #14204A 0%, #070A18 70%)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30, fontFamily: SF }}>
      <AbsoluteFill style={{ background: WHITE, opacity: flash * 0.9 }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, opacity: p(4), transform: `scale(${0.92 + 0.08 * p(4, 22)})` }}>
        <div style={{ filter: `drop-shadow(0 0 24px ${BLUE})` }}><HMarkSvg size={90} color={WHITE} /></div>
        <span style={{ fontWeight: 600, fontSize: 90, letterSpacing: '-0.04em', color: WHITE }}>HarperLinks</span>
      </div>
      <div style={{ fontSize: 40, color: 'rgba(255,255,255,0.65)', opacity: p(12) }}>Your AI team. Coming soon.</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, marginTop: 10, opacity: p(20), transform: `scale(${0.94 + 0.06 * p(20)})` }}>
        <div style={{ padding: '24px 54px', borderRadius: 999, background: WHITE, color: '#0B1230', fontWeight: 600, fontSize: 38, boxShadow: '0 20px 60px -20px rgba(47,107,242,0.9)' }}>Join the waitlist</div>
        <div style={{ fontSize: 34, fontWeight: 500, color: 'rgba(255,255,255,0.9)' }}>harperlinks.com</div>
      </div>
    </AbsoluteFill>
  );
};

const SFX: Cue[] = [
  { at: 0, src: 'a-boom', vol: 0.55, dur: 60 },
  { at: 2, src: 'a-swell', vol: 0.3, dur: 48 },
  ...TEAM.map((_, i) => ({ at: 10 + i * 3, src: `a-bloop${i}`, vol: 0.22, dur: 8 })),
  { at: C[1], src: 'a-zip0', vol: 0.4, dur: 10 },
  { at: C[1] + 6, src: 'a-zip1', vol: 0.32, dur: 10 },
  ...[0, 1, 2, 3, 4, 5].map((i) => ({ at: C[2] - 4 + i * 4, src: `a-zip${i % 3}`, vol: 0.26, dur: 9 })),
  { at: C[2] + 20, src: 'a-glass4', vol: 0.3, dur: 8 },
  { at: DIVE - 6, src: 'a-swell', vol: 0.4, dur: 40 },
  { at: DIVE + 18, src: 'a-boom', vol: 0.6, dur: 60 },
  { at: DIVE + 22, src: 'a-sparkle', vol: 0.3, dur: 26 },
  { at: DIVE + 40, src: 'a-success', vol: 0.3, dur: 28 },
];

export const AdOrb: React.FC<{ vo?: boolean }> = ({ vo = true }) => (
  <AbsoluteFill style={{ background: 'radial-gradient(100% 90% at 50% 50%, #0D1430 0%, #04050C 75%)' }}>
    <Stars />
    <Orbit />
    <Caps />
    <End />
    {vo && <Narration reel={R} />}
    <SfxTrack list={SFX} />
  </AbsoluteFill>
);

export const _u = [interpolate, clamp];
