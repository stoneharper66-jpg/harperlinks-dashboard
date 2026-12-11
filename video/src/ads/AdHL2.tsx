import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile, useVideoConfig } from 'remotion';
import { Cue, Cursor, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';

/* HarperLinks — kinetic spot v2 (smooth). Launch-film voice, no music: voice + sound design only.
   One layout system for 9:16 and 16:9; `vo` switches the narration on/off. */
const R = 'hl2';
const C = [0, 1, 2, 3, 4].map((i) => vf(R, i) - 1);
export const AD_HL2_TOTAL = voEnd(R) + 72;

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const PURPLE = '#8056E8';
const WHITE = '#FFFFFF';
const INK = '#111114';
const GREY = '#6E6E73';
const BOTS = ['riley', 'harper', 'flynn', 'sage', 'indi', 'darcy'];

/* scene boundaries (30fps units) */
const S_DUTY = C[1] - 4;
const S_TEAM = C[1] + 30;
const S_FLYNN = C[2] - 4;
const CLICK = C[2] + 26;
const S_DASH = C[3] - 4;
const S_END = C[4] - 12;

const useL = () => {
  const { width: W, height: H } = useVideoConfig();
  const land = W > H;
  return { W, H, land, s: land ? 0.82 : 1 };
};
/* every scene fades + settles in, and fades + lifts out just before the next one starts */
const sceneStyle = (f: number, a: number, b: number): React.CSSProperties => {
  const i = ease(f, a - 2, 12, 0, 1, EASE);
  const o = ease(f, b - 10, 9, 0, 1, EASE_IO);
  return { opacity: i * (1 - o), transform: `translate3d(0, ${(1 - i) * 24 - o * 18}px, 0) scale(${1.02 - 0.02 * i})` };
};
const live = (f: number, a: number, b: number) => f >= a - 3 && f <= b + 1;
const Title: React.FC<{ f: number; at: number; children: React.ReactNode; size: number; style?: React.CSSProperties }> = ({ f, at, children, size, style }) => {
  const p = ease(f, at, 14, 0, 1, EASE);
  return (
    <div style={{ fontFamily: SF, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 0.98, color: WHITE, fontSize: size, opacity: p, transform: `translate3d(0, ${(1 - p) * 30}px, 0)`, ...style }}>{children}</div>
  );
};
/* title + product layout: stacked on 9:16, side by side on 16:9 */
const Split: React.FC<{ title: React.ReactNode; children: React.ReactNode }> = ({ title, children }) => {
  const L = useL();
  return L.land ? (
    <AbsoluteFill style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', padding: '0 110px', gap: 70 }}>
      <div style={{ width: 640, flexShrink: 0 }}>{title}</div>
      <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>{children}</div>
    </AbsoluteFill>
  ) : (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: 80, right: 80, top: 300, textAlign: 'center' }}>{title}</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 660, display: 'flex', justifyContent: 'center' }}>{children}</div>
    </AbsoluteFill>
  );
};
const UI: React.CSSProperties = { fontFamily: SF, background: WHITE, borderRadius: 30, boxShadow: '0 40px 90px -30px rgba(47,107,242,0.5), 0 0 0 1px rgba(255,255,255,0.08)' };

/* shape morphs between scenes (positions measured from the 9:16 render) */
type Rect = { x: number; y: number; w: number; h: number; r: number; c: [number, number, number] };
const M1 = { a: S_TEAM - 10, b: S_TEAM + 6, from: { x: 225, y: 1106, w: 630, h: 112, r: 56, c: [242, 242, 244] } as Rect, to: { x: 80, y: 660, w: 920, h: 714, r: 30, c: [255, 255, 255] } as Rect };
const M2 = { a: S_FLYNN - 10, b: S_FLYNN + 8, from: { x: 98, y: 791, w: 884, h: 113, r: 20, c: [47, 107, 242] } as Rect, to: { x: 80, y: 660, w: 920, h: 421, r: 30, c: [255, 255, 255] } as Rect };
const MorphRect: React.FC<{ m: typeof M1 }> = ({ m }) => {
  const f = useF();
  const L = useL();
  if (L.land || f < m.a || f >= m.b) return null;
  const p = ease(f, m.a, m.b - m.a, 0, 1, EASE_IO);
  const k = (u: number, v: number) => u + (v - u) * p;
  const c = m.from.c.map((u, i) => Math.round(k(u, m.to.c[i])));
  const inn = ease(f, m.a, 3);
  return (
    <div style={{ position: 'absolute', left: k(m.from.x, m.to.x), top: k(m.from.y, m.to.y), width: k(m.from.w, m.to.w), height: k(m.from.h, m.to.h), borderRadius: k(m.from.r, m.to.r), background: `rgb(${c.join(',')})`, opacity: inn, boxShadow: `0 40px 90px -30px rgba(47,107,242,${0.5 * p})` }} />
  );
};
const morphDone = (f: number, m: typeof M1, land: boolean) => land || f >= m.b;

