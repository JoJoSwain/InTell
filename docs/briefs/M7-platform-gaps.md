# Lane A · M7 platform readiness — gaps

**Lane:** A (Platform) · **Branch:** `a/m7-platform-gaps` · **Effort:** Deep · **Scope:** research brief only (no code, no db).

**Sources:** `docs/BUILD_PLAN.md` (M7), `docs/AUDIO_SPEC.md` v4, `docs/briefs/A5*` (sound features + P2a/P2b), admin sound pages under `apps/admin/src/app/(shell)/sound/`, `buildRegionPack` / `buildGrovePack`, `packages/shared/src/audio/*`, mobile `isM6BlockedCommand` in `apps/mobile/src/audio/director/m6World.ts`.

**M7 accept (BUILD_PLAN):** on a real-device walk of the demo GPX, the ambience profile changes at a zone edge, music switches when a branch plays and at sunset, Hush occurs after the interval and is cancelled by an arrival, speaker mode drops wildlife layers; battery under 12% for 60 minutes with all layers.

This brief answers: what the platform already has for surroundings / soundtrack / Hush / landcover; what is still missing for a first M7 walk; a **local-only** synthetic sound-kit proposal so that walk needs no real recordings; open questions for Claude.

---

## 1. What already exists

### 1.1 Schema and asset kinds

A5 migrations shipped the kinds and tables M7 needs:

| Kind / table | Role |
|---|---|
| `sfx_bed` / `sfx_oneshot` | Ambience beds and accents |
| `music_stem` / `music_moment` | Cue stems; resolves and threshold motifs |
| `beacon` | Guide-me-by-ear loops |
| `voice_cue` | Hush “Listen.” (`ui_cues.key = 'hush_listen'`) |
| `ambience_profiles` + `ambience_layers` (+ layer assets / weights) | Generative surroundings |
| `ambience_zones` | Geofenced profile selection + edge fade |
| `music_zones` / `music_cues` / `music_cue_stems` | Adaptive soundtrack |
| `grove_sound_cues` | Tier beacons + day/night threshold motifs |
| Fragment fields | `beacon_asset_id`, `teaser_locked_asset_id`, `resolve_asset_id` |
| Revision versions | `breath_points_ms`, `swell_cues_ms` |
| `landcover_grids` + `landcover_classes` | H3 grid sha + NLCD class → profile |
| `groves.depth_bloom_texture_m` | Per-grove texture depth override |

Loudness / bitrate targets and publish checks (`fn_audio_loudness_target`, `BED_MONO`, `STEMS_OVER_MAX`, `TRANSIENT`, etc.) match AUDIO_SPEC §6–7.

### 1.2 Shared director (`packages/shared/src/audio`)

Pure rules and the reducer are in place for M7 layers:

| Module | Covers |
|---|---|
| `ambience.ts` | Zone blend, landcover fallback, beds, oneshot accents, filters |
| `music.ts` | Cue selection (Day/Night, conditions, growth deferral), stem gains, edge fade |
| `hush.ts` | Interval → fade → “Listen.” → hold → cancel on arrival |
| `beacon.ts` | `beaconMix`, `chooseBeacon` (one at a time, headphones) |
| `thresholdMotif.ts` | Once-per-visit motif at ≥10 m depth, wait-or-drop vs narration |
| `resolve.ts` / `depthBloom.ts` / `lockedTeaser.ts` / `breath.ts` | Afterglow resolves, bloom conditions, teasers, accent gating |
| `mixHealth.ts` / `voices.ts` / `DuckingPolicy.ts` | Shed ladder, 12-voice budget, ducking |
| `director.ts` + `directorDiff.ts` + `directorTypes.ts` | `directorStep` → commands: `crossfadeBed`, `playOneShot` (surroundings/ui/story), `startLoopGroup` / `setStemGain`, beacon start/update/stop, `playMoment`, bus gains |

`DirectorWorld` already expects: ambience profiles/zones, `classToProfile`, `landcoverCells`, music cues, motif shas, `groveBeaconByTier`, `hushListenSha`, fragment beacon/teaser/resolve/breath, `depthBloomTextureM`, `hushIntervalMin`.

### 1.3 Pack builders

**Region pack** (`supabase/functions/_shared/buildRegionPack.ts`, schema 2):

- `ambienceProfiles[]` with layers (bed/oneshot, time window, wildlife/speaker flags, intervals, weights, asset shas)
- `ambienceZones[]`
- `musicZones[]` + zone-bound `musicCues[]` + stems
- `landcover: { gridSha, h3Resolution, classes[] } | null` (grid copied to `public-media/landcover/{sha}.*` when present)
- `uiCues[]` (`hush_listen` → asset sha)

