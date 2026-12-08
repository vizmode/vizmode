/**
 * A story submitted to the gallery, and the rules of where it stands.
 *
 * A submission is what review saw: the gallery's fields (`entry`) and
 * the page, poster, content and public form as they were when it was
 * submitted, kept apart from the story under `revision`
 * (publication-r2.ts). The gallery shows that, and only once approved.
 *
 * Review sees whatever the public sees before the public does. What
 * the public sees of a version is its content, as a digest
 * (contentDigest), its gallery fields (title, description, audience,
 * sources and narration), its license and credit, and the credit to
 * its original, together its `publicKey`. A story published and
 * submitted again with a new key is a change (Change): it waits in
 * review while the gallery, the story's page and every fork go on
 * showing the version review approved, and takes its place once
 * approved. Submitted again with the same key, nothing waits: a deploy,
 * which changes every story's exported page, changes no key.
 *
 * The category alone changes at once, unreviewed: it is one of
 * VizMode's own shelves, chosen from a fixed list, and carries no word
 * or link of the author's, so the worst a wrong one does is shelve a
 * story badly, which review can still hold.
 *
 * Each submission carries the Creative Commons license its author chose
 * as they submitted it, and the name to credit them by (core's
 * licenses.ts): granted to everyone once it is published, so content
 * published again unchanged keeps the license and credit it was
 * published under.
 *
 * States, as the site's contract names them: in review until a
 * decision; held for a person, or declined, each with a reason written
 * for the author; published once approved. A change is in review, held
 * or declined. Review is the maintainer's, by hand (scripts/review.ts),
 * until the review agent (#103) does it.
 *
 * Submitting answers as soon as the submission is recorded. Its story
 * keeps its snapshot a moment later, in the background (freeze/), and
 * until it has, the submission is in review but not `prepared`: review
 * neither reads nor decides on it. One its story could not prepare is
 * held, still unprepared, with the reason, and its author submits it
 * again, which prepares it anew.
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { PublicStory, StoryContent } from "@vizmode/core/hosted";
import type { StoryLicense } from "@vizmode/core/licenses";
import { readStoryLicense } from "@vizmode/core/licenses";
import type { Audience } from "@vizmode/scene/fold";
import { canonicalJson, digestOf } from "../util/digest.ts";

export type State = "in-review" | "held" | "published" | "declined";

/** Where a change to a published story stands: never published itself. */
export type ChangeState = Exclude<State, "published">;

/** What review decides. */
export type Decision = "approve" | "hold" | "decline";

/**
 * What a decision is on: the story's own submission, or the change
 * waiting on its published version; or a series' words (series-page/),
 * its change while one waits, else its own.
 */
export type Target = "story" | "change" | "series";

/** A source as the gallery shows it (the site's contract's Source). */
export interface Source {
  readonly title: string;
  readonly by?: string;
  readonly year?: string;
  readonly url?: string;
}

/** The gallery's fields of a story, as submitted. */
export interface Entry {
  readonly title: string;
  readonly description: string;
  readonly audience: Audience;
  readonly beats: number;
  readonly durationSeconds: number;
  readonly sources: readonly Source[];
  /** Every line, as written, for search; never sent to a page. */
  readonly narration: readonly string[];
}

/**
 * The story a fork was made from, as the gallery credits it: kept as
 * the fork was submitted, so the credit outlasts the original's place
 * in the gallery for as long as its license asks for one.
 */
export interface Origin {
  readonly title: string | null;
  /** Its license and credit when it was copied; null if it had none. */
  readonly license: StoryLicense | null;
}

/** What the public sees of a version of a story, besides its category. */
interface Shown {
  /**
   * The digest of its content and public form (contentDigest); null on
   * a row from before there were digests, until it is read from the
   * snapshot review approved.
   */
  readonly content: string | null;
  readonly entry: Entry;
  /**
   * The gallery id of the story this one was forked from, if that was
   * in the gallery when this was submitted: the gallery credits it for
   * as long as it is still there.
   */
  readonly forkedFrom: string | null;
  /**
   * The license the author chose and the name they are credited by
   * (core's licenses.ts), checked by the caller against what the story
   * may take; null only on rows submitted before there were licenses.
   */
  readonly license: StoryLicense | null;
  /** For a fork, the story it was made from, as the gallery credits it. */
  readonly origin: Origin | null;
}

interface PublicationRef {
  readonly storyId: string;
}

