/**
 * A story's details, its title and its description, edited by its
 * owner in a dialog (the design system's FormDialog). It opens from
 * More's "Edit details…" (StoryMore.tsx), on the story's page and on its
 * row in My stories, and from the publish step, where a missing title or
 * description is an item to add (ShareSheet.tsx), the dialog over the
 * sheet, the person back on the step once it is saved.
 *
 * What the person changes is theirs: the AI's own naming never changes
 * it afterward, as with a category they chose, and the dialog says so.
 * A field emptied goes back to the AI, which names the story again, and
 * the field says so; a story in the gallery, or in review, must keep
 * both, and the field says that instead. The limits are the model's own
 * (core's naming.ts), counted down near the end and refused past it.
 *
 * Changing a story in the gallery sends it to review again, and the
 * dialog says so in the Share sheet's words before anything is saved:
 * the gallery keeps the approved details until review approves the new
 * ones. Where it couldn't be sent yet, the details are saved all the
 * same, and the dialog stays to say why, with Done.
 *
 * Saving posts to the story's own address (pages/mine/[id]) as a rename,
 * answered as JSON; the service has the last word, and what it refuses
 * comes back in its own sentences, in the dialog. Saved, the page is
 * told (named.ts), so the heading, the Share sheet and My stories' row
 * show the new details at once.
 */

import { useId, useState } from "react";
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

export interface DetailsDialogProps {
  readonly story: Pick<
    MyStory,
    "id" | "title" | "opening" | "description" | "publication"
  >;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The story as it now stands, once saved. */
  readonly onSaved?: (story: MyStory) => void;
  /** The field that has the focus as it opens; the title. */
  readonly focus?: "title" | "description";
  /** Where the focus goes once it closes (FormDialog's). */
  readonly returnFocus?: () => HTMLElement | null;
}

/**
 * Where a field stands against its limit: over it, in the attention
 * tone, with how far; or null.
 */
function overBy(text: string, limit: number, what: string): FieldStatus | null {
  const over = text.trim().length - limit;
  return over > 0
    ? {
        tone: "attention",
        text: `${over} ${over === 1 ? "character" : "characters"} too long: a ${what} can be up to ${limit}.`,
      }
    : null;
}

/** How many characters are left, near the limit; null further off. */
function left(text: string, limit: number): string | null {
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
      return "Review sees your changes. It's listed once the review approves it.";
    case "held":
      return "It's held for a person, who sees it as you submitted it.";
    default:
      return null;
  }
}

export default function DetailsDialog(props: DetailsDialogProps) {
  const { story } = props;
  const [title, setTitle] = useState(story.title ?? "");
  const [description, setDescription] = useState(story.description ?? "");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  // Saved, but not sent to review: why, until the dialog closes.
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
  // A field's line beneath: what emptying it does, where it had a value
  // to empty; how much room is left, near the limit; or, for the
  // description, what it's for.
  const titleHint =
    story.title !== null && emptied(title)
      ? "Left empty, your AI names it again."
      : left(title, STORY_TITLE_LIMIT);
  const descriptionHint =
    story.description !== null && emptied(description)
      ? "Left empty, your AI writes one again."
      : (left(description, STORY_DESCRIPTION_LIMIT) ??
        "A sentence or two on what it explains.");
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
        props.onSaved?.(outcome.story);
        if (outcome.unsent.length > 0) {
          setUnsent(outcome.unsent);
        } else {
          props.onOpenChange(false);
        }
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => setBusy(false));
  };

  const returnFocus =
    props.returnFocus === undefined ? {} : { returnFocus: props.returnFocus };
  const titleId = useId();
  const descriptionId = useId();
  if (unsent.length > 0) {
    return (
      <FormDialog
        open={props.open}
        onOpenChange={props.onOpenChange}
        title="Details saved"
        submit="Done"
        cancel={null}
        onSubmit={() => props.onOpenChange(false)}
        {...returnFocus}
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
      title="Edit details"
      submit="Save"
      busy={busy ? "Saving…" : null}
      submitDisabled={blocked}
      onSubmit={save}
      {...returnFocus}
      initialFocus={() =>
        document.getElementById(
          props.focus === "description" ? descriptionId : titleId,
        )
      }
    >
      <TextField
        id={titleId}
        label="Title"
        value={title}
        onValueChange={setTitle}
        autoComplete="off"
        {...(story.title === null && story.opening !== null
          ? { placeholder: story.opening }
          : {})}
        invalid={titleStatus !== null}
        {...(titleStatus !== null
          ? { status: titleStatus }
          : titleHint === null
            ? {}
            : { hint: titleHint })}
      />
      <TextField
        label="Description"
        value={description}
        onValueChange={setDescription}
        lines={3}
        id={descriptionId}
        autoComplete="off"
        invalid={descriptionStatus !== null}
        {...(descriptionStatus === null
          ? { hint: descriptionHint }
          : { status: descriptionStatus })}
      />
      <p className="vm-hint">
        What you type here is yours: your AI won't change it.
      </p>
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
