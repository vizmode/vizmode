/**
 * Pictures in a session: what is accepted, how it is recognized, and
 * where a beat names one to fetch.
 *
 * A picture comes from an https URL a beat gives as an Image's `src`,
 * on any host, or, on the person's own computer, from a file they name
 * (`vizmode image`). Either way its bytes are
 * recognized by their own signature, not by a name or a server's word,
 * and only the raster formats every renderer here draws are taken:
 * PNG, JPEG, GIF and WebP. SVG is refused: it can carry scripts and
 * reach for other files, and it is not a photograph. The size is read
 * from the format's header, so a picture is placed at its proportions
 * without decoding it, and both its bytes and its pixels are capped,
 * since every view and every exported page carries the whole file.
 *
 * Pure: no Node or DOM APIs. Fetching is the host's (see Host.images).
 */

import type { ImageInfo, ImageTable } from "@vizmode/scene/fold";
import { PICTURE_BY_URL } from "@vizmode/scene/fold";

/** The most bytes a picture may have. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** The most pixels along either side, and in all. */
export const MAX_IMAGE_SIDE = 8192;
export const MAX_IMAGE_PIXELS = 40_000_000;

/**
 * The most pictures one call fetches: a beat or a check that gives more
 * addresses the session does not hold is refused before any is fetched,
 * so one call holds the session for a bounded time.
 */
export const MAX_IMAGE_FETCHES = 8;

/**
 * What a picture's "src" may be here, for an error to end with: an https
 * address anywhere, and a file where the person can add one
 * (Host.imageFiles).
 */
export function pictureHow(files: boolean): string {
  return files
    ? `${PICTURE_BY_URL}, or have the person add a file with \`vizmode image <file> --name <name>\` and give that name`
    : PICTURE_BY_URL;
}

/**
 * An error a beat's check gave, with what a picture's "src" may be
 * said as this host has it: the evaluator knows only what every host
 * takes.
 */
export function pictureError(error: string, files: boolean): string {
  return files && error.includes("there is no picture")
    ? error.replace(PICTURE_BY_URL, pictureHow(true))
    : error;
}

export type ImageType = "image/png" | "image/jpeg" | "image/gif" | "image/webp";

const EXTENSIONS: Readonly<Record<ImageType, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** A picture the session holds, as its record keeps it. */
export interface ImageEntry extends ImageInfo {
  readonly type: ImageType;
  readonly bytes: number;
  /** Where it came from: a file's name, or the URL. */
  readonly from: string;
  readonly added: string;
}

/** What a picture's bytes are, by their own signature and header. */
export function sniffImage(
  bytes: Uint8Array,
): { type: ImageType; width: number; height: number } | { error: string } {
  const size = (type: ImageType, wh: [number, number] | null) =>
    wh === null
      ? {
          error: `its ${EXTENSIONS[type].toUpperCase()} header is cut short or damaged`,
        }
      : { type, width: wh[0], height: wh[1] };
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    // IHDR is the first chunk: width and height, big-endian, at 16.
    return size(
      "image/png",
      bytes.length >= 24 ? [u32(bytes, 16), u32(bytes, 20)] : null,
    );
  }
  if (starts(bytes, [0xff, 0xd8, 0xff])) {
    return size("image/jpeg", jpegSize(bytes));
  }
  if (starts(bytes, [0x47, 0x49, 0x46, 0x38])) {
    // The logical screen, little-endian, after "GIF87a" or "GIF89a".
    return size(
      "image/gif",
      bytes.length >= 10
        ? [bytes[6]! | (bytes[7]! << 8), bytes[8]! | (bytes[9]! << 8)]
        : null,
    );
  }
  if (
    starts(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    ascii(bytes, 8, 4) === "WEBP"
  ) {
    return size("image/webp", webpSize(bytes));
  }
  const text = ascii(bytes, 0, 256).trimStart().toLowerCase();
  if (text.startsWith("<svg") || text.startsWith("<?xml")) {
    return {
      error:
        "it is an SVG, which is not taken: it can carry scripts and reach for other files; export it as a PNG",
    };
  }
  if (text.startsWith("<!doctype html") || text.startsWith("<html")) {
    return {
      error:
        "it is a web page, not a picture; give the address of the image itself",
    };
  }
  return { error: "it is not a PNG, JPEG, GIF or WebP" };
}

