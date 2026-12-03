import { describe, expect, it } from "vitest";
import { codePointLength } from "./codePointLength";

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
});