**Grove pack** (`supabase/functions/_shared/buildGrovePack.ts`, schema 4):

- Grove-bound `music.cues[]` with stems and optional tier resolve shas
- `ambienceZones[]` (region zones republished into the grove pack)
- Optional `soundCues[]`: `beacon_root|branch|leaf`, `threshold_motif_day|night`
- Fragment optional `beaconAssetSha`, `teaserLockedAssetSha`, `resolveAssetSha`
- Version `breathPointsMs` / `swellCuesMs`
- Optional `grove.depthBloomTextureM` (omitted when null or the default **15**)

Zod mirrors live in `packages/shared/src/schemas/packs.ts` (device parsers strip unknown keys).

### 1.4 Admin sound + Simulator

Under `apps/admin/src/app/(shell)/sound/`:

| Surface | What exists |
|---|---|
| Profiles / layers | List + edit density/description; full layer editor (bed vs oneshot, gain/pan/pitch, months, wildlife, assets) |
| Zones | Edit ambience + music zone polygons (Terra Draw / GeoJSON), priority, edge fade |
| Music | List cues; edit cue conditions, resolves, ≤4 stems + `state_gains` |
| Grove cues | Tier default beacons, day/night motifs, depth-bloom override (via grove story link) |
| Landcover | Grid JSON upload + H3 preview; class→profile table **read-only** |
| Fragment form | Per-fragment beacon + resolve override |
| Simulator `/simulate/[groveId]` | Web Audio engine + harness over shared rules (ambience, music, hush, beacons, motif, resolve, teasers, mix ladder); demo world + pack preview |

Upload path measures loudness/crest in a worker (`apps/admin/src/lib/audio/analyze*.ts`).

### 1.5 Seed and fixtures today

`tools/audio-fixtures/generate-seed-meta.mjs` → `supabase/seed-media.json` → `seed.sql` → `tools/seed-media-upload.mjs` → `staging-audio/{sha}.wav`.

**Clarification (seed vs local walk TTS):** repo seed fixtures are **deterministic synthetic sine WAVs** via `generate-seed-meta.mjs` — not speech. **Production content is never AI/TTS** (product rule). Separately, the M6 walk test did use **spoken Windows-TTS test narrations**, but only locally in Lane B’s gitignored `local/m6-walk-test` — never published. When this brief says “like the seed narrations,” it means the synthetic WAV fixture pipeline in seed/CI, not that TTS path.

Present in seed:

- 10+ narration test tones
- Marsh + urban stereo beds (4 s sine loops) and oneshots
- Two music cues × day/night with **2 stems each** (not 4)
- `ui_cues` row `hush_listen`
- Ambience profiles `marsh` / `urban` with layers; **placeholder** `forest` / `scrub` / `grass` / `field` (“no audio until M7”)
- NLCD `landcover_classes` → those profiles
- One draft ambience zone (marsh)

Absent from seed:

- Any `grove_sound_cues` rows (no motifs, no grove beacons)
- Any `music_moment` or `beacon` assets
- Any `landcover_grids` row
- Wind / water / birds beds; 4-stem depth-bloom cue

### 1.6 Landcover tool

`tools/landcover` is a working Annual NLCD → H3 JSON CLI (res 9), with tests. Staff build locally → Admin → Sound → Landcover → region pack rebuild. Phones never see the GeoTIFF.

### 1.7 Mobile M6 gate (Lane B surface; documented for M7)

`apps/mobile/src/audio/director/m6World.ts`:

- `M6_LAYERS`: `surroundings`, `music`, `beacons`, `hush` all **false**
- `buildM6DirectorWorld` empties `musicCues`, `ambienceZones`, `ambienceProfiles`, `landcoverCells`, `groveBeaconByTier`, `hushListenSha`
- `isM6BlockedCommand` drops:
  - music: `startLoopGroup`, `setStemGain`
  - surroundings: `crossfadeBed`; `playOneShot` on bus `surroundings`
  - beacons: `startBeacon`, `updateBeacon`, `stopBeacon`
- Locked teasers on the story bus are **not** blocked

`buildPackedSession` already pulls motif shas, depth bloom, and fragment beacon/teaser/resolve/breath from the **grove** pack, but does **not** ingest region-pack ambience, music, `uiCues`, or landcover into the director world. That wiring is M7 / Lane B.

---

## 2. What’s missing for a first M7 walk (platform)

