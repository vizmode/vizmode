/**
 * Writes an MP4 file from encoded samples: H.264 video, AAC audio and a
 * caption track, with its index at the front (faststart), so it plays
 * as it downloads.
 *
 * The layout follows what ffmpeg writes for the local server's videos
 * (host-local's video.ts), so both make the same kind of file: the
 * captions are a 3GPP timed-text track (`tx3g`, ffmpeg's mov_text),
 * which QuickTime, Safari, iOS, VLC and ffmpeg read; the color is
 * tagged BT.709 as HD video is; and the title and description go where
 * players look for them.
 *
 * Everything is built in memory: a story's video is megabytes, not
 * gigabytes, and this needs no file system, so it runs in a sandboxed
 * page as well as in Node.
 */

/** A sample of a track, in its decode order. */
export interface Mp4Sample {
  readonly data: Uint8Array;
  /** When it shows, in the track's timescale. */
  readonly time: number;
  /** How long it lasts, in the track's timescale. */
  readonly duration: number;
  /** Whether a player can start decoding here. */
  readonly key: boolean;
}

/** How a picture's colors are to be read, as ISO/IEC 23091-2 numbers them. */
export interface Mp4Color {
  readonly primaries: number;
  readonly transfer: number;
  readonly matrix: number;
  readonly fullRange: boolean;
}

/** HD video's colors, which players assume, as the local videos are tagged. */
export const BT709: Mp4Color = {
  primaries: 1,
  transfer: 1,
  matrix: 1,
  fullRange: false,
};

export interface Mp4Video {
  readonly width: number;
  readonly height: number;
  /** Units a second that the samples' times count. */
  readonly timescale: number;
  /** The encoder's AVCDecoderConfigurationRecord (`avcC`). */
  readonly config: Uint8Array;
  readonly color?: Mp4Color;
  readonly samples: readonly Mp4Sample[];
}

export interface Mp4Audio {
  readonly sampleRate: number;
  readonly channels: number;
  /** The encoder's AudioSpecificConfig. */
  readonly config: Uint8Array;
  /** Bits a second, as the encoder was asked for. */
  readonly bitrate: number;
  /**
   * Samples the encoder put before the sound begins (its priming), which
   * a player skips so the sound stays in step with the picture.
   */
  readonly priming?: number;
  /**
   * How many samples of sound play, after the priming: the encoder pads
   * its last frame, which a player stops short of. All of them if absent.
   */
  readonly length?: number;
  /** Its samples, timed in samples of sound (the timescale is the rate). */
  readonly samples: readonly Mp4Sample[];
}

