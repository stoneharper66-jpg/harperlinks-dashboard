import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useVideoConfig } from 'remotion';
import { Cue, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, Music, ReelProps, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { HMarkSvg, SF } from './fx';

/* HarperLinks launch film.
   Act 1 (slow, cinematic): late night, a phone fills with unanswered enquiries, light finds the logo.
   Act 2 (fast): impact, letterbox snaps away, quick colour-field cuts, a bot flash montage, the founding offer. */
const R = 'cine6';
const C = Array.from({ length: 7 }, (_, i) => vf(R, i) - 1);
const DROP = C[2] - 9;
export const AD_LAUNCH_TOTAL = voEnd(R) + 66;
import VOJ from '../../public/vo/vo2.json';
const VO_SPANS: [number, number][] = (VOJ as any)[R].chunks.map((c: any) => [Math.round(c.start * 30) + 6, Math.round((c.start + c.dur) * 30) + 6]);

const BLUE = '#3878E8';
const PURPLE = '#8056E8';
const NAVY = '#080B18';
const INK = '#1D1D1F';
const MUTED = '#6E6E73';
const PAPER = '#F5F5F7';
const TEAM = ['riley', 'harper', 'flynn', 'boss', 'sage', 'indi', 'darcy'];
const TEAMC: Record<string, string> = { riley: '#EF4444', harper: BLUE, flynn: '#F59E0B', boss: '#1B2238', sage: '#22C55E', indi: '#EC4899', darcy: PURPLE };
const CAPW: React.CSSProperties = { position: 'absolute', left: 80, right: 80, textAlign: 'center', fontFamily: SF, fontWeight: 600, fontSize: 52, letterSpacing: '-0.02em', lineHeight: 1.2 };

/* layout: one film, two frames (9:16 and 16:9) */
const useLay = () => {
  const { width: W, height: H } = useVideoConfig();
  const land = W > H;
  return land
    ? { W, H, land, cx: W / 2, cy: H / 2, lockTop: 360, botsTop: 600, capTop: 880, capSize: 50, silTop: 230, silSize: 440, horizon: 760, pillsTop: 290, pillStep: 104, closeLock: 330, offerTop: 590, waitTop: 690, fineTop: 990, montage: 560 }
    : { W, H, land, cx: W / 2, cy: H / 2, lockTop: 790, botsTop: 1060, capTop: 1420, capSize: 52, silTop: 640, silSize: 540, horizon: 1180, pillsTop: 720, pillStep: 120, closeLock: 640, offerTop: 900, waitTop: 1010, fineTop: 1700, montage: 620 };
};

/* smooth caption: the whole line fades and rises as one piece (no per-word blur, no shimmer) */
const Line: React.FC<{ at: number; out?: number; children: string; style?: React.CSSProperties; dur?: number; grad?: string }> = ({ at, out, children, style, dur = 14, grad }) => {
  const f = useF();
  if (f < at - 1 || (out !== undefined && f > out + 16)) return null;
  const p = ease(f, at, dur, 0, 1, EASE);
  const o = out !== undefined ? ease(f, out, 12, 0, 1, EASE_IO) : 0;
  return (
    <div style={{ ...style, opacity: p * (1 - o), transform: `translate3d(0, ${(1 - p) * 18 - o * 10}px, 0)`, willChange: 'transform, opacity' }}>
      {grad ? <span style={{ backgroundImage: grad, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent' }}>{children}</span> : children}
    </div>
  );
};

/* the real lockup: flat H mark + wordmark wiping out from it */
const Lockup: React.FC<{ at: number; color: string; slow?: number; scale?: number }> = ({ at, color, slow = 1, scale = 1 }) => {
  const f = useF();
  const mark = ease(f, at, 16 * slow, 0, 1, EASE);
  const word = ease(f, at + 9 * slow, 20 * slow, 0, 1, EASE);
  return (
    <div style={{ position: 'relative', width: 732, height: 170, transform: `scale(${scale})` }}>
      <div style={{ position: 'absolute', left: 296 - 296 * word, top: 0, opacity: mark, transform: `scale(${0.9 + 0.1 * mark})` }}>
        <HMarkSvg size={140} color={color} />
      </div>
      {/* wordmark arrives whole: fade + soft blur + short slide (never clipped mid-letter) */}
      <div style={{ position: 'absolute', left: 296 - 296 * word + 166, top: 12, fontFamily: SF, fontWeight: 600, fontSize: 104, letterSpacing: '-0.04em', color, whiteSpace: 'nowrap', lineHeight: 1.3, opacity: Math.max(0, (word - 0.3) / 0.7), transform: `translate3d(${(1 - word) * -40}px, 0, 0)` }}>HarperLinks</div>
    </div>
  );
};

const SilFilter: React.FC = () => (
  <svg width={0} height={0} style={{ position: 'absolute' }}>
    <filter id="sil" colorInterpolationFilters="sRGB">
      <feColorMatrix type="matrix" values="0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0.33 0.33 0.33 0 0  0 0 0 1 0" />
      <feComponentTransfer>
        <feFuncR type="discrete" tableValues="0 0 0 0 0 0 0 0 1 1" />
        <feFuncG type="discrete" tableValues="0 0 0 0 0 0 0 0 1 1" />
        <feFuncB type="discrete" tableValues="0 0 0 0 0 0 0 0 1 1" />
      </feComponentTransfer>
    </filter>
  </svg>
);
const Sil: React.FC<{ who: string; size: number; style?: React.CSSProperties }> = ({ who, size, style }) => (
  <Img src={staticFile(`bots/${who}-happy.svg`)} style={{ width: size, height: size, display: 'block', filter: 'url(#sil) drop-shadow(0 30px 40px rgba(0,0,0,0.35))', ...style }} />
);
const Rings: React.FC<{ t: number; c1: string; c2: string; c3: string; speed?: number }> = ({ t, c1, c2, c3, speed = 3.2 }) => {
  const { cx, cy } = useLay();
  return (
  <AbsoluteFill style={{ background: c3, overflow: 'hidden' }}>
    {Array.from({ length: 7 }).map((_, i) => {
      const r = ((i * 170 + t * speed * 6) % 1190) + 60;
      return <div key={i} style={{ position: 'absolute', left: cx - r, top: cy - r, width: r * 2, height: r * 2, borderRadius: '50%', background: `radial-gradient(circle, transparent 58%, ${i % 2 ? c1 : c2} 72%, transparent 76%)`, opacity: 0.85 * (1 - r / 1250) }} />;
    })}
    <div style={{ position: 'absolute', left: cx - 360, top: cy - 360, width: 720, height: 720, borderRadius: '50%', background: `radial-gradient(circle, rgba(255,255,255,0.9), ${c2}00 70%)` }} />
  </AbsoluteFill>
  );
};

/* ── ACT 1 · white, calm: the logo builds, the team arrives ── */
const Reveal: React.FC = () => {
  const f = useF();
  const L = useLay();
  if (f > DROP + 22) return null;
  const leave = ease(f, DROP - 2, 20, 0, 1, EASE_IO);
  const sheen = interpolate(f, [C[0] + 10, C[0] + 70], [-0.3, 1.3], { ...clamp, easing: EASE_IO });
  return (
    <AbsoluteFill style={{ background: '#FFFFFF', opacity: 1 - leave, transform: `scale(${interpolate(f, [0, DROP], [1.03, 1], clamp) - 0.04 * leave})` }}>
      <div style={{ position: 'absolute', left: L.cx - 700, top: L.lockTop + 85 - 700, width: 1400, height: 1400, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(56,120,232,0.10), rgba(128,86,232,0.05) 55%, transparent)', opacity: ease(f, 0, 40) }} />
      <div style={{ position: 'absolute', left: L.cx - 520 + sheen * 1040 - 160, top: L.lockTop + 80, width: 320, height: 8, borderRadius: 4, background: 'linear-gradient(90deg, transparent, rgba(56,120,232,0.35), transparent)', filter: 'blur(6px)', opacity: Math.sin(Math.PI * Math.min(1, Math.max(0, (sheen + 0.3) / 1.6))) }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: L.lockTop, display: 'flex', justifyContent: 'center' }}>
        <Lockup at={2} color={NAVY} slow={1.8} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: L.botsTop, display: 'flex', justifyContent: 'center', gap: 24 }}>
        {TEAM.map((w, i) => {
          const p = ease(f, C[1] - 8 + i * 2, 16, 0, 1, EASE);
          return <Img key={w} src={staticFile(`bots/${w}-normal.svg`)} style={{ width: 92, height: 92, opacity: p, transform: `translate3d(0, ${(1 - p) * 26}px, 0)`, filter: 'drop-shadow(0 10px 12px rgba(20,24,60,0.16))' }} />;
        })}
      </div>
    </AbsoluteFill>
  );
};

/* soft, feathered circular reveal (no hard iris edge) */
const softIris = (p: number): React.CSSProperties => {
  const r = p * 120;
  const m = `radial-gradient(circle at 50% 50%, #000 ${Math.max(0, r - 12)}%, transparent ${r + 6}%)`;
  return { WebkitMaskImage: m, maskImage: m };
};

/* ── ACT 2 · fast ── */
const Hear: React.FC = () => {
  const f = useF();
  const L = useLay();
  if (f < DROP || f > C[3] + 8) return null;
  const t = f - DROP;
  const fade = ease(f, DROP, 18, 0, 1, EASE_IO);
  return (
    <AbsoluteFill style={{ opacity: fade, transform: `scale(${1.05 - 0.05 * fade})` }}>
      <Rings t={t} c1="#FF8A3D" c2="#FFC15E" c3="#F26B1D" />
      <div style={{ position: 'absolute', left: 0, right: 0, top: L.silTop, display: 'flex', justifyContent: 'center', transform: `scale(${1.06 - 0.06 * ease(t, 0, 24, 0, 1, EASE)})` }}>
        <Sil who="riley" size={L.silSize} style={{ opacity: ease(f, DROP + 10, 14, 0, 1, EASE), transform: `translate3d(0, ${(1 - ease(f, DROP + 10, 18, 0, 1, EASE)) * 30}px, 0)` }} />
      </div>
      <Line at={C[2] + 2} out={C[3] - 14} style={{ ...CAPW, top: L.capTop, fontSize: L.capSize, color: '#fff' }}>Every call, chat and email.</Line>
    </AbsoluteFill>
  );
};

const PILLS = ['Replied to Sarah · 11:48 PM', 'Booked Tom · Sat 10am', 'Followed up 3 leads · 2:14 AM'];
const Night: React.FC = () => {
  const f = useF();
  const L = useLay();
  if (f < C[3] - 8 || f > C[4] + 8) return null;
  const t = f - C[3];
  const glow = ease(t, -4, 16, 0, 1, EASE);
  const slide = ease(f, C[3] - 8, 14, 0, 1, EASE_IO);
  return (
    <AbsoluteFill style={{ background: 'linear-gradient(180deg, #02040C 0%, #06122E 55%, #0A2A5E 100%)', opacity: slide, transform: `scale(${1.04 - 0.04 * slide})` }}>
      {Array.from({ length: 40 }).map((_, i) => (
        <div key={i} style={{ position: 'absolute', left: (i * 263) % L.W, top: (i * 157) % (L.horizon - 200), width: 3, height: 3, borderRadius: 2, background: '#fff', opacity: 0.3 + 0.5 * Math.abs(Math.sin((t + i * 9) / 8)) }} />
      ))}
      <div style={{ position: 'absolute', left: -200, right: -200, top: L.horizon, height: 340, borderRadius: '50%', background: `radial-gradient(ellipse at 50% 0%, rgba(120,190,255,${0.85 * glow}), rgba(56,120,232,${0.4 * glow}) 35%, transparent 70%)` }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: L.horizon - 2, height: 4, background: `linear-gradient(90deg, transparent, rgba(200,230,255,${glow}), transparent)`, boxShadow: `0 0 40px 8px rgba(120,190,255,${0.6 * glow})` }} />
      {PILLS.map((p, i) => (
        <Line key={i} at={C[3] + 1 + i * 6} out={C[4] - 16} dur={12} style={{ position: 'absolute', top: L.pillsTop + i * L.pillStep, width: '100%', textAlign: 'center', fontFamily: SF, fontSize: 36, fontWeight: 500, color: 'rgba(235,242,255,0.92)' }}>{p}</Line>
      ))}
      <Line at={C[3] + 2} out={C[4] - 16} style={{ ...CAPW, top: L.capTop, fontSize: L.capSize, color: '#fff' }}>While you sleep.</Line>
    </AbsoluteFill>
  );
};

const Learn: React.FC = () => {
  const f = useF();
  const L = useLay();
  const end = C[5] - 38;
  if (f < C[4] - 12 || f > end + 1) return null;
  const t = f - C[4];
  const iris = ease(f, C[4] - 12, 18, 0, 1, EASE_IO);
  return (
    <AbsoluteFill style={iris < 1 ? softIris(iris) : undefined}>
      <Rings t={t} c1="#B48CFF" c2="#D9C4FF" c3="#5B2BC9" speed={2.6} />
      {Array.from({ length: 12 }).map((_, i) => {
        const a = -Math.PI * (0.08 + 0.84 * (i / 11));
        const p = ease(t, (i % 6) * 1.5, 18, 0, 1, EASE_IN);
        const r = 700 * (1 - p) + 40;
        return <div key={i} style={{ position: 'absolute', left: L.cx + Math.cos(a) * r - 60, top: L.cy + Math.sin(a) * r - 18, width: [120, 90, 150][i % 3], height: 36, borderRadius: 12, background: 'rgba(255,255,255,0.85)', opacity: 1 - p, transform: `rotate(${a * 30}deg) scale(${1 - p * 0.6})` }} />;
      })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: L.silTop + (L.land ? 10 : 60), display: 'flex', justifyContent: 'center' }}>
        <Sil who="darcy" size={L.silSize - 20} style={{ opacity: ease(t, 4, 12) }} />
      </div>
      <Line at={C[4] + 2} out={end - 14} style={{ ...CAPW, top: L.capTop, fontSize: L.capSize, color: '#fff' }}>Services, prices, hours. Learned.</Line>
    </AbsoluteFill>
  );
};

