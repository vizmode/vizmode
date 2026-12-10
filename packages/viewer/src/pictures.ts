/**
 * A story's pictures as a viewer draws them, from their bytes.
 *
 * A picture is always the story's own bytes, which its source hands
 * over as it hands over narration (Source.picture). Where the viewer
 * runs decides how it shows them: in the site's sandboxed player,
 * whose CSP loads images only as data or blob, each picture becomes a
 * blob: URL made in the frame from its bytes (PictureUrls); in a
 * conversation, whose host may allow only data:, and in a drawing
 * rasterized as an image, which loads nothing from outside itself, a
 * data: URL (pictureDataUrl).
 */

import type { Picture } from "./source.ts";

/** The types a story's picture may be (core's images.ts). */
const TYPES: ReadonlySet<string> = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

/**
 * A picture's type: the one it was given, if it is one a story takes,
 * or the one its bytes' signature says, so a server's missing or
 * generic type never leaves it undrawn.
 */
export function pictureType(p: Picture): string {
  const type = p.type.split(";")[0]!.trim().toLowerCase();
  if (TYPES.has(type)) {
    return type;
  }
  const b = new Uint8Array(p.bytes, 0, Math.min(12, p.bytes.byteLength));
  const ascii = (at: number, n: number) =>
    String.fromCharCode(...b.subarray(at, at + n));
  if (b[0] === 0x89 && ascii(1, 3) === "PNG") {
    return "image/png";
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    return "image/jpeg";
  }
  if (ascii(0, 4) === "GIF8") {
    return "image/gif";
  }
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    return "image/webp";
  }
  return "application/octet-stream";
}

/** A picture as a data: URL, for a document that may load nothing else. */
export function pictureDataUrl(p: Picture): string {
  const bytes = new Uint8Array(p.bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return `data:${pictureType(p)};base64,${btoa(binary)}`;
}

/**
 * Blob: URLs for a document's pictures, made from their bytes: one for
 * each key, however often it is asked for, kept while the document may
 * draw the picture again (a viewer never drops one), and revoked when
 * the document goes (`revoke`).
 */
export class PictureUrls {
  readonly #urls = new Map<string, Promise<string>>();
  readonly #made: string[] = [];

  /** The picture `key`'s URL, from `load`'s bytes the first time. */
  url(key: string, load: () => Promise<Picture>): Promise<string> {
    let url = this.#urls.get(key);
    if (url === undefined) {
      url = load().then((p) => {
        const made = URL.createObjectURL(
          new Blob([p.bytes], { type: pictureType(p) }),
        );
        this.#made.push(made);
        return made;
      });
      this.#urls.set(key, url);
      // A failed load is tried again on the next call.
      url.catch(() => this.#urls.delete(key));
    }
    return url;
  }

  /** Lets every URL made go: no picture drawn from them draws again. */
  revoke(): void {
    for (const url of this.#made.splice(0)) {
      URL.revokeObjectURL(url);
    }
    this.#urls.clear();
  }
}
