/**
 * Makes a story's MP4 in the browser, from the player that plays it:
 * the same frames, captions and sound the local server's video has
 * (core's video.ts plans and draws them for both), encoded with the
 * browser's own H.264 and AAC encoders (WebCodecs) and written by
 * mp4.ts.
 *
 * - **Picture.** Each frame is the player's SVG at its moment, drawn
 *   by the browser into a canvas, which the encoder takes as it is. A
 *   frame the same as the one before is not drawn again.
 * - **Sound.** Each line's audio is decoded and placed to the sample
 *   where the player says it, at its own level, a mono line in both
 *   ears as a browser plays it. The story's notes and Tones go beneath,
 *   dipped while a line is spoken, through the viewer's limiter: core's
 *   mixBlock, as the local video mixes them.
 * - **Captions.** A timed-text track by default, or drawn into the
 *   picture as the viewer draws them.
 *
 * It needs nothing from the network, so it runs in the sandboxed page
 * that plays the story (frame.ts), which hands the finished bytes to
 * the page around it.
 */

import type {
  StorySound,
  StoryVideo,
  VideoOptions,
  VideoProgress,
  VideoSource,
} from "@vizmode/core/video";
import {
  VIDEO_RATE,
  cueText,
  mixBlock,
  videoOf,
  videoOptions,
} from "@vizmode/core/video";
import {
  AHEAD,
  Late,
  SOUND,
  pictureConfig,
  seenWithin,
  soundSupported,
} from "./codec.ts";
import { AvcSamples } from "./h264.ts";
import type { Mp4Audio, Mp4Sample, Mp4Video } from "./mp4.ts";
import { BT709, mp4 } from "./mp4.ts";

/** A story as the page playing it holds it, with its narration's bytes. */
export interface PageVideoSource extends VideoSource {
  /** A line's audio by its asset key; a line whose audio fails is silent. */
  audio(key: string): Promise<ArrayBuffer>;
}

export interface MakeVideoOptions extends VideoOptions {
  /** Called as the work goes; `done` only grows. */
  readonly progress?: (p: VideoProgress) => void;
  /** Stops the work; the promise then rejects. */
  readonly signal?: AbortSignal;
}

/** A finished video, and what is in it. */
export interface MadeVideo {
  readonly bytes: Uint8Array;
  readonly frames: number;
  /** In seconds. */
  readonly duration: number;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly captions: VideoOptions["captions"];
  /** Lines with narration in the video, of all the story's lines. */
  readonly voiced: number;
  readonly lines: number;
  /** Frames the browser drew, the rest being the same as the one before. */
  readonly drawn: number;
  /** Seconds the work took, and in which parts. */
  readonly seconds: {
    readonly total: number;
    readonly picture: number;
    readonly sound: number;
  };
}

/** Why a browser cannot make a video, or null if it can. */
export async function videoUnsupported(
  options: VideoOptions = {},
): Promise<string | null> {
  const o = videoOptions(options);
  const height = Math.round((o.width * 9) / 16);
  if (
    typeof VideoEncoder === "undefined" ||
    typeof AudioEncoder === "undefined" ||
    typeof OfflineAudioContext === "undefined"
  ) {
    return "this browser cannot encode video; Chrome, Edge and Safari can";
  }
  if ((await pictureConfig(o.width, height, o.fps)) === null) {
    return "this browser cannot encode H.264 video at this size";
  }
  if (!(await soundSupported())) {
    return "this browser cannot encode AAC sound; Chrome, Edge and Safari can";
  }
  return null;
}