interface PublicationDef extends PublicationRef, Omit<Shown, "content"> {
  readonly studioId: string;
  readonly category: CategoryId;
  /**
   * The digest of what it shows (contentDigest), under which its
   * snapshot is kept (publication-r2.ts).
   */
  readonly revision: string;
  /** Whether the author said they may publish its outside pictures. */
  readonly pictures: boolean;
}

interface PublicationVal extends Omit<PublicationDef, "pictures">, Shown {
  /**
   * Whether its snapshot is kept (publication-r2.ts): false from the
   * moment it is submitted until its story has kept it, and on one
   * held because its story could not.
   */
  readonly prepared: boolean;
  /**
   * Where its snapshot is kept: its content's digest, but on a row
   * from before there were digests, its exported page's revision.
   */
  readonly revision: string;
  /** The gallery's id for it, kept across resubmissions; not the story's. */
  readonly galleryId: string;
  readonly state: State;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly publishedAt: number | null;
  /**
   * Its place in the order of publishing while published, a number
   * that only grows; null out of the gallery.
   */
  readonly publishedSeq: number | null;
  readonly reason: string | null;
  /** When the author confirmed its license and credit. */
  readonly licensedAt: number | null;
  /**
   * When the author said they have the right to publish the pictures it
   * shows from outside VizMode; null where they were not asked.
   */
  readonly picturesAt: number | null;
}

/**
 * What the author of a published story submitted since review approved
 * the version the gallery shows (the story's Val), while review decides
 * on it. Approved, it takes that version's place.
 */
interface PublicationChange extends PublicationRef, Shown {
  readonly state: ChangeState;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly reason: string | null;
  /** Its content's digest, under which its snapshot is kept: `content`. */
  readonly revision: string;
  readonly content: string;
  readonly licensedAt: number | null;
  readonly picturesAt: number | null;
  /** Whether its snapshot is kept, as a submission's (PublicationVal). */
  readonly prepared: boolean;
}

/** The columns a license and origin are kept in, as both tables keep them. */
interface LicenseColumns {
  readonly license: string | null;
  readonly licenseVersion: string | null;
  readonly credit: string | null;
  readonly origin: string | null;
}

interface PublicationRow extends LicenseColumns {
  readonly storyId: string;
  readonly galleryId: string;
  readonly studioId: string;
  readonly state: string;
  readonly category: string;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly publishedAt: number | null;
  readonly publishedSeq: number | null;
  readonly reason: string | null;
  readonly revision: string;
  readonly content: string | null;
  readonly entry: string;
  readonly forkedFrom: string | null;
  readonly licensedAt: number | null;
  readonly picturesAt: number | null;
  readonly prepared: number;
}

interface ChangeRow extends LicenseColumns {
  readonly storyId: string;
  readonly state: string;
  readonly submittedAt: number;
  readonly decidedAt: number | null;
  readonly reason: string | null;
  readonly revision: string;
  readonly entry: string;
  readonly forkedFrom: string | null;
  readonly licensedAt: number | null;
  readonly picturesAt: number | null;
  readonly prepared: number;
}

function fromRow(row: PublicationRow): PublicationVal {
  const { license: id, licenseVersion: version, credit, origin, ...rest } = row;
  return {
    ...rest,
    state: row.state as State,
    prepared: row.prepared !== 0,
    category: row.category as CategoryId,
    entry: JSON.parse(row.entry) as Entry,
    license: readStoryLicense({ id, version, credit }) ?? null,
    origin: originColumn(origin),
  };
}

function changeFromRow(row: ChangeRow): PublicationChange {
  const { license: id, licenseVersion: version, credit, origin, ...rest } = row;
  return {
    ...rest,
    state: row.state as ChangeState,
    prepared: row.prepared !== 0,
    content: row.revision,
    entry: JSON.parse(row.entry) as Entry,
    license: readStoryLicense({ id, version, credit }) ?? null,
    origin: originColumn(origin),
  };
}

/** An origin as its column keeps it (JSON), its license checked as any is. */
function originColumn(column: string | null): Origin | null {
  const value: unknown = column === null ? null : JSON.parse(column);
  if (value === null || typeof value !== "object") {
    return null;
  }
  const o = value as { title?: unknown; license?: unknown };
  return {
    title: typeof o.title === "string" ? o.title : null,
    license: readStoryLicense(o.license) ?? null,
  };
}

/** The columns a version's license and origin are kept in. */
function licenseColumns(val: {
  readonly license: StoryLicense | null;
  readonly origin: Origin | null;
}): LicenseColumns {
  return {
    license: val.license?.id ?? null,
    licenseVersion: val.license?.version ?? null,
    credit: val.license?.credit ?? null,
    origin: val.origin === null ? null : JSON.stringify(val.origin),
  };
}