/* 1 · Meet your new AI team */
const Meet: React.FC = () => {
  const f = useF();
  const L = useL();
  if (!live(f, 0, S_DUTY)) return null;
  return (
    <AbsoluteFill style={{ ...sceneStyle(f, 2, S_DUTY), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: L.land ? 50 : 70 }}>
      <div style={{ display: 'flex', gap: 22 }}>
        {BOTS.map((b, i) => {
          const p = ease(f, 2 + i * 3, 16, 0, 1, EASE);
          return <Img key={b} src={staticFile(`bots/${b}-happy.svg`)} style={{ width: 124 * L.s, height: 124 * L.s, opacity: p, transform: `translate3d(0, ${(1 - p) * 50 + Math.sin((f + i * 9) / 14) * 4}px, 0) scale(${0.7 + 0.3 * p})`, filter: 'drop-shadow(0 16px 22px rgba(0,0,0,0.45))' }} />;
        })}
      </div>
      <div style={{ textAlign: 'center' }}>
        <Title f={f} at={6} size={88 * L.s} style={{ fontWeight: 700, color: 'rgba(255,255,255,0.7)', letterSpacing: '-0.03em' }}>Meet your new</Title>
        <Title f={f} at={10} size={200 * L.s}>
          <span style={{ backgroundImage: `linear-gradient(90deg, ${BLUE}, ${PURPLE})`, WebkitBackgroundClip: 'text', color: 'transparent' }}>AI</span> team.
        </Title>
      </div>
    </AbsoluteFill>
  );
};

