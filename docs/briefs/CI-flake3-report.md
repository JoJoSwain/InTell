# CI flake 3 — pack storage "Object not found" (read-only)

**Date:** 2026-12-01  
**Agent:** Lane A - Secondary  
**Scope:** `db` → `pnpm test:integration`  
**Method:** workflow + `tools/pack-integration` + edge `packPersist` / `purgeReconcile` / `storage`; `gh run view --log-failed` / `--attempt 1` since ~2026-11-16. No commits, branch switches, or pushes. No secrets.

---

## Exact test / step

| | |
|---|---|
| **Job step** | `Run pnpm test:integration` |
| **File** | `tools/pack-integration/src/packs.integration.test.ts` |
| **Case** | `M3a pack integration > asset URLs resolve for pack assets` (~L465) |
| **Assertion** | `anon.storage.from("public-media").download(\`${prefix}/${sha}.${ext}\`)` → `error` must be null |
| **Example (PR #65)** | Run [`46564341556`](https://github.com/JoJoSwain/InTell/actions/runs/46564341556) **attempt 2**: `a/19e0f52b6d069f34f65786e6896cc6415f25173b79964c4cc8cacf63c7d49c28.m4a` (`stem_m7_foundation` in `supabase/seed-media.json`) |
| **Sister case** | `portrait images are public in storage after publish reconcile` (~L776) — same download pattern for `i/{sha}.png`; often **passes on the same run** after later rebuilds |

The test only samples `parsed.assets.slice(0, 8)` from the **live grove pack** JSON. It does **not** fail the suite setup; `beforeAll` only requires seed release `published` + **manifest** readable.

---

## Frequency (~2 weeks)

Confirmed **"Object not found"** on this assertion (and once also on a portrait path in the same failure):

| Run | When | Branch / title | Notes |
|---|---|---|---|
| `44867841356` | 2026-11-21 | m3d-releases | failure; `a/430feddb….wav` |
| `44993699121` | 2026-11-22 | m3h-form-save-twice | failure; `a/3576ba8f….wav`; **Rate exceeded** earlier |
| `46073619793` **att 1** | 2026-11-27 | b/m6-r1-runtime | re-run → success; audio **and** `i/aaa…png` |
| `46319077063` | 2026-11-29 | master (M7-A1 merge) | failure; `a/0cf4c849….m4a`; **Rate exceeded** earlier |
| `46552017278` **att 1** | 2026-12-01 | b/m7-b1 | re-run → success; `a/0cf4c849….m4a` |
| `46564341556` **att 2** | 2026-12-01 | a/ci-harden (#65) | after GHCR; `a/19e0f52b….m4a` (M7 stem) |

**About 6 hits in ~2 weeks** among failed runs + attempt-1 of re-runs (under-count possible: greens that never re-ran hide attempt-1 flakes). Still happens **with GHCR** — not the ECR Rate/Data flake.

Same-run pattern on #65 att2: demo pack JSON validates → **asset URLs fail** → later cases including portraits / no-op rebuild **pass** (rebuilds re-run `copyPackAssets` and heal).

---

## Likely cause

Not content-address collision (unique sha paths). Not “GHCR didn’t help.” Primary mechanism:

### 1. `copyPackAssets` **swallows** copy failures (main bug)

```40:70:supabase/functions/_shared/packPersist.ts
async function copyPackAssets(...) {
  ...
      try {
        await copyStagingToPublic(client, sha, audio.ext as string);
      } catch (e) {
        console.error(`copy audio ${sha}: ${e}`);
      }
```

Same for images. Pack build / go-live still **succeeds**; the live manifest lists the sha; `public-media/a|i/{sha}.{ext}` may be missing. Transient staging miss, storage blip, or copy-before-upload then looks exactly like this flake.

### 2. Setup only proves **manifest** presence, not assets

`waitForPublishedSeed` / `livePackReadable` download the grove **manifest** only. If packs were built while staging was empty or a copy failed, setup returns green and the second test fails. `beforeAll` re-runs `seed-media-upload` (staging heal) but **does not** force a rebuild/copy when manifests already read OK.

### 3. CI ordering makes early builds fragile

`db:setup-local` resets DB (seed enqueues `rebuild_pack`) then uploads staging; **then** CI starts `functions serve`. Jobs usually drain after staging is filled — but any failed/partial copy is sticky until a later `build-pack` noop path re-copies. Cron `run-jobs` + `purge_asset` / `reconcilePublicMedia` can also race with rebuilds; purge keep-set is live `asset_hashes`, so a listed-but-never-copied sha is not “deleted by purge” — it was **never uploaded**. (Purge can still delete orphans; the observed miss is “listed but absent.”)

### 4. Why re-run / later tests pass

No-op rebuild explicitly re-calls `copyPackAssets` to heal missing public objects (`packPersist.ts` comment ~L97–99). Later suite cases invoke `build-pack` / `drainJobs`, so portraits often pass after the early failure. A full job re-run reshuffles timing → often green.

### 5. Secondary contributors

- Registry **Rate exceeded** (pre-GHCR) → sick Storage → more swallowed copy errors (co-occurred on some older hits).
- Vitest runs other files in parallel with packs’ `beforeAll`; less likely the direct cause than swallowed copies + manifest-only readiness.
- Sampling first 8 assets makes the failure appear on whichever sha is early in the pack list (wav / m4a / stem vary by seed era).

---

## Proposed fixes (do not implement here)

| Fix | Pros | Cons |
|---|---|---|
| **A. Fail the build if `copyPackAssets` fails** (rethrow; or retry N times then fail the job) | Stops silent “published but empty” packs; surfaces real storage bugs | Stricter CI; need clear errors when staging truly missing |
| **B. In `waitForPublishedSeed` / beforeAll: assert public objects for live pack asset shas** (or force a rebuild after `seed-media-upload` and verify `download` for each sha / first N) | Catches the gap the flake hits; heals via noop copy before tests | Slightly longer setup; more Storage traffic |
| **C. After `seed-media-upload` in CI setup, explicitly `build-pack` + drain once** before integration | Aligns staging → public before any test | Overlaps B; depends on functions already up |
| **D. Soften the test only** (retry download, or skip if staging exists) | Fewer red PRs | **Masks** production copy bugs; not recommended alone |
| **E. Serialize integration files** (`fileParallelism: false`) | Removes cross-file races | Longer CI; doesn’t fix swallowed copy |

**Recommendation:** **A + B** (fail closed on copy; prove public assets in setup). Optional **C** as a belt-and-suspenders in the workflow after functions are ready. Do not rely on re-run.

---

## Follow-up (PR #68 review)

**Must-fix:** On the new-build path, `copyPackAssets` ran *after* manifest upload, `pack_builds` insert (possibly `live`), and demoting the prior live row — so a failed copy could leave a live pack with missing assets and the old pack already demoted.

**Fix:** Copy staging → public **before** writing the manifest / inserting or demoting `pack_builds` (noop heal path unchanged). Integration test: remove a staging object, force a rebuild, expect `pack asset copy failed`, no newer `pack_builds` row, and the previous live row still live.

---

## Related

- Prior notes: `docs/briefs/CI-flakes-report.md`, M3h / M6-R1 “pack-storage” re-triggers.
- Distinct from scheduled-release drain flake and ECR/GHCR pull flake (CI-HARDEN).
- Implementation: PR [#68](https://github.com/JoJoSwain/InTell/pull/68).
