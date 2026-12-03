/**
 * ADR 0015 historyAssets fetch — never merges into installer assets[].
 */
import { HISTORY_PREFETCH_SOFT_CAP_BYTES } from "@intell/shared";
import * as Network from "expo-network";
import { assetObjectPath, publicMediaUrl } from "../api/mediaUrl";
import type { SqlDriver } from "../db/driver";
import {
  getAsset,
  getKv,
  listAssets,
  listCompletions,
  listPacks,
  setKv,
  upsertAsset,
} from "../db/repos";
import { diskFileStore } from "../files/disk";
import { expoDigester } from "../files/sha";
import {
  decideDownload,
  transportFromNetworkType,
  type Transport,
} from "../packs/policy";
import { parseInstalledPacks } from "./buildModel";
import {
  unlockedHistoryBytesForGrove,
  type HistoryFetchState,
} from "./priorTellings";
import { dataLayer, supabaseConfig } from "../runtime/dataLayer";

/** ADR 0012 cellular preference (kv). Default Ask. */
export const CELLULAR_DOWNLOAD_KEY = "cellular_download";
export type CellularDownloadPref = "ask" | "off" | "always";

const inFlight = new Map<string, Promise<string | null>>();
const fetchListeners = new Set<(sha: string, state: HistoryFetchState) => void>();

export function subscribeHistoryFetch(
  listener: (sha: string, state: HistoryFetchState) => void,
): () => void {
  fetchListeners.add(listener);
  return () => {
    fetchListeners.delete(listener);
  };
}

function notifyFetch(sha: string, state: HistoryFetchState): void {
  for (const l of fetchListeners) l(sha, state);
}

export async function readCellularDownloadPref(
  db: SqlDriver,
): Promise<CellularDownloadPref> {
  const raw = await getKv(db, CELLULAR_DOWNLOAD_KEY);
  if (raw === "off" || raw === "always" || raw === "ask") return raw;
  return "ask";
}

export async function writeCellularDownloadPref(
  db: SqlDriver,
  value: CellularDownloadPref,
): Promise<void> {
  await setKv(db, CELLULAR_DOWNLOAD_KEY, value);
}

async function currentTransport(): Promise<Transport> {
  try {
    const state = await Network.getNetworkStateAsync();
    return transportFromNetworkType(state.type);
  } catch {
    return "unknown";
  }
}

/**
 * Cellular Ask/Off/Always for history. Prefetch never prompts (Ask → skip on cellular).
 * Tap-to-play: Ask allows once (remembered as always for this session via callback true).
 */
export async function allowHistoryDownload(input: {
  db: SqlDriver;
  purpose: "prefetch" | "tap";
  confirmCellular?: () => Promise<boolean>;
}): Promise<boolean> {
  const transport = await currentTransport();
  if (transport === "none") return false;
  if (transport === "wifi" || transport === "ethernet") return true;
  const pref = await readCellularDownloadPref(input.db);
  if (pref === "off") return false;
  if (pref === "always") return true;
  // ask
  if (input.purpose === "prefetch") return false;
  if (!input.confirmCellular) return false;
  return decideDownload(transport, input.confirmCellular);
}

function joinPath(dir: string, name: string): string {
  return `${dir.replace(/\/+$/, "")}/${name.replace(/^\/+/, "")}`;
}

/** Ensure a history asset is on disk; returns local uri or null. */
export async function ensureHistoryAsset(input: {
  sha: string;
  purpose: "prefetch" | "tap";
  confirmCellular?: () => Promise<boolean>;
}): Promise<string | null> {
  const existing = inFlight.get(input.sha);
  if (existing) return existing;

  const work = (async () => {
    const layer = await dataLayer();
    const row = await getAsset(layer.db, input.sha);
    if (row && (await diskFileStore().exists(row.local_uri))) {
      return row.local_uri;
    }

    const allowed = await allowHistoryDownload({
      db: layer.db,
      purpose: input.purpose,
      confirmCellular: input.confirmCellular,
    });
    if (!allowed) {
      notifyFetch(input.sha, "offline");
      return null;
    }

    const config = supabaseConfig();
    if (!config) {
      notifyFetch(input.sha, "offline");
      return null;
    }

    const meta = await findHistoryAssetMeta(layer.db, input.sha);
    if (!meta) {
      notifyFetch(input.sha, "missing");
      return null;
    }

    notifyFetch(input.sha, "downloading");
    try {
      const objectPath = assetObjectPath(meta.kind, meta.sha, meta.ext);
      const url = publicMediaUrl(config.url, objectPath);
      const response = await fetch(url);
      if (!response.ok) {
        notifyFetch(input.sha, "offline");
        return null;
      }
      const body = new Uint8Array(await response.arrayBuffer());
      const hash = (await expoDigester(body)).toLowerCase();
      if (hash !== input.sha.toLowerCase()) {
        notifyFetch(input.sha, "missing");
        return null;
      }
      const dest = joinPath(layer.assetDirectory, `${meta.sha}.${meta.ext}`);
      await diskFileStore().write(dest, body);
      await upsertAsset(layer.db, {
        sha: meta.sha,
        ext: meta.ext,
        bytes: body.byteLength,
        local_uri: dest,
        last_used_at: new Date().toISOString(),
      });
      notifyFetch(input.sha, "ready");
      return dest;
    } catch {
      notifyFetch(input.sha, "offline");
      return null;
    }
  })();

  inFlight.set(input.sha, work);
  try {
    return await work;
  } finally {
    inFlight.delete(input.sha);
  }
}

async function findHistoryAssetMeta(
  db: SqlDriver,
  sha: string,
): Promise<{ sha: string; ext: string; bytes: number; kind: string } | null> {
  const packs = await listPacks(db);
  const { groves } = parseInstalledPacks(packs);
  for (const g of groves) {
    for (const a of g.historyAssets ?? []) {
      if (a.sha === sha) {
        return { sha: a.sha, ext: a.ext, bytes: a.bytes, kind: a.kind };
      }
    }
  }
  return null;
}

/** Quiet Wi‑Fi prefetch after unlock when grove missing history ≤ soft cap. */
export async function prefetchUnlockedHistoryForGroves(): Promise<void> {
  const layer = await dataLayer();
  const transport = await currentTransport();
  if (transport !== "wifi" && transport !== "ethernet") return;

  const packs = await listPacks(layer.db);
  const { groves } = parseInstalledPacks(packs);
  const completions = await listCompletions(layer.db);
  const present = new Set((await listAssets(layer.db)).map((a) => a.sha));

  for (const grove of groves) {
    const { shas, bytesMissing } = unlockedHistoryBytesForGrove({
      grove,
      completions,
      presentShas: present,
    });
    if (shas.length === 0) continue;
    if (bytesMissing > HISTORY_PREFETCH_SOFT_CAP_BYTES) continue;
    for (const sha of shas) {
      void ensureHistoryAsset({ sha, purpose: "prefetch" });
    }
  }
}

