/**
 * Leitmotif / moment replay on the moment bus.
 * Always decodes via loadAtContextRate (C1 — never engine.load alone).
 * Stubs cleanly when asset, URI, or engine is missing.
 */
import {
  loadAtContextRate,
  type CommandApplyDeps,
} from "../audio/director/applyDirectorCommands";
import type { ExploringRuntime } from "../session/ExploringRuntime";

export async function playChroniclesMoment(input: {
  runtime: ExploringRuntime | null | undefined;
  sha: string | null | undefined;
  resolveUri: (sha: string) => string | null;
  /** When true (story narrating), no-op. */
  audioBlocked: boolean;
  /** Test seam — defaults to loadAtContextRate (never bare engine.load). */
  loadBuffer?: typeof loadAtContextRate;
}): Promise<"played" | "blocked" | "stubbed"> {
  if (input.audioBlocked) return "blocked";
  const sha = input.sha?.trim();
  if (!sha) return "stubbed";
  const uri = input.resolveUri(sha);
  if (!uri) return "stubbed";
  const engine = input.runtime?.getEngine?.();
  if (!engine?.load || !engine.playOneShot) return "stubbed";

  // ExploringEngine widens onRemoteCommand; loadAtContextRate only needs load + sample rate.
  const deps = {
    engine,
    resolveUri: input.resolveUri,
  } as CommandApplyDeps;
  const load = input.loadBuffer ?? loadAtContextRate;

  try {
    const { handle } = await load(deps, sha, uri, { role: "other" });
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
