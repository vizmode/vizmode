/**
 * A series' details, edited by its owner in a dialog, in the story's
 * Edit details design (DetailsDialog.tsx) and with its counting
 * (field-limits.ts): the title (SERIES_TITLE_LIMIT), the description
 * (SERIES_DESCRIPTION_LIMIT), the category, and the cover, one of its
 * stories' posters, the first's until another is chosen. It opens from
 * the series' page and from the publish step of its Share sheet, where
 * a missing description is an item to add.
 *
 * New words for a series in the gallery go to review again, and the
 * dialog says so before anything is saved: the gallery keeps the
 * approved words meanwhile. The category and cover carry no author
 * words, so they never wait. A series in the gallery, or in review,
 * keeps its description. What the person types is theirs: their AI
 * won't change it.
 *
 * Saving posts to the series' own address (pages/mine/series/[page]),
 * answered as JSON; the service has the last word, and what it refuses
 * comes back in its own sentences, a title the person has used beside
 * the title.
 */

import { useId, useState } from "react";
import { Choices, FormDialog, Select, TextField } from "@vizmode/ui/react";
import type { FieldStatus } from "@vizmode/ui/react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES } from "../contract/categories.ts";
import type { SeriesOutcome, SeriesView } from "../contract/series.ts";
import {
  SERIES_DESCRIPTION_LIMIT,
  SERIES_TITLE_LIMIT,
} from "../contract/series.ts";
import { UNAVAILABLE, postSeries } from "../series-owner.ts";
import { storyPath } from "../story-paths.ts";
import PosterImage from "../components/PosterImage.tsx";
import { left, overBy } from "./field-limits.ts";
import { aboutTitle } from "./NewSeries.tsx";

export interface SeriesDetailsDialogProps {
  readonly view: SeriesView;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The series as it now stands, once saved. */
  readonly onSaved: (view: SeriesView) => void;
  /** The field that has the focus as it opens; the title. */
  readonly focus?: "title" | "description";
  /** Where the focus goes once it closes (FormDialog's). */
  readonly returnFocus?: () => HTMLElement | null;
}

/** What saving new words does to a series in the gallery or in review; null otherwise. */
function reviewWords(view: SeriesView): string | null {
  switch (view.own?.publication?.state) {
    case "published":
      return "A new title or description waits for review. Until it's approved, the gallery keeps showing the series as it was approved. The category and cover change at once.";
    case "in-review":
      return "Review sees your changes. It's listed once the review approves it.";
    case "held":
      return "It's held for a person, who sees it as you submitted it.";
    default:
      return null;
  }
}

export default function SeriesDetailsDialog(props: SeriesDetailsDialogProps) {
  const { view } = props;
  const coverOf = (v: SeriesView) => v.cover?.id ?? v.stories[0]?.id ?? null;
  const [title, setTitle] = useState(view.title);
  const [description, setDescription] = useState(view.description ?? "");
  const [category, setCategory] = useState<CategoryId | null>(view.category);
  const [cover, setCover] = useState<string | null>(coverOf(view));
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  // Each opening starts from the series as it stands.
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) {
      setTitle(view.title);
      setDescription(view.description ?? "");
      setCategory(view.category);
      setCover(coverOf(view));
      setProblems([]);
    }
  }

  const state = view.own?.publication?.state;
  const reviewed = state === "published" || state === "in-review";
  const titleProblem = problems.find(aboutTitle);
  const others = problems.filter((p) => !aboutTitle(p));
  const titleOver = overBy(title, SERIES_TITLE_LIMIT, "title");
  const titleStatus: FieldStatus | null =
    titleOver ??
    (title.trim() === ""
      ? { tone: "attention", text: "A series needs a title." }
      : titleProblem === undefined
        ? null
        : { tone: "attention", text: titleProblem });
  const descriptionOver = overBy(
    description,
    SERIES_DESCRIPTION_LIMIT,
    "description",
  );
  const descriptionStatus: FieldStatus | null =
    descriptionOver ??
    (reviewed && description.trim() === ""
      ? {
          tone: "attention",
          text: "A series in the gallery keeps a description.",
        }
      : null);
  const descriptionHint =
    left(description, SERIES_DESCRIPTION_LIMIT) ??
    "A sentence or two on what the series covers, and who it's for.";
  const titleHint = left(title, SERIES_TITLE_LIMIT);
  const unchanged =
    title.trim() === view.title &&
    description.trim() === (view.description ?? "") &&
    category === view.category &&
    cover === coverOf(view);
  const blocked =
    titleOver !== null ||
    title.trim() === "" ||
    descriptionStatus !== null ||
    unchanged;
  const review = reviewWords(view);

  const save = () => {
    setBusy(true);
    setProblems([]);
    postSeries<SeriesOutcome>(view.page, {
      action: "details",
      title,
      description,
      ...(category === null ? {} : { category }),
      ...(cover === null || cover === coverOf(view) ? {} : { cover }),
    })
      .then((outcome) => {
        if (!outcome.ok) {
          setProblems(outcome.problems);
          return;
        }
        props.onSaved(outcome.series);
        props.onOpenChange(false);
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => setBusy(false));
  };

  const titleId = useId();
  const descriptionId = useId();
  const returnFocus =
    props.returnFocus === undefined ? {} : { returnFocus: props.returnFocus };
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
        onValueChange={(v) => {
          setTitle(v);
          if (titleProblem !== undefined) {
            setProblems(others);
          }
        }}
        autoComplete="off"
        invalid={titleStatus !== null}
        {...(titleStatus !== null
          ? { status: titleStatus }
          : titleHint === null
            ? {}
            : { hint: titleHint })}
      />
      <TextField
        id={descriptionId}
        label="Description"
        value={description}
        onValueChange={setDescription}
        lines={3}
        autoComplete="off"
        invalid={descriptionStatus !== null}
        {...(descriptionStatus === null
          ? { hint: descriptionHint }
          : { status: descriptionStatus })}
      />
      <Select
        label="Category"
        value={category}
        placeholder="Choose"
        options={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
        onValueChange={setCategory}
      />
      {view.stories.length > 1 && (
        <div className="cover-choices">
          <p className="cover-choices-label">Cover</p>
          <Choices
            label="Cover"
            className="cover-grid"
            value={cover}
            onValueChange={setCover}
            items={view.stories.flatMap((s, i) =>
              s.id === undefined
                ? []
                : [
                    {
                      value: s.id,
                      label: (
                        <span className="cover-choice">
                          <span className="poster">
                            <PosterImage
                              src={`${storyPath(s.page)}/poster.png`}
                              width={192}
                              height={108}
                            />
                          </span>
                          <span className="cover-choice-name">
                            {i + 1}. {s.title}
                          </span>
                        </span>
                      ),
                    },
                  ],
            )}
          />
        </div>
      )}
      <p className="vm-hint">
        What you type here is yours: your AI won't change it.
      </p>
      {review !== null && <p className="vm-hint">{review}</p>}
      {others.length > 0 && (
        <div className="vm-note" data-tone="attention" role="alert">
          {others.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      )}
    </FormDialog>
  );
}
