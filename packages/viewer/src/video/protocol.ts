/**
 * What the page around a story says to the story's own page to have a
 * video made, and what it hears back. The story's page runs in a
 * sandboxed frame with no network (packages/site's security.ts), so
 * the request goes in and the finished file comes out by postMessage,
 * the bytes transferred rather than copied.
 */

import type { VideoOptions } from "@vizmode/core";

/**
 * The fragment that opens a story's page to make videos rather than to
 * play: `…/play#video`.
 */
export const VIDEO_FRAGMENT = "video";

/**
 * Where a video stands that the page around a player is making of its
 * story, as the player's Download menu shows it: one at a time, on the
 * page, whichever control started it.
 */
export type PlayerVideo =
  | { readonly state: "ready" }
  | {
      readonly state: "making";
      /** Loading the story, drawing its frames, or finishing the file. */
      readonly stage: "loading" | "drawing" | "finishing";
      /** From 0 to 1, only growing. */
      readonly fraction: number;
    }
  | { readonly state: "saved" }
  | { readonly state: "failed"; readonly message: string };

/** The page around the frame, to the frame. */
export type VideoRequest =
  | {
      readonly vizmode: "video-make";
      readonly id: number;
      readonly options: VideoOptions;
    }
  | { readonly vizmode: "video-cancel"; readonly id: number };

/** The frame, to the page around it. */
export type VideoReply =
  /** The story is loaded and a video can be asked for. */
  | { readonly vizmode: "video-ready" }
  /** This browser can't make one; `reason` says why, for a person. */
  | { readonly vizmode: "video-unsupported"; readonly reason: string }
  | {
      readonly vizmode: "video-progress";
      readonly id: number;
      readonly done: number;
      readonly total: number;
      readonly message: string;
    }
  | {
      readonly vizmode: "video-made";
      readonly id: number;
      readonly bytes: ArrayBuffer;
      /** The file's name, from the story's title. */
      readonly name: string;
    }
  | {
      readonly vizmode: "video-failed";
      readonly id: number;
      readonly message: string;
    };
