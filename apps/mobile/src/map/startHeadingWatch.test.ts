import { startHeadingWatch } from "./startHeadingWatch";

describe("startHeadingWatch", () => {
  it("removes the subscription when cleanup runs before the promise resolves", async () => {
    const remove = jest.fn();
    let resolveWatch!: (value: { remove: () => void }) => void;
    const watch = jest.fn(
      () =>
        new Promise<{ remove: () => void }>((resolve) => {
          resolveWatch = resolve;
        }),
    );

    const stop = startHeadingWatch({
      watch,
      onSample: () => undefined,
    });
    expect(watch).toHaveBeenCalledTimes(1);

    stop();
    resolveWatch({ remove });
    await Promise.resolve();
    await Promise.resolve();

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("removes via cleanup when the promise already resolved", async () => {
    const remove = jest.fn();
    const watch = jest.fn(async () => ({ remove }));

    const stop = startHeadingWatch({
      watch,
      onSample: () => undefined,
    });
    await Promise.resolve();
    await Promise.resolve();

    stop();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
