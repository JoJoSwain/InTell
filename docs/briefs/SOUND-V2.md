# SOUND-V2: the grove sound model (ADR 0008)

Read **docs/adr/0008-grove-sound-model.md** first; it wins if this brief and it ever differ. Two parts, two PRs. **Part 1** is what Jordan's home-grove walk needs. **Part 2** is the platform/admin follow-up.

Rules for both: no new dependencies; never log coordinates, heading or a full device_id (8 chars max); merge commits only; plan first and STOP for Claude's review.

---

## Part 1: runtime (packages/shared + apps/mobile)

### 1.1 Fragment chords replace beacons
Files today: `packages/shared/src/audio/beacon.ts`, `director.ts` (Beacon sections ~351 and ~703), `directorDiff.ts` (~134, ~242), `directorTypes.ts`, `soundFeatures.ts`, mobile `RNAudioApiEngine.startBeacon` and `applyDirectorCommands.ts`. Rename to *chord* where it reads naturally (keep pack/DB field names `beaconSha` / `beacon_asset_id`).
- **Which sound:** resolve per fragment as *version chord → fragment chord (`beaconSha`) → grove tier fallback → none*, where the version is the one that would play there now (current revision, current time window). Parse an optional `chordSha` on pack narration versions now (additive; Part 2 starts filling it). A change of resolved sha for the playing chord (sunset/sunrise, a new revision in a synced pack) crossfades like a switch.
- **Eligible:** fragments that are unlocked and playable now (published, not retired, `visibility !== "locked"`, playable in the current time window, with a location). **Heard or not.** Physical (QR) fragments count if they have a location.
- **Gain:** `R = GROVE_BUFFER_M[tier]`, `r = fragment.radiusM` (trigger), `d` = listener distance. `p = clamp((R − d)/(R − r), 0, 1)`; amplitude `sin(p·π/2)` (gainDb = 20·log10, −∞ at p = 0); full inside `r`. Drop `BEACON_RANGE_M`, `BEACON_GAIN_FAR_DB/NEAR_DB`, pan and lowpass.
- **Choice:** highest `p`; ties Root > Branch > Leaf, then id. Keep the current chord unless another's `p` is higher by **≥ 0.1** (`CHORD_SWITCH_HYSTERESIS_P`) or the current one's `p` is 0.
- **Keeps playing during narration** (remove the `narrationPlaying` and `hushActive` gates in the choice; ducking and Hush act through the bus). Remove the headphones gate and the `beaconsEnabled` gate.
- **Fades:** start and stop crossfade **4000 ms** (`CHORD_FADE_MS`; today stop is 300 ms). Gain updates ramp smoothly (no zipper noise at ~1 Hz fixes).
- **Bus:** route chord voices to **music** (today `surroundings`), no panner/filter in the chain. Voice budget: chord 1 (2 while crossfading).
- **Mix health:** shed order becomes accents → chord → extra stems → second bed → music.
- **Breadcrumbs** (replace the G2 test lines): `chord start <id8> tier=…`, `chord stop <id8>`, `chord gainDb=… p=… distanceM=…` every 5 s. No coordinates.

### 1.2 Foundation, texture, Hush
- `GROVE_MUSIC_EDGE_FADE_M` 60 → **15**.
- `DEPTH_BLOOM_TEXTURE_M_DEFAULT` 15 → **20**; the texture's entry/exit ramp **8000 ms** (other state-gain changes keep 2 s). Per-grove override unchanged.
- Day/Night: groves may give the texture (and accents/bed) Night versions while the Day and Night cues share the same foundation asset (ADR 0008 §1). Check the sunset/sunrise cue switch: if both cues use the same foundation sha, keep that stem playing through the switch and crossfade only the stems that differ (two copies of the same drone overlapping for 6 s can phase). If that's more than a small change, skip it and say so in the report. (Superseded by Part 3 item 3, the Day/Night breath.)
- Hush interval draw: **5–10 min** (offset −2…+3 around 7), everything else unchanged. Wire `hushListenSha` on the phone if the region pack provides it (today m7World / ExploringRuntime pass `null`).

