import { scrubBreadcrumb, scrubEvent } from "@intell/shared";
import type { Breadcrumb, ErrorEvent, EventHint } from "@sentry/nextjs";

/**
 * Fail-closed: any scrubber throw drops the event (R5).
 * Always clears `user` (R1 / gap 1).
 */
export function sentryBeforeSend(
  event: ErrorEvent,
  // EventHint kept for Sentry's beforeSend signature.
  hint?: EventHint,
): ErrorEvent | null {
  void hint;
  try {
    const scrubbed = scrubEvent(event as unknown as Record<string, unknown>);
    if (!scrubbed) return null;
    const out = scrubbed as unknown as ErrorEvent;
    out.user = undefined;
    return out;
  } catch {
    return null;
  }
}

/** Fail-closed: scrubber throw → drop breadcrumb (R5). */
export function sentryBeforeBreadcrumb(
  breadcrumb: Breadcrumb,
  hint?: EventHint,
): Breadcrumb | null {
  void hint;
  try {
    const scrubbed = scrubBreadcrumb(
      breadcrumb as unknown as Record<string, unknown>,
    );
    if (!scrubbed) return null;
    return scrubbed as Breadcrumb;
  } catch {
    return null;
  }
}
