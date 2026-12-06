/**
 * Exports a story as an MP4 with ffmpeg: frames drawn by the player and
 * rasterized in a few child processes are piped to ffmpeg's stdin as raw
 * pixels, the narration is mixed from the cached line audio at the
 * times the schedule plays each line, and the captions go in as a text
 * track or drawn into the picture.
 *
 * The picture is encoded first and the sound joined to it after. A
 * story's Tones follow the picture, so what they sound is known only as
 * its frames are drawn; once they are, the synthesizer renders them and
 * the story's notes, the narration dips under the notes, and one pass
 * joins picture, sound and captions without encoding the picture again.
 *
 * The result is H.264 in yuv420p with its index at the front
 * (faststart), so it plays in QuickTime, browsers and phones, and
 * starts before it has all downloaded.
 */

import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Writable } from "node:stream";
import type {
  Session,
  StorySound,
  StoryVideo,
  VideoFile,
  VideoRequest,
} from "@vizmode/core";
import { srt, storyFileName, storyVideo } from "@vizmode/core";
import { limit } from "@vizmode/scene";
import { RasterizerPool } from "./rasterizer.ts";

export interface ExportOptions extends VideoRequest {
  /** Where the MP4 goes. It appears only once it is complete. */
  readonly out: string;
  /** How many rasterizer processes draw at once. */
  readonly workers?: number;
}

export interface Exported extends VideoFile {
  /** Seconds the export took, and the frames it drew a second. */
  readonly seconds: number;
  readonly rate: number;
}

/**
 * Rasterizer processes for a video. Drawing is the larger part of a
 * frame's cost, so a few help; ffmpeg and the player need cores too.
 */
function defaultWorkers(): number {
  return Math.max(1, Math.min(4, os.availableParallelism() - 2));
}

