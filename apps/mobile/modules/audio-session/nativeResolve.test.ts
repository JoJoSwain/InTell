/**
 * MOB-3: Android-only native module must not crash when absent / on iOS.
 */
import {
  createUnsupportedAudioSession,
  resolveAudioSessionNative,
} from "./nativeResolve";

describe("audio-session native resolve (MOB-3)", () => {
  it("importing the session module with the native module absent doesn't throw", () => {
    expect(() => {
      // Same path index.ts uses when requireOptionalNativeModule returns null.
      const session = resolveAudioSessionNative({
        platform: "android",
        loadAndroid: () => null,
      });
      expect(session).toBeTruthy();
    }).not.toThrow();
  });

  it("iOS resolves to a no-op that reports not supported in breadcrumbs", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => undefined);
    const session = resolveAudioSessionNative({
      platform: "ios",
      loadAndroid: () => {
        throw new Error("iOS must not load the Android native module");
      },
    });
    await session.logBreadcrumb("probe");
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("not supported"),
    );
    warn.mockRestore();
  });

  it("unsupported stub requestFocus succeeds so JS session can start", async () => {
    const session = createUnsupportedAudioSession();
    await expect(session.requestFocus()).resolves.toBe(true);
    await expect(
      session.start({ title: "InTell", artist: "" }),
    ).resolves.toBeUndefined();
  });
});
