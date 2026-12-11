import React from 'react';
import { AbsoluteFill, Easing, Img, useVideoConfig } from 'remotion';
import { Cue, Cursor } from '../reels/apple';
import { EASE, EASE_IO, SfxTrack, ease, useF } from '../reels/shared';
import BEATS from '../ads/team-beats.json';
import type { ChatScene, FeedScene, Scene, StatScene, VideoSpec } from './spec';

/* BeatMorph — the HarperLinks house template (AdTeam generalised), filled from a VideoSpec.
   Beat grid, hero-shape keyframes, scene timing, SFX map and the end-card button morph are
   AdTeam's, unchanged. What changed: content comes from the spec, the scene field is the
   customer's brand colour (text flips to ink on light brands), and the bot is replaced by the
   customer's logo or a monogram. Every hook sits at the top of its component. */
export const BM_TOTAL = 492; // 16.4s in 30fps units

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const WHITE = '#FFFFFF';
const INK = '#111114';
const GREY = '#6E6E73';
const GREEN = '#1FA855';
const OK_GREEN = '#34C759';
const BACK = Easing.bezier(0.34, 1.56, 0.64, 1); // gentle overshoot for objects (never text)

const BT = BEATS as number[];
const PERIOD = BT[1] - BT[0];
const bf = (k: number) => {
  const i = Math.floor(k);
  const base = i < BT.length ? BT[Math.max(0, i)] : BT[BT.length - 1] + (i - BT.length + 1) * PERIOD;
  return (base + (k - i) * PERIOD) * 30;
};
const pop = (f: number, k: number, d = 8) => ease(f, bf(k), d, 0, 1, BACK);
const fade = (f: number, k: number, d = 7) => ease(f, bf(k), d, 0, 1, EASE);
const pulse = (f: number, from = 0, to = 99) => {
  let last = -1;
  for (let k = from; k <= to && k < BT.length; k++) if (bf(k) <= f) last = k;
  return last < 0 ? 0 : Math.exp(-(f - bf(last)) / 2.6);
};

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixC = (a: RGB, b: RGB, p: number) => a.map((u, i) => Math.round(u + (b[i] - u) * p)) as RGB;
const rgb = (c: RGB) => `rgb(${c.join(',')})`;
const rgba = (c: string, a: number) => `rgba(${hex(c).join(',')},${a})`;
const tint = (c: string, p: number) => rgb(mixC(hex(c), hex(WHITE), p));
/* WCAG relative luminance. The house look is white type on the brand field (Stone approved it on
   green and orange), so white stays unless the brand is genuinely light (yellow, pastels). */
