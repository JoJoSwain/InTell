import { useEffect, useState } from "react";
import { getKv, setKv } from "../db/repos";
import { dataLayer } from "../runtime/dataLayer";
import {
  DEFAULT_LOOK_LAB,
  LOOK_LAB_KEY,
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
  if (!__DEV__) return;
  const { db } = await dataLayer();
  await setKv(db, LOOK_LAB_KEY, serializeLookLab(state));
  for (const listener of listeners) listener();
}

/** Dev-only map look. Production always returns defaults. */
export function useLookLab(): LookLabState {
  const [state, setState] = useState<LookLabState>(DEFAULT_LOOK_LAB);

  useEffect(() => {
    if (!__DEV__) return;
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
  }, []);

  return resolveLookLab(state, __DEV__);
}
