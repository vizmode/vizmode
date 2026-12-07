/**
 * Downloading a story as a video (MP4), made in the visitor's own
 * browser.
 *
 * The site never runs a story's code as vizmode.ai (security.ts), and
 * neither does making its video: the story's player page, the one the
 * site frames to play it, is framed again out of sight, sandboxed and
 * with no network, and asked by postMessage to draw and encode the
 * whole story with its voice, sound and captions (packages/viewer's
 * video/). Only the finished file comes back, which becomes a download.
 * Nothing is made on a server, so a video costs the service nothing.
 *
 * A page offers it with a `VideoDownload`, plain data an island can be
 * given as a prop; `downloadVideo` does the rest, with progress.
 */

import type { VideoStatus } from "@vizmode/viewer/video";
import { VideoError, requestVideo, saveFile } from "@vizmode/viewer/video";
import { STORY_SANDBOX } from "./security.ts";

export type { VideoStatus };
export { VideoError, canMakeVideo } from "@vizmode/viewer/video";

/** What a page needs to offer a story's video: the page that plays it. */
export interface VideoDownload {
  /** The story's player page on this site, served under STORY_CSP. */
  readonly page: string;
}

/** One of the signed-in person's own stories (pages/mine/[id]/play.ts). */
export function ownVideo(storyId: string): VideoDownload {
  return { page: `/mine/${encodeURIComponent(storyId)}/play` };
}

/**
 * A story as anyone but its owner sees it, by its page id: shared by
 * link or published (pages/shared/[id]/play.ts).
 */
export function sharedVideo(page: string): VideoDownload {
  return { page: `/shared/${encodeURIComponent(page)}/play` };
}

/** A story in the gallery (pages/gallery/[id]/play.ts). */
export function galleryVideo(galleryId: string): VideoDownload {
  return { page: `/gallery/${encodeURIComponent(galleryId)}/play` };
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
  const file = await requestVideo(video.page, {
    sandbox: STORY_SANDBOX,
    ...(o.onProgress === undefined ? {} : { onProgress: o.onProgress }),
    ...(o.signal === undefined ? {} : { signal: o.signal }),
  }).catch((error: unknown) => {
    throw error instanceof VideoError
      ? error
      : new VideoError("The video could not be made. Try again in a minute.", {
          cause: error,
        });
  });
  saveFile(file);
}
