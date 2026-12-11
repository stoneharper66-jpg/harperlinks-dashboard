import React from 'react';
import { AbsoluteFill, Img, interpolate, staticFile } from 'remotion';
import { Cue, Cursor, Narration, vf, voEnd } from '../reels/apple';
import { EASE, EASE_IN, EASE_IO, HMark, SfxTrack, clamp, ease, useF } from '../reels/shared';
import { HMarkSvg } from './fx';

/* HarperLinks — 45s short film, 16:9. One continuous "hero shape" morphs into every screen;
   a new screen every 2–3 seconds. Cold open in letterbox → bars open on the logo → fast team run → offer → waitlist. */
const R = 'film';
const N = 17;
const C = Array.from({ length: N }, (_, i) => vf(R, i) - 1);
export const AD_FILM_TOTAL = voEnd(R) + 74;

const SF = '"Inter", -apple-system, "SF Pro Display", Arial, sans-serif';
const BLUE = '#2F6BF2';
const PURPLE = '#8056E8';
const WHITE = '#FFFFFF';
const INK = '#111114';
const GREY = '#6E6E73';
const TEAM = [
  { b: 'riley', n: 'Riley', r: 'Answers every call', c: '#E5484D' },
  { b: 'harper', n: 'Harper', r: 'Books the jobs', c: BLUE },
  { b: 'flynn', n: 'Flynn', r: 'Chases every lead', c: '#F08C00' },
  { b: 'sage', n: 'Sage', r: 'Keeps you posting', c: '#1FA855' },
  { b: 'indi', n: 'Indi', r: 'Runs your website', c: '#E5468F' },
  { b: 'darcy', n: 'Darcy', r: 'Keeps score', c: PURPLE },
];

/* scene k starts at B[k]; the shape morph runs B-8 … B+8, content lives between */
const B = C.map((c, i) => (i === 0 ? 0 : c - 2));
const sceneEnd = (k: number) => (k + 1 < N ? B[k + 1] : 99999);
const END = B[16];
const CLICK = END + 62;

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
type Shape = { x: number; y: number; w: number; h: number; r: number[]; c: RGB; sh?: number };
const sq = (x: number, y: number, w: number, h: number, r: number | number[], c: string, sh = 1): Shape => ({ x, y, w, h, r: Array.isArray(r) ? r : [r, r, r, r], c: hex(c), sh });

/* hero shape per scene */
const SH: Shape[] = [
  sq(560, 465, 800, 150, 40, '#2A2A31', 0.3), // 0 missed call notification
  sq(660, 380, 600, 230, [56, 56, 56, 14], '#2A2A31', 0.3), // 1 message bubble
  sq(540, 300, 840, 480, 36, '#2A2A31', 0.3), // 2 lead card
  sq(860, 380, 200, 200, 100, BLUE, 0.6), // 3 the blue dot (tick)
  sq(-190, -610, 2300, 2300, 1150, BLUE, 0), // 4 fills the frame
  sq(390, 250, 1140, 700, 28, '#FFFFFF', 1), // 5 product window
  sq(240, 250, 580, 580, 290, '#FFFFFF', 1), // 6 Riley · circle
  sq(1100, 250, 580, 580, 120, '#FFFFFF', 1), // 7 Harper · squircle
  sq(260, 520, 1400, 330, 165, '#FFFFFF', 1), // 8 Flynn · pill
  sq(1180, 130, 420, 820, 60, '#FFFFFF', 1), // 9 Sage · phone
  sq(200, 240, 1000, 620, 24, '#FFFFFF', 1), // 10 Indi · browser
  sq(1060, 240, 640, 620, 44, '#FFFFFF', 1), // 11 Darcy · report
  sq(885, 465, 150, 150, 75, '#FFFFFF', 1), // 12 hub circle
  sq(840, 170, 240, 240, 120, '#FFC93C', 0.6), // 13 sun → moon
  sq(510, 260, 900, 640, 36, '#FFFFFF', 1), // 14 today card
  sq(300, 270, 540, 540, 270, BLUE, 1), // 15 offer badge
  sq(740, 640, 440, 118, 59, BLUE, 0.6), // 16 waitlist button
];
const INTRO: Shape = sq(950, 530, 20, 20, 10, '#E5484D', 0);
/* background per scene */
const BG = ['#060709', '#060709', '#060709', '#060709', BLUE, BLUE, TEAM[0].c, TEAM[1].c, TEAM[2].c, TEAM[3].c, TEAM[4].c, TEAM[5].c, '#0A0C14', '#DCE6FF', '#EEF1F7', '#FFFFFF', '#FAFAFB'].map(hex);

const mixC = (a: RGB, b: RGB, p: number) => a.map((u, i) => Math.round(u + (b[i] - u) * p)) as RGB;
const rgb = (c: RGB) => `rgb(${c.join(',')})`;
/* which scene is active, and how far through the morph into it */
const at = (f: number) => {
  let k = 0;
  for (let i = 1; i < N; i++) if (f >= B[i] - 8) k = i;
  const p = k === 0 ? ease(f, 6, 16, 0, 1, EASE_IO) : ease(f, B[k] - 8, 16, 0, 1, EASE_IO);
  return { k, p };
};

