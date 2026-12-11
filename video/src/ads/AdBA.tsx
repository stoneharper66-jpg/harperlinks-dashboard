import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile } from 'remotion';
import { Cue, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';

/* HarperLinks — "Before / after" · 16:9 editorial split. Chaos → a sweeping divider → calm. Voice + sound design. */
const R = 'ba';
const C = [0, 1, 2, 3, 4].map((i) => vf(R, i) - 1);
export const AD_BA_TOTAL = voEnd(R) + 76;
import VOJ from '../../public/vo/vo2.json';
const DUR1 = Math.round(((VOJ as any)[R].chunks[1].dur as number) * 30);

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const RED = '#FF3B30';
const INK = '#111114';
const GREY = '#6E6E73';
const WHITE = '#FFFFFF';
const BOTS = ['riley', 'harper', 'flynn', 'sage', 'indi', 'darcy'];

const NOTES = [
  ['Missed call', '0412 ••• 381'], ['New message', 'Are you open Saturday?'], ['Quote request', 'Bathroom reno'], ['Missed call', '0433 ••• 902'],
  ['Instagram', '3 new comments'], ['New lead', 'Website form'], ['Reminder', 'Post something today'], ['Email', 'Invoice #1042'],
  ['Missed call', '0401 ••• 117'], ['New message', 'Can you call me back?'], ['New lead', 'Kitchen quote'], ['Review', 'Waiting for reply'],
];
const NOTE_AT = (i: number) => 6 + i * 6.5 + Math.max(0, i - 6) * -2.5; // speeds up
const WIPE = C[2] - 4;

/* ── chaos: a phone buried in notifications ── */
const Chaos: React.FC = () => {
  const f = useF();
  if (f > WIPE + 30) return null;
  const shake = f > C[1] && f < WIPE ? Math.sin(f * 2.1) * 3 : 0;
  const count = NOTES.filter((_, i) => f >= NOTE_AT(i)).length * 4 + (f > C[1] ? Math.floor((f - C[1]) * 0.8) : 0);
  return (
    <AbsoluteFill style={{ background: '#0B0B0F' }}>
      {/* the phone */}
      <div style={{ position: 'absolute', left: 1180, top: 90, width: 470, height: 900, borderRadius: 70, background: '#16171C', border: '3px solid #2C2D33', boxShadow: '0 40px 120px -30px rgba(255,59,48,0.35)', transform: `translateX(${shake}px)`, overflow: 'hidden' }}>
        <div style={{ textAlign: 'center', marginTop: 70, fontFamily: SF, color: 'rgba(255,255,255,0.9)', fontSize: 80, fontWeight: 300 }}>9:41</div>
        <div style={{ position: 'absolute', right: 30, top: 30, minWidth: 64, height: 46, borderRadius: 23, background: RED, color: WHITE, fontFamily: SF, fontWeight: 700, fontSize: 26, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 12px', opacity: count ? 1 : 0 }}>{count}</div>
        <div style={{ position: 'absolute', left: 22, right: 22, top: 210 }}>
          {NOTES.map((n, i) => {
            const p = ease(f, NOTE_AT(i), 10, 0, 1, EASE);
            if (p <= 0) return null;
            const newer = NOTES.filter((_, j) => j > i && f >= NOTE_AT(j)).length;
            return (
              <div key={i} style={{ position: 'absolute', left: 0, right: 0, top: newer * 92 * 0.86, transform: `translate3d(0, ${(1 - p) * -50}px, 0) scale(${1 - newer * 0.02})`, opacity: p * (1 - Math.max(0, newer - 6) * 0.3), padding: '16px 20px', borderRadius: 26, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.08)', fontFamily: SF }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: WHITE, fontSize: 21, fontWeight: 600 }}>{n[0]}<span style={{ color: n[0] === 'Missed call' ? RED : 'rgba(255,255,255,0.45)', fontWeight: 500 }}>{n[0] === 'Missed call' ? 'missed' : 'now'}</span></div>
                <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: 19, marginTop: 2 }}>{n[1]}</div>
              </div>
            );
          })}
        </div>
      </div>
      {/* left: words */}
      <div style={{ position: 'absolute', left: 130, top: 0, bottom: 0, width: 900, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: SF, color: WHITE }}>
        {f < C[1] - 2 && (
          <div style={{ fontSize: 92, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1, opacity: ease(f, 4, 14) * (1 - ease(f, C[1] - 10, 8)), transform: `translate3d(0, ${(1 - ease(f, 4, 16, 0, 1, EASE)) * 30}px, 0)` }}>
            Answering<br /><span style={{ color: 'rgba(255,255,255,0.45)' }}>everything.</span>
          </div>
        )}
        {f >= C[1] - 2 &&
          ['Every call.', 'Every message.', 'Every lead.'].map((w, i) => {
            const at = C[1] + Math.round((DUR1 / 3) * i);
            const p = ease(f, at, 8, 0, 1, EASE);
            const out = ease(f, WIPE - 6, 8, 0, 1, EASE_IN);
            return (
              <div key={w} style={{ fontSize: 104, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.04, opacity: p * (1 - out), transform: `translate3d(${(1 - p) * -60}px, 0, 0)`, color: i === 2 ? RED : WHITE }}>{w}</div>
            );
          })}
      </div>
    </AbsoluteFill>
  );
};

/* ── the sweep: a glowing divider crosses from right to left, calm white behind it ── */
const DONE = [
  { b: 'riley', t: 'Called back · 0412 ••• 381', s: 'Riley' },
  { b: 'harper', t: 'Booked · Saturday 10am', s: 'Harper' },
  { b: 'flynn', t: 'Quote sent · Bathroom reno', s: 'Flynn' },
  { b: 'sage', t: 'Replied to 3 comments', s: 'Sage' },
  { b: 'indi', t: 'Website form answered', s: 'Indi' },
  { b: 'darcy', t: 'Invoice #1042 followed up', s: 'Darcy' },
];
const Calm: React.FC = () => {
  const f = useF();
  if (f < WIPE - 1) return null;
  const sweep = ease(f, WIPE, 20, 0, 1, EASE_IO); // 0 → 1 across the frame (right to left)
  const x = 1920 * (1 - sweep);
  const t = f - WIPE;
  return (
    <AbsoluteFill style={{ clipPath: `inset(0 0 0 ${x}px)` }}>
      <AbsoluteFill style={{ background: '#FAFAFB' }} />
      <div style={{ position: 'absolute', left: 130, top: 0, bottom: 0, width: 760, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: SF }}>
        {f < C[3] - 2 ? (
          <div style={{ fontSize: 92, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.02, color: INK, opacity: ease(t, 10, 14) * (1 - ease(f, C[3] - 10, 8)), transform: `translate3d(0, ${(1 - ease(t, 10, 16, 0, 1, EASE)) * 30}px, 0)` }}>
            Hand it to your<br /><span style={{ color: BLUE }}>AI team.</span>
          </div>
        ) : (
          <div style={{ fontSize: 104, fontWeight: 800, letterSpacing: '-0.045em', lineHeight: 1.04, color: INK }}>
            {['Same day.', 'Nothing missed.'].map((w, i) => {
              const p = ease(f, C[3] + i * 18, 12, 0, 1, EASE);
              return <div key={w} style={{ opacity: p, transform: `translate3d(0, ${(1 - p) * 30}px, 0)`, color: i ? BLUE : INK }}>{w}</div>;
            })}
          </div>
        )}
      </div>
      {/* the same notifications, now handled, one per teammate */}
      <div style={{ position: 'absolute', left: 1040, top: 150, width: 760 }}>
        {DONE.map((d, i) => {
          const p = ease(t, 12 + i * 4, 14, 0, 1, EASE);
          const tick = ease(t, 18 + i * 4, 8, 0, 1, EASE_IO);
          return (
            <div key={d.b} style={{ display: 'flex', alignItems: 'center', gap: 20, padding: '18px 24px', marginBottom: 16, borderRadius: 24, background: WHITE, boxShadow: '0 16px 40px -20px rgba(30,40,90,0.3)', opacity: p, transform: `translate3d(${(1 - p) * 60}px, 0, 0)`, fontFamily: SF }}>
              <Img src={staticFile(`bots/${d.b}-normal.svg`)} style={{ width: 62, height: 62 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 27, fontWeight: 600, color: INK }}>{d.t}</div>
                <div style={{ fontSize: 20, color: GREY }}>{d.s} · just now</div>
              </div>
              <svg width={40} height={40} viewBox="0 0 40 40"><circle cx={20} cy={20} r={18} fill="#34C759" /><path d="M12.5 20.5 L18 26 L28 15" fill="none" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={24} strokeDashoffset={24 * (1 - tick)} /></svg>
            </div>
          );
        })}
      </div>
      {/* the divider itself */}
      {sweep < 1 && <div style={{ position: 'absolute', left: x - 3, top: 0, bottom: 0, width: 6, background: BLUE, boxShadow: `0 0 40px 10px ${BLUE}99` }} />}
    </AbsoluteFill>
  );
};

/* ── end: logo, coming soon, waitlist ── */
const End: React.FC = () => {
  const f = useF();
  const at = C[4] - 10;
  if (f < at) return null;
  const t = f - at;
  const inn = ease(t, 0, 14, 0, 1, EASE_IO);
  const p = (d: number, l = 16) => ease(t, d, l, 0, 1, EASE);
  return (
    <AbsoluteFill style={{ background: '#FAFAFB', opacity: inn, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30, fontFamily: SF }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, opacity: p(6), transform: `translate3d(0, ${(1 - p(6)) * 24}px, 0)` }}>
        <HMarkSvg size={84} color={INK} />
        <span style={{ fontWeight: 600, fontSize: 84, letterSpacing: '-0.04em', color: INK }}>HarperLinks</span>
      </div>
      <div style={{ fontSize: 40, color: GREY, opacity: p(12) }}>Your AI team. Coming soon.</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, marginTop: 10, opacity: p(20), transform: `scale(${0.94 + 0.06 * p(20)})` }}>
        <div style={{ padding: '24px 54px', borderRadius: 999, background: BLUE, color: WHITE, fontWeight: 600, fontSize: 38, boxShadow: `0 20px 50px -18px ${BLUE}` }}>Join the waitlist</div>
        <div style={{ fontSize: 34, fontWeight: 500, color: INK }}>harperlinks.com</div>
      </div>
    </AbsoluteFill>
  );
};

