/**
 * A finished MP4's rights, written into it after it is made: who made
 * it (©ART, "artist"), its copyright and license notice (cprt,
 * "copyright"), and its license's address (a freeform LICENSE tag), in
 * the movie's iTunes-style metadata (moov/udta/meta/ilst), where the
 * muxer already puts the title and description (mp4.ts) and where
 * players and ffprobe read them.
 *
 * Done to the file rather than by the muxer, because the page that
 * makes a published story's video is the one review froze with it,
 * whose code is as old as the story, while the page around it knows
 * the license now. Only the metadata changes: every other box is kept
 * byte for byte, and since the movie's index comes before its media
 * (faststart), every chunk offset (stco, co64) moves by what the
 * metadata grew.
 */

/** What a video's file says of its rights; each is left out when absent. */
export interface Mp4Rights {
  /** Who made it, as they asked to be credited. */
  readonly artist?: string;
  /** Its copyright and license notice, in words. */
  readonly copyright?: string;
  /** Its license's address (a Creative Commons deed). */
  readonly license?: string;
}

interface Box {
  readonly type: string;
  readonly start: number;
  /** Where its contents begin: after its size, type and any large size. */
  readonly body: number;
  readonly end: number;
}

/** The boxes in bytes[start, end), as an MP4 lays them end to end. */
function boxes(bytes: Uint8Array, start: number, end: number): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Box[] = [];
  let at = start;
  while (at + 8 <= end) {
    let size = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    let body = at + 8;
    if (size === 1) {
      if (at + 16 > end) {
        break;
      }
      size = Number(view.getBigUint64(at + 8));
      body = at + 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < body - at || at + size > end) {
      throw new Error(`the video's ${type} box runs past its container`);
    }
    out.push({ type, start: at, body, end: at + size });
    at += size;
  }
  return out;
}

const encoder = new TextEncoder();

function u32(n: number): Uint8Array {
  return new Uint8Array([
    n >>> 24,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff,
  ]);
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** A box of a type given as its four bytes, around its contents. */
function rawBox(type: Uint8Array, ...parts: Uint8Array[]): Uint8Array {
  const body = concat(...parts);
  return concat(u32(8 + body.length), type, body);
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  return rawBox(latin1(type), ...parts);
}

function latin1(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** An item's value: UTF-8 text (well-known type 1). */
function data(text: string): Uint8Array {
  return box("data", u32(1), u32(0), encoder.encode(text));
}

const ARTIST = "©ART";
const COPYRIGHT = "cprt";
const FREEFORM = "----";
const LICENSE_NAME = "LICENSE";

/** The ilst items the rights become. */
function items(rights: Mp4Rights): Uint8Array[] {
  const out: Uint8Array[] = [];
  if (rights.artist !== undefined && rights.artist !== "") {
    out.push(box(ARTIST, data(rights.artist)));
  }
  if (rights.copyright !== undefined && rights.copyright !== "") {
    out.push(box(COPYRIGHT, data(rights.copyright)));
  }
  if (rights.license !== undefined && rights.license !== "") {
    out.push(
      box(
        FREEFORM,
        box("mean", u32(0), latin1("com.apple.iTunes")),
        box("name", u32(0), latin1(LICENSE_NAME)),
        data(rights.license),
      ),
    );
  }
  return out;
}

/** Whether an ilst item is one the rights replace. */
function replaced(bytes: Uint8Array, item: Box): boolean {
  if (item.type === ARTIST || item.type === COPYRIGHT) {
    return true;
  }
  if (item.type !== FREEFORM) {
    return false;
  }
  const name = boxes(bytes, item.body, item.end).find((b) => b.type === "name");
  return (
    name !== undefined &&
    String.fromCharCode(...bytes.subarray(name.body + 4, name.end)) ===
      LICENSE_NAME
  );
}

/** A box rebuilt: its header, then its children with one changed or added. */
function rebuilt(
  bytes: Uint8Array,
  outer: Box,
  prefix: number,
  child: string,
  change: (found: Box | undefined) => Uint8Array,
): Uint8Array {
  const inner = boxes(bytes, outer.body + prefix, outer.end);
  const found = inner.find((b) => b.type === child);
  const parts = inner.map((b) =>
    b === found ? change(b) : bytes.subarray(b.start, b.end),
  );
  if (found === undefined) {
    parts.push(change(undefined));
  }
  return rawBox(
    bytes.subarray(outer.start + 4, outer.start + 8),
    bytes.subarray(outer.body, outer.body + prefix),
    ...parts,
  );
}

/** The metadata handler an ilst needs beside it, as the muxer writes it. */
const HANDLER = box(
  "hdlr",
  u32(0),
  u32(0),
  latin1("mdir"),
  latin1("appl"),
  new Uint8Array(9),
);

/** Adds `delta` to every chunk offset in a movie box, in place. */
function moveChunks(moov: Uint8Array, delta: number): void {
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const walk = (start: number, end: number) => {
    for (const b of boxes(moov, start, end)) {
      if (["trak", "mdia", "minf", "stbl"].includes(b.type)) {
        walk(b.body, b.end);
      } else if (b.type === "stco") {
        const count = view.getUint32(b.body + 4);
        for (let i = 0; i < count; i++) {
          const at = b.body + 8 + 4 * i;
          view.setUint32(at, view.getUint32(at) + delta);
        }
      } else if (b.type === "co64") {
        const count = view.getUint32(b.body + 4);
        for (let i = 0; i < count; i++) {
          const at = b.body + 8 + 8 * i;
          view.setBigUint64(at, view.getBigUint64(at) + BigInt(delta));
        }
      }
    }
  };
  const top = boxes(moov, 0, moov.length)[0]!;
  walk(top.body, top.end);
}

/**
 * The file with its rights written in, replacing any it said before;
 * the file as it was where there is nothing to write or no movie box.
 */
export function withRights(file: Uint8Array, rights: Mp4Rights): Uint8Array {
  const added = items(rights);
  if (added.length === 0) {
    return file;
  }
  const top = boxes(file, 0, file.length);
  const moov = top.find((b) => b.type === "moov");
  if (moov === undefined) {
    return file;
  }
  const ilst = (found: Box | undefined) =>
    found === undefined
      ? box("ilst", ...added)
      : rawBox(
          latin1("ilst"),
          ...boxes(file, found.body, found.end)
            .filter((item) => !replaced(file, item))
            .map((item) => file.subarray(item.start, item.end)),
          ...added,
        );
  const meta = (found: Box | undefined) =>
    found === undefined
      ? box("meta", u32(0), HANDLER, ilst(undefined))
      : rebuilt(file, found, 4, "ilst", ilst);
  const udta = (found: Box | undefined) =>
    found === undefined
      ? box("udta", meta(undefined))
      : rebuilt(file, found, 0, "meta", meta);
  const movie = rebuilt(file, moov, 0, "udta", udta);
  const delta = movie.length - (moov.end - moov.start);
  // The media after the movie box moves by what it grew.
  if (top.some((b) => b.type === "mdat" && b.start > moov.start)) {
    moveChunks(movie, delta);
  }
  return concat(file.subarray(0, moov.start), movie, file.subarray(moov.end));
}