/* rapid bot montage: each teammate gets a few frames on its own colour */
const MSTART = C[5] - 38;
const MSTEP = 5;
const Montage: React.FC = () => {
  const f = useF();
  const L = useLay();
  if (f < MSTART || f >= MSTART + TEAM.length * MSTEP + 2) return null;
  const k = Math.min(TEAM.length - 1, Math.floor((f - MSTART) / MSTEP));
  const w = TEAM[k];
  const local = (f - MSTART) % MSTEP;
  const pop = ease(local, 0, 3, 0, 1, EASE);
  return (
    <AbsoluteFill style={{ background: TEAMC[w], display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Img src={staticFile(`bots/${w}-happy.svg`)} style={{ width: L.montage, height: L.montage, transform: `scale(${0.9 + 0.12 * pop - local * 0.006}) rotate(${(k % 2 ? 1 : -1) * 3}deg)`, filter: 'drop-shadow(0 40px 60px rgba(0,0,0,0.3))' }} />
    </AbsoluteFill>
  );
};

/* close: logo + founding offer */
const Close: React.FC = () => {
  const f = useF();
  const L = useLay();
  const start = MSTART + TEAM.length * MSTEP;
  if (f < start) return null;
  const swap = C[6] - 6;
  const g1 = `linear-gradient(90deg, ${BLUE}, ${PURPLE})`;
  const g2 = `linear-gradient(90deg, ${PURPLE}, ${BLUE})`;
  return (
    <AbsoluteFill style={{ background: PAPER, opacity: ease(f, start, 6) }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: L.closeLock, display: 'flex', justifyContent: 'center' }}>
        <Lockup at={start} color={NAVY} scale={0.82} />
      </div>
      <Line at={C[5] + 2} out={swap} style={{ ...CAPW, top: L.offerTop, fontSize: 58 }} grad={g1}>Founding 10 · 50% off for life</Line>
      <Line at={swap + 14} style={{ ...CAPW, top: L.offerTop, fontSize: 58 }} grad={g2}>Next 30 · 30% off for life</Line>
      <Line at={C[6] + 26} style={{ ...CAPW, top: L.waitTop, fontSize: 42, fontWeight: 500, color: MUTED }}>Join the waitlist at harperlinks.com</Line>
      <Line at={C[6] + 40} style={{ ...CAPW, top: L.fineTop, fontSize: 26, fontWeight: 400, color: '#9A9AA0' }}>Launch pricing for the first 40 customers, then regular pricing applies.</Line>
    </AbsoluteFill>
  );
};

/* letterbox bars during Act 1, snapped away on the drop */
const Letterbox: React.FC = () => {
  const f = useF();
  const h = 150 * (1 - ease(f, DROP - 2, 7, 0, 1, EASE_IN));
  if (h <= 0.5) return null;
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: h, background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: h, background: '#000' }} />
    </AbsoluteFill>
  );
};
const Flash: React.FC = () => {
  const f = useF();
  const o = Math.max(0, 1 - Math.abs(f - DROP) / 4);
  return o > 0 ? <AbsoluteFill style={{ background: '#fff', opacity: o * 0.85 }} /> : null;
};
const Grain: React.FC = () => {
  const f = useF();
  if (f > DROP) return null;
  return (
    <AbsoluteFill style={{ opacity: 0.08, mixBlendMode: 'screen', pointerEvents: 'none' }}>
      <svg width="1080" height="1920">
        <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} seed={Math.floor(f / 2) % 50} /><feColorMatrix type="saturate" values="0" /></filter>
        <rect width="1080" height="1920" filter="url(#grain)" />
      </svg>
    </AbsoluteFill>
  );
};

