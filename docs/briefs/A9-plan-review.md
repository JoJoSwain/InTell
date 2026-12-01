# A9 plan review (Claude, architect) — PR #63 @ acc72ab

**Verdict: approved with the changes below.** Proceed to implementation on `a/a9-sentry` (same PR; retitle it "A9: Sentry scrubbing").

## Answers to §7 gaps

1. **Sentry `user`:** leave it empty, always. Never call `Sentry.setUser`. The scrubber drops `user.email`, `user.ip_address` and `user.username`; keep `user.id` out too.
2. **`code` keys:** parent-scoped as proposed, plus the `/f/{code}` path rule everywhere strings appear. Accepted.
3. **Edge functions:** defer, as proposed. `safeLog` / `deviceRef` stay as they are.
4. **`tracesSampleRate`:** `0`. Accepted.
5. **SDK:** pin the current `@sentry/nextjs` v10 release. **Jordan's prompt that carries this review is his OK to add `@sentry/nextjs` (and only that package and its own dependency tree).** Report the exact version and the lockfile delta size.
6. **Mobile:** the scrubber must not import Node APIs (no `node:*`, no `Buffer`, no `process`). Add a test that imports it in isolation.
7. **`origin`:** drop every `origin` value in extras, contexts, breadcrumb data and tags. Accepted (the Embark origin is the main risk).

## Required changes

R1. **IP address and IP-derived location.** Sentry stores the client IP and infers geo from it on the server, even with `sendDefaultPii: false`. In the scrubber: drop `user.ip_address`, `contexts.geo` and `user.geo`. In `beforeSend` set `event.user = undefined`. In §6 of the docs, add Jordan's setup step: **turn on "Prevent Storing of IP Addresses"** (Sentry project → Security & Privacy) and turn on server-side data scrubbing defaults.

R2. **Client-side DSN.** Browser code can't read `SENTRY_DSN`. Use `NEXT_PUBLIC_SENTRY_DSN` for the client config and `SENTRY_DSN` for server/edge, both empty-safe, both documented in `.env.example` with no values. Jordan sets both in Vercel to the same DSN.

R3. **More places strings hide.** Run the string rules (coords, `/f/{code}`, emails, query strings) over: `exception.values[].value`, `message`, `transaction`, `request.url`, breadcrumb `message` and `data.url` / `data.to` / `data.from` (fetch and navigation breadcrumbs). Drop stack frame `vars` and `pre_context` / `context_line` / `post_context`.

R4. **Lat/lng regex.** Also catch a lone decimal-degree number with 4+ decimals when it sits next to `lat`, `lng`, `latitude` or `longitude` in a string (e.g. `"lat=39.73915"`). Add fixtures for `"39.73915,-104.9847"`, `"39.73915, -104.9847"` and `"lat=39.73915&lng=-104.9847"`. Version numbers like `1.2.3` and short decimals like `0.5` must survive.

R5. **Fail closed.** If the scrubber throws, `beforeSend` returns `null` (drop the event) and `beforeBreadcrumb` returns `null`. Test it.

R6. **No Sentry config side effects without a DSN.** `withSentryConfig` must not need `SENTRY_AUTH_TOKEN`, must not upload source maps, and must not add a tunnel route. Disable telemetry (`telemetry: false`). The test that the build works with no DSN stays.

## Notes (no change needed)

- The "Surviving fields" list is good. Keep a fixture proving a normal error (`TypeError: x is undefined`, file/function/line) passes through unchanged apart from the rules.
- Keep the Monitoring section short and in TECH_SPEC.

## Next stop

Implement, run lint/typecheck/test on touched packages, CI green, then **stop and report** (PR, head sha, CI, version pinned, lockfile delta, test counts). Do not merge. No DSN anywhere. Never edit `apps/mobile`.
