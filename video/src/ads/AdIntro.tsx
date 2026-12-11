import React from 'react';
import { AbsoluteFill, Audio, Img, staticFile, useVideoConfig } from 'remotion';
import { Cue, Cursor, Narration, vf } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, SfxTrack, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';

/* HarperLinks — "Meet the team" series. One template, six teammates: same cover, same timing,
   same shapes, same sound. Only colour, name and the content inside the shapes change. 16:9. */
export const INTRO_TOTAL = 492; // 16.4s in 30fps units — identical for every video

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const WHITE = '#FFFFFF';
const INK = '#111114';
const GREY = '#6E6E73';
const GREEN = '#1FA855';

type Row = [string, string, string];
type Panel = 'feed' | 'chat' | 'stat';
type Who = {
  b: string; n: string; i: number; c: string; role: string; cover: string;
  order: [Panel, Panel, Panel];
  feed: { h: string; title: string; rows: Row[] };
  chat: { h: string; title: string; msgs: [boolean, string][] }; // [fromAI, text]
  stat: { h: string; value: number; pre?: string; suf?: string; label: string };
  end: string;
};
export const WHO: Record<string, Who> = {
  riley: {
    b: 'riley', n: 'Riley', i: 1, c: '#E5484D', role: 'Customer support', cover: 'Answers every call.', order: ['feed', 'chat', 'stat'],
    feed: { h: 'Every call,\nanswered.', title: 'Calls today', rows: [['Incoming call', 'Answered first ring', 'now'], ['Pricing question', 'Quote sent by text', '2m'], ['After-hours call', 'Message taken', '11:40pm']] },
    chat: { h: 'Instant,\nfriendly replies.', title: 'Messages', msgs: [[false, 'Hi, do you do weekend jobs?'], [true, 'We do! I can book you in for Saturday. Morning or afternoon?'], [false, 'Morning please!']] },
    stat: { h: 'Nothing goes\nunanswered.', value: 100, suf: '%', label: 'of calls answered' },
    end: 'Your AI customer support.',
  },
  harper: {
    b: 'harper', n: 'Harper', i: 2, c: BLUE, role: 'Bookings', cover: 'Books the jobs.', order: ['feed', 'chat', 'stat'],
    feed: { h: 'Jobs booked,\n24/7.', title: 'Bookings', rows: [['New booking', 'Sat 10:00 am · Kitchen quote', 'now'], ['Rescheduled', 'Tue 2:00 pm · Bathroom', '1h'], ['New booking', 'Thu 9:00 am · Deck repair', '3h']] },
    chat: { h: 'Fits your\ncalendar.', title: 'Messages', msgs: [[false, 'Can someone come out Thursday?'], [true, 'Thursday 9am is free. Want me to lock it in?'], [false, 'Yes, perfect.']] },
    stat: { h: 'Reminders,\nsent.', value: 128, label: 'reminders sent this month' },
    end: 'Your AI bookings assistant.',
  },
  flynn: {
    b: 'flynn', n: 'Flynn', i: 3, c: '#F08C00', role: 'Sales', cover: 'Chases every lead.', order: ['feed', 'chat', 'stat'],
    feed: { h: 'Every lead,\nchased.', title: 'Leads', rows: [['New lead', 'Bathroom reno · $8,500', 'now'], ['Followed up', 'Deck build · $4,200', '5m'], ['Quote accepted', 'Fence repair · $1,900', '1h']] },
    chat: { h: 'Fast\nfollow-ups.', title: 'Follow-up', msgs: [[true, 'Hi Sam, just checking in on your quote. Any questions?'], [false, 'Looks great. When can you start?'], [true, 'Next Monday works. Shall I book it?']] },
    stat: { h: 'Hot leads,\nstraight to you.', value: 14600, pre: '$', label: 'in new work this week' },
    end: 'Your AI sales assistant.',
  },
  sage: {
    b: 'sage', n: 'Sage', i: 4, c: GREEN, role: 'Social media', cover: 'Keeps you posting.', order: ['stat', 'feed', 'chat'],
    stat: { h: 'Always\nposting.', value: 12, label: 'posts this month' },
    feed: { h: 'Written and\nscheduled.', title: 'Content plan', rows: [['Post scheduled', 'Fri 9:00 am · Instagram', 'now'], ['Post published', 'Weekend special · Facebook', '2h'], ['Reel drafted', 'Before & after', '4h']] },
    chat: { h: 'Every comment,\nanswered.', title: 'Comments', msgs: [[false, 'Do you service the northern suburbs?'], [true, 'We sure do! Send us a message and we’ll book you in.'], [false, 'Done, thank you!']] },
    end: 'Your AI social media manager.',
  },
  indi: {
    b: 'indi', n: 'Indi', i: 5, c: '#E5468F', role: 'Website', cover: 'Runs your website.', order: ['feed', 'chat', 'stat'],
    feed: { h: 'Your site,\nhandled.', title: 'Website updates', rows: [['Prices updated', 'Services page', 'now'], ['Photos added', 'Gallery · 6 new', '1h'], ['New page live', 'Winter specials', '1d']] },
    chat: { h: 'Updated in\nminutes.', title: 'Requests', msgs: [[false, 'Change our Saturday hours to 8 till 2.'], [true, 'Done. Your website is updated.'], [false, 'Too easy, thanks!']] },
    stat: { h: 'Never out\nof date.', value: 2, suf: ' min', label: 'since last update' },
    end: 'Your AI website manager.',
  },
  darcy: {
    b: 'darcy', n: 'Darcy', i: 6, c: '#8056E8', role: 'Reports', cover: 'Keeps score.', order: ['stat', 'feed', 'chat'],
    stat: { h: 'Keeps\nscore.', value: 38, pre: '+', suf: '%', label: 'revenue this month' },
    feed: { h: 'All in one\nreport.', title: 'Weekly report', rows: [['Calls', '64 answered', '+12%'], ['Jobs', '22 booked', '+18%'], ['Leads', '31 followed up', '+9%']] },
    chat: { h: 'Know what’s\nworking.', title: 'Ask Darcy', msgs: [[false, 'What brought in the most jobs?'], [true, 'Google search. 42% of bookings this month.'], [false, 'Good to know!']] },
    end: 'Your AI reporting assistant.',
  },
};

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mixC = (a: RGB, b: RGB, p: number) => a.map((u, i) => Math.round(u + (b[i] - u) * p)) as RGB;
const rgb = (c: RGB) => `rgb(${c.join(',')})`;
type Shape = { x: number; y: number; w: number; h: number; r: number; white?: boolean };
const SHAPE_L: Record<'cover' | Panel | 'end', Shape> = {
  cover: { x: 1100, y: 210, w: 640, h: 640, r: 320 },
  feed: { x: 1000, y: 255, w: 760, h: 570, r: 36 },
  chat: { x: 1140, y: 120, w: 480, h: 840, r: 60 },
  stat: { x: 1070, y: 230, w: 620, h: 620, r: 160 },
  end: { x: 740, y: 690, w: 440, h: 118, r: 59 },
};
/* 9:16 (stories / highlights): title on top, the shape below */
const SHAPE_P: Record<'cover' | Panel | 'end', Shape> = {
  cover: { x: 200, y: 900, w: 680, h: 680, r: 340 },
  feed: { x: 100, y: 820, w: 880, h: 620, r: 40 },
  chat: { x: 250, y: 760, w: 580, h: 900, r: 64 },
  stat: { x: 170, y: 790, w: 740, h: 740, r: 190 },
  end: { x: 320, y: 1290, w: 440, h: 118, r: 59 },
};
const useLand = () => { const { width, height } = useVideoConfig(); return width > height; };
const useShapes = () => (useLand() ? SHAPE_L : SHAPE_P);


