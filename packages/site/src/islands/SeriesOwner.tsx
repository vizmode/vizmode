/**
 * The owner's own series page (pages/series/[id]), live: the head and
 * the stories that anyone else sees as static HTML, here the series as
 * it stands after each change made on it, with what only its owner can
 * do. The classes are the visitor's page's, so it looks the same.
 *
 * - The head: the cover, the words, the particulars; Play from the
 *   start, Share (SeriesShareSheet.tsx), Edit details
 *   (SeriesDetailsDialog.tsx) and More (Delete series…, which asks
 *   first, as Delete story does); and a line on where it stands.
 * - Its stories in order, each a row as anyone sees it, plus:
 *   - a grip to drag it by, with a mouse or a pen: the row follows the
 *     pointer, the rows it passes make room, and it lands on release;
 *     Escape puts it back;
 *   - More: Move up, Move down, Move to the top, Move to the bottom, and
 *     Remove from series…, the keyboard's way to reorder;
 *   - Reorder, above the list, which gives every row Move up and Move
 *     down buttons: the touch screen's way, where a drag is unreliable,
 *     and anyone's who moves many stories;
 *   - Add stories at the end (AddStories.tsx).
 *
 * The order shows at once and is saved a moment after the last move,
 * with every story in it; refused, the order goes back to the last one
 * saved and the reason shows above the list. Each move is said to a
 * screen reader.
 */

import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Ellipsis,
  GripVertical,
  ListMinus,
  PencilLine,
  Play,
  Plus,
  TextAlignStart,
  Trash2,
} from "lucide-react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { useEffect, useRef, useState } from "react";
import {
  ConfirmDialog,
  Menu,
  MenuAction,
  MenuSeparator,
  Tip,
  TipProvider,
} from "@vizmode/ui/react";
import { categoryOf } from "../contract/categories.ts";
import type { Deletion } from "../contract/contract.ts";
import type {
  Narrower,
  SeriesOutcome,
  SeriesStory,
  SeriesView,
} from "../contract/series.ts";
import { day, duration } from "../present.ts";
import {
  REACH_BADGE,
  SERIES_DELETED_KEY,
  UNAVAILABLE,
  deleteWords,
  dropIndex,
  moved,
  postSeries,
  reachOf,
  reachTip,
} from "../series-owner.ts";
import { seriesLength, storiesCount } from "../series-paths.ts";
import { storyPath } from "../story-paths.ts";
import PosterImage from "../components/PosterImage.tsx";
import AddStories from "./AddStories.tsx";
import SeriesDetailsDialog from "./SeriesDetailsDialog.tsx";
import SeriesShareSheet from "./SeriesShareSheet.tsx";

export interface SeriesOwnerProps {
  readonly view: SeriesView;
  /** The site's origin, for the link. */
  readonly origin: string;
  /** A work account's: shared by link, never published. */
  readonly work: boolean;
}

const NARROWER: Record<
  Narrower,
  { readonly label: string; readonly tone?: "cue" | "attention" }
> = {
  private: { label: "Private" },
  "link-only": { label: "Link only", tone: "cue" },
  "in-review": { label: "In review", tone: "attention" },
  waiting: { label: "Waiting for review" },
  held: { label: "Held", tone: "attention" },
  declined: { label: "Not accepted", tone: "attention" },
};

/**
 * How often the page asks again where its stories stand, while any is
 * waiting for review or in it: often at first, then now and then.
 */
const FOLLOW_SOON_MS = 5000;
const FOLLOW_LATER_MS = 30_000;
/** How many quick asks before the slower pace. */
const FOLLOW_SOON = 12;

/** Whether any story of the series is on its way through review. */
function following(view: SeriesView): boolean {
  const p = view.own?.publication?.state;
  return (
    p === "in-review" ||
    view.stories.some(
      (s) => s.narrower === "waiting" || s.narrower === "in-review",
    )
  );
}

/** How long after the last move the order is saved. */
const SAVE_AFTER_MS = 600;

/** A row being dragged: where from, how far, and where it would land. */
interface Dragging {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly dy: number;
  /** How far the rows it passes move aside: its height and the gap. */
  readonly room: number;
}

function idsOf(view: SeriesView): string[] {
  return view.stories.flatMap((s) => (s.id === undefined ? [] : [s.id]));
}

