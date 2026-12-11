/* The VideoSpec an AI employee writes. The renderer fills the BeatMorph template with it;
   the AI never writes animation code. The dashboard validates every field (src/videospec.js)
   before a render is queued, so the template can trust the lengths below. */
export type FeedScene = { type: 'feed'; headline: string; title: string; done?: string; rows: [string, string, string][] };
export type ChatScene = { type: 'chat'; headline: string; title: string; msgs: [boolean, string][] };
export type StatScene = { type: 'stat'; headline: string; value: number; pre?: string; suf?: string; label: string; trend?: 'up' | null; source: 'customer-data' };
export type Scene = FeedScene | ChatScene | StatScene;

export type VideoSpec = {
  template: 'beat-morph';
  format?: '9x16' | '16x9' | 'both';
  brand: { name: string; color: string; logo?: string | null };
  audio?: { mode: 'sfx' };
  cover: { kicker: string; title: string; line: string; chips: string[]; badge?: string | null; heroImage?: string | null };
  scenes: [Scene, Scene, Scene];
  end: { headline: string; sub: string; cta: string; done: string; url: string };
};

/* Fixture: the approved Sage intro expressed as a spec (used by Studio and tests). */
export const SAMPLE: VideoSpec = {
  template: 'beat-morph',
  format: '9x16',
  brand: { name: 'Northside Plumbing', color: '#1FA855' },
  cover: { kicker: 'PERTH · SINCE 2009', title: 'Northside', line: 'Plumbing, done right.', chips: ['Blocked drains', 'Hot water', 'Leaks', '24/7'], badge: 'Open now' },
  scenes: [
    { type: 'feed', headline: 'Booked in,\nsame day.', title: 'Today’s jobs', done: 'All done ✓', rows: [['Hot water system', 'Morley · 9:00 am', 'now'], ['Blocked drain', 'Dianella · 11:30 am', '2h'], ['Leaking tap', 'Inglewood · 2:00 pm', '4h']] },
    { type: 'chat', headline: 'Quick answers,\nany hour.', title: 'Messages', msgs: [[false, 'Hi, can someone look at my hot water today?'], [true, 'Yes! We have a tech free at 2pm. Want me to book it?'], [false, 'Perfect, thank you!']] },
    { type: 'feed', headline: 'Upfront\npricing.', title: 'Popular jobs', done: 'Fixed price ✓', rows: [['Drain clear', 'Camera check included', 'Quote'], ['Tap repair', 'Parts and labour', 'Quote'], ['Hot water swap', 'Same-day install', 'Quote']] },
  ],
  end: { headline: 'Book today.', sub: 'Perth’s friendly plumbers', cta: 'Book now', done: 'You’re booked in ✓', url: 'northsideplumbing.com.au' },
};
