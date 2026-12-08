/**
 * The owner's More menu on one of their stories, on its page and on its
 * row in My stories: Edit details, its series, and Delete, each done
 * rarely, so they wait behind the menu (the design system's Menu). Edit
 * details opens a dialog of the story's title and description
 * (DetailsDialog.tsx), and the focus comes back to the menu's button
 * once it closes. "Add to series…" opens the person's series to choose
 * from or name a new one (SeriesPicker.tsx); a story in one moves to
 * another the same way, or is taken out, which asks first, as its place
 * in the order is lost. Delete can't be taken back, so it asks first
 * (ConfirmDialog).
 *
 * Each posts to the story's own address (pages/mine/[id]), answered as
 * JSON, and the service has the last word: what it refuses comes back
 * in its own sentences, in the dialog. Deleted, the person lands on My
 * stories, which says quietly what was deleted (DELETED_KEY).
 */

import {
  Ellipsis,
  ListMinus,
  ListPlus,
  PencilLine,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDialog, Menu } from "@vizmode/ui/react";
import type {
  Deletion,
  MyStory,
  PublicationState,
} from "../contract/contract.ts";
import type { SeriesOutcome } from "../contract/series.ts";
import { DELETED_KEY } from "../deleted.ts";
import { announcePlace } from "../placed.ts";
import { titleOf } from "../present.ts";
import { postSeries } from "../series-owner.ts";
import DetailsDialog from "./DetailsDialog.tsx";
import SeriesPicker from "./SeriesPicker.tsx";

const UNAVAILABLE =
  "VizMode's story service did not answer. Try again in a minute.";

/** What else deleting ends, for this story: its link, its embeds, the gallery. */
function consequences(
  shared: boolean,
  publication: PublicationState | undefined,
): string {
  const published = publication === "published";
  const inReview = publication === "in-review" || publication === "held";
  if (shared && published) {
    return " Its link and any embeds stop working, and it leaves the gallery.";
  }
  if (shared) {
    return ` Its link and any embeds stop working${inReview ? ", and its review is withdrawn" : ""}.`;
  }
  if (published) {
    return " It leaves the gallery, and any embeds stop working.";
  }
  return inReview ? " Its review is withdrawn." : "";
}

export interface StoryMoreProps {
  readonly story: Pick<
    MyStory,
    | "id"
    | "title"
    | "opening"
    | "description"
    | "share"
    | "publication"
    | "series"
  >;
  /** A row's button is the small one. */
  readonly size?: "md" | "sm";
  /** Which edge of the button the menu lines up with; the end. */
  readonly align?: "start" | "end";
  /** The story as it now stands, once its details are saved. */
  readonly onSaved?: (story: MyStory) => void;
  /**
   * Whether series can be made here (series.ts's canSeries): only with
   * the story service behind. Without, the menu has no series lines.
   */
  readonly series?: boolean;
}

export default function StoryMore({
  story: given,
  size = "md",
  align = "end",
  onSaved,
  series: seriesHere = true,
}: StoryMoreProps) {
  // The story as it stands: as given, or as edited here since.
  const [story, setStory] = useState(given);
  const [was, setWas] = useState(given);
  if (given !== was) {
    setWas(given);
    setStory(given);
  }
  const [editing, setEditing] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const name = titleOf(story);

  const remove = () => {
    const body = new FormData();
    body.set("action", "delete");
    setBusy(true);
    fetch(`/mine/${story.id}`, {
      method: "POST",
      body,
      headers: { accept: "application/json" },
    })
      .then((r) => r.json() as Promise<Deletion>)
      .then((outcome) => {
        if (outcome.ok) {
          sessionStorage.setItem(DELETED_KEY, name);
          location.assign("/mine?deleted");
          return;
        }
        setProblems(outcome.problems);
        setBusy(false);
      })
      .catch(() => {
        setProblems([UNAVAILABLE]);
        setBusy(false);
      });
  };

  // Taken out of its series, which asks first: its place is lost.
  const takeOut = () => {
    const from = story.series;
    if (from === null) {
      return;
    }
    setBusy(true);
    postSeries<SeriesOutcome>(from.page, {
      action: "remove",
      story: [story.id],
    })
      .then((outcome) => {
        if (!outcome.ok) {
          setProblems(outcome.problems);
          return;
        }
        setStory((s) => ({ ...s, series: null }));
        announcePlace({ storyId: story.id, series: null });
        setRemoving(false);
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => setBusy(false));
  };

  const shared = story.share !== null;
  const inSeries = story.series;
  return (
    <>
      <Menu
        align={align}
        trigger={
          <button
            ref={button}
            type="button"
            className="vm-button"
            data-shape="icon"
            data-size={size === "sm" ? "sm" : undefined}
            data-variant={size === "sm" ? "quiet" : undefined}
            aria-label={size === "sm" ? `More for ${name}` : "More"}
          >
            <Ellipsis aria-hidden />
          </button>
        }
        items={[
          {
            key: "details",
            icon: <PencilLine aria-hidden />,
            label: "Edit details…",
            onSelect: () => setEditing(true),
          },
          ...(!seriesHere
            ? []
            : inSeries === null
              ? [
                  {
                    key: "series",
                    icon: <ListPlus aria-hidden />,
                    label: "Add to series…",
                    onSelect: () => setPlacing(true),
                  },
                ]
              : [
                  {
                    key: "series",
                    icon: <ListPlus aria-hidden />,
                    label: "Move to another series…",
                    onSelect: () => setPlacing(true),
                  },
                  {
                    key: "unseries",
                    icon: <ListMinus aria-hidden />,
                    label: "Remove from series…",
                    onSelect: () => {
                      setProblems([]);
                      setRemoving(true);
                    },
                  },
                ]),
          {
            key: "delete",
            icon: <Trash2 aria-hidden />,
            label: "Delete story…",
            onSelect: () => {
              setProblems([]);
              setAsking(true);
            },
          },
        ]}
      />
      <DetailsDialog
        story={story}
        open={editing}
        onOpenChange={setEditing}
        onSaved={(saved) => {
          setStory(saved);
          onSaved?.(saved);
        }}
        returnFocus={() => button.current}
      />
      <SeriesPicker
        story={story}
        open={placing}
        onOpenChange={setPlacing}
        onPlaced={(series) => setStory((s) => ({ ...s, series }))}
        returnFocus={() => button.current}
      />
      <ConfirmDialog
        open={removing}
        onOpenChange={(open) => {
          if (!busy) {
            setRemoving(open);
          }
        }}
        title="Remove from series?"
        confirm="Remove"
        busy={busy ? "Removing…" : null}
        onConfirm={takeOut}
      >
        <p>
          <strong>{name}</strong> leaves{" "}
          {inSeries === null ? "its series" : `“${inSeries.title}”`}, and the
          stories after it move up. The story itself stays as it is.
        </p>
        {problems.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {problems.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={asking}
        onOpenChange={(open) => {
          if (!busy) {
            setAsking(open);
          }
        }}
        title="Delete this story?"
        confirm="Delete"
        destructive
        busy={busy ? "Deleting…" : null}
        onConfirm={remove}
      >
        <p>
          <strong>{name}</strong> will be deleted, with everything in it.
          {consequences(shared, story.publication?.state)}
          {shared || story.publication?.state === "published"
            ? " Copies others made from it keep playing."
            : ""}
        </p>
        <p>This can't be undone.</p>
        {problems.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {problems.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