/** Checks a picture's bytes against what is taken, in words for the person or Claude. */
export function acceptImage(
  bytes: Uint8Array,
): { type: ImageType; width: number; height: number } | { error: string } {
  if (bytes.length > MAX_IMAGE_BYTES) {
    return {
      error: `it is ${mb(bytes.length)}, more than the ${mb(MAX_IMAGE_BYTES)} a picture may be; make it smaller`,
    };
  }
  const sniffed = sniffImage(bytes);
  if ("error" in sniffed) {
    return sniffed;
  }
  const { width, height } = sniffed;
  if (!(width > 0 && height > 0)) {
    return { error: `its header gives it no size (${width} by ${height})` };
  }
  if (
    width > MAX_IMAGE_SIDE ||
    height > MAX_IMAGE_SIDE ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    return {
      error: `it is ${width} by ${height} pixels, more than a picture may be (${MAX_IMAGE_SIDE} a side, ${MAX_IMAGE_PIXELS / 1e6} million in all); make it smaller`,
    };
  }
  return sniffed;
}

/**
 * The asset key a picture is stored under: its type and a digest of
 * its bytes, so the same picture added twice is stored once.
 */
export function imageKey(digest: string, type: ImageType): string {
  return `image-${digest.slice(0, 20)}.${EXTENSIONS[type]}`;
}

/** Whether an Image's src is an address to fetch rather than a name. */
export function isImageUrl(src: string): boolean {
  return /^https?:\/\//i.test(src);
}

/**
 * The URLs a beat gives as pictures, in the order it gives them: every
 * "src" of the props of a step's node, added or set, that is an address.
 * Read before the beat is checked, so the pictures are to hand by then.
 */
export function imageUrls(beat: unknown): string[] {
  const found: string[] = [];
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) {
      v.forEach(visit);
      return;
    }
    if (typeof v !== "object" || v === null) {
      return;
    }
    const o = v as Record<string, unknown>;
    const props = o.props;
    if (typeof props === "object" && props !== null && !Array.isArray(props)) {
      const src = (props as Record<string, unknown>).src;
      if (typeof src === "string" && isImageUrl(src) && !found.includes(src)) {
        found.push(src);
      }
    }
    for (const [k, x] of Object.entries(o)) {
      if (k !== "library") {
        visit(x);
      }
    }
  };
  visit(beat);
  return found;
}

/** The table the evaluator reads: each picture's key and size by its name or URL. */
export function imageTable(
  entries: Readonly<Record<string, ImageEntry>> | undefined,
): ImageTable {
  const out: Record<string, ImageInfo> = {};
  for (const [name, e] of Object.entries(entries ?? {})) {
    out[name] = { key: e.key, width: e.width, height: e.height };
  }
  return out;
}

/** A name for a picture from its file's name: "My Dog.JPG" is "my-dog". */
export function imageName(file: string): string {
  const base = file.split(/[\\/]/).pop() ?? file;
  const stem = base.replace(/\.[^.]*$/, "");
  const name = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return name === "" ? "image" : name;
}

function starts(bytes: Uint8Array, sig: readonly number[]): boolean {
  return bytes.length >= sig.length && sig.every((b, i) => bytes[i] === b);
}

function ascii(bytes: Uint8Array, at: number, n: number): string {
  let s = "";
  for (let i = at; i < Math.min(bytes.length, at + n); i++) {
    s += String.fromCharCode(bytes[i]!);
  }
  return s;
}

function u32(b: Uint8Array, at: number): number {
  return (
    ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0
  );
}

function u16(b: Uint8Array, at: number): number {
  return (b[at]! << 8) | b[at + 1]!;
}

function u24le(b: Uint8Array, at: number): number {
  return b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16);
}

/**
 * A JPEG's size, from its first start-of-frame segment. Segments are
 * walked by their lengths; the markers that carry no length are skipped.
 */
function jpegSize(b: Uint8Array): [number, number] | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      return null;
    }
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    ) {
      i += 2;
      continue;
    }
    const length = u16(b, i + 2);
    // SOF0 to SOF15, but for DHT, JPG and DAC, which share the range.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return [u16(b, i + 7), u16(b, i + 5)];
    }
    if (marker === 0xda || length < 2) {
      return null;
    }
    i += 2 + length;
  }
  return null;
}

/** A WebP's size, from its lossy, lossless or extended header. */
function webpSize(b: Uint8Array): [number, number] | null {
  if (b.length < 30) {
    return null;
  }
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8 ") {
    return [
      (b[26]! | (b[27]! << 8)) & 0x3fff,
      (b[28]! | (b[29]! << 8)) & 0x3fff,
    ];
  }
  if (chunk === "VP8L") {
    const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  if (chunk === "VP8X") {
    return [u24le(b, 24) + 1, u24le(b, 27) + 1];
  }
  return null;
}

function mb(n: number): string {
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