/** Makes the video. */
export async function makeVideo(
  source: PageVideoSource,
  options: MakeVideoOptions = {},
): Promise<MadeVideo> {
  const started = performance.now();
  const o = videoOptions(options);
  const unsupported = await videoUnsupported(o);
  if (unsupported !== null) {
    throw new Error(unsupported);
  }
  const video = videoOf(source, o);
  const { plan } = video;
  options.progress?.({ done: 0, total: plan.frames, message: "drawing" });
  // The narration is fetched and decoded while the frames are drawn.
  const voice = decodeNarration(video, source);
  voice.catch(() => undefined);
  const picture = await encodePicture(video, options);
  const pictured = performance.now();
  options.progress?.({
    done: plan.frames,
    total: plan.frames,
    message: "mixing the sound",
  });
  const lines = await voice;
  // The story's own sound is asked for once every frame is drawn, since
  // drawing a frame notes the Tones it sounds.
  const sound = video.sound(VIDEO_RATE);
  const audio =
    lines.length === 0 && sound === null
      ? undefined
      : await encodeSound(mix(video, lines, sound), options.signal);
  const bytes = mp4({
    video: picture.track,
    ...(audio === undefined ? {} : { audio }),
    ...(video.captions === "soft"
      ? { captions: plan.cues.map((c) => ({ ...c, text: cueText(c) })) }
      : {}),
    ...(video.title === undefined ? {} : { title: video.title }),
    ...(video.description === undefined
      ? {}
      : { description: video.description }),
  });
  const done = performance.now();
  return {
    bytes,
    frames: plan.frames,
    duration: plan.duration,
    width: video.width,
    height: video.height,
    fps: video.fps,
    captions: video.captions,
    voiced: plan.narration.length,
    lines: plan.narration.length + plan.unvoiced.length,
    drawn: picture.drawn,
    seconds: {
      total: (done - started) / 1000,
      picture: (pictured - started) / 1000,
      sound: (done - pictured) / 1000,
    },
  };
}

/** Keyframes every two seconds, so scrubbing in a player is quick. */
const KEY_SECONDS = 2;

/**
 * Seconds, with the page in sight, an encoder may hold frames without
 * giving any back before the video is given up: an encoder that has
 * stopped answering would otherwise leave the progress bar standing
 * forever.
 */
const STALL_SECONDS = 30;

/**
 * Draws and encodes every frame, in order, into H.264 samples timed in
 * frames (a thousand units a frame), kept in the order the encoder gives
 * them, which is the order a player decodes them in.
 */
