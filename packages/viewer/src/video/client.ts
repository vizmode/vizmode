/**
 * The page around a story, asking a player of it for a video of it: an
 * exported page, which carries the story (`#video`), or the site's
 * player, given the story through the relay as it plays it
 * (`#relay&video`, relay.ts). The story carries code Claude wrote, so
 * it runs where the site runs every story: in a frame with
 * `sandbox="allow-scripts"` and an opaque origin, served with the story
 * CSP, reaching nothing. Here it is framed out of sight and asked by
 * postMessage; it draws and encodes the video itself (encode.ts) and
 * hands back the file's bytes, which this page turns into a download.
 *
 * Nothing is uploaded or made on a server: the work is the visitor's
 * own browser's.
 */

import type { VideoOptions } from "@vizmode/core";
import { serveRelay } from "../relay.ts";
import type { Source } from "../source.ts";
import { pictureConfig, soundSupported } from "./codec.ts";
import type { VideoReply, VideoRequest } from "./protocol.ts";
import { VIDEO_FRAGMENT } from "./protocol.ts";

export type { PlayerVideo } from "./protocol.ts";

/** How far a video has got, for a progress bar. */
export interface VideoStatus {
  /** Loading the story, drawing its frames, or finishing the sound and file. */
  readonly stage: "loading" | "drawing" | "finishing";
  /** From 0 to 1, only growing. */
  readonly fraction: number;
}

export interface VideoJob {
  /** The size, frame rate and captions; the local video's by default. */
  readonly options?: VideoOptions;
  readonly onProgress?: (status: VideoStatus) => void;
  /** Stops the work and rejects. */
  readonly signal?: AbortSignal;
  /** Where the hidden frame goes; the page's body by default. */
  readonly container?: HTMLElement;
  /** The frame's sandbox, which must match the page's CSP. */
  readonly sandbox?: string;
  /** How long the story's page may take to load before giving up, in ms. */
  readonly loadTimeout?: number;
  /**
   * The story, for a player that is given it (`page` is the site's
   * player): answered to the frame through the relay.
   */
  readonly relay?: Source;
}

/** A finished video: its bytes, and a file name from the story's title. */
export interface VideoFile {
  readonly blob: Blob;
  readonly name: string;
}

/** Why a video could not be made, written for the person who asked. */
export class VideoError extends Error {
  override readonly name = "VideoError";
}

/** Drawing the frames is most of the work; the sound and file the rest. */
const DRAWING_SHARE = 0.92;

/**
 * Makes a video of a story in a hidden sandboxed frame: of the one the
 * exported page at `page` carries, or, given `job.relay`, of the one it
 * holds, played by the player at `page`.
 */