const lumOf = (c: string) => {
  const v = hex(c).map((u) => { const s = u / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
const onColor = (c: string) => (1.05 / (lumOf(c) + 0.05) >= 2.2 ? WHITE : INK);

/* everything the layers need, derived once from the spec */
type V = {
  spec: VideoSpec; c: string; fg: string; btn: string; name: string; logo: string | null;
  order: Scene['type'][]; scenes: Scene[];
};
const derive = (spec: VideoSpec): V => {
  const c = /^#[0-9a-fA-F]{6}$/.test(spec.brand.color) ? spec.brand.color : '#2F6BF2';
  const fg = onColor(c);
  return {
    spec, c, fg, btn: fg === WHITE ? c : INK, name: spec.brand.name, logo: spec.brand.logo || null,
    order: spec.scenes.map((s) => s.type), scenes: spec.scenes,
  };
};

type Shape = { x: number; y: number; w: number; h: number; r: number };
type ST = Record<'cover' | Scene['type'] | 'end', Shape>;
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
/* 1:1 (feeds): headline stacked on top like 9:16, panels at 0.9x the 16:9 size so they fit below it */
const SH_S: ST = {
  cover: { x: 620, y: 340, w: 400, h: 400, r: 200 },
  feed: { x: 198, y: 420, w: 684, h: 513, r: 32 },
  chat: { x: 324, y: 405, w: 432, h: 612, r: 54 },
  stat: { x: 261, y: 420, w: 558, h: 558, r: 144 },
  end: { x: 320, y: 690, w: 440, h: 118, r: 59 },
};
const useLand = () => {
  const { width, height } = useVideoConfig();
  return width > height;
};
const useLay = () => {
  const { width, height } = useVideoConfig();
  const land = width > height, sq = width === height;
  return { land, sq, S: land ? SH_L : sq ? SH_S : SH_P, z: land ? 1 : sq ? 0.9 : 1.18 };
};

const K = [0, 8, 16, 24, 32];
const MORPH = 7;
const sceneOf = (f: number) => {
  let s = 0;
  for (let i = 1; i < K.length; i++) if (f >= bf(K[i]) - MORPH) s = i;
  return s;
};
type KF = { k: number; r: Shape; m: number };
const keyframes = (S: ST, order: Scene['type'][], z: number): KF[] => {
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
const vis = (f: number, s: number) => {
  const a = s === 0 ? -99 : bf(K[s]) - 1;
  const e = s < 4 ? bf(K[s + 1]) - MORPH : 99999;
  if (f < a || f > e) return 0;
  return 1 - ease(f, e - 3, 3);
};

const CLICK_K = 37;
/* fit-to-width: Inter 800 at -0.05em is ~0.6em per char; never let a line overflow */
const fitSize = (lines: string[], max: number, width: number, per = 0.6) => Math.min(max, width / (Math.max(1, ...lines.map((l) => l.length)) * per));

/* ───── pieces ───── */
const Tick: React.FC<{ p: number; size: number; color?: string }> = ({ p, size, color = WHITE }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5 10 17.5 19 7" strokeDasharray={22} strokeDashoffset={22 * (1 - p)} />
  </svg>
);
const initials = (name: string) => (name.match(/[A-Za-z0-9]+/g) || ['?']).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
/* the business's mark: its logo if it gave one, else a monogram in the brand colour */
const Mark: React.FC<{ v: V; size: number; style?: React.CSSProperties }> = ({ v, size, style }) =>
  v.logo ? (
    <Img src={v.logo} style={{ width: size, height: size, objectFit: 'contain', display: 'block', ...style }} />
  ) : (
    <div style={{ width: size, height: size, borderRadius: size / 2, background: v.c, color: v.fg, fontFamily: SF, fontWeight: 800, fontSize: size * 0.42, letterSpacing: '-0.04em', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...style }}>
      {initials(v.name)}
    </div>
  );
const popStyle = (p: number, dy = 24): React.CSSProperties => ({ opacity: Math.min(1, p * 1.6), transform: `translate3d(0, ${(1 - p) * dy}px, 0) scale(${0.85 + 0.15 * p})` });
const textIn = (p: number, dy = 30): React.CSSProperties => ({ opacity: p, transform: `translate3d(0, ${(1 - p) * dy}px, 0)` });
const Shine: React.FC<{ f: number; k: number }> = ({ f, k }) => {
  const p = ease(f, bf(k), 10, 0, 1, EASE_IO);
  if (p <= 0 || p >= 1) return null;
  return <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: `linear-gradient(105deg, rgba(255,255,255,0) ${p * 140 - 40}%, rgba(255,255,255,0.65) ${p * 140 - 25}%, rgba(255,255,255,0) ${p * 140 - 10}%)` }} />;
};

const InShape: React.FC<{ s: Shape; cur: Shape; op: number; children: React.ReactNode }> = ({ s, cur, op, children }) => {
  const { z } = useLay();
  const t = Math.max(0, cur.y - s.y), l = Math.max(0, cur.x - s.x);
  const rr = Math.max(0, s.x + s.w - (cur.x + cur.w)), b = Math.max(0, s.y + s.h - (cur.y + cur.h));
  return (
    <div style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, opacity: op, clipPath: `inset(${t}px ${rr}px ${b}px ${l}px round ${cur.r}px)` }}>
      <div style={{ width: s.w / z, height: s.h / z, transform: `scale(${z})`, transformOrigin: '0 0', position: 'relative' }}>{children}</div>
    </div>
  );
};
const Head: React.FC<{ f: number; k: number; text: string; op: number; color: string }> = ({ f, k, text, op, color }) => {
  const { land, sq } = useLay();
  const ls = text.split('\n');
  const size = land ? fitSize(ls, 116, 800) : sq ? fitSize(ls, 100, 940) : fitSize(ls, 124, 880);
  return (
    <div style={sq ? { position: 'absolute', left: 70, right: 70, top: 150, opacity: op } : land ? { position: 'absolute', left: 130, top: 0, bottom: 0, width: 800, display: 'flex', flexDirection: 'column', justifyContent: 'center', opacity: op } : { position: 'absolute', left: 90, right: 90, top: 380, opacity: op }}>
      <div style={{ fontFamily: SF, fontWeight: 800, fontSize: size, letterSpacing: '-0.05em', lineHeight: 1.0, color, whiteSpace: 'nowrap' }}>
        {ls.map((l, i) => <div key={i} style={textIn(fade(f, k + i * 0.5, 8), 34)}>{l}</div>)}
      </div>
    </div>
  );
};

