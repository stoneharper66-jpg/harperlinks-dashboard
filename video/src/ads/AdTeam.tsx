import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useVideoConfig } from 'remotion';
import { Cue, Cursor } from '../reels/apple';
import { EASE, EASE_IO, SfxTrack, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';
import { WHO } from './AdIntro';
import BEATS from './team-beats.json';

/* HarperLinks — "AI Team" highlight, beat-driven (164 BPM). Something lands on every beat:
   shape morphs on every 8th beat, and pops, ticks, counters, ripples and bounces on the beats between.
   Frame 1 is the cover (thumbnail) and is already moving. Same template for all six teammates. */
export const TEAM_TOTAL = 492; // 16.4s in 30fps units

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const WHITE = '#FFFFFF';
const INK = '#111114';
const GREY = '#6E6E73';
const GREEN = '#1FA855';
const BACK = Easing.bezier(0.34, 1.56, 0.64, 1); // gentle overshoot for objects (not text)

const BT = BEATS as number[];
const PERIOD = BT[1] - BT[0];
/* frame of beat k (fractional k = between beats; past the end continues the grid) */
const bf = (k: number) => {
  const i = Math.floor(k);
  const base = i < BT.length ? BT[Math.max(0, i)] : BT[BT.length - 1] + (i - BT.length + 1) * PERIOD;
  return (base + (k - i) * PERIOD) * 30;
};
const pop = (f: number, k: number, d = 8) => ease(f, bf(k), d, 0, 1, BACK);
const fade = (f: number, k: number, d = 7) => ease(f, bf(k), d, 0, 1, EASE);
/* decaying pulse after the most recent beat (0 → 1 right on the beat) */
const pulse = (f: number, from = 0, to = 99) => {
  let last = -1;
  for (let k = from; k <= to && k < BT.length; k++) if (bf(k) <= f) last = k;
  return last < 0 ? 0 : Math.exp(-(f - bf(last)) / 2.6);
};

const CHIPS: Record<string, string[]> = {
  riley: ['Calls', 'Texts', 'Enquiries', '24/7'],
  harper: ['Bookings', 'Reminders', 'Reschedules', '24/7'],
  flynn: ['Leads', 'Follow-ups', 'Quotes', 'Sales'],
  sage: ['Posts', 'Reels', 'Comments', 'Scheduling'],
  indi: ['Pages', 'Prices', 'Photos', 'Updates'],
  darcy: ['Reports', 'Revenue', 'Insights', 'Weekly'],
};

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixC = (a: RGB, b: RGB, p: number) => a.map((u, i) => Math.round(u + (b[i] - u) * p)) as RGB;
const rgb = (c: RGB) => `rgb(${c.join(',')})`;
const tint = (c: string, p: number) => rgb(mixC(hex(c), hex(WHITE), p));

type Panel = 'feed' | 'chat' | 'stat';
type Shape = { x: number; y: number; w: number; h: number; r: number };
type ST = Record<'cover' | Panel | 'end', Shape>;
const SH_L: ST = {
  cover: { x: 1100, y: 210, w: 640, h: 640, r: 320 },
  feed: { x: 1000, y: 255, w: 760, h: 570, r: 36 },
  chat: { x: 1140, y: 200, w: 480, h: 680, r: 60 },
  stat: { x: 1070, y: 230, w: 620, h: 620, r: 160 },
  end: { x: 740, y: 690, w: 440, h: 118, r: 59 },
};
const SH_P: ST = {
  cover: { x: 200, y: 960, w: 680, h: 680, r: 340 },
  feed: { x: 100, y: 820, w: 880, h: 620, r: 40 },
  chat: { x: 250, y: 780, w: 580, h: 720, r: 64 },
  stat: { x: 170, y: 790, w: 740, h: 740, r: 190 },
  end: { x: 320, y: 1290, w: 440, h: 118, r: 59 },
};
const useLand = () => {
  const { width, height } = useVideoConfig();
  return width > height;
};
const useSH = () => (useLand() ? SH_L : SH_P);

/* scenes start on beats 0, 8, 16, 24, 32 — the shape morph lands exactly on that beat */
const K = [0, 8, 16, 24, 32];
const MORPH = 7; // frames
const sceneOf = (f: number) => {
  let s = 0;
  for (let i = 1; i < K.length; i++) if (f >= bf(K[i]) - MORPH) s = i;
  return s;
};
const shapeFor = (S: ST, order: Panel[], s: number) => (s === 0 ? S.cover : s === 4 ? S.end : S[order[s - 1]]);
/* the hero shape's keyframes: every step lands exactly on a beat */
type KF = { k: number; r: Shape; m: number };
const keyframes = (S: ST, order: Panel[], land: boolean): KF[] => {
  const z = land ? 1 : 1.18;
  const out: KF[] = [{ k: 0, r: S.cover, m: 0 }, { k: 4, r: { ...S.cover, r: S.cover.w * 0.27 }, m: 6 }];
  order.forEach((type, i) => {
    const k = K[i + 1];
    const s = S[type];
    const top = (h: number): Shape => ({ ...s, h: Math.min(s.h, h) });
    if (type === 'feed') {
      out.push({ k, r: top(150 * z), m: MORPH });
      [0, 1, 2].forEach((j) => out.push({ k: k + 2 + j, r: top((150 + 128 * (j + 1)) * z), m: 6 }));
    } else if (type === 'chat') {
      out.push({ k, r: top(150 * z), m: MORPH });
      out.push({ k: k + 2, r: top(300 * z), m: 6 });
      out.push({ k: k + 4, r: top(455 * z), m: 6 });
      out.push({ k: k + 5, r: s, m: 6 });
    } else {
      const d = Math.min(s.w, s.h) * 0.8;
      out.push({ k, r: { x: s.x + s.w / 2 - d / 2, y: s.y + s.h / 2 - d / 2, w: d, h: d, r: d / 2 }, m: MORPH });
      out.push({ k: k + 3, r: s, m: 6 });
    }
  });
  out.push({ k: K[4], r: S.end, m: MORPH });
  return out;
};
const rectAt = (f: number, list: KF[]): Shape => {
  let i = 0;
  for (let j = 1; j < list.length; j++) if (f >= bf(list[j].k) - list[j].m) i = j;
  if (i === 0) return list[0].r;
  const p = ease(f, bf(list[i].k) - list[i].m, list[i].m, 0, 1, EASE_IO);
  const a = list[i - 1].r, b = list[i].r;
  const L = (u: number, v: number) => u + (v - u) * p;
  return { x: L(a.x, b.x), y: L(a.y, b.y), w: L(a.w, b.w), h: L(a.h, b.h), r: L(a.r, b.r) };
};
/* content visibility for scene s: in from its landing, out just before the next morph starts */
const vis = (f: number, s: number) => {
  const a = s === 0 ? -99 : bf(K[s]) - 1;
  const e = s < 4 ? bf(K[s + 1]) - MORPH : 99999;
  if (f < a || f > e) return 0;
  return 1 - ease(f, e - 3, 3);
};

const CLICK_K = 37;

/* ───── pieces ───── */
const Tick: React.FC<{ p: number; size: number; color?: string }> = ({ p, size, color = WHITE }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5 10 17.5 19 7" strokeDasharray={22} strokeDashoffset={22 * (1 - p)} />
  </svg>
);
const Bot: React.FC<{ b: string; size: number; mood?: string; style?: React.CSSProperties }> = ({ b, size, mood = 'happy', style }) => (
  <Img src={staticFile(`bots/${b}-${mood}.svg`)} style={{ width: size, height: size, display: 'block', ...style }} />
);
const popStyle = (p: number, dy = 24): React.CSSProperties => ({ opacity: Math.min(1, p * 1.6), transform: `translate3d(0, ${(1 - p) * dy}px, 0) scale(${0.85 + 0.15 * p})` });
const textIn = (p: number, dy = 30): React.CSSProperties => ({ opacity: p, transform: `translate3d(0, ${(1 - p) * dy}px, 0)` });
const Shine: React.FC<{ f: number; k: number }> = ({ f, k }) => {
  const p = ease(f, bf(k), 10, 0, 1, EASE_IO);
  if (p <= 0 || p >= 1) return null;
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: `linear-gradient(105deg, rgba(255,255,255,0) ${p * 140 - 40}%, rgba(255,255,255,0.65) ${p * 140 - 25}%, rgba(255,255,255,0) ${p * 140 - 10}%)` }} />;
};

