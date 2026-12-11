import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile } from 'remotion';
import { Cue, Cursor, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, Music, ReelProps, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { snap } from './kit';
import { HMarkSvg } from './fx';

/* HarperLinks — kinetic spot in the same style as the Adventure Rider Hub ad:
   black stage, punchy type, real product shots, then the white coming-soon page. */
const R = 'hlk';
const V = [0, 1, 2, 3].map((i) => vf(R, i) - 1);
export const AD_HLK_TOTAL = voEnd(R) + 30;
import VOJ from '../../public/vo/vo2.json';
const VO_SPANS: [number, number][] = (VOJ as any)[R].chunks.map((c: any) => [Math.round(c.start * 30) + 6, Math.round((c.start + c.dur) * 30) + 6]);

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const PURPLE = '#8056E8';
const WHITE = '#FFFFFF';
const INK = '#111114';
const BOTS = ['riley', 'harper', 'flynn', 'sage', 'indi', 'darcy'];
const BIG: React.CSSProperties = { fontFamily: SF, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 0.95, color: WHITE };
const shot = (n: string) => staticFile(`hl/${n}.png`);
const Card: React.FC<{ src: string; w: number; style?: React.CSSProperties }> = ({ src, w, style }) => (
  <Img src={shot(src)} style={{ width: w, display: 'block', borderRadius: 26, boxShadow: '0 40px 90px -30px rgba(47,107,242,0.55), 0 0 0 1px rgba(255,255,255,0.08)', ...style }} />
);

const UI: React.CSSProperties = { fontFamily: SF, background: WHITE, borderRadius: 30, boxShadow: '0 40px 90px -30px rgba(47,107,242,0.55), 0 0 0 1px rgba(255,255,255,0.08)' };
const DutyPill: React.FC<{ on: number }> = ({ on }) => (
  <div style={{ ...UI, display: 'flex', alignItems: 'center', gap: 26, padding: '20px 36px 20px 24px', borderRadius: 999, background: '#F2F2F4' }}>
    <div style={{ display: 'flex' }}>
      {BOTS.map((b, i) => (
        <div key={b} style={{ width: 72, height: 72, borderRadius: 36, marginLeft: i ? -18 : 0, background: WHITE, border: '3px solid #DADAE0', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          <Img src={staticFile(`bots/${b}-normal.svg`)} style={{ width: 54, height: 54, opacity: i < on ? 1 : 0, transform: `scale(${i < on ? 1 : 0.4})` }} />
        </div>
      ))}
    </div>
    <div style={{ fontWeight: 700, fontSize: 48, color: INK, fontVariantNumeric: 'tabular-nums' }}>{on}/6 <span style={{ fontWeight: 400, fontSize: 36, color: '#6E6E73' }}>on duty</span></div>
  </div>
);
const ROWS = [
  { b: 'sage', n: 'Sage', s: 'Now working on their own', t: '15:37' },
  { b: 'flynn', n: 'Flynn', s: 'Now working with your OK on everything', t: 'Thursday', hi: true },
  { b: 'riley', n: 'Riley', s: 'Switched on and ready', t: 'Thursday' },
  { b: 'harper', n: 'Harper', s: 'Booking your next jobs', t: '17:10' },
];
const TeamList: React.FC<{ f: number; at: number }> = ({ f, at }) => (
  <div style={{ ...UI, width: 920, padding: 18 }}>
    {ROWS.map((r, i) => {
      const p = ease(f, at + 4 + i * 3, 10, 0, 1, EASE);
      return (
        <div key={r.n} style={{ display: 'flex', alignItems: 'center', gap: 26, padding: '24px 26px', borderRadius: 24, background: r.hi ? BLUE : 'transparent', opacity: p, transform: `translate3d(${(1 - p) * 40}px, 0, 0)` }}>
          <Img src={staticFile(`bots/${r.b}-normal.svg`)} style={{ width: 84, height: 84 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 40, color: r.hi ? WHITE : INK }}>{r.n}</div>
            <div style={{ fontSize: 30, color: r.hi ? 'rgba(255,255,255,0.9)' : '#6E6E73' }}>{r.s}</div>
          </div>
          <div style={{ fontSize: 28, color: r.hi ? 'rgba(255,255,255,0.9)' : '#8E8E93', alignSelf: 'flex-start', marginTop: 8 }}>{r.t}</div>
        </div>
      );
    })}
  </div>
);

/* timeline (30fps units) */
const B1 = V[1] - 4; // 6/6 on duty
const B2 = B1 + 20; // the team list
const B3 = B2 + 20; // Flynn drafts the follow-ups
const B4 = V[2] - 6; // one dashboard
const END = V[3] - 14; // coming soon page

/* A · MEET YOUR AI TEAM. — the six teammates pop in over the type */
const Meet: React.FC = () => {
  const f = useF();
  if (f > B1 + 2) return null;
  const out = ease(f, B1 - 5, 6, 0, 1, EASE_IN);
  return (
    <AbsoluteFill style={{ background: '#000', opacity: 1 - out, transform: `scale(${1 + out * 0.06})` }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 560, display: 'flex', justifyContent: 'center', gap: 20 }}>
        {BOTS.map((b, i) => {
          const p = snap(f, 2 + i * 3, 10);
          return <Img key={b} src={staticFile(`bots/${b}-happy.svg`)} style={{ width: 128, height: 128, transform: `translate3d(0, ${(1 - Math.min(1, Math.max(0, p))) * 60}px, 0) scale(${Math.max(0, p)})`, filter: 'drop-shadow(0 16px 22px rgba(0,0,0,0.45))' }} />;
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 790, textAlign: 'center' }}>
        <div style={{ overflow: 'hidden' }}>
          <div style={{ ...BIG, fontSize: 92, fontWeight: 700, color: 'rgba(255,255,255,0.75)', transform: `translate3d(0, ${(1 - ease(f, 4, 12, 0, 1, EASE)) * 100}%, 0)` }}>Meet your</div>
        </div>
        <div style={{ overflow: 'hidden', paddingBottom: 12 }}>
          <div style={{ ...BIG, fontSize: 210, transform: `translate3d(0, ${(1 - ease(f, 8, 14, 0, 1, EASE)) * 100}%, 0)` }}>
            <span style={{ backgroundImage: `linear-gradient(90deg, ${BLUE}, ${PURPLE})`, WebkitBackgroundClip: 'text', color: 'transparent' }}>AI</span> team.
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* B1 · 6/6 ON DUTY — counter + the real status pill */
const OnDuty: React.FC = () => {
  const f = useF();
  if (f < B1 - 1 || f > B2 + 1) return null;
  const t = f - B1;
  const n = Math.min(6, Math.floor(interpolate(t, [2, 12], [0, 6], clamp)));
  return (
    <AbsoluteFill style={{ background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 40 }}>
      <div style={{ ...BIG, fontSize: 300, fontVariantNumeric: 'tabular-nums', transform: `scale(${0.9 + 0.1 * ease(t, 0, 10, 0, 1, EASE)})` }}>
        {n}<span style={{ color: 'rgba(255,255,255,0.35)' }}>/6</span>
      </div>
      <div style={{ ...BIG, fontSize: 70, fontWeight: 700, color: BLUE, letterSpacing: '-0.02em', opacity: ease(t, 6, 6) }}>on duty.</div>
      <div style={{ opacity: ease(t, 6, 8), transform: `translate3d(0, ${(1 - ease(t, 6, 12, 0, 1, EASE)) * 60}px, 0)` }}><DutyPill on={n} /></div>
    </AbsoluteFill>
  );
};

/* B2 · the team list slides up */
const Team: React.FC = () => {
  const f = useF();
  if (f < B2 - 1 || f > B3 + 1) return null;
  const t = f - B2;
  const p = ease(t, 0, 12, 0, 1, EASE);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 330, textAlign: 'center', ...BIG, fontSize: 130, opacity: ease(t, 0, 6), transform: `translate3d(0, ${(1 - ease(t, 0, 10, 0, 1, EASE)) * 40}px, 0)` }}>
        Always on.
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 640, display: 'flex', justifyContent: 'center', opacity: p, transform: `translate3d(0, ${(1 - p) * 220}px, 0) scale(${0.92 + 0.08 * p})` }}>
        <TeamList f={f} at={B2} />
      </div>
    </AbsoluteFill>
  );
};

