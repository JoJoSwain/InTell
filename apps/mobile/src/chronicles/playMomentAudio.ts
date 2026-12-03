/**
 * Leitmotif / moment replay on the moment bus via the exploring engine.
 * Stubs cleanly when asset, URI, or engine is missing.
 */
import type { ExploringRuntime } from "../session/ExploringRuntime";

export async function playChroniclesMoment(input: {
  runtime: ExploringRuntime | null | undefined;
  sha: string | null | undefined;
  resolveUri: (sha: string) => string | null;
  /** When true (story narrating), no-op. */
  audioBlocked: boolean;
}): Promise<"played" | "blocked" | "stubbed"> {
  if (input.audioBlocked) return "blocked";
  const sha = input.sha?.trim();
  if (!sha) return "stubbed";
  const uri = input.resolveUri(sha);
  if (!uri) return "stubbed";
  const engine = input.runtime?.getEngine?.();
  if (!engine?.load || !engine.playOneShot) return "stubbed";
  try {
    const handle = await engine.load(sha, uri);
    engine.playOneShot(handle, {
      bus: "moment",
      gainDb: 0,
      pan: 0,
      rate: 1,
    });
    return "played";
  } catch {
    return "stubbed";
  }
}
