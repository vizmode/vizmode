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
 * lives in video.ts, not in the sheet: closing the sheet leaves it
 * running, the file downloads when it is done, and the sheet opened
 * again shows where it has got (`useVideoJob`, which the Download row
 * on the sheet's first level reads too). A player's own Download menu
 * on the page shares the job. Stopping it returns the row to ready,
 * without a word: the person chose it.
 */

import { Check, Download, Film, RotateCw } from "lucide-react";
import { useEffect, useState } from "react";
import type { Rehearsal } from "../fixtures/video.ts";
import { rehearseVideo } from "../fixtures/video.ts";
import type { VideoDownload, VideoJob, VideoStatus } from "../video.ts";
import {
  canMakeVideo,
  startVideo,
  videoJob,
  videoMaking,
  watchVideos,
} from "../video.ts";

export type { VideoJob };

function start(video: VideoDownload, rehearsal: Rehearsal | undefined): void {
  startVideo(
    video,
    rehearsal === undefined ? undefined : (o) => rehearseVideo(rehearsal, o),
  );
}

/** Where this story's video stands, kept current. */
export function useVideoJob(video: VideoDownload | undefined): VideoJob {
  const [, redraw] = useState(0);
  useEffect(() => watchVideos(() => redraw((n) => n + 1)), []);
  return videoJob(video);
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
  const busy = videoMaking() && job.state !== "making";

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
