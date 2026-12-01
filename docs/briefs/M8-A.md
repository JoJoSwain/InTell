# M8-A brief (Lane A): Chronicles server and admin

**Lane:** A · **Agent:** Lane A - Secondary · **Branch:** `a/m8-a`, cut from `origin/master`. This brief is its first commit. · **Plan first:** write `docs/briefs/M8-A-plan.md`, push, open a PR titled "M8-A: Chronicles server and admin (plan)", and **stop for plan review.**

**Source of truth:** `docs/CHRONICLES_SPEC.md` (merged in #58), plus the updated `docs/DATA_MODEL.md` (characters, `character_highlights`, publish checklist, region pack schema 3, `met_characters.revealed_at`) and `docs/BUILD_PLAN.md` M8.

## Scope

1. **Migration.**
   - `characters`: add `has_card boolean not null default false`, `leitmotif_asset_id uuid references audio_assets(id)` (kind `music_moment`), and `leitmotif_description jsonb not null default '{}'`.
   - New table `character_highlights (character_id, slot 1–3, fragment_id, title)`, with its primary key, unique constraint, RLS like `characters` and explicit service_role grants (M3g).
   - Drop `fragment_characters.card_line`.
2. **Write paths.**
   - Update `fn_set_fragment_characters` (H3) for the dropped column.
   - Add an atomic `fn_set_character_highlights` in the same style: security invoker, 42501 sentinel, replacing all slots in one call.
3. **Snapshots.** The character snapshot gains `has_card`, the two leitmotif fields and the highlights. Fragment character links lose the card line.
4. **Publish checklist.**
   - Errors: `NO_CARD_DESCRIPTION`, `CARD_DESCRIPTION_LONG` (more than 240 characters in any language, carded characters only), `HIGHLIGHT_NOT_FEATURED`, `NO_HIGHLIGHT_TITLE`.
   - Warnings: `NOT_MEETABLE`, `NO_LEITMOTIF`, `FEW_HIGHLIGHTS`.
   - Each issue carries `character_id` for the admin deep link.
5. **Region pack schema 3** with `chronicles`, exactly as DATA_MODEL §12.2 describes:
   - meetable carded characters only, in story order of their first introduction
   - highlights carry `groveId`, `teaser` and `retired`
   - portrait and leitmotif assets are added to the pack's `assets`
   - the region pack rebuilds when a character, a highlight or an introducing fragment changes

   Grove packs drop `cardLine`.
6. **Compatibility (plan must answer).** Phones in the field parse region schema 2 and grove links that include `cardLine`. Propose the order so that no installed app breaks on sync: for example, make the device zod accept schema 2 or 3 and treat `cardLine` as optional before the server emits the new shapes. Name which part Lane B must ship first, if any.
7. **Admin.**
   - Character form:
     - a "Has a Chronicles card" toggle
     - "Back story" relabeled **"Card description"**, with a 240-character counter
     - leitmotif upload (`music_moment`, under the short-cue loudness rules) and its one-line description
     - **three highlight slots**: pick a fragment the character appears in, and give it a title
   - Remove the card line field from a fragment's character links.
   - Apply the M3h save-twice pattern.
8. **Analytics.** Add the `chronicles_card_revealed` and `chronicles_highlight_played` event schemas (CHRONICLES_SPEC §10) to the shared event list and the ingest allowlist.
9. **Seed.** Mark the seed characters as carded, and give them highlights and a leitmotif from the M7 test kit, so CI covers the whole path.

## Out of scope

The phone's Chronicles screen (Lane B, M8-B) and anything on staging. After merge, Jordan pushes the migration and deploys the functions.

## Tests

- **pgTAP:** the table, RLS, grants, the RPCs and every new checklist code.
- **Pack integration:** region `chronicles` output (meetable filter, order, retired and unpublished highlights, rebuild triggers).
- **Shared zod:** schema 2 and 3 compatibility.
- **Admin e2e:** the character form saves once, including highlight slots.

## Plan contents

For each scope item, give:
- the approach
- the files to change
- risks and open questions for Claude

Include the compatibility order from item 6. Then STOP.

## Hard stops

No db reset or `db:setup-local` without asking Jordan (even locally), no `db push`, no staging, no keys, no force-push, no reset --hard.