/**
 * The digest of a story as the public sees it and a fork copies it: its
 * public form (core's fork.ts), but for its category, which its author
 * may change unreviewed, and the license and assets a form carries only
 * as it is served; and its content as the site's player plays it
 * (core's StoryContent). Nothing of the builds that play it, so a
 * deploy changes no story's digest. Its snapshot is kept under it.
 */
async function contentDigest(
  form: PublicStory,
  content: StoryContent,
): Promise<string> {
  return digestOf(canonicalJson({ form: keptForm(form), content }));
}

/**
 * A public form as a snapshot keeps it: without its category, which the
 * row says as it stands, or the license and assets added as it is
 * served.
 */
function keptForm(form: PublicStory): PublicStory {
  const {
    category: _category,
    license: _license,
    assets: _assets,
    ...kept
  } = form;
  return kept;
}

/**
 * What the public sees of a version, as one string: two versions are
 * the same to the public, and so to review, exactly when theirs are.
 * Null for one whose content's digest is unknown, which is the same as
 * no other.
 */
function publicKey(v: Shown): string | null {
  return v.content === null
    ? null
    : canonicalJson({
        content: v.content,
        entry: v.entry,
        license: v.license,
        origin: v.origin,
        forkedFrom: v.forkedFrom,
      });
}

function samePublic(a: Shown, b: Shown): boolean {
  const key = publicKey(a);
  return key !== null && key === publicKey(b);
}

/**
 * What a change shows the public that the version it would replace
 * does not, by name, for review: "content" for anything of the story
 * itself (its beats, narration, pictures, components or sources), then
 * each gallery field, and its license, credit and original.
 */
function changedOf(from: Shown, to: Shown): string[] {
  const differs = (a: unknown, b: unknown) =>
    canonicalJson(a) !== canonicalJson(b);
  const changed: string[] = [];
  if (from.content === null || from.content !== to.content) {
    changed.push("content");
  }
  for (const field of [
    "title",
    "description",
    "audience",
    "sources",
    "narration",
  ] as const) {
    if (differs(from.entry[field], to.entry[field])) {
      changed.push(field);
    }
  }
  if (
    from.license?.id !== to.license?.id ||
    from.license?.version !== to.license?.version
  ) {
    changed.push("license");
  }
  if (from.license?.credit !== to.license?.credit) {
    changed.push("credit");
  }
  if (
    differs(from.origin, to.origin) ||
    differs(from.forkedFrom, to.forkedFrom)
  ) {
    changed.push("original");
  }
  return changed;
}

/** Where a story stands after a step, and the snapshots it freed. */
interface Step {
  readonly val: PublicationVal;
  /** The change waiting on its published version; null for none. */
  readonly change: PublicationChange | null;
  /** Revisions whose snapshots nothing shows any more, for the caller to delete. */
  readonly superseded: readonly string[];
}

/** Of these revisions, those neither the story nor its change shows. */
function unused(
  revisions: readonly (string | undefined)[],
  val: PublicationVal,
  change: PublicationChange | null,
): string[] {
  return [...new Set(revisions)].filter(
    (r): r is string =>
      r !== undefined && r !== val.revision && r !== change?.revision,
  );
}

/**
 * Where a submission stands after its author submits (again), with
 * `waiting` the change already waiting on it, if any.
 *
 * - Published, and the same to the public (publicKey): only its
 *   category changes, and any change waiting is withdrawn, since the
 *   author has gone back to what the gallery shows.
 * - Published and different: the gallery keeps the version review
 *   approved, and the submission waits as its change, in review; a
 *   change submitted again unchanged keeps its place and its state.
 * - Not published, and the same to the public: only its category
 *   changes, wherever it stands, unless it was declined.
 * - Otherwise, a new submission in review, keeping its gallery id.
 *
 * The license is the one just chosen, confirmed `now`, except on
 * content published already under one: that, and its credit, were
 * granted to everyone as it was published, and stay.
 *
 * One its story could not prepare (`failed`) is never the same as
 * anything: submitted again, it is in review anew, to be prepared
 * again. A new submission or change is prepared already only where
 * the one it replaces kept a snapshot of the same content.
 */
