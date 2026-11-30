import {
  ensureTextDecoderUtf16le,
  nativeUtf16leOk,
  resetTextDecoderShimForTests,
} from "./textDecoderUtf16le";

afterEach(() => {
  resetTextDecoderShimForTests();
});

describe("textDecoderUtf16le", () => {
  it("reports whether native utf-16le works", () => {
    expect(typeof nativeUtf16leOk()).toBe("boolean");
  });

  it("decodes utf-16le after ensure (native or shim)", () => {
    ensureTextDecoderUtf16le();
    const dec = new TextDecoder("utf-16le");
    const buf = new Uint8Array([0x48, 0x00, 0x69, 0x00]).buffer; // "Hi"
    expect(dec.decode(buf)).toBe("Hi");
  });

  it("still decodes utf-8", () => {
    ensureTextDecoderUtf16le();
    const dec = new TextDecoder("utf-8");
    expect(dec.decode(new Uint8Array([0x48, 0x69]))).toBe("Hi");
  });
});
