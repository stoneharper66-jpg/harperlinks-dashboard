import React from 'react';
import { Composition } from 'remotion';
import { AdTeam, TEAM_TOTAL } from './ads/AdTeam';
import { BeatMorph, BM_TOTAL } from './beatmorph/BeatMorph';
import { SAMPLE } from './beatmorph/spec';
import { AdIntro, HighlightCover, INTRO_TOTAL } from './ads/AdIntro';
import { AdFilm, AD_FILM_TOTAL } from './ads/AdFilm';
import { AdHL2, AD_HL2_TOTAL } from './ads/AdHL2';
import { AdLaunch, AD_LAUNCH_TOTAL } from './ads/AdLaunch';
import { AdIso, AD_ISO_TOTAL } from './ads/AdIso';
import { AdBA, AD_BA_TOTAL } from './ads/AdBA';
import { AdOrb, AD_ORB_TOTAL } from './ads/AdOrb';
import { AdHLKinetic, AD_HLK_TOTAL } from './ads/AdHLKinetic';

/* HarperLinks video kit — the final, approved templates only.
   All compositions render at 60fps; templates author time in 30fps units (see reels/shared.tsx useF/K). */
const TEAM = ['riley', 'harper', 'flynn', 'sage', 'indi', 'darcy'];
const V = { fps: 60, width: 1080, height: 1920 } as const; // 9:16 (Stories / Reels / TikTok)
const H = { fps: 60, width: 1920, height: 1080 } as const; // 16:9 (YouTube / web)
const Q = { fps: 60, width: 1080, height: 1080 } as const; // 1:1 (feed posts)

export const Root: React.FC = () => (
  <>
    {/* ★ Spec-driven house template — what the AI employees render (inputProps: { spec }). */}
    <Composition id="BeatMorph" component={BeatMorph} durationInFrames={BM_TOTAL * 2} {...V} defaultProps={{ spec: SAMPLE }} />
    <Composition id="BeatMorphW" component={BeatMorph} durationInFrames={BM_TOTAL * 2} {...H} defaultProps={{ spec: SAMPLE }} />
    <Composition id="BeatMorphS" component={BeatMorph} durationInFrames={BM_TOTAL * 2} {...Q} defaultProps={{ spec: SAMPLE }} />
    {/* ★ Current house style: "AI Team" beat-morph template (SFX only). */}
    {TEAM.map((b) => <Composition key={`t${b}`} id={`Team-${b}`} component={AdTeam} durationInFrames={TEAM_TOTAL * 2} {...V} defaultProps={{ who: b }} />)}
    {TEAM.map((b) => <Composition key={`w${b}`} id={`TeamW-${b}`} component={AdTeam} durationInFrames={TEAM_TOTAL * 2} {...H} defaultProps={{ who: b }} />)}
    <Composition id="Highlight-cover" component={HighlightCover} durationInFrames={2} {...V} />
    {/* Earlier approved pieces (reference for style + technique). */}
    <Composition id="Film-16x9" component={AdFilm} durationInFrames={AD_FILM_TOTAL * 2} {...H} defaultProps={{ vo: true }} />
    <Composition id="HL2-9x16" component={AdHL2} durationInFrames={AD_HL2_TOTAL * 2} {...V} defaultProps={{ vo: true }} />
    <Composition id="HL2-16x9" component={AdHL2} durationInFrames={AD_HL2_TOTAL * 2} {...H} defaultProps={{ vo: true }} />
    <Composition id="Launch-Film" component={AdLaunch} durationInFrames={AD_LAUNCH_TOTAL * 2} {...V} defaultProps={{ music: 'music/launch3.wav', musicStart: 0 }} />
    <Composition id="Launch-Film-16x9" component={AdLaunch} durationInFrames={AD_LAUNCH_TOTAL * 2} {...H} defaultProps={{ music: 'music/launch3.wav', musicStart: 0 }} />
    <Composition id="W-Iso" component={AdIso} durationInFrames={AD_ISO_TOTAL * 2} {...H} defaultProps={{ vo: true }} />
    <Composition id="W-BA" component={AdBA} durationInFrames={AD_BA_TOTAL * 2} {...H} defaultProps={{ vo: true }} />
    <Composition id="W-Orb" component={AdOrb} durationInFrames={AD_ORB_TOTAL * 2} {...H} defaultProps={{ vo: true }} />
    <Composition id="HL-Kinetic" component={AdHLKinetic} durationInFrames={AD_HLK_TOTAL * 2} {...V} defaultProps={{ music: 'music/hlk.wav', musicStart: 0 }} />
    {/* Story-xxx and Intro-xxx (AdIntro, mode 'vo') = voiceover + SFX variant of the team intros. */}
    {TEAM.map((b) => <Composition key={`s${b}`} id={`Story-${b}`} component={AdIntro} durationInFrames={INTRO_TOTAL * 2} {...V} defaultProps={{ who: b, vo: true, mode: 'vo' as const }} />)}
  </>
);
