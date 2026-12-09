/**
 * What a studio does with its series: makes them, names them, puts its
 * own stories in them and orders them, takes stories out, and deletes
 * them; and after each change tells the PublicDomain how the series now
 * stands (series.ts's Mirror), which shows a shared or published series
 * from that alone.
 *
 * Each change is weighed and written by a synchronous step over the
 * studio's SQL (the `*Rows` functions, which the domain runs in one
 * transaction and the unit tests run as they are), and answers which
 * series it changed, for the mirror. Refusals are written for the
 * person, as the site shows them.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isCategoryId } from "@vizmode/core/categories";
import { withoutControls } from "@vizmode/core/naming";
import {
  SERIES_DESCRIPTION_LIMIT,
  SERIES_LIMIT,
  SERIES_STORY_LIMIT,
  SERIES_TITLE_LIMIT,
} from "@vizmode/site/series";
import { publicDomain } from "../public/public-client.ts";
import type * as Studio from "../studio/studio.ts";
import * as StudioSql from "../studio/studio-sql.ts";
import * as Series from "./series.ts";
import * as SeriesSql from "./series-sql.ts";

interface SeriesContextAccess {
  readonly context: Studio.Context;
}

/** What every refusal of a story that is not the person's says. */
export const NOT_YOUR_STORY = "There is no such story among yours.";

/** What every refusal of a series that is not the person's says. */
export const NOT_YOUR_SERIES = "There is no such series among yours.";

/** A step's answer: done, with the series it changed and deleted, or refused. */
export type Step<T> =
  | {
      readonly ok: true;
      readonly value: T;
      /** Series whose stories, order or words changed, to mirror. */
      readonly changed: readonly Series.Ref[];
      /** Series deleted, for the PublicDomain to forget. */
      readonly deleted: readonly Series.Ref[];
    }
  | { readonly ok: false; readonly problems: readonly string[] };

function refused<T>(...problems: string[]): Step<T> {
  return { ok: false, problems };
}

/** A series' title, trimmed, or what is wrong with it. */
function titleProblems(title: unknown): string[] {
  if (typeof title !== "string" || withoutControls(title).trim() === "") {
    return ["A series needs a title."];
  }
  const t = withoutControls(title).trim();
  return t.length > SERIES_TITLE_LIMIT
    ? [
        `A series' title is at most ${SERIES_TITLE_LIMIT} characters; this one has ${t.length}.`,
      ]
    : [];
}

function descriptionProblems(description: unknown): string[] {
  if (description === null || description === undefined) {
    return [];
  }
  if (typeof description !== "string") {
    return ["A series' description is words, or nothing."];
  }
  const d = withoutControls(description).trim();
  return d.length > SERIES_DESCRIPTION_LIMIT
    ? [
        `A series' description is at most ${SERIES_DESCRIPTION_LIMIT} characters; this one has ${d.length}.`,
      ]
    : [];
}

/** Whether the studio has the story: one of its explainers. */
function owns(sql: SqlStorage, studioId: string, storyId: unknown): boolean {
  return (
    typeof storyId === "string" &&
    /^[\w-]{1,64}$/.test(storyId) &&
    StudioSql.selectExplainer(sql, { studioId, storyId }) !== undefined
  );
}

/** What making a series asks of the studio. */
export interface Making {
  readonly title: string;
  readonly description?: string | null;
  readonly category?: CategoryId | null;
  /** The studio's stories to put in it, in order. */
  readonly stories?: readonly string[];
  readonly by: Series.By;
}

/**
 * Makes a series of the studio's: refused past SERIES_LIMIT, for a
 * title the studio's series has already (in any case), or for stories
 * that are not the studio's, repeated, or past SERIES_STORY_LIMIT.
 * Its stories leave any series they were in.
 */
export function createRows(
  sql: SqlStorage,
  studioId: string,
  making: Making,
  now: number,
): Step<Series.Held> {
  const problems = [
    ...titleProblems(making.title),
    ...descriptionProblems(making.description),
  ];
  if (
    making.category !== undefined &&
    making.category !== null &&
    !isCategoryId(making.category)
  ) {
    problems.push("That is not one of the gallery's shelves.");
  }
  const stories = making.stories ?? [];
  problems.push(...storiesProblems(sql, studioId, stories));
  if (problems.length > 0) {
    return refused(...problems);
  }
  const title = withoutControls(making.title).trim();
  if (SeriesSql.selectByTitle(sql, studioId, title) !== undefined) {
    return refused(`You have a series called "${title}" already.`);
  }
  if (SeriesSql.countSeries(sql, studioId) >= SERIES_LIMIT) {
    return refused(
      `You have ${SERIES_LIMIT} series, the most one person keeps. Delete one to make another.`,
    );
  }
  const given = withoutControls(making.description ?? "").trim();
  const description = given === "" ? null : given;
  const series = SeriesSql.insert(
    sql,
    {
      studioId,
      seriesId: Series.newSeriesId(),
      title,
      description,
      category: making.category ?? null,
      coverStoryId: null,
      titleBy: making.by,
      descriptionBy: description === null ? null : making.by,
    },
    now,
  );
  const left = leaving(sql, studioId, stories, series.seriesId);
  SeriesSql.putStories(
    sql,
    series,
    stories.map((storyId) => ({ storyId, placedBy: making.by })),
  );
  renumber(sql, left, now);
  return {
    ok: true,
    value: heldOf(sql, series),
    changed: [series, ...left],
    deleted: [],
  };
}

