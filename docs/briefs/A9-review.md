# A9 implementation review (Claude, architect) — PR #63 @ fd97976

**Verdict: two must-fix items, then ready to merge.** Everything else matches the plan and review: empty-safe init, fail-closed hooks, `user` cleared, `contexts.geo` dropped, no replay, no tracing, no token or upload, telemetry off. Good work.

## Must fix

F1. **The browser DSN is never read.** Next.js only inlines `NEXT_PUBLIC_*` variables where the code literally says `process.env.NEXT_PUBLIC_SENTRY_DSN`. `clientSentryDsn(env = process.env)` reads `env.NEXT_PUBLIC_SENTRY_DSN` dynamically, so in the browser `process.env` is empty and client Sentry never starts (it fails safe, but client errors would never be reported). Fix: in `dsn.ts`, read the literal:
```ts
export function clientSentryDsn(
  env: EnvBag = { NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN },
): string | undefined { return trimDsn(env.NEXT_PUBLIC_SENTRY_DSN); }
```
Do the same for `serverSentryDsn` (`{ SENTRY_DSN: process.env.SENTRY_DSN }`) for consistency. Keep the existing tests; add one that the default argument object names the literal key.

F2. **Longitude-first pairs and more coordinate keys.**
- `LAT_LNG_PAIR` requires the first number to have 1–2 integer digits, so a GeoJSON / Mapbox / turf `lng,lat` string like `"-104.9847,39.73915"` or `"[-104.9847,39.73915]"` survives. Allow 1–3 integer digits for both numbers. Add both as fixtures.
- Numeric arrays under unlisted keys survive (e.g. `extra.route: [[-104.98, 39.73]]`). Add to `COORD_KEYS`: `location`, `position`, `center`, `bbox`, `geometry`, `coordinates`, `polyline`, `route`, `destination`, `h3`, `h3_index`, `h3index`, `cell`. (H3 cells encode location; this matters when the phone reuses the scrubber.) Add a fixture for a nested `route` array and an `h3` value.
- Normal fields must still survive (keep the existing survival fixtures green).

## Notes (no change needed)

- The query-string stripping in `scrubString` is broad (any string with `?` and `/` or `=` loses everything after `?`). That's acceptable: it errs on dropping.
- The `db` job flake you saw (pack scheduled-release) is worth a one-line entry in your report so we can track it if it recurs. Don't fix it in this PR.

## Next stop

Fix F1 and F2, run the shared and admin tests, push, CI green, then **stop and report** (head sha, CI, test counts). Do not merge.