const Background: React.FC = () => {
  const f = useF();
  const { k, p } = at(f);
  /* the next colour grows as a circle out of the morphing shape — no muddy colour blends */
  const prev = k === 0 ? BG[0] : BG[k - 1];
  const next = BG[k];
  const A = k === 0 ? INTRO : SH[k - 1], Z = SH[k];
  const sx = A.x + A.w / 2 + (Z.x + Z.w / 2 - A.x - A.w / 2) * p, sy = A.y + A.h / 2 + (Z.y + Z.h / 2 - A.y - A.h / 2) * p;
  const r0 = Math.min(A.w, A.h) * 0.45; // starts hidden behind the shape
  const night = k === 13 ? ease(f, B[13] + 34, 22, 0, 1, EASE_IO) : 0;
  const nextC = k === 13 ? mixC(next, hex('#0B1026'), night) : next;
  const rad = p > 0 ? r0 + (2400 - r0) * p : 0;
  const dark = k <= 3 || k === 12;
  return (
    <AbsoluteFill style={{ background: rgb(prev) }}>
      <div style={{ position: 'absolute', left: sx - rad, top: sy - rad, width: rad * 2, height: rad * 2, borderRadius: '50%', background: rgb(nextC) }} />
      {/* soft light that drifts — gives every colour field depth */}
      <div style={{ position: 'absolute', left: -400 + Math.sin(f / 60) * 120, top: -500, width: 1700, height: 1300, borderRadius: '50%', background: `radial-gradient(closest-side, rgba(255,255,255,${dark ? 0.05 : 0.16}), rgba(255,255,255,0))` }} />
      <div style={{ position: 'absolute', right: -500 + Math.cos(f / 70) * 140, bottom: -600, width: 1600, height: 1300, borderRadius: '50%', background: `radial-gradient(closest-side, rgba(0,0,0,${dark ? 0.3 : 0.05}), rgba(0,0,0,0))` }} />
    </AbsoluteFill>
  );
};

const Hero: React.FC = () => {
  const f = useF();
  const { k, p } = at(f);
  const a = k === 0 ? INTRO : SH[k - 1];
  const b = SH[k];
  const L = (u: number, v: number) => u + (v - u) * p;
  let x = L(a.x, b.x), y = L(a.y, b.y), w = L(a.w, b.w), h = L(a.h, b.h);
  const r = a.r.map((u, i) => L(u, b.r[i]));
  let c = mixC(a.c, b.c, p);
  /* intro: the red dot pulses like a heartbeat before it opens into the notification */
  if (k === 0 && f < 6) {
    const beat = 1 + 0.35 * Math.max(0, Math.sin(f / 2.2)) * (1 - f / 6);
    x -= (w * beat - w) / 2; y -= (h * beat - h) / 2; w *= beat; h *= beat;
  }
  /* 3: the dot swells before it floods the frame */
  if (k === 3) {
    const s = ease(f, B[3] + 40, 30, 0, 1, EASE_IO) * 0.18;
    x -= (w * s) / 2; y -= (h * s) / 2; w *= 1 + s; h *= 1 + s;
  }
  if (k === 13) c = mixC(c, hex('#EEF1FF'), ease(f, B[13] + 34, 22, 0, 1, EASE_IO));
  if (k === 16) return null; // the end card draws the button itself
  const sh = L(a.sh ?? 1, b.sh ?? 1);
  let mask: React.CSSProperties = {};
  if (k === 13) {
    const n = ease(f, B[13] + 34, 22, 0, 1, EASE_IO);
    if (n > 0) {
      const mx = w * (1.75 - 1.03 * n), my = h * (0.5 - 0.18 * n), mr = w * 0.43;
      const g = `radial-gradient(circle at ${mx}px ${my}px, transparent ${mr}px, #000 ${mr + 1.5}px)`;
      mask = { WebkitMaskImage: g, maskImage: g };
    }
  }
  const op = k === 0 ? Math.min(1, f / 2 + 0.2) : 1;
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: r.map((v) => `${v}px`).join(' '), background: rgb(c), opacity: op, boxShadow: k === 13 ? 'none' : `0 ${50 * sh}px ${110 * sh}px -${40 * sh}px rgba(0,0,0,${0.45 * sh}), 0 0 0 1px rgba(255,255,255,${k <= 3 ? 0.14 : 0})`, ...mask }} />
  );
};