/** What is wrong with a list of stories for a series, if anything. */
function storiesProblems(
  sql: SqlStorage,
  studioId: string,
  stories: readonly unknown[],
): string[] {
  if (!Array.isArray(stories)) {
    return ["Give the stories as a list."];
  }
  if (stories.length > SERIES_STORY_LIMIT) {
    return [`A series holds at most ${SERIES_STORY_LIMIT} stories.`];
  }
  if (!stories.every((s) => owns(sql, studioId, s))) {
    return [NOT_YOUR_STORY];
  }
  if (new Set(stories).size !== stories.length) {
    return ["Each story goes in a series once."];
  }
  return [];
}

/**
 * The other series these stories are in now, which they leave as they
 * join `into`: those to number afresh and mirror.
 */
function leaving(
  sql: SqlStorage,
  studioId: string,
  stories: readonly string[],
  into: string,
): Series.Ref[] {
  const from = new Map<string, Series.Ref>();
  for (const storyId of stories) {
    const p = SeriesSql.selectPlacement(sql, studioId, storyId);
    if (p !== undefined && p.seriesId !== into) {
      from.set(p.seriesId, { studioId, seriesId: p.seriesId });
    }
  }
  return [...from.values()];
}

/** Numbers each series' stories from 1 again, closing any gap. */
function renumber(
  sql: SqlStorage,
  refs: readonly Series.Ref[],
  now: number,
): void {
  for (const ref of refs) {
    SeriesSql.putStories(sql, ref, SeriesSql.selectStories(sql, ref));
    SeriesSql.touch(sql, ref, now);
  }
}

function heldOf(sql: SqlStorage, series: Series.Val): Series.Held {
  return { series, stories: SeriesSql.selectStories(sql, series) };
}

/** A series of the studio's, with its stories in order; null if none. */
export function heldRows(sql: SqlStorage, ref: Series.Ref): Series.Held | null {
  const series = SeriesSql.select(sql, ref);
  return series === undefined ? null : heldOf(sql, series);
}

/** The series a story of the studio's is in, and its place; null if none. */
export function seriesOfRows(
  sql: SqlStorage,
  studioId: string,
  storyId: string,
): (Series.Held & { readonly position: number }) | null {
  const p = SeriesSql.selectPlacement(sql, studioId, storyId);
  if (p === undefined) {
    return null;
  }
  const held = heldRows(sql, p);
  return held === null ? null : { ...held, position: p.position };
}

/** Where a story of the studio's stands in its series. */
export interface Place {
  readonly storyId: string;
  readonly seriesId: string;
  readonly title: string;
  /** From 1. */
  readonly position: number;
  /** How many stories the series holds. */
  readonly count: number;
}

/** Where each of these stories stands in its series: those in one alone. */
export function placesRows(
  sql: SqlStorage,
  studioId: string,
  storyIds: readonly string[],
): Place[] {
  const placements = SeriesSql.selectPlacements(sql, studioId, storyIds);
  if (placements.length === 0) {
    return [];
  }
  const counts = SeriesSql.countStories(sql, studioId);
  const titles = new Map<string, string>();
  return placements.flatMap((p) => {
    let title = titles.get(p.seriesId);
    if (title === undefined) {
      title = SeriesSql.select(sql, p)?.title;
      if (title === undefined) {
        return [];
      }
      titles.set(p.seriesId, title);
    }
    return [
      {
        storyId: p.storyId,
        seriesId: p.seriesId,
        title,
        position: p.position,
        count: counts.get(p.seriesId) ?? 0,
      },
    ];
  });
}

/** A series of the studio's, with how many stories it holds. */
export interface Listed {
  readonly series: Series.Val;
  readonly stories: number;
  /** The cover: the chosen story, or the first; null while it holds none. */
  readonly cover: string | null;
}

