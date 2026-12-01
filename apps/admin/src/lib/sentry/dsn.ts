/** Empty-safe DSN helpers. Never log the value. */

export type EnvBag = Record<string, string | undefined>;

export function trimDsn(raw: string | undefined | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Server / edge: `SENTRY_DSN` (literal process.env read for Next inlining). */
export function serverSentryDsn(
  env: EnvBag = { SENTRY_DSN: process.env.SENTRY_DSN },
): string | undefined {
  return trimDsn(env.SENTRY_DSN);
}

/**
 * Browser: `NEXT_PUBLIC_SENTRY_DSN`.
 * Default must name the literal key so Next.js inlines it into the client bundle (F1).
 */
export function clientSentryDsn(
  env: EnvBag = {
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
  },
): string | undefined {
  return trimDsn(env.NEXT_PUBLIC_SENTRY_DSN);
}

export function shouldInitSentry(dsn: string | undefined): boolean {
  return Boolean(dsn);
}
