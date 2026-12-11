/**
 * Series, as the model reads and changes them (PLAN.md, "Series", "The
 * MCP surface"): a person's own stories in an order, with a title and a
 * description, like a course's lessons or a show's episodes.
 *
 * A host keeps them (Host.series, a SeriesKeeper): locally in a file
 * beside the sessions on disk, hosted in the person's studio. Both keep
 * the same model, one series per story at most, and the rules here are
 * the same on both:
 *
 * - `"story": {"series": …}` on a beat joins a series by its title or
 *   id, makes one the first time a title is named, describes it, or,
 *   with null, takes the story out. What is asked is weighed before the
 *   beat commits (planSeries), so a beat that asks for what cannot be
 *   is rejected whole, and done once the beat is stored (applySeries).
 * - scene_series lists the person's series and one's stories, and
 *   changes nothing (seriesRead); scene_series_change renames,
 *   describes and reorders one, and adds or removes the current story
 *   (seriesChange). Neither shares, publishes or changes a cover.
 * - What the person chose stays theirs: a series' title or description
 *   they wrote, or a story they placed, is never changed by the model;
 *   the model is warned and told to leave it.
 *
 * It imports only naming.ts at run time, which imports nothing, so the
 * site may load its limits.
 */

import { withoutControls } from "./naming.ts";

/** The longest title a series takes. */
export const SERIES_TITLE_LIMIT = 80;

/** The longest description a series takes. */
export const SERIES_DESCRIPTION_LIMIT = 400;

/** The most stories one series holds. */
export const SERIES_STORY_LIMIT = 100;

/** The most series one person keeps. */
export const SERIES_LIMIT = 50;

/**
 * The form of a series' id, on every host: 128 random bits as
 * base64url, as a hosted series' page id is. A name of this form that
 * names no series is refused rather than made a title.
 */
export const SERIES_ID = /^[\w-]{22}$/;

/** Who set a series' words, or placed a story in it. */
export type SeriesBy = "model" | "person";

/** Who may see a series, apart from its stories. */
export type SeriesReach = "private" | "shared" | "published";

/** A series, as the model reads one. */
export interface SeriesInfo {
  /**
   * The name scene_series takes besides its title: hosted, its page's
   * id (/series/<id>); locally, an id of the same form.
   */
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly titleBy: SeriesBy;
  readonly descriptionBy: SeriesBy | null;
  readonly reach: SeriesReach;
  /** How many stories it holds. */
  readonly count: number;
}

/** A story of a series, as scene_series lists it. */
export interface SeriesEpisode {
  /** The name scene_open takes. */
  readonly session: string;
  /** Its title, or what it says first for want of one; null for neither. */
  readonly title: string | null;
  readonly placedBy: SeriesBy;
}

/** A series and its stories, in order. */
export interface SeriesHeld extends SeriesInfo {
  readonly stories: readonly SeriesEpisode[];
}

/** Where a story stands in its series. */
export interface SeriesPlace {
  readonly series: SeriesInfo;
  /** From 1. */
  readonly position: number;
  readonly placedBy: SeriesBy;
}

/** A keeper's answer: done, or refused, in words the model can act on. */
export type SeriesStep<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problem: string };

/**
 * A person's series, as a host keeps them, changed by the model: every
 * change here is the model's, by "model", and leaves what the person
 * set as it is where the rules above say so. Reads never change
 * anything the person sees.
 */
export interface SeriesKeeper {
  /** Every series of the person's, newest first. */
  list(): Promise<readonly SeriesInfo[]>;
  /** A series by its id, or by its title in any case; null for none. */
  find(name: string): Promise<SeriesHeld | null>;
  /** The series a story of the person's is in, and its place; null if none. */
  of(story: string): Promise<SeriesPlace | null>;
  /** Makes a series with no stories, private. */
  create(
    title: string,
    description: string | null,
  ): Promise<SeriesStep<SeriesInfo>>;
  /** Changes a series' title or description; "" or null clears a description. */
  describe(
    id: string,
    change: { readonly title?: string; readonly description?: string | null },
  ): Promise<SeriesStep<SeriesInfo>>;
  /** Puts a series' stories in this order: every one of them, each once. */
  order(id: string, stories: readonly string[]): Promise<SeriesStep<null>>;
  /**
   * Puts a story at the end of a series, taking it out of any other;
   * with null, takes it out of its series.
   */
  place(story: string, id: string | null): Promise<SeriesStep<null>>;
  /** Deletes a series; its stories stay, in no series. */
  remove(id: string): Promise<SeriesStep<null>>;
}