### 1.3 Locked fragments
At a locked fragment's trigger the existing `lockedTeaserStep` plays its teaser (once per fragment per day, never over narration). Part 1: fall back to a **region-level standard cue** when the fragment has none, if the pack carries one (Part 2 adds it); until then the per-fragment `teaser_asset_id` path keeps working, so a test grove can point every fragment at the same standard file.

### 1.4 Settings
Remove the Beacons toggle from the Settings Audio screen; chords follow the Music slider. Keep parsing an old stored `beaconsEnabled` without error, then ignore it.

### 1.5 Not in Part 1
No DB, admin or pack-schema changes. Threshold motifs, resolves and growth steps simply aren't authored any more; leave their runtime code dormant.

### 1.6 Tests
Chord gain curve (edge, trigger, inside), eligibility (heard stays, locked silent, wrong time window silent), deepest-in choice + hysteresis + tier tie-break, crossfade commands (4000 ms), continues during narration, music-bus routing, no headphones gate, Hush interval bounds (5–10), texture depth 20 m + 8 s ramp, edge fade 15 m, settings parse with old `beaconsEnabled`.

### 1.7 Docs (same PR)
Claude has written the docs; they're in your folder under `local/sound-v2/docs/` (gitignored). Copy them over the repo's `docs/` as they are and commit them first on your branch: `adr/0008-grove-sound-model.md` (new), `adr/README.md`, `AUDIO_SPEC.md` (v5), `PRODUCT_SPEC.md`, `BUILD_PLAN.md`, `briefs/SOUND-V2.md` (this brief). If code reality differs from what they say, don't edit them: list the differences in your plan.