export function requestVideo(
  page: string,
  job: VideoJob = {},
): Promise<VideoFile> {
  return new Promise<VideoFile>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", job.sandbox ?? "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.title = "Making the video";
    // Out of sight but laid out, so the browser treats it as a working
    // page rather than one it may set aside.
    Object.assign(frame.style, {
      position: "fixed",
      left: "-10000px",
      top: "0",
      width: "320px",
      height: "180px",
      border: "0",
      opacity: "0",
      pointerEvents: "none",
    });
    const id = 1;
    let fraction = 0;
    let settled = false;
    const report = (stage: VideoStatus["stage"], f: number) => {
      fraction = Math.max(fraction, Math.min(1, f));
      job.onProgress?.({ stage, fraction });
    };
    const stopRelay =
      job.relay === undefined ? null : serveRelay(frame, job.relay);
    const finish = (error: Error | null, file?: VideoFile) => {
      if (settled) {
        return;
      }
      settled = true;
      stopRelay?.();
      clearTimeout(timer);
      removeEventListener("message", onMessage);
      job.signal?.removeEventListener("abort", onAbort);
      frame.remove();
      if (error === null) {
        resolve(file!);
      } else {
        reject(error);
      }
    };
    const timer = setTimeout(
      () =>
        finish(
          new VideoError(
            "The story took too long to load. Try again in a minute.",
          ),
        ),
      job.loadTimeout ?? 120_000,
    );
    const onAbort = () => {
      frame.contentWindow?.postMessage(
        { vizmode: "video-cancel", id } satisfies VideoRequest,
        "*",
      );
      finish(new VideoError("The video was cancelled."));
    };
    const onMessage = (e: MessageEvent) => {
      // Only the frame made here, whose origin is opaque, is heard.
      if (e.source !== frame.contentWindow || e.origin !== "null") {
        return;
      }
      const reply = e.data as VideoReply | null;
      switch (reply?.vizmode) {
        case "video-ready":
          clearTimeout(timer);
          report("drawing", 0);
          frame.contentWindow?.postMessage(
            {
              vizmode: "video-make",
              id,
              options: job.options ?? {},
            } satisfies VideoRequest,
            "*",
          );
          return;
        case "video-unsupported":
          finish(
            new VideoError(
              `A video can't be made here: ${String(reply.reason)}.`,
            ),
          );
          return;
        case "video-progress":
          if (reply.id === id && reply.total > 0) {
            report(
              reply.done >= reply.total ? "finishing" : "drawing",
              (DRAWING_SHARE * reply.done) / reply.total,
            );
          }
          return;
        case "video-made":
          if (reply.id === id && reply.bytes instanceof ArrayBuffer) {
            // The frame runs code a story carries, so what it hands back
            // is saved only if it is at least shaped like an MP4.
            if (!isMp4(reply.bytes)) {
              finish(
                new VideoError(
                  "The video could not be made: the story's page gave back something other than a video.",
                ),
              );
              return;
            }
            report("finishing", 1);
            finish(null, {
              blob: new Blob([reply.bytes], { type: "video/mp4" }),
              name: fileName(reply.name),
            });
          }
          return;
        case "video-failed":
          if (reply.id === id) {
            finish(
              new VideoError(
                `The video could not be made: ${String(reply.message).slice(0, 500)}`,
              ),
            );
          }
          return;
        default:
          return;
      }
    };
    if (job.signal?.aborted === true) {
      stopRelay?.();
      reject(new VideoError("The video was cancelled."));
      return;
    }
    job.signal?.addEventListener("abort", onAbort);
    addEventListener("message", onMessage);
    report("loading", 0);
    frame.src = `${page.replace(/#.*$/, "")}#${job.relay === undefined ? "" : "relay&"}${VIDEO_FRAGMENT}`;
    (job.container ?? document.body).append(frame);
  });
}

/** Whether bytes begin as an MP4 does, with its file-type box. */
function isMp4(bytes: ArrayBuffer): boolean {
  const head = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength));
  return String.fromCharCode(...head.subarray(4, 8)) === "ftyp";
}

/** A name the frame gave, if it is a plain file name; another if not. */
function fileName(name: unknown): string {
  return typeof name === "string" && /^[\w-]{1,80}\.mp4$/.test(name)
    ? name
    : "vizmode-story.mp4";
}

/** The last file saved, whose address stays good until the page goes. */
let saved: string | null = null;

/**
 * Saves a file the page holds as a download, under its name.
 *
 * The file's address is kept until the page is closed or another file
 * is saved, never on a timer: iPadOS and iOS ask "View" or "Download"
 * first, and read the file only when the person answers, however long
 * that takes; an address revoked by then gives Safari nothing to show.
 */
export function saveFile(file: VideoFile): void {
  if (saved !== null) {
    URL.revokeObjectURL(saved);
  } else {
    addEventListener("pagehide", (e) => {
      // A page kept for going back to may come back, its prompt with it.
      if (!e.persisted && saved !== null) {
        URL.revokeObjectURL(saved);
        saved = null;
      }
    });
  }
  saved = URL.createObjectURL(file.blob);
  const a = document.createElement("a");
  a.href = saved;
  a.download = file.name;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
}

/**
 * Whether this browser can make a video at all: H.264 and AAC encoding
 * (WebCodecs), which Chrome, Edge and Safari have, tried with real
 * frames of a 1080p video (codec.ts), since a browser may say it
 * encodes what it never gives back. The story's frame asks again for
 * the size it is asked for.
 */
export async function canMakeVideo(): Promise<boolean> {
  if (
    typeof VideoEncoder === "undefined" ||
    typeof AudioEncoder === "undefined"
  ) {
    return false;
  }
  const [picture, sound] = await Promise.all([
    pictureConfig(1920, 1080, 30),
    soundSupported(),
  ]);
  return picture !== null && sound;
}
