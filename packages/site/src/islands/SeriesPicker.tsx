/**
 * "Add to a series", from a story's More menu (StoryMore.tsx), on its
 * row in My stories and on its page: the person's series, each with its
 * cover, title, how many stories and where it stands, and New series,
 * named in place. The story goes at the end of the one chosen, and
 * leaves any other, since a story is in one series at a time; for a
 * story already in one, the dialog moves it, and its series is marked
 * as where it is now.
 *
 * The series are asked for as the dialog opens (pages/mine/series, as
 * JSON). Each choice posts to the series' own address, or makes the new
 * one with the story in it; the service has the last word, and what it
 * refuses (a series full at SERIES_STORY_LIMIT, a title the person has
 * used, SERIES_LIMIT series) comes back in its own sentences, in the
 * dialog. Done, the page is told (placed.ts).
 */

import { useEffect, useId, useState } from "react";
import { Choices, FormDialog, TextField } from "@vizmode/ui/react";
import type { FieldStatus } from "@vizmode/ui/react";
import type { MyStory } from "../contract/contract.ts";
import type {
  MySeries,
  SeriesOutcome,
  StoryPlace,
} from "../contract/series.ts";
import {
  SERIES_LIMIT,
  SERIES_STORY_LIMIT,
  SERIES_TITLE_LIMIT,
} from "../contract/series.ts";
import { announcePlace } from "../placed.ts";
import { titleOf } from "../present.ts";
import {
  UNAVAILABLE,
  pickerLine,
  placeIn,
  postSeries,
} from "../series-owner.ts";
import { storyPath } from "../story-paths.ts";
import PosterImage from "../components/PosterImage.tsx";
import { left, overBy } from "./field-limits.ts";
import { aboutTitle } from "./NewSeries.tsx";

/** The choice of New series, among the series' pages. */
const NEW = "new";

export interface SeriesPickerProps {
  readonly story: Pick<MyStory, "id" | "title" | "opening" | "series">;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Where the story now stands, once it is placed. */
  readonly onPlaced?: (place: StoryPlace | null) => void;
  /** Where the focus goes once it closes (FormDialog's). */
  readonly returnFocus?: () => HTMLElement | null;
}

type Listing =
  | { readonly state: "loading" }
  | { readonly state: "failed"; readonly problems: readonly string[] }
  | { readonly state: "listed"; readonly series: readonly MySeries[] };

