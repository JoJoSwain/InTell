# Lane A · CHRONICLES-CARD-PLATFORM — report

**Branch:** `a/chronicles-card-platform`  
**Survey:** `local/chronicles-card-platform/SURVEY.md`

## Pack schema decision

Device `packObj` uses **strip** (builders use **strict**). Kept region pack at **schema 3** with optional ADR 0011 chronicles fields. **No bump to 4**; phone APK that accepts only `2|3` keeps working. Unknown keys on older device parsers are stripped.

## What changed

### Docs
- ADR 0011 copied to `docs/adr/` with Consequence amendments (home grove writer-set, code-point lengths, `FIELD_NOTE_INCOMPLETE`, schema 3 additive).
- CHRONICLES_SPEC §3/5/6/7/9/11, MOBILE_HOME_STANDARDS §5.4 (80×112), DATA_MODEL columns/checks/chronicles, ADR README.

### Shared
- `codePointLength`, `CARD_DESCRIPTION_MAX` / `CARD_ROLE_MAX` / `FIELD_NOTE_MAX` (140 / 28 / 50).
- `keyColor` (circle of fifths; E minor → `#817437`, G major → `#C4B66E`).
- `computeTies` (published non-retired featuring; count desc, English name, id; exclude self/uncarded; cap 3).
- Region pack + CharacterSnapshot optional card fields; still schema 3.

### Database
- Migration `20261202180000_chronicles_card_platform.sql`: `card_role`, `card_quote`, `card_quote_fragment_id`; publish checks; snapshot projection.
- Seed: role placeholders, field notes + featuring fragments, demo grove `music_key = 'E minor'`.
- pgTAP: `161` threshold 141; new `172_chronicles_card.test.sql`.

### Packs / admin
- `buildRegionPack` emits `role`, `fieldNote`, `fieldNoteFragmentId`, `homeGroveKey` (from `home_grove_id`'s `music_key`), `ties`.
- Character form: role / field note counters, fragment picker, ties + key swatch preview; actions use shared limits.

## Not done
- No `db reset` / `db:setup-local` (ask first). Migration applied with `supabase migration up` only.
- Local `deno` not on PATH — `pnpm db:check-functions` fails locally; CI has Deno. Edge shared synced (`pnpm db:sync-edge-shared`).
- No staging deploy. No region pack republish (schema stayed 3).
- Phone M8-B card UI is Lane B.

## ADR Consequence additions (beyond the canvas draft)
- `FIELD_NOTE_INCOMPLETE`
- Writer-set home grove agreement (not “computed”)
- Code-point length + shared constants vs SQL literals
- Schema 3 optional fields (strip)
