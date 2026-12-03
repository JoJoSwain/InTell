# InTell — Audio Spec: Three Layers, One Mix (v5)

v5 (Dec 1, **ADR 0008**) adopts the **grove sound model**: each grove is one piece of music in one key, a foundation (the tonic) and a texture, a **chord at each fragment** that rises as you approach, one environmental bed and a pool of accents. Fragment chords replace beacons; melody stems, threshold motifs, afterglow resolves and growth steps are dropped; locked fragments get one standard voice cue. v4's A5 features that remain (depth bloom for the texture, Hush, afterglow, breath points, the 12-voice budget, safer walker standards) and v3's ADR 0004 Day/Night tagging still apply.

**Amended by ADR 0009 (Dec 1):** fragment chords become **fragment music** built from character leitmotifs, in time with the grove (a tempo per grove, whole-bar loops, starts on the bar); narration versions' swell points lift the music; accents sit 80% left or right; the foundation wobbles subtly when the phone turns; audio may combine recordings and generated audio. How groves are designed and produced: `docs/SOUND_BIBLE.md`.

InTell is mostly heard, not seen. Three layers play together, mixed on the device:

| Layer | What | Driven by | Data |
|---|---|---|---|
| **Story** (narration) | Root, Branch and Leaf fragments, each with a Day and/or Night version; one standard voice cue at locked fragments | Proximity (or a physical-marker scan), unlock state, Day or Night | `fragments`, `fragment_revisions`, `revision_versions` |
| **Surroundings** (ambience) | One environmental bed and a pool of random accents per grove (Day and Night versions allowed) | Ambience zones (or land cover), Day or Night, month, headphones vs speaker | `ambience_profiles`, `ambience_layers`, `ambience_zones`, landcover grid |
| **Soundtrack** (music) | A foundation (the grove's tonic) and a texture, plus the **fragment music** of the place you're in | Groves, Day or Night, depth, distance to fragments, the story version that would play now | `music_cues`, `music_cue_stems`, `fragments.beacon_asset_id`, `revision_versions.chord_asset_id`, `grove_sound_cues` |

Data definitions are in `DATA_MODEL.md` §3–6.

---

## 1. Principles for the sound design
1. **Accompany the real world; don't replace it.** Synthetic surroundings are a frame that turns attention outward. Mix them low, leave gaps, and make room for real sound.
2. **Hush moments.** Periodically, every synthetic layer fades out completely and a single whispered cue ("Listen.") invites the listener to hear what's actually there (§5). This is a signature of the experience. It's on by default and can be turned off.
3. **Do no harm to wildlife or neighbors.** Wildlife calls never play through the phone speaker, because playback can disturb animals. They're muted during nesting months the sound designer sets. On speaker, the app plays only `speaker_safe` layers at reduced volume. A grove's wildlife-speaker setting (`allows_speaker_wildlife_sounds`, off by default) silences surroundings on the speaker entirely inside that grove.
4. **Made by Replaceplace, from any source.** All audio (narration, music, effects) is produced by Replaceplace staff, combining studio and field recordings with audio they generate in production (for example in ElevenLabs), with no fixed rule about which source makes which layer. Every file passes the same checks and records its provenance (ADR 0009). Field recordings of the actual place are always welcome. "Synthetic" surroundings means *randomly arranged*. The app itself never generates audio.
5. **The narrator is always intelligible.** Narration is the top priority. Everything else ducks under it.
6. **Safe for walkers.** No hazard-like sounds. Sharp transients are flagged at publish (`TRANSIENT`). Beds stay stereo and capped in length.
7. **A grove is one piece of music in one key.** Its places are part of that music: the harmony you hear follows where you are and what has happened there.

### 1.1 The grove sound model (ADR 0008)
| Layer | What it is | When you hear it |
|---|---|---|
| **Foundation** | The tonic of the grove's key; a sustained drone, no rhythm | Anywhere in the grove; fades in over the first 15 m inside the boundary |
| **Texture** | Atonal and percussive, no pitched notes; may have a Night version | From 20 m inside, fading in over ~8 s, once the foundation is established |
| **Fragment music** | The fragment's chord in the grove's key plus arpeggios, figures or melody built from its characters' leitmotifs (per fragment or per story version), in time with the grove | Inside that fragment's circle (§4.5) |
| **Environmental bed** | One loop of the place; optional Night version | Anywhere in the grove |
| **Environmental accents** | A pool of ~10 short sounds of the place; may have a Night pool | At random, unsynced times (§3.4) |
| **Narration** | The fragment's story | At the fragment's trigger distance |

Each grove names a **key** and a **tempo**. The foundation and the fragment music stay the same around the clock (except where a story version carries its own music), so a grove is recognisably itself at any hour. Each grove is designed on a **Grove Sound Sheet** (key, harmonic map, texture, bed, accents, narration, technical checks).

---

## 2. Audio engine

### 2.1 Requirements
- Several simultaneous sources within a **12-voice** budget (`allocateVoices` in `packages/shared`):
  - narration or locked cue: **1**
  - music stems: up to **4** (the grove model uses 2: foundation and texture)
  - ambience beds: up to **2**
  - one-shot accents: up to **2** (global)
  - fragment music: **1**, **2** while crossfading
  - spare: **1**
- Per-source gain automation (ramps), stereo pan, and playback-rate or pitch variation for one-shots
- Sample-accurate synced looping for music stems with loop points
- Continuous playback with the screen locked and the app in the background, on iOS and Android
- Lock-screen and now-playing metadata and controls for narration
- Audio route detection: headphones, Bluetooth or speaker
- Interruptions (calls, other apps): pause everything and resume politely
- **Mix health:** `mixLevelFor` sheds layers under clock / battery / thermal stress in order: accents → fragment music → extra stems → second bed → music. Shed one layer after `MIX_SHED_AFTER_WINDOWS` (2) consecutive degraded watchdog windows (~10 s). Recover one layer after every `MIX_RECOVER_STEP_MS` (60_000) of healthy clock. Recovery is slower than shedding. During a cue crossfade, accents pause.
- **Memory:** a grove in the ADR 0008 model decodes to about **70 MB** at 48 kHz (two stems of 8 bars, about 24–30 s, up to two fragment-music loops while crossfading, one bed, the accents, one narration), inside the 96 MB decode cache (`DECODE_CACHE_CAP_BYTES`).

### 2.2 Recommended implementation
- **Primary:** `react-native-audio-api` (Software Mansion; a Web Audio–style graph with `AudioBufferSourceNode`, `GainNode`, `StereoPannerNode` and scheduling). Wrap it behind our own `AudioEngine` interface in **`packages/shared`** (types only); the mobile implementation lives in `apps/mobile/src/audio/engine/`.
- **Mandatory spike (BUILD_PLAN M1):** prove on real iOS and Android devices that the library handles all of §2.1, especially background playback with the screen locked for 60 minutes, lock-screen controls and route detection. Record the results in `docs/adr/0001-audio-engine.md`.
- **Fallback if the spike fails:** a custom Expo Module (Swift `AVAudioEngine` with `AVAudioPlayerNode`s; Kotlin Media3/ExoPlayer instances or Oboe) behind the same `AudioEngine` interface. Lock-screen metadata through `MPNowPlayingInfoCenter` and an Android `MediaSession`.
- The UI chime and haptic feedback use the same engine (a bundled asset) and `expo-haptics`.

```ts
// packages/shared/src/audio/AudioEngine.ts — see that file for the concrete interface
export type BusId = "story" | "music" | "surroundings" | "ui" | "moment";
```

### 2.3 Buses and default levels
| Bus | Default level | Ducked under narration | Held in afterglow | User slider |
|---|---|---|---|---|
| `story` | 0 dB (assets at -16 LUFS) | — | — | Story |
| `music` | -8 dB | additional -10 dB, 800 ms attack, 2.5 s release | yes | Music |
| `surroundings` | -10 dB | additional -6 dB | yes | Surroundings |
| `ui` | -6 dB | — | — | (follows Story) |
| `moment` | -8 dB | additional -10 dB (like music) | **no** | (follows Music) — unused since ADR 0008 |

- **Speaker route:** the `surroundings` bus drops a further 6 dB, and non-`speaker_safe` layers are skipped.
- **Fragment music** plays on `music`: they duck under narration, are held in the afterglow and fade with Hush exactly like the rest of the soundtrack. The **locked cue** plays on `story`.
- **Master limiter** at -1 dBFS, if the engine supports it. Otherwise keep the summed gains conservative.

---

## 3. Surroundings: the generative ambience scheduler

### 3.1 Which profile is active
Run on every location fix and at least every 5 s, as a pure function in `packages/shared/audio/ambience.ts`:

1. Find the ambience zones containing the user. For each, `weight = clamp(distanceToEdge / edge_fade_m, 0, 1)`.
2. Sort by `priority` descending. Take the top zone. If its weight is below 1, blend it with the next zone, or with the **landcover fallback** for the remaining weight.
3. **Landcover fallback:** look up the user's H3 cell (resolution 9, ~0.1 km²) in the region's grid, then `class → profile`. Smooth it by taking the majority class of the cell and its 6 neighbors, so the sound doesn't flicker at boundaries.
4. Output: `[{profileSlug, weight}]`, at most 2 entries, weights summing to 1. Entries with the same profile merge into one (weights summed). Landcover majority ignores cells with no data; a tie goes to the center cell's class when it is one of the tied classes. Profile changes crossfade over 4–8 s.

### 3.2 Context filters (every layer, every evaluation)
- **Time window** (shared by all three layers, `packages/shared/src/time/timeWindow.ts`): `day` from sunrise to sunset, `night` otherwise, computed with `suncalc` at the **region's** `sunReference` in the region's timezone. Skip layers whose `timeWindow` isn't the current window. Where the sun doesn't rise or set (polar regions), fall back to `day` 06:00–18:00 local time.
- **Month:** skip layers whose `months` exclude it. Skip `wildlife_call` layers in `nesting_mute_months`.
- **Route:** if on speaker, skip `wildlife_call` and non-`speaker_safe` layers. Inside a grove whose `allowsSpeakerWildlifeSounds` is false, skip every surroundings layer on the speaker.
- **Hush active:** skip everything (§5).

### 3.3 Beds
- Each eligible bed layer in the active profile picks one asset (weighted random, avoiding the last `no_repeat_last`) and loops it.
- When its loop ends, it may switch to another asset with an equal-power crossfade over `crossfade_ms`.
- Gain is randomized within the min/max range at each switch, then scaled by the profile weight as linear gain: `gainDb + 20·log10(weight)` (silent at weight 0).
- Beds must be **stereo** (mono bed = publish **error** `BED_MONO`). Duration above **2 minutes** is a publish **warning** `BED_LONG`.
- **Grove model:** one bed layer per grove (24–30 s, one asset), in an ambience zone drawn on the grove boundary; an optional Night layer. Level comes from the layer's gain range (about −6 dB), not from re-mastering.

### 3.4 One-shots
For each eligible oneshot layer:
```
nextAt = now + max(min_interval_s, Exponential(mean_interval_s / (density × weight)))
on tick ≥ nextAt and concurrent(layer) < max_concurrent and globalConcurrent < 2:
   asset = weightedPick(layer.assets, excluding lastN)
   gainDb = uniform(gain_db_min, gain_db_max)
   pan    = uniform(pan_min, pan_max)
   rate   = 2^(uniform(pitch_cents_min, pitch_cents_max) / 1200)
   engine.playOneShot(asset, {gainDb, pan, rate}) on the surroundings bus
```
- A seeded RNG (seed = session id) makes runs reproducible in tests and in the admin simulator.
- **Global accent cap:** at most **2** concurrent one-shots across all layers (`ONESHOT_CONCURRENT_GLOBAL_MAX`). While narration plays, also no more than 1 one-shot per 4 s across all layers. A 1.5 s silence guard after narration starts and before it ends keeps the first and last words clear.
- A one-shot blocked by `max_concurrent`, the global cap, the density cap or the silence guard is dropped, and the next one is drawn from that tick. Random draws happen only when a shot is scheduled, so results don't depend on the tick rate.
- **Grove model accents:** one one-shot layer per grove and time window with **~10 assets** (1–4 s, non-tonal), `no_repeat_last` **4**, `mean_interval_s` ~**45**, `min_interval_s` ~**20**, a small gain range, pitch variance at most **±50 cents** (wider would pull pitched sounds out of the grove's key).
- **Accent panning (ADR 0009):** every accent lands **80% left or 80% right**, the side chosen at random each time, never in the middle (a layer `pan_mode` of `sides` with `pan_amount` 0.8; the uniform `pan_min`/`pan_max` range stays for other layers).

### 3.5 Beacons
Replaced by **fragment music** (ADRs 0008 and 0009, §4.5). The directional bell, its pan/lowpass and the `beaconsEnabled` setting are gone.

---

## 4. Soundtrack: adaptive music

### 4.1 Story state (the input to music selection)
```ts
type StoryState = {
  groveId?: string;
  playingFragmentId?: string;
  playingTier?: 'root'|'branch'|'leaf';
  playingThreadIds: string[];
  lastFragmentId?: string;
  lastTier?: 'root'|'branch'|'leaf';
  lastThreadIds: string[];
  heard: Set<string>;               // completed for latest contingency
  timeWindow: 'day'|'night';
  narrationPlaying: boolean;
  depthM?: number;                  // distanceInsideMeters; absent until first fix
  insideTierBuffers: ('root'|'branch'|'leaf')[];  // JSON-serializable (not a Set)
};
```
Without a location fix, `depthM` and buffer membership are absent — depth / buffer conditions do **not** match (they are not treated as 0).

### 4.2 Conditions (zod `MusicCondition`)
```ts
const MusicCondition = z.object({
  threadIds:   z.array(z.string().uuid()).optional(),
  tiers:       z.array(z.enum(['root','branch','leaf'])).optional(),
  heardAll:    z.array(z.string().uuid()).optional(),
  heardAny:    z.array(z.string().uuid()).optional(),
  notHeard:    z.array(z.string().uuid()).optional(),
  narrationPlaying: z.boolean().optional(),
  minDepthM: z.number().nonnegative().optional(),
  insideTierBuffer: z.enum(['root','branch','leaf']).optional(),
}).strict();
// every present key must match (AND); empty object = always; empty array ≈ absent
```
Depth and buffer keys use **5 m hysteresis** (`DEPTH_BLOOM_HYSTERESIS_M`) via latched serializable state.

**Growth steps:** dropped by ADR 0008 (the harmony moving along the story path replaces them). The runtime support and the `GROWTH_STEPS_OVER_MAX` check stay dormant; nothing new is authored.

**Depth bloom:** the texture joins **20 m** deep (`DEPTH_BLOOM_TEXTURE_M_DEFAULT`; per-grove override), fading in and out over **8 s**, so it emerges once the foundation is established. Melody stems are dropped (ADR 0008). The buffer circles (`GROVE_BUFFER_M`: Root 76.2 m, Branch 45.72 m, Leaf 30.48 m) now set each fragment chord's reach (§4.5). At most **4 stems per cue**.

### 4.3 Selection (pure function `packages/shared/audio/music.ts`)
1. Candidate cues: those whose `timeWindow` is the current window, whose zone polygon contains the user (or grove boundary when `useGroveBoundary`), and whose `conditions` match `StoryState`.
2. Pick the highest `priority`. **Hysteresis:** keep the current cue while it is still a candidate and has played for less than `min_dwell_s`, or if its priority equals the best.
3. (Dormant since ADR 0008.) When a completion would change the cue via `heardAll` growth, **defer** until that fragment’s afterglow ends.
4. When the cue changes (other than Day ↔ Night, item 7), crossfade over `crossfade_ms` (equal-power). The new cue starts at bar 1 of its loop.
5. **Stems:** all stems start together, sample-aligned, and must be the **same length** (publish check `STEM_MISMATCH`). Each stem plays at its `gainDb` unless a rule in `state_gains` matches; the first matching rule replaces the resting level. Re-evaluated on every state change with a 2 s ramp (the texture's depth entry uses 8 s). ≤4 stems; the foundation stem keeps the edge fade.
6. **Edges:** music gain multiplies (linear) by `clamp(distanceToEdge / edge_fade_m, 0, 1)`. Grove-boundary / pack zones without their own fade use **15 m** (`GROVE_MUSIC_EDGE_FADE_M`; was 60 m). When a cue has no authored zone, its boundary is the **convex hull of all fragment buffer circles** in the pack (not the revealed-only map outline; ADR 0010 addendum). Leaving that hull starts a **15 s grace**; then music fades out over ~6 s. Re-entering during grace cancels the fade.
7. **Day ↔ Night (ADR 0009):** a grove's Day and Night cues share the foundation asset (the grove's tonic, day and night) and may differ in their texture and fragment music. The switch is a **breath**, not a crossfade. The music keeps the old window while narration or its afterglow is playing, so nothing changes under a story; then all music (stems and fragment music) fades out over **6 s**, rests **2 s**, and the new window's cue fades in over **6 s** with a fresh bar clock. If Hush is holding, the cue swaps in the quiet and Hush's fade-in brings the new music. A story that starts during the breath doesn't stop it (the new music comes in ducked under the voice). Surroundings change with their own crossfade.
8. **Foundation turn wobble (ADR 0009):** when the phone's compass heading changes, the foundation stem (only) gets a small stereo sway that swings past centre and settles: a damped swing kicked by the size and speed of the turn. Starting values, tuned by ear: peak about ±0.2 pan, one or two swings, settled within about 3 s; changes under about 5° ignored. It needs no reference direction, so it works in a hand or a pocket. Scheduled as engine automation (no per-frame JS loop). No effect on the phone speaker or with Reduce Motion on; heading stays on the device and is never logged.

### 4.4 Example
```
Grove "Maple Grove", key D major
Cue "Maple Grove (Day)"    grove boundary, day,   priority 100, conditions {}
  stems: foundation (D drone, 8 bars, 0 dB), texture (wood taps, 8 bars, −10 dB, state_gains: [{when:{minDepthM:20}, gain_db:−10}], default −60)
Cue "Maple Grove (Night)"  grove boundary, night, priority 100, conditions {}
  stems: foundation (same asset), texture (sparser, darker taps, 8 bars, same tempo)
Tempo 72 BPM, 4/4; stems 8 bars (26.7 s)
Fragment music (chord + figures from leitmotifs): Root = D major (I) · Branch A = G major (IV), its Night version E minor (ii),
  its storm revision B minor (vi) · Branch B = A major (V) · Leaf A = F♯ minor (iii) · Leaf B = B minor (vi)
```

### 4.5 Fragment music (ADRs 0008 and 0009)
- **Which sound:** per fragment, the fragment music of the narration version **that would play there now** (current revision, current time window: `revision_versions.chord_asset_id`), else the fragment's own (`fragments.beacon_asset_id`), else the grove's tier fallback (`grove_sound_cues` `beacon_root` / `beacon_branch` / `beacon_leaf`), else silent.
- **Which fragments:** unlocked and playable now (published, not retired, not locked, playable in the current window, with a location), **heard or not** (chord eligibility keeps any-window heard; story first listen is per Day/Night — ADR 0014). Locked fragments are silent.
- **Reach and volume:** `R = GROVE_BUFFER_M[tier]`, `r` = the fragment's trigger radius, `d` = distance. `p = clamp((R − d)/(R − r), 0, 1)`; amplitude `sin(p·π/2)` (silent at the circle's edge, full at the trigger and inside it).
- **One at a time:** the highest `p` wins; ties go Root > Branch > Leaf, then id. Keep the current one unless another's `p` is higher by ≥ **0.1** or the current one's `p` is 0, **and** the new choice has held for ≥ **1 bar**. A switch crossfades with **equal power over one bar** (falls back to 4 s without a tempo), starting **on the next bar** of the grove's running music (ADR 0009). Preload fragment music within **60 m**; release beyond **90 m**. No switches during narration or its afterglow. At sunset and sunrise, fragment music goes out and comes back with the rest of the music (the breath, §4.3 item 7).
- **Part of the soundtrack:** on the `music` bus; ducked under narration (including its own fragment's story, which it keeps playing under), held in the afterglow, faded by Hush, controlled by the Music slider. No headphones rule, no pan, no lowpass.
- **In time:** each grove has a tempo (`groves.tempo_bpm`) and a meter (4/4 unless its sheet says otherwise). Every music file in the grove loops in **whole bars** (stems usually 8 bars, ≤ ~30 s; fragment music 4–8 bars, ≤ ~24 s). The tempo is the same by day and night. The phone anchors a **single grove music clock** to sample 0 of the stem loop group whenever that group (re)starts, and starts fragment music on the next bar of that clock. Decoded loops that are slightly short are padded to exact bar lengths so native looping cannot drift. Without a tempo (older packs) fragment music starts immediately, as before.
- **Built from leitmotifs:** the music over the chord (arpeggios, figures, melody) is shaped from the leitmotifs of the fragment's characters (CHRONICLES_SPEC §6), voiced above the foundation. A fragment with no carded character uses the chord alone.
- **Asset:** kind `beacon` (labelled **Fragment music**), AAC stereo 160 kbps, −27 LUFS, a seamless loop of 4–8 whole bars at the grove's tempo (≤ ~24 s), in the grove's key.

---

## 5. Hush moments, afterglow and locked fragments
- **Hush:** setting on, inside a grove; the gap between hushes is a random **5–10 minutes** (ADR 0008; was 7 ± 2); 4 s fade out, the "Listen." cue, a 60–90 s hold, 6 s fade in; cancelled by a story trigger. Hush fades music (including fragment music) and surroundings.
- **Afterglow:** after a fragment ends, hold ducked levels on `music` and `surroundings` for 8 s (`AFTERGLOW_MS`). No resolve plays: the soundtrack rising back under the place's music is the resolve.
- **Locked fragments:** reaching a **revealed-but-locked** fragment's trigger plays **one standard voice cue** (for example "Getting closer…"), at most once per fragment per device-local day, never over narration (ADR 0010). **Unrevealed fragments are silent** — no locked cue. The cue is mandatory and automatic for revealed-but-locked: one region-level `voice_cue` set next to Hush's "Listen." cue, not a per-fragment recording (per-fragment `teaser_asset_id` audio is no longer authored).
- **Dropped (ADR 0008):** afterglow resolves (`resolve_*_asset_id`, `RESOLVE_MISSING`) and threshold motifs (`threshold_motif_day` / `_night`). Their runtime code may stay dormant until a cleanup.

---

## 6. Asset standards (sound team; enforced as publish warnings / errors)
| Kind | Format | Loudness | Notes |
|---|---|---|---|
| narration | AAC `.m4a`, mono 96 kbps, or stereo 128 kbps when the **fragment** has character links | -16 LUFS integrated, -1 dBTP | Trim silence to ≤ 300 ms at the head. Narrator-only stereo → warning. **Narrator always center and close; no character dead center.** |
| sfx_oneshot | AAC mono or stereo, 128 kbps | -24 LUFS short-term peak region | ≤ 12 s; 50 ms fades |
| sfx_bed | AAC **stereo**, 128 kbps | -30 LUFS | Loop points; warn if > 2 min; mono = **error** |
| music_stem | AAC stereo, 160 kbps | -23 LUFS (sum ≈ -20) | Equal length per cue, whole bars at the grove's tempo (usually 8, ≤ ~30 s); loop points; the mix comes from stem `gainDb` (texture about −10 dB) |
| music_moment | AAC stereo, 160 kbps | -20 LUFS | Unused since ADR 0008 |
| beacon (**Fragment music**) | AAC **stereo**, 160 kbps | **-27 LUFS** | Seamless loop of 4–8 whole bars at the grove's tempo (≤ ~24 s); in the grove's key |
| voice_cue / growth_cue | AAC mono, 96 kbps | -18 LUFS | The locked cue and Hush's "Listen." cue |

- **Staff export phone-ready files** before uploading. No server-side transcoding.
- Loudness / true peak measured at upload (`packages/shared/src/audio/loudness.ts`). Format checks too. Warnings: `LOUDNESS`, `AUDIO_FORMAT`, `TRANSIENT` (crest factor true peak vs RMS of loudest 400 ms **> 20 dB**, `TRANSIENT_CREST_DB`), `BED_LONG`, `REGION_AMBIENCE_BUDGET`, `NARRATION_STEREO`, `CHORD_MISSING` (an unlocked fragment with no fragment music and no tier fallback), `MUSIC_NOT_WHOLE_BARS` (a grove music file that isn't a whole number of bars at the grove's tempo). Failures: `BED_MONO`, `STEMS_OVER_MAX`, `STEM_MISMATCH`, a missing region locked cue. (`RESOLVE_MISSING`, `RESOLVE_DURATION` and `GROWTH_STEPS_OVER_MAX` are retired with ADR 0008.)
- **Safe for walkers:** upload checklist stored on the asset (`safe_for_walkers_checked`). Wildlife rules unchanged.
- **Breath points / swell:** `revision_versions.breath_points_ms` / `swell_cues_ms`. **Swell points** (ADR 0009): at each mark the music lifts under the voice, giving back part of the narration duck (about +6 dB, 0.8 s up, held about 2 s, 2.5 s down). Narration files are voice only: no sound effects or music inside them. `suggestBreathPoints`: silences ≥ 350 ms. Resume after interruption: `bp = max(breathPoint ≤ stoppedAtMs)` or 0 if none; `resume = max(0, bp − 300)`. Accents only inside pauses. **Back** skips 10 s and does not use breath points.
- **Directing for walking ears:** keep sentences short enough to land between footsteps; leave air after place-names; avoid sudden level jumps that read as hazard; prefer mid-range for outdoor intelligibility; characters occupy left/right — narrator stays center.

---

## 7. Download size budgets
| Pack | Target |
|---|---|
| Region ambience library | ≤ 40 MB (publish **warning** when over) |
| Grove: narration (current revisions, one language) | ≤ 60 MB |
| Grove: music | ≤ 30 MB |
| Grove: images (portraits) | ≤ 5 MB |

Day and Night versions both count toward the narration budget. Download the Grove pack first; fetch the region library in the background on Wi-Fi.

---

## 8. Admin: the Listening Simulator
A browser tool (`/simulate/[groveId]`) that runs **the same pure functions** with Web Audio:
- Drag a walker pin. Trigger radii, zones, edge fades, H3 overlay, and depth-bloom / buffer circles are visible.
- Story-state panel: completed fragments, Day/Night, month, headphones/speaker.
- Live readout: profile weights, oneshot timeline (cap 2), music cue/stems, depth m, the current fragment music with its `p` and gain, the bar clock, locked-cue events, Hush countdowns, bus meters.
- Breath markers on the narration bar; GPX replay at 1× or 4×.

---

## 9. Tests (shared logic must be fully unit-tested)
- **Time window:** day/night boundaries; polar fallback.
- **Ambience:** zone blend; landcover; filters; global oneshot cap 2; seeded determinism.
- **Music:** conditions including depth hysteresis; stem ≤4 and equal length; edge fade (15 m); texture depth entry (20 m, 8 s); the Day ↔ Night breath (waits for narration and afterglow, 6 s out, 2 s rest, 6 s in, fresh bar clock); the foundation turn wobble (kick from heading change, damped settle, speaker off).
- **Accents:** 80% left/right side choice.
- **Fragment music:** bar-aligned start and crossfade, swell points, gain curve, eligibility (heard stays, locked silent, wrong window silent), version → fragment → tier resolution, deepest-in choice with hysteresis, 4 s crossfades, continues under narration, music bus.
- **Locked cue / Hush interval (5–10 min) / breath / mix ladder / voice budget.**
- **Engine (device tests):** 60-minute locked-screen run; route switch; interruption; memory under 150 MB.

## 10. Open items
- **Afterglow clock (audit S4, 2 Dec 2026):** move afterglow timing onto the audio timeline (not wall clock) in a later PR, so grove-hold matches heard audio under load.
