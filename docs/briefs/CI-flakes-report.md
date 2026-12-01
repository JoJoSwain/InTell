# CI flakes report — Lane A Secondary (read-only)

**Date:** 2026-12-01  
**Scope:** `db` job in `.github/workflows/ci.yml`  
**Method:** workflow + test source; `gh run list` / `gh run view --log-failed` / attempt logs for runs since ~2026-11-16. No commits, no branch changes, no pushes. No secrets in this file.

---

## 1. Pack scheduled-release flake

### Exact test / step

| | |
|---|---|
| **Job step** | `Run pnpm test:integration` |
| **File** | `tools/pack-integration/src/packs.integration.test.ts` |
| **Case** | `M3a pack integration > scheduled release succeeds via fn_enqueue_due_releases and publish_release job` (~L1220) |
| **Assertion** | after `drainJobs()`, `releases.status` is `"published"`; flake sees `"publishing"` |
| **Related (not the flake)** | pgTAP `supabase/tests/052_scheduled_release.test.sql` only checks enqueue → `publishing` (no job drain / go-live) |

### Frequency (~2 weeks)

| Observation | Detail |
|---|---|
| **Confirmed** | **1** clear hit: PR **#63** run [`46531921607`](https://github.com/JoJoSwain/InTell/actions/runs/46531921607) **attempt 1** failed with `expected 'publishing' to be 'published'`; **attempt 2** (job re-run) passed. Documented in `docs/briefs/A9-review.md` and Lane A Primary’s A9 STOP. |
| **Final-status failures** | **0** among 59 `conclusion=failure` CI runs since 2026-11-16 (re-run turns the run green, so it drops out of failure lists). |
| **Other attempt>1 runs** | F1 / M6 re-runs failed on storage “Object not found” or other pack cases — not this assertion. |

So: rare but real; one proven CI re-run recovery on #63. Under-counted if agents re-run without noting the assertion.

### Likely cause (not clock / `publish_at`)

The test sets `publish_at` to `Date.now() - 60_000` (safely in the past). Clock skew is unlikely.

More plausible: **job-queue drain race / incomplete drain**, especially with **minute cron** also calling `run-jobs`:

1. `fn_enqueue_due_releases` inserts `publish_release` and sets status `publishing`.
2. `drainJobs()` (`packs.integration.test.ts` ~L84) loops while `jobs.status ∈ {queued, running}`, then `POST run-jobs`.
3. `run-jobs` (`supabase/functions/run-jobs/index.ts`) selects a **batch once**; a `publish_release` run invokes `publish`, which enqueues `rebuild_pack` jobs **after** that select — those rebuilds need a **later** `run-jobs` call. Go-live (`fn_release_go_live`) only flips `published` when no `rebuild_pack` for that release is `queued|running|failed`.
4. On job failure, `run-jobs` requeues with **`run_after` backoff** (`2^attempts` minutes, min 2). Those rows stay `status=queued`, so `drainJobs` keeps calling `run-jobs`, but **`run-jobs` skips them** until `run_after`. After **25** empty rounds it exits while the release is still `publishing`. That matches the flake timing (~**1604 ms** for the failing case — many fast no-op invokes, not a full multi-pack publish).
5. Shared suite state: `describe.sequential`, mutates demo grove / seed assets; leftover deferred jobs from earlier cases can add noise. Concurrent `cron` `run-jobs-every-minute` (Vault → same edge URL) can claim the same queue.

**Not** the primary story: pure ordering of Vitest files (suite is sequential); freezing the system clock alone.

### Proposed fixes (do not implement here)

| Fix | Pros | Cons |
|---|---|---|
| **A. Harden `drainJobs`** — wait until target release is `published`/`failed`, or until no blocking `rebuild_pack` for that id; honor `run_after` (sleep / fail with `last_error`); raise rounds or add a wall-clock timeout with a clear message | Fixes the assertion directly; low infra cost | Slightly longer red paths; must not hide real publish bugs |
| **B. Disable / pause cron `run-jobs` during integration** (or point Vault URL at a no-op in CI) | Removes dual-drainer races | Diverges CI from prod scheduling; need a careful setup hook |
| **C. On transient job failure in tests, zero `run_after` or skip backoff when `CI=true`** | Makes drain deterministic | Masks production backoff behaviour in CI |
| **D. Re-assert with a short poll** only | Cheap | Band-aid; still flakes if jobs are deferred minutes |

**Recommendation:** A (and optionally B). Freezing the clock does not address this failure mode.

---

## 2. Docker / registry pull failures on Supabase start

### Exact step / images

