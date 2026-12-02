# ADR 0009: The sound production system: one framework, every grove

## Status
**Accepted**, 2026-12-01. Decided by the product owner (Jordan "JoJo" Swain) with the architect (Claude), from the proposal "InTell Sound Production System" (a Claude doc), after the grove 1 and grove 2 walks and a day of producing a test kit in ElevenLabs.

Amends **ADR 0004** and the rules that came from it (PRODUCT_SPEC principle 5, AUDIO_SPEC principle 4, AGENTS.md §5): audio may now be generated. Amends **ADR 0008** §3: fragment chords become **fragment music**, which may have rhythm and plays in time, and the Day ↔ Night change becomes a breath (§6). Amends **CHRONICLES_SPEC §6**: a leitmotif lives on its character's card, and fragment music is built from it. Everything else in ADR 0008 stands.

## Context
ADR 0008 settled how a grove sounds on the phone. This ADR settles how every grove is designed and produced, so that for years to come:
1. every grove fits the ADR 0008 sound model;
2. every fragment is as expressive as narration, music and environment can make it together;
3. all groves are recognisably one story (the totality) while each stays free to answer its own place;
4. production is quick and repeatable, using ElevenLabs (including its Flows templates) alongside studio and field recording.

## Decisions

### 1. Production sources
- The finished product combines **studio and field recordings with generated audio** (ElevenLabs today). There is **no fixed rule** about which source makes which layer. Every file passes the same checks whatever made it.
- **Writing stays human.** Story text, teasers and scripts are written by Replaceplace's writers; Journal-informed authoring is unchanged.
- The app, the admin and the publish pipeline **never generate content** themselves; generation happens in production, by staff, before upload.
- Every asset records its **provenance**: recorded, generated or mixed; the tool and model; the prompt or session; the date and the plan whose terms covered it. It lives in the kit manifest now and in the database after SOUND-V2 Part 2.
- Recommended before launch: a plain statement to listeners about how InTell's sound is made.

### 2. The house sound is the framework
Groves share no instruments and no prompt words; each chooses what suits its place. What makes them one story is the same musical structure everywhere:
- The **Root sets the tonic**: the grove's foundation holds it, and the Root's harmony is home.
- **Harmony moves from fragment to fragment** in the grove's key, following the story graph and the grammar in decision 3.
- **Fragment music is built from character leitmotifs** (decision 5).
- **Night and story changes move the harmony** the same way in every grove.
- **The same narrator and signature voices** ("Listen." and the locked line) speak in every grove.

### 3. Harmonic grammar (defaults; a sheet may depart with a written reason)
- **Root:** I in a major key, i in a minor key. Arrival, home.
- **Branch:** opens away from home. IV warmth, V anticipation, vi longing (major key); iv, v/V, VI, VII (minor key).
- **Leaf:** colour and memory. ii, iii, vi (major key); III, iv, VI (minor key).
- **Night:** the same place in its minor shade. A major chord moves to its relative minor (I → vi, IV → ii, V → iii); the texture grows sparser and darker at the same tempo (a half-time feel is fine).
- **A story change** (a Contingency revision) moves the place's harmony one step, usually to its relative (IV → vi), so returning listeners hear that something happened there.
- **Locked:** silence, plus the one standard line.

### 4. Keys
Each grove chooses its own key to suit its place; groves stay independent. There is no key map. The one check: where two groves are linked by a prerequisite or sit close together, the walk between them is listened to before publishing.

### 5. Leitmotifs
- A primary character's leitmotif **lives on their Chronicles card**, played by its ♪ button (CHRONICLES_SPEC §6). It is also written down as **scale degrees with rhythm** (for example 5-6-5-3 as quarter, quarter, half, whole), so it can sound in any key and at any tempo. In a minor-key grove the same degrees turn darker by themselves, which is the transformation Wagner used.
- **Fragment music is built from the leitmotifs of the characters in that fragment**: arpeggios, figures, chords and melodies shaped from the motif, in the grove's key. With two characters, one motif can carry the figure and the other the melody, or they can answer each other. A fragment with no carded character uses the grove's harmony alone.
- **The motif must survive production.** Every motif-carrying file is checked by ear and by Claude's pitch check before it's wired. Routes, in the order we try them (the home-grove pilot starts with the first):
    1. **Generate with Jordan's recording as the reference.** ElevenLabs Music (v2 and v2.5, paid plans) takes an uploaded Audio Reference of up to about 30 s beside the prompt. ElevenLabs says it carries the reference's feel, groove, palette and tempo but not its notes, so it gives a grove its own sound from Jordan's recordings; the pitch check shows whether the motif came through.
    2. **Lay the motif in.** If it didn't, the motif line (Jordan playing or singing it to a click at the grove's tempo, or a render of Claude's MIDI) is mixed over the generated music on the bar grid and mastered into the same file, so the phone still plays one fragment-music loop.
    3. **MIDI throughout.** Claude drafts the whole part as MIDI from the harmonic map and the motif (exact in key, tempo and length), rendered in a music app or recorded.
- The "melody of the home grove's soundtrack" rule is retired (ADR 0008 dropped melody stems).