/** Writes a video of the session's whole story to `options.out`. */
export async function exportVideo(
  session: Session,
  options: ExportOptions,
): Promise<Exported> {
  const started = performance.now();
  const ffmpeg = await findFfmpeg();
  options.progress?.({ done: 0, total: 1, message: "narrating" });
  const video = await storyVideo(session, options);
  const { plan } = video;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-video-"));
  const pool = new RasterizerPool(options.workers ?? defaultWorkers());
  let encoder: ChildProcess | null = null;
  try {
    const inputs = await writeInputs(session, video, dir);
    // The narration is placed and mixed while the frames are drawn.
    const voice =
      inputs.narration.length === 0 ? null : path.join(dir, "narration.f32");
    const voiced =
      voice === null
        ? Promise.resolve()
        : runFfmpeg(ffmpeg, narrationArgs(video, inputs, voice), options);
    // A failure here is reported when it is awaited, after the frames.
    voiced.catch(() => undefined);
    const picture = path.join(dir, "picture.mp4");
    encoder = spawn(ffmpeg, pictureArgs(video, picture), {
      stdio: ["pipe", "ignore", "pipe"],
    });
    const done = finished(encoder);
    const stdin = encoder.stdin!;
    // A write after ffmpeg has gone fails with EPIPE; why it went is in
    // its exit, which `done` reports.
    stdin.on("error", () => undefined);
    await pipeFrames(video, pool, stdin, done, options);
    stdin.end();
    options.progress?.({
      done: plan.frames,
      total: plan.frames,
      message: "finishing the file",
    });
    const stop = () => encoder?.kill("SIGKILL");
    options.signal?.addEventListener("abort", stop);
    try {
      await done;
    } finally {
      options.signal?.removeEventListener("abort", stop);
    }
    if (options.signal?.aborted === true) {
      throw new Error("the export was cancelled");
    }
    encoder = null;
    await voiced;
    // The story's own sound, once every frame has said which Tones it
    // sounds, goes under the narration, which dips beneath its notes,
    // and all of it through the viewer's limiter.
    const sound = video.sound(RATE);
    let audio: string | null = null;
    if (voice !== null || sound !== null) {
      audio = path.join(dir, "audio.f32");
      await mixSound(voice, sound, plan.duration, audio);
    }
    const tmp = path.join(dir, "video.mp4");
    await runFfmpeg(
      ffmpeg,
      muxArgs(video, picture, audio, inputs.captions, tmp),
      options,
    );
    await place(tmp, options.out);
    const seconds = (performance.now() - started) / 1000;
    return {
      path: options.out,
      bytes: (await fs.stat(options.out)).size,
      frames: plan.frames,
      duration: plan.duration,
      width: video.width,
      height: video.height,
      fps: video.fps,
      captions: video.captions,
      voiced: plan.narration.length,
      lines: plan.narration.length + plan.unvoiced.length,
      seconds,
      rate: plan.frames / seconds,
    };
  } finally {
    encoder?.kill("SIGKILL");
    pool.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** The files ffmpeg reads besides the frames: narration and captions. */
interface Inputs {
  /** Each line's audio, and where in the story it starts. */
  readonly narration: readonly { file: string; at: number }[];
  readonly captions: string | null;
}

async function writeInputs(
  session: Session,
  video: StoryVideo,
  dir: string,
): Promise<Inputs> {
  const files = new Map<string, string>();
  const narration: { file: string; at: number }[] = [];
  for (const n of video.plan.narration) {
    let file = files.get(n.audio);
    if (file === undefined) {
      const asset = await session.host.store.getAsset(n.audio);
      if (asset === null) {
        // Recorded but gone from the store: silent, as the viewer would be.
        continue;
      }
      file = path.join(dir, `line${files.size}${extension(asset.type)}`);
      await fs.writeFile(file, asset.bytes);
      files.set(n.audio, file);
    }
    narration.push({ file, at: n.at });
  }
  let captions: string | null = null;
  if (video.captions === "soft" && video.plan.cues.length > 0) {
    captions = path.join(dir, "captions.srt");
    await fs.writeFile(captions, srt(video.plan.cues));
  }
  return { narration, captions };
}

function extension(type: string): string {
  return type === "audio/mpeg"
    ? ".mp3"
    : type === "audio/wav" || type === "audio/x-wav"
      ? ".wav"
      : "";
}

/** The sample rate sound is mixed at, as AAC usually is. */
const RATE = 48_000;

/** The arguments every ffmpeg run starts with. */
const QUIET = ["-hide_banner", "-loglevel", "error", "-y"];

/**
 * The narration alone, as raw stereo samples: each line delayed to
 * where it starts, to the sample, and the lines summed, not averaged,
 * so each keeps its own loudness. It runs to the video's end, padded
 * with silence.
 */
function narrationArgs(
  video: StoryVideo,
  inputs: Inputs,
  out: string,
): string[] {
  const args = [...QUIET];
  for (const n of inputs.narration) {
    args.push("-i", n.file);
  }
  const lines = inputs.narration.map(
    (n, i) =>
      `[${i}:a]aresample=${RATE},adelay=delays=${Math.round(n.at * RATE)}S:all=1[l${i}]`,
  );
  const mixed = `${inputs.narration.map((_, i) => `[l${i}]`).join("")}amix=inputs=${inputs.narration.length}:normalize=0:dropout_transition=0,aformat=sample_fmts=flt:sample_rates=${RATE}:channel_layouts=stereo,apad,atrim=end=${video.plan.duration.toFixed(6)}[narration]`;
  args.push(
    "-filter_complex",
    [...lines, mixed].join(";"),
    "-map",
    "[narration]",
    ...["-f", "f32le", "-c:a", "pcm_f32le", out],
  );
  return args;
}

/** The picture alone, from raw RGBA frames on stdin. */
function pictureArgs(video: StoryVideo, out: string): string[] {
  return [
    ...QUIET,
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-video_size",
    `${video.width}x${video.height}`,
    "-framerate",
    String(video.fps),
    "-i",
    "pipe:0",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-tune",
    "animation",
    // A keyframe every two seconds, so scrubbing in a player is quick.
    "-g",
    String(video.fps * 2),
    // HD video is BT.709, which players assume; converting with ffmpeg's
    // default matrix (BT.601) would shift every color slightly. The
    // frames are tagged so too, since the encoder writes what they say.
    "-vf",
    "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv",
    out,
  ];
}

/**
 * The finished file: the picture as encoded, the sound as AAC, and the
 * captions as a text track, with its index at the front (faststart).
 */
function muxArgs(
  video: StoryVideo,
  picture: string,
  audio: string | null,
  captions: string | null,
  out: string,
): string[] {
  const args = [...QUIET, "-i", picture];
  if (audio !== null) {
    args.push(...["-f", "f32le", "-ar", String(RATE), "-ac", "2"]);
    args.push("-i", audio);
  }
  if (captions !== null) {
    args.push("-i", captions);
  }
  args.push("-map", "0:v", "-c:v", "copy");
  if (audio !== null) {
    args.push("-map", "1:a", "-c:a", "aac", "-b:a", "160k");
  }
  if (captions !== null) {
    args.push("-map", `${audio === null ? 1 : 2}:s`, "-c:s", "mov_text");
  }
  args.push("-movflags", "+faststart");
  if (video.title !== undefined) {
    args.push("-metadata", `title=${video.title}`);
  }
  if (video.description !== undefined) {
    args.push("-metadata", `comment=${video.description}`);
  }
  args.push(out);
  return args;
}

/**
 * Writes the sound track: the narration at its own level, with the
 * story's notes and Tones added beneath it, dipped while it speaks, through the limiter the
 * viewer plays through, as raw stereo samples, a second at a time so a
 * long story never sits in memory whole.
 */
async function mixSound(
  voice: string | null,
  sound: StorySound | null,
  duration: number,
  out: string,
): Promise<void> {
  const total = Math.round(duration * RATE);
  const block = RATE;
  const input = voice === null ? null : await fs.open(voice, "r");
  const output = await fs.open(out, "w");
  try {
    const stereo = new Float32Array(2 * block);
    const music = new Float32Array(block);
    const levels = new Float32Array(block);
    for (let from = 0; from < total; from += block) {
      const n = Math.min(block, total - from);
      stereo.fill(0);
      if (input !== null) {
        // The narration may run a sample short of the plan; the rest
        // reads as silence.
        await input.read(
          new Uint8Array(stereo.buffer, 0, 8 * n),
          0,
          8 * n,
          8 * from,
        );
      }
      music.fill(0);
      levels.fill(1);
      sound?.render(music.subarray(0, n), from);
      sound?.levels(levels.subarray(0, n), from);
      for (let i = 0; i < n; i++) {
        const m = music[i]!;
        const g = levels[i]!;
        stereo[2 * i] = limit(stereo[2 * i]! + m * g);
        stereo[2 * i + 1] = limit(stereo[2 * i + 1]! + m * g);
      }
      await output.write(new Uint8Array(stereo.buffer, 0, 8 * n));
    }
  } finally {
    await input?.close();
    await output.close();
  }
}

/** Runs ffmpeg to its end, or stops it when the export is cancelled. */
async function runFfmpeg(
  ffmpeg: string,
  args: string[],
  options: Pick<ExportOptions, "signal">,
): Promise<void> {
  const child = spawn(ffmpeg, args, { stdio: ["ignore", "ignore", "pipe"] });
  const stop = () => child.kill("SIGKILL");
  options.signal?.addEventListener("abort", stop);
  try {
    await finished(child);
  } finally {
    options.signal?.removeEventListener("abort", stop);
  }
  if (options.signal?.aborted === true) {
    throw new Error("the export was cancelled");
  }
}

/**
 * Draws every frame and writes it to ffmpeg in order. Frames are drawn
 * ahead, a few per rasterizer, so the processes stay busy while earlier
 * frames are written. A frame the same as the one before, as when the
 * picture holds still between changes, reuses its pixels undrawn.
 */
async function pipeFrames(
  video: StoryVideo,
  pool: RasterizerPool,
  stdin: Writable,
  done: Promise<void>,
  options: ExportOptions,
): Promise<void> {
  const total = video.plan.frames;
  const ahead = 8;
  const queue: Promise<Uint8Array>[] = [];
  let lastSvg = "";
  let last: Promise<Uint8Array> | null = null;
  // ffmpeg failing while frames are still being drawn ends the export
  // with its reason, rather than with a write to a closed pipe.
  const encoder: { failed: Error | null } = { failed: null };
  done.catch((err: unknown) => {
    encoder.failed = err instanceof Error ? err : new Error(String(err));
  });
  const write = async (frame: Promise<Uint8Array>) => {
    const pixels = await frame;
    if (encoder.failed !== null) {
      throw encoder.failed;
    }
    if (!stdin.write(pixels)) {
      await Promise.race([
        new Promise((resolve) => stdin.once("drain", resolve)),
        done,
      ]);
    }
  };
  for (let k = 0; k < total; k++) {
    if (options.signal?.aborted === true) {
      throw new Error("the export was cancelled");
    }
    if (encoder.failed !== null) {
      throw encoder.failed;
    }
    const svg = await video.frame(k);
    let pixels: Promise<Uint8Array>;
    if (svg === lastSvg && last !== null) {
      pixels = last;
    } else {
      const at = video.describe(k);
      pixels = pool.pixels(svg).catch((err: unknown) => {
        throw new Error(
          `${at}: ${err instanceof Error ? err.message : String(err)}`,
          { cause: err },
        );
      });
      // Awaited in order below; this only keeps a failure drawn ahead
      // from being reported as unhandled before its turn comes.
      pixels.catch(() => undefined);
      lastSvg = svg;
      last = pixels;
    }
    queue.push(pixels);
    if (queue.length > ahead) {
      await write(queue.shift()!);
    }
    // A second of video at a time; the last frame's report is the
    // finishing one, so `done` grows with every report.
    if ((k + 1) % video.fps === 0 && k + 1 < total) {
      options.progress?.({
        done: k + 1,
        total,
        message: `frame ${k + 1} of ${total}`,
      });
    }
  }
  for (const frame of queue) {
    await write(frame);
  }
}

/** Settles when ffmpeg exits: fulfilled on success, else with its errors. */
function finished(encoder: ChildProcess): Promise<void> {
  let stderr = "";
  encoder.stderr?.on("data", (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-4000);
  });
  return new Promise((resolve, reject) => {
    encoder.on("error", reject);
    encoder.on("close", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `ffmpeg failed (${signal ?? `exit ${String(code)}`}): ${stderr.trim() || "it gave no reason"}`,
          ),
        );
      }
    });
  });
}