| | |
|---|---|
| **Workflow** | `.github/workflows/ci.yml` → `db` → `pnpm exec supabase start` (~L81); later `supabase test db` also pulls `pg_prove` |
| **Registry** | **`public.ecr.aws/supabase/...`** (confirmed on green run 46531921607) |
| **Images (typical start)** | `postgres`, `kong`, `gotrue`, `mailpit`, `postgrest`, `realtime`, `storage-api`, `studio`, `edge-runtime`, `postgres-meta`, `logflare`, `vector`, (+ `pg_prove` for pgTAP) |
| **Caching / login today** | **None.** Workflow caches **pnpm** only. No `docker login`, no ECR Public OIDC, no `actions/cache` for images, no `SUPABASE_INTERNAL_IMAGE_REGISTRY`. |

### Frequency (~2 weeks) — important nuance on the cited string

| Signal | Count / notes |
|---|---|
| **`Data limit exceeded`** in `--log-failed` of 59 `failure` runs since 2026-11-16 | **0** |
| **`error from registry: Rate exceeded`** in those failure logs | **24 / 59** (~40% of failed runs show at least one Rate exceeded while pulling) |
| **Hard fail at start** | At least **`44959242835`** (2026-11-21, m3g): repeated Rate exceeded, then `failed to start docker container "supabase_db_Replaceplace"` (networking) → exit 1 |
| **Cited run `46506410498` (#59 / M7-B1)** | **Not** a registry-limit failure. `supabase start` **succeeded**; job failed later on `pnpm test:integration` (embark **404**, seed release stuck `publishing`). Wrong example id for this flake class. |

**Interpretation:** Anonymous pulls from **ECR Public** on GitHub-hosted runners are quota/rate limited **per runner IP** (shared pool). Industry reports use both **`Rate exceeded`** and **`Data limit exceeded`** for that class of failure; this repo’s last ~2 weeks of failed-run logs show **Rate exceeded** repeatedly. **`Data limit exceeded`** is the same mitigation family (authenticate, mirror, or cache) even though it did not appear in this window’s failure logs.

### Likely cause

1. Supabase CLI pulls ~12+ large images from **`public.ecr.aws`** with **no auth**.
2. GitHub `ubuntu-latest` IPs share ECR Public’s **anonymous** bandwidth/rate caps with the rest of Actions.
3. No image cache between jobs/runs → every `db` job re-pulls (cold VM).
4. Rate errors often **don’t** stop start (retry/partial success) but leave a **sick stack** that later fails integration (seed stuck `publishing`, storage 404s, embark 404) — which matches many “Rate exceeded” lines followed by unrelated test failures.

### Proposed fixes (do not implement here)

| Fix | Pros | Cons |
|---|---|---|
| **1. `SUPABASE_INTERNAL_IMAGE_REGISTRY=ghcr.io`** (or documented Supabase GHCR mirrors) on the `db` job | Avoids ECR Public anonymous caps; other projects already do this; one env line | Must confirm every pinned tag exists on GHCR for CLI `3.2.0` |
| **2. OIDC login to ECR Public** (`configure-aws-credentials` + `amazon-ecr-login` registry-type `public`) — Jordan adds AWS role / GitHub secrets as needed | Authenticated quota (~5 TB/mo class) | Needs AWS account + IAM; workflow `id-token: write`; ops overhead |
| **3. Cache images** (`actions/cache` + `docker save/load`, or a pre-pull action keyed by CLI version / image digests) | Cuts pull volume after first warm cache | Cache size/time; still need a first successful pull; cache misses on tag bumps |
| **4. `supabase start -x` exclude unused services** (studio, logflare, vector, … if CI doesn’t need them) | Fewer pulls, faster start | Must verify nothing in pgTAP/integration/Playwright needs excluded services; CLI flag support varies |
| **5. Retry wrapper around `supabase start`** with backoff | Softens transient Rate exceeded | Doesn’t help sustained Data limit; can hide real breakage |

**Recommendation:** prefer **1** (GHCR) or **2** (ECR login) as the durable fix; add **3** and/or **4** for speed. Do not rely on re-run alone.

---

## Cross-cutting notes

- `db` concurrency group cancels in-progress runs on the same PR (good for port races); it does **not** fix registry quota or job-drain flakes.
- Several failures that *look* like product bugs (seed `publishing`, storage Object not found) **co-occur** with registry Rate exceeded earlier in the same log — treat stack bootstrap health as a first suspect before deep product debugging.
- Re-runs that end `success` hide attempt-1 flakes from `gh run list --status failure`; check `run_attempt` / `--attempt 1 --log-failed` when tracking recurrence.

---

## Suggested next actions (for Claude / Jordan — not done)

1. Land a small **drainJobs** hardening PR (flake §1).
2. Decide GHCR vs ECR OIDC for Supabase images; Jordan supplies any cloud secrets/roles.
3. Optionally exclude unused Supabase services in CI once verified safe.
