/**
 * How the site words a person's own series and what they do to one
 * (PLAN.md, "Series"; #172): where a series stands, its row on My
 * stories' Series tab, what deleting it ends, what the gallery asks of
 * it, and the small steps of ordering it. Plain functions, so the
 * Astro pages, the islands and the tests share one wording.
 */

import type { Deletion } from "./contract/contract.ts";
import { SERIES_SHOWN_FROM } from "./contract/contract.ts";
import type {
  MySeries,
  SeriesOutcome,
  SeriesPublication,
  SeriesView,
  StoryPlace,
} from "./contract/series.ts";
import { SERIES_STORY_LIMIT } from "./contract/series.ts";
import { day } from "./present.ts";
import { storiesCount } from "./series-paths.ts";

/**
 * Where a series stands, most public first: in the gallery, waiting on
 * review, shared by link, or private. A series declined, or withdrawn,
 * is as public as its link makes it.
 */
export type Reach =
  | "published"
  | "in-review"
  | "held"
  | "declined"
  | "shared"
  | "private";

export function reachOf(own: {
  readonly shared: boolean;
  readonly publication: SeriesPublication | null;
}): Reach {
  switch (own.publication?.state) {
    case "published":
      return "published";
    case "in-review":
      return "in-review";
    case "held":
      return "held";
    case "declined":
      return "declined";
    case undefined:
      break;
  }
  return own.shared ? "shared" : "private";
}

/** A badge's words and tone for where a series stands. */
export const REACH_BADGE: Readonly<
  Record<
    Reach,
    { readonly label: string; readonly tone?: "cue" | "success" | "attention" }
  >
> = {
  published: { label: "Published", tone: "success" },
  "in-review": { label: "In review", tone: "attention" },
  held: { label: "Held", tone: "attention" },
  declined: { label: "Not accepted", tone: "attention" },
  shared: { label: "Shared", tone: "cue" },
  private: { label: "Private" },
};

/**
 * The owner's one sentence under a series' actions: who sees it, and
 * which of its stories they skip.
 */
export function statusLine(view: SeriesView): string {
  const own = view.own;
  if (own === undefined) {
    return "";
  }
  const reach = reachOf(own);
  const count = view.stories.length;
  const narrower = view.stories.filter((s) => s.narrower != null).length;
  const seen = count - narrower;
  switch (reach) {
    case "private":
      return "Only you can see this series.";
    case "declined":
      return own.shared
        ? linkLine(count, seen)
        : "Only you can see this series. Review didn't accept it for the gallery.";
    case "shared":
      return linkLine(count, seen);
    case "published":
      return narrower === 0
        ? "The gallery shows every story in it."
        : `The gallery shows ${seen} of its ${count} stories: it skips those marked below, which aren’t published.`;
    case "in-review":
    case "held":
      return "Review reads its title and description; each story is reviewed as itself.";
  }
}

function linkLine(count: number, seen: number): string {
  return seen === count
    ? "Anyone with the link sees every story in it."
    : `People with the link see ${seen} of its ${count} stories: not those marked below, which are private.`;
}

/** A series' row on the Series tab: "8 stories · Made December 8, 2026". */
export function seriesSummary(
  s: Pick<MySeries, "stories" | "createdAt">,
): string {
  return `${storiesCount(s.stories)} · Made ${day(s.createdAt)}`;
}

/**
 * A series as the "Add to a series" dialog lists it: how many stories,
 * and where it stands ("2 stories · Published").
 */
export function pickerLine(s: MySeries): string {
  return `${storiesCount(s.stories)} · ${REACH_BADGE[reachOf(s)].label}`;
}

/** What else deleting a series ends: its link, its place in the gallery. */
export function deleteWords(own: SeriesView["own"]): string {
  if (own === undefined) {
    return "";
  }
  const published = own.publication?.state === "published";
  const waiting =
    own.publication?.state === "in-review" || own.publication?.state === "held";
  const ends = [
    ...(own.shared ? ["its link stops working"] : []),
    ...(published ? ["it leaves the gallery"] : []),
    ...(waiting ? ["its review is withdrawn"] : []),
  ];
  return ends.length === 0
    ? ""
    : ` ${ends[0]!.charAt(0).toUpperCase()}${ends[0]!.slice(1)}${ends.length === 1 ? "" : ends.length === 2 ? `, and ${ends[1]}` : `, ${ends[1]}, and ${ends[2]}`}.`;
}

