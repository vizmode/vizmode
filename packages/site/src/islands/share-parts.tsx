/**
 * The parts both share sheets are made of: the owner's (ShareSheet.tsx),
 * which also makes links and publishes, and the one anyone watching a
 * public story gets (StoryShare.tsx). One design, the design system's
 * list rows and copy field, so a row, the embed code and the downloads
 * look and read the same in both.
 */

import { Download, Globe, Share } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { CopyField, List, ListRow } from "@vizmode/ui/react";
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
    <ListRow
      icon={props.icon}
      label={props.label}
      end={props.end ?? undefined}
      leads
      disabled={props.disabled ?? false}
      onClick={props.onClick}
    />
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
    <ListRow
      icon={<Share aria-hidden />}
      label="Share to an app"
      onClick={() => {
        navigator
          .share({ title: props.title, url: props.url })
          .then(props.onShared, () => {});
      }}
    />
  );
}

/** The embed code, to copy, and what it does on a page. */
export function EmbedCode(props: { readonly code: string }) {
  return (
    <section className="share-pane">
      <CopyField
        text={props.code}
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
  /**
   * What of the story is narrated, as its owner's page knows it: all of
   * it (`full`), not all (`partial`), or, for a visitor, `unknown`. A
   * download narrates nothing, so the rows say what the file holds, and
   * where lines have none, the owner is told how to narrate them first,
   * where it says what that costs.
   */
  readonly narration?: "full" | "partial" | "unknown";
}) {
  const able = useCanMakeVideo();
  const narration = props.narration ?? "unknown";
  const holds =
    narration === "full"
      ? {
          page: "Plays offline, narration and captions",
          video: "With its narration and captions",
        }
      : narration === "partial"
        ? { page: "Plays offline", video: "With captions" }
        : {
            page: "Plays offline, as it plays here",
            video: "As it plays here, with captions",
          };
  return (
    <>
      {narration === "partial" && (
        <p className="share-lead">
          Lines with no narration download with captions. To narrate them first,
          use the captions button on the player.
        </p>
      )}
      <List label="Files" className="share-rows">
        <ListRow
          icon={<Globe aria-hidden />}
          label="Web page"
          hint={holds.page}
          href={props.page.href}
          download={props.page.name ?? true}
          end={<Download aria-label="Download" />}
        />
        {able && props.video !== undefined && (
          <VideoRow
            video={props.video}
            holds={holds.video}
            {...(props.rehearsal === undefined
              ? {}
              : { rehearsal: props.rehearsal })}
          />
        )}
      </List>
    </>
  );
}
