/**
 * New series, on My stories' Series tab: a button, and a dialog of its
 * title and what it is (the design system's FormDialog, as a story's
 * Edit details is). Made, the person goes to its page, to add stories
 * to it. A person keeps SERIES_LIMIT series at most; at that, the
 * button says so rather than open. The service has the last word, and
 * what it refuses, such as a title the person has used, comes back in
 * its own sentences, beside the field it is about.
 */

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { FormDialog, TextField } from "@vizmode/ui/react";
import type { FieldStatus } from "@vizmode/ui/react";
import type { SeriesOutcome } from "../contract/series.ts";
import {
  SERIES_DESCRIPTION_LIMIT,
  SERIES_LIMIT,
  SERIES_TITLE_LIMIT,
} from "../contract/series.ts";
import { seriesPath } from "../series-paths.ts";
import { UNAVAILABLE, postSeries } from "../series-owner.ts";
import { left, overBy } from "./field-limits.ts";

export interface NewSeriesProps {
  /** How many series the person has now. */
  readonly count: number;
  /** The empty state's one action: the primary button. */
  readonly primary?: boolean;
}

/** Whether a refusal is about the title, to show beside it. */
export function aboutTitle(problem: string): boolean {
  return /series called|title/i.test(problem);
}

export default function NewSeries(props: NewSeriesProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const button = useRef<HTMLButtonElement>(null);
  const full = props.count >= SERIES_LIMIT;

  const titleProblem = problems.find(aboutTitle);
  const others = problems.filter((p) => !aboutTitle(p));
  const titleOver = overBy(title, SERIES_TITLE_LIMIT, "title");
  const titleStatus: FieldStatus | null =
    titleOver ??
    (titleProblem === undefined
      ? null
      : { tone: "attention", text: titleProblem });
  const descriptionStatus = overBy(
    description,
    SERIES_DESCRIPTION_LIMIT,
    "description",
  );
  const titleHint = left(title, SERIES_TITLE_LIMIT);
  const descriptionHint =
    left(description, SERIES_DESCRIPTION_LIMIT) ??
    "A sentence or two on what the series covers.";

  const make = () => {
    setBusy(true);
    setProblems([]);
    postSeries<SeriesOutcome>(null, {
      action: "create",
      title,
      description,
    })
      .then((outcome) => {
        if (outcome.ok) {
          location.assign(seriesPath(outcome.series.page));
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

  return (
    <>
      <button
        ref={button}
        type="button"
        className="vm-button"
        data-variant={props.primary === true ? "primary" : undefined}
        aria-disabled={full ? "true" : undefined}
        aria-describedby={full ? "new-series-full" : undefined}
        onClick={() => {
          if (full) {
            return;
          }
          setTitle("");
          setDescription("");
          setProblems([]);
          setOpen(true);
        }}
      >
        <Plus aria-hidden />
        New series
      </button>
      {full && (
        <span id="new-series-full" className="vm-hint new-series-full">
          You have {SERIES_LIMIT} series, the most one person keeps. Delete one
          to make another.
        </span>
      )}
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="New series"
        submit="Make series"
        busy={busy ? "Making…" : null}
        submitDisabled={
          title.trim() === "" ||
          titleOver !== null ||
          descriptionStatus !== null
        }
        onSubmit={make}
        returnFocus={() => button.current}
      >
        <TextField
          label="Title"
          value={title}
          onValueChange={(v) => {
            setTitle(v);
            if (titleProblem !== undefined) {
              setProblems(others);
            }
          }}
          autoComplete="off"
          placeholder="Lessons on ratios"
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
          autoComplete="off"
          invalid={descriptionStatus !== null}
          {...(descriptionStatus === null
            ? { hint: descriptionHint }
            : { status: descriptionStatus })}
        />
        <p className="vm-hint">
          It starts private. Add stories to it on its page, in the order they're
          meant to be watched.
        </p>
        {others.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {others.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
      </FormDialog>
    </>
  );
}