Core **schema**, **pack shapes**, and **shared pure rules** are not the gap. The gap is **content + authoring completeness + a few pack→world holes**, plus phone work that Lane B owns.

### 2.1 Admin

| Gap | Impact |
|---|---|
| No create/duplicate for profiles, layers, zones, music cues | Staff cannot assemble a new walk pack without SQL/seed |
| Ambience zone `profile_id` not editable in UI | Can’t retarget a zone to a new profile without SQL |
| Cue grove / zone / time_window / status display-only | Can’t reassign cues in admin |
| No `ui_cues` / hush_listen editor | Hush cue only via seed/SQL |
| Landcover class→profile read-only | Mapping changes need SQL/migration |
| Grove sound cues not in sidebar | Easy to miss when preparing a walk |

Edit-existing is strong enough for seed-backed content; greenfield authoring is not.

### 2.2 Packs

Field emission is largely complete. Remaining pack-side issues for a walk:

| Gap | Impact |
|---|---|
| No seeded motif/beacon `soundCues` | Grove pack omits `soundCues`; motif/beacon commands never get assets |
| No landcover grid in local seed | Region pack `landcover` stays `null`; landcover fallback never exercises |
| Forest (and other) profiles empty | Class map points at silent profiles |
| Music cues only 2 stems | Can’t validate 4-stem depth bloom / voice budget under load |
| No `music_moment` / `beacon` assets in seed-media | Nothing to attach even via SQL |

### 2.3 Schema

No blocking schema change identified for a first M7 walk. Open product question only: whether `hushIntervalMin` should become a grove/region column (today it is director-world / code — Simulator uses 7; mobile M6 hardcodes 20).

### 2.4 Tools

| Gap | Impact |
|---|---|
| No **local synthetic** landcover JSON for the demo region | First walk either skips landcover or needs a real NLCD run |
| Seed generator only emits sine tones | Beds/music don’t sound like wind/water/birds; still usable for logic if upgraded |
| Generator does not ITU-measure loudness | Metadata is nominal; publish warnings possible if measured later |

`tools/landcover` itself is ready for staff NLCD; the gap is a **local-only** tiny grid for CI/demo without USGS bytes.

### 2.5 Simulator glue (Lane A)

`apps/admin/src/lib/simulate/worldFromPacks.ts`:

- Stubs `landcoverCells` as seven copies of the first class code (not a real H3 ring)
- Does not map region `uiCues` → hush listen sha
- Does not map grove `soundCues` → `groveBeaconByTier`

So pack-backed Simulator under-tests beacons, Hush cue playback, and landcover fallback even when packs carry the data.

There is also **no** shared `pack → DirectorWorld` helper in `packages/shared`; admin and mobile convert separately and will diverge further in M7.

### 2.6 Lane B (phone) — out of Lane A scope, required for accept

Documented so Claude can brief lanes cleanly:

1. Ingest region pack into session/world: profiles, zones, music, `uiCues` → `hushListenSha`, landcover grid
2. Map `soundCues` → `groveBeaconByTier`; stop zeroing layers in `buildM6DirectorWorld` (new `m7World` or flip `M6_LAYERS`)
3. Device H3 lookup → `landcoverCells` (7-cell neighbourhood) from downloaded grid
4. Stop filtering via `isM6BlockedCommand` once layers are on
5. Settings Audio: mixer, Hush toggle, chime toggle, beacons off switch
6. Align omitted `depthBloomTextureM` default (**15** in pack/shared vs **10** in current `PackedSession`)

---

## 3. Proposal: LOCAL-ONLY test sound kit

**Goal:** first M7 walk and Simulator runs exercise every M7 bus with **no real recordings**.

**Hard scope:** the M7 test kit lives **only** in seed/CI and local data. It is **never published to staging** and **never labeled as Replaceplace content**.

### 3.1 Pipeline (same as seed narrations)

Extend `tools/audio-fixtures/generate-seed-meta.mjs` **or** add sibling `generate-m7-kit.mjs` invoked from the same `pnpm` seed-meta script:

1. Deterministic PCM → WAV (gitignored under `seed-tones/`)
2. sha256 → refresh `supabase/seed-media.json`
3. `seed.sql` wires `audio_assets`, layers, stems, `grove_sound_cues`, optional `landcover_grids`
4. Local `pnpm db:seed-media-upload` → local `staging-audio/{sha}.wav` only (dev stack / CI) — not a path to hosted staging publish
5. Local pack rebuild / Simulator against that local stack

No TTS in this kit. No cloud speech. Same “TEST tone — …” labelling convention, with richer synthesis so zone/cue changes are audible on a phone.

