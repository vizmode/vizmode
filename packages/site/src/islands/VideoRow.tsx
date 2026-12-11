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
 * on the sheet's first level reads too). A player's own Share on the
 * page shows the same job. Stopping it returns the row to ready,
 * without a word: the person chose it.
 */

import { Check, Download, Film, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ListRow, Progress } from "@vizmode/ui/react";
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
  /** What the video holds, beneath its name while nothing is under way. */
  readonly holds: string;
}

export function VideoRow({ video, rehearsal, holds }: VideoRowProps) {
  const job = useVideoJob(video);
  const busy = videoMaking() && job.state !== "making";
  // The focus follows what the person pressed: from the row to its
  // Stop as making begins, and back to the row when it ends.
  const row = useRef<HTMLElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const moved = useRef<"stop" | "row" | null>(null);
  useEffect(() => {
    const to =
      moved.current === "stop" && job.state === "making"
        ? stop.current
        : moved.current === "row" && job.state !== "making"
          ? row.current
          : null;
    if (to !== null) {
      moved.current = null;
      to.focus();
    }
  });

  if (job.state === "making") {
    return (
      <ListRow
        icon={<Film aria-hidden />}
        label="Making the video"
        hint={makingLabel(job.status)}
        action={
          <button
            ref={stop}
            type="button"
            className="vm-button"
            data-size="sm"
            onClick={() => {
              moved.current = "row";
              job.stop.abort();
            }}
          >
            Stop
          </button>
        }
      >
        <Progress
          fraction={job.status.fraction}
          label="Making the video"
          pending={
            job.status.stage === "loading" || job.status.stage === "finishing"
          }
        />
      </ListRow>
    );
  }

  return (
    <ListRow
      rowRef={row}
      icon={
        job.state === "saved" ? <Check aria-hidden /> : <Film aria-hidden />
      }
      {...(job.state === "saved" ? { iconTone: "success" as const } : {})}
      label={
        job.state === "saved"
          ? "Video saved"
          : job.state === "failed"
            ? "The video wasn’t made"
            : "Video (MP4)"
      }
      hint={
        job.state === "saved"
          ? "In your downloads"
          : job.state === "failed"
            ? job.message
            : busy
              ? "Another video is being made"
              : holds
      }
      {...(job.state === "failed" ? { hintTone: "attention" as const } : {})}
      end={
        job.state === "failed" ? (
          <RotateCw aria-label="Try again" />
        ) : (
          <Download aria-label="Download" />
        )
      }
      disabled={busy}
      onClick={() => {
        moved.current = "stop";
        start(video, rehearsal);
      }}
    />
  );
}