/** Where a story stands in the series an operation answered with; null if not in it. */
export function placeIn(view: SeriesView, storyId: string): StoryPlace | null {
  const at = view.stories.findIndex((s) => s.id === storyId);
  return at < 0
    ? null
    : {
        page: view.page,
        title: view.title,
        position: at + 1,
        count: view.stories.length,
      };
}

/** "How VizMode works · 3 of 8", as a story's row says where it stands. */
export function placeWords(place: StoryPlace): string {
  return `${place.position} of ${place.count}`;
}

/** The list with the item at `from` moved to `to`. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) {
    return out;
  }
  const [item] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, item!);
  return out;
}

/**
 * Where a row dragged from `from` lands, given the middle of each row
 * as it lay when the drag began and where the dragged row's middle is
 * now: before the first row whose middle it is above, counted without
 * itself.
 */
export function dropIndex(
  middles: readonly number[],
  from: number,
  at: number,
): number {
  let to = 0;
  middles.forEach((m, i) => {
    if (i !== from && at > m) {
      to++;
    }
  });
  return to;
}

/** How many more stories a series of `count` takes. */
export function roomFor(count: number): number {
  return Math.max(0, SERIES_STORY_LIMIT - count);
}

/** The limit's words, when adding `n` stories to a series of `count` would pass it. */
export function overLimit(count: number, n: number): string | null {
  const room = roomFor(count);
  if (n <= room) {
    return null;
  }
  return room === 0
    ? `A series holds at most ${SERIES_STORY_LIMIT} stories, and this one is full.`
    : `A series holds at most ${SERIES_STORY_LIMIT} stories: this one has room for ${room} more.`;
}

/** One thing the gallery asks of a series before it can be submitted. */
export interface SeriesRequirement {
  readonly key: "title" | "description" | "category" | "published";
  readonly label: string;
  readonly met: boolean;
  readonly help?: string;
}

/**
 * What the gallery asks of a series, each met or not: a title, which it
 * always has, a description, a category, and SERIES_SHOWN_FROM
 * published stories. The service checks again and has the last word.
 */
export function seriesRequirements(
  view: SeriesView,
  category: string | null,
): SeriesRequirement[] {
  const published = view.stories.filter((s) => s.galleryId !== null).length;
  return [
    { key: "title", label: "A title", met: view.title.trim() !== "" },
    {
      key: "description",
      label: "A description",
      met: view.description !== null && view.description.trim() !== "",
    },
    {
      key: "category",
      label: "A category",
      met: category !== null,
      help: "Choose one below.",
    },
    {
      key: "published",
      label: `At least ${SERIES_SHOWN_FROM} published stories`,
      met: published >= SERIES_SHOWN_FROM,
      help:
        published === 0
          ? "None is published yet. Publish a story from its own Share sheet: each is reviewed as itself."
          : `${published} is published. Publish another from its own Share sheet: each is reviewed as itself.`,
    },
  ];
}

/** Whether an answer is a series' (an operation's) rather than a deletion's. */
export function isSeriesOutcome(
  outcome: SeriesOutcome | Deletion,
): outcome is SeriesOutcome {
  return !outcome.ok || "series" in outcome;
}

/**
 * Where the Series tab finds the title of the series just deleted,
 * which its page leaves in sessionStorage, to say once.
 */
export const SERIES_DELETED_KEY = "vizmode-series-deleted";

/** What every island says when a post itself fails. */
export const UNAVAILABLE =
  "VizMode's story service did not answer. Try again in a minute.";

/**
 * Posts a change to a series, or to the person's series (`page`
 * null: making one), as a form, answered as JSON; the service's
 * refusals come back in its own sentences.
 */
export async function postSeries<T>(
  page: string | null,
  fields: Readonly<Record<string, string | readonly string[]>>,
): Promise<T> {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === "string") {
      body.set(k, v);
    } else {
      for (const each of v) {
        body.append(k, each);
      }
    }
  }
  const r = await fetch(
    page === null ? "/mine/series" : `/mine/series/${encodeURIComponent(page)}`,
    { method: "POST", body, headers: { accept: "application/json" } },
  );
  if (!r.ok && r.status !== 400) {
    throw new Error(String(r.status));
  }
  return (await r.json()) as T;
}
