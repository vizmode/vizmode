/**
 * Pictures in a session: what is accepted, how it is recognized, and
 * where a beat names one to take in.
 *
 * A picture comes from an address a beat gives as an Image's `src`:
 * an https URL, fetched, or a data: URL, decoded, on any host; and, on
 * the person's own computer, a file: URL, read from their disk. Or it
 * is stored under a name: by scene_picture, from data, on any host, or
 * by `vizmode image <file>` on the person's computer. Every way, its
 * bytes are recognized by their own signature, not by a name or a
 * server's word, and only the raster formats every renderer here draws
 * are taken: PNG, JPEG, GIF and WebP. SVG is refused: it can carry
 * scripts and reach for other files, and it is not a photograph. The
 * size is read from the format's header, so a picture is placed at its
 * proportions without decoding it, and both its bytes and its pixels
 * are capped, since every view and every exported page carries the
 * whole file.
 *
 * Pure: no Node or DOM APIs. Fetching and reading files are the host's
 * (see Host.images and Host.imageFiles).
 */

import type { ImageInfo, ImageTable } from "@vizmode/scene/fold";
import { PICTURE_SRC } from "@vizmode/scene/fold";

/** The most bytes a picture may have. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** The most pixels along either side, and in all. */
export const MAX_IMAGE_SIDE = 8192;
export const MAX_IMAGE_PIXELS = 40_000_000;

/**
 * The most pictures one call fetches or reads: a beat or a check that
 * gives more https or file addresses is refused before any is taken, so
 * one call holds the session for a bounded time.
 */
export const MAX_IMAGE_FETCHES = 16;

/** The tool that stores a picture from its data under a name. */
export const PICTURE_TOOL = "scene_picture";

/**
 * What a picture's "src" may be where the server also reads the
 * person's files (Host.imageFiles), in place of scene's PICTURE_SRC,
 * which says what works on every host.
 */
export const PICTURE_SRC_LOCAL =
  "a PNG, JPEG, GIF or WebP by its https address (one that opens without signing in), by its file's absolute file:/// address on this computer, as a data: URL if it is small, or by the name scene_picture or `vizmode image <file> --name <name>` stored it under";

/**
 * What a picture's "src" may be where the server fetches nothing from
 * the web (no Host.images), as the hosted service's sandbox: data, or
 * a name, in place of scene's PICTURE_SRC.
 */
export const PICTURE_SRC_DATA =
  'a PNG, JPEG, GIF or WebP as a data: URL, "data:image/png;base64,…", if it is small, or by the name scene_picture stored its data under; this server fetches no web addresses';

/**
 * How a host takes pictures: `files`, from the person's own computer
 * (Host.imageFiles); `web`, by https address (Host.images).
 */
export interface PictureReach {
  readonly files: boolean;
  readonly web: boolean;
}

/** The PictureReach of a host. */
export function pictureReach(host: {
  readonly imageFiles?: unknown;
  readonly images?: unknown;
}): PictureReach {
  return {
    files: host.imageFiles !== undefined,
    web: host.images !== undefined,
  };
}

/** What a picture's "src" may be on a host, for an error to end with. */
export function pictureHow(reach: PictureReach): string {
  return reach.files
    ? PICTURE_SRC_LOCAL
    : reach.web
      ? PICTURE_SRC
      : PICTURE_SRC_DATA;
}

/**
 * Text written for every host (an error the evaluator gave, the Image
 * description), with what a picture's "src" may be said as this host
 * takes it: the evaluator and the guides know only what every host
 * takes.
 */