/** Every series of the studio's, newest first. */
export function listRows(sql: SqlStorage, studioId: string): Listed[] {
  const counts = SeriesSql.countStories(sql, studioId);
  return SeriesSql.selectAll(sql, studioId).map((series) => {
    const stories = counts.get(series.seriesId) ?? 0;
    return {
      series,
      stories,
      cover: stories === 0 ? null : coverOf(heldOf(sql, series)),
    };
  });
}

/** The cover story: the one chosen while it is in the series, else the first. */
export function coverOf(held: Series.Held): string | null {
  const chosen = held.series.coverStoryId;
  return chosen !== null && held.stories.some((s) => s.storyId === chosen)
    ? chosen
    : (held.stories[0]?.storyId ?? null);
}

/** A change to a series: its words, shelf or cover. */
export interface Changing {
  readonly title?: string;
  readonly description?: string | null;
  readonly category?: CategoryId;
  /** A story of the series, whose poster is the cover. */
  readonly cover?: string;
  readonly by: Series.By;
}

/**
 * Changes the series' words, shelf or cover. The person's words win
 * over the model's: the model's change to a title or description the
 * person set is refused here, for the caller to warn of (#173).
 */
export function updateRows(
  sql: SqlStorage,
  ref: Series.Ref,
  change: Changing,
  now: number,
): Step<Series.Held> {
  const had = SeriesSql.select(sql, ref);
  if (had === undefined) {
    return refused(NOT_YOUR_SERIES);
  }
  const problems = [
    ...(change.title === undefined ? [] : titleProblems(change.title)),
    ...descriptionProblems(change.description),
  ];
  if (change.category !== undefined && !isCategoryId(change.category)) {
    problems.push("That is not one of the gallery's shelves.");
  }
  const stories = SeriesSql.selectStories(sql, ref);
  if (
    change.cover !== undefined &&
    !stories.some((s) => s.storyId === change.cover)
  ) {
    problems.push("The cover is one of the series' own stories.");
  }
  if (problems.length > 0) {
    return refused(...problems);
  }
  const keep = (field: "title" | "description") =>
    change.by === "model" &&
    (field === "title" ? had.titleBy : had.descriptionBy) === "person";
  const title =
    change.title === undefined || keep("title")
      ? had.title
      : withoutControls(change.title).trim();
  if (title !== had.title) {
    const named = SeriesSql.selectByTitle(sql, ref.studioId, title);
    if (named !== undefined && named.seriesId !== ref.seriesId) {
      return refused(`You have a series called "${title}" already.`);
    }
  }
  const described = change.description !== undefined && !keep("description");
  const asked = withoutControls(change.description ?? "").trim();
  const description = described
    ? asked === ""
      ? null
      : asked
    : had.description;
  const series = SeriesSql.update(
    sql,
    {
      ...had,
      title,
      description,
      category: change.category ?? had.category,
      coverStoryId: change.cover ?? had.coverStoryId,
      titleBy: title === had.title ? had.titleBy : change.by,
      descriptionBy: described
        ? description === null
          ? null
          : change.by
        : had.descriptionBy,
    },
    now,
  );
  return {
    ok: true,
    value: { series, stories },
    changed: [series],
    deleted: [],
  };
}

/**
 * Puts the series' stories in this order. `exact`: they must be its
 * stories, each once, as a reorder gives them; otherwise this is its
 * whole list from now on, as the maintainer gives it: stories not in
 * it leave the series, and stories in another series leave that one.
 */
export function arrangeRows(
  sql: SqlStorage,
  ref: Series.Ref,
  stories: readonly string[],
  o: { readonly by: Series.By; readonly exact: boolean },
  now: number,
): Step<Series.Held> {
  const series = SeriesSql.select(sql, ref);
  if (series === undefined) {
    return refused(NOT_YOUR_SERIES);
  }
  const problems = storiesProblems(sql, ref.studioId, stories);
  if (problems.length > 0) {
    return refused(...problems);
  }
  const had = SeriesSql.selectStories(sql, ref);
  if (o.exact) {
    const same =
      had.length === stories.length &&
      had.every((p) => stories.includes(p.storyId));
    if (!same) {
      return refused(
        "Give every story in the series, each once, in the order you want.",
      );
    }
  }
  const placedBy = new Map(had.map((p) => [p.storyId, p.placedBy]));
  const left = leaving(sql, ref.studioId, stories, ref.seriesId);
  SeriesSql.putStories(
    sql,
    ref,
    stories.map((storyId) => ({
      storyId,
      placedBy: placedBy.get(storyId) ?? o.by,
    })),
  );
  renumber(sql, left, now);
  SeriesSql.touch(sql, ref, now);
  return {
    ok: true,
    value: heldOf(sql, SeriesSql.select(sql, ref)!),
    changed: [ref, ...left],
    deleted: [],
  };
}