/** What a beat's `story.series` asks: a series to be in, or none. */
export type SeriesAsk =
  | { readonly leave: true }
  | {
      readonly leave?: undefined;
      /** A title, an id, or a series' link. */
      readonly name: string;
      readonly description?: string;
    };

/** How a beat writes `story.series`, for errors. */
const SERIES_FORM = `"a series' title or id", {"title": "…", "description"?: "a sentence on the whole series"}, or null to take the story out of its series`;

/**
 * The problem with a beat's `story.series` as written, if any, before
 * anything is looked up: its form and its lengths.
 */
export function seriesShapeError(value: unknown): string | undefined {
  if (value === null) {
    return undefined;
  }
  if (typeof value === "string") {
    return titleError(value, "story.series");
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return `story.series: ${SERIES_FORM}`;
  }
  const o = value as Record<string, unknown>;
  const extra = Object.keys(o).filter(
    (k) => k !== "title" && k !== "description",
  );
  if (extra.length > 0 || typeof o.title !== "string") {
    return `story.series: ${SERIES_FORM}${extra.length > 0 ? `; ${extra.map((k) => `"${k}"`).join(", ")} is not one of its keys` : ""}`;
  }
  return (
    titleError(o.title, "story.series.title") ??
    descriptionError(o.description, "story.series.description")
  );
}

function titleError(title: string, field: string): string | undefined {
  const t = withoutControls(title).trim();
  if (t === "") {
    return `${field}: a series' title or id; this one is empty`;
  }
  return t.length > SERIES_TITLE_LIMIT
    ? `${field}: a series' title is at most ${SERIES_TITLE_LIMIT} characters; this one has ${t.length}`
    : undefined;
}

function descriptionError(
  description: unknown,
  field: string,
): string | undefined {
  if (description === undefined || description === null) {
    return undefined;
  }
  if (typeof description !== "string") {
    return `${field}: a sentence or two on what the whole series covers, or "" for none`;
  }
  const d = withoutControls(description).trim();
  return d.length > SERIES_DESCRIPTION_LIMIT
    ? `${field}: at most ${SERIES_DESCRIPTION_LIMIT} characters; this one has ${d.length}`
    : undefined;
}

/** A beat's `story.series`, read; undefined when it gives none. */
export function seriesAsk(value: unknown): SeriesAsk | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return { leave: true };
  }
  if (typeof value === "string") {
    return { name: withoutControls(value).trim() };
  }
  const o = value as { title: string; description?: string | null };
  return {
    name: withoutControls(o.title).trim(),
    ...(typeof o.description === "string"
      ? { description: withoutControls(o.description).trim() }
      : {}),
  };
}

/**
 * The id a name gives, where it is one: an id as it stands, or the
 * last part of a series' link (…/series/<id>), as the user may paste.
 */
