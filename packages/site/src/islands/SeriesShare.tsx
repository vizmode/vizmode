/**
 * Share, on a series' page: its link and Copy link, then the system's
 * own share sheet where the browser has one, in the story sheet's
 * design (StoryShare.tsx, share-parts.tsx). A popover on a wide screen,
 * a sheet from the bottom on a phone. A series has no embed or download
 * yet (PLAN.md, "Series", deferred).
 *
 * Its owner's sheet, with sharing by link and publishing, is the next
 * step's (#172); until then the owner's page shares the same link,
 * which shows only what each person may see.
 *
 * Hydrated on load (client:load), so Share answers the first tap.
 */

import { Share2 } from "lucide-react";
import { useState } from "react";
import { CopyField, List, Popsheet } from "@vizmode/ui/react";
import { SystemShareRow, useSystemShare } from "./share-parts.tsx";

export interface SeriesShareProps {
  readonly title: string;
  /** The series' page, the link to copy. */
  readonly link: string;
}

export default function SeriesShare(props: SeriesShareProps) {
  const [open, setOpen] = useState(false);
  const system = useSystemShare(props.link);
  return (
    <Popsheet
      title="Share"
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="start"
      trigger={
        <button type="button" className="vm-button">
          <Share2 aria-hidden />
          Share
        </button>
      }
    >
      <div className="vm-surface-body">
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
        {system && (
          <List label="More ways to share" className="share-rows">
            <SystemShareRow
              title={props.title}
              url={props.link}
              onShared={() => setOpen(false)}
            />
          </List>
        )}
      </div>
    </Popsheet>
  );
}