async function encodePicture(
  video: StoryVideo,
  options: MakeVideoOptions,
): Promise<{ track: Mp4Video; drawn: number }> {
  const { width, height, fps } = video;
  const total = video.plan.frames;
  const config = await pictureConfig(width, height, fps);
  if (config === null) {
    throw new Error("this browser cannot encode H.264 video at this size");
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d", { alpha: false });
  if (g === null) {
    throw new Error("the browser gave no canvas to draw the video's frames in");
  }
  const track = new AvcSamples();
  // Set by the encoder's callbacks, which the checks below can't see.
  const failure: { error: Error | null } = { error: null };
  const encoder = new VideoEncoder({
    output: (chunk) => {
      if (failure.error !== null) {
        return;
      }
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      try {
        track.add(
          data,
          chunk.type === "key",
          Math.round((chunk.timestamp * fps) / 1e6) * 1000,
          1000,
        );
      } catch (err) {
        failure.error = err instanceof Error ? err : new Error(String(err));
      }
    },
    error: (e) => {
      failure.error = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure(config);
  const image = new Image();
  let last = "";
  let drawn = 0;
  try {
    for (let k = 0; k < total; k++) {
      if (options.signal?.aborted === true) {
        throw new Error("the video was cancelled");
      }
      if (failure.error !== null) {
        throw failure.error;
      }
      const svg = await video.frame(k);
      // A frame the same as the one before is encoded again but not
      // drawn again: every frame is kept, at a constant rate, as the
      // local video has them.
      if (svg !== last) {
        await drawSvg(image, svg, g, width, height).catch((err: unknown) => {
          throw new Error(
            `${video.describe(k)} could not be drawn: ${err instanceof Error ? err.message : String(err)}`,
            { cause: err },
          );
        });
        last = svg;
        drawn++;
      }
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((k * 1e6) / fps),
        duration: Math.round(1e6 / fps),
      });
      encoder.encode(frame, { keyFrame: k % (fps * KEY_SECONDS) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > AHEAD && failure.error === null) {
        await dequeued(encoder);
      }
      if ((k + 1) % fps === 0 && k + 1 < total) {
        options.progress?.({
          done: k + 1,
          total,
          message: `frame ${k + 1} of ${total}`,
        });
      }
    }
    await answered(encoder.flush());
  } finally {
    if (encoder.state !== "closed") {
      encoder.close();
    }
  }
  if (failure.error !== null) {
    throw failure.error;
  }
  if (track.samples.length !== total) {
    throw new Error(
      `the browser's video encoder gave back ${track.samples.length} of the video's ${total} frames`,
    );
  }
  return {
    track: {
      width,
      height,
      timescale: fps * 1000,
      config: track.config(),
      // Browsers report the colors of the frames they were given, not
      // of the stream they made (Safari calls a limited-range stream
      // full range), so the file says what HD video is and players
      // assume, as the local videos do.
      color: BT709,
      samples: track.samples,
    },
    drawn,
  };
}

/** Draws an SVG document into the canvas, as the browser rasterizes it. */
async function drawSvg(
  image: HTMLImageElement,
  svg: string,
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
): Promise<void> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    image.src = url;
    await image.decode();
    g.drawImage(image, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Settles once the encoder has taken a frame off its queue. */
function dequeued(encoder: VideoEncoder | AudioEncoder): Promise<void> {
  return answered(
    new Promise((resolve) =>
      encoder.addEventListener("dequeue", () => resolve(), { once: true }),
    ),
  );
}

/** The encoder's promise, or a rejection if it doesn't settle in time. */
function answered<T>(work: Promise<T>): Promise<T> {
  return seenWithin(work, STALL_SECONDS).catch((err: unknown) => {
    throw err instanceof Late
      ? new Error(
          "the browser's encoder stopped answering; this browser can't make the video",
        )
      : err;
  });
}

function bytesOf(source: AllowSharedBufferSource): Uint8Array {
  return ArrayBuffer.isView(source)
    ? new Uint8Array(
        source.buffer.slice(
          source.byteOffset,
          source.byteOffset + source.byteLength,
        ) as ArrayBuffer,
      )
    : new Uint8Array((source as ArrayBuffer).slice(0));
}

/** A line's decoded sound, and the sample of the story it starts at. */
interface PlacedLine {
  readonly at: number;
  readonly channels: readonly Float32Array[];
}

/**
 * Each voiced line's audio, decoded at the mix's rate, once per take
 * however many lines share it. A line whose audio cannot be had is
 * silent, as the player leaves it.
 */
async function decodeNarration(
  video: StoryVideo,
  source: PageVideoSource,
): Promise<PlacedLine[]> {
  const context = new OfflineAudioContext({
    numberOfChannels: 2,
    length: 1,
    sampleRate: VIDEO_RATE,
  });
  const takes = new Map<string, Promise<Float32Array[] | null>>();
  const decode = async (key: string): Promise<Float32Array[] | null> => {
    try {
      const buffer = await context.decodeAudioData(await source.audio(key));
      return Array.from({ length: buffer.numberOfChannels }, (_, c) =>
        buffer.getChannelData(c),
      );
    } catch {
      return null;
    }
  };
  const placed: PlacedLine[] = [];
  for (const line of video.plan.narration) {
    let take = takes.get(line.audio);
    if (take === undefined) {
      take = decode(line.audio);
      takes.set(line.audio, take);
    }
    const channels = await take;
    if (channels !== null) {
      placed.push({ at: Math.round(line.at * VIDEO_RATE), channels });
    }
  }
  return placed;
}

/**
 * The whole sound track as interleaved stereo samples: the lines summed
 * where they start, each at its own level, then the story's sound mixed
 * beneath, a second at a time, as the local video mixes it.
 */
function mix(
  video: StoryVideo,
  lines: readonly PlacedLine[],
  sound: StorySound | null,
): Float32Array {
  const total = Math.round(video.plan.duration * VIDEO_RATE);
  const out = new Float32Array(2 * total);
  for (const line of lines) {
    const left = line.channels[0]!;
    // A mono line sounds in both ears at its full level.
    const right = line.channels[1] ?? left;
    const n = Math.min(left.length, total - line.at);
    for (let i = 0; i < n; i++) {
      out[2 * (line.at + i)]! += left[i]!;
      out[2 * (line.at + i) + 1]! += right[i]!;
    }
  }
  for (let from = 0; from < total; from += VIDEO_RATE) {
    const n = Math.min(VIDEO_RATE, total - from);
    mixBlock(out.subarray(2 * from, 2 * (from + n)), n, from, sound);
  }
  return out;
}

/** AAC frames carry this many samples each. */
const AAC_FRAME = 1024;

/** Encodes the sound track to AAC samples timed in samples of sound. */
async function encodeSound(
  stereo: Float32Array,
  signal: AbortSignal | undefined,
): Promise<Mp4Audio> {
  const total = stereo.length / 2;
  const samples: Mp4Sample[] = [];
  let config: Uint8Array | null = null;
  // Set by the encoder's error callback, which the checks below can't see.
  const failure: { error: Error | null } = { error: null };
  const encoder = new AudioEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({
        data,
        time: Math.round((chunk.timestamp * VIDEO_RATE) / 1e6),
        duration: AAC_FRAME,
        key: true,
      });
      const description = meta?.decoderConfig?.description;
      if (description !== undefined && config === null) {
        config = audioSpecificConfig(bytesOf(description));
      }
    },
    error: (e) => {
      failure.error = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure(SOUND);
  const priming = await primingOf();
  const block = 16 * AAC_FRAME;
  try {
    for (let from = 0; from < total; from += block) {
      if (signal?.aborted === true) {
        throw new Error("the video was cancelled");
      }
      if (failure.error !== null) {
        throw failure.error;
      }
      const n = Math.min(block, total - from);
      const planar = new Float32Array(2 * n);
      for (let i = 0; i < n; i++) {
        planar[i] = stereo[2 * (from + i)]!;
        planar[n + i] = stereo[2 * (from + i) + 1]!;
      }
      const data = new AudioData({
        format: "f32-planar",
        sampleRate: VIDEO_RATE,
        numberOfFrames: n,
        numberOfChannels: 2,
        timestamp: Math.round((from * 1e6) / VIDEO_RATE),
        data: planar,
      });
      encoder.encode(data);
      data.close();
      while (encoder.encodeQueueSize > AHEAD && failure.error === null) {
        await dequeued(encoder);
      }
    }
    await answered(encoder.flush());
  } finally {
    if (encoder.state !== "closed") {
      encoder.close();
    }
  }
  if (failure.error !== null) {
    throw failure.error;
  }
  if (config === null) {
    throw new Error(
      "the browser's audio encoder gave no decoder configuration",
    );
  }
  samples.sort((a, b) => a.time - b.time);
  return {
    sampleRate: VIDEO_RATE,
    channels: 2,
    config,
    bitrate: SOUND.bitrate!,
    priming,
    length: total,
    samples: samples.map((s, i) => ({
      ...s,
      // Times from the first frame on, end to end, as AAC's frames run.
      time: i * AAC_FRAME,
    })),
  };
}

/**
 * How many samples of silence the browser's AAC encoder puts before
 * the sound, which the file must tell players to skip. Encoders don't
 * say, and differ (AudioToolbox, behind Chrome and Safari on a Mac,
 * primes with 2112), and their chunks' timestamps don't show it, so it
 * is measured: a click is encoded and decoded again, and found where it
 * comes back (`primingFrom`).
 *
 * The click is decoded as a player reads the file, with the
 * AudioSpecificConfig the MP4 carries, and only failing that with the
 * description the encoder gave: Playwright's WebKit build 2359 describes
 * its AAC as a whole ES descriptor, as Safari 26.4 does, and its decoder
 * fails on that description but decodes the config inside it (#216).
 *
 * Zero if it cannot be measured: the file then has no edit list, and
 * plays the encoder's priming as silence before the sound.
 */
async function primingOf(): Promise<number> {
  const at = 4096;
  const n = 4 * AAC_FRAME + at;
  try {
    const chunks: EncodedAudioChunk[] = [];
    let config: AudioDecoderConfig | undefined;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        chunks.push(chunk);
        config ??= meta?.decoderConfig;
      },
      error: () => undefined,
    });
    encoder.configure(SOUND);
    const data = new Float32Array(2 * n);
    data[at] = 0.9;
    data[n + at] = 0.9;
    const click = new AudioData({
      format: "f32-planar",
      sampleRate: VIDEO_RATE,
      numberOfFrames: n,
      numberOfChannels: 2,
      timestamp: 0,
      data,
    });
    encoder.encode(click);
    click.close();
    await answered(encoder.flush());
    encoder.close();
    if (config === undefined) {
      return 0;
    }
    // An encoder that gives no description has its frames read as they
    // are; one that does, by the config the file carries first.
    const tries: AudioDecoderConfig[] = [];
    if (config.description === undefined) {
      tries.push(config);
    } else {
      const given = bytesOf(config.description);
      const carried = audioSpecificConfig(given);
      tries.push({ ...config, description: carried });
      if (!sameBytes(carried, given)) {
        tries.push({ ...config, description: given });
      }
    }
    for (const tried of tries) {
      const trip = await roundTrip(chunks, tried, at);
      const priming = trip === null ? null : primingFrom(trip);
      if (priming !== null) {
        return priming;
      }
    }
    return 0;
  } catch {
    return 0;
  }
}

/** A click's round trip through the browser's AAC encoder and decoder. */
export interface ClickTrip {
  /** The sample the click was put at. */
  readonly at: number;
  /** How many AAC frames the encoder gave. */
  readonly chunks: number;
  /** How many samples the decoder gave back from them. */
  readonly decoded: number;
  /** The sample among them where the loudest came back. */
  readonly found: number;
  /** How loud it came back. */
  readonly peak: number;
}

/**
 * The encoder's priming, from where a click came back: the samples
 * before it, less those before it went in, plus any the decoder held
 * back. Each AAC frame decodes to 1024 samples, so a decoder that trims
 * the priming itself gives fewer samples than the encoder's frames
 * hold, and the click comes back that much early; no browser measured
 * trims (#216, notebooks/ci.md). Null where the click was not heard, or
 * where what was read is not a priming an AAC encoder has.
 */
export function primingFrom(trip: ClickTrip): number | null {
  const trimmed = trip.chunks * AAC_FRAME - trip.decoded;
  const priming = trip.found + trimmed - trip.at;
  return trip.peak > 0.1 &&
    trimmed >= 0 &&
    priming >= 0 &&
    priming <= 4 * AAC_FRAME
    ? priming
    : null;
}

/**
 * Decodes a click's frames and says where it came back; null if the
 * decoder fails on them.
 */
async function roundTrip(
  chunks: readonly EncodedAudioChunk[],
  config: AudioDecoderConfig,
  at: number,
): Promise<ClickTrip | null> {
  let decoded = 0;
  let peak = 0;
  let found = -1;
  let failed = false;
  const decoder = new AudioDecoder({
    output: (audio) => {
      const left = new Float32Array(audio.numberOfFrames);
      audio.copyTo(left, { planeIndex: 0, format: "f32-planar" });
      for (let i = 0; i < left.length; i++) {
        if (Math.abs(left[i]!) > peak) {
          peak = Math.abs(left[i]!);
          found = decoded + i;
        }
      }
      decoded += audio.numberOfFrames;
      audio.close();
    },
    error: () => {
      failed = true;
    },
  });
  try {
    decoder.configure(config);
    for (const chunk of chunks) {
      decoder.decode(chunk);
    }
    await answered(decoder.flush());
  } catch {
    return null;
  } finally {
    if (decoder.state !== "closed") {
      decoder.close();
    }
  }
  return failed ? null : { at, chunks: chunks.length, decoded, found, peak };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * The AudioSpecificConfig an MP4 carries for AAC. Chrome's encoder gives
 * it as it is; Safari's gives the whole MPEG-4 ES descriptor around it
 * (AudioToolbox's "magic cookie"), from which it is taken.
 */
export function audioSpecificConfig(bytes: Uint8Array): Uint8Array {
  if (bytes[0] !== 0x03) {
    return bytes;
  }
  let at = 0;
  const descriptor = (tag: number): number => {
    if (bytes[at++] !== tag) {
      throw new Error(
        "the browser's AAC encoder described its sound in a way this does not read",
      );
    }
    let length = 0;
    for (let i = 0; i < 4; i++) {
      const b = bytes[at++] ?? 0;
      length = (length << 7) | (b & 0x7f);
      if ((b & 0x80) === 0) {
        break;
      }
    }
    return length;
  };
  descriptor(0x03);
  // The stream's id, then flags for the optional fields that follow.
  const flags = bytes[at + 2] ?? 0;
  at += 3;
  if ((flags & 0x80) !== 0) {
    at += 2;
  }
  if ((flags & 0x40) !== 0) {
    at += 1 + (bytes[at] ?? 0);
  }
  if ((flags & 0x20) !== 0) {
    at += 2;
  }
  descriptor(0x04);
  // Object type, stream type, buffer size and two bit rates.
  at += 13;
  const length = descriptor(0x05);
  return bytes.slice(at, at + length);
}