### 3.2 Assets (AUDIO_SPEC §6 / `LOUDNESS_TARGETS`)

| Asset | Kind | Target | Synthesis sketch |
|---|---|---|---|
| Bed wind | `sfx_bed` stereo | −30 LUFS | Pink/brown noise, lowpass, slow stereo drift; loop ≤30–60 s |
| Bed water | `sfx_bed` stereo | −30 LUFS | Band-limited noise + slow AM; distinct from wind |
| Bed birds | `sfx_bed` stereo | −30 LUFS | Sparse deterministic chirp texture over quiet bed (still a **bed**, not oneshots) |
| Accent | `sfx_oneshot` | −24 LUFS short-term | Short chirp/click; crest ≤20 dB (avoid `TRANSIENT`) |
| 4 stems (one cue, Day; mirror Night or share stems) | `music_stem` stereo | −23 LUFS | Equal length (~8–16 s), loop points; roles: foundation, texture, melody, branch — distinguishable Hz/timbre |
| Motif day / motif night | `music_moment` stereo | −20 LUFS | 2–4 s phrases, clearly different Day vs Night |
| Beacon | `beacon` mono | −30 LUFS | Soft loopable pulse; engine pans |
| Keep existing | narration, hush_listen, marsh/urban if still useful | as today | — |

Optional: tier resolve moments (`music_moment`) on the demo cue so afterglow isn’t only the plain pause.

### 3.3 Seed / pack wiring

- Attach wind/water/birds (and accent oneshots) to a walk-relevant profile — prefer filling **`forest`** (or the profile the demo walk’s landcover/zone actually selects), Day + Night layers
- Keep or retarget the demo ambience zone so a GPX edge crosses into another profile (urban/marsh) for the BUILD_PLAN “profile changes at the zone edge” accept
- One **4-stem** grove music cue with a growth/branch condition so stem gains change mid-walk; Day + Night variants
- `grove_sound_cues`: `threshold_motif_day` / `_night`, `beacon_root` (and optionally branch/leaf)
- Fragment-level beacon optional (grove default is enough for v1)
- Tiny **synthetic landcover JSON** for demo bounds (hand-authored H3→class map, no NLCD) registered in `landcover_grids` for local seed — enough cells along the GPX for fallback to matter outside the ambience zone
- Document loudness: either hard-scale PCM to nominal targets in the generator, or require one admin-analyze pass and store measured LUFS in `seed-media.json`

### 3.4 Out of kit scope

- Real wildlife, composer stems, or voiced “Listen.” replacements
- Publishing the kit (or any of its assets) to **hosted staging** or production, or labelling it as Replaceplace content
- Phone decode/engine work (Lane B)
- AAC encode in the generator unless Claude decides WAV is wrong for local pack/phone decode (see open questions)

---

## 4. Open questions for Claude

1. **Accept bar:** Is a synthetic local kit enough for M7 device accept, or must the first walk use staff recordings?
2. **Admin vs seed:** For the first walk, is SQL/seed wiring acceptable, or should Lane A ship create-flows + hush editor + editable zone `profile_id` first?
3. **pack → DirectorWorld:** Should a shared helper live in `packages/shared` (admin Simulator + mobile both call it), or keep separate converters?
4. **Device landcover:** H3 neighbourhood lookup in `packages/shared` vs mobile-only? Simulator should share the same function once `landcoverCells` is real.
5. **`hushIntervalMin`:** Remain a code/world constant for M7, or add a grove/region field now?
6. **Simulator stubs:** Must `worldFromPacks` map hush/beacons and real `landcoverCells` before we trust Simulator for M7 sign-off?
7. **`depthBloomTextureM` default:** Pack/shared omit → **15**; mobile `PackedSession` currently defaults **10**. Which wins before M7?
8. **Seed container:** Stay WAV through staging/publish for the kit, or encode AAC in the fixture pipeline to match AUDIO_SPEC bitrate targets?
9. **Lane order:** Should Lane A land the kit + seed wiring + Simulator pack→world fixes as one brief before Lane B flips `M6_LAYERS`, or can B proceed against empty profiles with its own fixtures?

---

## 5. Suggested next Lane A brief (not this PR)

If Claude agrees with the kit:

1. Extend seed-media generator + `seed.sql` (beds, 4 stems, motifs, beacon, accent, grove cues, synthetic landcover)
2. Fix `worldFromPacks` hush / beacon / landcoverCells mapping
3. Optionally extract shared pack→world + H3 cell helper
4. Defer admin create-flows unless question (2) says otherwise

Phone layer flip and Settings Audio stay Lane B / M7 mobile.
`)