/** Moves the finished file into place, across file systems if need be. */
async function place(from: string, to: string): Promise<void> {
  await fs.mkdir(path.dirname(to), { recursive: true });
  try {
    await fs.rename(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EXDEV") {
      throw err;
    }
    await fs.copyFile(from, to);
  }
}

/**
 * Where ffmpeg is looked for: on the PATH, then where Homebrew puts it.
 * Claude Desktop starts its servers without the shell's PATH, so an
 * ffmpeg installed with Homebrew is often not on theirs.
 */
const FFMPEG = ["ffmpeg", "/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"];

let found: Promise<string> | null = null;

/** The ffmpeg to run, among `candidates`, or an error saying how to get one. */
export function findFfmpeg(candidates?: readonly string[]): Promise<string> {
  if (candidates !== undefined) {
    return locate(candidates);
  }
  found ??= locate(FFMPEG).catch((err: unknown) => {
    // Not remembered: the user may install it and try again.
    found = null;
    throw err;
  });
  return found;
}

async function locate(candidates: readonly string[]): Promise<string> {
  for (const candidate of candidates) {
    const encoders = await output(candidate, ["-hide_banner", "-encoders"]);
    if (encoders === null) {
      continue;
    }
    if (!/\blibx264\b/.test(encoders)) {
      throw new Error(
        `${candidate} was built without libx264, the H.264 encoder a video needs; install a full build (on macOS, brew install ffmpeg)`,
      );
    }
    return candidate;
  }
  throw new Error(
    `a video needs ffmpeg, and none was found (tried ${candidates.join(", ")}). Install it (macOS: brew install ffmpeg; Debian or Ubuntu: sudo apt install ffmpeg; Windows: winget install ffmpeg; or https://ffmpeg.org/download.html) and try again`,
  );
}

