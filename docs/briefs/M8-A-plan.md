# M8-A: Chronicles server and admin (plan)

**Lane:** A · **Branch:** `a/m8-a` · **PR:** plan only (no implementation).  
**Sources:** `docs/briefs/M8-A.md`, `docs/CHRONICLES_SPEC.md`, `docs/DATA_MODEL.md` (§ characters / `character_highlights` / pack §12.2 schema 3 / checklist / `met_characters.revealed_at`), `docs/BUILD_PLAN.md` M8.

**Baseline today:** `characters` has no `has_card` / leitmotif; `fragment_characters.card_line` still required (DB, H3 RPC, zod, admin, seed, snapshots); region packs are schema **2** with no `chronicles`; grove packs schema **4** still emit `cardLine`; mobile already uses `RegionPackDevice` / `GrovePackDevice` but schema literals are still `2` / `4` with required `cardLine`. Latest migration: `20261129160000_m7a2_sound_authoring_rpcs.sql`.

```mermaid
flowchart LR
  subgraph phase1 [Phase1_shared_device_parsers]
    DevWiden["RegionPackDevice schema 2|3; cardLine optional"]
  end
  subgraph phase2 [Phase2_LaneA_server]
    Mig[Migration_RPCs_checklist]
    Pack["Region schema 3 + chronicles; drop cardLine"]
    Admin[Admin_form_highlights]
  end
  subgraph phase3 [Phase3_go_live]
    BApp["Lane B app with updated shared"]
    Staging["Jordan: migration + functions + packs"]
  end
  DevWiden --> Pack
  BApp --> Staging
  Pack --> Staging
```

---

## Compatibility order (scope item 6) — decided in this plan

Field phones parse packs through `@intell/shared` device schemas (`apps/mobile/src/packs/sync.ts`). `strip()` only drops **unknown keys**; it does **not** accept a new `schema` literal. Emitting region `schema: 3` or omitting `cardLine` before the device schemas widen **breaks sync**.

**Order:**

1. **Shared device parsers first (same Lane A implementation PR, early commit):**
   - `RegionPackDevice`: `schema` accepts `2 | 3`; `chronicles` optional.
   - Grove fragment character links on **device** parsers: `cardLine` **optional**.
   - Strict builder `RegionPack` stays on 2 until builders flip; then strict becomes literal `3` with required `chronicles` shape. Strict grove links drop `cardLine` when builders stop emitting it.
2. **Lane B must ship a mobile build that includes those widened parsers before any live/staging publish emits schema 3 or omits `cardLine`.** M8-B UI can land later; the parser widen is the hard dependency.
3. **Then** Lane A pack builders + publish go live (Jordan deploys functions / pushes migration). Old schema-2 region packs remain parseable until rebuilt.
4. Phone SQLite `met_characters.revealed_at` is **Lane B** (out of M8-A code scope).

**Risk if inverted:** installed apps fail `RegionPackDevice.safeParse` on sync and drop/refuse the region pack.

---

## 1. Migration

**Approach:** One new migration after `20261129160000_…` (e.g. `20261130120000_m8a_chronicles.sql`).

- `characters`: `has_card boolean not null default false`; `leitmotif_asset_id uuid references audio_assets(id)`; `leitmotif_description jsonb not null default '{}'`.
- `character_highlights`: PK `(character_id, slot)` with `slot between 1 and 3`; `unique (character_id, fragment_id)`; `title jsonb not null default '{}'`; FK cascade from character/fragment.
- `drop column fragment_characters.card_line`.
- RLS on `character_highlights` mirroring `characters` (staff select; writer/editor/admin write). Explicit `service_role` grants (M3g / default privileges already cover new tables if defaults set — still grant explicitly in migration like recent tables).
- Update `110_definer_grants` allowlist only if any new **security definer** EXECUTE is granted to authenticated (prefer invoker RPCs like H3).

**Files:** new `supabase/migrations/…_m8a_chronicles.sql`; `packages/shared/src/db.ts` types regen/hand-update; `supabase/tests/…` new pgTAP.

**Risks / Qs:** Confirm leitmotif FK has no DB CHECK on `audio_assets.kind` (enforce in publish check + admin validate, same as other sound FKs). Writer column guard on `characters` — ensure new columns are writer-writable (status stays guarded).

