import { describe, expect, it } from "vitest";
import {
  CODE_POINT_LENGTH_FIXTURE,
  CODE_POINT_LENGTH_FIXTURE_COUNT,
  codePointLength,
} from "./codePointLength";

describe("codePointLength", () => {
  it("counts ASCII as one each", () => {
    expect(codePointLength("hello")).toBe(5);
  });

  it("counts a single emoji code point", () => {
    expect(codePointLength("😀")).toBe(1);
  });

  it("counts surrogate pairs as one code point", () => {
    expect(codePointLength("A😀B")).toBe(3);
  });

  it("agrees with Postgres char_length on the shared accented+emoji fixture", () => {
    expect(codePointLength(CODE_POINT_LENGTH_FIXTURE)).toBe(
      CODE_POINT_LENGTH_FIXTURE_COUNT,
    );
    expect(CODE_POINT_LENGTH_FIXTURE).toBe("José 🌿");
    expect([...CODE_POINT_LENGTH_FIXTURE].length).toBe(6);
  });
});
