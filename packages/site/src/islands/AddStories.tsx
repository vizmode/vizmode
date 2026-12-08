/**
 * "Add stories", at the end of the owner's series page: the person's
 * stories that are in no series, newest first, a page at a time (My
 * stories' own pages, as JSON), each with a checkbox. The ones checked
 * go at the series' end in the order they were made, oldest first, as
 * lessons made in order would be; dragging puts them anywhere after.
 *
 * A series holds SERIES_STORY_LIMIT stories at most: the dialog counts
 * the room left and says so before anything is sent. The service has
 * the last word; a refusal partway (the stories before it added) comes
 * back in its own sentences, and the series is asked for again so the
 * page shows what was added.
 */

import { useEffect, useState } from "react";
import { CheckRow, FormDialog } from "@vizmode/ui/react";
import type { MyStory } from "../contract/contract.ts";
import type { SeriesOutcome, SeriesView } from "../contract/series.ts";
import { day, titleOf } from "../present.ts";
import {
  UNAVAILABLE,
  overLimit,
  postSeries,
  roomFor,
} from "../series-owner.ts";

export interface AddStoriesProps {
  readonly view: SeriesView;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The series as it now stands, once stories are added. */
  readonly onAdded: (view: SeriesView, added: number) => void;
  readonly returnFocus?: () => HTMLElement | null;
}

type Page =
  | { ok: true; stories: readonly MyStory[]; next: string | null }
  | { ok: false; problems: readonly string[] };

/** How many stories in no series the dialog shows before "More stories". */
const SHOWN = 12;

export default function AddStories(props: AddStoriesProps) {
  const { view } = props;
  const [stories, setStories] = useState<readonly MyStory[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);

  /**
   * Reads My stories' pages from `cursor` until it has SHOWN more stories
   * in no series, or there are no more pages.
   */
  const read = async (cursor: string | null, had: readonly MyStory[]) => {
    setLoading(true);
    let found: MyStory[] = [];
    let at = cursor;
    try {
      do {
        const url =
          at === null ? "/mine" : `/mine?cursor=${encodeURIComponent(at)}`;
        const r = await fetch(url, { headers: { accept: "application/json" } });
        const page = (await r.json()) as Page;
        if (!page.ok) {
          setProblems(page.problems);
          break;
        }
        found = [...found, ...page.stories.filter((s) => s.series === null)];
        at = page.next;
      } while (at !== null && found.length < SHOWN);
      setStories([...had, ...found]);
      setNext(at);
    } catch {
      setProblems([UNAVAILABLE]);
    } finally {
      setLoading(false);
      setDone(true);
    }
  };

  // Each opening starts afresh from the newest story.
  useEffect(() => {
    if (!props.open) {
      return;
    }
    setStories([]);
    setNext(null);
    setDone(false);
    setChecked(new Set());
    setProblems([]);
    void read(null, []);
  }, [props.open]);

  const count = view.stories.length;
  const limit = overLimit(count, checked.size);
  const room = roomFor(count);

  const add = () => {
    // Oldest first: the list is newest first.
    const ids = stories
      .filter((s) => checked.has(s.id))
      .map((s) => s.id)
      .reverse();
    setBusy(true);
    setProblems([]);
    postSeries<SeriesOutcome>(view.page, { action: "add", story: ids })
      .then(async (outcome) => {
        if (outcome.ok) {
          props.onAdded(outcome.series, ids.length);
          props.onOpenChange(false);
          return;
        }
        setProblems(outcome.problems);
        // Those before the refusal were added: the page shows them.
        const r = await fetch(`/mine/series/${encodeURIComponent(view.page)}`, {
          headers: { accept: "application/json" },
        });
        const now = (await r.json()) as SeriesOutcome;
        if (now.ok) {
          props.onAdded(now.series, now.series.stories.length - count);
          setStories((all) =>
            all.filter((s) => !now.series.stories.some((x) => x.id === s.id)),
          );
          setChecked(new Set());
        }
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => setBusy(false));
  };

  const n = checked.size;
  const returnFocus =
    props.returnFocus === undefined ? {} : { returnFocus: props.returnFocus };
  return (
    <FormDialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Add stories"
      submit={n <= 1 ? "Add story" : `Add ${n} stories`}
      busy={busy ? "Adding…" : null}
      submitDisabled={n === 0 || limit !== null}
      onSubmit={add}
      {...returnFocus}
    >
      {!done ? (
        <p className="vm-hint" role="status">
          Finding your stories…
        </p>
      ) : stories.length === 0 && problems.length === 0 ? (
        <p className="add-stories-none">
          Every story of yours is in a series already. A story is in one series
          at a time: to move one here, use Move to another series in its More
          menu.
        </p>
      ) : (
        <>
          <p className="vm-hint">
            Your stories in no series, newest first. They go at the end, oldest
            first.
            {room <= 20 && ` There's room for ${room} more.`}
          </p>
          <ul className="add-stories" aria-label="Your stories in no series">
            {stories.map((s) => (
              <li key={s.id}>
                <span className="poster own" aria-hidden="true">
                  {s.beats > 0 && (
                    <img
                      src={`/mine/${s.id}/poster.png`}
                      alt=""
                      width={96}
                      height={54}
                      loading="lazy"
                      decoding="async"
                    />
                  )}
                </span>
                <CheckRow
                  checked={checked.has(s.id)}
                  onCheckedChange={(on) =>
                    setChecked((was) => {
                      const now = new Set(was);
                      if (on) {
                        now.add(s.id);
                      } else {
                        now.delete(s.id);
                      }
                      return now;
                    })
                  }
                >
                  <span className="add-stories-title">{titleOf(s)}</span>
                  <span className="vm-hint">Made {day(s.createdAt)}</span>
                </CheckRow>
              </li>
            ))}
          </ul>
          {next !== null && (
            <button
              type="button"
              className="vm-button add-stories-more"
              data-size="sm"
              disabled={loading}
              onClick={() => void read(next, stories)}
            >
              {loading ? "Finding more…" : "More stories"}
            </button>
          )}
        </>
      )}
      {limit !== null && (
        <p className="vm-field-status" data-tone="attention" role="status">
          {limit}
        </p>
      )}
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