const SFX: Cue[] = [
  { at: C[0] + 52, src: 'a-shimmer', vol: 0.24, dur: 40 },
  { at: DROP - 10, src: 'a-swish', vol: 0.5, dur: 11 },
  { at: C[3] - 4, src: 'a-swish', vol: 0.38, dur: 11 },
  ...PILLS.map((_, i) => ({ at: C[3] + 1 + i * 6, src: `a-bubble${i}`, vol: 0.18, dur: 7 })),
  { at: C[4] - 9, src: 'a-swish', vol: 0.4, dur: 11 },
  ...TEAM.map((_, i) => ({ at: MSTART + i * MSTEP, src: `a-pop${i % 5}`, vol: 0.26, dur: 5 })),
  { at: MSTART + TEAM.length * MSTEP, src: 'a-chime', vol: 0.36, dur: 40 },
  { at: C[6] + 26, src: 'a-pop2', vol: 0.2, dur: 7 },
];

export const AdLaunch: React.FC<ReelProps> = ({ music, musicStart }) => {
  const f = useF();
  return (
    <AbsoluteFill style={{ background: '#FFFFFF' }}>
      <SilFilter />
      <AbsoluteFill>
        <Reveal />
        <Hear />
        <Night />
        <Learn />
        <Montage />
        <Close />
      </AbsoluteFill>
      <Narration reel={R} />
      <SfxTrack list={SFX} />
      <Music src={music} startSec={musicStart} total={AD_LAUNCH_TOTAL} vol={0.72} duckAmt={0.72} duck={VO_SPANS} />
    </AbsoluteFill>
  );
};

export const _u = [INK, EASE_IO, Letterbox, Flash, Grain];