/** A command's stdout, or null if it can't be run. */
function output(command: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (d: Buffer) => {
      out += d.toString();
    });
    child.on("error", () => resolve(null));
    child.on("close", (code) => resolve(code === 0 ? out : null));
  });
}

/**
 * Writes a video of the story to `out`, or under the story's name into
 * a new temporary folder, so nothing lands where nobody asked, as a web
 * page export does. With `fresh`, an existing file is refused rather
 * than replaced. Both are checked before the minute of work begins.
 */
export async function writeVideo(
  session: Session,
  options: Omit<ExportOptions, "out"> & {
    readonly out?: string | undefined;
    readonly fresh?: boolean;
  },
): Promise<Exported> {
  const { out, fresh, ...rest } = options;
  if (out !== undefined) {
    if (fresh === true && (await exists(out))) {
      throw new Error(`${out} already exists; name a new file`);
    }
    const folder = await fs.stat(path.dirname(out)).catch(() => null);
    if (folder?.isDirectory() !== true) {
      throw new Error(`there is no folder ${path.dirname(out)} to write into`);
    }
  }
  const file =
    out ??
    path.join(
      await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-")),
      storyFileName(session.record.title, session.record.id, "mp4"),
    );
  return exportVideo(session, { ...rest, out: file });
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    () => true,
    () => false,
  );
}
