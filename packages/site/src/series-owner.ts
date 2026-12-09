/**
 * How the site words a person's own series and what they do to one
 * (PLAN.md, "Series"; #172): where a series stands, its row on My
 * stories' Series tab, what deleting it ends, what the gallery asks of
 * it, and the small steps of ordering it. Plain functions, so the
 * Astro pages, the islands and the tests share one wording.
 */

import type { Deletion } from "./contract/contract.ts";
import { SERIES_SHOWN_FROM } from "./contract/contract.ts";
import type { LicenseId } from "./contract/licenses.ts";
import { closestLicense, licenseFor, licenseOf } from "./contract/licenses.ts";
import type {
  MySeries,
  PublishingStory,
  SeriesOutcome,
  SeriesPublication,
  SeriesPublishing,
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
 * The owner's words under a series' actions: who sees it, and which of
 * its stories they skip; and, for a series headed for the gallery,
 * where its stories stand in review, and those waiting their turn.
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
      return joined(
        seen < SERIES_SHOWN_FROM
          ? `It shows in the gallery once ${SERIES_SHOWN_FROM} of its stories are approved; ${seen === 0 ? "none is" : `${seen} is`} so far.`
          : narrower === 0
            ? "The gallery shows every story in it."
            : `The gallery shows ${seen} of its ${count} stories: it skips those marked below, which aren’t published.`,
        waitingLine(view),
      );
    case "in-review":
    case "held":
      return joined(
        `Review reads its title and description, and each story as itself. It shows in the gallery once those and ${SERIES_SHOWN_FROM} of its stories are approved.`,
        waitingLine(view),
      );
  }
}

function joined(...lines: (string | null)[]): string {
  return lines.filter((l) => l !== null).join(" ");
}

/**
 * What the owner is told of their stories waiting their turn for
 * review: how many, and that they go on their own.
 */
export function waitingLine(view: SeriesView): string | null {
  const n = view.stories.filter((s) => s.narrower === "waiting").length;
  if (n === 0) {
    return null;
  }
  const perDay = view.own?.reviewsPerDay ?? null;
  const which = n === 1 ? "1 story waits" : `${n} stories wait`;
  const go = n === 1 ? "it goes on its own" : "they go on their own";
  return perDay === null
    ? `${which} to be sent to review: ${go} in a moment.`
    : `${which} for review: review takes up to ${perDay} of your stories a day, and ${go} as it has room.`;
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
  readonly key: "title" | "description" | "category" | "stories";
  readonly label: string;
  readonly met: boolean;
  readonly help?: string;
}

/**
 * What the gallery asks of a series, each met or not: a title, which it
 * always has, a description, a category, and SERIES_SHOWN_FROM stories,
 * published or not, since publishing the series sends its stories to
 * review too. The service checks again and has the last word.
 */
export function seriesRequirements(
  view: SeriesView,
  category: string | null,
): SeriesRequirement[] {
  const count = view.stories.length;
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
      key: "stories",
      label: `At least ${SERIES_SHOWN_FROM} stories`,
      met: count >= SERIES_SHOWN_FROM,
      help:
        count === 0
          ? "It has none yet. Add your stories from the series' page."
          : `It has ${count}. Add another from the series' page: a series of one is a story.`,
    },
  ];
}

/** What the series' page asks for its publish sheet: {ok, publishing}. */
export type PublishingOutcome =
  | { readonly ok: true; readonly publishing: SeriesPublishing }
  | { readonly ok: false; readonly problems: readonly string[] };

/** One story publishing the series sends to review, as the sheet lists it. */
export interface Sending {
  readonly story: PublishingStory;
  /** The license it goes under. */
  readonly license: LicenseId;
  /** Whether that is not the license chosen: its original's carries. */
  readonly nearest: boolean;
  /** Whether it takes the series' shelf, having none of its own. */
  readonly shelf: boolean;
}

/** What publishing a series would do to its stories, grouped for the sheet. */
export interface PublishPlan {
  /** To review now, or as the day's reviews allow. */
  readonly sending: readonly Sending[];
  /** Left out until they have a title or a description. */
  readonly needs: readonly PublishingStory[];
  /** Left out: they can't be published, each with why. */
  readonly blocked: readonly PublishingStory[];
  /** Left as they are: published, in review, held or waiting. */
  readonly kept: readonly PublishingStory[];
  /** Left out: review declined them; each with why. */
  readonly declined: readonly PublishingStory[];
  /** Those of `sending` showing pictures from outside VizMode. */
  readonly pictures: readonly PublishingStory[];
}