/* content is laid out on the scene's final rect and revealed by the live shape */
const InShape: React.FC<{ s: Shape; cur: Shape; op: number; children: React.ReactNode }> = ({ s, cur, op, children }) => {
  const z = useLand() ? 1 : 1.18;
  const t = Math.max(0, cur.y - s.y), l = Math.max(0, cur.x - s.x);
  const rr = Math.max(0, s.x + s.w - (cur.x + cur.w)), b = Math.max(0, s.y + s.h - (cur.y + cur.h));
  return (
    <div style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, opacity: op, clipPath: `inset(${t}px ${rr}px ${b}px ${l}px round ${cur.r}px)` }}>
      <div style={{ width: s.w / z, height: s.h / z, transform: `scale(${z})`, transformOrigin: '0 0', position: 'relative' }}>{children}</div>
    </div>
  );
};
const Head: React.FC<{ f: number; k: number; text: string; op: number }> = ({ f, k, text, op }) => {
  const land = useLand();
  const ls = text.split('\n');
  const size = land ? 116 : Math.min(124, 880 / (Math.max(...ls.map((l) => l.length)) * 0.6));
  return (
    <div style={land ? { position: 'absolute', left: 130, top: 0, bottom: 0, width: 800, display: 'flex', flexDirection: 'column', justifyContent: 'center', opacity: op } : { position: 'absolute', left: 90, right: 90, top: 380, opacity: op }}>
      <div style={{ fontFamily: SF, fontWeight: 800, fontSize: size, letterSpacing: '-0.05em', lineHeight: 1.0, color: WHITE, whiteSpace: 'nowrap' }}>
        {ls.map((l, i) => <div key={i} style={textIn(fade(f, k + i * 0.5, 8), 34)}>{l}</div>)}
      </div>
    </div>
  );
};