export function pictureError(error: string, reach: PictureReach): string {
  const how = pictureHow(reach);
  return how === PICTURE_SRC ? error : error.replaceAll(PICTURE_SRC, how);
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
  /**
   * Where it came from: a file's name or path, the URL it was fetched
   * from, or "data" for one given as data.
   */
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

/** How many of a file's first bytes `imageSignature` reads. */
export const SIGNATURE_BYTES = 12;

/**
 * Whether a file's first bytes begin a PNG, JPEG, GIF or WebP, by
 * their signature alone: read before the rest of a file is, so a file
 * that is no picture is never read past its first bytes.
 */
export function imageSignature(head: Uint8Array): boolean {
  return (
    starts(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) ||
    starts(head, [0xff, 0xd8, 0xff]) ||
    starts(head, [0x47, 0x49, 0x46, 0x38]) ||
    (starts(head, [0x52, 0x49, 0x46, 0x46]) && ascii(head, 8, 4) === "WEBP")
  );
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

/** How a picture given by address comes in: fetched, read, or decoded. */
export type PictureAddress = "web" | "file" | "data";

/** Which kind of address an Image's src is, or undefined for a name. */
export function addressKind(src: string): PictureAddress | undefined {
  if (/^https?:\/\//i.test(src)) {
    return "web";
  }
  if (/^file:/i.test(src)) {
    return "file";
  }
  if (/^data:/i.test(src)) {
    return "data";
  }
  return undefined;
}

/** Whether an Image's src is an address to take in rather than a name. */
export function isImageUrl(src: string): boolean {
  return addressKind(src) !== undefined;
}

/**
 * Every "src" of the props of a step's node, added or set, in a beat,
 * in the order it gives them, that `keep` keeps, once each. A
 * component's own source ("library") is not a step.
 */
export function imageSrcs(
  beat: unknown,
  keep: (src: string) => boolean = () => true,
): string[] {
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
      if (typeof src === "string" && keep(src) && !found.includes(src)) {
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

/**
 * The addresses a beat gives as pictures, in the order it gives them:
 * every "src" that is an https, file: or data: URL. Read before the
 * beat is checked, so the pictures are to hand by then.
 */
export function imageUrls(beat: unknown): string[] {
  return imageSrcs(beat, isImageUrl);
}

/**
 * A beat with each "src" that `names` maps given as what it maps to,
 * and everything else as it was: a picture taken in from a file or
 * from data is named in the beat by the name it is stored under, so
 * the story's beats keep neither a path on the person's computer nor
 * the picture's data.
 */
export function renameSrcs(
  beat: unknown,
  names: ReadonlyMap<string, string>,
): unknown {
  if (names.size === 0) {
    return beat;
  }
  const visit = (v: unknown): unknown => {
    if (Array.isArray(v)) {
      return v.map(visit);
    }
    if (typeof v !== "object" || v === null) {
      return v;
    }
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      out[k] = k === "library" ? x : visit(x);
    }
    const props = out.props;
    if (typeof props === "object" && props !== null && !Array.isArray(props)) {
      const src = (props as Record<string, unknown>).src;
      const name = typeof src === "string" ? names.get(src) : undefined;
      if (name !== undefined) {
        out.props = { ...props, src: name };
      }
    }
    return out;
  };
  return visit(beat);
}

/**
 * Why a file: address is not one the server reads, or null: only an
 * absolute one, file:///Users/ada/rex.jpg, on no other host.
 */
export function fileAddressProblem(src: string): string | null {
  return /^file:\/\/(localhost)?\//i.test(src)
    ? null
    : "it is not a whole file address; give the file's absolute path, as file:///Users/ada/rex.jpg";
}

/** The name a picture read from a file: address is stored under. */
export function fileImageName(src: string): string {
  const last = src.split(/[?#]/)[0]!.split("/").pop() ?? "";
  let file = last;
  try {
    file = decodeURIComponent(last);
  } catch {
    // Not percent-encoded as a URL is: named as written.
  }
  return imageName(file);
}

/** The types a picture given as data may say it is. */
const DATA_TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
]);

/**
 * A picture's bytes from its data as MCP's image content gives it:
 * base64, and a type that says it is one of the four taken. Whether the
 * bytes are a picture is checked after, as every picture's are.
 */
export function pictureData(
  mimeType: string,
  data: string,
): Uint8Array | { error: string } {
  if (!DATA_TYPES.has(mimeType.trim().toLowerCase())) {
    return {
      error: `its type is "${mimeType.slice(0, 40)}"; a picture is image/png, image/jpeg, image/gif or image/webp`,
    };
  }
  const clean = data.replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) {
    return { error: "its data is not base64" };
  }
  if (clean.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    return {
      error: `it is ${mb((clean.length * 3) / 4)}, more than the ${mb(MAX_IMAGE_BYTES)} a picture may be; make it smaller`,
    };
  }
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

/**
 * A picture's bytes from a data: URL, data:image/png;base64,…, or why
 * it is not one. Never says the data back.
 */
export function dataUrlBytes(src: string): Uint8Array | { error: string } {
  const m = /^data:([^,;]*)((?:;[^,;]*)*),/i.exec(src);
  if (m === null || !/;base64$/i.test(m[2]!)) {
    return {
      error:
        "a picture's data: URL is data:image/png;base64, then its bytes in base64 (or image/jpeg, image/gif or image/webp)",
    };
  }
  return pictureData(m[1]!, src.slice(m[0].length));
}

/**
 * A picture's bytes from what scene_picture is given: an image another
 * tool returned, {"type": "image", "data", "mimeType"}, as MCP's image
 * content is, or a data: URL. Never says the data back.
 */
export function imageContentBytes(
  image: unknown,
): Uint8Array | { error: string } {
  if (typeof image === "string") {
    return addressKind(image) === "data"
      ? dataUrlBytes(image)
      : {
          error: `a string is a data: URL, data:image/png;base64,…; ${addressKind(image) === undefined ? "a name is a picture the story holds already" : 'an address goes straight in an Image\'s "src"'}`,
        };
  }
  if (typeof image === "object" && image !== null && !Array.isArray(image)) {
    const o = image as Record<string, unknown>;
    if (
      o.type === "image" &&
      typeof o.data === "string" &&
      typeof o.mimeType === "string"
    ) {
      return pictureData(o.mimeType, o.data);
    }
  }
  return {
    error:
      'give an image another tool returned, {"type": "image", "data": "<base64>", "mimeType": "image/png"}, as it is, or a data: URL',
  };
}

/** The name a picture given as data is stored under: a short digest. */
export function dataImageName(hex: string): string {
  return `picture-${hex.slice(0, 10)}`;
}

/** The most characters a picture's name may have. */
export const IMAGE_NAME_MAX = 64;

/**
 * Why a name cannot be given to a picture by scene_picture or
 * `vizmode image --name`, or null: a word or a few, joined by dashes,
 * that cannot be taken for an address.
 */
export function imageNameProblem(name: string): string | null {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) &&
    name.length <= IMAGE_NAME_MAX
    ? null
    : `"${name.slice(0, IMAGE_NAME_MAX)}" cannot name a picture: use a word or two joined by dashes, such as "my-dog": letters, digits, dashes, dots and underscores, up to ${IMAGE_NAME_MAX} characters`;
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
    .slice(0, IMAGE_NAME_MAX)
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