/** A caption on screen from `start` to `end`, in seconds. */
export interface Mp4Cue {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

export interface Mp4Input {
  readonly video: Mp4Video;
  readonly audio?: Mp4Audio;
  readonly captions?: readonly Mp4Cue[];
  readonly title?: string;
  readonly description?: string;
}

/** The movie's own timescale, for durations the tracks share. */
const MOVIE_TIMESCALE = 1000;

/** The captions' timescale: milliseconds. */
const TEXT_TIMESCALE = 1000;

/** Writes the file. */
export function mp4(input: Mp4Input): Uint8Array {
  for (const samples of [input.video.samples, input.audio?.samples ?? []]) {
    for (const s of samples) {
      if (
        !Number.isSafeInteger(s.time) ||
        !Number.isSafeInteger(s.duration) ||
        s.time < 0 ||
        s.duration < 0
      ) {
        throw new Error(
          `a sample at ${s.time} lasting ${s.duration} is not timed in whole units`,
        );
      }
    }
  }
  const tracks: Track[] = [videoTrack(input.video)];
  if (input.audio !== undefined && input.audio.samples.length > 0) {
    tracks.push(audioTrack(input.audio));
  }
  if (input.captions !== undefined) {
    const text = textTrack(input.captions);
    if (text !== null) {
      tracks.push(text);
    }
  }
  tracks.forEach((t, i) => (t.id = i + 1));
  const chunks = interleave(tracks);
  const head = ftyp();
  // The index names where each chunk lies in the file, which depends on
  // the index's own size, so it is written once to measure and again.
  let moovBytes = moov(tracks, input, chunks, 0);
  const start = head.length + moovBytes.length + 8;
  moovBytes = moov(tracks, input, chunks, start);
  const payload = chunks.reduce((n, c) => n + c.bytes, 0);
  if (start + payload > 0xffff_ffff) {
    throw new Error("a video over 4 GB is more than this writer makes");
  }
  const out = new Uint8Array(start + payload);
  out.set(head, 0);
  out.set(moovBytes, head.length);
  const view = new DataView(out.buffer);
  view.setUint32(head.length + moovBytes.length, 8 + payload);
  out.set(ascii("mdat"), head.length + moovBytes.length + 4);
  let at = start;
  for (const chunk of chunks) {
    for (const s of chunk.track.samples.slice(
      chunk.first,
      chunk.first + chunk.count,
    )) {
      out.set(s.data, at);
      at += s.data.length;
    }
  }
  return out;
}

interface Track {
  id: number;
  readonly kind: "video" | "audio" | "text";
  readonly timescale: number;
  readonly samples: readonly Mp4Sample[];
  /** Where in its own time the track starts showing (an edit list). */
  readonly start: number;
  /** Its length in its own time, from `start`. */
  readonly duration: number;
  readonly entry: Uint8Array;
  readonly handler: { readonly type: string; readonly name: string };
  readonly header: Uint8Array;
  readonly size?: { readonly width: number; readonly height: number };
  /** Composition offsets, when samples show in another order than decoded. */
  readonly offsets: readonly number[] | null;
  /** Decode times, from 0, in order. */
  readonly decode: readonly number[];
}

function videoTrack(v: Mp4Video): Track {
  // Decode times are the show times in order. A sample that shows after
  // others decoded later is offset; shifting every decode time back by
  // the largest lead keeps every offset positive, and the edit list
  // starts the track where its first picture shows.
  const shows = v.samples.map((s) => s.time);
  const sorted = [...shows].sort((a, b) => a - b);
  const lead = Math.max(0, ...sorted.map((t, i) => t - shows[i]!));
  const reordered = shows.some((t, i) => t !== sorted[i]);
  const first = sorted[0] ?? 0;
  const decode = sorted.map((t) => t - first);
  const offsets = reordered
    ? shows.map((t, i) => t - first - decode[i]! + lead)
    : null;
  const end =
    v.samples.length === 0
      ? 0
      : Math.max(...v.samples.map((s) => s.time + s.duration)) - first;
  return {
    id: 0,
    kind: "video",
    timescale: v.timescale,
    samples: v.samples,
    start: reordered ? lead : 0,
    duration: end,
    entry: avc1(v),
    handler: { type: "vide", name: "VideoHandler" },
    header: fullBox("vmhd", 0, 1, u16(0), u16(0), u16(0), u16(0)),
    size: { width: v.width, height: v.height },
    offsets,
    decode,
  };
}

function audioTrack(a: Mp4Audio): Track {
  const priming = a.priming ?? 0;
  const decode = a.samples.map((s) => s.time - (a.samples[0]?.time ?? 0));
  const total = a.samples.reduce((n, s) => n + s.duration, 0);
  return {
    id: 0,
    kind: "audio",
    timescale: a.sampleRate,
    samples: a.samples,
    start: priming,
    duration: Math.max(0, Math.min(total - priming, a.length ?? Infinity)),
    entry: mp4a(a),
    handler: { type: "soun", name: "SoundHandler" },
    header: fullBox("smhd", 0, 0, u16(0), u16(0)),
    offsets: null,
    decode,
  };
}

/**
 * Captions as timed text: one sample per caption, and an empty one for
 * each gap, since a text track's samples run end to end.
 */
function textTrack(cues: readonly Mp4Cue[]): Track | null {
  const ms = (s: number) => Math.max(0, Math.round(s * TEXT_TIMESCALE));
  const sorted = cues
    .map((c) => ({ start: ms(c.start), end: ms(c.end), text: c.text }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start);
  if (sorted.length === 0) {
    return null;
  }
  const samples: Mp4Sample[] = [];
  let at = 0;
  for (const c of sorted) {
    const start = Math.max(c.start, at);
    if (start > at) {
      samples.push({
        data: textSample(""),
        time: at,
        duration: start - at,
        key: true,
      });
    }
    if (c.end > start) {
      samples.push({
        data: textSample(c.text.replace(/\s+/g, " ").trim()),
        time: start,
        duration: c.end - start,
        key: true,
      });
      at = c.end;
    }
  }
  return {
    id: 0,
    kind: "text",
    timescale: TEXT_TIMESCALE,
    samples,
    start: 0,
    duration: at,
    entry: tx3g(),
    handler: { type: "sbtl", name: "SubtitleHandler" },
    header: fullBox("nmhd", 0, 0),
    offsets: null,
    decode: samples.map((s) => s.time),
  };
}

/** A timed-text sample: the text's length in bytes, then its UTF-8. */
function textSample(text: string): Uint8Array {
  const bytes = new TextEncoder().encode(text);
  return concat(u16(bytes.length), bytes);
}

/** A run of one track's samples, stored together. */
interface Chunk {
  readonly track: Track;
  readonly first: number;
  readonly count: number;
  readonly bytes: number;
  /** Where it lies in the file, once known. */
  offset: number;
}

/**
 * Lays the tracks' samples out a second at a time, each track's second
 * beside the others', so a player reading from the front finds picture,
 * sound and captions together.
 */
function interleave(tracks: readonly Track[]): Chunk[] {
  const chunks: Chunk[] = [];
  const next = tracks.map(() => 0);
  for (
    let second = 1;
    next.some((n, i) => n < tracks[i]!.samples.length);
    second++
  ) {
    tracks.forEach((track, i) => {
      const first = next[i]!;
      let count = 0;
      let bytes = 0;
      while (
        first + count < track.samples.length &&
        track.decode[first + count]! < second * track.timescale
      ) {
        bytes += track.samples[first + count]!.data.length;
        count++;
      }
      if (count > 0) {
        chunks.push({ track, first, count, bytes, offset: 0 });
        next[i] = first + count;
      }
    });
  }
  return chunks;
}

function moov(
  tracks: readonly Track[],
  input: Mp4Input,
  chunks: readonly Chunk[],
  start: number,
): Uint8Array {
  let at = start;
  for (const c of chunks) {
    c.offset = at;
    at += c.bytes;
  }
  const movie = (t: Track) =>
    Math.round((t.duration * MOVIE_TIMESCALE) / t.timescale);
  const duration = Math.max(...tracks.map(movie));
  return box(
    "moov",
    fullBox(
      "mvhd",
      0,
      0,
      u32(0),
      u32(0),
      u32(MOVIE_TIMESCALE),
      u32(duration),
      u32(0x0001_0000),
      u16(0x0100),
      new Uint8Array(10),
      matrix(),
      new Uint8Array(24),
      u32(tracks.length + 1),
    ),
    ...tracks.map((t) => trak(t, movie(t), chunks)),
    udta(input),
  );
}

function trak(
  t: Track,
  duration: number,
  chunks: readonly Chunk[],
): Uint8Array {
  const parts = [
    fullBox(
      "tkhd",
      0,
      3,
      u32(0),
      u32(0),
      u32(t.id),
      u32(0),
      u32(duration),
      new Uint8Array(8),
      u16(0),
      // The alternate group, numbered as ffmpeg numbers it.
      u16(t.kind === "audio" ? 1 : 0),
      u16(t.kind === "audio" ? 0x0100 : 0),
      u16(0),
      matrix(),
      u32((t.size?.width ?? 0) * 0x1_0000),
      u32((t.size?.height ?? 0) * 0x1_0000),
    ),
  ];
  if (
    t.start !== 0 ||
    t.duration < t.samples.reduce((n, s) => n + s.duration, 0)
  ) {
    parts.push(
      box(
        "edts",
        fullBox(
          "elst",
          0,
          0,
          u32(1),
          u32(duration),
          u32(t.start),
          u16(1),
          u16(0),
        ),
      ),
    );
  }
  const own = chunks.filter((c) => c.track === t);
  parts.push(
    box(
      "mdia",
      fullBox(
        "mdhd",
        0,
        0,
        u32(0),
        u32(0),
        u32(t.timescale),
        u32(t.samples.reduce((n, s) => n + s.duration, 0)),
        // "und", an undetermined language, packed as ISO 639-2 letters.
        u16(0x55c4),
        u16(0),
      ),
      fullBox(
        "hdlr",
        0,
        0,
        u32(0),
        ascii(t.handler.type),
        new Uint8Array(12),
        utf8z(t.handler.name),
      ),
      box(
        "minf",
        t.header,
        box("dinf", fullBox("dref", 0, 0, u32(1), fullBox("url ", 0, 1))),
        box("stbl", ...sampleTables(t, own)),
      ),
    ),
  );
  return box("trak", ...parts);
}

function sampleTables(t: Track, chunks: readonly Chunk[]): Uint8Array[] {
  const tables = [fullBox("stsd", 0, 0, u32(1), t.entry)];
  tables.push(fullBox("stts", 0, 0, ...runs(t.samples.map((s) => s.duration))));
  if (t.offsets !== null) {
    tables.push(fullBox("ctts", 0, 0, ...runs(t.offsets)));
  }
  if (t.kind === "video" && t.samples.some((s) => !s.key)) {
    const keys = t.samples.flatMap((s, i) => (s.key ? [i + 1] : []));
    tables.push(fullBox("stss", 0, 0, u32(keys.length), ...keys.map(u32)));
  }
  // Chunks with as many samples as the one before share a row.
  const rows: [number, number][] = [];
  chunks.forEach((c, i) => {
    if (rows.at(-1)?.[1] !== c.count) {
      rows.push([i + 1, c.count]);
    }
  });
  tables.push(
    fullBox(
      "stsc",
      0,
      0,
      u32(rows.length),
      ...rows.flatMap(([first, count]) => [u32(first), u32(count), u32(1)]),
    ),
    fullBox(
      "stsz",
      0,
      0,
      u32(0),
      u32(t.samples.length),
      ...t.samples.map((s) => u32(s.data.length)),
    ),
    fullBox(
      "stco",
      0,
      0,
      u32(chunks.length),
      ...chunks.map((c) => u32(c.offset)),
    ),
  );
  return tables;
}

/** Run-length pairs of equal values, as stts and ctts store them. */
function runs(values: readonly number[]): Uint8Array[] {
  const pairs: [number, number][] = [];
  for (const v of values) {
    const last = pairs.at(-1);
    if (last?.[1] === v) {
      last[0]++;
    } else {
      pairs.push([1, v]);
    }
  }
  return [u32(pairs.length), ...pairs.flatMap(([n, v]) => [u32(n), u32(v)])];
}

function avc1(v: Mp4Video): Uint8Array {
  const c = v.color ?? BT709;
  return box(
    "avc1",
    new Uint8Array(6),
    u16(1),
    new Uint8Array(16),
    u16(v.width),
    u16(v.height),
    u32(0x0048_0000),
    u32(0x0048_0000),
    u32(0),
    u16(1),
    new Uint8Array(32),
    u16(0x0018),
    u16(0xffff),
    box("avcC", v.config),
    box(
      "colr",
      ascii("nclx"),
      u16(c.primaries),
      u16(c.transfer),
      u16(c.matrix),
      new Uint8Array([c.fullRange ? 0x80 : 0]),
    ),
  );
}

function mp4a(a: Mp4Audio): Uint8Array {
  const descriptor = (tag: number, ...parts: Uint8Array[]) => {
    const body = concat(...parts);
    if (body.length > 0x7f) {
      throw new Error("an audio descriptor this long is not expected");
    }
    return concat(new Uint8Array([tag, body.length]), body);
  };
  const es = descriptor(
    0x03,
    u16(0),
    new Uint8Array([0]),
    descriptor(
      0x04,
      // MPEG-4 audio, an audio stream.
      new Uint8Array([0x40, 0x15, 0, 0, 0]),
      u32(a.bitrate),
      u32(a.bitrate),
      descriptor(0x05, a.config),
    ),
    descriptor(0x06, new Uint8Array([0x02])),
  );
  return box(
    "mp4a",
    new Uint8Array(6),
    u16(1),
    new Uint8Array(8),
    u16(a.channels),
    u16(16),
    u16(0),
    u16(0),
    u32(a.sampleRate * 0x1_0000),
    fullBox("esds", 0, 0, es),
  );
}

/**
 * The timed-text sample entry, as ffmpeg's mov_text writes it: text
 * centered at the bottom, white on nothing, in a sans face.
 */
function tx3g(): Uint8Array {
  return box(
    "tx3g",
    new Uint8Array(6),
    u16(1),
    // Display flags; centered, at the bottom.
    u32(0),
    new Uint8Array([0x01, 0xff]),
    // The background, black and clear.
    new Uint8Array([0, 0, 0, 0xff]),
    // The default text box (none), then the default style: from 0 to 0,
    // font 1, plain, 16 point, white.
    new Uint8Array(8),
    u16(0),
    u16(0),
    u16(1),
    new Uint8Array([0, 0x10, 0xff, 0xff, 0xff, 0xff]),
    box("ftab", u16(1), u16(1), new Uint8Array([5]), ascii("Arial")),
  );
}

/** The story's title and description, where players show them. */
function udta(input: Mp4Input): Uint8Array {
  const items: Uint8Array[] = [];
  const item = (name: string, value: string | undefined) => {
    if (value !== undefined && value !== "") {
      const type = new Uint8Array([0xa9, ...ascii(name)]);
      items.push(
        rawBox(
          type,
          box("data", u32(1), u32(0), new TextEncoder().encode(value)),
        ),
      );
    }
  };
  item("nam", input.title);
  item("cmt", input.description);
  if (items.length === 0) {
    return new Uint8Array(0);
  }
  return box(
    "udta",
    fullBox(
      "meta",
      0,
      0,
      fullBox(
        "hdlr",
        0,
        0,
        u32(0),
        ascii("mdir"),
        ascii("appl"),
        new Uint8Array(9),
      ),
      box("ilst", ...items),
    ),
  );
}

function ftyp(): Uint8Array {
  return box("ftyp", ascii("isom"), u32(0x200), ascii("isomiso2avc1mp41"));
}

/** The identity transform, as every track and the movie carry it. */
function matrix(): Uint8Array {
  return concat(
    ...[0x0001_0000, 0, 0, 0, 0x0001_0000, 0, 0, 0, 0x4000_0000].map(u32),
  );
}

function box(type: string, ...parts: Uint8Array[]): Uint8Array {
  return rawBox(ascii(type), ...parts);
}

function rawBox(type: Uint8Array, ...parts: Uint8Array[]): Uint8Array {
  const body = concat(...parts);
  return concat(u32(8 + body.length), type, body);
}

function fullBox(
  type: string,
  version: number,
  flags: number,
  ...parts: Uint8Array[]
): Uint8Array {
  return box(
    type,
    u32(((version & 0xff) << 24) | (flags & 0xff_ffff)),
    ...parts,
  );
}

function u16(n: number): Uint8Array {
  return new Uint8Array([(n >>> 8) & 0xff, n & 0xff]);
}

function u32(n: number): Uint8Array {
  if (!Number.isInteger(n) || n < 0 || n > 0xffff_ffff) {
    throw new Error(`${n} does not fit in 32 bits`);
  }
  return new Uint8Array([
    n >>> 24,
    (n >>> 16) & 0xff,
    (n >>> 8) & 0xff,
    n & 0xff,
  ]);
}

function ascii(s: string): Uint8Array {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function utf8z(s: string): Uint8Array {
  return concat(new TextEncoder().encode(s), new Uint8Array(1));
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