/* B3 · Flynn's card, cursor clicks Draft them */
const CLICK = B3 + 12;
const Flynn: React.FC = () => {
  const f = useF();
  if (f < B3 - 1 || f > B4 + 1) return null;
  const t = f - B3;
  const p = ease(t, 0, 10, 0, 1, EASE);
  const press = Math.max(0, 1 - Math.abs(f - CLICK) / 3);
  const done = ease(f, CLICK + 1, 6);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 330, textAlign: 'center', ...BIG, fontSize: 130, opacity: ease(t, 0, 6), transform: `translate3d(0, ${(1 - ease(t, 0, 10, 0, 1, EASE)) * 40}px, 0)` }}>
        Follows up.
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 700, display: 'flex', justifyContent: 'center', opacity: p, transform: `translate3d(0, ${(1 - p) * 160}px, 0) scale(${(0.9 + 0.1 * p) * (1 - 0.02 * press)})` }}>
        <div style={{ ...UI, width: 920, padding: '50px 52px' }}>
          <div style={{ fontWeight: 700, fontSize: 48, color: INK, letterSpacing: '-0.02em' }}>6 customers not contacted yet</div>
          <div style={{ fontSize: 34, color: '#6E6E73', marginTop: 12, lineHeight: 1.35 }}>I can draft a follow-up for each one for you to check.</div>
          <div style={{ display: 'flex', gap: 20, marginTop: 40 }}>
            <div style={{ width: 300, height: 100, borderRadius: 22, background: done > 0.5 ? '#34C759' : BLUE, color: WHITE, fontWeight: 600, fontSize: 38, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${1 - 0.05 * press})` }}>{done > 0.5 ? 'Drafted ✓' : 'Draft them'}</div>
            <div style={{ width: 300, height: 100, borderRadius: 22, border: '2px solid #D9D9DE', color: INK, fontWeight: 500, fontSize: 38, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>Review first</div>
          </div>
        </div>
      </div>
      <Img src={staticFile('bots/flynn-happy.svg')} style={{ position: 'absolute', left: 820, top: 560, width: 150, opacity: ease(t, 6, 8), transform: `rotate(10deg) translate3d(0, ${(1 - ease(t, 6, 12, 0, 1, EASE)) * 40}px, 0)` }} />
    </AbsoluteFill>
  );
};

/* B4 · ONE DASHBOARD — the real overview zooms up */
const Dash: React.FC = () => {
  const f = useF();
  if (f < B4 - 1 || f > END + 8) return null;
  const t = f - B4;
  const p = ease(t, 4, 16, 0, 1, EASE);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 330, textAlign: 'center' }}>
        {['One', 'dashboard.'].map((w, i) => (
          <div key={w} style={{ overflow: 'hidden' }}>
            <div style={{ ...BIG, fontSize: 150, transform: `translate3d(0, ${(1 - ease(t, i * 3, 10, 0, 1, EASE)) * 100}%, 0)`, color: i ? WHITE : 'rgba(255,255,255,0.6)' }}>{w}</div>
          </div>
        ))}
      </div>
      {/* the real overview at ~native size, tilted slightly, panning across chart → needs you → activity */}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 760, height: 640, perspective: 1800, opacity: p }}>
        <div style={{ position: 'absolute', top: 0, left: 60 - interpolate(t, [4, (END - B4) + 6], [0, 560], { ...clamp, easing: EASE_IO }), transform: `translate3d(0, ${(1 - p) * 160}px, 0) rotateX(${10 - 10 * p}deg) rotateY(-6deg)`, transformOrigin: '50% 50%' }}>
          <Card src="overview" w={1550} style={{ borderRadius: 32 }} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* C · the coming-soon page, rebuilt crisp, rises over the black */
const ComingSoon: React.FC = () => {
  const f = useF();
  if (f < END) return null;
  const t = f - END;
  const wipe = ease(t, 0, 12, 0, 1, EASE_IO);
  return (
    <AbsoluteFill style={{ background: '#FAFAFB', clipPath: `inset(${(1 - wipe) * 100}% 0 0 0 round ${(1 - wipe) * 80}px)` }}>
      <div style={{ position: 'absolute', left: 60, top: 120, opacity: ease(t, 8, 8) }}>
        <HMarkSvg size={70} color={INK} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 560, textAlign: 'center' }}>
        <div style={{ overflow: 'hidden', paddingBottom: 20 }}>
          <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 152, letterSpacing: '-0.065em', color: INK, lineHeight: 1, transform: `translate3d(0, ${(1 - ease(t, 8, 14, 0, 1, EASE)) * 100}%, 0)` }}>Coming soon.</div>
        </div>
        <div style={{ fontFamily: SF, fontSize: 48, color: '#6E6E73', marginTop: 10, opacity: ease(t, 14, 10), transform: `translate3d(0, ${(1 - ease(t, 14, 12, 0, 1, EASE)) * 20}px, 0)` }}>Your AI team for small business.</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 960, display: 'flex', justifyContent: 'center', gap: 24 }}>
        {BOTS.map((b, i) => {
          const p = snap(f, END + 16 + i * 2.5, 10);
          const bob = Math.sin((t + i * 7) / 9) * 6;
          return <Img key={b} src={staticFile(`bots/${b}-normal.svg`)} style={{ width: 120, height: 120, transform: `translate3d(0, ${(1 - Math.min(1, Math.max(0, p))) * 50 + bob}px, 0) scale(${Math.max(0, p)})`, filter: 'drop-shadow(0 14px 14px rgba(20,24,60,0.14))' }} />;
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1250, display: 'flex', justifyContent: 'center', opacity: ease(t, 14, 8) }}>
        <div style={{ padding: '30px 60px', borderRadius: 999, background: BLUE, color: WHITE, fontFamily: SF, fontWeight: 600, fontSize: 46, letterSpacing: '-0.01em', boxShadow: `0 20px 50px -18px ${BLUE}`, transform: `scale(${0.92 + 0.08 * ease(t, 14, 12, 0, 1, EASE)})` }}>Join the waitlist</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1420, textAlign: 'center', fontFamily: SF, fontWeight: 500, fontSize: 42, color: INK, opacity: ease(t, 22, 10) }}>harperlinks.com</div>
    </AbsoluteFill>
  );
};

const SFX: Cue[] = [
  ...BOTS.map((_, i) => ({ at: 2 + i * 3, src: `a-pop${i % 5}`, vol: 0.32, dur: 7 })),
  { at: B1 - 4, src: 'a-swish', vol: 0.45, dur: 11 },
  ...[0, 1, 2, 3, 4, 5].map((i) => ({ at: Math.round(B1 + 2 + i * 1.7), src: `a-tap${i % 5}`, vol: 0.16, dur: 5 })),
  { at: B2, src: 'a-swish', vol: 0.38, dur: 10 },
  { at: B3, src: 'a-swish', vol: 0.38, dur: 10 },
  { at: CLICK, src: 'a-click', vol: 0.5, dur: 3 },
  { at: CLICK + 1, src: 'a-bubble2', vol: 0.35, dur: 7 },
  { at: B4, src: 'a-swish', vol: 0.42, dur: 11 },
  { at: END, src: 'a-swish', vol: 0.45, dur: 11 },
  ...BOTS.map((_, i) => ({ at: Math.round(END + 16 + i * 2.5), src: `a-bubble${i % 4}`, vol: 0.2, dur: 6 })),
  { at: END + 14, src: 'a-chime', vol: 0.42, dur: 40 },
];

export const AdHLKinetic: React.FC<ReelProps> = ({ music, musicStart }) => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Meet />
    <OnDuty />
    <Team />
    <Flynn />
    <Dash />
    <ComingSoon />
    <Cursor keys={[{ f: B3 + 2, x: 820, y: 1300 }, { f: CLICK, x: 290, y: 1030, click: true }, { f: CLICK + 10, x: 380, y: 1140 }]} ripple="rgba(255,255,255,0.6)" bold />
    <Narration reel={R} />
    <SfxTrack list={SFX} />
    <Music src={music} startSec={musicStart} total={AD_HLK_TOTAL} vol={0.8} duckAmt={0.6} duck={VO_SPANS} />
  </AbsoluteFill>
);

export const _u = [EASE_IN];
