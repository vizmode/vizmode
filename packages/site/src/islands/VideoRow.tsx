/**
 * The Video row of the Share sheet's Download level: it makes the
 * story's MP4 in this browser (video.ts) and saves it, and says how far
 * it has got. Shown only where the browser can encode video.
 *
 * Its states, each a row in the design system's list:
 *
 * - ready: "Video (MP4)", and a download mark; the row starts it;
 * - making: what it is doing, a bar of how far, and Stop;
 * - saved: a check, and the row makes it again;
 * - failed: the reason in the row's own words, and the row tries again.
 *
 * Making a video takes about as long as the story plays, so the job
 * lives in this module, not in the sheet: closing the sheet leaves it
 * running, the file downloads when it is done, and the sheet opened
 * again shows where it has got (`useVideoJob`, which the Download row
 * on the sheet's first level reads too). Stopping it returns the row to
 * ready, without a word: the person chose it.
 */

import { Check, Download, Film, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { Rehearsal } from "../fixtures/video.ts";
import { rehearseVideo } from "../fixtures/video.ts";
import type { VideoDownload, VideoStatus } from "../video.ts";
import { VideoError, canMakeVideo, downloadVideo } from "../video.ts";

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

/** Each story's job, by its play page; at most one is making at a time. */
const jobs = new Map<string, VideoJob>();
const watchers = new Set<() => void>();

function set(page: string, job: VideoJob): void {
  jobs.set(page, job);
  for (const watch of watchers) {
    watch();
  }
}

function making(): boolean {
  return [...jobs.values()].some((j) => j.state === "making");
}

function start(video: VideoDownload, rehearsal: Rehearsal | undefined): void {
  if (making()) {
    return;
  }
  const stop = new AbortController();
  set(video.page, {
    state: "making",
    status: { stage: "loading", fraction: 0 },
    stop,
  });
  const options = {
    signal: stop.signal,
    onProgress: (status: VideoStatus) => {
      if (!stop.signal.aborted) {
        set(video.page, { state: "making", status, stop });
      }
    },
  };
  (rehearsal === undefined
    ? downloadVideo(video, options)
    : rehearseVideo(rehearsal, options)
  ).then(
    () => set(video.page, { state: "saved" }),
    (error: unknown) =>
      set(
        video.page,
        stop.signal.aborted
          ? READY
          : {
              state: "failed",
              message: error instanceof VideoError ? error.message : FAILED,
            },
      ),
  );
}

/** Where this story's video stands, kept current. */
export function useVideoJob(video: VideoDownload | undefined): VideoJob {
  const [, redraw] = useState(0);
  useEffect(() => {
    const watch = () => redraw((n) => n + 1);
    watchers.add(watch);
    return () => {
      watchers.delete(watch);
    };
  }, []);
  return video === undefined ? READY : (jobs.get(video.page) ?? READY);
}

/** Whether this browser can make a video; false until it has said. */
export function useCanMakeVideo(): boolean {
  const [able, setAble] = useState(false);
  useEffect(() => {
    let live = true;
    void canMakeVideo().then((yes) => live && setAble(yes));
    return () => {
      live = false;
    };
  }, []);
  return able;
}

/** What a job in progress is doing, in a few words. */
export function makingLabel(status: VideoStatus): string {
  return status.stage === "loading"
    ? "Loading the story"
    : status.stage === "finishing"
      ? "Finishing the file"
      : `${Math.round(100 * status.fraction)}% · keep this page open`;
}

export interface VideoRowProps {
  readonly video: VideoDownload;
  /** In the fixtures, a rehearsal in place of making one (fixtures/video.ts). */
  readonly rehearsal?: Rehearsal;
}

export function VideoRow({ video, rehearsal }: VideoRowProps) {
  const job = useVideoJob(video);
  const busy = making() && job.state !== "making";

  if (job.state === "making") {
    const percent = Math.round(100 * job.status.fraction);
    return (
      <li>
        <div className="vm-list-row" data-static="" role="status">
          <span className="vm-list-icon">
            <Film aria-hidden />
          </span>
          <span className="vm-list-text">
            Making the video
            <span
              className="vm-progress"
              role="progressbar"
              aria-label="Making the video"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              data-stage={job.status.stage}
            >
              <span style={{ width: `${Math.max(percent, 2)}%` }} />
            </span>
            <span className="vm-hint">{makingLabel(job.status)}</span>
          </span>
          <button
            type="button"
            className="vm-button"
            data-size="sm"
            onClick={() => job.stop.abort()}
          >
            Stop
          </button>
        </div>
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        className="vm-list-row"
        disabled={busy}
        onClick={() => start(video, rehearsal)}
      >
        <span
          className="vm-list-icon"
          data-tone={job.state === "saved" ? "success" : undefined}
        >
          {job.state === "saved" ? <Check aria-hidden /> : <Film aria-hidden />}
        </span>
        <span className="vm-list-text">
          {job.state === "saved"
            ? "Video saved"
            : job.state === "failed"
              ? "The video wasn’t made"
              : "Video (MP4)"}
          <span
            className="vm-hint"
            data-tone={job.state === "failed" ? "attention" : undefined}
          >
            {job.state === "saved"
              ? "In your downloads"
              : job.state === "failed"
                ? job.message
                : busy
                  ? "Another video is being made"
                  : "With its voice and captions"}
          </span>
        </span>
        <span className="vm-list-end">
          {job.state === "failed" ? (
            <RotateCw aria-label="Try again" />
          ) : (
            <Download aria-label="Download" />
          )}
        </span>
      </button>
    </li>
  );
}
