import type { BrowserOptions, NodeOptions } from "@sentry/nextjs";
import { sentryBeforeBreadcrumb, sentryBeforeSend } from "./hooks";

/** Shared Sentry.init options (errors only; no replay/tracing). */
export function sentryInitOptions(dsn: string): BrowserOptions & NodeOptions {
  return {
    dsn,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    beforeSend: sentryBeforeSend,
    beforeBreadcrumb: sentryBeforeBreadcrumb,
  };
}

/**
 * withSentryConfig build options: no auth token, no source-map upload,
 * no tunnel, telemetry off (R6).
 */
export const sentryBuildOptions = {
  silent: true,
  telemetry: false,
  sourcemaps: { disable: true as const },
} as const;