### 1.8 Report
STOP with the PR number, both CI jobs, test counts, and a phone test list (walk toward a fragment: silent at its circle's edge, full at the trigger; chord continues under narration, ducked; two overlapping circles: deepest wins, 4 s crossfade; heard fragment still has its chord; locked fragment silent; Music slider controls chords).

---

## Part 2: platform (supabase + admin + packs + shared pack types) — updated by ADR 0009
Read ADR 0009 with ADR 0008. Lane A.
- **Grove key and tempo:** `groves.music_key` (text, e.g. "D major") and `groves.tempo_bpm` (numeric, 40–200) plus `groves.meter_beats` (int, default 4), editable on the grove page and carried in the grove pack (`grove.music.{key, tempoBpm, meterBeats}`, additive).
- **Region locked cue:** a region-level `locked_cue_asset_id` (voice_cue) set on the admin Hush page next to the "Listen." cue; carried in the region pack as `uiCues.locked_cue` (Part 1 already reads that key); a publish **error** if a region with any locked-capable fragment has none.
- **Version fragment music:** nullable `revision_versions.chord_asset_id` (asset kind `beacon`), a **Fragment music** picker on each narration version row (empty = use the fragment's), carried as optional `chordSha` on the pack's narration versions (Part 1 already parses it; additive, no schema bump unless the builder requires one, say so in the plan). Publish check: it must be a usable asset.
- **Swell points editor:** if the admin can't yet set `swell_cues_ms` on a narration version, add it next to breath points (type times, or click on the waveform), with a preview that plays the narration and marks each swell.
- **Labels:** the fragment form's beacon field is **Fragment music** (help: "the fragment's chord in the grove's key and the figures built from its characters' leitmotifs; plays inside this fragment's circle, in time with the grove").
- **Provenance:** `audio_assets.provenance` jsonb (`source`: recorded | generated | mixed, `tool`, `model`, `prompt_ref`, `made_on`, `terms_ref`), editable at upload, shown on the asset page; included in export-archive.
- **Accent panning:** ambience layers get `pan_mode` (`range` | `sides`, default `range`) and `pan_amount` (0–1, default 0.8) for `sides`; editable on the layer form; carried in the region pack.
- **Publish checks:** add `CHORD_MISSING` (warning: an unlocked fragment with no fragment music and no tier fallback) and `MUSIC_NOT_WHOLE_BARS` (warning: a grove's stem or fragment-music asset whose duration isn't a whole number of bars at the grove's tempo, 20 ms tolerance); drop `RESOLVE_MISSING`; keep `STEM_MISMATCH`.
- **Loudness/format:** `beacon` kind target −30 → **−27 LUFS**, stereo AAC 160 kbps (`LOUDNESS_TARGETS`, `BITRATE_TARGETS`, AUDIO_SPEC §6).
- **Hide** threshold-motif, resolve and growth-step authoring in the admin (data stays).
- **Listening Simulator:** show the current fragment music, its `p` and gain and the bar clock instead of beacon pan/gain; drop the beacons on/off switch.
- Docs: update DATA_MODEL for every new column and pack field, and the asset-kind notes. AUDIO_SPEC, PRODUCT_SPEC, CHRONICLES_SPEC and the Sound Bible already describe this.

## Part 3: runtime (packages/shared + apps/mobile) — ADR 0009
Lane B, after Part 2's pack fields exist (parse them as optional so Part 3 can merge first; without them behaviour stays as Part 1).
1. **Bar clock:** from the grove pack's tempo and meter and the music loop group's start time on the audio clock, compute the next bar boundary. Without a tempo, behave as today (start immediately).
2. **Fragment music on the bar:** `startChord` (and the start half of a switch or sha-change crossfade) is scheduled at the next bar boundary; the outgoing loop fades from that same moment (4 s). When the music loop group restarts (the Day/Night breath, grove re-entry), re-anchor the bar clock and bring the fragment music in on the new grid's first bar. Loop length of fragment music must be whole bars (the asset's duration is trusted; log a breadcrumb if it isn't within 20 ms). Tests with a fake clock: starts land on bar lines; a switch mid-bar waits for the bar; no tempo → immediate.
3. **Day/Night breath** (replaces the cue crossfade, and Part 1's shared-foundation keep-alive, for grove cues): give the music its own `musicWindow`, which follows the time window only through the breath, and pick cues and fragment music (which sound, which fragments) from it, so nothing changes under a story. At a window change: while narration or its afterglow is playing, wait; if Hush is holding, swap the cue in the quiet and let Hush's fade-in bring it; otherwise fade all music (stems and fragment music) out over 6 s (`DAYNIGHT_FADE_OUT_MS`), rest 2 s (`DAYNIGHT_REST_MS`), then start the new cue with a fresh bar clock and fade it in over 6 s (`DAYNIGHT_FADE_IN_MS`). A story that starts during the breath doesn't stop it (the new music comes in ducked); the latest window wins. Surroundings keep their own crossfade. Constants in `soundFeatures.ts`. Tests with a fake clock: waits through narration and afterglow; silent swap during Hush; the 6/2/6 timings; a story starting mid-breath; fragment music re-entering on the new bar.
4. **Swell points:** for the playing narration version, at each `swellCuesMs` mark lift the `music` bus by +6 dB relative to its ducked level (0.8 s attack, ~2 s hold, 2.5 s release), never above the un-ducked level; skipped while Hush or seeking. Map `swellCuesMs` from the pack into the director world if not already. Tests.
5. **Accent sides:** ambience layers with `pan_mode: "sides"` pick ±`pan_amount` (default 0.8) at random per shot (seeded RNG as today); `range` behaves as today. Tests.
6. **Foundation turn wobble:** watch the compass heading during an exploring session (same `expo-location` watch as compass mode, through a small shared service so the two don't double-subscribe; stop when the session ends or the app is backgrounded, unless the OS keeps it alive under the session's foreground service: report what you find on the Pixel). Turns under 5° are ignored; a turn kicks a damped swing on the **foundation stem only** (add a stereo panner to that stem in the loop group): peak pan = clamp(0.2 × turn°/90°, 0.05, 0.2) in the turn's direction, one or two swings, settled within ~3 s, scheduled as audio-param automation (no per-frame JS loop); a new kick while swinging blends in. Constants in `soundFeatures.ts` (`FOUNDATION_WOBBLE_*`) so they can be tuned by ear. Speaker route and Reduce Motion: no wobble. Heading is never logged, stored or sent. Tests for the kick/settle maths and the speaker gate.
7. **Breadcrumbs:** `chord start … bar=…`, `swell …ms`, accent side `L|R`, `breath out|swap|in window=day|night`; never heading values.
8. Phone test list: fragment music enters on the beat with the texture; a switch waits for the bar; a swell lifts the music at its mark; accents alternate clearly left/right on headphones; turning the phone gives the foundation a gentle sway that settles; nothing moves on the speaker; staying in the grove across sunset, the music fades out and back in with the night music, never during a story.