/* content wrapper: sits exactly on the scene's settled shape; fades in after the morph lands, out before the next */
const Scene: React.FC<{ k: number; box?: boolean; children: (t: number, o: number) => React.ReactNode }> = ({ k, box = true, children }) => {
  const f = useF();
  const a = B[k], e = sceneEnd(k);
  if (f < a - 2 || f > e + 2) return null;
  const i = ease(f, a + 3, 12, 0, 1, EASE);
  const o = e < 99999 ? ease(f, e - 13, 8, 0, 1, EASE_IN) : 0;
  const s = SH[k];
  const st: React.CSSProperties = box ? { position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, overflow: 'hidden', borderRadius: s.r.map((v) => `${v}px`).join(' ') } : { position: 'absolute', inset: 0 };
  return <div style={{ ...st, opacity: i * (1 - o) }}>{children(f - a, i * (1 - o))}</div>;
};
const rise = (t: number, d: number, px = 26): React.CSSProperties => {
  const p = ease(t, d, 16, 0, 1, EASE);
  return { opacity: ease(t, d, 10), transform: `translate3d(0, ${(1 - p) * px}px, 0)` };
};
const Big: React.FC<{ t: number; d: number; size: number; color: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ t, d, size, color, children, style }) => (
  <div style={{ fontFamily: SF, fontWeight: 800, fontSize: size, letterSpacing: '-0.05em', lineHeight: 0.98, color, ...rise(t, d, 34), ...style }}>{children}</div>
);
const Small: React.FC<{ t: number; d: number; size: number; color: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ t, d, size, color, children, style }) => (
  <div style={{ fontFamily: SF, fontWeight: 500, fontSize: size, letterSpacing: '-0.01em', color, ...rise(t, d, 18), ...style }}>{children}</div>
);
const Tick: React.FC<{ p: number; size: number; color?: string; w?: number }> = ({ p, size, color = WHITE, w = 3.2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5 10 17.5 19 7" strokeDasharray={22} strokeDashoffset={22 * (1 - p)} />
  </svg>
);
const Bot: React.FC<{ b: string; size: number; mood?: string; style?: React.CSSProperties }> = ({ b, size, mood = 'happy', style }) => (
  <Img src={staticFile(`bots/${b}-${mood}.svg`)} style={{ width: size, height: size, display: 'block', ...style }} />
);

/* ───── cold open ───── */
const S0: React.FC = () => (
  <Scene k={0}>
    {(t) => (
      <div style={{ display: 'flex', alignItems: 'center', height: '100%', padding: '0 34px', gap: 28, fontFamily: SF }}>
        <div style={{ width: 84, height: 84, borderRadius: 42, background: '#E5484D', display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `rotate(${Math.sin(t * 1.6) * 10 * (1 - ease(t, 10, 30))}deg)` }}>
          <svg width={44} height={44} viewBox="0 0 24 24" fill={WHITE}><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" /></svg>
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ color: WHITE, fontWeight: 700, fontSize: 44, letterSpacing: '-0.02em' }}>Missed call</div>
          <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 30, marginTop: 4 }}>New customer · 11:42 pm</div>
        </div>
        <div style={{ color: '#E5484D', fontWeight: 700, fontSize: 36, fontVariantNumeric: 'tabular-nums' }}>{Math.min(3, 1 + Math.floor(Math.max(0, t - 30) / 12))}</div>
      </div>
    )}
  </Scene>
);
const S1: React.FC = () => (
  <Scene k={1} box={false}>
    {(t) => {
      const s = SH[1];
      return (
        <>
          {/* older unread bubbles stack behind */}
          {[0, 1].map((j) => (
            <div key={j} style={{ position: 'absolute', left: s.x + 40 + j * 40, top: s.y - 70 - j * 56, width: s.w - 80 - j * 80, height: 90, borderRadius: 30, background: '#2A2A31', opacity: 0.55 - j * 0.2, ...rise(t, 8 + j * 5, 20) }} />
          ))}
          <div style={{ position: 'absolute', left: s.x, top: s.y, width: s.w, height: s.h, padding: '40px 48px', boxSizing: 'border-box', fontFamily: SF }}>
            <div style={{ color: WHITE, fontSize: 46, fontWeight: 600, letterSpacing: '-0.02em', lineHeight: 1.2 }}>Hi! Are you free this Saturday?</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 26, color: 'rgba(255,255,255,0.45)', fontSize: 28 }}>
              <div style={{ width: 16, height: 16, borderRadius: 8, background: BLUE, opacity: 0.6 + 0.4 * Math.sin(t / 4) }} /> Unread · 9 hours
            </div>
          </div>
        </>
      );
    }}
  </Scene>
);
const S2: React.FC = () => (
  <Scene k={2}>
    {(t) => {
      const cool = ease(t, 22, 40, 0, 1, EASE_IO);
      const warm = mixC(hex('#F08C00'), hex('#5A6B85'), cool);
      return (
        <div style={{ padding: 54, fontFamily: SF, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', filter: `saturate(${1 - cool * 0.8})` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ color: 'rgba(255,255,255,0.55)', fontSize: 30, fontWeight: 600 }}>NEW ENQUIRY</div>
            <div style={{ padding: '10px 22px', borderRadius: 99, background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)', fontSize: 26 }}>Waiting {1 + Math.floor(cool * 2.99)} {1 + Math.floor(cool * 2.99) > 1 ? 'days' : 'day'}</div>
          </div>
          <div style={{ color: WHITE, fontSize: 92, fontWeight: 800, letterSpacing: '-0.04em', marginTop: 30 }}>$2,400 job</div>
          <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 32, marginTop: 6 }}>Kitchen renovation · quote requested</div>
          <div style={{ flex: 1 }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div style={{ flex: 1, height: 14, borderRadius: 7, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
              <div style={{ width: `${(1 - cool * 0.85) * 100}%`, height: '100%', borderRadius: 7, background: rgb(warm) }} />
            </div>
            <div style={{ color: rgb(warm), fontSize: 30, fontWeight: 700, width: 110 }}>{cool > 0.6 ? 'Cold' : 'Hot'}</div>
          </div>
        </div>
      );
    }}
  </Scene>
);
const S3: React.FC = () => (
  <Scene k={3}>
    {(t) => (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Tick p={ease(t, 14, 20, 0, 1, EASE_IO)} size={110} w={3} />
      </div>
    )}
  </Scene>
);

/* ───── title ───── */
const S4: React.FC = () => (
  <Scene k={4} box={false}>
    {(t) => (
      <AbsoluteFill style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 36 }}>
        <div style={{ transform: `scale(${0.9 + 0.1 * ease(t, 0, 30, 0, 1, EASE)})` }}>
          <HMark size={190} color={WHITE} assemble={ease(t, 2, 26, 0, 1, EASE_IO)} />
        </div>
        <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 150, letterSpacing: '-0.06em', color: WHITE, lineHeight: 1, ...rise(t, 12, 40) }}>HarperLinks</div>
      </AbsoluteFill>
    )}
  </Scene>
);
const S5: React.FC = () => (
  <>
    <Scene k={5} box={false}>
      {(t) => (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 82, textAlign: 'center' }}>
          <Big t={t} d={4} size={104} color={WHITE}>Your AI front office.</Big>
        </div>
      )}
    </Scene>
    <Scene k={5}>
      {(t) => (
        <div style={{ display: 'flex', height: '100%', fontFamily: SF }}>
          <div style={{ width: 250, background: '#F5F6F8', padding: '36px 26px', boxSizing: 'border-box' }}>
            <HMarkSvg size={38} color={INK} />
            {['Overview', 'Team', 'Inbox', 'Bookings', 'Leads', 'Reports'].map((m, i) => (
              <div key={m} style={{ marginTop: i ? 14 : 34, padding: '12px 16px', borderRadius: 12, fontSize: 24, fontWeight: i ? 500 : 700, color: i ? GREY : INK, background: i ? 'transparent' : WHITE, ...rise(t, 6 + i * 2, 12) }}>{m}</div>
            ))}
          </div>
          <div style={{ flex: 1, padding: '40px 46px' }}>
            <div style={{ display: 'flex', gap: 22 }}>
              {[['Calls answered', 1284], ['Jobs booked', 342], ['Leads won', 96]].map(([l, v], i) => (
                <div key={l as string} style={{ flex: 1, padding: '24px 26px', borderRadius: 20, background: '#F5F6F8', ...rise(t, 8 + i * 3, 16) }}>
                  <div style={{ fontSize: 22, color: GREY }}>{l}</div>
                  <div style={{ fontSize: 58, fontWeight: 800, letterSpacing: '-0.04em', color: INK, fontVariantNumeric: 'tabular-nums' }}>{Math.round((v as number) * ease(t, 10, 40, 0, 1, EASE)).toLocaleString('en-AU')}</div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 26, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {TEAM.map((m, i) => (
                <div key={m.b} style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 18px', borderRadius: 16, border: '2px solid #EEEFF2', ...rise(t, 14 + i * 2, 14) }}>
                  <Bot b={m.b} size={52} mood="normal" />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 24, fontWeight: 700, color: INK }}>{m.n}</div>
                    <div style={{ fontSize: 19, color: GREY }}>{m.r}</div>
                  </div>
                  <div style={{ width: 14, height: 14, borderRadius: 7, background: '#22C55E' }} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </Scene>
  </>
);

/* ───── the team run: each one a new shape ───── */
const Name: React.FC<{ k: number; i: number; x: number; y: number; align?: 'left' | 'center' }> = ({ k, i, x, y, align = 'left' }) => (
  <Scene k={k} box={false}>
    {(t) => (
      <div style={{ position: 'absolute', left: x, top: y, width: align === 'center' ? 1920 - 2 * x : 760, textAlign: align }}>
        <Small t={t} d={3} size={34} color="rgba(255,255,255,0.8)" style={{ fontWeight: 600, letterSpacing: '0.08em' }}>{`0${i + 1} · AI EMPLOYEE`}</Small>
        <Big t={t} d={6} size={170} color={WHITE} style={{ marginTop: 6 }}>{TEAM[i].n}</Big>
        <Small t={t} d={11} size={54} color={WHITE} style={{ fontWeight: 600, letterSpacing: '-0.025em', marginTop: 8 }}>{TEAM[i].r}.</Small>
      </div>
    )}
  </Scene>
);
const S6: React.FC = () => (
  <>
    <Name k={6} i={0} x={960} y={340} />
    <Scene k={6}>
      {(t) => (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 26, fontFamily: SF }}>
          <Bot b="riley" size={170} style={rise(t, 4, 30)} />
          <div style={{ display: 'flex', gap: 7, alignItems: 'center', height: 70 }}>
            {Array.from({ length: 17 }).map((_, j) => (
              <div key={j} style={{ width: 9, borderRadius: 5, background: TEAM[0].c, height: 12 + 50 * Math.abs(Math.sin(t / 3 + j * 0.8)) * Math.sin((j / 16) * Math.PI) * ease(t, 8, 10) }} />
            ))}
          </div>
          <div style={{ padding: '12px 26px', borderRadius: 99, background: '#FDECEC', color: TEAM[0].c, fontSize: 28, fontWeight: 700, fontVariantNumeric: 'tabular-nums', ...rise(t, 10, 14) }}>On a call · 0:{String(Math.floor(t / 3) % 60).padStart(2, '0')}</div>
        </div>
      )}
    </Scene>
  </>
);
const S7: React.FC = () => (
  <>
    <Name k={7} i={1} x={190} y={340} />
    <Scene k={7}>
      {(t) => {
        const pick = ease(t, 22, 10, 0, 1, EASE_IO);
        return (
          <div style={{ padding: 54, fontFamily: SF, height: '100%', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
              <Bot b="harper" size={72} />
              <div style={{ fontSize: 34, fontWeight: 800, color: INK, letterSpacing: '-0.02em' }}>This week</div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginTop: 30 }}>
              {['M', 'T', 'W', 'T', 'F'].map((d, j) => <div key={j} style={{ textAlign: 'center', color: GREY, fontSize: 22, fontWeight: 600 }}>{d}</div>)}
              {Array.from({ length: 15 }).map((_, j) => {
                const hit = j === 8;
                const busy = [0, 3, 6, 12, 14].includes(j);
                return (
                  <div key={j} style={{ height: 62, borderRadius: 14, background: hit ? rgb(mixC(hex('#EEF1F7'), hex(BLUE), pick)) : busy ? '#DDE6FD' : '#F3F4F7', transform: hit ? `scale(${1 + 0.1 * Math.max(0, 1 - Math.abs(t - 22) / 6)})` : undefined, display: 'flex', alignItems: 'center', justifyContent: 'center', ...rise(t, 4 + j, 10) }}>
                    {hit && <Tick p={ease(t, 26, 10, 0, 1, EASE_IO)} size={34} />}
                  </div>
                );
              })}
            </div>
            <div style={{ marginTop: 26, fontSize: 28, fontWeight: 700, color: BLUE, ...rise(t, 28, 12) }}>Sat 10:00 am · Booked</div>
          </div>
        );
      }}
    </Scene>
  </>
);
const S8: React.FC = () => (
  <>
    <Name k={8} i={2} x={260} y={120} align="center" />
    <Scene k={8}>
      {(t) => {
        const cols = ['New', 'Followed up', 'Won'];
        return (
          <div style={{ display: 'flex', alignItems: 'center', height: '100%', padding: '0 70px', gap: 30, fontFamily: SF }}>
            <Bot b="flynn" size={160} style={rise(t, 4, 24)} />
            {cols.map((c, j) => (
              <div key={c} style={{ flex: 1, height: 220, borderRadius: 36, background: '#F5F6F8', padding: '20px 24px', boxSizing: 'border-box', ...rise(t, 6 + j * 2, 16) }}>
                <div style={{ fontSize: 24, fontWeight: 700, color: j === 2 ? '#1FA855' : GREY }}>{c}</div>
                <div style={{ fontSize: 96, fontWeight: 800, letterSpacing: '-0.05em', color: j === 2 ? '#1FA855' : INK, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>
                  {Math.round([18, 12, 7][j] * ease(t, 10 + j * 4, 34, 0, 1, EASE))}
                </div>
              </div>
            ))}
          </div>
        );
      }}
    </Scene>
  </>
);
const S9: React.FC = () => (
  <>
    <Name k={9} i={3} x={190} y={340} />
    <Scene k={9}>
      {(t) => (
        <div style={{ padding: '46px 30px', fontFamily: SF, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <Bot b="sage" size={60} />
            <div style={{ fontSize: 26, fontWeight: 700, color: INK }}>Scheduled · Fri 9am</div>
          </div>
          <div style={{ height: 380, borderRadius: 28, background: `linear-gradient(140deg, #9BE7B5, #1FA855)`, ...rise(t, 6, 30), display: 'flex', alignItems: 'flex-end', padding: 26, boxSizing: 'border-box' }}>
            <div style={{ color: WHITE, fontSize: 40, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.05 }}>Weekend<br />special is on.</div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', ...rise(t, 12, 12) }}>
            <div style={{ fontSize: 30, fontWeight: 800, color: INK, fontVariantNumeric: 'tabular-nums' }}>♥ {Math.round(1240 * ease(t, 14, 40, 0, 1, EASE)).toLocaleString('en-AU')}</div>
            <div style={{ fontSize: 24, color: GREY }}>+ 86 comments</div>
          </div>
        </div>
      )}
    </Scene>
  </>
);
const S10: React.FC = () => (
  <>
    <Name k={10} i={4} x={1270} y={340} />
    <Scene k={10}>
      {(t) => (
        <div style={{ fontFamily: SF, height: '100%' }}>
          <div style={{ height: 58, background: '#F2F3F5', display: 'flex', alignItems: 'center', gap: 10, padding: '0 24px' }}>
            {['#FF5F57', '#FEBC2E', '#28C840'].map((c) => <div key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />)}
            <div style={{ marginLeft: 20, flex: 1, height: 32, borderRadius: 10, background: WHITE, color: GREY, fontSize: 18, display: 'flex', alignItems: 'center', padding: '0 16px' }}>yourbusiness.com.au</div>
          </div>
          <div style={{ padding: '36px 46px', display: 'flex', flexDirection: 'column', gap: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20, ...rise(t, 4, 18) }}>
              <Bot b="indi" size={70} />
              <div style={{ height: 22, width: 300, borderRadius: 11, background: '#EDEEF2' }} />
            </div>
            <div style={{ height: 210, borderRadius: 22, background: 'linear-gradient(120deg, #FBD3E6, #E5468F)', ...rise(t, 8, 30), display: 'flex', alignItems: 'center', padding: '0 40px' }}>
              <div style={{ color: WHITE, fontSize: 54, fontWeight: 800, letterSpacing: '-0.04em' }}>New prices, live.</div>
            </div>
            <div style={{ display: 'flex', gap: 18 }}>
              {[0, 1, 2].map((j) => <div key={j} style={{ flex: 1, height: 120, borderRadius: 18, background: '#F3F4F7', ...rise(t, 12 + j * 3, 20) }} />)}
            </div>
          </div>
        </div>
      )}
    </Scene>
  </>
);
const S11: React.FC = () => (
  <>
    <Name k={11} i={5} x={190} y={340} />
    <Scene k={11}>
      {(t) => {
        const H = [0.35, 0.5, 0.42, 0.62, 0.7, 0.86, 1];
        return (
          <div style={{ padding: 50, fontFamily: SF, height: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
              <Bot b="darcy" size={66} />
              <div style={{ fontSize: 28, fontWeight: 700, color: GREY }}>Revenue · this month</div>
            </div>
            <div style={{ fontSize: 110, fontWeight: 800, letterSpacing: '-0.05em', color: INK, marginTop: 10, fontVariantNumeric: 'tabular-nums' }}>+{Math.round(38 * ease(t, 8, 36, 0, 1, EASE))}%</div>
            <div style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 16 }}>
              {H.map((h, j) => <div key={j} style={{ flex: 1, height: `${h * 100 * ease(t, 6 + j * 2.5, 22, 0, 1, EASE)}%`, borderRadius: 14, background: j === H.length - 1 ? PURPLE : '#E4DCFA' }} />)}
            </div>
          </div>
        );
      }}
    </Scene>
  </>
);

/* ───── one team ───── */
const RING = 290;
const S12: React.FC = () => (
  <Scene k={12} box={false}>
    {(t) => {
      const cx = 960, cy = 540;
      return (
        <>
          <svg width={1920} height={1080} style={{ position: 'absolute', inset: 0 }}>
            {TEAM.map((m, j) => {
              const a = -Math.PI / 2 + (j / 6) * Math.PI * 2 + t * 0.006;
              const p = ease(t, 4 + j * 2, 18, 0, 1, EASE);
              return <line key={m.b} x1={cx} y1={cy} x2={cx + Math.cos(a) * RING * p} y2={cy + Math.sin(a) * RING * p} stroke="rgba(255,255,255,0.18)" strokeWidth={3} />;
            })}
            <circle cx={cx} cy={cy} r={RING} fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth={2} strokeDasharray={`${2 * Math.PI * RING * ease(t, 8, 30, 0, 1, EASE_IO)} 99999`} transform={`rotate(-90 ${cx} ${cy})`} />
          </svg>
          {TEAM.map((m, j) => {
            const a = -Math.PI / 2 + (j / 6) * Math.PI * 2 + t * 0.006;
            const p = ease(t, 4 + j * 2, 18, 0, 1, EASE);
            const x = cx + Math.cos(a) * RING * (0.4 + 0.6 * p), y = cy + Math.sin(a) * RING * (0.4 + 0.6 * p);
            return (
              <div key={m.b} style={{ position: 'absolute', left: x - 64, top: y - 64, width: 128, height: 128, borderRadius: 64, background: m.c, opacity: p, transform: `scale(${0.5 + 0.5 * p})`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 60px ${m.c}66` }}>
                <Bot b={m.b} size={92} mood="normal" />
              </div>
            );
          })}
          <div style={{ position: 'absolute', left: 885, top: 465, width: 150, height: 150, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <HMarkSvg size={66} color={INK} />
          </div>
          <div style={{ position: 'absolute', left: 100, top: 300 }}>
            <Big t={t} d={6} size={100} color={WHITE}>6 AI<br />employees.</Big>
          </div>
          <div style={{ position: 'absolute', right: 110, top: 360, textAlign: 'right' }}>
            <Big t={t} d={20} size={100} color={WHITE}>1 team.</Big>
          </div>
        </>
      );
    }}
  </Scene>
);
const S13: React.FC = () => (
  <Scene k={13} box={false}>
    {(t) => {
      const night = ease(t, 34, 22, 0, 1, EASE_IO);
      const hr = interpolate(t, [10, 60], [9, 26], clamp); // 9am → 2am
      const h24 = Math.floor(hr) % 24;
      const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
      const ink = rgb(mixC(hex(INK), hex(WHITE), night));
      return (
        <>
          {/* stars */}
          {Array.from({ length: 40 }).map((_, j) => (
            <div key={j} style={{ position: 'absolute', left: (j * 733 + j * j * 37) % 1920, top: 30 + ((j * 389 + j * j * 17) % 520), width: 3, height: 3, borderRadius: 2, background: WHITE, opacity: night * (0.3 + 0.6 * Math.abs(Math.sin((t + j * 7) / 9))) }} />
          ))}
          <div style={{ position: 'absolute', left: 0, right: 0, top: 470, textAlign: 'center', fontFamily: SF, fontWeight: 800, fontSize: 150, letterSpacing: '-0.05em', color: ink, fontVariantNumeric: 'tabular-nums', ...rise(t, 4, 24) }}>
            {h12}:00 <span style={{ fontSize: 70, letterSpacing: '0' }}>{h24 < 12 ? 'am' : 'pm'}</span>
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 690, display: 'flex', justifyContent: 'center', gap: 30 }}>
            {TEAM.map((m, j) => (
              <div key={m.b} style={{ position: 'relative', ...rise(t, 8 + j * 1.5, 20) }}>
                <Bot b={m.b} size={110} mood="normal" />
                <div style={{ position: 'absolute', right: 6, bottom: 6, width: 22, height: 22, borderRadius: 11, background: '#22C55E', border: `4px solid ${night > 0.5 ? '#0B1026' : '#DCE6FF'}` }} />
              </div>
            ))}
          </div>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 880, textAlign: 'center' }}>
            <Small t={t} d={10} size={44} color={ink} style={{ fontWeight: 700 }}>Day and night. Always on.</Small>
          </div>
        </>
      );
    }}
  </Scene>
);
const DONE = ['12 calls answered', '5 jobs booked', '8 leads followed up', '3 posts published', 'Website updated', 'Weekly report sent'];
const S14: React.FC = () => (
  <>
    <Scene k={14} box={false}>
      {(t) => (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 90, textAlign: 'center' }}>
          <Big t={t} d={4} size={96} color={INK}>Back to the work you love.</Big>
        </div>
      )}
    </Scene>
    <Scene k={14}>
      {(t) => (
        <div style={{ padding: '44px 56px', fontFamily: SF }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 34, fontWeight: 800, color: INK }}>Today</div>
            <div style={{ fontSize: 24, color: '#1FA855', fontWeight: 700 }}>All handled</div>
          </div>
          {DONE.map((d, j) => {
            const p = ease(t, 8 + j * 5, 10, 0, 1, EASE_IO);
            return (
              <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 22, marginTop: 20, ...rise(t, 4 + j * 2.5, 14) }}>
                <div style={{ width: 52, height: 52, borderRadius: 26, background: rgb(mixC(hex('#E7E9EE'), hex('#1FA855'), p)), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Tick p={p} size={30} />
                </div>
                <div style={{ flex: 1, fontSize: 32, fontWeight: 600, color: INK }}>{d}</div>
                <Bot b={TEAM[[0, 1, 2, 3, 4, 5][j]].b} size={46} mood="normal" style={{ opacity: 0.9 }} />
              </div>
            );
          })}
        </div>
      )}
    </Scene>
  </>
);
const S15: React.FC = () => (
  <>
    <Scene k={15}>
      {(t) => (
        <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontFamily: SF, color: WHITE }}>
          <div style={{ fontSize: 210, fontWeight: 800, letterSpacing: '-0.06em', lineHeight: 0.9, fontVariantNumeric: 'tabular-nums' }}>{Math.round(50 * ease(t, 6, 30, 0, 1, EASE))}%</div>
          <div style={{ fontSize: 40, fontWeight: 700, letterSpacing: '0.06em', marginTop: 10, ...rise(t, 14, 12) }}>OFF FOR LIFE</div>
        </div>
      )}
    </Scene>
    <Scene k={15} box={false}>
      {(t) => (
        <div style={{ position: 'absolute', left: 960, top: 330 }}>
          <Small t={t} d={4} size={34} color={GREY} style={{ fontWeight: 700, letterSpacing: '0.08em' }}>LAUNCH OFFER</Small>
          <Big t={t} d={8} size={120} color={INK} style={{ marginTop: 8 }}>First 10<br />users.</Big>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 16, marginTop: 40, padding: '18px 30px', borderRadius: 99, background: '#F1F3F8', fontFamily: SF, fontSize: 34, fontWeight: 600, color: INK, ...rise(t, 26, 16) }}>
            <span style={{ color: BLUE, fontWeight: 800 }}>30% off</span> for the next 30
          </div>
        </div>
      )}
    </Scene>
  </>
);

/* ───── end card · the hero shape becomes the button ───── */
const WaitlistButton: React.FC<{ f: number }> = ({ f }) => {
  const c = CLICK;
  const press = Math.max(0, 1 - Math.abs(f - c) / 4);
  const toCircle = ease(f, c + 1, 9, 0, 1, EASE_IO);
  const toPill = ease(f, c + 14, 14, 0, 1, EASE);
  const tick = ease(f, c + 6, 8, 0, 1, EASE_IO);
  const W0 = 440, H0 = 118, W2 = 560;
  const w = toPill > 0 ? H0 + (W2 - H0) * toPill : W0 + (H0 - W0) * toCircle;
  const g = ease(f, c + 7, 6);
  const bg = rgb(mixC(hex(BLUE), hex('#34C759'), g));
  const rip = Math.min(1, Math.max(0, (f - c) / 16));
  return (
    <div style={{ position: 'absolute', left: 960 - W2 / 2, top: SH[16].y, width: W2, height: H0, display: 'flex', justifyContent: 'center' }}>
      {f >= c && f < c + 16 && <div style={{ position: 'absolute', left: W2 / 2 - 70 - 90 * rip, top: H0 / 2 - 70 - 90 * rip, width: 140 + 180 * rip, height: 140 + 180 * rip, borderRadius: '50%', border: `4px solid rgba(47,107,242,${0.5 * (1 - rip)})` }} />}
      <div style={{ width: w, height: H0, borderRadius: 999, background: bg, color: WHITE, fontFamily: SF, fontWeight: 600, fontSize: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', whiteSpace: 'nowrap', transform: `scale(${1 - 0.06 * press})`, boxShadow: `0 20px 50px -18px ${bg}` }}>
        {toCircle < 0.4 && <span style={{ opacity: ease(f, END + 10, 10) * (1 - toCircle * 2.5) }}>Join the waitlist</span>}
        {toCircle >= 0.4 && toPill < 0.35 && <Tick p={tick} size={52} />}
        {toPill >= 0.35 && <span style={{ opacity: (toPill - 0.35) / 0.65 }}>You’re on the list ✓</span>}
      </div>
    </div>
  );
};
const S16: React.FC = () => {
  const f = useF();
  if (f < END - 8) return null;
  const t = f - END;
  /* the button is the hero shape: until the morph lands, Hero draws the moving shape; from here we take over */
  return (
    <AbsoluteFill>
      {f >= END + 8 && <WaitlistButton f={f} />}
      {f < END + 8 && (() => {
        const { p } = at(f);
        const a = SH[15], b = SH[16];
        const L = (u: number, v: number) => u + (v - u) * p;
        return <div style={{ position: 'absolute', left: L(a.x, 960 - 220), top: L(a.y, b.y), width: L(a.w, b.w), height: L(a.h, b.h), borderRadius: L(a.r[0], b.r[0]), background: BLUE }} />;
      })()}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 170, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 18, ...rise(t, 6, 16) }}>
          <HMarkSvg size={54} color={INK} />
          <div style={{ fontFamily: SF, fontWeight: 800, fontSize: 52, letterSpacing: '-0.04em', color: INK }}>HarperLinks</div>
        </div>
        <Big t={t} d={10} size={150} color={INK} style={{ marginTop: 26, letterSpacing: '-0.065em' }}>Coming soon.</Big>
        <div style={{ display: 'flex', gap: 22, marginTop: 34 }}>
          {TEAM.map((m, i) => {
            const p = ease(t, 18 + i * 2.5, 16, 0, 1, EASE);
            return <Bot key={m.b} b={m.b} size={92} mood="normal" style={{ opacity: p, transform: `translate3d(0, ${(1 - p) * 34 + Math.sin((t + i * 8) / 12) * 4}px, 0)`, filter: 'drop-shadow(0 12px 12px rgba(20,24,60,0.14))' }} />;
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 800, textAlign: 'center' }}>
        <Small t={t} d={26} size={40} color={INK}>harperlinks.com</Small>
      </div>
    </AbsoluteFill>
  );
};
const EndCursor: React.FC = () => <Cursor keys={[{ f: CLICK - 20, x: 1340, y: 950 }, { f: CLICK, x: 990, y: 705, click: true }, { f: CLICK + 18, x: 1260, y: 760 }]} ripple="rgba(47,107,242,0.45)" bold />;

/* ───── cinema frame: letterbox for the cold open, grain + vignette throughout ───── */
const Frame: React.FC = () => {
  const f = useF();
  const open = ease(f, B[4] - 6, 22, 0, 1, EASE_IO);
  const bar = 138 * (1 - open);
  const fade = 1 - ease(f, 0, 14); // fade up from black
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,0.28) 100%)', opacity: 1 - ease(f, B[4] - 6, 22) * 0.75 }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: bar, background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: bar, background: '#000' }} />
      <AbsoluteFill style={{ background: '#000', opacity: fade }} />
    </AbsoluteFill>
  );
};
/* white flash on the title hit */
const Flash: React.FC = () => {
  const f = useF();
  const o = Math.max(0, 1 - Math.abs(f - B[4]) / 7) * 0.5;
  return o > 0 ? <AbsoluteFill style={{ background: WHITE, opacity: o }} /> : null;
};

const SFX: Cue[] = [
  { at: 0, src: 'f-drone', vol: 0.55, dur: 240 },
  { at: 1, src: 'f-heart', vol: 0.6, dur: 26 },
  { at: B[0] + 18, src: 'f-buzz', vol: 0.4, dur: 26 },
  { at: B[0] + 48, src: 'f-buzz', vol: 0.3, dur: 26 },
  { at: B[1] - 10, src: 'f-morph0', vol: 0.32, dur: 18 },
  { at: B[1] + 30, src: 'f-msg', vol: 0.32, dur: 12 },
  { at: B[2] - 10, src: 'f-morph2', vol: 0.32, dur: 18 },
  { at: B[2] + 30, src: 'f-cold', vol: 0.35, dur: 30 },
  { at: B[3] - 10, src: 'f-morph1', vol: 0.34, dur: 18 },
  { at: B[3] + 12, src: 'f-heart', vol: 0.5, dur: 26 },
  { at: B[3] + 18, src: 'a-glass2', vol: 0.3, dur: 8 },
  { at: B[4] - 60, src: 'f-riser', vol: 0.5, dur: 60 },
  { at: B[4] - 1, src: 'f-impact', vol: 0.75, dur: 90 },
  { at: B[4] + 6, src: 'f-shine', vol: 0.32, dur: 70 },
  { at: B[5] - 10, src: 'f-morph3', vol: 0.36, dur: 16 },
  ...[0, 1, 2].map((j) => ({ at: B[5] + 14 + j * 3, src: `a-tap${j}`, vol: 0.18, dur: 6 })),
  ...TEAM.map((_, i) => ({ at: B[6 + i] - 10, src: `f-morph${i % 4}`, vol: 0.36, dur: 16 })),
  ...TEAM.map((_, i) => ({ at: B[6 + i] - 1, src: 'f-hit', vol: 0.32, dur: 26 })),
  ...TEAM.map((_, i) => ({ at: C[6 + i] + 22, src: `f-pluck${i}`, vol: 0.24, dur: 18 })),
  { at: B[7] + 24, src: 'a-ui', vol: 0.3, dur: 4 },
  { at: B[12] - 10, src: 'f-morph1', vol: 0.36, dur: 16 },
  { at: B[12] - 1, src: 'f-impact', vol: 0.45, dur: 70 },
  ...TEAM.map((_, i) => ({ at: B[12] + 4 + i * 2, src: `a-zip${i % 3}`, vol: 0.16, dur: 8 })),
  { at: B[13] - 10, src: 'f-morph2', vol: 0.34, dur: 16 },
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((j) => ({ at: B[13] + 12 + j * 6, src: 'f-tick', vol: 0.28, dur: 3 })),
  { at: B[13] + 36, src: 'a-swell', vol: 0.22, dur: 40 },
  { at: B[14] - 10, src: 'f-morph0', vol: 0.34, dur: 16 },
  ...DONE.map((_, j) => ({ at: B[14] + 10 + j * 5, src: `a-glass${j % 6}`, vol: 0.2, dur: 8 })),
  { at: B[15] - 10, src: 'f-morph3', vol: 0.36, dur: 16 },
  { at: B[15] - 1, src: 'f-hit', vol: 0.4, dur: 26 },
  { at: B[15] + 34, src: 'a-sparkle', vol: 0.22, dur: 24 },
  { at: B[16] - 10, src: 'f-morph1', vol: 0.36, dur: 16 },
  ...TEAM.map((_, i) => ({ at: Math.round(B[16] + 18 + i * 2.5), src: `a-bloop${i}`, vol: 0.22, dur: 8 })),
  { at: CLICK, src: 'a-ui', vol: 0.6, dur: 4 },
  { at: CLICK + 2, src: 'a-success', vol: 0.45, dur: 28 },
  { at: CLICK + 8, src: 'a-calm', vol: 0.35, dur: 60 },
];

export const AdFilm: React.FC<{ vo?: boolean }> = ({ vo = true }) => (
  <AbsoluteFill style={{ background: '#000', overflow: 'hidden' }}>
    <Background />
    <Hero />
    <S0 />
    <S1 />
    <S2 />
    <S3 />
    <S4 />
    <S5 />
    <S6 />
    <S7 />
    <S8 />
    <S9 />
    <S10 />
    <S11 />
    <S12 />
    <S13 />
    <S14 />
    <S15 />
    <S16 />
    <EndCursor />
    <Flash />
    <Frame />
    {vo && <Narration reel={R} />}
    <SfxTrack list={SFX} />
  </AbsoluteFill>
);

export const _u = [EASE_IN];
