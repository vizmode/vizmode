/**
 * Downloading a story as a video (MP4), made in the visitor's own
 * browser.
 *
 * The site never runs a story's code as vizmode.ai (security.ts), and
 * neither does making its video: the site's player (player.ts) is framed
 * out of sight, sandboxed and with no network, given the story through
 * the relay as a player on the page is (a finished story's content, or
 * a person's own story from its session), and asked by postMessage to
 * draw and encode the whole story with its voice, sound and captions
 * (packages/viewer's video/). Only the finished file comes back, which
 * becomes a download. Nothing is made on a server, so a video costs the
 * service nothing.
 *
 * A page offers it with a `VideoDownload`, plain data an island can be
 * given as a prop. The share sheet's Video row starts one
 * (islands/VideoRow.tsx), and, on a page with no share sheet, a
 * player's own Share, which asks the page through the relay
 * (`relayVideo`). Either way the job is this module's, one at a time on
 * the page, so each control shows the same progress, the player's Share
 * too, and the job outlives the control that started it.
 *
 * A published story's file says its rights, as its page does: who made
 * it, and its copyright and license, written into the finished file
 * (packages/viewer's video/rights.ts) by the page, which knows them.
 */

import { Connection } from "@vizmode/viewer/connection";
import { ContentSource } from "@vizmode/viewer/content-source";
import type { VideoHost } from "@vizmode/viewer/relay";
import type { PlayerVideo, VideoStatus } from "@vizmode/viewer/video";
import {
  VideoError,
  canMakeVideo,
  requestVideo,
  saveFile,
} from "@vizmode/viewer/video";
import { withRights } from "@vizmode/viewer/video/rights";
import type { VideoRights } from "./license.ts";
import { videoPlayer } from "./player.ts";
import { STORY_SANDBOX } from "./security.ts";

export type { VideoStatus };
export { VideoError, canMakeVideo } from "@vizmode/viewer/video";

/**
 * What a page needs to offer a story's video: the site's player, and
 * where the story is: a finished story's content (`/gallery/<id>`, a
 * ContentSource's base), or one of the person's own by its session.
 */
export type VideoDownload = (
  | { readonly player: string; readonly content: string }
  | { readonly player: string; readonly session: string }
) & {
  /** A published story's rights, which its file says (license.ts). */
  readonly rights?: VideoRights;
};

/** One of the signed-in person's own stories, from its session. */
export function ownVideo(storyId: string): VideoDownload {
  return { player: videoPlayer(), session: storyId };
}

/** A shared or published story, from its content at `base`. */
export function contentVideo(
  base: string,
  rights?: VideoRights,
): VideoDownload {
  return {
    player: videoPlayer(),
    content: base,
    ...(rights === undefined ? {} : { rights }),
  };
}

export interface DownloadOptions {
  /** How far it has got: loading, drawing the frames, finishing. */
  readonly onProgress?: (status: VideoStatus) => void;
  /** Stops it; the promise then rejects with a VideoError. */
  readonly signal?: AbortSignal;
}

/**
 * Makes the story's video and saves it as a download. A minute or two
 * of story takes about as long to make on a laptop, longer on a phone.
 * Rejects with a VideoError, whose message is written for the person.
 */
export async function downloadVideo(
  video: VideoDownload,
  o: DownloadOptions = {},
): Promise<void> {
  const relay =
    "content" in video
      ? new ContentSource(video.content)
      : new Connection(location.origin, video.session);
  const file = await requestVideo(video.player, {
    sandbox: STORY_SANDBOX,
    relay,
    ...(o.onProgress === undefined ? {} : { onProgress: o.onProgress }),
    ...(o.signal === undefined ? {} : { signal: o.signal }),
  }).catch((error: unknown) => {
    throw error instanceof VideoError
      ? error
      : new VideoError("The video could not be made. Try again in a minute.", {
          cause: error,
        });
  });
  const rights = video.rights;
  saveFile(
    rights === undefined
      ? file
      : {
          name: file.name,
          blob: new Blob(
            [
              withRights(new Uint8Array(await file.blob.arrayBuffer()), {
                artist: rights.credit,
                copyright: rights.copyright,
                license: rights.license,
              }) as Uint8Array<ArrayBuffer>,
            ],
            { type: file.blob.type },
          ),
        },
  );
}

/** Where a story's video stands on this page. */
export type VideoJob =
  | { readonly state: "ready" }
  | {
      readonly state: "making";
      readonly status: VideoStatus;
      readonly stop: AbortController;
    }
  | { readonly state: "saved" }
  | { readonly state: "failed"; readonly message: string };

const READY: VideoJob = { state: "ready" };
const FAILED = "The video could not be made. Try again in a minute.";

/** Each story's job, by its key; at most one is making at a time. */
const jobs = new Map<string, VideoJob>();
const watchers = new Set<() => void>();

function keyOf(video: VideoDownload): string {
  return "content" in video
    ? `content:${video.content}`
    : `session:${video.session}`;
}

function set(key: string, job: VideoJob): void {
  jobs.set(key, job);
  for (const watch of watchers) {
    watch();
  }
}

/** Where this story's video stands. */
export function videoJob(video: VideoDownload | undefined): VideoJob {
  return video === undefined ? READY : (jobs.get(keyOf(video)) ?? READY);
}

/** Whether a video is being made on this page, of any story. */
export function videoMaking(): boolean {
  return [...jobs.values()].some((j) => j.state === "making");
}

/** Calls `onChange` on every change to any story's video. */
export function watchVideos(onChange: () => void): () => void {
  watchers.add(onChange);
  return () => {
    watchers.delete(onChange);
  };
}

/**
 * Starts the story's video, unless one is being made already; `make`
 * makes it (a rehearsal, in the fixtures).
 */
export function startVideo(
  video: VideoDownload,
  make: (o: DownloadOptions) => Promise<void> = (o) => downloadVideo(video, o),
): void {
  if (videoMaking()) {
    return;
  }
  const key = keyOf(video);
  const stop = new AbortController();
  set(key, {
    state: "making",
    status: { stage: "loading", fraction: 0 },
    stop,
  });
  make({
    signal: stop.signal,
    onProgress: (status) => {
      if (!stop.signal.aborted) {
        set(key, { state: "making", status, stop });
      }
    },
  }).then(
    () => set(key, { state: "saved" }),
    (error: unknown) =>
      set(
        key,
        stop.signal.aborted
          ? READY
          : {
              state: "failed",
              message: error instanceof VideoError ? error.message : FAILED,
            },
      ),
  );
}

/** Stops the story's video, if it is being made; it returns to ready. */
export function stopVideo(video: VideoDownload): void {
  const job = videoJob(video);
  if (job.state === "making") {
    job.stop.abort();
  }
}

/** A job as a player's Share shows it (relay.ts). */
function playerVideo(job: VideoJob): PlayerVideo {
  return job.state === "making"
    ? {
        state: "making",
        stage: job.status.stage,
        fraction: job.status.fraction,
      }
    : job;
}

/**
 * The story's video for a player on the page to show under its Share,
 * and offer there where the page has no share sheet, through the relay:
 * the same job as the share sheet's.
 */
export function relayVideo(video: VideoDownload): VideoHost {
  return {
    able: () => canMakeVideo(),
    start: () => startVideo(video),
    stop: () => stopVideo(video),
    watch: (onChange) => {
      const tell = () => onChange(playerVideo(videoJob(video)));
      tell();
      return watchVideos(tell);
    },
  };
}
