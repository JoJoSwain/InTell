"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { sanitizeNext } from "@/lib/auth-redirect";
import type { ServerActionResult } from "@/lib/server-action-result";

type ServerAction = (formData: FormData) => Promise<ServerActionResult>;

const PendingContext = createContext(false);
const MountedContext = createContext(false);

/**
 * Survives remounts within the same document. `startTransition(async …)` can
 * finish more than once (React concurrent retry / overlapping submits) and was
 * calling `location.assign` twice with the same href — aborting a later
 * navigation (H3b / M3c Print marker ERR_ABORTED).
 */
let hardNavLocked = false;

/** @internal test helper — reset between unit tests. */
export function resetHardNavLockForTests(): void {
  hardNavLocked = false;
}

/** @internal test helper — assign at most once until reset. */
export function assignHardNavOnce(
  href: string,
  assign: (url: string) => void = (url) => {
    window.location.assign(url);
  },
): boolean {
  if (hardNavLocked) return false;
  hardNavLocked = true;
  assign(href);
  return true;
}

/** True while a ServerActionForm submit is in flight. */
export function useServerActionPending(): boolean {
  return useContext(PendingContext);
}

/**
 * Admin text-editing forms: submit via onSubmit + startTransition (no `action`
 * prop), show errors, disable submit while pending, then hard-navigate to the
 * href the server action returns. Avoids React 19's automatic form reset racing
 * a same-URL soft redirect (M3e/M3h doubling).
 *
 * Submit stays disabled until mount so a soft-nav remount cannot native-GET
 * the form before `onSubmit` is attached.
 *
 * Navigates exactly once per document load (H3b).
 */
export function ServerActionForm({
  action,
  className,
  children,
  formKey,
}: {
  action: ServerAction;
  className?: string;
  children: ReactNode;
  /** Optional remount key after navigation (e.g. journey passages). */
  formKey?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!mounted || pending || inFlightRef.current || hardNavLocked) return;
    inFlightRef.current = true;
    const form = event.currentTarget;
    const formData = new FormData(form);
    setError(null);
    // Do not pass an async function to startTransition — React cannot track it
    // and overlapping completions were assigning twice (H3b).
    startTransition(() => {
      void (async () => {
        try {
          const result = await action(formData);
          if (result && result.ok === false) {
            inFlightRef.current = false;
            setError(result.error || "Save failed");
            return;
          }
          if (!result?.ok || !result.href) {
            inFlightRef.current = false;
            setError("Save succeeded without a redirect href");
            return;
          }
          const href = sanitizeNext(result.href, "/");
          if (!assignHardNavOnce(href)) {
            // Another completion already navigated; leave the page alone.
            return;
          }
        } catch (err) {
          inFlightRef.current = false;
          const message =
            err instanceof Error
              ? err.message || "Save failed"
              : typeof err === "string"
                ? err
                : "Save failed";
          setError(message);
        }
      })();
    });
  }

  return (
    <MountedContext.Provider value={mounted}>
      <PendingContext.Provider value={pending}>
        {/* method/action guard: without JS, avoid a GET that dumps fields into the URL */}
        <form
          key={formKey}
          method="post"
          action="#"
          className={className}
          onSubmit={onSubmit}
        >
          {children}
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      </PendingContext.Provider>
    </MountedContext.Provider>
  );
}

export function ServerActionSubmit({
  children,
  pendingLabel = "Saving…",
  "aria-label": ariaLabel,
  className,
  variant,
  size,
}: {
  children: ReactNode;
  pendingLabel?: string;
  "aria-label"?: string;
  className?: string;
  variant?:
    | "default"
    | "destructive"
    | "outline"
    | "secondary"
    | "ghost"
    | "link";
  size?: "default" | "sm" | "lg" | "icon";
}) {
  const pending = useServerActionPending();
  const mounted = useContext(MountedContext);
  const label = typeof children === "string" ? children : undefined;
  const disabled = !mounted || pending;
  return (
    <Button
      type="submit"
      disabled={disabled}
      aria-label={ariaLabel ?? label}
      className={className}
      variant={variant}
      size={size}
    >
      {pending ? pendingLabel : children}
    </Button>
  );
}
