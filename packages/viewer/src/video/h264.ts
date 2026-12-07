/**
 * H.264 as an encoder writes it in Annex B (start codes before each NAL
 * unit), turned into what an MP4 stores: the parameter sets once, in an
 * AVCDecoderConfigurationRecord (`avcC`), and each frame's NAL units
 * with their lengths before them.
 *
 * encode.ts asks the browser for Annex B rather than for MP4's own form,
 * because one browser's MP4 form can't be trusted. Safari's H.264
 * encoder until WebKit moved it into WebCore (September 2026, so in
 * Safari 26 and its iPadOS and iOS) copies each frame in MP4's form as though
 * VideoToolbox had handed it over in one piece of memory: from a frame
 * in several pieces it copies the first and then whatever lies past it.
 * Its Annex B path joins the pieces first. Reading every unit here also
 * proves each frame whole before a file is written.
 */

import type { Mp4Sample } from "./mp4.ts";

/** NAL unit types this reads (ITU-T H.264, table 7-1). */
export const NAL = {
  slice: 1,
  idr: 5,
  sei: 6,
  sps: 7,
  pps: 8,
  delimiter: 9,
} as const;

/** The type of a NAL unit, from its first byte. */
export function nalType(unit: Uint8Array): number {
  return (unit[0] ?? 0) & 0x1f;
}

/**
 * The NAL units of an Annex B frame, without their start codes. Throws
 * if the bytes don't begin with one, or a unit's header is malformed.
 */
export function annexB(bytes: Uint8Array): Uint8Array[] {
  // Where each unit begins, just after its 00 00 01.
  const starts: number[] = [];
  for (let i = 0; i + 2 < bytes.length; i++) {
    if (bytes[i] === 0 && bytes[i + 1] === 0 && bytes[i + 2] === 1) {
      starts.push(i + 3);
      i += 2;
    }
  }
  if (
    starts.length === 0 ||
    bytes.subarray(0, starts[0]! - 3).some((b) => b !== 0)
  ) {
    throw new Error("the encoder gave a frame that is not Annex B H.264");
  }
  const units = starts.map((body, k) => {
    let end = (starts[k + 1] ?? bytes.length + 3) - 3;
    // Zero bytes after a unit, a four-byte start code's first among
    // them, belong to no unit.
    while (end > body && bytes[end - 1] === 0) {
      end--;
    }
    return bytes.subarray(body, end);
  });
  for (const unit of units) {
    if (unit.length === 0 || (unit[0]! & 0x80) !== 0) {
      throw new Error("the encoder gave a frame with a malformed NAL unit");
    }
  }
  return units;
}

/** NAL units as an MP4 sample holds them: each after its length. */
export function lengthPrefixed(units: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(units.reduce((n, u) => n + 4 + u.length, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const unit of units) {
    view.setUint32(at, unit.length);
    out.set(unit, at + 4);
    at += 4 + unit.length;
  }
  return out;
}

/**
 * The AVCDecoderConfigurationRecord (ISO/IEC 14496-15, 5.3.3.1) for one
 * sequence and one picture parameter set, four-byte lengths, with the
 * chroma and bit depth fields the High profiles carry.
 */
export function avcConfig(sps: Uint8Array, pps: Uint8Array): Uint8Array {
  if (nalType(sps) !== NAL.sps || nalType(pps) !== NAL.pps || sps.length < 4) {
    throw new Error("the encoder's parameter sets are not H.264's");
  }
  const profile = sps[1]!;
  const head = [1, profile, sps[2]!, sps[3]!, 0xfc | 3, 0xe0 | 1];
  const tail: number[] = [];
  if (HIGH_PROFILES.has(profile)) {
    const { chroma, lumaDepth, chromaDepth } = highFields(sps);
    tail.push(0xfc | chroma, 0xf8 | lumaDepth, 0xf8 | chromaDepth, 0);
  }
  return Uint8Array.from([
    ...head,
    sps.length >> 8,
    sps.length & 0xff,
    ...sps,
    1,
    pps.length >> 8,
    pps.length & 0xff,
    ...pps,
    ...tail,
  ]);
}

/** The profiles whose avcC repeats their chroma format and bit depths. */
const HIGH_PROFILES = new Set([100, 110, 122, 144]);

/** The fields of a High profile's SPS that its avcC repeats. */
function highFields(sps: Uint8Array): {
  chroma: number;
  lumaDepth: number;
  chromaDepth: number;
} {
  const bits = new Bits(unescape(sps).subarray(4));
  bits.ue(); // seq_parameter_set_id
  const chroma = bits.ue();
  if (chroma === 3) {
    bits.bit(); // separate_colour_plane_flag
  }
  return { chroma, lumaDepth: bits.ue(), chromaDepth: bits.ue() };
}

/** A NAL unit's payload without its emulation prevention bytes. */
function unescape(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    if (i >= 2 && bytes[i] === 3 && bytes[i - 1] === 0 && bytes[i - 2] === 0) {
      continue;
    }
    out.push(bytes[i]!);
  }
  return Uint8Array.from(out);
}