/* per-song timing: morphs snapped to the song's downbeats (seconds of each scene's start) */
export const SONG: Record<string, { file: string; starts: number[] }> = {
  team: { file: 'music/intro-team.wav', starts: [0.9, 3.167, 6.1, 9.033, 12.033] }, // one song for the whole highlight
};
const useT = (reel: string, starts?: number[]) => {
  const C = [0, 1, 2, 3, 4].map((i) => (starts ? Math.round(starts[i] * 30) : vf(reel, i)) - 1);
  const B = [0, C[1] - 8, C[2] - 8, C[3] - 8, C[4] - 10];
  return { C, B, CLICK: B[4] + 58 };
};
const sceneAt = (f: number, B: number[]) => {
  let k = 0;
  for (let i = 1; i < 5; i++) if (f >= B[i] - 8) k = i;
  return { k, p: k === 0 ? 1 : ease(f, B[k] - 8, 16, 0, 1, EASE_IO) };
};
const rise = (t: number, d: number, px = 26): React.CSSProperties => {
  const p = ease(t, d, 16, 0, 1, EASE);
  return { opacity: ease(t, d, 10), transform: `translate3d(0, ${(1 - p) * px}px, 0)` };
};
const Tick: React.FC<{ p: number; size: number; color?: string }> = ({ p, size, color = WHITE }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5 10 17.5 19 7" strokeDasharray={22} strokeDashoffset={22 * (1 - p)} />
  </svg>
);
const Bot: React.FC<{ b: string; size: number; mood?: string; style?: React.CSSProperties }> = ({ b, size, mood = 'happy', style }) => (
  <Img src={staticFile(`bots/${b}-${mood}.svg`)} style={{ width: size, height: size, display: 'block', ...style }} />
);
const lines = (s: string) => s.split('\n').map((l, i) => <div key={i}>{l}</div>);

