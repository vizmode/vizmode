/**
 * Which H.264 encoding this browser can really make, found by making a
 * few frames, and the AAC encoding the sound uses.
 *
 * A browser's word isn't enough: the iOS Simulator's Safari says it
 * supports H.264 High and Main at every size, then takes a run of
 * frames and gives nothing back, ever, while Baseline works. So each
 * profile, best first, encodes a short run of frames of the video's
 * size, fed as the video's are, and the first whose frames all come back
 * whole is the one used. Where none does, the browser can't make a
 * video, and says so before anyone asks for one.
 *
 * Both the page offering the download (client.ts) and the story's page
 * making the video (encode.ts) ask; each asks once.
 */

import { AvcSamples } from "./h264.ts";

/** AAC at the rate the local video uses, in stereo. */
export const SOUND: AudioEncoderConfig = {
  codec: "mp4a.40.2",
  sampleRate: 48_000,
  numberOfChannels: 2,
  bitrate: 160_000,
};

/** Frames the encoder may hold before the frames fed to it wait. */
export const AHEAD = 6;

/** Frames a trial encodes: enough to fill the encoder's queue twice. */
const TRIAL_FRAMES = 2 * AHEAD + 4;

/** Seconds a trial may wait on the encoder before its profile is passed over. */
const TRIAL_SECONDS = 5;

/**
 * The H.264 encodings to try, best first: High, Main, then Constrained
 * Baseline, each at the lowest level that holds the picture, so every
 * player that can show the size can play it. Frames come back in Annex
 * B (h264.ts says why).
 */
export function pictureConfigs(
  width: number,
  height: number,
  fps: number,
): VideoEncoderConfig[] {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  const level =
    LEVELS.find(
      ([, frame, rate]) => blocks <= frame && blocks * fps <= rate,
    )?.[0] ?? 0x34;
  const hex = level.toString(16).padStart(2, "0");
  return ["6400", "4d00", "42e0"].map((profile) => ({
    codec: `avc1.${profile}${hex}`,
    width,
    height,
    framerate: fps,
    bitrate: bitrateFor(width, height),
    bitrateMode: "variable",
    latencyMode: "quality",
    avc: { format: "annexb" },
  }));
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

const found = new Map<string, Promise<VideoEncoderConfig | null>>();

/**
 * The best H.264 encoding this browser makes at this size, tried with
 * real frames; null if it makes none.
 */
export function pictureConfig(
  width: number,
  height: number,
  fps: number,
): Promise<VideoEncoderConfig | null> {
  const key = `${width}x${height}@${fps}`;
  let config = found.get(key);
  if (config === undefined) {
    config = firstWorking(pictureConfigs(width, height, fps));
    found.set(key, config);
  }
  return config;
}

async function firstWorking(
  configs: readonly VideoEncoderConfig[],
): Promise<VideoEncoderConfig | null> {
  if (
    typeof VideoEncoder === "undefined" ||
    typeof VideoFrame === "undefined"
  ) {
    return null;
  }
  for (const config of configs) {
    const support = await VideoEncoder.isConfigSupported(config).catch(
      () => null,
    );
    if (support?.supported === true && (await encodesFrames(config))) {
      return config;
    }
  }
  return null;
}

/**
 * Whether a short run of frames encoded with this config comes back,
 * every one whole, in time, fed as encode.ts feeds the real ones: no
 * more than AHEAD waiting at once.
 */
async function encodesFrames(config: VideoEncoderConfig): Promise<boolean> {
  const track = new AvcSamples();
  let failed = false;
  let encoder: VideoEncoder | null = null;
  try {
    encoder = new VideoEncoder({
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        try {
          track.add(data, chunk.type === "key", chunk.timestamp, 1);
        } catch {
          failed = true;
        }
      },
      error: () => {
        failed = true;
      },
    });
    encoder.configure(config);
    // Drawn in a canvas, as the video's own frames are, and changing.
    const canvas = document.createElement("canvas");
    canvas.width = config.width;
    canvas.height = config.height;
    const g = canvas.getContext("2d", { alpha: false });
    if (g === null) {
      return false;
    }
    const step = Math.round(1e6 / (config.framerate ?? 30));
    for (let k = 0; k < TRIAL_FRAMES; k++) {
      g.fillStyle = `hsl(${k * 37} 60% 50%)`;
      g.fillRect(0, 0, config.width, config.height);
      const frame = new VideoFrame(canvas, {
        timestamp: k * step,
        duration: step,
      });
      encoder.encode(frame, { keyFrame: k === 0 });
      frame.close();
      while (encoder.encodeQueueSize > AHEAD && !failed) {
        if (!(await settles(dequeue(encoder)))) {
          return false;
        }
      }
    }
    return (
      (await settles(encoder.flush())) &&
      !failed &&
      track.samples.length === TRIAL_FRAMES
    );
  } catch {
    return false;
  } finally {
    if (encoder !== null && encoder.state !== "closed") {
      encoder.close();
    }
  }
}

/** Settles once the encoder takes a frame off its queue. */
function dequeue(encoder: VideoEncoder): Promise<void> {
  return new Promise((resolve) =>
    encoder.addEventListener("dequeue", () => resolve(), { once: true }),
  );
}

/** Whether the work succeeds within the trial's time. */
async function settles(work: Promise<unknown>): Promise<boolean> {
  try {
    await seenWithin(work, TRIAL_SECONDS);
    return true;
  } catch {
    return false;
  }
}

/** Thrown when work takes longer than it may. */
export class Late extends Error {
  override readonly name = "Late";
}

/**
 * The work's result, or a Late rejection once it has taken `seconds`
 * while the page was in sight. Time with the page hidden doesn't count:
 * a browser may hold a hidden page's encoders, or stop the page, and an
 * encoder that waited while the person was elsewhere hasn't failed.
 */
export function seenWithin<T>(work: Promise<T>, seconds: number): Promise<T> {
  let timer: ReturnType<typeof setInterval> | undefined;
  let seen = 0;
  return Promise.race([
    work,
    new Promise<never>((_, reject) => {
      timer = setInterval(() => {
        if (document.visibilityState === "visible" && ++seen >= seconds) {
          reject(new Late(`no answer in ${seconds} s`));
        }
      }, 1000);
    }),
  ]).finally(() => clearInterval(timer));
}

/** Whether this browser encodes the sound. */
export async function soundSupported(): Promise<boolean> {
  if (typeof AudioEncoder === "undefined") {
    return false;
  }
  const support = await AudioEncoder.isConfigSupported(SOUND).catch(() => null);
  return support?.supported === true;
}
