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
- Day/Night: groves may give the texture (and accents/bed) Night versions while the Day and Night cues share the same foundation asset (ADR 0008 §1). Check the sunset/sunrise cue switch: if both cues use the same foundation sha, keep that stem playing through the switch and crossfade only the stems that differ (two copies of the same drone overlapping for 6 s can phase). If that's more than a small change, skip it and say so in the report.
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

## Part 2: platform (supabase + admin + packs + shared pack types)
- **Region locked cue:** a region-level `locked_cue_asset_id` (voice_cue) set on the admin Hush page next to the "Listen." cue; carried in the region pack; a publish **error** if a region with any locked-capable fragment has none.
- **Version chords:** nullable `revision_versions.chord_asset_id` (asset kind `beacon`), a **Chord** picker on each narration version row (empty = use the fragment's chord), carried as optional `chordSha` on the pack's narration versions (additive; no schema bump unless the builder requires one, say so in the plan). Publish check: a version chord must be a usable asset.
- **Fragment form:** the beacon field is labelled **Chord** with help text ("a major or minor chord of the grove's key; plays inside this fragment's circle"); grove form gets a **Key** field (text, e.g. "D major") shown on the grove page.
- **Publish checks:** add `CHORD_MISSING` (warning: an unlocked fragment with no chord and no tier fallback); drop `RESOLVE_MISSING`; keep `STEM_MISMATCH`.
- **Loudness/format:** `beacon` kind target −30 → **−27 LUFS**, stereo AAC 160 kbps (`LOUDNESS_TARGETS`, `BITRATE_TARGETS`, AUDIO_SPEC §6).
- **Hide** threshold-motif, resolve and growth-step authoring in the admin (data stays).
- **Listening Simulator:** show the current chord, its `p` and gain instead of beacon pan/gain; drop the beacons on/off switch.
- Docs: AUDIO_SPEC v5 and PRODUCT_SPEC already describe Part 2 (they land with Part 1). Update DATA_MODEL for the new columns (`locked_cue_asset_id`, `revision_versions.chord_asset_id`, the grove key) and the asset-kind notes.