/**
 * Puts a story of the studio's at the end of a series, taking it out
 * of any other; with `seriesId` null, takes it out of its series. The
 * answer is the series it is in now, or the one it left.
 */
export function placeRows(
  sql: SqlStorage,
  studioId: string,
  storyId: string,
  seriesId: string | null,
  by: Series.By,
  now: number,
): Step<Series.Held | null> {
  if (!owns(sql, studioId, storyId)) {
    return refused(NOT_YOUR_STORY);
  }
  const was = SeriesSql.selectPlacement(sql, studioId, storyId);
  if (seriesId === null) {
    if (was === undefined) {
      return { ok: true, value: null, changed: [], deleted: [] };
    }
    SeriesSql.deletePlacement(sql, studioId, storyId);
    renumber(sql, [was], now);
    return {
      ok: true,
      value: heldRows(sql, was),
      changed: [was],
      deleted: [],
    };
  }
  const ref = { studioId, seriesId };
  if (SeriesSql.select(sql, ref) === undefined) {
    return refused(NOT_YOUR_SERIES);
  }
  if (was?.seriesId === seriesId) {
    return { ok: true, value: heldRows(sql, ref), changed: [], deleted: [] };
  }
  const stories = SeriesSql.selectStories(sql, ref);
  if (stories.length >= SERIES_STORY_LIMIT) {
    return refused(`A series holds at most ${SERIES_STORY_LIMIT} stories.`);
  }
  if (was !== undefined) {
    SeriesSql.deletePlacement(sql, studioId, storyId);
    renumber(sql, [was], now);
  }
  SeriesSql.putStories(sql, ref, [...stories, { storyId, placedBy: by }]);
  SeriesSql.touch(sql, ref, now);
  return {
    ok: true,
    value: heldRows(sql, ref),
    changed: was === undefined ? [ref] : [was, ref],
    deleted: [],
  };
}

/** Deletes a series. Its stories stay, in no series. */
export function deleteRows(sql: SqlStorage, ref: Series.Ref): Step<Series.Ref> {
  if (SeriesSql.select(sql, ref) === undefined) {
    return refused(NOT_YOUR_SERIES);
  }
  SeriesSql.delete(sql, ref);
  const gone = { studioId: ref.studioId, seriesId: ref.seriesId };
  return { ok: true, value: gone, changed: [], deleted: [gone] };
}

/**
 * Takes a story out of its series as the story is deleted: the rest
 * close up. Answers the series it left, if any, to mirror.
 */
export function forgetStoryRows(
  sql: SqlStorage,
  studioId: string,
  storyId: string,
  now: number,
): Series.Ref | null {
  const was = SeriesSql.selectPlacement(sql, studioId, storyId);
  if (was === undefined) {
    return null;
  }
  SeriesSql.deletePlacement(sql, studioId, storyId);
  renumber(sql, [was], now);
  return { studioId, seriesId: was.seriesId };
}

// ---- In the domain: each step in one transaction, then the mirror. ----

/**
 * Runs a step in one transaction, then tells the PublicDomain how each
 * series it changed now stands, and which it deleted. The mirror is
 * the whole of a series each time, so a later change sets right one
 * whose telling failed.
 */
export async function run<T>(
  access: SeriesContextAccess,
  step: (sql: SqlStorage, now: number) => Step<T>,
): Promise<Step<T>> {
  const { context } = access;
  const done = context.storage.transactionSync(() =>
    step(context.sql, Date.now()),
  );
  if (done.ok) {
    await tell(access, done.changed, done.deleted);
  }
  return done;
}

/** Tells the PublicDomain how these series stand now, and which are gone. */
export async function tell(
  access: SeriesContextAccess,
  changed: readonly Series.Ref[],
  deleted: readonly Series.Ref[],
): Promise<void> {
  const { context } = access;
  const pd = publicDomain(context.env);
  for (const ref of changed) {
    const held = heldRows(context.sql, ref);
    if (held !== null) {
      await pd.mirrorSeries(Series.mirrorOf(held));
    }
  }
  for (const ref of deleted) {
    await pd.forgetSeries(ref);
  }
}

/** The series' mirror as it stands, for the PublicDomain; null if none. */
export function mirror(
  access: SeriesContextAccess,
  seriesId: string,
): Series.Mirror | null {
  const { context } = access;
  const held = heldRows(context.sql, {
    studioId: context.entity.studioId,
    seriesId,
  });
  return held === null ? null : Series.mirrorOf(held);
}

export type { SeriesContextAccess as ContextAccess };