/**
 * What publishing the series under `license` would do to each of its
 * stories (the service's rules, said first): each to send takes the
 * license where it may and else the nearest it may (closestLicense),
 * and the series' shelf where it has none.
 */
export function publishPlan(
  publishing: SeriesPublishing,
  license: LicenseId,
): PublishPlan {
  const sending: Sending[] = [];
  for (const story of publishing.stories) {
    if (story.standing !== "submit") {
      continue;
    }
    const takes = closestLicense(license, story.licenses);
    if (takes !== undefined) {
      sending.push({
        story,
        license: takes,
        nearest: takes !== license,
        shelf: story.category === null,
      });
    }
  }
  const of = (...standing: PublishingStory["standing"][]) =>
    publishing.stories.filter((s) => standing.includes(s.standing));
  return {
    sending,
    needs: of("needs"),
    blocked: of("blocked"),
    kept: of("published", "in-review", "held", "waiting"),
    declined: of("declined"),
    pictures: sending.map((s) => s.story).filter((s) => s.pictures.length > 0),
  };
}

/** A story's name in the sheet: its title, else what it says first. */
export function storyName(
  s: Pick<PublishingStory, "title" | "opening">,
): string {
  return s.title ?? s.opening ?? "Untitled story";
}

/**
 * What the sheet says of a story going under the nearest license it may
 * take: "“Ratios” is a copy of a story under CC BY-SA 4.0, so it goes
 * under CC BY-SA 4.0."
 */
export function nearestWords(s: Sending): string {
  const from = s.story.madeFrom?.license ?? null;
  const name = licenseOf(s.license)?.name ?? s.license;
  return from === null
    ? `“${storyName(s.story)}” goes under ${name}, the nearest its original allows.`
    : `“${storyName(s.story)}” is a copy of a story under ${licenseFor(from)?.name ?? "another license"}, so it goes under ${name}.`;
}

/**
 * The one line of what Submit does to the stories: "Its 3 stories not
 * yet published go to review with it, each as itself."
 */
export function sendingWords(plan: PublishPlan): string {
  const n = plan.sending.length;
  if (n === 0) {
    return plan.kept.length > 0
      ? "Its stories are each published or in review already."
      : "None of its stories can go to review yet.";
  }
  return n === 1
    ? "Its 1 story not yet published goes to review with it, as itself."
    : `Its ${n} stories not yet published go to review with it, each as itself.`;
}

/** What stories left out lack: "a title", "a description", or both. */
export function needsWords(
  stories: readonly Pick<PublishingStory, "needs">[],
): string {
  const title = stories.some((s) => s.needs.includes("title"));
  const description = stories.some((s) => s.needs.includes("description"));
  return title && description
    ? "a title and a description"
    : title
      ? "a title"
      : "a description";
}

/**
 * What the sheet says of the stories publishing leaves as they are:
 * "2 are published already, and 1 is in review: they stay as they are."
 * Null for none.
 */
export function keptWords(plan: PublishPlan): string | null {
  const count = (...states: PublishingStory["standing"][]) =>
    plan.kept.filter((s) => states.includes(s.standing)).length;
  const parts = [
    [count("published"), "published already"],
    [count("in-review", "held"), "in review"],
    [count("waiting"), "waiting for review"],
  ] as const;
  const said = parts
    .filter(([n]) => n > 0)
    .map(([n, what]) => `${n} ${n === 1 ? "is" : "are"} ${what}`);
  if (said.length === 0) {
    return null;
  }
  const list =
    said.length === 1
      ? said[0]!
      : `${said.slice(0, -1).join(", ")}${said.length > 2 ? "," : ""} and ${said.at(-1)}`;
  const one = plan.kept.length === 1;
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}: ${one ? "it stays as it is" : "they stay as they are"}.`;
}

/**
 * What Unpublish asks: how many of the series' stories are in the
 * gallery or on their way, which its checkbox takes out too.
 */
export function unpublishCount(view: SeriesView): number {
  return view.stories.filter(
    (s) =>
      s.galleryId !== null ||
      s.narrower === "in-review" ||
      s.narrower === "held",
  ).length;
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