const SFX: Cue[] = [
  ...NOTES.map((_, i) => ({ at: Math.round(NOTE_AT(i)), src: `a-ding${i % 4}`, vol: 0.26 + Math.min(0.14, i * 0.012), dur: 12 })),
  ...[0, 1, 2].map((i) => ({ at: C[1] + Math.round((DUR1 / 3) * i), src: `a-knock${i + 1}`, vol: 0.4, dur: 6 })),
  { at: WIPE - 4, src: 'a-wipe', vol: 0.55, dur: 28 },
  { at: WIPE + 18, src: 'a-calm', vol: 0.32, dur: 50 },
  ...DONE.map((_, i) => ({ at: WIPE + 18 + i * 4, src: `a-glass${i % 6}`, vol: 0.28, dur: 8 })),
  { at: C[3] + 18, src: 'a-success', vol: 0.32, dur: 28 },
  { at: C[4] - 12, src: 'a-air1', vol: 0.4, dur: 18 },
  { at: C[4] + 10, src: 'a-sparkle', vol: 0.25, dur: 26 },
];

export const AdBA: React.FC<{ vo?: boolean }> = ({ vo = true }) => (
  <AbsoluteFill style={{ background: '#0B0B0F' }}>
    <Chaos />
    <Calm />
    <End />
    {vo && <Narration reel={R} />}
    <SfxTrack list={SFX} />
  </AbsoluteFill>
);

export const _u = [interpolate, clamp, BOTS];
