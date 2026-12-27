import { AppErrorException } from "@jashyng/hiweb-base/errors";

export type SessionCompressionMode = "auto" | "off";

export interface SessionCipherOptions<T> {
  readonly secret: string;
  readonly keyPrefix: string;
  readonly maxCookieLength?: number;
  readonly compression?: SessionCompressionMode;
  readonly maxDecompressedBytes?: number;
  readonly validate: (raw: unknown) => T | null;
}

export interface SessionCipher<T> {
  seal(payload: T): Promise<string>;
  open(cookieValue: string | undefined): Promise<T | null>;
  needsRefresh(expiresAtEpochSec: number, thresholdSec?: number, nowEpochSec?: number): boolean;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const V1Z_AAD = textEncoder.encode("v1z");
const DEFAULT_MAX_DECOMPRESSED_BYTES = 32_768;

function supportsCompressionStream(): boolean {
  return typeof CompressionStream === "function" && typeof DecompressionStream === "function";
}

function concatBytes(chunks: readonly Uint8Array[], totalLength: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(totalLength));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function deflateRaw(input: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new CompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  const writePromise = writer.write(input).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  await writePromise;
  return concatBytes(chunks, total);
}

async function inflateRaw(input: Uint8Array<ArrayBuffer>, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const stream = new DecompressionStream("deflate-raw");
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();
  // Swallow rejections caused by cancelling the reader early on oversized payloads.
  const writePromise = writer
    .write(input)
    .then(() => writer.close())
    .catch(() => undefined);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        await writePromise;
        return null;
      }
      chunks.push(value);
    }
    await writePromise;
    return concatBytes(chunks, total);
  } catch {
    await reader.cancel().catch(() => undefined);
    await writePromise;
    return null;
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  try {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

export function needsSessionRefresh(
  expiresAtEpochSec: number,
  thresholdSec = 120,
  nowEpochSec = Math.floor(Date.now() / 1000),
): boolean {
  return expiresAtEpochSec - nowEpochSec < thresholdSec;
}

/** 创建基于 Web Crypto AES-256-GCM 的无状态会话密封器。 */
export function createSessionCipher<T>(options: SessionCipherOptions<T>): SessionCipher<T> {
  if (!options.secret || options.secret.length < 32) {
    throw new AppErrorException({
      code: "WEAK_SESSION_SECRET",
      message: "Session secret must be at least 32 characters.",
    });
  }
  if (!options.keyPrefix || !options.keyPrefix.trim()) {
    throw new AppErrorException({
      code: "INVALID_KEY_PREFIX",
      message: "Session cipher keyPrefix must be non-empty.",
    });
  }
  const maxCookieLength = options.maxCookieLength ?? 4000;
  const compression = options.compression ?? "auto";
  const maxDecompressedBytes = options.maxDecompressedBytes ?? DEFAULT_MAX_DECOMPRESSED_BYTES;
  let cachedKey: Promise<CryptoKey> | undefined;

  const getKey = (): Promise<CryptoKey> => {
    cachedKey ??= crypto.subtle
      .digest("SHA-256", textEncoder.encode(`${options.keyPrefix}:${options.secret}`))
      .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));
    return cachedKey;
  };

  return {
    async seal(payload: T): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const plaintext = textEncoder.encode(JSON.stringify(payload));
      let version: "v1" | "v1z" = "v1";
      let body: Uint8Array<ArrayBuffer> = plaintext;
      if (compression === "auto" && supportsCompressionStream()) {
        const compressed = await deflateRaw(plaintext);
        if (compressed.byteLength < plaintext.byteLength) {
          version = "v1z";
          body = compressed;
        }
      }
      const algorithm: AesGcmParams =
        version === "v1z" ? { name: "AES-GCM", iv, additionalData: V1Z_AAD } : { name: "AES-GCM", iv };
      const cipher = await crypto.subtle.encrypt(algorithm, await getKey(), body);
      const sealed = `${version}.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(cipher))}`;
      if (sealed.length > maxCookieLength) {
        throw new AppErrorException({
          code: "SESSION_COOKIE_TOO_LARGE",
          message: `Sealed session cookie length ${sealed.length} exceeds limit ${maxCookieLength}.`,
        });
      }
      return sealed;
    },

    async open(cookieValue: string | undefined): Promise<T | null> {
      if (!cookieValue || cookieValue.length > maxCookieLength) return null;
      const parts = cookieValue.split(".");
      if (parts.length !== 3) return null;
      const [version, ivText, cipherText] = parts;
      if ((version !== "v1" && version !== "v1z") || !ivText || !cipherText) return null;

      const ivBytes = fromBase64Url(ivText);
      const cipherBytes = fromBase64Url(cipherText);
      if (!ivBytes || !cipherBytes || ivBytes.length !== 12) return null;

      try {
        const algorithm: AesGcmParams =
          version === "v1z"
            ? { name: "AES-GCM", iv: ivBytes, additionalData: V1Z_AAD }
            : { name: "AES-GCM", iv: ivBytes };
        const plainBuffer = await crypto.subtle.decrypt(algorithm, await getKey(), cipherBytes);
        let decodedBytes: Uint8Array<ArrayBuffer> | null = new Uint8Array(plainBuffer);
        if (version === "v1z") {
          if (!supportsCompressionStream()) return null;
          decodedBytes = await inflateRaw(decodedBytes, maxDecompressedBytes);
          if (!decodedBytes) return null;
        }
        const parsed = JSON.parse(textDecoder.decode(decodedBytes)) as unknown;
        return options.validate(parsed);
      } catch {
        return null;
      }
    },

    needsRefresh(expiresAtEpochSec: number, thresholdSec = 120, nowEpochSec?: number): boolean {
      return needsSessionRefresh(expiresAtEpochSec, thresholdSec, nowEpochSec);
    },
  };
}
