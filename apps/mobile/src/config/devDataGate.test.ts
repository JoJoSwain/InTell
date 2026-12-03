/**
 * Production builds must not expose resetGrove without the existing walk/dev gate.
 */
import { readFileSync } from "fs";
import { join } from "path";

describe("dev data gate", () => {
  const src = readFileSync(
    join(__dirname, "../../app/dev/data.tsx"),
    "utf8",
  );

  it("gates the screen on __DEV__ or EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT", () => {
    expect(src).toMatch(/allowDataScreen/);
    expect(src).toMatch(/__DEV__/);
    expect(src).toMatch(/EXPO_PUBLIC_ALLOW_LOCAL_CLEARTEXT/);
    expect(src).toMatch(/Redirect href="\/"/);
  });

  it("resetGrove deep link is behind the same walkDeepLinks gate", () => {
    expect(src).toMatch(/resetGrove/);
    expect(src).toMatch(/walkDeepLinks/);
    expect(src).toMatch(/runtime\.resetGrove/);
  });
});