---

## 2. Write paths (RPCs)

**Approach:**

- Replace `fn_set_fragment_characters` (`supabase/migrations/20261127160000_h3_atomic_prereq_character_saves.sql`): drop `card_line` from validate/insert shape; keep security invoker + empty-payload `42501` pattern if groups/links remain.
- Add `fn_set_character_highlights(p_character_id uuid, p_highlights jsonb)`: array of `{slot, fragment_id, title}`; validate slots 1–3 unique, fragment exists, shape; delete+insert atomically; refuse non-writable callers via RLS (42501 sentinel like H3).

**Files:** migration SQL; `apps/admin/src/app/(shell)/story/groves/actions.ts` (`saveFragmentCharacters`); new character highlights save action; pgTAP `15x_m8a_…`.

**Risks / Qs:** Should highlight RPC also assert `fragment_characters` membership, or leave that to publish check `HIGHLIGHT_NOT_FEATURED` only? **Plan default:** RPC allows any fragment id that exists; publish check enforces featured membership (keeps drafts editable).

---

## 3. Snapshots

**Approach:** Extend `fn_snapshot_projection` for `character`: add `hasCard`, `leitmotifAssetId`, `leitmotifDescription`, `highlights: [{slot, fragmentId, title}]`. Fragment character links omit `cardLine`. Update `packages/shared/src/schemas/snapshots.ts` + edge `from-shared` copy + sync script.

**Files:** migration (replace projection fn); shared snapshots zod; tools edge-shared sync if used.

**Risks / Qs:** Older published character snapshots without new keys — pack builder must tolerate missing highlights/`hasCard` (default false / empty) when reading historical snapshots until re-published, or require character re-publish in M8 release. **Plan default:** builder treats missing `hasCard` as false and missing highlights as `[]`; carded content only appears after a release that re-snapshots characters.

---

## 4. Publish checklist

**Approach:** Extend `fn_check_character_local` (and any A5 wrapper path) with:

| Code | Severity | Rule |
|---|---|---|
| `NO_CARD_DESCRIPTION` | error | `has_card` and blank `public_intro` |
| `CARD_DESCRIPTION_LONG` | error | any lang in `public_intro` > 240 chars when `has_card` |
| `HIGHLIGHT_NOT_FEATURED` | error | highlight fragment not in `fragment_characters` for that character |
| `NO_HIGHLIGHT_TITLE` | error | blank highlight title |
| `NOT_MEETABLE` | warning | `has_card` but no published non-retired introducing fragment |
| `NO_LEITMOTIF` | warning | `has_card` and null `leitmotif_asset_id` (also kind ≠ `music_moment` if set → treat as missing or separate error; **default:** kind mismatch = error via existing asset dependency pattern or dedicated check) |
| `FEW_HIGHLIGHTS` | warning | `has_card` and fewer than 3 highlight rows |

Each issue context includes `character_id` for `apps/admin/src/lib/releases/links.ts` deep link (already character-aware).

**Files:** checklist SQL helpers; `supabase/tests/074_…` / new test; admin badge copy if codes are labeled.

**Risks / Qs:** Exact char counting for L10n (JS vs Postgres `char_length`) — use Postgres `char_length` per language value for the checklist to match publish. Admin counter should match.

---

## 5. Region pack schema 3 + grove `cardLine` drop

**Approach:**

- `supabase/functions/_shared/buildRegionPack.ts`: emit `schema: 3` and `chronicles.characters` per DATA_MODEL §12.2 (meetable filter; first-introduction `story_order` then id; highlights with `groveId`, `teaser`, `retired`; portrait + leitmotif shas in `assets`).
- `supabase/functions/_shared/buildGrovePack.ts`: stop emitting `cardLine` on fragment character links.
- Zod: strict `RegionPack` → schema 3 + `chronicles`; device union 2|3 as above; grove device/strict `cardLine` optional then removed from strict.
- Rebuild triggers: on publish commit, enqueue region rebuild when release items touch `character`, `character_highlights` (if highlights are not separate release entities — **highlights live under character snapshot**, so character publish covers them), or fragments that **introduce** a carded character. Extend `fn_publish_commit` region_ids collection accordingly (fragment changes that alter introduces/meetability).

