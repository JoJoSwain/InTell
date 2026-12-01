/**
 * Tiny utf-16le TextDecoder shim for Hermes (uber/h3-js#203).
 * No new dependency — install only when native TextDecoder lacks utf-16le.
 */

type DecodeFn = (input?: AllowSharedBufferSource, options?: TextDecodeOptions) => string;

let installed = false;

/** True when `new TextDecoder("utf-16le")` works. */
export function nativeUtf16leOk(): boolean {
  try {
    if (typeof TextDecoder === "undefined") return false;
    const dec = new TextDecoder("utf-16le");
    const buf = new Uint8Array([0x61, 0x00]).buffer; // "a"
    return dec.decode(buf) === "a";
  } catch {
    return false;
  }
}

function decodeUtf16le(
  input?: AllowSharedBufferSource,
  options?: TextDecodeOptions,
): string {
  if (input == null) return "";
  let bytes: Uint8Array;
  if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (ArrayBuffer.isView(input)) {
    bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  } else {
    bytes = new Uint8Array(input);
  }
  // Ignore stream option — h3 only needs whole-buffer decode.
  void options;
  let out = "";
  const len = bytes.length - (bytes.length % 2);
  for (let i = 0; i < len; i += 2) {
    const lo = bytes[i]!;
    const hi = bytes[i + 1]!;
    out += String.fromCharCode(lo | (hi << 8));
  }
  return out;
}

/**
 * Ensure `TextDecoder("utf-16le")` works before importing h3-js.
 * Idempotent; no-op when the native decoder already supports utf-16le.
 */
export function ensureTextDecoderUtf16le(): void {
  if (installed || nativeUtf16leOk()) {
    installed = true;
    return;
  }
  const Native = typeof TextDecoder !== "undefined" ? TextDecoder : null;
  class Utf16leTextDecoder {
    readonly encoding: string;
    readonly fatal: boolean;
    readonly ignoreBOM: boolean;
    private readonly inner: InstanceType<typeof TextDecoder> | null;
    private readonly decodeFn: DecodeFn;

    constructor(label?: string, options?: TextDecoderOptions) {
      const enc = (label ?? "utf-8").toLowerCase().replace(/[_]/g, "");
      this.fatal = options?.fatal ?? false;
      this.ignoreBOM = options?.ignoreBOM ?? false;
      if (enc === "utf16le" || enc === "utf-16le") {
        this.encoding = "utf-16le";
        this.inner = null;
        this.decodeFn = decodeUtf16le;
        return;
      }
      if (!Native) {
        throw new Error(`TextDecoder unavailable for encoding ${label ?? "utf-8"}`);
      }
      this.inner = new Native(label, options);
      this.encoding = this.inner.encoding;
      this.decodeFn = (input, opts) => this.inner!.decode(input, opts);
    }

    decode(input?: AllowSharedBufferSource, options?: TextDecodeOptions): string {
      return this.decodeFn(input, options);
    }
  }
  (globalThis as { TextDecoder: typeof TextDecoder }).TextDecoder =
    Utf16leTextDecoder as unknown as typeof TextDecoder;
  installed = true;
}

/** Test helper — reset shim flag (does not restore native TextDecoder). */
export function resetTextDecoderShimForTests(): void {
  installed = false;
}