function submitted(
  had: PublicationVal | undefined,
  waiting: PublicationChange | undefined,
  def: PublicationDef,
  galleryId: string,
  now: number,
): Step {
  if (had !== undefined && had.studioId !== def.studioId) {
    throw new Error("this story is another person's");
  }
  const { pictures, ...given } = def;
  const shown: Shown = { ...given, content: def.revision };
  const prepared =
    (had?.revision === def.revision && had.prepared) ||
    (waiting?.revision === def.revision && waiting.prepared);
  const licensed = {
    license: def.license,
    licensedAt: def.license === null ? null : now,
    picturesAt: pictures ? now : null,
  };
  if (had?.state === "published") {
    const val = { ...had, category: def.category };
    const granted = had.license !== null && had.content === def.revision;
    const asked = {
      content: def.revision,
      entry: def.entry,
      forkedFrom: def.forkedFrom,
      origin: def.origin,
      ...(granted
        ? {
            license: had.license,
            licensedAt: had.licensedAt,
            picturesAt: had.picturesAt,
          }
        : licensed),
    };
    if (samePublic(had, asked)) {
      return {
        val,
        change: null,
        superseded: unused([waiting?.revision], val, null),
      };
    }
    if (
      waiting !== undefined &&
      waiting.state !== "declined" &&
      !failed(waiting) &&
      samePublic(waiting, asked)
    ) {
      return { val, change: waiting, superseded: [] };
    }
    const change: PublicationChange = {
      ...asked,
      storyId: had.storyId,
      state: "in-review",
      submittedAt: now,
      decidedAt: null,
      reason: null,
      revision: def.revision,
      prepared,
    };
    return {
      val,
      change,
      superseded: unused([waiting?.revision], val, change),
    };
  }
  if (
    had !== undefined &&
    had.state !== "declined" &&
    !failed(had) &&
    samePublic(had, shown)
  ) {
    return {
      val: { ...had, category: def.category },
      change: null,
      superseded: [],
    };
  }
  const val: PublicationVal = {
    ...given,
    ...licensed,
    content: def.revision,
    galleryId: had?.galleryId ?? galleryId,
    state: "in-review",
    submittedAt: now,
    decidedAt: null,
    publishedAt: null,
    publishedSeq: null,
    reason: null,
    prepared,
  };
  return { val, change: null, superseded: unused([had?.revision], val, null) };
}

/** Whether its story could not prepare it: held, and never prepared. */
function failed(v: {
  readonly state: State;
  readonly prepared: boolean;
}): boolean {
  return v.state === "held" && !v.prepared;
}

/** Where a story stands once its story has kept a snapshot (prepared). */
interface Prepared {
  readonly val: PublicationVal;
  readonly change: PublicationChange | null;
  /** Whether the story or its change names the revision, so its snapshot stays. */
  readonly wanted: boolean;
  /** Whether this made one ready for review to read. */
  readonly ready: boolean;
}

/**
 * Where a story stands once its story has kept the snapshot of
 * `revision`: the submission or change that names it is prepared, if
 * it still waits in review. Undefined for a story with no submission.
 */
function prepared(
  had: PublicationVal | undefined,
  waiting: PublicationChange | undefined,
  revision: string,
): Prepared | undefined {
  if (had === undefined) {
    return undefined;
  }
  const change = waiting ?? null;
  const wanted = had.revision === revision || change?.revision === revision;
  const waits = (v: PublicationVal | PublicationChange | null) =>
    v?.revision === revision && v.state === "in-review" && !v.prepared;
  if (waits(change)) {
    return {
      val: had,
      change: { ...change!, prepared: true },
      wanted,
      ready: true,
    };
  }
  if (waits(had)) {
    return { val: { ...had, prepared: true }, change, wanted, ready: true };
  }
  return { val: had, change, wanted, ready: false };
}

/**
 * Where a story stands once its story has given up preparing
 * `revision`: the submission or change that names it, if it still
 * waits in review unprepared, is held with `reason`, written for its
 * author, who submits it again (`failed`); the gallery goes on showing
 * what it did. Undefined where nothing waits on it.
 */
function unprepared(
  had: PublicationVal | undefined,
  waiting: PublicationChange | undefined,
  revision: string,
  reason: string,
): Step | undefined {
  if (had === undefined) {
    return undefined;
  }
  const change = waiting ?? null;
  if (
    change?.revision === revision &&
    change.state === "in-review" &&
    !change.prepared
  ) {
    return {
      val: had,
      change: { ...change, state: "held", reason },
      superseded: [],
    };
  }
  if (had.revision === revision && had.state === "in-review" && !had.prepared) {
    return { val: { ...had, state: "held", reason }, change, superseded: [] };
  }
  return undefined;
}

/** The longest reason review may give, as the author reads it. */
export const REASON_LIMIT = 500;