**Files:** pack builders; `packages/shared/src/schemas/packs.ts`; pack-integration tests; publish_commit SQL.

**Risks / Qs:** Are highlights only available via character snapshot (yes per DATA_MODEL) — writers must include the character in the release after editing highlights. Document in admin copy. Region rebuild on introducing-fragment edit without character in release — still enqueue region rebuild from fragment’s grove region.

---

## 6. Compatibility

Covered above (item 6). Lane B ships parser-capable binary before schema-3 packs go live; Lane A implements device widen in shared in the implementation PR before flipping builders.

---

## 7. Admin

**Approach:**

- `apps/admin/src/app/(shell)/story/characters/[id]/page.tsx` + `actions.ts`:
  - Toggle `has_card` (“Has a Chronicles card”).
  - Relabel Back story → **Card description**; 240-char counter (en for now; enforce all langs on save).
  - Leitmotif asset picker (`music_moment` only) + leitmotif description field.
  - Three highlight slots: fragment select (filtered to fragments featuring this character) + title; save via `fn_set_character_highlights`.
  - `ServerActionForm` / M3h save-twice (already used; keep single form or coordinated forms with pending lock).
- `apps/admin/src/app/(shell)/story/groves/fragment-form.tsx`: remove Card line UI and payload.

**Files:** character pages/actions; fragment form/actions; e2e `m8a-character-form.spec.ts` (save once including highlights).

**Risks / Qs:** Fragment dropdown for highlights across groves (character is story-wide) — list all fragments linked to the character, show grove slug in label.

---

## 8. Analytics

**Approach:** Add to `packages/shared/src/schemas/events.ts` (and edge `from-shared`):

- `chronicles_card_revealed: { character_id }`
- `chronicles_highlight_played: { character_id, fragment_id, time_window }`

Ingest allowlist is derived from `EVENT_NAMES` / props map — no separate hard-coded list beyond schema sync. Keep `EVENT_SCHEMA_VERSION` at 1 unless envelope changes (names are additive).

**Files:** shared events + tests; sync edge shared; confirm `supabase/functions/ingest-events/handler.ts` uses shared allowlist.

**Risks / Qs:** Whether to deprecate `chronicle_opened` / `character_opened` — **out of scope**; leave them.

---

## 9. Seed

**Approach:** Mark seed River/Keeper `has_card = true`; attach leitmotif from M7 kit `music_moment` (threshold motif or dedicated seed moment); insert 1–3 `character_highlights` on existing featuring fragments; remove `card_line` from seed `fragment_characters` inserts.

**Files:** `supabase/seed.sql`; possibly seed-media if a new moment asset is required (prefer reuse M7 motif asset).

**Risks / Qs:** Seed characters are `draft` today — pack integration for `chronicles` may need them published in the published release fixtures or pack tests that project working rows. Align with existing pack-integration patterns.

---

## Tests (implementation PR)

- pgTAP: table/RLS/grants/RPCs/every new checklist code.
- Pack integration: `chronicles` filter, order, retired/unpublished highlights omitted, rebuild triggers.
- Shared zod: device schema 2 and 3; optional `cardLine`.
- Admin e2e: character form save-once with highlight slots.

---

## Open questions for Claude

1. Confirm compatibility order (B parser binary before live schema-3 packs) and that shared device widen lands in the Lane A implementation PR before builders flip.
2. Highlight RPC: allow any fragment id vs require `fragment_characters` at write time (plan default: allow; publish check enforces).
3. Historical character snapshots without M8 fields: treat missing as non-carded until re-release (plan default).
4. Leitmotif wrong kind: publish error vs silent omit (plan default: checklist error / admin refuse on save).
5. Seed: reuse M7 `music_moment` motif sha vs new seed asset.
6. Do highlights require a separate release entity type, or only via character snapshot? (plan default: character snapshot only.)

---

## Out of scope

Phone Chronicles UI (M8-B); staging deploy; `met_characters.revealed_at` SQLite migration (Lane B); db reset / `db:setup-local` without Jordan.
