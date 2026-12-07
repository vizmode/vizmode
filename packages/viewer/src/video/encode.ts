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
} from "@vizmode/core";
import { VIDEO_RATE, mixBlock, videoOf, videoOptions } from "@vizmode/core";
import type { Mp4Audio, Mp4Color, Mp4Sample, Mp4Video } from "./mp4.ts";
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
  const picture = await VideoEncoder.isConfigSupported(
    pictureConfig(o.width, height, o.fps),
  ).catch(() => null);
  if (picture?.supported !== true) {
    return "this browser cannot encode H.264 video at this size";
  }
  const sound = await AudioEncoder.isConfigSupported(SOUND).catch(() => null);
  if (sound?.supported !== true) {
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
    ...(video.captions === "soft" ? { captions: plan.cues } : {}),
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

/** AAC at the rate the local video uses, in stereo. */
const SOUND: AudioEncoderConfig = {
  codec: "mp4a.40.2",
  sampleRate: VIDEO_RATE,
  numberOfChannels: 2,
  bitrate: 160_000,
};

/**
 * H.264 High profile at the lowest level that holds the picture, so
 * every player that can show the size can play it.
 */
function pictureConfig(
  width: number,
  height: number,
  fps: number,
): VideoEncoderConfig {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level =
    LEVELS.find(
      ([, frame, rate]) => blocks <= frame && blocks * fps <= rate,
    )?.[0] ?? 0x34;
  return {
    codec: `avc1.6400${level.toString(16).padStart(2, "0")}`,
    width,
    height,
    framerate: fps,
    bitrate: bitrateFor(width, height),
    bitrateMode: "variable",
    latencyMode: "quality",
    avc: { format: "avc" },
  };
}

/** H.264 levels: the level, its largest frame and rate in macroblocks. */
const LEVELS: readonly (readonly [number, number, number])[] = [
  [0x1f, 3600, 108_000],
  [0x28, 8192, 245_760],
  [0x2a, 8704, 522_240],
  [0x32, 22_080, 589_824],
  [0x33, 36_864, 983_040],
  [0x34, 36_864, 2_073_600],
];

/**
 * The bit rate the encoder aims for, 4 Mb/s at 1080p, scaled with the
 * picture. A story holds still for much of its length, so a whole video
 * averages about 1 Mb/s: measured, 12 to 13 MB for one and a half to
 * two and a half minutes, about twice the local video's size at the
 * same quality (x264 squeezes still pictures harder). Asking for less
 * barely shrinks it (2 Mb/s: 8% smaller).
 */
function bitrateFor(width: number, height: number): number {
  return Math.round((width * height * 4_000_000) / (1920 * 1080));
}

/** Keyframes every two seconds, so scrubbing in a player is quick. */
const KEY_SECONDS = 2;

/** Frames the encoder may hold before drawing waits for it. */
const AHEAD = 6;

/**
 * Draws and encodes every frame, in order, into H.264 samples timed in
 * frames (a thousand units a frame).
 */
async function encodePicture(
  video: StoryVideo,
  options: MakeVideoOptions,
): Promise<{ track: Mp4Video; drawn: number }> {
  const { width, height, fps } = video;
  const total = video.plan.frames;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d", { alpha: false });
  if (g === null) {
    throw new Error("the browser gave no canvas to draw the video's frames in");
  }
  const samples: Mp4Sample[] = [];
  let config: Uint8Array | null = null;
  let color: Mp4Color = BT709;
  // Set by the encoder's error callback, which the checks below can't see.
  const failure: { error: Error | null } = { error: null };
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({
        data,
        time: Math.round((chunk.timestamp * fps) / 1e6) * 1000,
        duration: 1000,
        key: chunk.type === "key",
      });
      const description = meta?.decoderConfig?.description;
      if (description !== undefined && config === null) {
        config = bytesOf(description);
        color = colorOf(meta?.decoderConfig?.colorSpace) ?? BT709;
      }
    },
    error: (e) => {
      failure.error = e instanceof Error ? e : new Error(String(e));
    },
  });
  encoder.configure(pictureConfig(width, height, fps));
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
    await encoder.flush();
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
      "the browser's video encoder gave no decoder configuration",
    );
  }
  samples.sort((a, b) => a.time - b.time);
  return {
    track: { width, height, timescale: fps * 1000, config, color, samples },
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
  return new Promise((resolve) =>
    encoder.addEventListener("dequeue", () => resolve(), { once: true }),
  );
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

/** The encoder's color space as an MP4 tags it, where it says. */
function colorOf(space: VideoColorSpaceInit | undefined): Mp4Color | null {
  if (space === undefined) {
    return null;
  }
  const primaries = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 } as const;
  const transfer = { bt709: 1, smpte170m: 6, iec61966_2_1: 13 } as const;
  const matrix = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 } as const;
  const p =
    space.primaries == null
      ? undefined
      : primaries[space.primaries as keyof typeof primaries];
  const t =
    space.transfer == null
      ? undefined
      : transfer[space.transfer as keyof typeof transfer];
  const m =
    space.matrix == null
      ? undefined
      : matrix[space.matrix as keyof typeof matrix];
  if (p === undefined || t === undefined || m === undefined) {
    return null;
  }
  return {
    primaries: p,
    transfer: t,
    matrix: m,
    fullRange: space.fullRange === true,
  };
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
    await encoder.flush();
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
 * primes with 2112), so it is measured: a click is encoded and decoded
 * again, and found where it comes back. Zero if it cannot be measured.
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
    await encoder.flush();
    encoder.close();
    if (config === undefined) {
      return 0;
    }
    let decoded = 0;
    let peak = 0;
    let found = -1;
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
      error: () => undefined,
    });
    decoder.configure(config);
    for (const chunk of chunks) {
      decoder.decode(chunk);
    }
    await decoder.flush();
    decoder.close();
    const priming = found - at;
    return peak > 0.1 && priming >= 0 && priming <= 4 * AAC_FRAME ? priming : 0;
  } catch {
    return 0;
  }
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