/** Reads bits, and Exp-Golomb numbers, from the front. */
class Bits {
  readonly #bytes: Uint8Array;
  #at = 0;

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
  }

  bit(): number {
    const byte = this.#bytes[this.#at >> 3];
    if (byte === undefined) {
      throw new Error("the encoder's sequence parameter set ends early");
    }
    const b = (byte >> (7 - (this.#at & 7))) & 1;
    this.#at++;
    return b;
  }

  ue(): number {
    let zeros = 0;
    while (this.bit() === 0) {
      if (++zeros > 31) {
        throw new Error("the encoder's sequence parameter set is malformed");
      }
    }
    let value = 0;
    for (let i = 0; i < zeros; i++) {
      value = value * 2 + this.bit();
    }
    return 2 ** zeros - 1 + value;
  }
}

/** Two byte strings with the same bytes. */
export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * An encoder's Annex B frames, kept as MP4 samples in the order they
 * come (decode order, which a file must keep), with the parameter sets
 * taken out into the track's configuration. Each frame is checked: it
 * must hold a picture, a keyframe an IDR picture after the parameter
 * sets, and every keyframe's parameter sets must be the first's, since
 * the file names one configuration for the whole track.
 */
export class AvcSamples {
  readonly samples: Mp4Sample[] = [];
  #sps: Uint8Array | null = null;
  #pps: Uint8Array | null = null;

  /** Adds a frame; throws, in words for a person, if it isn't whole. */
  add(bytes: Uint8Array, key: boolean, time: number, duration: number): void {
    const units = annexB(bytes);
    const sps = units.find((u) => nalType(u) === NAL.sps);
    const pps = units.find((u) => nalType(u) === NAL.pps);
    if (sps !== undefined && pps !== undefined) {
      if (this.#sps === null || this.#pps === null) {
        this.#sps = sps.slice();
        this.#pps = pps.slice();
      } else if (!sameBytes(sps, this.#sps) || !sameBytes(pps, this.#pps)) {
        throw new Error(
          "the browser's video encoder changed its settings partway through the video",
        );
      }
    }
    const picture = units.filter((u) => !PARAMETERS.has(nalType(u)));
    const types = new Set(picture.map(nalType));
    if (!types.has(NAL.slice) && !types.has(NAL.idr)) {
      throw new Error(
        "the browser's video encoder gave a frame with no picture",
      );
    }
    if (key && (!types.has(NAL.idr) || this.#sps === null)) {
      throw new Error(
        "the browser's video encoder gave a keyframe a player can't start from",
      );
    }
    if (this.samples.length === 0 && !key) {
      throw new Error("the browser's video encoder began without a keyframe");
    }
    this.samples.push({ data: lengthPrefixed(picture), time, duration, key });
  }

  /** The track's AVCDecoderConfigurationRecord, once a keyframe has come. */
  config(): Uint8Array {
    if (this.#sps === null || this.#pps === null) {
      throw new Error("the browser's video encoder gave no parameter sets");
    }
    return avcConfig(this.#sps, this.#pps);
  }
}

/** Units an MP4 sample leaves out: parameter sets and delimiters. */
const PARAMETERS = new Set<number>([NAL.sps, NAL.pps, NAL.delimiter]);