/** The reason for holding or declining, as the author reads it; refused if missing or too long. */
function reasonFor(decision: Decision, reason: string | null): string {
  const why = reason?.trim() ?? "";
  if (why === "") {
    throw new Error(
      `to ${decision} a story, say why, for its author to read: --reason "…"`,
    );
  }
  if (why.length > REASON_LIMIT) {
    throw new Error(
      `a reason is at most ${REASON_LIMIT} characters; this one has ${why.length}`,
    );
  }
  return why;
}

/**
 * Where a submission stands after review decides: approved, it is in
 * the gallery from now, newest, at `seq` in the order of publishing;
 * held or declined, out of it, with the reason for its author, which
 * holding and declining require.
 */
function decided(
  had: PublicationVal,
  decision: Decision,
  reason: string | null,
  now: number,
  seq: () => number,
): PublicationVal {
  if (decision === "approve") {
    // Approved again while published, it keeps its place.
    const kept = had.state === "published" && had.publishedSeq !== null;
    return {
      ...had,
      state: "published",
      decidedAt: now,
      publishedAt: kept ? had.publishedAt : now,
      publishedSeq: kept ? had.publishedSeq : seq(),
      reason: null,
    };
  }
  const why = reasonFor(decision, reason);
  return {
    ...had,
    state: decision === "hold" ? "held" : "declined",
    decidedAt: now,
    publishedAt: null,
    publishedSeq: null,
    reason: why,
  };
}

/**
 * What a decision is on unless review says (`asked`): the change
 * waiting on the story while it waits, in review or held; otherwise the
 * story's own submission.
 */
function targetOf(
  waiting: PublicationChange | undefined,
  asked: Target | undefined,
): Target {
  return (
    asked ??
    (waiting !== undefined && waiting.state !== "declined" ? "change" : "story")
  );
}

/**
 * Where a story stands after review decides on it (`target`, targetOf):
 *
 * - on its change: approved, the change takes the place of the version
 *   the gallery showed, keeping its place in the gallery, and that
 *   version's snapshot is freed; held or declined, the gallery goes on
 *   showing what it did, and the author reads why;
 * - on the story itself, as `decided` says; taken out of the gallery,
 *   any change waiting on it goes with it, since the story is no longer
 *   published to change.
 */
function judged(
  had: PublicationVal,
  waiting: PublicationChange | undefined,
  target: Target,
  decision: Decision,
  reason: string | null,
  now: number,
  seq: () => number,
): Step {
  const on = target === "change" ? waiting : had;
  if (on !== undefined && !on.prepared) {
    if (on.state === "in-review") {
      throw new Error(
        "it is still being prepared for review (its snapshot is not kept yet): decide in a moment",
      );
    }
    if (decision === "approve") {
      throw new Error(
        "it could not be prepared for review, so there is nothing to approve: its author submits it again",
      );
    }
  }
  if (target === "change") {
    if (waiting === undefined) {
      throw new Error("no change to this story waits for review");
    }
    if (decision === "approve") {
      const val: PublicationVal = {
        ...had,
        revision: waiting.revision,
        content: waiting.content,
        entry: waiting.entry,
        forkedFrom: waiting.forkedFrom,
        origin: waiting.origin,
        license: waiting.license,
        licensedAt: waiting.licensedAt,
        picturesAt: waiting.picturesAt,
        submittedAt: waiting.submittedAt,
        decidedAt: now,
        reason: null,
      };
      return {
        val,
        change: null,
        superseded: unused([had.revision], val, null),
      };
    }
    const change: PublicationChange = {
      ...waiting,
      state: decision === "hold" ? "held" : "declined",
      decidedAt: now,
      reason: reasonFor(decision, reason),
    };
    return { val: had, change, superseded: [] };
  }
  const val = decided(had, decision, reason, now, seq);
  if (val.state !== "published" && waiting !== undefined) {
    return {
      val,
      change: null,
      superseded: unused([waiting.revision], val, null),
    };
  }
  return { val, change: waiting ?? null, superseded: [] };
}

export type {
  PublicationRef as Ref,
  PublicationDef as Def,
  PublicationVal as Val,
  PublicationRow as Row,
  PublicationChange as Change,
  ChangeRow,
  Shown,
  Step,
  Prepared,
};
export {
  fromRow,
  changeFromRow,
  licenseColumns,
  originColumn,
  contentDigest,
  keptForm,
  publicKey,
  samePublic,
  changedOf,
  submitted,
  failed,
  prepared,
  unprepared,
  decided,
  targetOf,
  judged,
  unused,
};