function idIn(name: string): string | undefined {
  const linked = /\/series\/([\w-]+)\/?(?:[?#].*)?$/.exec(name)?.[1];
  const id = linked ?? name;
  return SERIES_ID.test(id) ? id : undefined;
}

/** A series by name: by the id a name gives, else by its title. */
async function findNamed(
  keeper: SeriesKeeper,
  name: string,
): Promise<SeriesHeld | null> {
  const id = idIn(name);
  return (
    (id === undefined ? null : await keeper.find(id)) ??
    (id === undefined || id !== name.trim() ? await keeper.find(name) : null)
  );
}

/** What a beat's `story.series` will do once it commits. */
export interface SeriesPlan {
  /** A series to make, private, and put the story in. */
  readonly create?: { readonly title: string; readonly description: string };
  /** A series to put the story at the end of. */
  readonly join?: SeriesInfo;
  /** The series it leaves, by joining another or by null. */
  readonly leave?: SeriesInfo;
  /** A new description for the series it is in or joins. */
  readonly describe?: { readonly id: string; readonly description: string };
}

/** What weighing a beat's `story.series` found. */
export type SeriesWeighed =
  | { readonly errors: readonly string[] }
  | {
      readonly plan: SeriesPlan | null;
      readonly warnings: readonly string[];
    };

/** What a beat says of the person's placing, which stays. */
function placedByPerson(place: SeriesPlace): string {
  return `story.series: the user put this story in "${place.series.title}", so it stays there; leave "series" out from now on`;
}

/**
 * Weighs a beat's `story.series` before the beat commits: a series it
 * names by id must be the person's, a new one must fit within
 * SERIES_LIMIT and a joined one within SERIES_STORY_LIMIT, or the beat
 * is rejected whole. A story the person placed, or words they wrote,
 * stay theirs: the beat commits, with a warning, and leaves them.
 */
export async function planSeries(
  keeper: SeriesKeeper | undefined,
  story: string,
  ask: SeriesAsk,
): Promise<SeriesWeighed> {
  if (keeper === undefined) {
    return {
      errors: [
        'story.series: this VizMode host keeps no series; leave "series" out',
      ],
    };
  }
  const now = await keeper.of(story);
  if (ask.leave === true) {
    if (now === null) {
      return { plan: null, warnings: [] };
    }
    return now.placedBy === "person"
      ? { plan: null, warnings: [placedByPerson(now)] }
      : { plan: { leave: now.series }, warnings: [] };
  }
  const found = await findNamed(keeper, ask.name);
  const description = ask.description;
  if (found === null) {
    if (idIn(ask.name) !== undefined) {
      return {
        errors: [
          `story.series: no series of the user's has the id "${idIn(ask.name)}"; scene_series lists theirs, or give a title to make a new one`,
        ],
      };
    }
    const all = await keeper.list();
    if (all.length >= SERIES_LIMIT) {
      return {
        errors: [
          `story.series: the user has ${all.length} series, the most one person keeps, so "${ask.name}" can't be made; join one of theirs (scene_series lists them), or leave "series" out`,
        ],
      };
    }
    if (now?.placedBy === "person") {
      return { plan: null, warnings: [placedByPerson(now)] };
    }
    return {
      plan: {
        create: { title: ask.name, description: description ?? "" },
        ...(now === null ? {} : { leave: now.series }),
      },
      warnings: [],
    };
  }
  const warnings: string[] = [];
  let plan: SeriesPlan = {};
  if (now?.series.id !== found.id) {
    if (now?.placedBy === "person") {
      return { plan: null, warnings: [placedByPerson(now)] };
    }
    if (found.count >= SERIES_STORY_LIMIT) {
      return {
        errors: [
          `story.series: "${found.title}" holds ${found.count} stories, the most a series holds; start another series, or leave "series" out`,
        ],
      };
    }
    plan = { join: found, ...(now === null ? {} : { leave: now.series }) };
  }
  if (description !== undefined && description !== (found.description ?? "")) {
    if (found.descriptionBy === "person") {
      warnings.push(
        `story.series.description: the user wrote "${found.title}"'s description, so it stays; leave "description" out from now on`,
      );
    } else {
      plan = { ...plan, describe: { id: found.id, description } };
    }
  }
  return {
    plan: Object.keys(plan).length === 0 ? null : plan,
    warnings,
  };
}

/** What doing a plan came to: notes for the model, and what went wrong. */
export interface SeriesDone {
  readonly notes: readonly string[];
  readonly warnings: readonly string[];
}

/** What the model is asked to tell the user of a series it started. */
const SAY_SO =
  "Tell the user in one sentence that you put it in a private series, which they can rename or remove; never share, publish or reorder it unasked.";

/**
 * Does what a plan weighed before the beat committed, once it is
 * stored. A step refused now, as when another conversation filled the
 * series meanwhile, is a warning: the beat is committed whatever its
 * series came to.
 */
export async function applySeries(
  keeper: SeriesKeeper,
  story: string,
  plan: SeriesPlan,
): Promise<SeriesDone> {
  const notes: string[] = [];
  const warnings: string[] = [];
  const failed = (doing: string, problem: string) =>
    warnings.push(
      `story.series: the beat is committed, but ${doing} failed: ${problem}`,
    );
  let into: SeriesInfo | undefined = plan.join;
  if (plan.create !== undefined) {
    const made = await keeper.create(
      plan.create.title,
      plan.create.description === "" ? null : plan.create.description,
    );
    if (!made.ok) {
      failed(`making the series "${plan.create.title}"`, made.problem);
      return { notes, warnings };
    }
    into = made.value;
  }
  if (into !== undefined) {
    const placed = await keeper.place(story, into.id);
    if (!placed.ok) {
      failed(`putting the story in "${into.title}"`, placed.problem);
      return { notes, warnings };
    }
    notes.push(
      plan.create !== undefined
        ? `made a new series, "${into.title}", private, with this story as its first. ${SAY_SO}`
        : `this story joined "${into.title}" at its end${plan.leave === undefined ? "" : `, leaving "${plan.leave.title}"`}.`,
    );
  } else if (plan.leave !== undefined) {
    const left = await keeper.place(story, null);
    if (!left.ok) {
      failed(`taking the story out of "${plan.leave.title}"`, left.problem);
      return { notes, warnings };
    }
    notes.push(`this story left "${plan.leave.title}".`);
  }
  if (plan.leave !== undefined) {
    notes.push(...(await tidy(keeper, plan.leave)));
  }
  if (plan.describe !== undefined) {
    const d = await keeper.describe(plan.describe.id, {
      description: plan.describe.description,
    });
    if (!d.ok) {
      failed("describing the series", d.problem);
    }
  }
  return { notes, warnings };
}

/**
 * Deletes a series a story left if nothing is left of it that anyone
 * chose to keep: no story, words the model wrote, and private. A
 * series the model made by mistake then leaves nothing behind.
 */
async function tidy(keeper: SeriesKeeper, left: SeriesInfo): Promise<string[]> {
  const now = await keeper.find(left.id);
  if (
    now === null ||
    now.count > 0 ||
    now.reach !== "private" ||
    now.titleBy === "person" ||
    now.descriptionBy === "person"
  ) {
    return [];
  }
  const gone = await keeper.remove(now.id);
  return gone.ok ? [`"${now.title}" had no other story, so it is gone.`] : [];
}

/** A series' reach and count, as a readout says them. */
function standing(series: SeriesInfo): string {
  return `${series.count} ${series.count === 1 ? "story" : "stories"}, ${series.reach}`;
}

/**
 * The readout's line for a story in a series: `series: "How VizMode
 * works" · 3 of 8, private`. A story in none has no line.
 */
export function seriesLine(place: SeriesPlace): string {
  return `series: "${place.series.title}" · ${place.position} of ${place.series.count}, ${place.series.reach}`;
}

/** What scene_series is asked: a series to list, or none for all. */
export interface SeriesReadAsk {
  readonly series?: string | undefined;
}

/** What scene_series_change is asked. */
export interface SeriesChangeAsk {
  readonly series?: string | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly order?: readonly string[] | undefined;
  readonly add?: boolean | undefined;
  readonly remove?: boolean | undefined;
}

/**
 * The story scene_series and scene_series_change work on: the one the
 * conversation is on.
 */
export interface SeriesToolStory {
  /** Its session name. */
  readonly id: string;
  /** How many beats it has; a story with none joins on its first. */
  readonly beats: number;
  /** Its title, if it has one. */
  readonly title?: string | undefined;
}

/** A series tool's answer: its text, and whether it was refused. */
export interface SeriesToolAnswer {
  readonly text: string;
  readonly error?: true;
}

function refusal(...errors: string[]): SeriesToolAnswer {
  return { text: errors.map((e) => `error: ${e}`).join("\n"), error: true };
}

/**
 * One series' stories in order, marking the current story, whose title
 * is its own as it stands, which a host's list may not show yet.
 */
function listing(held: SeriesHeld, current: SeriesToolStory): string {
  const story = current.id;
  const words =
    held.description === null
      ? []
      : [
          `description: ${held.description}${held.descriptionBy === "person" ? " (the user's, which stays)" : ""}`,
        ];
  const title = `"${held.title}"${held.titleBy === "person" ? " (the user's title, which stays)" : ""}`;
  return [
    `series: ${title} · ${standing(held)} · id ${held.id}`,
    ...words,
    ...held.stories.map((e, i) => {
      const title = e.session === story ? (current.title ?? e.title) : e.title;
      return `${i + 1}. ${title === null ? "untitled" : `"${title}"`} · session ${e.session}${e.session === story ? " ← this story" : ""}${e.placedBy === "person" ? " (placed by the user)" : ""}`;
    }),
  ].join("\n");
}

/**
 * scene_series, on every host, which changes nothing: with nothing, the
 * person's series; with `series`, its stories in order, each with the
 * name scene_open takes.
 */
export async function seriesRead(
  keeper: SeriesKeeper | undefined,
  current: SeriesToolStory,
  ask: SeriesReadAsk,
): Promise<SeriesToolAnswer> {
  if (keeper === undefined) {
    return refusal("this VizMode host keeps no series");
  }
  const name =
    ask.series === undefined ? undefined : withoutControls(ask.series).trim();
  if (name === undefined) {
    return listAll(keeper, current.id);
  }
  if (name === "") {
    return refusal("series: a series' title or id; this one is empty");
  }
  const held = await findNamed(keeper, name);
  if (held === null) {
    return refusal(
      `series: the user has no series ${idIn(name) === undefined ? `called "${name}"` : `with the id "${idIn(name)}"`}; scene_series with nothing lists theirs, and scene_series_change with "add": true and a new title makes one with this story`,
    );
  }
  return { text: listing(held, current) };
}

/**
 * scene_series_change, on every host: with `series`, `title` and
 * `description` rename and describe it, `order` reorders it, `add` puts
 * the current story at its end (making it, if no series has that
 * title), and `remove` takes the current story out; `remove` alone
 * takes it out of whatever series it is in. Each change is weighed
 * whole before any is made.
 */
export async function seriesChange(
  keeper: SeriesKeeper | undefined,
  current: SeriesToolStory,
  ask: SeriesChangeAsk,
): Promise<SeriesToolAnswer> {
  if (keeper === undefined) {
    return refusal("this VizMode host keeps no series");
  }
  const story = current.id;
  if (ask.add === true && current.beats === 0) {
    return refusal(
      `add: this story has no beats yet; name the series on its first beat instead, "story": {"series": "${ask.series?.trim() ?? "a title"}"}`,
    );
  }
  const name =
    ask.series === undefined ? undefined : withoutControls(ask.series).trim();
  const changes =
    ask.title !== undefined ||
    ask.description !== undefined ||
    ask.order !== undefined ||
    ask.add === true;
  if (!changes && ask.remove !== true) {
    return refusal(
      'nothing to change: give "title", "description" or "order"; a story joins or leaves a series with scene_beat\'s {"story": {"series": …}}, and scene_series lists the user\'s series and their stories',
    );
  }
  if (name === undefined || name === "") {
    if (name === "") {
      return refusal("series: a series' title or id; this one is empty");
    }
    if (changes) {
      return refusal(
        '"series": name the series to change, by its title or id; scene_series lists them',
      );
    }
    return leaveAny(keeper, story);
  }
  if (ask.add === true && ask.remove === true) {
    return refusal('"add" and "remove": give one of them');
  }
  const problems = [
    ...(ask.title === undefined ? [] : [titleError(ask.title, "title")]),
    descriptionError(ask.description, "description"),
  ].filter((p) => p !== undefined);
  if (problems.length > 0) {
    return refusal(...problems);
  }
  let held = await findNamed(keeper, name);
  const warnings: string[] = [];
  const done: string[] = [];
  if (held === null) {
    if (ask.add !== true || idIn(name) !== undefined) {
      return refusal(
        `series: the user has no series ${idIn(name) === undefined ? `called "${name}"` : `with the id "${idIn(name)}"`}; scene_series lists theirs${ask.add === true ? "" : ', and "add": true with a new title makes one with this story'}`,
      );
    }
    if (ask.title !== undefined || ask.order !== undefined) {
      return refusal(
        `"title" and "order" change a series that exists; "series": "${name}" with "add": true makes it, with this story as its first`,
      );
    }
    const titled = titleError(name, "series");
    if (titled !== undefined) {
      return refusal(titled);
    }
    // Made as a beat's "story": {"series"} makes it, by the same rules.
    const weighed = await planSeries(keeper, story, {
      name,
      ...(ask.description === undefined
        ? {}
        : { description: withoutControls(ask.description).trim() }),
    });
    if ("errors" in weighed) {
      return refusal(...weighed.errors.map(scrub));
    }
    if (weighed.plan === null) {
      return refusal(...weighed.warnings.map(scrub));
    }
    const r = await applySeries(keeper, story, weighed.plan);
    held = await findNamed(keeper, name);
    return answer(
      r.notes,
      r.warnings.map(scrub),
      held === null ? null : listing(held, current),
    );
  }
  // Weighed whole before anything changes.
  if (ask.order !== undefined) {
    const ordered = orderProblem(held, ask.order, story, ask.add === true);
    if (ordered !== undefined) {
      return refusal(ordered);
    }
  }
  if (ask.remove === true) {
    const now = await keeper.of(story);
    if (now?.series.id !== held.id) {
      return refusal(
        `remove: this story is not in "${held.title}"${now === null ? "" : `; it is in "${now.series.title}"`}`,
      );
    }
    if (now.placedBy === "person") {
      return refusal(
        `remove: the user put this story in "${held.title}", so it stays there`,
      );
    }
  }
  if (ask.add === true) {
    const now = await keeper.of(story);
    if (now?.series.id !== held.id) {
      if (now?.placedBy === "person") {
        return refusal(
          `add: the user put this story in "${now.series.title}", so it stays there`,
        );
      }
      if (held.count >= SERIES_STORY_LIMIT) {
        return refusal(
          `add: "${held.title}" holds ${held.count} stories, the most a series holds`,
        );
      }
      const placed = await keeper.place(story, held.id);
      if (!placed.ok) {
        return refusal(`add: ${placed.problem}`);
      }
      done.push(
        `this story joined "${held.title}" at its end${now === null ? "" : `, leaving "${now.series.title}"`}.`,
      );
      if (now !== null) {
        done.push(...(await tidy(keeper, now.series)));
      }
    } else {
      done.push(`this story is in "${held.title}" already.`);
    }
  }
  if (ask.title !== undefined || ask.description !== undefined) {
    const change: { title?: string; description?: string | null } = {};
    const title =
      ask.title === undefined ? undefined : withoutControls(ask.title).trim();
    if (title !== undefined && title !== held.title) {
      if (held.titleBy === "person") {
        warnings.push(
          `title: the user titled this series "${held.title}", so it stays`,
        );
      } else {
        change.title = title;
      }
    }
    const description =
      ask.description === undefined || ask.description === null
        ? undefined
        : withoutControls(ask.description).trim();
    if (description !== undefined && description !== (held.description ?? "")) {
      if (held.descriptionBy === "person") {
        warnings.push(
          "description: the user wrote this series' description, so it stays",
        );
      } else {
        change.description = description === "" ? null : description;
      }
    }
    if (Object.keys(change).length > 0) {
      const d = await keeper.describe(held.id, change);
      if (!d.ok) {
        return answer(done, [...warnings, d.problem], null);
      }
      const did = [
        ...(change.title === undefined ? [] : [`renamed it "${change.title}"`]),
        ...(change.description === undefined
          ? []
          : [
              change.description === null
                ? "cleared its description"
                : "described it",
            ]),
      ];
      done.push(`${did.join(" and ")}.`);
    }
  }
  if (ask.order !== undefined) {
    const o = await keeper.order(held.id, ask.order);
    if (!o.ok) {
      return answer(done, [...warnings, `order: ${o.problem}`], null);
    }
    done.push("put its stories in the order given.");
  }
  if (ask.remove === true) {
    const left = await keeper.place(story, null);
    if (!left.ok) {
      return answer(done, [...warnings, `remove: ${left.problem}`], null);
    }
    done.push(`this story left "${held.title}".`);
    const gone = await tidy(keeper, held);
    if (gone.length > 0) {
      return answer([...done, ...gone], warnings, null);
    }
  }
  const after = await keeper.find(held.id);
  return answer(
    done,
    warnings,
    after === null ? null : listing(after, current),
  );
}

/**
 * A warning of applySeries, as scene_series_change says it, with no
 * beat.
 */
function scrub(warning: string): string {
  return warning
    .replace("story.series: the beat is committed, but ", "")
    .replace(/^story\.series: /, "");
}

/**
 * The text of scene_series_change's answer: "ok:" and what it did, its
 * warnings, and the series as it stands; with nothing done or warned
 * of, the series alone.
 */
function answer(
  done: readonly string[],
  warnings: readonly string[],
  shown: string | null,
): SeriesToolAnswer {
  const said = [
    ...(done.length === 0
      ? warnings.length === 0
        ? []
        : ["nothing changed:"]
      : [`ok: ${done.map(sentence).join(" ")}`]),
    ...warnings.map((w) => `warning: ${w}`),
  ];
  const tail = shown === null ? [] : said.length === 0 ? [shown] : ["", shown];
  return { text: [...said, ...tail].join("\n") };
}

/** A note as a sentence, its first letter a capital. */
function sentence(note: string): string {
  return note.charAt(0).toUpperCase() + note.slice(1);
}

/**
 * What is wrong with a new order for a series, if anything: it must
 * name every story of the series, each once, with the current story
 * too when it is being added.
 */
function orderProblem(
  held: SeriesHeld,
  order: readonly string[],
  story: string,
  adding: boolean,
): string | undefined {
  const have = held.stories.map((e) => e.session);
  if (adding && !have.includes(story)) {
    have.push(story);
  }
  const same =
    order.length === have.length &&
    new Set(order).size === order.length &&
    have.every((s) => order.includes(s));
  return same
    ? undefined
    : `order: every story of "${held.title}" by its session name, each once, in the order wanted: ${have.join(", ")}`;
}

/** Every series of the person's, marking the current story's. */
async function listAll(
  keeper: SeriesKeeper,
  story: string,
): Promise<SeriesToolAnswer> {
  const all = await keeper.list();
  if (all.length === 0) {
    return { text: "The user has no series." };
  }
  const here = await keeper.of(story);
  return {
    text: [
      `The user's series, newest first (scene_series with "series" lists one's stories):`,
      ...all.map(
        (s) =>
          `- "${s.title}" · ${standing(s)} · id ${s.id}${here?.series.id === s.id ? ` ← this story is ${here.position} of ${s.count}` : ""}`,
      ),
    ].join("\n"),
  };
}

/** Takes the current story out of whatever series it is in. */
async function leaveAny(
  keeper: SeriesKeeper,
  story: string,
): Promise<SeriesToolAnswer> {
  const now = await keeper.of(story);
  if (now === null) {
    return { text: "ok: this story is in no series." };
  }
  if (now.placedBy === "person") {
    return refusal(
      `remove: the user put this story in "${now.series.title}", so it stays there`,
    );
  }
  const left = await keeper.place(story, null);
  if (!left.ok) {
    return refusal(`remove: ${left.problem}`);
  }
  const gone = await tidy(keeper, now.series);
  return answer([`this story left "${now.series.title}".`, ...gone], [], null);
}
