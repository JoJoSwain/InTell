/** Empty-safe DSN helpers. Never log the value. */

export type EnvBag = Record<string, string | undefined>;

export function trimDsn(raw: string | undefined | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** Server / edge: `SENTRY_DSN`. */
export function serverSentryDsn(env: EnvBag = process.env): string | undefined {
  return trimDsn(env.SENTRY_DSN);
}

/** Browser: `NEXT_PUBLIC_SENTRY_DSN`. */
export function clientSentryDsn(env: EnvBag = process.env): string | undefined {
  return trimDsn(env.NEXT_PUBLIC_SENTRY_DSN);
}

export function shouldInitSentry(dsn: string | undefined): boolean {
  return Boolean(dsn);
}
