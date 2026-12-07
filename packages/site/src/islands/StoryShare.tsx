/**
 * Share, for anyone watching a story that is shared or published: the
 * share sheet people know, in the same design as the owner's
 * (ShareSheet.tsx) and made of its parts (share-parts.tsx), less what
 * only the owner may do. A popover on a wide screen, a sheet from the
 * bottom on a phone (the design system's Popsheet). The player's own
 * Share, in its bar, is the page's one, and opens it (share-asked.ts).
 *
 * - The link and Copy link first.
 * - Then the rows: the system's own share sheet where the browser has
 *   one (phones and tablets above all), the embed code one level in,
 *   and Download one level in: the web page, and the video, made in
 *   this browser where it can encode one (VideoRow.tsx).
 *
 * Hydrated on load (client:load), so Share answers the first tap.
 */

import { Code2, Download } from "lucide-react";
import { useState } from "react";
import { CopyField, List, Popsheet } from "@vizmode/ui/react";
import type { Rehearsal } from "../fixtures/video.ts";
import { backToPlayer, useAskedToShare } from "../share-asked.ts";
import type { VideoDownload } from "../video.ts";
import type { WebPage } from "./share-parts.tsx";
import {
  Downloads,
  EmbedCode,
  Row,
  SystemShareRow,
  downloadsEnd,
  useSystemShare,
} from "./share-parts.tsx";
import { useCanMakeVideo, useVideoJob } from "./VideoRow.tsx";

export interface StoryShareProps {
  readonly title: string;
  /** The story's page, the link to copy. */
  readonly link: string;
  /** The code that embeds it in another page. */
  readonly embed: string;
  /** The story as one web page to download. */
  readonly page: WebPage;
  /** Its video, made in this browser where it can (video.ts). */
  readonly video?: VideoDownload;
  /** In the fixtures, a rehearsal of making it (fixtures/video.ts). */
  readonly videoRehearsal?: Rehearsal;
}

type View = "main" | "embed" | "download";

const TITLES: Readonly<Record<View, string>> = {
  main: "Share",
  embed: "Embed",
  download: "Download",
};

export default function StoryShare(props: StoryShareProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>("main");
  const system = useSystemShare(props.link);
  const job = useVideoJob(props.video);
  const able = useCanMakeVideo();
  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setView("main");
    }
  };
  const anchor = useAskedToShare(open, openChange);
  return (
    <Popsheet
      title={TITLES[view]}
      {...(view === "main" ? {} : { onBack: () => setView("main") })}
      open={open}
      onOpenChange={openChange}
      anchor={anchor}
      side="bottom"
      align="end"
      returnFocus={backToPlayer}
    >
      <div className="vm-surface-body" data-view={view}>
        {view === "main" ? (
          <>
            <section className="share-link" aria-label="Link">
              <CopyField
                text={props.link}
                shown={props.link.replace(/^https?:\/\//, "")}
                name="Link"
                lines={1}
                label="Copy link"
                variant="primary"
              />
            </section>
            <List label="More ways to share" className="share-rows">
              {system && (
                <SystemShareRow
                  title={props.title}
                  url={props.link}
                  onShared={() => setOpen(false)}
                />
              )}
              <Row
                icon={<Code2 aria-hidden />}
                label="Embed"
                onClick={() => setView("embed")}
              />
              <Row
                icon={<Download aria-hidden />}
                label="Download"
                end={downloadsEnd(job, able && props.video !== undefined)}
                onClick={() => setView("download")}
              />
            </List>
          </>
        ) : view === "embed" ? (
          <EmbedCode code={props.embed} />
        ) : (
          <Downloads
            page={props.page}
            video={props.video}
            rehearsal={props.videoRehearsal}
          />
        )}
      </div>
    </Popsheet>
  );
}