export default function SeriesPicker(props: SeriesPickerProps) {
  const { story } = props;
  const now = story.series?.page ?? null;
  const [listing, setListing] = useState<Listing>({ state: "loading" });
  const [chosen, setChosen] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const titleId = useId();

  // Each opening asks for the series as they stand.
  useEffect(() => {
    if (!props.open) {
      return;
    }
    let live = true;
    setListing({ state: "loading" });
    setChosen(null);
    setTitle("");
    setProblems([]);
    fetch("/mine/series", { headers: { accept: "application/json" } })
      .then(
        (r) =>
          r.json() as Promise<
            | { ok: true; series: readonly MySeries[] }
            | { ok: false; problems: readonly string[] }
          >,
      )
      .then((answer) => {
        if (!live) {
          return;
        }
        if (!answer.ok) {
          setListing({ state: "failed", problems: answer.problems });
          return;
        }
        setListing({ state: "listed", series: answer.series });
        // With none yet, New series is the one choice.
        if (answer.series.length === 0) {
          setChosen(NEW);
        }
      })
      .catch(() => {
        if (live) {
          setListing({ state: "failed", problems: [UNAVAILABLE] });
        }
      });
    return () => {
      live = false;
    };
  }, [props.open]);

  const series = listing.state === "listed" ? listing.series : [];
  const full = series.length >= SERIES_LIMIT;
  const making = chosen === NEW;
  const titleProblem = problems.find(aboutTitle);
  const others = making ? problems.filter((p) => !aboutTitle(p)) : problems;
  const titleOver = overBy(title, SERIES_TITLE_LIMIT, "title");
  const titleStatus: FieldStatus | null =
    titleOver ??
    (making && titleProblem !== undefined
      ? { tone: "attention", text: titleProblem }
      : null);
  const name = titleOf(story);

  const placed = (outcome: SeriesOutcome) => {
    if (!outcome.ok) {
      setProblems(outcome.problems);
      setBusy(false);
      return;
    }
    const place = placeIn(outcome.series, story.id);
    announcePlace({ storyId: story.id, series: place });
    props.onPlaced?.(place);
    setBusy(false);
    props.onOpenChange(false);
  };

  const submit = () => {
    if (chosen === null) {
      return;
    }
    setBusy(true);
    setProblems([]);
    const asked =
      chosen === NEW
        ? postSeries<SeriesOutcome>(null, {
            action: "create",
            title,
            story: [story.id],
          })
        : postSeries<SeriesOutcome>(chosen, {
            action: "add",
            story: [story.id],
          });
    asked.then(placed).catch(() => {
      setProblems([UNAVAILABLE]);
      setBusy(false);
    });
  };

  const moving = now !== null;
  const blocked =
    chosen === null ||
    chosen === now ||
    (making && (title.trim() === "" || titleOver !== null));
  const returnFocus =
    props.returnFocus === undefined ? {} : { returnFocus: props.returnFocus };
  return (
    <FormDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={moving ? "Move to another series" : "Add to a series"}
      submit={making ? "Make series" : moving ? "Move" : "Add"}
      busy={busy ? (moving ? "Moving…" : "Adding…") : null}
      submitDisabled={blocked}
      onSubmit={submit}
      {...returnFocus}
      initialFocus={() =>
        document.querySelector<HTMLElement>(
          ".series-choices .vm-choice:not(:disabled)",
        )
      }
    >
      {listing.state === "loading" ? (
        <p className="vm-hint series-choices-wait" role="status">
          Finding your series…
        </p>
      ) : listing.state === "failed" ? (
        <div className="vm-note" data-tone="attention" role="alert">
          {listing.problems.map((m) => (
            <p key={m}>{m}</p>
          ))}
        </div>
      ) : (
        <div className="series-choices">
          <Choices
            label="Series"
            value={chosen}
            onValueChange={setChosen}
            items={[
              ...series.map((s) => {
                const here = s.page === now;
                const roomless = !here && s.stories >= SERIES_STORY_LIMIT;
                return {
                  value: s.page,
                  disabled: here || roomless,
                  label: (
                    <>
                      <span
                        className="series-choice-cover stacked"
                        aria-hidden="true"
                      >
                        <span className="poster">
                          {s.cover !== null && (
                            <PosterImage
                              src={`${storyPath(s.cover)}/poster.png`}
                              width={128}
                              height={72}
                            />
                          )}
                        </span>
                      </span>
                      <span className="series-choice-text">
                        <span className="series-choice-title">{s.title}</span>
                        <span className="vm-hint">
                          {here
                            ? `It's in this one now · ${pickerLine(s)}`
                            : roomless
                              ? `Full: a series holds at most ${SERIES_STORY_LIMIT} stories`
                              : pickerLine(s)}
                        </span>
                      </span>
                    </>
                  ),
                };
              }),
              {
                value: NEW,
                disabled: full,
                label: (
                  <>
                    <span
                      className="series-choice-cover series-choice-plus"
                      aria-hidden="true"
                    >
                      +
                    </span>
                    <span className="series-choice-text">
                      <span className="series-choice-title">New series</span>
                      <span className="vm-hint">
                        {full
                          ? `You have ${SERIES_LIMIT} series, the most one person keeps.`
                          : "Name it, and this story is its first."}
                      </span>
                    </span>
                  </>
                ),
              },
            ]}
          />
          {making && (
            <TextField
              id={titleId}
              label="New series' title"
              value={title}
              onValueChange={(v) => {
                setTitle(v);
                if (titleProblem !== undefined) {
                  setProblems(others);
                }
              }}
              autoComplete="off"
              autoFocus
              invalid={titleStatus !== null}
              {...(titleStatus !== null
                ? { status: titleStatus }
                : (() => {
                    const h = left(title, SERIES_TITLE_LIMIT);
                    return h === null ? {} : { hint: h };
                  })())}
            />
          )}
        </div>
      )}
      <p className="vm-hint">
        “{name}” goes at the end. A story is in one series at a time.
      </p>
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
