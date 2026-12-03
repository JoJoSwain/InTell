import { useEffect, useState } from "react";
import { getKv, setKv } from "../db/repos";
import { dataLayer } from "../runtime/dataLayer";
import {
  DEFAULT_LOOK_LAB,
  LOOK_LAB_KEY,
  lookLabEnabled,
  parseLookLabKv,
  resolveLookLab,
  serializeLookLab,
  type LookLabState,
} from "./lookLab";

const listeners = new Set<() => void>();

export function subscribeLookLab(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function saveLookLab(state: LookLabState): Promise<void> {
  if (!lookLabEnabled()) return;
  const { db } = await dataLayer();
  await setKv(db, LOOK_LAB_KEY, serializeLookLab(state));
  for (const listener of listeners) listener();
}

/** Map look lab state. Off → today's defaults. */
export function useLookLab(): LookLabState {
  const [state, setState] = useState<LookLabState>(DEFAULT_LOOK_LAB);
  const enabled = lookLabEnabled();

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = () => {
      void dataLayer()
        .then(({ db }) => getKv(db, LOOK_LAB_KEY))
        .then((value) => {
          if (alive) setState(resolveLookLab(parseLookLabKv(value), true));
        })
        .catch(() => undefined);
    };
    load();
    const unsubscribe = subscribeLookLab(load);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [enabled]);

  return resolveLookLab(state, enabled);
}