/* 2a · 6/6 on duty */
const Duty: React.FC = () => {
  const f = useF();
  const L = useL();
  if (!live(f, S_DUTY, S_TEAM)) return null;
  const t = f - S_DUTY;
  const n = Math.min(6, Math.floor(interpolate(t, [4, 20], [0, 6.99], clamp)));
  return (
    <AbsoluteFill style={{ ...sceneStyle(f, S_DUTY, S_TEAM), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 36 * L.s }}>
      <div style={{ fontFamily: SF, fontWeight: 800, letterSpacing: '-0.05em', color: WHITE, fontSize: 300 * L.s, lineHeight: 0.9, fontVariantNumeric: 'tabular-nums' }}>
        {n}<span style={{ color: 'rgba(255,255,255,0.3)' }}>/6</span>
      </div>
      <Title f={f} at={S_DUTY + 8} size={72 * L.s} style={{ fontWeight: 700, color: BLUE, letterSpacing: '-0.02em' }}>always on.</Title>
      <div style={{ ...UI, display: 'flex', alignItems: 'center', gap: 24, padding: '18px 34px 18px 22px', borderRadius: 999, background: '#F2F2F4', opacity: ease(t, 6, 12), transform: `translate3d(0, ${(1 - ease(t, 6, 16, 0, 1, EASE)) * 40}px, 0) scale(${L.s})` }}>
        <div style={{ display: 'flex' }}>
          {BOTS.map((b, i) => {
            const on = ease(t, 4 + i * 2.7, 8, 0, 1, EASE);
            return (
              <div key={b} style={{ width: 70, height: 70, borderRadius: 35, marginLeft: i ? -16 : 0, background: WHITE, border: '3px solid #DADAE0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Img src={staticFile(`bots/${b}-normal.svg`)} style={{ width: 52, height: 52, opacity: on, transform: `scale(${0.5 + 0.5 * on})` }} />
              </div>
            );
          })}
        </div>
        <div style={{ fontWeight: 700, fontSize: 46, color: INK, fontVariantNumeric: 'tabular-nums' }}>{n}/6 <span style={{ fontWeight: 400, fontSize: 34, color: GREY }}>on duty</span></div>
      </div>
    </AbsoluteFill>
  );
};

/* 2b · the team, each working */
const ROWS = [
  { b: 'riley', n: 'Riley', s: 'Answering a new enquiry', t: 'now' },
  { b: 'flynn', n: 'Flynn', s: 'Following up 6 leads', t: 'now', hi: true },
  { b: 'harper', n: 'Harper', s: 'Booking Saturday, 10am', t: '2m' },
  { b: 'sage', n: 'Sage', s: 'Scheduling Friday’s post', t: '5m' },
  { b: 'indi', n: 'Indi', s: 'Updating your website', t: '8m' },
  { b: 'darcy', n: 'Darcy', s: 'Writing your daily report', t: '12m' },
];
const Team: React.FC = () => {
  const f = useF();
  const L = useL();
  if (!live(f, S_TEAM, S_FLYNN)) return null;
  return (
    <AbsoluteFill style={L.land ? sceneStyle(f, S_TEAM, S_FLYNN) : { opacity: 1 - ease(f, S_FLYNN - 10, 9, 0, 1, EASE_IO) }}>
      <Split title={<Title f={f} at={S_TEAM} size={L.land ? 104 : 130}>Working<br />together.</Title>}>
        <div style={{ ...UI, width: L.land ? 860 : 920, padding: 18, ...(morphDone(f, M1, L.land) ? {} : { background: 'transparent', boxShadow: 'none' }) }}>
          {ROWS.map((r, i) => {
            const p = ease(f, S_TEAM + 6 + i * 2.2, 14, 0, 1, EASE);
            return (
              <div key={r.n} style={{ display: 'flex', alignItems: 'center', gap: 22, padding: L.land ? '12px 22px' : '16px 22px', borderRadius: 20, background: r.hi ? BLUE : 'transparent', opacity: p, transform: `translate3d(${(1 - p) * 40}px, 0, 0)` }}>
                <Img src={staticFile(`bots/${r.b}-normal.svg`)} style={{ width: L.land ? 64 : 72, height: L.land ? 64 : 72 }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 38, color: r.hi ? WHITE : INK }}>{r.n}</div>
                  <div style={{ fontSize: 29, color: r.hi ? 'rgba(255,255,255,0.9)' : GREY }}>{r.s}</div>
                </div>
                <div style={{ fontSize: 26, color: r.hi ? 'rgba(255,255,255,0.9)' : '#8E8E93', alignSelf: 'flex-start', marginTop: 8 }}>{r.t}</div>
              </div>
            );
          })}
        </div>
      </Split>
    </AbsoluteFill>
  );
};

/* 3 · they follow up on every lead (tap Draft them) */
const Flynn: React.FC = () => {
  const f = useF();
  const L = useL();
  if (!live(f, S_FLYNN, S_DASH)) return null;
  const press = Math.max(0, 1 - Math.abs(f - CLICK) / 4);
  const done = ease(f, CLICK + 1, 8, 0, 1, EASE);
  const rip = Math.min(1, Math.max(0, (f - CLICK) / 14));
  return (
    <AbsoluteFill style={L.land ? sceneStyle(f, S_FLYNN, S_DASH) : { opacity: 1 - ease(f, S_DASH - 10, 9, 0, 1, EASE_IO) }}>
      <Split title={<Title f={f} at={S_FLYNN} size={L.land ? 104 : 130}>Every lead,<br />followed up.</Title>}>
        <div style={{ position: 'relative' }}>
          <div style={{ ...UI, width: L.land ? 860 : 920, padding: '48px 50px', ...(morphDone(f, M2, L.land) ? {} : { background: 'transparent', boxShadow: 'none' }) }}>
           <div style={{ opacity: L.land ? 1 : ease(f, M2.b - 6, 10), transform: `translate3d(0, ${L.land ? 0 : (1 - ease(f, M2.b - 6, 12, 0, 1, EASE)) * 16}px, 0)` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 20 }}>
              <Img src={staticFile('bots/flynn-normal.svg')} style={{ width: 64, height: 64 }} />
              <div style={{ fontSize: 30, color: GREY }}>Flynn · Sales</div>
            </div>
            <div style={{ fontWeight: 700, fontSize: 46, color: INK, letterSpacing: '-0.02em' }}>6 customers not contacted yet</div>
            <div style={{ fontSize: 32, color: GREY, marginTop: 10, lineHeight: 1.35 }}>I can draft a follow-up for each one for you to check.</div>
            <div style={{ display: 'flex', gap: 18, marginTop: 36 }}>
              <div style={{ position: 'relative', overflow: 'hidden', width: 300, height: 96, borderRadius: 22, background: done > 0.5 ? '#34C759' : BLUE, color: WHITE, fontWeight: 600, fontSize: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${1 - 0.05 * press})` }}>
                {f >= CLICK && f < CLICK + 14 && <div style={{ position: 'absolute', left: 150 - 200 * rip, top: 48 - 200 * rip, width: 400 * rip, height: 400 * rip, borderRadius: '50%', background: `rgba(255,255,255,${0.35 * (1 - rip)})` }} />}
                <span style={{ position: 'relative' }}>{done > 0.5 ? 'Drafted ✓' : 'Draft them'}</span>
              </div>
              <div style={{ width: 300, height: 96, borderRadius: 22, border: '2px solid #D9D9DE', color: INK, fontWeight: 500, fontSize: 36, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Review first</div>
            </div>
           </div>
          </div>
        </div>
      </Split>
    </AbsoluteFill>
  );
};

/* 4 · all in one dashboard: a laptop opens, the camera pushes in while it slowly turns,
   then its screen morphs to fill the frame and becomes the coming-soon page */
const MORPH = S_END - 18; // morph window: MORPH → S_END
const LOOK = (land: boolean, W: number, H: number) => {
  const sw = land ? 760 : 860;
  const sh = sw / 1.6;
  return { sw, sh, x0: land ? 1260 : W / 2, y0: land ? 560 : 1180, x1: W / 2, y1: H / 2, s1: (W * (land ? 0.62 : 0.84)) / sw };
};
/* mock dashboard (bigger, launch-ready numbers) in the HarperLinks app layout, drawn at 1600×1000 and scaled */
const CHART = [8, 10, 9, 13, 12, 15, 14, 18, 17, 21, 19, 24, 23, 27, 26, 31, 29, 34, 33, 38, 37, 42, 41, 47];
const DashMock: React.FC<{ w: number; f: number }> = ({ w, f }) => {
  const k = w / 1600;
  const grow = ease(f, S_DASH + 18, 40, 0, 1, EASE_IO);
  const cnt = (n: number) => Math.round(n * ease(f, S_DASH + 16, 34, 0, 1, EASE)).toLocaleString('en-AU');
  const max = 50;
  const pts = CHART.map((v, i) => [40 + (i / (CHART.length - 1)) * 880, 300 - (v / max) * 240 * grow]);
  const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const card: React.CSSProperties = { background: WHITE, borderRadius: 22, border: '1px solid #E6E6EA', padding: '26px 30px' };
  const lbl: React.CSSProperties = { fontSize: 22, color: GREY };
  const big: React.CSSProperties = { fontSize: 56, fontWeight: 700, color: INK, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums' };
  return (
    <div style={{ width: 1600, height: 1000, transform: `scale(${k})`, transformOrigin: '0 0', background: '#F4F4F6', fontFamily: SF, padding: '40px 46px', boxSizing: 'border-box' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 14 }}>
        <span style={{ fontSize: 50, fontWeight: 700, color: INK, letterSpacing: '-0.03em' }}>Friday,</span>
        <span style={{ fontSize: 50, color: '#8E8E93', letterSpacing: '-0.03em' }}>11 December</span>
      </div>
      <div style={{ fontSize: 26, fontWeight: 600, color: INK, marginTop: 18 }}>Your overview <span style={{ fontWeight: 400, fontSize: 20, color: '#8E8E93', marginLeft: 8 }}>HarperLinks</span></div>
      <div style={{ display: 'flex', gap: 22, marginTop: 22 }}>
        <div style={{ ...card, flex: 1.7 }}>
          <div style={{ display: 'flex', gap: 60 }}>
            {[['New customers', 142, '+38% vs last month'], ['Today', 18, 'Yesterday 11'], ['Total customers', 1284, '312 won']].map(([l, n, sub]) => (
              <div key={l as string}>
                <div style={lbl}>{l}</div>
                <div style={big}>{cnt(n as number)}</div>
                <div style={{ fontSize: 20, color: (sub as string).startsWith('+') ? '#1F9D57' : '#8E8E93' }}>{sub}</div>
              </div>
            ))}
          </div>
          <svg width={960} height={330} style={{ marginTop: 10 }}>
            <defs><linearGradient id="dg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={BLUE} stopOpacity="0.28" /><stop offset="1" stopColor={BLUE} stopOpacity="0" /></linearGradient></defs>
            <line x1={40} y1={300} x2={920} y2={300} stroke="#D9D9DE" strokeWidth={2} />
            <path d={path + ' L 920 300 L 40 300 Z'} fill="url(#dg)" />
            <path d={path} fill="none" stroke={BLUE} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
            <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={9} fill={BLUE} />
          </svg>
        </div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={card}>
            <div style={{ fontSize: 26, fontWeight: 600, color: INK, marginBottom: 12 }}>Needs you</div>
            {[[12, 'customers to contact'], [8, 'posts waiting for your OK']].map(([n, t]) => (
              <div key={t as string} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #EEE', padding: '14px 0', fontSize: 23 }}>
                <span><b>{n}</b>&nbsp; {t}</span><span style={{ color: '#8E8E93' }}>View</span>
              </div>
            ))}
          </div>
          <div style={{ ...card, flex: 1 }}>
            <div style={{ fontSize: 26, fontWeight: 600, color: INK, marginBottom: 12 }}>Recent activity</div>
            {[['#F59E0B', '214 new leads captured', 'Today'], [BLUE, '36 bookings made', 'Today'], ['#22C55E', 'Daily report sent', '7:00 AM']].map(([c, t, d]) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 14, borderTop: '1px solid #EEE', padding: '14px 0', fontSize: 23 }}>
                <span style={{ width: 12, height: 12, borderRadius: 6, background: c }} /><span style={{ flex: 1 }}>{t}</span><span style={{ color: '#8E8E93', fontSize: 20 }}>{d}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 22, marginTop: 22 }}>
        {[['Bookings', 86], ['Posts published', 124], ['Automations run', 1930]].map(([l, n]) => (
          <div key={l as string} style={{ ...card, flex: 1, padding: '22px 30px' }}>
            <div style={lbl}>{l}</div>
            <div style={{ ...big, fontSize: 48 }}>{cnt(n as number)}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

const Laptop: React.FC<{ f: number; sw: number; sh: number }> = ({ f, sw, sh }) => {
  const open = ease(f, S_DASH + 2, 26, 0, 1, EASE_IO); // lid opens
  const glow = ease(f, S_DASH + 16, 14, 0, 1, EASE);
  const lid = -96 * (1 - open); // degrees: closed lies on the deck, 0 = upright
  const B = 16; // bezel
  return (
    <div style={{ position: 'relative', width: 0, height: 0, transformStyle: 'preserve-3d' }}>
      {/* deck (keyboard base), hinged at the bottom of the screen, tilted away towards the viewer */}
      <div style={{ position: 'absolute', left: -(sw + 2 * B + 40) / 2, top: sh / 2 + B, width: sw + 2 * B + 40, height: sh * 0.72, transformOrigin: '50% 0', transform: 'rotateX(78deg)', borderRadius: '10px 10px 26px 26px', background: 'linear-gradient(180deg, #2c2d31, #1a1b1e)', boxShadow: 'inset 0 0 0 2px #3a3b40' }}>
        <div style={{ position: 'absolute', left: '8%', right: '8%', top: '8%', height: '48%', borderRadius: 8, background: 'repeating-linear-gradient(90deg, #111214 0 26px, #1c1d20 26px 30px)', opacity: 0.85 }} />
        <div style={{ position: 'absolute', left: '36%', right: '36%', bottom: '8%', height: '26%', borderRadius: 10, background: '#232428', boxShadow: 'inset 0 0 0 1px #3a3b40' }} />
      </div>
      {/* lid with screen, hinged at its bottom edge */}
      <div style={{ position: 'absolute', left: -(sw + 2 * B) / 2, top: -sh / 2 - B, width: sw + 2 * B, height: sh + 2 * B, transformOrigin: '50% 100%', transform: `rotateX(${lid}deg)`, borderRadius: 26, background: '#0d0e10', boxShadow: 'inset 0 0 0 2px #34353a', backfaceVisibility: 'hidden' }}>
        <div style={{ position: 'absolute', left: B, top: B, width: sw, height: sh, borderRadius: 10, overflow: 'hidden', background: '#000' }}>
          <div style={{ opacity: glow, filter: `brightness(${0.6 + 0.4 * glow})` }}><DashMock w={sw} f={f} /></div>
        </div>
      </div>
    </div>
  );
};
const Dash: React.FC = () => {
  const f = useF();
  const L = useL();
  if (!live(f, S_DASH, S_END + 2)) return null;
  const t = f - S_DASH;
  const g = LOOK(L.land, L.W, L.H);
  const zoom = ease(f, S_DASH + 12, MORPH - S_DASH - 12, 0, 1, EASE_IO); // push in
  const turn = -22 * (1 - ease(f, S_DASH, MORPH - S_DASH, 0, 1, EASE_IO)); // slow turn, ends face-on
  const tilt = 14 * (1 - ease(f, S_DASH + 4, MORPH - S_DASH - 4, 0, 1, EASE_IO));
  const x = g.x0 + (g.x1 - g.x0) * zoom;
  const y = g.y0 + (g.y1 - g.y0) * zoom;
  const sc = (0.82 + (g.s1 - 0.82) * zoom) * (0.94 + 0.06 * ease(t, 0, 16, 0, 1, EASE));
  const inn = ease(t, -2, 14, 0, 1, EASE);
  const titleOut = ease(f, S_DASH + 30, 14, 0, 1, EASE_IN);
  return (
    <AbsoluteFill style={{ opacity: inn }}>
      {/* title (fades as the camera pushes in) */}
      <div style={{ position: 'absolute', ...(L.land ? { left: 110, top: 0, bottom: 0, width: 640, display: 'flex', alignItems: 'center' } : { left: 80, right: 80, top: 300, textAlign: 'center' }), opacity: 1 - titleOut, transform: `translate3d(0, ${-titleOut * 30}px, 0)` }}>
        <Title f={f} at={S_DASH} size={L.land ? 104 : 140}><span style={{ color: 'rgba(255,255,255,0.55)' }}>All in one</span><br />dashboard.</Title>
      </div>
      {(
        <AbsoluteFill style={{ perspective: 2200, perspectiveOrigin: `${x}px ${y}px` }}>
          <div style={{ position: 'absolute', left: x, top: y, width: 0, height: 0, transformStyle: 'preserve-3d', transform: `scale(${sc}) rotateX(${tilt}deg) rotateY(${turn}deg)` }}>
            <Laptop f={f} sw={g.sw} sh={g.sh} />
          </div>
          {/* soft floor shadow */}
          <div style={{ position: 'absolute', left: x - g.sw * sc * 0.6, top: y + g.sh * sc * 0.75, width: g.sw * sc * 1.2, height: 60 * sc, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(47,107,242,0.35), transparent)', opacity: 1 - zoom }} />
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
/* the screen, now face-on, morphs from its exact on-screen rectangle to the full frame */
const ScreenMorph: React.FC = () => {
  const f = useF();
  const L = useL();
  if (f < MORPH || f > S_END + 2) return null;
  const g = LOOK(L.land, L.W, L.H);
  const m = ease(f, MORPH, S_END - MORPH, 0, 1, EASE_IO);
  const w0 = g.sw * g.s1, h0 = g.sh * g.s1;
  const w = w0 + (L.W - w0) * m, h = h0 + (L.H - h0) * m;
  const toWhite = ease(f, MORPH + 2, S_END - MORPH - 4, 0, 1, EASE_IO);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: L.W / 2 - w / 2, top: L.H / 2 - h / 2, width: w, height: h, borderRadius: 10 * g.s1 * (1 - m), overflow: 'hidden', background: '#FAFAFB', boxShadow: `0 0 0 ${16 * g.s1 * (1 - m)}px #0d0e10` }}>
        <div style={{ position: 'absolute', left: w / 2 - (w0 * (w / w0)) / 2, top: h / 2 - h0 * (w / w0) / 2, transformOrigin: '0 0', transform: `scale(${w / w0})`, opacity: 1 - toWhite, filter: `blur(${toWhite * 6}px)` }}><DashMock w={w0} f={f} /></div>
      </div>
    </AbsoluteFill>
  );
};

/* the waitlist button: pressed by the cursor, morphs pill → circle (tick) → green success pill */
const BTN_CLICK = () => S_END + 66;
const WaitlistButton: React.FC<{ f: number; s: number }> = ({ f, s }) => {
  const c = BTN_CLICK();
  const press = Math.max(0, 1 - Math.abs(f - c) / 4);
  const toCircle = ease(f, c + 1, 9, 0, 1, EASE_IO);
  const toPill = ease(f, c + 14, 14, 0, 1, EASE);
  const tick = ease(f, c + 6, 8, 0, 1, EASE_IO);
  const W0 = 440 * s, H0 = 118 * s, W2 = 560 * s;
  const w = toPill > 0 ? H0 + (W2 - H0) * toPill : W0 + (H0 - W0) * toCircle;
  const green = ease(f, c + 7, 6);
  const bg = `rgb(${Math.round(47 + (52 - 47) * green)}, ${Math.round(107 + (199 - 107) * green)}, ${Math.round(242 + (89 - 242) * green)})`;
  const rip = Math.min(1, Math.max(0, (f - c) / 16));
  return (
    <div style={{ position: 'relative', width: W2, height: H0, display: 'flex', justifyContent: 'center' }}>
      {f >= c && f < c + 16 && <div style={{ position: 'absolute', left: W2 / 2 - 70 * s - 90 * s * rip, top: H0 / 2 - 70 * s - 90 * s * rip, width: (140 + 180 * rip) * s, height: (140 + 180 * rip) * s, borderRadius: '50%', border: `${4 * s}px solid rgba(47,107,242,${0.5 * (1 - rip)})` }} />}
      <div style={{ width: w, height: H0, borderRadius: 999, background: bg, color: WHITE, fontFamily: SF, fontWeight: 600, fontSize: 44 * s, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', whiteSpace: 'nowrap', transform: `scale(${1 - 0.06 * press})`, boxShadow: `0 20px 50px -18px ${bg}` }}>
        {toCircle < 0.4 && <span style={{ opacity: 1 - toCircle * 2.5 }}>Join the waitlist</span>}
        {toCircle >= 0.4 && toPill < 0.35 && (
          <svg width={52 * s} height={52 * s} viewBox="0 0 24 24" fill="none" stroke={WHITE} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5 10 17.5 19 7" strokeDasharray={22} strokeDashoffset={22 * (1 - tick)} />
          </svg>
        )}
        {toPill >= 0.35 && <span style={{ opacity: (toPill - 0.35) / 0.65 }}>You’re on the list ✓</span>}
      </div>
    </div>
  );
};

const EndCursor: React.FC = () => {
  const L = useL();
  const c = BTN_CLICK();
  return L.land ? null : <Cursor keys={[{ f: c - 18, x: 900, y: 1560 }, { f: c, x: 560, y: 1150, click: true }, { f: c + 16, x: 660, y: 1270 }]} ripple="rgba(47,107,242,0.45)" bold />;
};

/* 5 · the coming-soon page, rebuilt crisp, rises over the black */
const End: React.FC = () => {
  const f = useF();
  const L = useL();
  if (f < S_END) return null;
  const t = f - S_END;
  const wipe = ease(t, 0, 16, 0, 1, EASE_IO);
  return (
    <AbsoluteFill style={{ background: '#FAFAFB', opacity: wipe > 0 ? 1 : 1 }}>
      <div style={{ position: 'absolute', left: L.land ? 70 : 60, top: L.land ? 60 : 120, opacity: ease(t, 10, 10) }}>
        <HMarkSvg size={L.land ? 56 : 70} color={INK} />
      </div>
      <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: L.land ? 34 : 50 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 152 * L.s, letterSpacing: '-0.065em', color: INK, lineHeight: 1, opacity: ease(t, 10, 14), transform: `translate3d(0, ${(1 - ease(t, 10, 18, 0, 1, EASE)) * 40}px, 0)` }}>Coming soon.</div>
          <div style={{ fontFamily: SF, fontSize: 46 * L.s, color: GREY, marginTop: 14, opacity: ease(t, 16, 12), transform: `translate3d(0, ${(1 - ease(t, 16, 16, 0, 1, EASE)) * 20}px, 0)` }}>Your AI team for small business.</div>
        </div>
        <div style={{ display: 'flex', gap: 22 }}>
          {BOTS.map((b, i) => {
            const p = ease(f, S_END + 20 + i * 2.5, 16, 0, 1, EASE);
            return <Img key={b} src={staticFile(`bots/${b}-normal.svg`)} style={{ width: 116 * L.s, height: 116 * L.s, opacity: p, transform: `translate3d(0, ${(1 - p) * 40 + Math.sin((t + i * 8) / 12) * 5}px, 0)`, filter: 'drop-shadow(0 14px 14px rgba(20,24,60,0.14))' }} />;
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22, opacity: ease(t, 34, 12), transform: `translate3d(0, ${(1 - ease(t, 34, 16, 0, 1, EASE)) * 24}px, 0)` }}>
          <WaitlistButton f={f} s={L.s} />
          <div style={{ fontFamily: SF, fontWeight: 500, fontSize: 40 * L.s, color: INK }}>harperlinks.com</div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const SFX: Cue[] = [
  ...BOTS.map((_, i) => ({ at: 2 + i * 3, src: `a-bloop${i}`, vol: 0.4, dur: 8 })),
  { at: 10, src: 'a-sparkle', vol: 0.3, dur: 28 },
  { at: S_DUTY - 8, src: 'a-air0', vol: 0.45, dur: 14 },
  ...[0, 1, 2, 3, 4, 5].map((i) => ({ at: Math.round(S_DUTY + 4 + i * 2.7), src: `a-glass${i}`, vol: 0.32, dur: 8 })),
  { at: S_TEAM - 8, src: 'a-air2', vol: 0.4, dur: 12 },
  ...ROWS.map((_, i) => ({ at: S_TEAM + 4 + i * 3, src: `a-glass${(i % 5) + 1}`, vol: 0.16, dur: 6 })),
  { at: S_FLYNN - 8, src: 'a-air0', vol: 0.42, dur: 14 },
  { at: CLICK, src: 'a-ui', vol: 0.55, dur: 4 },
  { at: CLICK + 2, src: 'a-success', vol: 0.4, dur: 28 },
  { at: S_DASH - 8, src: 'a-air1', vol: 0.4, dur: 18 },
  { at: S_DASH + 4, src: 'a-air2', vol: 0.3, dur: 12 },
  { at: S_DASH + 26, src: 'a-ui', vol: 0.3, dur: 4 },
  { at: S_DASH + 18, src: 'a-sparkle', vol: 0.18, dur: 24 },
  { at: MORPH - 6, src: 'a-air1', vol: 0.5, dur: 18 },
  { at: S_END + 8, src: 'a-sub', vol: 0.5, dur: 42 },
  ...BOTS.map((_, i) => ({ at: Math.round(S_END + 20 + i * 2.5), src: `a-bloop${i}`, vol: 0.3, dur: 8 })),
  { at: S_END + 34, src: 'a-glass3', vol: 0.2, dur: 8 },
  { at: S_END + 66, src: 'a-ui', vol: 0.6, dur: 4 },
  { at: S_END + 68, src: 'a-success', vol: 0.45, dur: 28 },
  { at: S_END + 80, src: 'a-sparkle', vol: 0.22, dur: 24 },
  { at: S_TEAM - 10, src: 'a-air2', vol: 0.3, dur: 12 },
  { at: S_FLYNN - 10, src: 'a-air2', vol: 0.3, dur: 12 },
];

export const AdHL2: React.FC<{ vo?: boolean }> = ({ vo = true }) => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Meet />
    <Duty />
    <MorphRect m={M1} />
    <Team />
    <MorphRect m={M2} />
    <Flynn />
    <Dash />
    <ScreenMorph />
    <End />
    <EndCursor />
    {vo && <Narration reel={R} />}
    <SfxTrack list={SFX} />
  </AbsoluteFill>
);

export const _u = [EASE_IN];
