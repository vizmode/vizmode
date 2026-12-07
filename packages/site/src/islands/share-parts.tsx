/**
 * The parts both share sheets are made of: the owner's (ShareSheet.tsx),
 * which also makes links and publishes, and the one anyone watching a
 * public story gets (StoryShare.tsx). One design, so a row, the embed
 * code and the downloads look and read the same in both.
 */

import { ChevronRight, Globe, Download, Share } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { CopyField } from "@vizmode/ui/react";
import type { Rehearsal } from "../fixtures/video.ts";
import type { VideoDownload } from "../video.ts";
import type { VideoJob } from "./VideoRow.tsx";
import { VideoRow, useCanMakeVideo } from "./VideoRow.tsx";

export interface RowProps {
  readonly icon: ReactNode;
  readonly label: string;
  /** What the row's end says: a state, or "Soon". */
  readonly end?: string | null;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

/** A row that leads one level in. */
export function Row(props: RowProps) {
  return (
    <li>
      <button
        type="button"
        className="vm-list-row"
        disabled={props.disabled ?? false}
        onClick={props.onClick}
      >
        <span className="vm-list-icon">{props.icon}</span>
        <span className="vm-list-text">{props.label}</span>
        <span className="vm-list-end">
          {props.end}
          {props.disabled !== true && <ChevronRight aria-hidden />}
        </span>
      </button>
    </li>
  );
}

/**
 * Whether this browser has a share sheet of its own (`navigator.share`):
 * phones and tablets above all. False on the server and until the first
 * effect, so the server's HTML and the first render agree.
 */
export function useSystemShare(url: string | null): boolean {
  const [able, setAble] = useState(false);
  useEffect(() => {
    setAble(
      url !== null &&
        typeof navigator.share === "function" &&
        (navigator.canShare?.({ url }) ?? true),
    );
  }, [url]);
  return able;
}

/**
 * The row that hands the link to the system's own share sheet, for
 * Messages, Mail and the rest. It acts at once, so it leads nowhere and
 * has no chevron. `onShared` follows a share that went through;
 * dismissing the system's sheet is no failure, and says nothing.
 */
export function SystemShareRow(props: {
  readonly title: string;
  readonly url: string;
  readonly onShared: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        className="vm-list-row"
        onClick={() => {
          navigator
            .share({ title: props.title, url: props.url })
            .then(props.onShared, () => {});
        }}
      >
        <span className="vm-list-icon">
          <Share aria-hidden />
        </span>
        <span className="vm-list-text">Share to an app</span>
      </button>
    </li>
  );
}

/** The embed code, to copy, and what it does on a page. */
export function EmbedCode(props: { readonly code: string }) {
  return (
    <section className="share-pane">
      <CopyField
        text={props.code}
        what="the embed code"
        lines={3}
        label="Copy code"
        variant="primary"
      />
      <p className="vm-hint">
        Fits the width of its column, with the player's bar beneath.
      </p>
    </section>
  );
}

/** What the Download row says: what there is, or a video on its way. */
export function downloadsEnd(job: VideoJob, video: boolean): string {
  return job.state === "making"
    ? `Video ${Math.round(100 * job.status.fraction)}%`
    : video
      ? "Web page, video"
      : "Web page";
}

/** The story as one web page: where it is, and its file's name if the server doesn't give one. */
export interface WebPage {
  readonly href: string;
  readonly name?: string;
}

/**
 * The story as files: one web page, and a video where this browser can
 * make one.
 */
export function Downloads(props: {
  readonly page: WebPage;
  readonly video: VideoDownload | undefined;
  readonly rehearsal?: Rehearsal | undefined;
}) {
  const able = useCanMakeVideo();
  return (
    <ul className="vm-list share-pane" aria-label="Files">
      <li>
        <a
          className="vm-list-row"
          href={props.page.href}
          download={props.page.name ?? true}
        >
          <span className="vm-list-icon">
            <Globe aria-hidden />
          </span>
          <span className="vm-list-text">
            Web page
            <span className="vm-hint">Plays offline, voice and all</span>
          </span>
          <span className="vm-list-end">
            <Download aria-label="Download" />
          </span>
        </a>
      </li>
      {able && props.video !== undefined && (
        <VideoRow
          video={props.video}
          {...(props.rehearsal === undefined
            ? {}
            : { rehearsal: props.rehearsal })}
        />
      )}
    </ul>
  );
}
