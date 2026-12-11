/**
 * PNG encoding for rasters: a grid of colors as a data: URL that an SVG
 * image element shows, the same bytes for the viewer, resvg and the
 * hosted engine.
 *
 * The evaluator has no zlib, since it runs where neither Node's nor the
 * browser's is to hand, so the image data goes in deflate's stored
 * blocks, uncompressed. That costs little: a raster of at most 256
 * colors, which every colormapped raster is, is written with a palette,
 * one byte a pixel, so a 100 by 100 field is about 13 kB as base64.
 */

import type { RasterData } from "./mark.ts";

/** Pixels as RGBA bytes, row by row from the top. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array, from: number, to: number): number {
  let c = 0xffffffff;
  for (let i = from; i < to; i++) {
    c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]!) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** A zlib stream holding `data` in stored deflate blocks. */
function zlibStored(data: Uint8Array): Uint8Array {
  const MAX = 65535;
  const blocks = Math.max(1, Math.ceil(data.length / MAX));
  const out = new Uint8Array(2 + data.length + blocks * 5 + 4);
  // CMF: deflate with a 32 kB window; FLG: no dictionary, check bits.
  out[0] = 0x78;
  out[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const start = b * MAX;
    const len = Math.min(MAX, data.length - start);
    out[o++] = b === blocks - 1 ? 1 : 0;
    out[o++] = len & 0xff;
    out[o++] = len >>> 8;
    out[o++] = ~len & 0xff;
    out[o++] = (~len >>> 8) & 0xff;
    out.set(data.subarray(start, start + len), o);
    o += len;
  }
  const s = adler32(data);
  out[o++] = s >>> 24;
  out[o++] = (s >>> 16) & 0xff;
  out[o++] = (s >>> 8) & 0xff;
  out[o++] = s & 0xff;
  return out;
}

/** Assembles PNG chunks, each with its length and checksum. */
function chunks(parts: readonly (readonly [string, Uint8Array])[]): Uint8Array {
  const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  let size = SIGNATURE.length;
  for (const [, data] of parts) {
    size += 12 + data.length;
  }
  const out = new Uint8Array(size);
  out.set(SIGNATURE, 0);
  let o = SIGNATURE.length;
  for (const [type, data] of parts) {
    const len = data.length;
    out[o] = len >>> 24;
    out[o + 1] = (len >>> 16) & 0xff;
    out[o + 2] = (len >>> 8) & 0xff;
    out[o + 3] = len & 0xff;
    for (let k = 0; k < 4; k++) {
      out[o + 4 + k] = type.charCodeAt(k);
    }
    out.set(data, o + 8);
    const c = crc32(out, o + 4, o + 8 + len);
    o += 8 + len;
    out[o] = c >>> 24;
    out[o + 1] = (c >>> 16) & 0xff;
    out[o + 2] = (c >>> 8) & 0xff;
    out[o + 3] = c & 0xff;
    o += 4;
  }
  return out;
}

function header(width: number, height: number, colorType: number): Uint8Array {
  const h = new Uint8Array(13);
  h[0] = width >>> 24;
  h[1] = (width >>> 16) & 0xff;
  h[2] = (width >>> 8) & 0xff;
  h[3] = width & 0xff;
  h[4] = height >>> 24;
  h[5] = (height >>> 16) & 0xff;
  h[6] = (height >>> 8) & 0xff;
  h[7] = height & 0xff;
  h[8] = 8;
  h[9] = colorType;
  return h;
}

/**
 * The pixels as a PNG file: indexed through a palette when they hold
 * 256 colors or fewer, RGBA otherwise, as a morph between two rasters
 * may.
 */
export function encodePng(px: Pixels): Uint8Array {
  const { width, height, rgba } = px;
  const n = width * height;
  const index = new Map<number, number>();
  const indices = new Uint8Array(n);
  let palette = true;
  for (let i = 0; i < n; i++) {
    const c =
      ((rgba[4 * i]! << 24) |
        (rgba[4 * i + 1]! << 16) |
        (rgba[4 * i + 2]! << 8) |
        rgba[4 * i + 3]!) >>>
      0;
    let k = index.get(c);
    if (k === undefined) {
      if (index.size === 256) {
        palette = false;
        break;
      }
      k = index.size;
      index.set(c, k);
    }
    indices[i] = k;
  }
  if (palette) {
    const colors = [...index.keys()];
    const plte = new Uint8Array(colors.length * 3);
    const trns = new Uint8Array(colors.length);
    let opaque = true;
    colors.forEach((c, k) => {
      plte[3 * k] = c >>> 24;
      plte[3 * k + 1] = (c >>> 16) & 0xff;
      plte[3 * k + 2] = (c >>> 8) & 0xff;
      trns[k] = c & 0xff;
      opaque &&= trns[k] === 255;
    });
    const raw = new Uint8Array(height * (width + 1));
    for (let y = 0; y < height; y++) {
      raw.set(
        indices.subarray(y * width, (y + 1) * width),
        y * (width + 1) + 1,
      );
    }
    return chunks([
      ["IHDR", header(width, height, 3)],
      ["PLTE", plte],
      ...(opaque ? [] : [["tRNS", trns] as const]),
      ["IDAT", zlibStored(raw)],
      ["IEND", new Uint8Array(0)],
    ]);
  }
  const raw = new Uint8Array(height * (4 * width + 1));
  for (let y = 0; y < height; y++) {
    raw.set(
      rgba.subarray(4 * y * width, 4 * (y + 1) * width),
      y * (4 * width + 1) + 1,
    );
  }
  return chunks([
    ["IHDR", header(width, height, 6)],
    ["IDAT", zlibStored(raw)],
    ["IEND", new Uint8Array(0)],
  ]);
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Bytes as base64, without the platform's encoders, which differ. */
export function base64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const v = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out +=
      B64[v >>> 18]! +
      B64[(v >>> 12) & 63]! +
      (b === undefined ? "=" : B64[(v >>> 6) & 63]!) +
      (c === undefined ? "=" : B64[v & 63]!);
  }
  return out;
}

/** The pixels as a data: URL of a PNG. */
export function pngDataUrl(px: Pixels): string {
  return `data:image/png;base64,${base64(encodePng(px))}`;
}

const hrefs = new WeakMap<
  Uint8Array,
  { readonly cols: number; readonly href: string }
>();

/**
 * A raster's picture as a data: URL, made once per raster's colors: a
 * frame drawn again unchanged, as a paused viewer draws it, or a frame
 * whose render was kept (memo.ts), which hands on the same colors,
 * reuses it. Colors are never changed once made, so they are the key.
 */
export function rasterHref(r: RasterData): string {
  const hit = hrefs.get(r.pixels);
  if (hit !== undefined && hit.cols === r.cols) {
    return hit.href;
  }
  const href = pngDataUrl({ width: r.cols, height: r.rows, rgba: r.pixels });
  hrefs.set(r.pixels, { cols: r.cols, href });
  return href;
}