/* ───── panels: one event per beat ───── */
type W = (typeof WHO)[string];
const Feed: React.FC<{ w: W; f: number; k: number }> = ({ w, f, k }) => (
  <div style={{ padding: '46px 50px', fontFamily: SF }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
      <Bot b={w.b} size={64} mood="normal" />
      <div style={{ flex: 1, fontSize: 34, fontWeight: 800, color: INK, letterSpacing: '-0.02em' }}>{w.feed.title}</div>
      {(() => {
        /* on beat k+6 the Live badge morphs into a solid "3 done" pill */
        const m = ease(f, bf(k + 6), 6, 0, 1, BACK);
        return (
          <div style={{ position: 'relative', height: 40, width: 112 + 36 * Math.min(1, m), borderRadius: 99, background: rgb(mixC(hex('#E9F8EE'), hex(w.c), Math.min(1, m))), color: m > 0.5 ? WHITE : GREEN, fontSize: 22, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', transform: `scale(${1 + 0.18 * Math.max(0, 1 - Math.abs(f - bf(k + 6)) / 5)})` }}>
            {m > 0.5 ? '3 done ✓' : '● Live'}
          </div>
        );
      })()}
    </div>
    {w.feed.rows.map(([a, b, c], j) => {
      const tk = ease(f, bf(k + 3 + j), 7, 0, 1, EASE_IO);
      return (
        <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 26, padding: '22px 24px', borderRadius: 22, background: '#F5F6F8', ...popStyle(pop(f, k + 2 + j), 30) }}>
          <div style={{ width: 54, height: 54, borderRadius: 27, background: rgb(mixC(hex('#E1E3E8'), hex(w.c), tk)), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transform: `scale(${1 + 0.2 * Math.max(0, 1 - Math.abs(f - bf(k + 3 + j)) / 5)})` }}>
            <Tick p={tk} size={30} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 29, fontWeight: 700, color: INK }}>{a}</div>
            <div style={{ fontSize: 23, color: GREY, marginTop: 2 }}>{b}</div>
          </div>
          <div style={{ fontSize: 22, fontWeight: 600, color: GREY }}>{c}</div>
        </div>
      );
    })}
  </div>
);
const Heart: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="#E5484D"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 3 5 6.4 5c2 0 3.4 1.1 4.1 2.4h3C14.2 6.1 15.6 5 17.6 5 21 5 23.1 8.5 21.6 11.8 19.5 16.4 12 21 12 21z" /></svg>
);
const Chat: React.FC<{ w: W; f: number; k: number }> = ({ w, f, k }) => {
  const at = [k + 2, k + 4, k + 5];
  return (
    <div style={{ fontFamily: SF, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '44px 34px 22px', display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #F0F1F4' }}>
        <Bot b={w.b} size={58} mood="normal" />
        <div>
          <div style={{ fontSize: 28, fontWeight: 800, color: INK }}>{w.n}</div>
          <div style={{ fontSize: 20, color: GREEN, fontWeight: 600 }}>{w.chat.title} · online</div>
        </div>
      </div>
      <div style={{ flex: 1, padding: '30px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {w.chat.msgs.map(([ai, m], j) => {
          const showTyping = j === 1 && f >= bf(k + 3) && f < bf(k + 4);
          const p = pop(f, at[j]);
          return (
            <React.Fragment key={j}>
              {showTyping && (
                <div style={{ alignSelf: ai ? 'flex-start' : 'flex-end', display: 'flex', gap: 7, padding: '18px 22px', borderRadius: 24, background: ai ? tint(w.c, 0.86) : '#F0F1F4', ...popStyle(pop(f, k + 3, 6), 10) }}>
                  {[0, 1, 2].map((q) => <div key={q} style={{ width: 11, height: 11, borderRadius: 6, background: ai ? w.c : '#9A9AA2', opacity: 0.35 + 0.65 * Math.abs(Math.sin((f + q * 3) / 3)) }} />)}
                </div>
              )}
              {f >= bf(at[j]) && (
                <div style={{ position: 'relative', alignSelf: ai ? 'flex-start' : 'flex-end', maxWidth: '84%', padding: '18px 22px', borderRadius: 26, borderBottomLeftRadius: ai ? 8 : 26, borderBottomRightRadius: ai ? 26 : 8, background: ai ? w.c : '#F0F1F4', color: ai ? WHITE : INK, fontSize: 25, fontWeight: 500, lineHeight: 1.3, transformOrigin: ai ? '0% 100%' : '100% 100%', ...popStyle(p, 18) }}>
                  {m}
                  {j === 1 && (
                    <div style={{ position: 'absolute', right: -12, bottom: -14, width: 44, height: 44, borderRadius: 22, background: WHITE, boxShadow: '0 6px 16px rgba(0,0,0,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', ...popStyle(pop(f, k + 6), 8) }}>
                      <Heart size={26} />
                    </div>
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
const fmt = (v: number) => Math.round(v).toLocaleString('en-AU');
const Stat: React.FC<{ w: W; f: number; k: number }> = ({ w, f, k }) => {
  const s = w.stat;
  const steps = [0.22, 0.48, 0.72, 0.9, 1];
  let v = 0;
  steps.forEach((st, j) => { const prev = j ? steps[j - 1] : 0; v = Math.max(v, prev + (st - prev) * ease(f, bf(k + 2 + j), 6, 0, 1, EASE)); });
  const BARS = [0.35, 0.5, 0.44, 0.62, 0.7, 0.84, 1];
  const str = `${s.pre ?? ''}${fmt(s.value)}${s.suf ?? ''}`;
  return (
    <div style={{ fontFamily: SF, height: '100%', padding: '56px 60px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, ...popStyle(pop(f, k + 3), 12) }}>
        <Bot b={w.b} size={60} mood="normal" />
        <div style={{ fontSize: 26, fontWeight: 700, color: GREY }}>{w.role}</div>
      </div>
      <div style={{ fontSize: str.length > 5 ? 108 : 132, fontWeight: 800, letterSpacing: '-0.055em', color: INK, marginTop: 18, lineHeight: 1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', transform: `scale(${1 + 0.05 * pulse(f, k + 2, k + 6)})`, transformOrigin: '50% 50%' }}>
        {s.pre}{fmt(s.value * v)}<span style={{ fontSize: 74 }}>{s.suf}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 10 }}>
        <div style={{ fontSize: 30, color: GREY }}>{s.label}</div>
        <div style={{ padding: '6px 14px', borderRadius: 99, background: '#E9F8EE', color: GREEN, fontSize: 22, fontWeight: 800, ...popStyle(pop(f, k + 6), 10) }}>▲</div>
      </div>
      <div style={{ flex: 1, alignSelf: 'stretch', display: 'flex', alignItems: 'flex-end', gap: 14 }}>
        {BARS.map((h, j) => {
          const g = ease(f, bf(k + 2 + Math.min(4, Math.floor(j * 0.7))), 8, 0, 1, BACK);
          return <div key={j} style={{ flex: 1, height: `${h * 100 * g}%`, borderRadius: 12, background: j === BARS.length - 1 ? w.c : tint(w.c, 0.78) }} />;
        })}
      </div>
    </div>
  );
};

/* ───── layers ───── */
const Background: React.FC<{ w: W }> = ({ w }) => {
  const f = useF();
  const S = useSH();
  const e = S.end;
  const p = ease(f, bf(K[4]) - MORPH, MORPH + 6, 0, 1, EASE_IO);
  const rad = p > 0 ? 60 + 2300 * p : 0;
  const glow = 0.14 + 0.08 * pulse(f, 0, 31);
  return (
    <AbsoluteFill style={{ background: w.c }}>
      <div style={{ position: 'absolute', left: -380 + Math.sin(f / 40) * 120, top: -520, width: 1700, height: 1300, borderRadius: '50%', background: `radial-gradient(closest-side, rgba(255,255,255,${glow}), rgba(255,255,255,0))` }} />
      <div style={{ position: 'absolute', right: -520 + Math.cos(f / 50) * 130, bottom: -640, width: 1600, height: 1300, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(0,0,0,0.16), rgba(0,0,0,0))' }} />
      <div style={{ position: 'absolute', left: e.x + e.w / 2 - rad, top: e.y + e.h / 2 - rad, width: rad * 2, height: rad * 2, borderRadius: '50%', background: '#FAFAFB' }} />
    </AbsoluteFill>
  );
};

/* a soft ring leaves the shape on every beat */
const Rings: React.FC<{ w: W }> = ({ w }) => {
  const f = useF();
  const S = useSH();
  const s = sceneOf(f);
  if (s >= 4) return null;
  const sh = shapeFor(S, w.order, s);
  const cx = sh.x + sh.w / 2, cy = sh.y + sh.h / 2;
  const out: React.ReactNode[] = [];
  for (let k = 0; k < 32; k++) {
    const d = f - bf(k);
    if (d < 0 || d > 16) continue;
    const p = d / 16;
    const grow = 30 + 220 * (1 - Math.pow(1 - p, 2));
    out.push(<div key={k} style={{ position: 'absolute', left: cx - sh.w / 2 - grow, top: cy - sh.h / 2 - grow, width: sh.w + grow * 2, height: sh.h + grow * 2, borderRadius: sh.r + grow, border: `3px solid rgba(255,255,255,${0.32 * (1 - p)})` }} />);
  }
  return <>{out}</>;
};

const Hero: React.FC<{ w: W }> = ({ w }) => {
  const f = useF();
  const S = useSH();
  const land = useLand();
  const s = sceneOf(f);
  const cur = rectAt(f, keyframes(S, w.order, land));
  const p = s === 4 ? ease(f, bf(K[4]) - MORPH, MORPH, 0, 1, EASE_IO) : 1;
  const cx = S.end.x + S.end.w / 2;
  let x = cur.x, wd = cur.w;
  const y = cur.y, h = cur.h, r = cur.r;
  let bg = s === 4 ? rgb(mixC(hex(WHITE), hex(BLUE), p)) : WHITE;
  let scale = 1;
  let label: React.ReactNode = null;
  if (s === 4 && p >= 1) {
    const c = bf(CLICK_K);
    const toCircle = ease(f, c + 1, 7, 0, 1, EASE_IO);
    const toPill = ease(f, bf(CLICK_K + 2), 9, 0, 1, BACK);
    const W0 = 440, H0 = 118, W2 = 660;
    wd = toPill > 0 ? H0 + (W2 - H0) * toPill : W0 + (H0 - W0) * toCircle;
    x = cx - wd / 2;
    bg = rgb(mixC(hex(BLUE), hex('#34C759'), ease(f, c + 4, 5)));
    scale = 1 - 0.07 * Math.max(0, 1 - Math.abs(f - c) / 3);
    const tick = ease(f, bf(CLICK_K + 1), 6, 0, 1, EASE_IO);
    label =
      toCircle < 0.4 ? <span style={{ opacity: fade(f, K[4] + 3, 6) * (1 - toCircle * 2.5) }}>Hire {w.n}</span>
        : toPill < 0.35 ? <Tick p={tick} size={52} />
          : <span style={{ opacity: Math.min(1, (toPill - 0.35) / 0.5) }}>{w.n}’s on your team ✓</span>;
  }
  const sh = s === 4 ? 0.5 : 1;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: wd, height: h, borderRadius: r, background: bg, transform: `scale(${scale})`, boxShadow: `0 ${50 * sh}px ${110 * sh}px -${40 * sh}px rgba(0,0,0,${0.35 * sh})`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: WHITE, fontFamily: SF, fontWeight: 600, fontSize: 42, whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {label}
    </div>
  );
};

const Brand: React.FC = () => {
  const f = useF();
  const land = useLand();
  const o = 1 - ease(f, bf(K[4]) - MORPH, 4);
  return (
    <div style={{ position: 'absolute', left: land ? 130 : 90, top: land ? 70 : 235, display: 'flex', alignItems: 'center', gap: 14, opacity: o }}>
      <HMarkSvg size={40} color={WHITE} />
      <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 36, letterSpacing: '-0.035em', color: WHITE }}>HarperLinks</div>
    </div>
  );
};

/* the cover — complete on frame 1 (thumbnail), then something new on every beat */
const Cover: React.FC<{ w: W }> = ({ w }) => {
  const f = useF();
  const land = useLand();
  const S = useSH();
  const op = vis(f, 0);
  if (op <= 0) return null;
  const s = S.cover;
  const bounce = pulse(f, 0, 7);
  const chips = CHIPS[w.b];
  const wink = f >= bf(6) && f < bf(7);
  return (
    <AbsoluteFill style={{ opacity: op }}>
      <div style={{ position: 'absolute', left: land ? 130 : 90, top: land ? 0 : 360, bottom: land ? 0 : undefined, width: 900, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: SF, color: WHITE }}>
        <div style={{ fontSize: land ? 34 : 36, fontWeight: 700, letterSpacing: '0.12em', opacity: 0.85 }}>MEET YOUR AI TEAM · 0{w.i}/06</div>
        <div style={{ fontSize: land ? 280 : 250, fontWeight: 800, letterSpacing: '-0.06em', lineHeight: 0.92, marginTop: 14, transform: `scale(${1 + 0.02 * pulse(f, 5, 5)})`, transformOrigin: '0% 60%' }}>{w.n}</div>
        <div style={{ fontSize: land ? 64 : 62, fontWeight: 700, letterSpacing: '-0.03em', marginTop: 20 }}>{w.cover}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, marginTop: 30 }}>
          {chips.map((c, j) => (
            <div key={c} style={{ padding: '12px 26px', borderRadius: 99, background: 'rgba(255,255,255,0.2)', border: '2px solid rgba(255,255,255,0.35)', fontSize: 32, fontWeight: 700, ...popStyle(pop(f, 1 + j), 20) }}>{c}</div>
          ))}
        </div>
      </div>
      <InShape s={s} cur={rectAt(f, keyframes(S, w.order, land))} op={1}>
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Bot b={w.b} size={land ? 400 : 370} mood={wink ? 'wink' : 'happy'} style={{ transform: `translate3d(0, ${-26 * bounce + Math.sin(f / 9) * 5}px, 0) scale(${1 + 0.05 * bounce}, ${1 - 0.04 * bounce})` }} />
        </div>
        <div style={{ position: 'absolute', left: '50%', bottom: 60, transform: 'translateX(-50%)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 22px', borderRadius: 99, background: '#E9F8EE', color: GREEN, fontFamily: SF, fontSize: 28, fontWeight: 800, whiteSpace: 'nowrap', ...popStyle(pop(f, 5), 14) }}>
            <div style={{ width: 14, height: 14, borderRadius: 7, background: GREEN }} /> Online
          </div>
        </div>
      </InShape>
    </AbsoluteFill>
  );
};

const PanelScene: React.FC<{ w: W; s: 1 | 2 | 3 }> = ({ w, s }) => {
  const f = useF();
  const S = useSH();
  const land = useLand();
  const op = vis(f, s);
  if (op <= 0) return null;
  const k = K[s];
  const type = w.order[s - 1];
  const P = type === 'feed' ? Feed : type === 'chat' ? Chat : Stat;
  return (
    <>
      <Head f={f} k={k + 1} text={w[type].h} op={op} />
      <InShape s={S[type]} cur={rectAt(f, keyframes(S, w.order, land))} op={op * fade(f, k, 3)}>
        <P w={w} f={f} k={k} />
        <Shine f={f} k={k + 7} />
      </InShape>
    </>
  );
};

const Confetti: React.FC<{ w: W; cx: number; cy: number }> = ({ w, cx, cy }) => {
  const f = useF();
  const d = f - bf(CLICK_K + 3);
  if (d < 0 || d > 40) return null;
  const cols = [w.c, BLUE, '#34C759', '#F5B700', '#E5468F', PURPLE_C];
  return (
    <>
      {Array.from({ length: 26 }).map((_, i) => {
        const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
        const v = 16 + (i % 5) * 3.2;
        const x = cx + Math.cos(a) * v * d;
        const y = cy + Math.sin(a) * v * d * 0.8 + 0.5 * 0.9 * d * d;
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: i % 2 ? 14 : 10, height: i % 2 ? 8 : 16, borderRadius: 3, background: cols[i % cols.length], opacity: 1 - d / 40, transform: `rotate(${d * (8 + i)}deg)` }} />;
      })}
    </>
  );
};
const PURPLE_C = '#8056E8';

const End: React.FC<{ w: W }> = ({ w }) => {
  const f = useF();
  const land = useLand();
  const S = useSH();
  if (f < bf(K[4]) - 2) return null;
  const k = K[4];
  const wink = f >= bf(41) && f < bf(42);
  const hop = pulse(f, 41, 41);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: land ? 120 : 90, top: land ? 70 : 235, display: 'flex', alignItems: 'center', gap: 14, ...textIn(fade(f, k, 6), 10) }}>
        <HMarkSvg size={40} color={INK} />
        <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 36, letterSpacing: '-0.035em', color: INK }}>HarperLinks</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: land ? 130 : 600, display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: SF }}>
        <Bot b={w.b} size={170} mood={wink ? 'wink' : 'happy'} style={{ ...popStyle(pop(f, k), 40), translate: `0 ${-24 * hop}px` }} />
        <div style={{ fontWeight: 800, fontSize: 132, letterSpacing: '-0.06em', color: INK, lineHeight: 1, marginTop: 24, ...textIn(fade(f, k + 1, 8), 34) }}>Available now.</div>
        <div style={{ fontSize: 44, fontWeight: 600, color: GREY, marginTop: 18, letterSpacing: '-0.02em', ...textIn(fade(f, k + 2, 8), 20) }}>
          <span style={{ color: w.c, fontWeight: 800 }}>{w.n}</span> · {w.end}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: land ? 850 : 1460, textAlign: 'center', fontFamily: SF, fontWeight: 500, fontSize: 38, color: INK, ...textIn(fade(f, k + 3, 8), 14) }}>harperlinks.com</div>
      <Confetti w={w} cx={S.end.x + S.end.w / 2} cy={S.end.y + S.end.h / 2} />
    </AbsoluteFill>
  );
};