### 6. Fragment music, in time (amends ADR 0008 §3)
- What ADR 0008 called the fragment chord is now **fragment music**: the fragment's harmony plus whatever is built on it from leitmotifs. Rhythm is allowed.
- Each grove has a **tempo** (beats per minute) and a meter (4/4 unless the sheet says otherwise), the same by day and by night. Every music file in the grove (foundation, texture, fragment music) loops in **whole bars**: stems usually 8 bars and no longer than about 30 s, fragment music 4 to 8 bars and no longer than about 24 s, so a grove stays inside its memory budget.
- The phone starts fragment music **on the next bar** of the grove's running music, and crossfades at a bar, so everything stays in step. Fragment music enters silently at the edge of its circle, so the short wait for a bar is never heard. **At sunset and sunrise** the grove's music changes with a breath, not a crossfade: once any story and its afterglow have finished, all of the music (foundation, texture, fragment music) fades out over about 6 s, rests about 2 s, and the new window's music fades in over about 6 s, its bar clock starting fresh (during Hush the switch simply happens in the quiet). Environmental sound changes with its own crossfade. Whenever the grove's music restarts (this switch, or re-entering the grove), fragment music re-enters on the new bar. Reach, volume, choice and resolution (story version → fragment → tier) are unchanged from ADR 0008.
- Storage: still `fragments.beacon_asset_id` and `revision_versions.chord_asset_id` (asset kind `beacon`); the admin calls it **Fragment music**. New: `groves.music_key` (text), `groves.tempo_bpm` (number) and `groves.meter_beats` (beats per bar, default 4).

### 7. Narration files are voice only
No sound effects and no music inside narration files. A story's moments are carried by its fragment music, its swell points, its designed pauses and the grove's story echoes (accents named in its narrations).

### 8. Swell points
The phone acts on each narration version's `swell_cues_ms`: at each mark the music lifts for a moment under the voice (it gives back part of the narration duck: about +6 dB, over about 0.8 s, held about 2 s, released over about 2.5 s), so a revealed name or a turn in the story lands with the music. Writers mark the words on the Fragment Sound Card; once the narration is final, a word-timed transcript (speech-to-text, for example the Flows Speech to Text node) turns those words into times, entered in the admin.

### 9. Stereo
- **Accents land clearly on one side:** every environmental accent plays at **80% left or 80% right**, the side chosen at random each time, never in the middle.
- **The foundation wobbles when the phone turns:** whenever the phone changes direction, the foundation gives a small stereo sway that swings past centre and settles, an almost subliminal sense that the ground of the music is alive. It is driven by the turn itself (how far and how fast the phone's compass heading changes), not by which way the phone points, so it works in a hand or a pocket. Starting values, tuned by ear on the home-grove walk: at most about 20% to either side, one or two swings, settled within about 3 s; turns under a few degrees are ignored. Foundation only; nothing else moves. No effect on the phone speaker, and off when the phone's Reduce Motion setting is on (moving sound can trouble people sensitive to motion). The heading stays on the phone and is never logged.
- Fragment music, narration and voice cues stay centred.
- **Future ideas, recorded for later:** accents that travel across the stereo field while they play (a bird flying left to right), and sounds anchored to real-world places and directions (the creek stays on your left; true 3D audio).

### 10. Specifications and workflow
- **The Sound Bible** (`docs/SOUND_BIBLE.md`) holds the framework, the grammar, the technical standard and the workflow for every grove.
- **The Grove Sound Sheet** and **the Fragment Sound Card** (templates in `docs/sound/`) are filled once per grove and once per fragment version.
- **The grove-sound-design skill** walks Claude through the same steps in every session.
- **Workflow:** story and map → sheet and cards (Jordan with Claude) → generation (ElevenLabs Flows templates and/or recording) → Claude's checks and fixes → mastering and the kit with its manifest → wiring and a walk (Lane B, Jordan), looping back to generation when the walk says so → finals → publish.
- Model versions are pinned in the templates and changed only with a Bible revision and a listening test; WAV masters, prompts and model ids are kept so any file can be remade or replaced.

## Consequences
- **Docs:** PRODUCT_SPEC principle 5, AUDIO_SPEC (principle 4, §1.1, §4.3, §4.5, §5, §6), CHRONICLES_SPEC §6, AGENTS.md §5 and `.cursor/rules/intell.mdc` change with this ADR; new `docs/SOUND_BIBLE.md`, `docs/sound/grove-sound-sheet.md`, `docs/sound/fragment-sound-card.md`.
- **SOUND-V2 Part 2 (platform, Lane A):** grove key and tempo; version fragment music; the region locked cue; asset provenance; the accent pan mode; a swell-points editor if missing; the Fragment music label; publish checks including whole-bar loops.
- **SOUND-V2 Part 3 (runtime, Lane B):** fragment music starts and crossfades on the bar; the Day/Night breath; swell points; accents at 80% left or right; the foundation's turn wobble.
- The map, Chronicles cards and the ADR 0008 reach/volume rules are unchanged.

## Not chosen
- **A hard rule on which layers may be generated:** the same checks apply to every file instead.
- **Shared instrument families or fixed prompt words:** they would make groves sound alike instead of like their places; the framework carries the cohesion.
- **A key map across the region:** it would tie each grove's music to its neighbours; groves stay independent.
- **Story sound effects inside narration files:** narration stays voice only.
- **A separate leitmotif stem:** fragment music carries the motifs without another voice and ~9 MB per grove.
