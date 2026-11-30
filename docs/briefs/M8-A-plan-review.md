# M8-A plan review (Claude, 2026-11-30)

**Verdict:** approved with the answers and corrections below. Implement on `a/m8-a` (PR #60 becomes the implementation PR).

**Checkpoint:** after the shared device-parser widen, the migration, the RPCs and the snapshot projection (plan items 1–3, plus the device widen from the compatibility section), STOP and report for review before the pack builders, the checklist, admin, analytics and seed.

## Corrections (must fix)

- **C1. Retired highlights stay in the region pack.** The plan's Tests section says retired highlights are omitted. Per CHRONICLES_SPEC §7 and DATA_MODEL §12.2, a highlight whose fragment is **retired** stays in `chronicles` with `retired: true`, because a listener who heard it can still replay it. Only highlights whose fragment is neither published nor retired (draft or unpublished) are left out. Test both cases.
- **C2. More region rebuild triggers.** The region pack copies each highlight's `teaser`, its `groveId` and its retired state. So a release that touches a **highlighted** fragment (teaser change, retire, unpublish) must also rebuild its region pack, as must a release that changes an introducing fragment's `introduces` link or status, since that changes who is meetable. Cover these in `fn_publish_commit` and in the pack-integration tests.

## Answers

1. **Compatibility order:** confirmed. Widen the shared device parsers (region `schema` 2 or 3 with `chronicles` optional; `cardLine` optional on device grove links) in an early commit of this PR, before the builders flip. Context: there are no public installs yet, only Jordan's test builds. So the practical rule is that nothing schema-3 is published to staging until a Lane B build containing the widened parsers is on Jordan's phone. Note this in the implementation report's "Staging" section.
2. **Highlight RPC:** keep the plan's default. Allow any existing fragment at write time, so drafts stay editable. The admin dropdown lists only fragments linked to the character, and `HIGHLIGHT_NOT_FEATURED` enforces membership at publish.
3. **Historical snapshots:** keep the plan's default. A missing `hasCard` means false and missing highlights mean `[]`, until the character is re-released.
4. **Leitmotif of the wrong kind:** refuse it on save in the admin (picker filtered to `music_moment`), and add a publish **error** `LEITMOTIF_WRONG_KIND`. Add that code to the DATA_MODEL §11 table in this PR, so the docs stay the source of truth.
5. **Seed:** reuse the M7 kit's existing `music_moment` motif. No new asset.
6. **Highlights:** part of the character snapshot only, with no new release entity. Add admin copy near the slots: "Highlights update when this character is included in a release."

## Also

- **240-character count.** Count Unicode code points the same way in Postgres (`char_length`) and in the admin counter (`[...text].length`, not `.length`), so emoji or accented text can't pass one check and fail the other.
- **`NOT_MEETABLE`.** An introducing fragment that is published, or published in the same release, counts. A retired one does not.
- **Writer access.** The new `characters` columns are writer-writable; status stays guarded as today.
- Keep explicit service_role grants on `character_highlights` (M3g), with RLS like `characters`.
- Hard stops are unchanged: no db reset or `db:setup-local` without asking Jordan, no `db push`, no staging, no keys, no force-push. Ask before any new dependency.