export const AdTeam: React.FC<{ who: string }> = ({ who }) => {
  const w = WHO[who];
  const land = useLand();
  const c = bf(CLICK_K);
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <Background w={w} />
      <Brand />
      <Hero w={w} />
      <Cover w={w} />
      <PanelScene w={w} s={1} />
      <PanelScene w={w} s={2} />
      <PanelScene w={w} s={3} />
      <End w={w} />
      <Cursor keys={land ? [{ f: bf(35), x: 1360, y: 980 }, { f: c, x: 990, y: 755, click: true }, { f: bf(40), x: 1330, y: 820 }] : [{ f: bf(35), x: 900, y: 1660 }, { f: c, x: 570, y: 1355, click: true }, { f: bf(40), x: 860, y: 1440 }]} ripple="rgba(47,107,242,0.45)" bold />
      <SfxTrack list={SFX(w)} />
    </AbsoluteFill>
  );
};

/* premium, restrained sound design — every cue sits on the frame of its visual hit */
const SFX = (w: W): Cue[] => {
  /* half-frame precision (renders at 60fps); +1 cancels SfxTrack's built-in 1-frame AAC lead,
     because these videos get their audio from a lossless render muxed in a single encode */
  const at = (k: number, off = 0) => Math.max(0, Math.round((bf(k) + off) * 2) / 2 + 1);
  const L: Cue[] = [
    { at: 1, src: 'p-sub', vol: 0.45, dur: 8 },
    ...[0, 1, 2, 3].map((j) => ({ at: at(1 + j), src: `p-pop${j}`, vol: 0.3, dur: 6 })),
    { at: at(4, -6), src: 'p-morph1', vol: 0.26, dur: 11 },
    { at: at(5), src: 'p-tick2', vol: 0.3, dur: 3 },
    { at: at(6), src: 'p-blip', vol: 0.28, dur: 3 },
  ];
  w.order.forEach((type, i) => {
    const k = K[i + 1];
    L.push({ at: at(k, -6), src: `p-morph${[0, 2, 3][i]}`, vol: 0.38, dur: 11 }, { at: at(k), src: 'p-sub', vol: 0.32, dur: 8 });
    if (type === 'feed') {
      [0, 1, 2].forEach((j) => L.push({ at: at(k + 2 + j), src: `p-pop${j}`, vol: 0.22, dur: 6 }, { at: at(k + 3 + j), src: `p-tick${j + 1}`, vol: 0.3, dur: 3 }));
      L.push({ at: at(k + 6), src: 'p-done', vol: 0.3, dur: 26 });
    } else if (type === 'chat') {
      [k + 2, k + 4, k + 5].forEach((kk, j) => L.push({ at: at(kk), src: w.chat.msgs[j][0] ? 'p-msg2' : 'p-msg', vol: 0.3, dur: 5 }));
      L.push({ at: at(k + 3), src: 'p-type', vol: 0.3, dur: 10 }, { at: at(k + 6), src: 'p-pop3', vol: 0.26, dur: 6 });
    } else {
      [0, 1, 2, 3, 4].forEach((j) => L.push({ at: at(k + 2 + j), src: `p-tick${j}`, vol: 0.3, dur: 3 }));
      L.push({ at: at(k + 3, -6), src: 'p-morph1', vol: 0.22, dur: 11 }, { at: at(k + 6), src: 'p-done', vol: 0.26, dur: 26 });
    }
  });
  L.push(
    { at: at(K[4], -8), src: 'p-whoosh', vol: 0.4, dur: 18 },
    { at: at(K[4]), src: 'p-sub', vol: 0.35, dur: 8 },
    { at: at(K[4]), src: 'p-pop1', vol: 0.24, dur: 6 },
    { at: at(K[4] + 3), src: 'p-tick3', vol: 0.26, dur: 3 },
    { at: at(CLICK_K), src: 'p-click', vol: 0.45, dur: 2 },
    { at: at(CLICK_K + 1), src: 'p-done', vol: 0.3, dur: 26 },
    { at: at(CLICK_K + 2, -6), src: 'p-morph2', vol: 0.22, dur: 11 },
    { at: at(CLICK_K + 3), src: 'p-success', vol: 0.34, dur: 42 },
    { at: at(41), src: 'p-blip', vol: 0.24, dur: 3 },
  );
  return L;
};
