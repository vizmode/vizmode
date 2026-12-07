/**
 * The owner's More menu on one of their stories, on its page and on its
 * row in My stories: Edit details, and Delete, each done rarely, so they
 * wait behind the menu (the design system's Menu). Edit details opens a
 * dialog of the story's title and description (DetailsDialog.tsx), and
 * the focus comes back to the menu's button once it closes. Delete can't
 * be taken back, so it asks first (ConfirmDialog).
 *
 * Each posts to the story's own address (pages/mine/[id]), answered as
 * JSON, and the service has the last word: what it refuses comes back
 * in its own sentences, in the dialog. Deleted, the person lands on My
 * stories, which says quietly what was deleted (DELETED_KEY).
 */

import { Ellipsis, PencilLine, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmDialog, Menu } from "@vizmode/ui/react";
import type {
  Deletion,
  MyStory,
  PublicationState,
} from "../contract/contract.ts";
import { DELETED_KEY } from "../deleted.ts";
import { titleOf } from "../present.ts";
import DetailsDialog from "./DetailsDialog.tsx";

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
    "id" | "title" | "opening" | "description" | "share" | "publication"
  >;
  /** A row's button is the small one. */
  readonly size?: "md" | "sm";
  /** Which edge of the button the menu lines up with; the end. */
  readonly align?: "start" | "end";
  /** The story as it now stands, once its details are saved. */
  readonly onSaved?: (story: MyStory) => void;
}

export default function StoryMore({
  story: given,
  size = "md",
  align = "end",
  onSaved,
}: StoryMoreProps) {
  // The story as it stands: as given, or as edited here since.
  const [story, setStory] = useState(given);
  const [was, setWas] = useState(given);
  if (given !== was) {
    setWas(given);
    setStory(given);
  }
  const [editing, setEditing] = useState(false);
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

  const shared = story.share !== null;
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
