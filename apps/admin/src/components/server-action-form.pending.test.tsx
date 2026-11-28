/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ServerActionResult } from "@/lib/server-action-result";
import {
  ServerActionForm,
  ServerActionSubmit,
  resetHardNavLockForTests,
  useServerActionPending,
} from "@/components/server-action-form";

function PendingProbe() {
  const pending = useServerActionPending();
  return <span data-testid="pending">{pending ? "1" : "0"}</span>;
}

describe("H3b ServerActionForm pending", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    // React 19 act() requires this flag under vitest/jsdom.
    (
      globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    resetHardNavLockForTests();
  });

  it("keeps pending true and submit disabled during a slow action; recovers after ok:false", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    let resolveAction!: (result: ServerActionResult) => void;
    const action = () =>
      new Promise<ServerActionResult>((resolve) => {
        resolveAction = resolve;
      });

    await act(async () => {
      root.render(
        <ServerActionForm action={action}>
          <PendingProbe />
          <ServerActionSubmit>Save</ServerActionSubmit>
        </ServerActionForm>,
      );
    });

    // Mount effect enables the submit button.
    await act(async () => {
      await Promise.resolve();
    });

    const form = container.querySelector("form");
    const button = container.querySelector(
      'button[type="submit"]',
    ) as HTMLButtonElement | null;
    expect(form).toBeTruthy();
    expect(button).toBeTruthy();
    expect(button!.disabled).toBe(false);
    expect(container.querySelector("[data-testid=pending]")?.textContent).toBe(
      "0",
    );

    await act(async () => {
      form!.requestSubmit();
      await Promise.resolve();
    });

    expect(container.querySelector("[data-testid=pending]")?.textContent).toBe(
      "1",
    );
    expect(button!.disabled).toBe(true);
    expect(button!.textContent).toBe("Saving…");

    await act(async () => {
      resolveAction({ ok: false, error: "title required" });
      await Promise.resolve();
    });

    expect(container.querySelector("[data-testid=pending]")?.textContent).toBe(
      "0",
    );
    expect(button!.disabled).toBe(false);
    expect(button!.textContent).toBe("Save");
    expect(container.querySelector("[role=alert]")?.textContent).toBe(
      "title required",
    );

    // Same form can submit again after ok: false.
    await act(async () => {
      form!.requestSubmit();
      await Promise.resolve();
    });
    expect(container.querySelector("[data-testid=pending]")?.textContent).toBe(
      "1",
    );
    expect(button!.disabled).toBe(true);

    await act(async () => {
      resolveAction({ ok: false, error: "again" });
      await Promise.resolve();
    });
    expect(container.querySelector("[data-testid=pending]")?.textContent).toBe(
      "0",
    );
    expect(button!.disabled).toBe(false);
    expect(container.querySelector("[role=alert]")?.textContent).toBe("again");
  });
});