/* ───── panels (content that sits inside the settled shape) ───── */
const Feed: React.FC<{ w: Who; t: number }> = ({ w, t }) => (
  <div style={{ padding: '46px 50px', fontFamily: SF }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
      <Bot b={w.b} size={64} mood="normal" />
      <div style={{ flex: 1, fontSize: 34, fontWeight: 800, color: INK, letterSpacing: '-0.02em' }}>{w.feed.title}</div>
      <div style={{ padding: '8px 18px', borderRadius: 99, background: '#E9F8EE', color: GREEN, fontSize: 22, fontWeight: 700 }}>● Live</div>
    </div>
    {w.feed.rows.map(([a, b, c], j) => {
      const tk = ease(t, 16 + j * 9, 10, 0, 1, EASE_IO);
      return (
        <div key={j} style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 26, padding: '22px 24px', borderRadius: 22, background: '#F5F6F8', ...rise(t, 8 + j * 9, 22) }}>
          <div style={{ width: 54, height: 54, borderRadius: 27, background: rgb(mixC(hex('#E1E3E8'), hex(w.c), tk)), display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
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
const Chat: React.FC<{ w: Who; t: number }> = ({ w, t }) => (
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
        const d = 6 + j * 16;
        const typing = ai && t >= d - 10 && t < d;
        return (
          <React.Fragment key={j}>
            {typing && (
              <div style={{ alignSelf: 'flex-start', display: 'flex', gap: 7, padding: '18px 22px', borderRadius: 24, background: rgb(mixC(hex(w.c), hex(WHITE), 0.86)) }}>
                {[0, 1, 2].map((q) => <div key={q} style={{ width: 11, height: 11, borderRadius: 6, background: w.c, opacity: 0.35 + 0.65 * Math.abs(Math.sin((t + q * 3) / 3.5)) }} />)}
              </div>
            )}
            {t >= d && (
              <div style={{ alignSelf: ai ? 'flex-start' : 'flex-end', maxWidth: '84%', padding: '18px 22px', borderRadius: 26, borderBottomLeftRadius: ai ? 8 : 26, borderBottomRightRadius: ai ? 26 : 8, background: ai ? w.c : '#F0F1F4', color: ai ? WHITE : INK, fontSize: 25, fontWeight: 500, lineHeight: 1.3, ...rise(t, d, 18) }}>{m}</div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  </div>
);
const fmt = (v: number) => Math.round(v).toLocaleString('en-AU');
const Stat: React.FC<{ w: Who; t: number }> = ({ w, t }) => {
  const s = w.stat;
  const p = ease(t, 6, 36, 0, 1, EASE);
  const BARS = [0.35, 0.5, 0.44, 0.62, 0.7, 0.84, 1];
  return (
    <div style={{ fontFamily: SF, height: '100%', padding: '56px 60px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <Bot b={w.b} size={60} mood="normal" />
        <div style={{ fontSize: 26, fontWeight: 700, color: GREY }}>{w.role}</div>
      </div>
      <div style={{ fontSize: `${s.pre ?? ''}${fmt(s.value)}${s.suf ?? ''}`.length > 5 ? 108 : 132, fontWeight: 800, letterSpacing: '-0.055em', color: INK, marginTop: 18, lineHeight: 1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
        {s.pre}{fmt(s.value * p)}<span style={{ fontSize: 74 }}>{s.suf}</span>
      </div>
      <div style={{ fontSize: 30, color: GREY, marginTop: 10, ...rise(t, 10, 12) }}>{s.label}</div>
      <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 14 }}>
        {BARS.map((h, j) => <div key={j} style={{ flex: 1, height: `${h * 100 * ease(t, 8 + j * 2.5, 22, 0, 1, EASE)}%`, borderRadius: 12, background: j === BARS.length - 1 ? w.c : rgb(mixC(hex(w.c), hex(WHITE), 0.78)) }} />)}
      </div>
    </div>
  );
};

/* ───── layers ───── */
const shapeOf = (SHAPE: typeof SHAPE_L, w: Who, k: number) => (k === 0 ? SHAPE.cover : k === 4 ? SHAPE.end : SHAPE[w.order[k - 1]]);

const Background: React.FC<{ w: Who; B: number[] }> = ({ w, B }) => {
  const f = useF();
  const SHAPE = useShapes();
  const end = ease(f, B[4] - 8, 22, 0, 1, EASE_IO);
  const s = SHAPE.end;
  const rad = end > 0 ? 60 + 2300 * end : 0;
  return (
    <AbsoluteFill style={{ background: w.c }}>
      <div style={{ position: 'absolute', left: -380 + Math.sin(f / 60) * 110, top: -520, width: 1700, height: 1300, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(255,255,255,0.2), rgba(255,255,255,0))' }} />
      <div style={{ position: 'absolute', right: -520 + Math.cos(f / 70) * 130, bottom: -640, width: 1600, height: 1300, borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(0,0,0,0.16), rgba(0,0,0,0))' }} />
      {/* end: white grows out of the button */}
      <div style={{ position: 'absolute', left: s.x + s.w / 2 - rad, top: s.y + s.h / 2 - rad, width: rad * 2, height: rad * 2, borderRadius: '50%', background: '#FAFAFB' }} />
    </AbsoluteFill>
  );
};

const Hero: React.FC<{ w: Who; B: number[]; CLICK: number }> = ({ w, B, CLICK }) => {
  const f = useF();
  const SHAPE = useShapes();
  const cx = SHAPE.end.x + SHAPE.end.w / 2;
  const { k, p } = sceneAt(f, B);
  const a = shapeOf(SHAPE, w, Math.max(0, k - 1));
  const b = shapeOf(SHAPE, w, k);
  const L = (u: number, v: number) => u + (v - u) * p;
  let x = L(a.x, b.x), y = L(a.y, b.y), wd = L(a.w, b.w), h = L(a.h, b.h);
  const r = L(a.r, b.r);
  /* end: the shape is the waitlist button, then morphs circle → tick → wide pill */
  let bg = k === 4 ? rgb(mixC(hex(WHITE), hex(BLUE), p)) : WHITE;
  let label: React.ReactNode = null;
  let scale = 1;
  if (k === 4 && p >= 1) {
    const c = CLICK;
    const toCircle = ease(f, c + 1, 9, 0, 1, EASE_IO);
    const toPill = ease(f, c + 14, 14, 0, 1, EASE);
    const W0 = 440, H0 = 118, W2 = 560;
    wd = toPill > 0 ? H0 + (W2 - H0) * toPill : W0 + (H0 - W0) * toCircle;
    x = cx - wd / 2;
    bg = rgb(mixC(hex(BLUE), hex('#34C759'), ease(f, c + 7, 6)));
    scale = 1 - 0.06 * Math.max(0, 1 - Math.abs(f - c) / 4);
    const tick = ease(f, c + 6, 8, 0, 1, EASE_IO);
    label =
      toCircle < 0.4 ? <span style={{ opacity: ease(f, B[4] + 8, 10) * (1 - toCircle * 2.5) }}>Join the waitlist</span>
        : toPill < 0.35 ? <Tick p={tick} size={52} />
          : <span style={{ opacity: (toPill - 0.35) / 0.65 }}>You’re on the list ✓</span>;
  }
  const sh = k === 4 ? 0.5 : 1;
  return (
    <>
      {k === 4 && f >= CLICK && f < CLICK + 16 && (() => {
        const rip = (f - CLICK) / 16;
        return <div style={{ position: 'absolute', left: cx - 70 - 90 * rip, top: y + h / 2 - 70 - 90 * rip, width: 140 + 180 * rip, height: 140 + 180 * rip, borderRadius: '50%', border: `4px solid rgba(47,107,242,${0.5 * (1 - rip)})` }} />;
      })()}
      <div style={{ position: 'absolute', left: x, top: y, width: wd, height: h, borderRadius: r, background: bg, transform: `scale(${scale})`, boxShadow: `0 ${50 * sh}px ${110 * sh}px -${40 * sh}px rgba(0,0,0,${0.35 * sh})`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: WHITE, fontFamily: SF, fontWeight: 600, fontSize: 44, whiteSpace: 'nowrap', overflow: 'hidden' }}>
        {label}
      </div>
    </>
  );
};

/* content for scene k: fades in after the morph lands, out just before the next morph */
const useScene = (k: number, B: number[]) => {
  const f = useF();
  const a = k === 0 ? 0 : B[k];
  const e = k < 4 ? B[k + 1] : 99999;
  const on = f >= a - 2 && f <= e + 2;
  const i = k === 0 ? 1 : ease(f, a + 3, 12, 0, 1, EASE);
  const o = k < 4 ? ease(f, e - 13, 8, 0, 1, EASE_IN) : 0;
  return { on, t: k === 0 ? f + 40 : f - a, op: i * (1 - o) };
};
/* on 9:16 the panel content is drawn ~18% larger so it reads on a phone */
const InShape: React.FC<{ s: Shape; op: number; children: React.ReactNode }> = ({ s, op, children }) => {
  const z = useLand() ? 1 : 1.18;
  return (
    <div style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, borderRadius: s.r, overflow: 'hidden', opacity: op }}>
      <div style={{ width: s.w / z, height: s.h / z, transform: `scale(${z})`, transformOrigin: '0 0' }}>{children}</div>
    </div>
  );
};
const Head: React.FC<{ t: number; text: string; op: number }> = ({ t, text, op }) => {
  const land = useLand();
  return (
  <div style={land ? { position: 'absolute', left: 130, top: 0, bottom: 0, width: 800, display: 'flex', flexDirection: 'column', justifyContent: 'center', opacity: op } : { position: 'absolute', left: 90, right: 90, top: 380, opacity: op }}>
    <div style={{ fontFamily: SF, fontWeight: 800, fontSize: land ? 116 : Math.min(124, 880 / (Math.max(...text.split('\n').map((l) => l.length)) * 0.6)), whiteSpace: 'nowrap', letterSpacing: '-0.05em', lineHeight: 1.0, color: WHITE, ...rise(t, 4, 34) }}>{lines(text)}</div>
  </div>
  );
};

/* the cover — also the first frame, so it works as the thumbnail */
const Cover: React.FC<{ w: Who }> = ({ w }) => {
  const f = useF();
  const { on, op } = useScene(0, useT(`int-${w.b}`, (SONG[w.b] ?? SONG.team).starts).B);
  const land = useLand();
  const s = useShapes().cover;
  if (!on) return null;
  return (
    <AbsoluteFill style={{ opacity: op }}>
      <div style={{ position: 'absolute', left: land ? 130 : 90, top: land ? 0 : 360, bottom: land ? 0 : undefined, width: 900, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: SF, color: WHITE }}>
        <div style={{ fontSize: land ? 34 : 36, fontWeight: 700, letterSpacing: '0.12em', opacity: 0.85 }}>MEET YOUR AI TEAM · 0{w.i}/06</div>
        <div style={{ fontSize: land ? 280 : 250, fontWeight: 800, letterSpacing: '-0.06em', lineHeight: 0.92, marginTop: 14 }}>{w.n}</div>
        <div style={{ fontSize: 64, fontWeight: 700, letterSpacing: '-0.03em', marginTop: 20 }}>{w.cover}</div>
      </div>
      <InShape s={s} op={1}>
        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Bot b={w.b} size={land ? 400 : 430} style={{ transform: `translate3d(0, ${Math.sin(f / 14) * 8}px, 0)` }} />
        </div>
      </InShape>
    </AbsoluteFill>
  );
};
const Brand: React.FC<{ w: Who; B: number[] }> = ({ B }) => {
  const f = useF();
  const o = 1 - ease(f, B[4] - 12, 10);
  return (
    <div style={{ position: 'absolute', left: useLand() ? 130 : 90, top: useLand() ? 70 : 235, display: 'flex', alignItems: 'center', gap: 14, opacity: o }}>
      <HMarkSvg size={40} color={WHITE} />
      <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 36, letterSpacing: '-0.035em', color: WHITE }}>HarperLinks</div>
    </div>
  );
};
const PanelScene: React.FC<{ w: Who; k: 1 | 2 | 3; B: number[] }> = ({ w, k, B }) => {
  const { on, t, op } = useScene(k, B);
  const SHAPE = useShapes();
  if (!on) return null;
  const type = w.order[k - 1];
  const P = type === 'feed' ? Feed : type === 'chat' ? Chat : Stat;
  return (
    <>
      <Head t={t} text={w[type].h} op={op} />
      <InShape s={SHAPE[type]} op={op}><P w={w} t={t} /></InShape>
    </>
  );
};
const End: React.FC<{ w: Who; B: number[] }> = ({ w, B }) => {
  const { on, t } = useScene(4, B);
  const land = useLand();
  if (!on) return null;
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, right: 0, top: land ? 130 : 600, display: 'flex', flexDirection: 'column', alignItems: 'center', fontFamily: SF }}>
        <Bot b={w.b} size={170} mood="wink" style={rise(t, 8, 30)} />
        <div style={{ fontWeight: 800, fontSize: 132, letterSpacing: '-0.06em', color: INK, lineHeight: 1, marginTop: 24, ...rise(t, 12, 34) }}>Coming soon.</div>
        <div style={{ fontSize: 44, fontWeight: 600, color: GREY, marginTop: 18, letterSpacing: '-0.02em', ...rise(t, 16, 20) }}>
          <span style={{ color: w.c, fontWeight: 800 }}>{w.n}</span> · {w.end}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: land ? 850 : 1460, textAlign: 'center', fontFamily: SF, fontWeight: 500, fontSize: 38, color: INK, ...rise(t, 22, 14) }}>harperlinks.com</div>
      <div style={{ position: 'absolute', left: land ? 120 : 90, top: land ? 70 : 235, display: 'flex', alignItems: 'center', gap: 14, ...rise(t, 6, 10) }}>
        <HMarkSvg size={40} color={INK} />
        <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 36, letterSpacing: '-0.035em', color: INK }}>HarperLinks</div>
      </div>
    </AbsoluteFill>
  );
};

const sfx = (B: number[], C: number[], CLICK: number, w: Who): Cue[] => {
  const list: Cue[] = [
    { at: 0, src: 'f-shine', vol: 0.22, dur: 60 },
    { at: C[0] + 14, src: `f-pluck${w.i - 1}`, vol: 0.24, dur: 18 },
  ];
  [1, 2, 3].forEach((k) => {
    list.push({ at: B[k] - 10, src: `f-morph${k % 4}`, vol: 0.34, dur: 16 });
    list.push({ at: B[k] - 1, src: 'f-hit', vol: 0.22, dur: 22 });
    const type = w.order[k - 1];
    if (type === 'feed') [0, 1, 2].forEach((j) => list.push({ at: B[k] + 16 + j * 9, src: `a-glass${j + 1}`, vol: 0.24, dur: 8 }));
    if (type === 'chat') [0, 1, 2].forEach((j) => list.push({ at: B[k] + 6 + j * 16, src: w.chat.msgs[j][0] ? 'f-msg' : 'a-bubble' + j, vol: 0.26, dur: 10 }));
    if (type === 'stat') [0, 1, 2, 3, 4].forEach((j) => list.push({ at: B[k] + 8 + j * 5, src: 'f-tick', vol: 0.18, dur: 3 }));
  });
  list.push(
    { at: B[4] - 12, src: 'a-wipe', vol: 0.32, dur: 26 },
    { at: B[4] + 8, src: 'a-sparkle', vol: 0.2, dur: 24 },
    { at: CLICK, src: 'a-ui', vol: 0.6, dur: 4 },
    { at: CLICK + 2, src: 'a-success', vol: 0.45, dur: 28 },
    { at: CLICK + 8, src: 'a-calm', vol: 0.32, dur: 60 },
  );
  return list;
};

/* mode 'song': the teammate's song only (no voice, no SFX). mode 'vo': voiceover + sound design template. */
export const AdIntro: React.FC<{ who: string; vo?: boolean; mode?: 'song' | 'vo' }> = ({ who, vo = true, mode = 'song' }) => {
  const w = WHO[who];
  const reel = `int-${w.b}`;
  const land = useLand();
  const song = mode === 'song' ? SONG[w.b] ?? SONG.team : undefined;
  const { B, C, CLICK } = useT(reel, song?.starts);
  return (
    <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
      <Background w={w} B={B} />
      <Brand w={w} B={B} />
      <Hero w={w} B={B} CLICK={CLICK} />
      <Cover w={w} />
      <PanelScene w={w} k={1} B={B} />
      <PanelScene w={w} k={2} B={B} />
      <PanelScene w={w} k={3} B={B} />
      <End w={w} B={B} />
      <Cursor keys={land ? [{ f: CLICK - 20, x: 1340, y: 960 }, { f: CLICK, x: 990, y: 755, click: true }, { f: CLICK + 18, x: 1290, y: 800 }] : [{ f: CLICK - 20, x: 880, y: 1640 }, { f: CLICK, x: 570, y: 1355, click: true }, { f: CLICK + 18, x: 820, y: 1420 }]} ripple="rgba(47,107,242,0.45)" bold />
      <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 60%, rgba(0,0,0,0.12) 100%)', opacity: 1 - ease(useF(), B[4] - 8, 20) }} />
      {song && <Audio src={staticFile(song.file)} volume={0.9} />}
      {!song && mode === 'vo' && vo && <Narration reel={reel} />}
      {!song && mode === 'vo' && <SfxTrack list={sfx(B, C, CLICK, w)} />}
    </AbsoluteFill>
  );
};
export const _u = [EASE_IN];

/* Instagram/TikTok highlight cover ("AI Team"): content kept inside the centre circle IG crops to */
export const HighlightCover: React.FC = () => {
  const B6 = ['riley', 'harper', 'flynn', 'sage', 'indi', 'darcy'];
  return (
    <AbsoluteFill style={{ background: `linear-gradient(160deg, #4C82F7, ${BLUE} 55%, #2253D6)`, alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ position: 'relative', width: 900, height: 900 }}>
        {B6.map((b, i) => {
          const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
          return (
            <div key={b} style={{ position: 'absolute', left: 450 + Math.cos(a) * 300 - 80, top: 450 + Math.sin(a) * 300 - 80, width: 160, height: 160, borderRadius: 80, background: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 20px 40px -16px rgba(0,0,0,0.35)' }}>
              <Bot b={b} size={112} mood="normal" />
            </div>
          );
        })}
        <div style={{ position: 'absolute', left: 450 - 110, top: 450 - 110, width: 220, height: 220, borderRadius: 110, background: WHITE, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 30px 60px -20px rgba(0,0,0,0.4)' }}>
          <HMarkSvg size={96} color={INK} />
        </div>
      </div>
      <div style={{ position: 'absolute', bottom: 420, fontFamily: SF, fontWeight: 800, fontSize: 92, letterSpacing: '-0.04em', color: WHITE }}>AI Team</div>
    </AbsoluteFill>
  );
};
