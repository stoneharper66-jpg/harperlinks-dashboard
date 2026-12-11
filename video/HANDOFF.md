# HANDOFF: Teach the HarperLinks AI employees to make videos (house style + engine)

**From:** the promo-video Claude Code session (cloud) **To:** the harperlinks-dashboard Claude Code session (Stone's Mac)
**Kit:** this folder (`harperlinks-video-kit/`). It holds the working Remotion templates, the sound library, the scripts, and reference renders of the approved videos.

You don't have the conversation this came from. This document is the whole story: every video we made, every edit Stone asked for, and why things are the way they are. **Read it in full before writing code.** Most rules below exist because Stone rejected something that broke them.

---

## 0. Your job, in one paragraph

Give the HarperLinks AI employees (Sage first, since Sage owns social media) the ability to **produce short, premium, on-brand videos for HarperLinks customers' businesses**, in the exact style Stone approved here. The video sits where the AI already works: it appears in the dashboard and Stone or the customer approves it before it is posted.

The architecture is:
1. The AI writes a constrained **VideoSpec JSON**.
2. A validator checks and clamps it.
3. A render worker renders it with the Remotion templates from this kit.
4. An automated QA gate checks the file.
5. A preview appears in the dashboard, the owner approves, and then the post is scheduled.

The AI **never writes animation code at runtime**; it only fills templates.

When it all works end-to-end locally and Stone has checked it in the browser, commit. Push only when Stone says "push" (rules in §11).

---

## 1. What's in the kit

```
harperlinks-video-kit/
  HANDOFF-video-engine.md          ← this file
  remotion/                        ← standalone Remotion 4.0.484 project (React 19, TS)
    src/Root.tsx                   ← final approved compositions only
    src/reels/shared.tsx           ← time base (useF/K), easings, SfxTrack, Music, fonts
    src/reels/apple.tsx            ← vf()/voEnd() VO timing helpers, Narration, Cursor (macOS pointer + click ripple)
    src/ads/AdTeam.tsx             ← ★ CURRENT HOUSE TEMPLATE ("AI Team" beat-morph, SFX only)
    src/ads/AdIntro.tsx            ← teammate data (WHO), the VO+SFX version of the intros, HighlightCover
    src/ads/AdFilm.tsx             ← 45s short film: one hero shape morphs into every screen
    src/ads/AdHL2.tsx              ← product ad: laptop opens → push-in → screen morph → waitlist click
    src/ads/AdLaunch.tsx           ← launch film (cinematic start → fast), 9:16 + 16:9 in one file
    src/ads/AdIso.tsx / AdBA.tsx / AdOrb.tsx   ← 3 alt 16:9 styles (isometric office, before/after, orbit)
    src/ads/AdHLKinetic.tsx, AdARH.tsx, LaunchEnd.tsx, fx.tsx, kit.tsx, team-beats.json
    public/sfx3/   p-*.wav (premium set, current)  f-*.wav (cinematic set)  a-*/x-*.wav (earlier UI sets)
    public/bots/   {riley,harper,flynn,sage,indi,darcy,boss}-{normal,happy,wink,wow,hurt}.svg
    public/fonts/  Inter / Nunito Sans / Figtree / EB Garamond woff2
    public/vo/     vo2.json (VO timing per reel) + the approved narration WAVs
    public/music/  launch3.wav, hlk.wav (only used by the older music pieces)
    public/hl/     clean UI crops of the dashboard (no private data)
    stills.mjs     batch still renderer for fast visual checks
  tools/
    render.sh      ← render video + lossless audio separately, mux in ONE encode, level loudness, cover still, QA
    qa.sh          ← QA gate (size/fps, durations, loudness/peak, blank frames)
    sfx_p.py       ← synthesises the premium SFX set (p-*)   sfx_d.py = cinematic (f-*)   sfx_c.py = earlier (a-*)
    cbx_film.py    ← Chatterbox TTS take generation (the approved voice)
    asm_film.py    ← VO assembly: Whisper-validated take picking, trim, pause capping, polish, timed placement
    render_team2.sh← the exact batch used for the final 12 "AI Team" files
  reference/       ← approved final renders to match by eye
```

**Run it locally:**

```bash
cd remotion && npm i && npx remotion studio src/index.ts
```

To render one video:

```bash
bash ../tools/render.sh Team-sage out/sage
```

Needs ffmpeg and python3. Remotion downloads its own headless Chrome unless you set `Config.setBrowserExecutable`.

**Remove `AdARH.tsx` before shipping.** It is a reference-only customer-style ad, and its photos are not included (they belong to that business).

---

## 2. Every video we made: what was asked, what changed, the final outcome

Read this as a record of Stone's taste. Each arrow is a correction Stone made.

| # | Video | What Stone asked / corrected | Final outcome |
|---|---|---|---|
| 1 | **Premium ad v3** | Asked for:<br>• no lines running through the boxes<br>• a typing sound for the person typing<br>• the "15" highlight properly centred<br>• a **white, light-mode** background | Approved. White backgrounds became the default for pricing and end cards. |
| 2 | **"Never miss a lead"** (Flynn, Sage, Darcy) | A new ad in the same style. | Approved. |
| 3 | **3 launch versions** (premium / leads / setup) | Each ends on the launch offer:<br>• first 10 users get 50% off for life<br>• the next 30 (waitlist) get 30% off for life<br>• then the price goes back to normal | Approved. **The offer is a fixed fact; never change the numbers.** |
| 4 | **Kinetic / Characters / Cinematic** | Built from 3 YouTube references.<br>• Text fades copied from the dashboard's **social page** feel.<br>• → "remove the *is coming soon* voiceover", "make animations smoother". | Led to the launch film. |
| 5 | **Launch film** (9:16 + 16:9) | Corrections, in order:<br>• → faster intro; the logo must be proper; the AI voice "lags/pauses"<br>• → duplicate lines in the VO; too rushed, should be "smooth but fast like Apple motion"<br>• → start cinematic and slow like a mini film, then get fast; 15–25s<br>• → start at "Introducing HarperLinks"; words must never get cut off; the 50%/30% VO was clipped<br>• → smoother first transition, **no glitchy or lagging text anywhere**, a white offer page; make both a 9:16 and a 16:9<br>• → a lag on "your AI front office"; the % page should sound **excited but professional** | Approved final. Defines the **voice** (§5) and the **text rules** (§3). |
| 6 | **Adventure Rider Hub 8s** | A customer-style ad ("THE SOUTHWEST LIKE NEVER BEFORE…", trip facts, price).<br>• Excited female voice.<br>• Clean Apple-style SFX.<br>• → "images are low quality": upscaled them with Real-ESRGAN.<br>• → "make the voice more excited". | Approved. **This is the prototype of what the AIs will make for customers.** |
| 7 | **HL kinetic → HL2 product ad** | • Use the launch-film voice; **no music, only voice and sound effects**.<br>• Dashboard shown as a **laptop that opens, zooms in while slowly turning, then shape-morphs** into the next screen.<br>• Add **mock stats with bigger numbers**.<br>• **Show 6 AIs, not 4**.<br>• The screen morph must **not stretch**.<br>• The last page needs a **mouse click** and better shape morphs. | Approved 9:16 voice+SFX version (14.2s). Techniques:<br>• pill→card and row→card morphs<br>• uniform-scale screen morph<br>• cursor click → button morphs pill → circle-tick → green pill |
| 8 | **3 new 16:9 ads:** Isometric office, Before/After, Orbit | "Completely different styles and animations, keep the same voice, **better sound effects**." | Approved.<br>• New SFX families: wood knocks, paper slides, dings, wipe, calm chord, boom, zips, swell.<br>• Fix: SFX were masking the AI names in the VO, so cues moved off the names. |
| 9 | **45s short film** | "Cinematic and not slow, **shape morphing**, changing screens **every 2–3 seconds**." | Approved (47s). Techniques:<br>• one continuous hero shape morphs into every screen<br>• letterboxed cold open<br>• colour changes as a **circle reveal from the shape** (RGB crossfades looked muddy)<br>• crescent moon done with a **CSS mask**, not an overlay disc |
| 10 | **"AI Team" highlight, 6 intros** (one per AI) | "Same look, same cover, same style and length, smooth, no bugs, clean."<br>• Iteration A: VO+SFX template. Stone stopped it and wanted songs instead.<br>• Iteration B: a TikTok song (empty `.json` download, then a real `.mp4`). Its TikTok outro sting was removed. Made **9:16** because it's a **story highlight**, plus a highlight cover.<br>• → "**shouldn't say Coming soon** on any video, show it like it's already out"; "audio lags at the start"; "**every beat** needs shape morphing / animations / objects"; "the first second must already be moving, fast and smooth".<br>• → "those are **off beat** and the audio cuts off halfway"; "I meant **shape morphing**"; "**remove the audio, add premium sound effects**, clean, not too much". | **Final = `AdTeam.tsx` (SFX only).** Sound frame-accurate (±15ms), 16.4s, 9:16 + 16:9 for all six, cover stills, highlight cover. **This is the house template to generalise.** |

---

## 3. House style rules (hard rules, all from Stone's feedback)

### Pacing and motion
- **Smooth but fast, like Apple motion.** Long soft glides out, quick starts. No sluggish fades, nothing rushed or jittery.
- **Something is happening from frame 1.** The first frame is also the thumbnail (cover), so make it a complete composition, already moving by the first beat.
- **Change screens every 2–3s**, or **an event on every beat** (0.37s at 164 BPM) for Stories. Never leave a static hold.
- **Shape morphing is the signature move.**
  - The main shape (card, circle, pill, phone) **morphs into the next screen**.
  - **Its content is revealed by the shape growing** (clip-path), never by a hard cut.
  - Morphs **land exactly on the beat**.
- **No stretching.** Scale uniformly; morph the rect's x/y/w/h/radius, never `scaleX` on content.
- **Colour changes are a circle reveal growing out of the shape.** RGB crossfades between complementary colours turn brown or grey; Stone noticed.
- Cinematic open (letterbox, slow push) is fine for **launch films only**, and must turn fast after about 10s.

### Text
- **Line-level fades only**: opacity plus a 20–34px rise.
- **No per-word blur.** It read as "glitchy text".
- **No drifting or global transforms on text** (sub-pixel shimmer = "lagging text").
- **Never let words get cut off.** Fit-to-width: in 9:16 the headline size is `min(124, 880 / (longestLine * 0.6))` with `white-space: nowrap`.
- **No overlapping texts during crossfades.** Old text fully out, then new text in (sequential).
- Captions must **complement** the voiceover, not repeat it word for word.
- Font: **Inter**, 800 for headlines, letter-spacing about −0.05em, line-height 1.0. Labels: 700, +0.12em, caps.

### Layout
- 9:16 **Story safe zones**: nothing important in the top ~220px or bottom ~300px (progress bar, profile name, reply bar). Brand mark at y≈235.
- 9:16 = title on top, shape below. 16:9 = title left, shape right.
- White light mode (`#FAFAFB`) for end and offer cards. Brand-colour fields for teammate scenes.

### Product status and copy facts
- **HarperLinks is presented as "Available now."** No "Coming soon" anywhere in new videos: no voice, no text. The end card CTA is **"Hire {Name}" → click → "{Name}'s on your team ✓"**.
- Launch offer (only when an offer is wanted): **first 10 users: 50% off for life; next 30: 30% off for life; then normal price.**
- The six AI employees and their colours:

  | Name | Role | Colour |
  |---|---|---|
  | Riley | customer support / calls | `#E5484D` |
  | Harper | bookings | `#2F6BF2` |
  | Flynn | sales / leads | `#F08C00` |
  | Sage | social media | `#1FA855` |
  | Indi | website | `#E5468F` |
  | Darcy | reports | `#8056E8` |

  Brand blue `#2F6BF2`, ink `#111114`, grey `#6E6E73`. Always **all six** when showing the team.
- The mock stats in our own promos are fine because they're labelled as product UI. **In customer videos, numbers must come from the customer's real data, or be left out.** Never invent performance claims for a real business.

### Sound
- Stone's preferred mixes are **voice + SFX** or **SFX only**. He rejected the song version.
  - If music is ever used, it must be **royalty-free or licensed**.
  - It must be cut on a **fitted, constant beat grid** (§6).
  - **TikTok sounds are a licensing risk outside TikTok.**
- SFX must be **premium and restrained**: one clean sound per visual hit, never a wall of noise. Cues must **not mask spoken names**.
- Every sound lands on its visual frame (±1 frame). Being off beat is a deal-breaker.

### Voice
- **The approved voice:** Chatterbox TTS with the female reference (`ref_female.wav`), exaggeration 0.55–0.65, cfg 0.45–0.50. This is "the launch-film voice".
  - For offers and excitement, go up to exaggeration 1.0–1.4, cfg 0.25–0.35, but stay professional.
- **Never use the macOS `say` voice for video narration.** Stone disliked it. (Keep using `say` for your own chat replies if Stone wants that.)
- **No lag:** cap internal pauses at 0.3s. No duplicate lines. Every line must be read fully and clearly.
- **Validate every take with Whisper** (faster-whisper small.en) against the script. Names must be heard correctly: "Harper" not "Harbor", "Flynn" not "Lynn"/"Blinn". Re-take if not.
- Stone **declined an ElevenLabs key; don't ask again.**

### Privacy and brand safety
- Never put customer names, emails, URLs, budgets or onboarding chats from screenshots into videos. The `public/hl/` crops were made clean on purpose.
- Don't use third-party logos (for example, no Gmail logo). Don't impersonate real people or brands.

---

## 4. The motion engine (how the templates work)

**Time base:** compositions render at **60fps**, but all timing is authored in **30fps units**:
- `useF()` = `frame / 2`;
- `durationInFrames = TOTAL * 2`;
- `<S from>` takes 30fps units and rounds `from*2`, so half-frames are allowed.

**Easing** (`shared.tsx`):
- `EASE` = expo-out `bezier(0.16,1,0.3,1)`: the default for everything entering.
- `EASE_IO` = `bezier(0.87,0,0.13,1)`: morphs.
- `EASE_IN`: exits.
- `BACK` = `bezier(0.34,1.56,0.64,1)`: gentle overshoot for **objects** (pops), **never for text**.
- `ease(f, start, dur, from, to, easing)` is the clamped interpolate used everywhere.

**Beat grid (AdTeam):**
- `team-beats.json` = 45 beats at exactly 0.3658s (164 BPM), starting at 0.
- `bf(k)` = frame of beat k (fractional k allowed).
- Scenes start on beats **0, 8, 16, 24, 32**, so a scene morph happens every 8 beats.
- Inside a scene there is an event on (almost) every beat.

**Hero-shape keyframes (`keyframes()` / `rectAt()` in AdTeam):**
- The white shape is a list of `{k, rect, m}`; each step ends **on** beat k after `m` frames (7 for scene morphs, 6 for steps).
- Steps:
  - cover: circle → rounded square at beat 4
  - feed: header bar → +1 row per beat
  - chat: header → grows per message
  - stat: circle → full card at k+3
  - end: CTA pill
- Content is laid out on the scene's **final** rect and **clipped by the live rect** (`clip-path: inset(... round r)`), so the shape *reveals* content. Nothing ever stretches.

**Scene visibility:** content fades in after the landing and fades out 3 frames before the next morph starts. The morph itself is shape-only. That's why transitions read as clean morphs.

**End card:**
- The shape becomes the button.
- Click on beat 37 → circle with a drawn tick (beat 38) → wide green pill "{Name}'s on your team ✓" (beat 39, BACK easing) → confetti (beat 40).
- The macOS-style `Cursor` (apple.tsx) glides in on `EASE_IO` and presses with a ripple.

**React rule (caused two crashes, #310 and #300):** never call hooks (`useF`, `useVideoConfig`, `useLand`…) after an early `return null`. Put every hook at the top of the component.

**Orientation:** `useLand()` = width > height. Each template has `SH_L` / `SH_P` shape tables. In 9:16, panel content is drawn ×1.18 so it reads on a phone.

---

## 5. Voiceover pipeline (only when a video is narrated)

1. Write short lines (≤ about 2.2s each).
2. Generate 3–4 takes per line with `tools/cbx_film.py` (Chatterbox, CPU OK, ~15–30s per take).
3. Run `tools/asm_film.py`. For each line it:
   - transcribes every take with Whisper and keeps those that match the script;
   - scores the remaining takes on longest gap (lower is better) and pitch movement (more lively is better);
   - trims by energy envelope, keeping word tails (+0.17s);
   - caps pauses at 0.3s;
   - polishes: HPF 85Hz, presence +, de-ess, soft compression, −20 dB RMS;
   - places each line at `max(prevDur + 0.4, MIN gap)`;
   - writes `public/vo/<reel>-full.wav` plus chunk timings to `vo2.json`.

   Templates read those timings via `vf(reel, i)`.
4. Whisper the **final mix** too. SFX can mask names; if a name is misheard, move or soften the SFX near it.

---

## 6. Sound design system

**Library (`public/sfx3`). The current set is `p-*`** (synthesised by `tools/sfx_p.py`, original, no licensing issues):

| file | use | placement rule |
|---|---|---|
| `p-morph0..3` | soft air swish for shape morphs | peak at 0.20s, so start **6 frames before** the landing |
| `p-sub` | very soft low thump | on scene landings and frame 1 |
| `p-pop0..3` | rounded glassy pops (rising) | chips, rows, objects appearing |
| `p-tick0..5` | crisp soft UI ticks (rising) | checkmarks and counter steps (use rising pitch for counting up) |
| `p-done` | two-note chime | a "done" state morph (badge → "3 done ✓") |
| `p-msg` / `p-msg2` | message bloop in / out | customer bubble / AI bubble |
| `p-type` | 3 tiny taps | typing indicator |
| `p-whoosh` | wider reveal whoosh | end-card reveal; peak 0.25s, so start 8 frames early |
| `p-click` | crisp mouse click | the cursor click |
| `p-success` | gentle 3-note rise | after the click and confetti |
| `p-blip` | tiny blip | wink |

- **`f-*`** (cinematic, `sfx_d.py`): impact, hit, riser, morph, buzz, heart, drone, msg, cold, reverse, shine, tick, pluck. Use these for launch films only.
- **`a-*` / `x-*`:** earlier UI sets (knocks, slides, dings, wipe, calm chord, boom, zips, swell, glass, bloops, taps).

**Mix levels:**
- volumes 0.22–0.45;
- final **−16.5 LUFS** for SFX-only (render.sh target −15.5 before the limiter), **−14 LUFS** for voice or music;
- peaks ≤ −1.5 dBFS (limiter 0.7).

**⚠ Frame-accurate audio (this bug made the videos feel off beat):**
- `SfxTrack` in shared.tsx **shifts every cue 1 frame early** (`OFFSET = 1`). That compensated AAC priming in the old pipeline.
- When audio is rendered as **lossless WAV and muxed once** (render.sh, the correct way), that shift makes everything 33ms early. AdTeam cancels it with `at = round(bf(k)*2)/2 + 1`.
- Generalise this: either set `OFFSET = 0` and always use render.sh, or keep the +1.
- **Never re-encode AAC twice**: each pass added about 21ms of delay (we measured 44ms).

**Music (only if Stone asks):**
- Detect the tempo, then **fit a constant grid** to the kick drum (regress period and phase over low-band onsets). Never trust per-beat tracker output: it drifted ±150ms.
- Start the edit **on the first kick** (a soft lead-in reads as "lag").
- Extend by repeating whole bars on the grid.
- Strip platform outro stings (TikTok's is a full-scale burst near the end).

---

## 7. VideoSpec: what the AI writes (proposed schema)

```ts
type VideoSpec = {
  template: 'beat-morph' | 'film' | 'product-promo';   // start with 'beat-morph' (AdTeam generalised)
  format: '9x16' | '16x9' | 'both';
  brand: { name: string; color: string; logoUrl?: string };   // the CUSTOMER's brand kit (colour = scene field)
  audio: { mode: 'sfx' | 'voice+sfx'; voiceLines?: string[] }; // default 'sfx'
  cover: { kicker: string /* ≤28 chars, caps */; title: string /* ≤10 chars */; line: string /* ≤26 */; chips: string[] /* 4 × ≤12 */; heroImage?: string };
  scenes: Array<                                        // exactly 3, in any order
    | { type: 'feed'; headline: string /* 2 lines, ≤16/line */; title: string; rows: [string, string, string][] /* 3 × (≤22, ≤30, ≤8) */ }
    | { type: 'chat'; headline: string; title: string; msgs: [boolean, string][] /* 3, fromBusiness?, ≤70 chars */ }
    | { type: 'stat'; headline: string; value: number; pre?: string; suf?: string; label: string /* ≤26 */; source: 'customer-data' }
  >;
  end: { headline: string /* default "Available now." */; sub: string; cta: string /* button ≤16 */; done: string /* ≤26 */; url: string };
};
```

- Validate with zod.
- **Reject anything over the character limits** (that's how "no cut-off words" is guaranteed). Don't silently truncate; ask the model to rewrite.
- Map `brand.color` to the scene field, and compute contrast for text (white or ink).
- Customer photos go through an upscale pass if they are under 1080px on their short side.

---

## 8. The prompt the AI employee gets (Sage's "make a video" skill)

Install this as the system or skill prompt for the AI that produces videos. Adapt names and fields to your codebase.

> You create short promo videos for {business}, in the HarperLinks house style. You output **only** a VideoSpec JSON that matches the schema. A renderer turns it into video; you never write code.
>
> **Style:** smooth but fast, Apple-like. Every scene is a shape that morphs into the next. Copy is short, confident and concrete, with no hype words, no emojis and no exclamation spam. Headlines are 2 short lines.
>
> **Hard limits:** respect every character limit. Use exactly 3 scenes. The cover must make sense as a thumbnail on its own.
>
> **Truth:**
> - Stat scenes may only use numbers from the provided `customer_data`. If there isn't any, use a feed or chat scene instead.
> - Never invent reviews, results, prices, awards or claims.
> - Prices and offers only as given.
> - Never include a customer's personal data (names, emails, phone numbers) unless the business supplied it for marketing.
>
> **CTA:** the business's real action ("Book now", "Get a quote", "Shop the range"). The URL is the business's own.
>
> **Audio:** default `sfx`. Use `voice+sfx` only if the owner asked for narration. Voice lines must be ≤ 2.2s each, plain spoken English (Australian spelling), and must never say "coming soon".
>
> **Format:** default `both` (9:16 for Stories/Reels/TikTok, 16:9 for YouTube/web).
>
> Return JSON only.

---

## 9. Build plan (do these in order)

1. **Look at what exists first.** `motion-premium.js`, `soundtrack.js`, `narrate.js` and the onboarding video code in `~/harperlinks-dashboard`. Decide what to replace and what to keep. The goal is **one** video engine, and it should be Remotion with these templates (they are the approved look).
2. **Add the kit** as `video/` (or a workspace package) in the dashboard repo.
   - Run `npx remotion studio` and confirm every composition in `Root.tsx` plays.
   - Render `Team-sage` with `tools/render.sh` and compare it to `reference/` by eye.
3. **Generalise `AdTeam.tsx` → `BeatMorph.tsx`** that takes a `VideoSpec` as `inputProps`:
   - replace the `WHO[...]` lookups with spec fields;
   - pass the brand colour in;
   - keep `keyframes()`, `rectAt()`, beat timings, the SFX map and the end-card button morph **unchanged**;
   - keep the 6-teammate versions as fixtures.
4. **Render service:** a worker (Railway, or wherever the app runs) using `@remotion/bundler` + `@remotion/renderer` (`renderMedia` twice, once for video and once with `codec:'wav'`, then the single-encode mux). Port `render.sh` and `qa.sh` to Node and run QA after every render.
   - Expect about 60–90s CPU per 16s 1080p video on 2 vCPU.
   - Queue jobs; never render inside a request.
5. **AI integration:**
   - add a "video" tool or skill to Sage with the §8 prompt;
   - validate the output (zod), re-prompt on violations, and enqueue the render;
   - store the MP4, the cover PNG and the spec.
6. **Dashboard UI:**
   - a preview player (or `@remotion/player` live preview from the spec);
   - Approve / Request changes, where a change request is sent back to the AI as feedback;
   - after approval, it goes into Sage's posting schedule.
7. **Voice (optional, later):** Chatterbox needs about 2GB and is slow on CPU; run it as a separate GPU job or skip it. SFX-only is Stone's current preference.
8. **Test:**
   - spec validation unit tests (limits, missing data → no stat scene);
   - a render smoke test;
   - QA assertions: 60fps, correct size, audio duration = video duration, −14…−16.5 LUFS, peak ≤ −1.5, 0 blank frames.
   - Then **show Stone in the browser** before calling it done.

---

## 10. QA checklist (nothing ships without all of these)

- [ ] `tools/qa.sh`: correct size and 60fps; audio runs to the end; loudness in range; peak ≤ −1.5 dBFS; 0 blank frames (except an intentional fade from black).
- [ ] **Look at it:** a 1-fps contact sheet plus stills at every morph. Check for text overlaps, cut-off words, stretched content, empty cards, stray dots.
- [ ] Narrated: a Whisper transcript of the final mix matches the script, and every name is correct.
- [ ] Sync: detected SFX onsets sit within ±1 frame of their beats (onset check snippet in this doc's history: `librosa.onset.onset_detect`, compare with `k*0.3658s`).
- [ ] Hooks are never after an early return. tsc is clean.
- [ ] Copy: no "coming soon"; offer numbers exact; no private data; no invented stats.

---

## 11. Repo rules (from Stone, carried over from your own handoff; keep obeying them)

- Never commit `src/store.js`, `test/activity-log.test.js`, `ap1.png`, `ap2.png` (another session's work in progress).
- Commit or push **only when Stone says "push"**. Before pushing: `git fetch` and `git rebase --autostash origin/main`. **Never force-push.**
- Never put secrets in chat. Use `scripts/set-key.sh` locally and `scripts/set-railway-key.sh` for Railway.
- Check changes in a browser before saying they work (local dashboard on :4799 with your usual test login).
- Keep replies short with blank lines. Never put a tile or square behind teammate faces or icons in the **dashboard UI**. (In these videos, the bot sitting inside the white hero shape was approved.)
