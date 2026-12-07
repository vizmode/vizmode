/**
 * The Video download: a button that makes the story's MP4 in this
 * browser (video.ts) and saves it, showing how far it has got and
 * offering to stop. Shown only where the browser can encode video.
 *
 * Making it takes about as long as the story plays, so it outlives the
 * sheet: closing the sheet leaves it running, and the file downloads
 * when it is done. Opening the sheet again shows where it has got.
 */

import { Film } from "lucide-react";
import { useEffect, useState } from "react";
import type { VideoDownload, VideoStatus } from "../video.ts";
import { VideoError, canMakeVideo, downloadVideo } from "../video.ts";

export interface VideoDownloadButtonProps {
  readonly video: VideoDownload;
  /** A failure, in a sentence for the person. */
  readonly onProblem: (message: string) => void;
}

/** The video being made on this page, if one is. */
interface Job {
  readonly page: string;
  readonly stop: AbortController;
  status: VideoStatus;
}

let job: Job | null = null;
const watchers = new Set<() => void>();
let lastProblem: ((message: string) => void) | null = null;

function changed(): void {
  for (const watch of watchers) {
    watch();
  }
}

function start(video: VideoDownload): void {
  if (job !== null) {
    return;
  }
  const current: Job = {
    page: video.page,
    stop: new AbortController(),
    status: { stage: "loading", fraction: 0 },
  };
  job = current;
  changed();
  downloadVideo(video, {
    signal: current.stop.signal,
    onProgress: (status) => {
      current.status = status;
      changed();
    },
  })
    .catch((error: unknown) => {
      if (!current.stop.signal.aborted) {
        lastProblem?.(
          error instanceof VideoError
            ? error.message
            : "The video could not be made. Try again in a minute.",
        );
      }
    })
    .finally(() => {
      job = null;
      changed();
    });
}

export function VideoDownloadButton({
  video,
  onProblem,
}: VideoDownloadButtonProps) {
  const [able, setAble] = useState(false);
  const [, redraw] = useState(0);
  useEffect(() => {
    let live = true;
    void canMakeVideo().then((yes) => live && setAble(yes));
    const watch = () => redraw((n) => n + 1);
    watchers.add(watch);
    return () => {
      live = false;
      watchers.delete(watch);
    };
  }, []);
  // A failure is told to the sheet open when it happens.
  useEffect(() => {
    lastProblem = onProblem;
  });
  if (!able) {
    return null;
  }
  const status = job?.page === video.page ? job.status : null;
  if (status === null) {
    return (
      <button
        type="button"
        className="vm-button"
        data-variant="quiet"
        data-size="sm"
        disabled={job !== null}
        onClick={() => start(video)}
      >
        <Film aria-hidden />
        Video
      </button>
    );
  }
  const percent = Math.round(100 * status.fraction);
  return (
    <span className="video-making" role="status">
      <progress max={100} value={percent} aria-label="Making the video" />
      <span className="vm-hint">
        {status.stage === "loading"
          ? "Loading the story…"
          : status.stage === "finishing"
            ? "Finishing the video…"
            : `Making the video, ${percent}%. Keep this page open.`}
      </span>
      <button
        type="button"
        className="vm-button"
        data-size="sm"
        onClick={() => job?.stop.abort()}
      >
        Stop
      </button>
    </span>
  );
}