/* ───── panels: one event per beat ───── */
const Feed: React.FC<{ v: V; d: FeedScene; f: number; k: number }> = ({ v, d, f, k }) => {
  /* on beat k+6 the Live badge morphs into a solid "done" pill */
  const m = ease(f, bf(k + 6), 6, 0, 1, BACK);
  const done = d.done || 'All done ✓';
  const w0 = 112, w1 = Math.max(148, done.length * 13.5 + 44);
  return (
    <div style={{ padding: '46px 50px', fontFamily: SF }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
        <Mark v={v} size={64} />
        <div style={{ flex: 1, fontSize: 34, fontWeight: 800, color: INK, letterSpacing: '-0.02em', whiteSpace: 'nowrap' }}>{d.title}</div>
        <div style={{ position: 'relative', height: 40, width: w0 + (w1 - w0) * Math.min(1, m), borderRadius: 99, background: rgb(mixC(hex('#E9F8EE'), hex(v.btn), Math.min(1, m))), color: m > 0.5 ? WHITE : GREEN, fontSize: 22, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', transform: `scale(${1 + 0.18 * Math.max(0, 1 - Math.abs(f - bf(k + 6)) / 5)})` }}>
          {m > 0.5 ? done : '● Live'}
        </div>
      </div>
      {d.rows.map(([a, b, c], j) => {
        const tk = ease(f, bf(k + 3 + j), 7, 0, 1, EASE_IO);
        return (
          <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 26, padding: '22px 24px', borderRadius: 22, background: '#F5F6F8', ...popStyle(pop(f, k + 2 + j), 30) }}>
            <div style={{ width: 54, height: 54, borderRadius: 27, background: rgb(mixC(hex('#E1E3E8'), hex(v.btn), tk)), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transform: `scale(${1 + 0.2 * Math.max(0, 1 - Math.abs(f - bf(k + 3 + j)) / 5)})` }}>
              <Tick p={tk} size={30} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 29, fontWeight: 700, color: INK, whiteSpace: 'nowrap' }}>{a}</div>
              <div style={{ fontSize: 23, color: GREY, marginTop: 2, whiteSpace: 'nowrap' }}>{b}</div>
            </div>
            <div style={{ fontSize: 22, fontWeight: 600, color: GREY, whiteSpace: 'nowrap' }}>{c}</div>
          </div>
        );
      })}
    </div>
  );
};
const Heart: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="#E5484D"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.5 3 5 6.4 5c2 0 3.4 1.1 4.1 2.4h3C14.2 6.1 15.6 5 17.6 5 21 5 23.1 8.5 21.6 11.8 19.5 16.4 12 21 12 21z" /></svg>
);
const Chat: React.FC<{ v: V; d: ChatScene; f: number; k: number }> = ({ v, d, f, k }) => {
  const at = [k + 2, k + 4, k + 5];
  return (
    <div style={{ fontFamily: SF, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '44px 34px 22px', display: 'flex', alignItems: 'center', gap: 16, borderBottom: '2px solid #F0F1F4' }}>
        <Mark v={v} size={58} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: INK, whiteSpace: 'nowrap' }}>{v.name}</div>
          <div style={{ fontSize: 20, color: GREEN, fontWeight: 600, whiteSpace: 'nowrap' }}>{d.title}</div>
        </div>
      </div>
      <div style={{ flex: 1, padding: '30px 28px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {d.msgs.map(([biz, m], j) => {
          const showTyping = j === 1 && f >= bf(k + 3) && f < bf(k + 4);
          const p = pop(f, at[j]);
          return (
            <React.Fragment key={j}>
              {showTyping && (
                <div style={{ alignSelf: biz ? 'flex-start' : 'flex-end', display: 'flex', gap: 7, padding: '18px 22px', borderRadius: 24, background: biz ? tint(v.btn, 0.86) : '#F0F1F4', ...popStyle(pop(f, k + 3, 6), 10) }}>
                  {[0, 1, 2].map((q) => <div key={q} style={{ width: 11, height: 11, borderRadius: 6, background: biz ? v.btn : '#9A9AA2', opacity: 0.35 + 0.65 * Math.abs(Math.sin((f + q * 3) / 3)) }} />)}
                </div>
              )}
              {f >= bf(at[j]) && (
                <div style={{ position: 'relative', alignSelf: biz ? 'flex-start' : 'flex-end', maxWidth: '84%', padding: '18px 22px', borderRadius: 26, borderBottomLeftRadius: biz ? 8 : 26, borderBottomRightRadius: biz ? 26 : 8, background: biz ? v.btn : '#F0F1F4', color: biz ? WHITE : INK, fontSize: 25, fontWeight: 500, lineHeight: 1.3, transformOrigin: biz ? '0% 100%' : '100% 100%', ...popStyle(p, 18) }}>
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
const Stat: React.FC<{ v: V; d: StatScene; f: number; k: number }> = ({ v, d, f, k }) => {
  const steps = [0.22, 0.48, 0.72, 0.9, 1];
  let p = 0;
  steps.forEach((st, j) => { const prev = j ? steps[j - 1] : 0; p = Math.max(p, prev + (st - prev) * ease(f, bf(k + 2 + j), 6, 0, 1, EASE)); });
  const BARS = [0.35, 0.5, 0.44, 0.62, 0.7, 0.84, 1];
  const str = `${d.pre ?? ''}${fmt(d.value)}${d.suf ?? ''}`;
  const up = d.trend === 'up';
  return (
    <div style={{ fontFamily: SF, height: '100%', padding: '56px 60px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, ...popStyle(pop(f, k + 3), 12) }}>
        <Mark v={v} size={60} />
        <div style={{ fontSize: 26, fontWeight: 700, color: GREY, whiteSpace: 'nowrap' }}>{v.name}</div>
      </div>
      <div style={{ fontSize: str.length > 7 ? 92 : str.length > 5 ? 108 : 132, fontWeight: 800, letterSpacing: '-0.055em', color: INK, marginTop: 18, lineHeight: 1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', transform: `scale(${1 + 0.05 * pulse(f, k + 2, k + 6)})`, transformOrigin: '50% 50%' }}>
        {d.pre}{fmt(d.value * p)}<span style={{ fontSize: 74 }}>{d.suf}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 10 }}>
        <div style={{ fontSize: 30, color: GREY, whiteSpace: 'nowrap' }}>{d.label}</div>
        {up && <div style={{ padding: '6px 14px', borderRadius: 99, background: '#E9F8EE', color: GREEN, fontSize: 22, fontWeight: 800, ...popStyle(pop(f, k + 6), 10) }}>▲</div>}
      </div>
      {up ? (
        <div style={{ flex: 1, alignSelf: 'stretch', display: 'flex', alignItems: 'flex-end', gap: 14 }}>
          {BARS.map((h, j) => {
            const g = ease(f, bf(k + 2 + Math.min(4, Math.floor(j * 0.7))), 8, 0, 1, BACK);
            return <div key={j} style={{ flex: 1, height: `${h * 100 * g}%`, borderRadius: 12, background: j === BARS.length - 1 ? v.btn : tint(v.btn, 0.78) }} />;
          })}
        </div>
      ) : (
        /* no trend claimed: five dots fill on the counting beats instead of a growth chart */
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 22 }}>
          {[0, 1, 2, 3, 4].map((j) => {
            const g = ease(f, bf(k + 2 + j), 7, 0, 1, BACK);
            return <div key={j} style={{ width: 34, height: 34, borderRadius: 17, background: rgb(mixC(hex('#E1E3E8'), hex(v.btn), Math.min(1, g))), transform: `scale(${0.7 + 0.3 * g})` }} />;
          })}
        </div>
      )}
    </div>
  );
};

/* ───── layers ───── */
const Background: React.FC<{ v: V }> = ({ v }) => {
  const f = useF();
  const e = useLay().S.end;
  const p = ease(f, bf(K[4]) - MORPH, MORPH + 6, 0, 1, EASE_IO);
  const rad = p > 0 ? 60 + 2300 * p : 0;
  const glow = 0.14 + 0.08 * pulse(f, 0, 31);
  return (
    <AbsoluteFill style={{ background: v.c }}>
      <div style={{ position: 'absolute', left: -380 + Math.sin(f / 40) * 120, top: -520, width: 1700, height: 1300, borderRadius: '50%', background: `radial-gradient(closest-side, rgba(255,255,255,${glow}), rgba(255,255,255,0))` }} />
      <div style={{ position: 'absolute', right: -520 + Math.cos(f / 50) * 130, bottom: -640, width: 1600, height: 1300, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(0,0,0,0.16), rgba(0,0,0,0))' }} />
      <div style={{ position: 'absolute', left: e.x + e.w / 2 - rad, top: e.y + e.h / 2 - rad, width: rad * 2, height: rad * 2, borderRadius: '50%', background: '#FAFAFB' }} />
    </AbsoluteFill>
  );
};

const Hero: React.FC<{ v: V }> = ({ v }) => {
  const f = useF();
  const { land, sq, S, z } = useLay();
  const s = sceneOf(f);
  const cur = rectAt(f, keyframes(S, v.order, z));
  const p = s === 4 ? ease(f, bf(K[4]) - MORPH, MORPH, 0, 1, EASE_IO) : 1;
  const cx = S.end.x + S.end.w / 2;
  let x = cur.x, wd = cur.w;
  const y = cur.y, h = cur.h, r = cur.r;
  let bg = s === 4 ? rgb(mixC(hex(WHITE), hex(v.btn), p)) : WHITE;
  let scale = 1;
  let label: React.ReactNode = null;
  if (s === 4 && p >= 1) {
    const c = bf(CLICK_K);
    const toCircle = ease(f, c + 1, 7, 0, 1, EASE_IO);
    const toPill = ease(f, bf(CLICK_K + 2), 9, 0, 1, BACK);
    const W0 = 440, H0 = 118, W2 = Math.min(900, Math.max(420, v.spec.end.done.length * 23 + 120));
    wd = toPill > 0 ? H0 + (W2 - H0) * toPill : W0 + (H0 - W0) * toCircle;
    x = cx - wd / 2;
    bg = rgb(mixC(hex(v.btn), hex(OK_GREEN), ease(f, c + 4, 5)));
    scale = 1 - 0.07 * Math.max(0, 1 - Math.abs(f - c) / 3);
    const tick = ease(f, bf(CLICK_K + 1), 6, 0, 1, EASE_IO);
    label =
      toCircle < 0.4 ? <span style={{ opacity: fade(f, K[4] + 3, 6) * (1 - toCircle * 2.5) }}>{v.spec.end.cta}</span>
        : toPill < 0.35 ? <Tick p={tick} size={52} />
          : <span style={{ opacity: Math.min(1, (toPill - 0.35) / 0.5) }}>{v.spec.end.done}</span>;
  }
  const sh = s === 4 ? 0.5 : 1;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: wd, height: h, borderRadius: r, background: bg, transform: `scale(${scale})`, boxShadow: `0 ${50 * sh}px ${110 * sh}px -${40 * sh}px rgba(0,0,0,${0.35 * sh})`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: WHITE, fontFamily: SF, fontWeight: 600, fontSize: 42, whiteSpace: 'nowrap', overflow: 'hidden' }}>
      {label}
    </div>
  );
};

const BrandMark: React.FC<{ v: V; color: string; size?: number }> = ({ v, color, size = 40 }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
    {v.logo && <Img src={v.logo} style={{ height: size, maxWidth: size * 3, objectFit: 'contain', display: 'block' }} />}
    <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 36, letterSpacing: '-0.035em', color, whiteSpace: 'nowrap' }}>{v.name}</div>
  </div>
);
const Brand: React.FC<{ v: V }> = ({ v }) => {
  const f = useF();
  const { land, sq } = useLay();
  const o = 1 - ease(f, bf(K[4]) - MORPH, 4);
  return (
    <div style={{ position: 'absolute', left: land ? 130 : sq ? 70 : 90, top: land ? 70 : sq ? 60 : 235, opacity: o }}>
      <BrandMark v={v} color={v.fg} />
    </div>
  );
};

/* the cover — complete on frame 1 (thumbnail), then something new on every beat */
const Cover: React.FC<{ v: V }> = ({ v }) => {
  const f = useF();
  const { land, sq, S, z } = useLay();
  const op = vis(f, 0);
  if (op <= 0) return null;
  const cv = v.spec.cover;
  const s = S.cover;
  const bounce = pulse(f, 0, 7);
  const titleSize = sq ? fitSize([cv.title], 170, 520, 0.58) : fitSize([cv.title], land ? 280 : 250, land ? 860 : 900, 0.58);
  const hero = cv.heroImage || null;
  return (
    <AbsoluteFill style={{ opacity: op }}>
      <div style={{ position: 'absolute', left: land ? 130 : sq ? 70 : 90, top: land || sq ? 0 : 360, bottom: land || sq ? 0 : undefined, width: sq ? 530 : 900, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: SF, color: v.fg }}>
        <div style={{ fontSize: sq ? 24 : land ? 34 : 36, fontWeight: 700, letterSpacing: '0.12em', opacity: 0.85, whiteSpace: 'nowrap' }}>{cv.kicker}</div>
        <div style={{ fontSize: titleSize, fontWeight: 800, letterSpacing: '-0.06em', lineHeight: 0.92, marginTop: 14, whiteSpace: 'nowrap', transform: `scale(${1 + 0.02 * pulse(f, 5, 5)})`, transformOrigin: '0% 60%' }}>{cv.title}</div>
        <div style={{ fontSize: sq ? Math.min(46, 530 / (cv.line.length * 0.52)) : land ? 64 : 62, fontWeight: 700, letterSpacing: '-0.03em', marginTop: 20, whiteSpace: 'nowrap' }}>{cv.line}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: sq ? 10 : 14, marginTop: sq ? 24 : 30, zoom: sq ? 0.78 : 1 }}>
          {cv.chips.map((c, j) => (
            <div key={j} style={{ padding: '12px 26px', borderRadius: 99, background: rgba(v.fg, 0.2), border: `2px solid ${rgba(v.fg, 0.35)}`, fontSize: 32, fontWeight: 700, whiteSpace: 'nowrap', ...popStyle(pop(f, 1 + j), 20) }}>{c}</div>
          ))}
        </div>
      </div>
      <InShape s={s} cur={rectAt(f, keyframes(S, v.order, z))} op={1}>
        {hero ? (
          <Img src={hero} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${1.04 + 0.03 * bounce})` }} />
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ transform: `translate3d(0, ${-26 * bounce + Math.sin(f / 9) * 5}px, 0) scale(${1 + 0.05 * bounce}, ${1 - 0.04 * bounce})` }}>
              <Mark v={v} size={land ? 340 : sq ? 220 : 320} />
            </div>
          </div>
        )}
        {cv.badge && (
          <div style={{ position: 'absolute', left: '50%', bottom: 60, transform: 'translateX(-50%)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 22px', borderRadius: 99, background: '#E9F8EE', color: GREEN, fontFamily: SF, fontSize: 28, fontWeight: 800, whiteSpace: 'nowrap', ...popStyle(pop(f, 5), 14) }}>
              <div style={{ width: 14, height: 14, borderRadius: 7, background: GREEN }} /> {cv.badge}
            </div>
          </div>
        )}
      </InShape>
    </AbsoluteFill>
  );
};

const PanelScene: React.FC<{ v: V; s: 1 | 2 | 3 }> = ({ v, s }) => {
  const f = useF();
  const { land, sq, S, z } = useLay();
  const op = vis(f, s);
  if (op <= 0) return null;
  const k = K[s];
  const d = v.scenes[s - 1];
  return (
    <>
      <Head f={f} k={k + 1} text={d.headline} op={op} color={v.fg} />
      <InShape s={S[d.type]} cur={rectAt(f, keyframes(S, v.order, z))} op={op * fade(f, k, 3)}>
        {d.type === 'feed' ? <Feed v={v} d={d} f={f} k={k} /> : d.type === 'chat' ? <Chat v={v} d={d} f={f} k={k} /> : <Stat v={v} d={d} f={f} k={k} />}
        <Shine f={f} k={k + 7} />
      </InShape>
    </>
  );
};

const Confetti: React.FC<{ v: V; cx: number; cy: number }> = ({ v, cx, cy }) => {
  const f = useF();
  const d = f - bf(CLICK_K + 3);
  if (d < 0 || d > 40) return null;
  const cols = [v.c, v.btn, OK_GREEN, '#F5B700', '#E5468F', '#2F6BF2'];
  return (
    <>
      {Array.from({ length: 26 }).map((_, i) => {
        const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
        const vel = 16 + (i % 5) * 3.2;
        const x = cx + Math.cos(a) * vel * d;
        const y = cy + Math.sin(a) * vel * d * 0.8 + 0.5 * 0.9 * d * d;
        return <div key={i} style={{ position: 'absolute', left: x, top: y, width: i % 2 ? 14 : 10, height: i % 2 ? 8 : 16, borderRadius: 3, background: cols[i % cols.length], opacity: 1 - d / 40, transform: `rotate(${d * (8 + i)}deg)` }} />;
      })}
    </>
  );
};

const End: React.FC<{ v: V }> = ({ v }) => {
  const f = useF();
  const { land, sq, S, z } = useLay();
  if (f < bf(K[4]) - 2) return null;
  const k = K[4];
  const hop = pulse(f, 41, 41);
  const e = v.spec.end;
  const hs = fitSize([e.headline], sq ? 110 : 132, land ? 1500 : 960, 0.56);
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: land ? 120 : sq ? 70 : 90, top: land ? 70 : sq ? 60 : 235, ...textIn(fade(f, k, 6), 10) }}>
        <BrandMark v={v} color={INK} />
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: land ? 130 : sq ? 150 : 600, display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: SF }}>
        <div style={{ ...popStyle(pop(f, k), 40), translate: `0 ${-24 * hop}px` }}><Mark v={v} size={sq ? 130 : 170} /></div>
        <div style={{ fontWeight: 800, fontSize: hs, letterSpacing: '-0.06em', color: INK, lineHeight: 1, marginTop: 24, whiteSpace: 'nowrap', ...textIn(fade(f, k + 1, 8), 34) }}>{e.headline}</div>
        <div style={{ fontSize: sq ? 38 : 44, fontWeight: 600, color: GREY, marginTop: sq ? 14 : 18, letterSpacing: '-0.02em', maxWidth: land ? 1500 : 920, textAlign: 'center', lineHeight: 1.2, ...textIn(fade(f, k + 2, 8), 20) }}>{e.sub}</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: land ? 850 : sq ? 900 : 1460, textAlign: 'center', fontFamily: SF, fontWeight: 500, fontSize: 38, color: INK, ...textIn(fade(f, k + 3, 8), 14) }}>{e.url}</div>
      <Confetti v={v} cx={S.end.x + S.end.w / 2} cy={S.end.y + S.end.h / 2} />
    </AbsoluteFill>
  );
};

export const BeatMorph: React.FC<{ spec: VideoSpec }> = ({ spec }) => {
  const { land, sq } = useLay();
  const v = derive(spec);
  const c = bf(CLICK_K);
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <Background v={v} />
      <Brand v={v} />
      <Hero v={v} />
      <Cover v={v} />
      <PanelScene v={v} s={1} />
      <PanelScene v={v} s={2} />
      <PanelScene v={v} s={3} />
      <End v={v} />
      <Cursor keys={sq ? [{ f: bf(35), x: 860, y: 990 }, { f: c, x: 570, y: 755, click: true }, { f: bf(40), x: 820, y: 850 }] : land ? [{ f: bf(35), x: 1360, y: 980 }, { f: c, x: 990, y: 755, click: true }, { f: bf(40), x: 1330, y: 820 }] : [{ f: bf(35), x: 900, y: 1660 }, { f: c, x: 570, y: 1355, click: true }, { f: bf(40), x: 860, y: 1440 }]} ripple={rgba(v.btn, 0.45)} bold />
      <SfxTrack list={SFX(v)} />
    </AbsoluteFill>
  );
};

/* premium, restrained sound design — AdTeam's map, every cue on the frame of its visual hit.
   Half-frame precision; +1 cancels SfxTrack's built-in 1-frame AAC lead because the render
   worker muxes a lossless WAV in a single encode. */
const SFX = (v: V): Cue[] => {
  const at = (k: number, off = 0) => Math.max(0, Math.round((bf(k) + off) * 2) / 2 + 1);
  const L: Cue[] = [
    { at: 1, src: 'p-sub', vol: 0.45, dur: 8 },
    ...[0, 1, 2, 3].map((j) => ({ at: at(1 + j), src: `p-pop${j}`, vol: 0.3, dur: 6 })),
    { at: at(4, -6), src: 'p-morph1', vol: 0.26, dur: 11 },
    { at: at(5), src: 'p-tick2', vol: 0.3, dur: 3 },
    { at: at(6), src: 'p-blip', vol: 0.28, dur: 3 },
  ];
  v.scenes.forEach((d, i) => {
    const k = K[i + 1];
    L.push({ at: at(k, -6), src: `p-morph${[0, 2, 3][i]}`, vol: 0.38, dur: 11 }, { at: at(k), src: 'p-sub', vol: 0.32, dur: 8 });
    if (d.type === 'feed') {
      [0, 1, 2].forEach((j) => L.push({ at: at(k + 2 + j), src: `p-pop${j}`, vol: 0.22, dur: 6 }, { at: at(k + 3 + j), src: `p-tick${j + 1}`, vol: 0.3, dur: 3 }));
      L.push({ at: at(k + 6), src: 'p-done', vol: 0.3, dur: 26 });
    } else if (d.type === 'chat') {
      [k + 2, k + 4, k + 5].forEach((kk, j) => L.push({ at: at(kk), src: d.msgs[j][0] ? 'p-msg2' : 'p-msg', vol: 0.3, dur: 5 }));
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