export default function SeriesOwner(props: SeriesOwnerProps) {
  const [view, setView] = useState(props.view);
  // The order as shown: the view's, or as moved since and not yet saved.
  const [order, setOrder] = useState<readonly string[]>(() =>
    idsOf(props.view),
  );
  const saved = useRef<readonly string[]>(idsOf(props.view));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [said, setSaid] = useState("");
  const [reordering, setReordering] = useState(false);
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const [settling, setSettling] = useState(false);
  const drag = useRef<{
    readonly id: string;
    readonly from: number;
    readonly startY: number;
    readonly middles: readonly number[];
    readonly room: number;
  } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteProblems, setDeleteProblems] = useState<readonly string[]>([]);
  const [removing, setRemoving] = useState<SeriesStory | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeProblems, setRemoveProblems] = useState<readonly string[]>([]);
  const editButton = useRef<HTMLButtonElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  /** The series as an operation answered it: the order follows, unless a move waits to be saved. */
  const took = (next: SeriesView) => {
    setView(next);
    if (timer.current === null && !saving) {
      setOrder(idsOf(next));
    }
    saved.current = idsOf(next);
  };

  const byId = new Map(view.stories.map((s) => [s.id ?? s.page, s]));
  const stories = order.flatMap((id) => {
    const s = byId.get(id);
    return s === undefined ? [] : [s];
  });

  // Saves the order shown, a moment after the last move.
  const save = (next: readonly string[]) => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      setSaving(true);
      postSeries<SeriesOutcome>(view.page, { action: "order", story: next })
        .then((outcome) => {
          if (outcome.ok) {
            setView(outcome.series);
            saved.current = idsOf(outcome.series);
            setProblems([]);
            return;
          }
          setProblems(outcome.problems);
          setOrder(saved.current);
        })
        .catch(() => {
          setProblems([UNAVAILABLE]);
          setOrder(saved.current);
        })
        .finally(() => setSaving(false));
    }, SAVE_AFTER_MS);
  };

  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  // While its stories are on their way through review, where each
  // stands is asked again, so a story approved, or sent from its turn
  // in line, shows without a reload. Only a change is taken.
  const [asks, setAsks] = useState(0);
  const follows = following(view);
  useEffect(() => {
    if (!follows) {
      return;
    }
    const wait = asks < FOLLOW_SOON ? FOLLOW_SOON_MS : FOLLOW_LATER_MS;
    const ask = setTimeout(() => {
      if (document.visibilityState !== "visible") {
        setAsks((n) => n + 1);
        return;
      }
      fetch(`/mine/series/${encodeURIComponent(view.page)}`, {
        headers: { accept: "application/json" },
      })
        .then((r) => r.json() as Promise<SeriesOutcome>)
        .then((outcome) => {
          if (
            outcome.ok &&
            JSON.stringify(outcome.series) !== JSON.stringify(view)
          ) {
            took(outcome.series);
          }
        })
        .catch(() => {
          // Asked again next time.
        })
        .finally(() => setAsks((n) => n + 1));
    }, wait);
    return () => clearTimeout(ask);
  }, [follows, view, asks]);

  /** Moves the story at `from` to `to`, shows it, says it, and saves. */
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || to === from) {
      return;
    }
    const next = moved(order, from, to);
    const title = byId.get(order[from]!)?.title ?? "The story";
    setOrder(next);
    setSaid(`“${title}” moved to ${to + 1} of ${next.length}.`);
    save(next);
  };

  // ---- Dragging by the grip, with a mouse or a pen. ----

  const startDrag = (event: ReactPointerEvent<HTMLElement>, from: number) => {
    if (event.pointerType === "touch" || event.button !== 0) {
      return;
    }
    const rows = [
      ...(list.current?.querySelectorAll<HTMLElement>(":scope > li") ?? []),
    ];
    const row = rows[from];
    if (row === undefined) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const middles = rows.map((r) => {
      const b = r.getBoundingClientRect();
      return b.top + window.scrollY + b.height / 2;
    });
    const gap =
      rows.length > 1
        ? rows[1]!.getBoundingClientRect().top -
          rows[0]!.getBoundingClientRect().bottom
        : 0;
    const id = order[from]!;
    drag.current = {
      id,
      from,
      startY: event.pageY,
      middles,
      room: row.getBoundingClientRect().height + gap,
    };
    setDragging({ id, from, to: from, dy: 0, room: drag.current.room });
  };

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (d === null) {
      return;
    }
    const dy = event.pageY - d.startY;
    const to = dropIndex(d.middles, d.from, d.middles[d.from]! + dy);
    setDragging({ id: d.id, from: d.from, to, dy, room: d.room });
  };

  const endDrag = (drop: boolean) => {
    const d = drag.current;
    drag.current = null;
    if (d === null) {
      return;
    }
    const to = dragging?.to ?? d.from;
    // The rows are where the drag left them: put them there in the
    // order, with no transition back.
    setSettling(true);
    setDragging(null);
    if (drop) {
      move(d.from, to);
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => setSettling(false)),
    );
  };

  useEffect(() => {
    if (dragging === null) {
      return;
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        endDrag(false);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });

  /** Where a row is drawn while another is dragged. */
  const shift = (i: number, id: string): CSSProperties | undefined => {
    if (dragging === null) {
      return undefined;
    }
    if (id === dragging.id) {
      return { transform: `translateY(${dragging.dy}px)` };
    }
    const { from, to, room } = dragging;
    if (from < to && i > from && i <= to) {
      return { transform: `translateY(${-room}px)` };
    }
    if (to < from && i >= to && i < from) {
      return { transform: `translateY(${room}px)` };
    }
    return { transform: "translateY(0)" };
  };

  // ---- Taking a story out, and deleting the series. ----

  const takeOut = () => {
    const s = removing;
    if (s?.id === undefined) {
      return;
    }
    setRemoveBusy(true);
    setRemoveProblems([]);
    postSeries<SeriesOutcome>(view.page, { action: "remove", story: [s.id] })
      .then((outcome) => {
        if (!outcome.ok) {
          setRemoveProblems(outcome.problems);
          return;
        }
        setView(outcome.series);
        setOrder(idsOf(outcome.series));
        saved.current = idsOf(outcome.series);
        setSaid(`“${s.title}” was taken out of the series.`);
        setRemoving(null);
      })
      .catch(() => setRemoveProblems([UNAVAILABLE]))
      .finally(() => setRemoveBusy(false));
  };

  const remove = () => {
    setDeleteBusy(true);
    setDeleteProblems([]);
    postSeries<Deletion>(view.page, { action: "delete" })
      .then((outcome) => {
        if (outcome.ok) {
          sessionStorage.setItem(SERIES_DELETED_KEY, view.title);
          location.assign("/mine/series?deleted");
          return;
        }
        setDeleteProblems(outcome.problems);
        setDeleteBusy(false);
      })
      .catch(() => {
        setDeleteProblems([UNAVAILABLE]);
        setDeleteBusy(false);
      });
  };

  // ---- What it shows. ----

  const own = view.own;
  const reach = own === undefined ? "private" : reachOf(own);
  const badge = REACH_BADGE[reach];
  const count = stories.length;
  const first = stories[0];
  const cover = view.cover;
  const category =
    view.category === null ? undefined : categoryOf(view.category);
  const meta = [
    ...(category === undefined ? [] : [category.label]),
    storiesCount(count),
    ...(count === 0 ? [] : [seriesLength(view.durationSeconds)]),
    ...(own === undefined ? [] : [`Made ${day(own.createdAt)}`]),
  ];
  const moving = dragging !== null;

  return (
    <>
      <section className="series-head">
        <div className="stacked">
          <div className="poster">
            {cover !== null && (
              <PosterImage
                src={`${storyPath(cover.page)}/poster.png`}
                width={1040}
                height={585}
                eager
              />
            )}
            <span className="count">
              <TextAlignStart aria-hidden="true" />
              {storiesCount(count)}
            </span>
          </div>
        </div>
        <div>
          <p className="eyebrow series-eyebrow" aria-live="polite">
            Series
            {own !== undefined && (
              <TipProvider>
                <Tip label={reachTip(view)}>
                  <span
                    className="vm-badge"
                    data-tone={badge.tone}
                    tabIndex={0}
                  >
                    {badge.label}
                  </span>
                </Tip>
              </TipProvider>
            )}
          </p>
          <h1 className="h2">{view.title}</h1>
          {view.description !== null && (
            <p className="lede">{view.description}</p>
          )}
          <p className="meta">
            {meta.map((m) => (
              <span key={m}>{m}</span>
            ))}
          </p>
          <div className="series-actions">
            {first !== undefined && (
              <a
                className="vm-button"
                data-variant="primary"
                href={`${storyPath(first.page)}?play`}
              >
                <Play aria-hidden="true" />
                Play from the start
              </a>
            )}
            <SeriesShareSheet
              view={view}
              origin={props.origin}
              work={props.work}
              onChange={took}
            />
            <button
              ref={editButton}
              type="button"
              className="vm-button"
              onClick={() => setEditing(true)}
            >
              <PencilLine aria-hidden />
              Edit details
            </button>
            <Menu
              align="end"
              trigger={
                <button
                  ref={moreButton}
                  type="button"
                  className="vm-button"
                  data-shape="icon"
                  aria-label="More"
                >
                  <Ellipsis aria-hidden />
                </button>
              }
              items={[
                {
                  key: "delete",
                  icon: <Trash2 aria-hidden />,
                  label: "Delete series…",
                  onSelect: () => {
                    setDeleteProblems([]);
                    setDeleting(true);
                  },
                },
              ]}
            />
          </div>
        </div>
      </section>
      <section className="series-body">
        <div>
          <div className="episodes-head">
            <h2 id="series-stories">
              Stories
              {count > 0 && (
                <span className="dim">
                  {count} · {seriesLength(view.durationSeconds)}
                </span>
              )}
            </h2>
            <span className="episodes-saving dim" aria-hidden="true">
              {saving ? "Saving…" : ""}
            </span>
            {count > 1 && (
              <button
                type="button"
                className="vm-button"
                data-size="sm"
                data-variant={reordering ? "primary" : undefined}
                onClick={() => setReordering((r) => !r)}
              >
                {reordering ? "Done" : "Reorder"}
              </button>
            )}
          </div>
          {problems.length > 0 && (
            <div
              className="vm-note episodes-problems"
              data-tone="attention"
              role="alert"
            >
              {problems.map((m) => (
                <p key={m}>{m}</p>
              ))}
            </div>
          )}
          {count === 0 ? (
            <div className="episodes-empty">
              <p>
                No stories in it yet. Add your stories in the order they're
                meant to be watched.
              </p>
            </div>
          ) : (
            <ol
              ref={list}
              className="episodes"
              aria-labelledby="series-stories"
              data-owner=""
              data-reordering={reordering ? "" : undefined}
              data-dragging={moving ? "" : undefined}
              data-settling={settling ? "" : undefined}
            >
              {stories.map((s, i) => {
                const id = s.id ?? s.page;
                const lifted = dragging?.id === id;
                return (
                  <li
                    key={id}
                    className="episode"
                    data-owner=""
                    data-lifted={lifted ? "" : undefined}
                    style={shift(i, id)}
                  >
                    <span
                      className="grip"
                      aria-hidden="true"
                      title="Drag to reorder"
                      onPointerDown={(e) => startDrag(e, i)}
                      onPointerMove={moveDrag}
                      onPointerUp={() => endDrag(true)}
                      onPointerCancel={() => endDrag(false)}
                    >
                      <GripVertical />
                    </span>
                    <span className="n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <div className="poster">
                      <PosterImage
                        src={`${storyPath(s.page)}/poster.png`}
                        width={384}
                        height={216}
                        eager={i < 3}
                      />
                      {s.durationSeconds !== null && (
                        <span className="length">
                          <span className="vm-visually-hidden">Length </span>
                          {duration(s.durationSeconds)}
                        </span>
                      )}
                    </div>
                    <div>
                      <a className="cover title" href={storyPath(s.page)}>
                        <span className="vm-visually-hidden">{i + 1}. </span>
                        {s.title}
                      </a>
                      {s.description !== null && (
                        <p className="description">{s.description}</p>
                      )}
                      {s.narrower != null && (
                        <span
                          className="vm-badge"
                          data-tone={NARROWER[s.narrower].tone}
                        >
                          {NARROWER[s.narrower].label}
                        </span>
                      )}
                      {s.reason != null && (
                        <p className="episode-reason">{s.reason}</p>
                      )}
                    </div>
                    <div className="episode-actions">
                      {reordering ? (
                        <>
                          <button
                            type="button"
                            className="vm-button"
                            data-shape="icon"
                            data-size="sm"
                            aria-label={`Move “${s.title}” up`}
                            aria-disabled={i === 0 ? "true" : undefined}
                            onClick={() => move(i, i - 1)}
                          >
                            <ArrowUp aria-hidden />
                          </button>
                          <button
                            type="button"
                            className="vm-button"
                            data-shape="icon"
                            data-size="sm"
                            aria-label={`Move “${s.title}” down`}
                            aria-disabled={i === count - 1 ? "true" : undefined}
                            onClick={() => move(i, i + 1)}
                          >
                            <ArrowDown aria-hidden />
                          </button>
                        </>
                      ) : (
                        <Menu
                          align="end"
                          trigger={
                            <button
                              type="button"
                              className="vm-button"
                              data-shape="icon"
                              data-size="sm"
                              data-variant="quiet"
                              aria-label={`More for ${s.title}`}
                            >
                              <Ellipsis aria-hidden />
                            </button>
                          }
                        >
                          <MenuAction
                            icon={<ArrowUp aria-hidden />}
                            disabled={i === 0}
                            onSelect={() => move(i, i - 1)}
                          >
                            Move up
                          </MenuAction>
                          <MenuAction
                            icon={<ArrowDown aria-hidden />}
                            disabled={i === count - 1}
                            onSelect={() => move(i, i + 1)}
                          >
                            Move down
                          </MenuAction>
                          <MenuAction
                            icon={<ArrowUpToLine aria-hidden />}
                            disabled={i === 0}
                            onSelect={() => move(i, 0)}
                          >
                            Move to the top
                          </MenuAction>
                          <MenuAction
                            icon={<ArrowDownToLine aria-hidden />}
                            disabled={i === count - 1}
                            onSelect={() => move(i, count - 1)}
                          >
                            Move to the bottom
                          </MenuAction>
                          <MenuSeparator />
                          <MenuAction
                            icon={<ListMinus aria-hidden />}
                            onSelect={() => {
                              setRemoveProblems([]);
                              setRemoving(s);
                            }}
                          >
                            Remove from series…
                          </MenuAction>
                        </Menu>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
          <div className="episodes-add">
            <button
              ref={addButton}
              type="button"
              className="vm-button"
              data-variant={count === 0 ? "primary" : undefined}
              onClick={() => setAdding(true)}
            >
              <Plus aria-hidden />
              Add stories
            </button>
          </div>
          <p className="vm-visually-hidden" role="status">
            {said}
          </p>
        </div>
        {view.sources.length > 0 && (
          <aside aria-labelledby="series-sources">
            <h2 id="series-sources">Sources across the series</h2>
            <ul>
              {view.sources.map((s) => (
                <li key={`${s.title}\u0000${s.url ?? ""}`}>
                  {s.url === undefined ? (
                    <span>{s.title}</span>
                  ) : (
                    <a
                      className="vm-link"
                      href={s.url}
                      rel="noopener noreferrer"
                    >
                      {s.title}
                    </a>
                  )}
                  {(s.by !== undefined || s.year !== undefined) && (
                    <span className="dim">
                      {" "}
                      {[s.by, s.year].filter((x) => x !== undefined).join(", ")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}
      </section>
      <SeriesDetailsDialog
        view={view}
        open={editing}
        onOpenChange={setEditing}
        onSaved={took}
        returnFocus={() => editButton.current}
      />
      <AddStories
        view={view}
        open={adding}
        onOpenChange={setAdding}
        onAdded={(next, added) => {
          took(next);
          setOrder(idsOf(next));
          setSaid(
            added === 1
              ? "1 story added at the end."
              : `${added} stories added at the end.`,
          );
        }}
        returnFocus={() => addButton.current}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !removeBusy) {
            setRemoving(null);
          }
        }}
        title="Remove from series?"
        confirm="Remove"
        busy={removeBusy ? "Removing…" : null}
        onConfirm={takeOut}
      >
        <p>
          <strong>{removing?.title}</strong> leaves “{view.title}”, and the
          stories after it move up. The story itself stays as it is, in My
          stories.
        </p>
        {removeProblems.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {removeProblems.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => {
          if (!deleteBusy) {
            setDeleting(open);
          }
        }}
        title="Delete this series?"
        confirm="Delete"
        destructive
        busy={deleteBusy ? "Deleting…" : null}
        onConfirm={remove}
      >
        <p>
          <strong>{view.title}</strong> will be deleted.{deleteWords(own)} Its
          stories stay, each as it is now, in no series.
        </p>
        <p>This can't be undone.</p>
        {deleteProblems.length > 0 && (
          <div className="vm-note" data-tone="attention" role="alert">
            {deleteProblems.map((m) => (
              <p key={m}>{m}</p>
            ))}
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
