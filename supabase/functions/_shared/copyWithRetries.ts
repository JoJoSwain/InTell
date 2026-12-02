/**
 * Retry a single staging→public copy a few times, then fail closed.
 * No Deno / Supabase imports — safe under Node/vitest.
 */

export type CopyRetryDetail = {
  sha: string;
  ext: string;
  kind: "audio" | "image";
};

export type CopyRetryOptions = {
  attempts?: number;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const DEFAULT_ATTEMPTS = 3;
const DEFAULT_DELAY_MS = 200;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function formatCopyFailure(
  detail: CopyRetryDetail,
  err: unknown,
  attempts: number,
): string {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    `pack asset copy failed after ${attempts} attempt(s):` +
    ` kind=${detail.kind} sha=${detail.sha} ext=${detail.ext}: ${msg}`
  );
}

/**
 * Run `copyOnce` up to `attempts` times with short backoff between failures.
 * Throws a clear Error if every attempt fails.
 */
export async function copyWithRetries(
  copyOnce: () => Promise<void>,
  detail: CopyRetryDetail,
  opts: CopyRetryOptions = {},
): Promise<void> {
  const attempts = opts.attempts ?? DEFAULT_ATTEMPTS;
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const sleep = opts.sleep ?? defaultSleep;
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      await copyOnce();
      return;
    } catch (e) {
      lastErr = e;
      if (i < attempts) {
        await sleep(delayMs * i);
      }
    }
  }
  throw new Error(formatCopyFailure(detail, lastErr, attempts));
}
