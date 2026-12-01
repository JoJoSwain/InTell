/**
 * Start a heading watch that always removes the subscription, even when
 * cleanup runs before the watch promise resolves (M5f-B fix).
 */

export type HeadingWatchSubscription = { remove: () => void };

export function startHeadingWatch<TSample>(args: {
  watch: (
    onSample: (sample: TSample) => void,
  ) => Promise<HeadingWatchSubscription>;
  onSample: (sample: TSample) => void;
}): () => void {
  let alive = true;
  let subscription: HeadingWatchSubscription | null = null;
  void args
    .watch((sample) => {
      if (!alive) return;
      args.onSample(sample);
    })
    .then((value) => {
      if (!alive) {
        value.remove();
        return;
      }
      subscription = value;
    });
  return () => {
    alive = false;
    subscription?.remove();
  };
}
