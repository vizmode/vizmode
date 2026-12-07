/**
 * Renaming one of the person's stories: its title and its description,
 * in a dialog opened from More (StoryMore.tsx) on the story's page and
 * on its row in My stories (the design system's FormDialog).
 *
 * What the person changes is theirs: the assistant's own naming never
 * changes it afterward, as with a category they chose. A field left
 * empty goes back to the assistant, which names the story again, and
 * the field says so; a story in the gallery, or in review, must keep
 * both, and the field says that instead. The limits are the model's own
 * (core's naming.ts), counted down near the end and refused past it.
 *
 * Renaming a story in the gallery sends it to review again, and the
 * dialog says so in the Share sheet's words before anything is saved:
 * the gallery keeps the approved name until review approves the new
 * one. Where it couldn't be sent yet, the story is renamed all the same,
 * and the dialog stays to say why, with Done.
 *
 * Saving posts to the story's own address (pages/mine/[id]), answered as
 * JSON; the service has the last word, and what it refuses comes back
 * in its own sentences, in the dialog. Saved, the page is told
 * (named.ts), so the heading, the Share sheet and My stories' row show
 * the new name at once.
 */

import { useState } from "react";
import { FormDialog, TextField } from "@vizmode/ui/react";
import type { FieldStatus } from "@vizmode/ui/react";
import type { MyStory, RenameOutcome } from "../contract/contract.ts";
import {
  GALLERY_NEEDS_NAME,
  STORY_DESCRIPTION_LIMIT,
  STORY_TITLE_LIMIT,
} from "../contract/naming.ts";
import { announceName } from "../named.ts";

const UNAVAILABLE =
  "VizMode's story service did not answer. Try again in a minute.";

/** How near its limit a field starts to count down. */
const COUNT_FROM = 20;

export interface RenameDialogProps {
  readonly story: Pick<MyStory, "id" | "title" | "description" | "publication">;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The story as it now stands, once renamed. */
  readonly onRenamed?: (story: MyStory) => void;
}

/**
 * Where a field stands against its limit: over it, in the attention
 * tone, with how far; or null.
 */
export function overBy(
  text: string,
  limit: number,
  what: string,
): FieldStatus | null {
  const over = text.trim().length - limit;
  return over > 0
    ? {
        tone: "attention",
        text: `${over} ${over === 1 ? "character" : "characters"} too long: a ${what} can be up to ${limit}.`,
      }
    : null;
}

/** How many characters are left, near the limit; null further off. */
export function left(text: string, limit: number): string | null {
  const n = limit - text.trim().length;
  return n >= 0 && n <= COUNT_FROM
    ? `${n} ${n === 1 ? "character" : "characters"} left.`
    : null;
}

/**
 * What saving does to a story in the gallery or in review, said before
 * it is saved; null for one that is neither.
 */
function reviewWords(publication: MyStory["publication"]): string | null {
  switch (publication?.state) {
    case "published":
      return "Your changes wait for review. Until they're approved, the gallery keeps showing the story as it was approved.";
    case "in-review":
      return "Review sees the new name. It's listed once the review approves it.";
    case "held":
      return "It's held for a person, who sees it as you submitted it.";
    default:
      return null;
  }
}

export default function RenameDialog(props: RenameDialogProps) {
  const { story } = props;
  const [title, setTitle] = useState(story.title ?? "");
  const [description, setDescription] = useState(story.description ?? "");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  // Renamed, but not sent to review: why, until the dialog closes.
  const [unsent, setUnsent] = useState<readonly string[]>([]);
  // Each opening starts from the story as it stands.
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) {
      setTitle(story.title ?? "");
      setDescription(story.description ?? "");
      setProblems([]);
      setUnsent([]);
    }
  }

  const state = story.publication?.state;
  const reviewed = state === "published" || state === "in-review";
  const titleOver = overBy(title, STORY_TITLE_LIMIT, "title");
  const descriptionOver = overBy(
    description,
    STORY_DESCRIPTION_LIMIT,
    "description",
  );
  const emptied = (text: string) => text.trim() === "";
  const titleStatus: FieldStatus | null =
    titleOver ??
    (reviewed && emptied(title)
      ? { tone: "attention", text: GALLERY_NEEDS_NAME }
      : null);
  const descriptionStatus: FieldStatus | null =
    descriptionOver ??
    (reviewed && emptied(description)
      ? { tone: "attention", text: GALLERY_NEEDS_NAME }
      : null);
  const unchanged =
    title.trim() === (story.title ?? "") &&
    description.trim() === (story.description ?? "");
  const blocked =
    titleStatus !== null || descriptionStatus !== null || unchanged;
  const review = reviewWords(story.publication);

  const save = () => {
    const body = new FormData();
    body.set("action", "rename");
    body.set("title", title);
    body.set("description", description);
    setBusy(true);
    setProblems([]);
    fetch(`/mine/${story.id}`, {
      method: "POST",
      body,
      headers: { accept: "application/json" },
    })
      .then((r) => r.json() as Promise<RenameOutcome>)
      .then((outcome) => {
        if (!outcome.ok) {
          setProblems(outcome.problems);
          return;
        }
        announceName({ story: outcome.story });
        props.onRenamed?.(outcome.story);
        if (outcome.unsent.length > 0) {
          setUnsent(outcome.unsent);
        } else {
          props.onOpenChange(false);
        }
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => setBusy(false));
  };

  if (unsent.length > 0) {
    return (
      <FormDialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title="Story renamed"
        submit="Done"
        cancel={null}
        onSubmit={() => props.onOpenChange(false)}
      >
        <div className="vm-note" data-tone="attention" role="status">
          <p>
            <strong>Not sent for review yet.</strong> Until it is, the gallery
            keeps showing the story as it was approved.
          </p>
          {unsent.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Rename story"
      submit="Save"
      busy={busy ? "Saving…" : null}
      submitDisabled={blocked}
      onSubmit={save}
    >
      <TextField
        label="Title"
        value={title}
        onValueChange={setTitle}
        autoComplete="off"
        invalid={titleStatus !== null}
        {...(titleStatus === null ? {} : { status: titleStatus })}
        {...(titleStatus !== null
          ? {}
          : emptied(title)
            ? { hint: "Left empty, your assistant names it again." }
            : left(title, STORY_TITLE_LIMIT) === null
              ? {}
              : { hint: left(title, STORY_TITLE_LIMIT) })}
      />
      <TextField
        label="Description"
        value={description}
        onValueChange={setDescription}
        lines={3}
        autoComplete="off"
        invalid={descriptionStatus !== null}
        {...(descriptionStatus === null ? {} : { status: descriptionStatus })}
        {...(descriptionStatus !== null
          ? {}
          : {
              hint: emptied(description)
                ? "Left empty, your assistant writes one again."
                : (left(description, STORY_DESCRIPTION_LIMIT) ??
                  "A sentence or two on what it explains."),
            })}
      />
      {review !== null && <p className="vm-hint">{review}</p>}
      {problems.length > 0 && (
        <div className="vm-note" data-tone="attention" role="alert">
          {problems.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
    </FormDialog>
  );
}
