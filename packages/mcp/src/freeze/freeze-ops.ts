/**
 * Keeping a submission's snapshot in the background, after Submit has
 * answered (freeze.ts). The story's alarm is the one runner: it takes
 * what is due, one at a time, so two tries never interleave and a
 * revision asked for twice is kept once. Each try makes the story's
 * page and poster current, checks the story still shows what was
 * submitted, and copies them, with its content and public form, under
 * the revision (publication-r2.ts), drawing either look of poster the
 * story lacks rather than keeping the revision without it; PublicDomain
 * is then told, and review may read it.
 *
 * A try that fails is tried again later, for about two hours in all
 * (RETRY_MS); a story that no longer shows what was submitted is
 * given up at once, since no later try can keep what it no longer is.
 * Given up, the submission is held with the reason, for its author to
 * submit again. Telling PublicDomain is retried until it is heard.
 */

import type { PublicStory, Session, StoryContent } from "@vizmode/core/hosted";
import {
  publicStory,
  storyContent,
  undated,
  undatedStory,
} from "@vizmode/core/hosted";
import type { StoredPage } from "../export/export-r2.ts";
import * as ExportOps from "../export/export-ops.ts";
import * as ExportR2 from "../export/export-r2.ts";
import * as PosterOps from "../poster/poster-ops.ts";
import * as PosterR2 from "../poster/poster-r2.ts";
import * as Publication from "../publication/publication.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import type * as Story from "../story/story.ts";
import type * as Freeze from "./freeze.ts";
import { CHANGED, FAILED } from "./freeze.ts";
import * as FreezeSql from "./freeze-sql.ts";

interface FreezeContextAccess {
  readonly context: Story.Context;
}

/**
 * How long after each failed try the next one is made: six more tries,
 * the last about two hours after the first. A try fails on what may
 * pass: an isolate past its memory, R2 or an RPC failing, the hourly
 * limit on exports.
 */
export const RETRY_MS: readonly number[] = [
  10_000,
  60_000,
  5 * 60_000,
  15 * 60_000,
  30 * 60_000,
  60 * 60_000,
];

/** How long after PublicDomain could not be told it is told again. */
export const TELL_RETRY_MS = 30_000;

/** What keeping a snapshot needs of its StoryDomain, each made one at a time there. */
export interface Current {
  readonly session: () => Promise<Session>;
  /** The story's page, made current (StoryDomain's export). */
  readonly page: () => Promise<StoredPage>;
  /** The story's poster, drawn if it may have changed. */
  readonly poster: () => Promise<unknown>;
}

/** Whom a kept or failed snapshot is told to: PublicDomain, unless a test says. */
export interface Told {
  /** Answers whether the submission or its change still names the revision. */
  prepared(owner: Owner, revision: string): Promise<boolean>;
  unprepared(owner: Owner, revision: string, reason: string): Promise<unknown>;
}

interface Owner {
  readonly storyId: string;
  readonly studioId: string;
}

/** PublicDomain, as the Worker reaches it. */
export function toldOf(access: FreezeContextAccess): Told {
  const pd = publicDomain(access.context.env);
  return {
    prepared: (owner, revision) => pd.prepared(owner, revision),
    unprepared: (owner, revision, reason) =>
      pd.unprepared(owner, revision, reason),
  };
}

/**
 * What a story submitted now shows, as the gallery would play it and a
 * fork copy it, and the digest of it (Publication.contentDigest), under
 * which its snapshot is kept. Read from the record as the call is made.
 */
export async function shownOf(session: Session): Promise<{
  readonly revision: string;
  readonly form: PublicStory;
  readonly content: StoryContent;
}> {
  const record = session.record;
  const form = publicStory(record);
  const content = storyContent(record, session.poster(), session.dataJson);
  return {
    revision: await Publication.contentDigest(form, content),
    form,
    content,
  };
}

/** Asks for the revision's snapshot, due now; one asked for already stays as it is. */
export function request(
  access: FreezeContextAccess,
  revision: string,
  now: number,
): void {
  const { context } = access;
  FreezeSql.insert(
    context.sql,
    { storyId: context.entity.storyId, revision },
    now,
  );
}

/** Forgets the revision's snapshot, as one nothing needs any more. */
export function drop(access: FreezeContextAccess, revision: string): void {
  const { context } = access;
  FreezeSql.delete(context.sql, {
    storyId: context.entity.storyId,
    revision,
  });
}

/** When the next snapshot is due, for the alarm; null for none. */
export function nextDue(access: FreezeContextAccess): number | null {
  const { context } = access;
  return FreezeSql.selectNextDue(context.sql, context.entity);
}

/**
 * Works through every snapshot due, one at a time, until none is: as
 * the story's alarm asks, or the maintainer's import, which waits for
 * its story's. The caller runs one drain at a time.
 */
export async function drain(
  access: FreezeContextAccess,
  current: Current,
  told: Told,
): Promise<void> {
  const { context } = access;
  while (true) {
    if (context.deleted) {
      return;
    }
    const due = FreezeSql.selectDue(context.sql, context.entity, Date.now());
    if (due === undefined) {
      return;
    }
    await step(access, due, current, told);
  }
}

/** One try at a snapshot, or at telling how it ended. */
async function step(
  access: FreezeContextAccess,
  job: Freeze.Val,
  current: Current,
  told: Told,
): Promise<void> {
  const { context } = access;
  let outcome = job.outcome;
  if (outcome === null) {
    try {
      outcome = await keep(access, job.revision, current);
    } catch (err) {
      console.error(
        `could not prepare ${job.storyId} at ${job.revision} (try ${job.attempts + 1})`,
        err,
      );
      const wait = RETRY_MS[job.attempts];
      if (wait !== undefined) {
        FreezeSql.reschedule(context.sql, job, Date.now() + wait, true);
        return;
      }
      outcome = { kind: "failed", reason: FAILED };
    }
    if (context.deleted) {
      return;
    }
    FreezeSql.setOutcome(context.sql, job, outcome, Date.now());
  }
  const owner = {
    storyId: context.entity.storyId,
    studioId: context.entity.studioId,
  };
  try {
    if (outcome.kind === "kept") {
      // Submitted again since, or withdrawn: nothing shows it any more.
      if (!(await told.prepared(owner, job.revision))) {
        await PublicationR2.deleteSnapshot(
          context.env.media,
          context.entity,
          job.revision,
        );
      }
    } else {
      await told.unprepared(owner, job.revision, outcome.reason);
    }
    FreezeSql.delete(context.sql, job);
  } catch (err) {
    console.error(`could not tell how ${job.revision} was prepared`, err);
    FreezeSql.reschedule(context.sql, job, Date.now() + TELL_RETRY_MS, false);
  }
}

/**
 * Keeps the snapshot of `revision`, if the story still shows it: its
 * page and poster made current, then copied with its content and form.
 * Kept already, as a revision submitted before is, nothing is copied
 * again, since what is kept under a digest never changes; only a look
 * of poster it was kept without is drawn.
 */
async function keep(
  access: FreezeContextAccess,
  revision: string,
  current: Current,
): Promise<Freeze.Outcome> {
  const { context } = access;
  const changed = { kind: "failed", reason: CHANGED } as const;
  const session = await current.session();
  if ((await shownOf(session)).revision !== revision) {
    return changed;
  }
  const media = context.env.media;
  const ref = context.entity;
  if (await PublicationR2.hasSnapshot(media, ref, revision)) {
    // Kept whole, but perhaps before posters were drawn light: the
    // story shows the revision, so it draws what is missing.
    const posters = await PublicationR2.postersKept(media, ref, revision);
    await drawMissing(
      session,
      media,
      ref,
      revision,
      (["dark", "light"] as const).filter((look) => !posters[look]),
    );
    return { kind: "kept" };
  }
  const page = await current.page();
  await current.poster();
  // Read together, with no await between, after both are current: the
  // page must be the story's as it shows what was submitted.
  const pageShows = ExportOps.revisionOf(session);
  const shown = shownOf(session);
  if (
    (await shown).revision !== revision ||
    (await pageShows) !== page.revision
  ) {
    return changed;
  }
  if (context.deleted) {
    throw new Error("the story was deleted");
  }
  // The page and posters first, the content and form last: a snapshot
  // whose content and form are kept is whole (hasSnapshot).
  const kept = await PublicationR2.putSnapshot(media, ref, revision, {
    page: ExportR2.pageKey(ref),
    pageRevision: page.revision,
    poster: PosterR2.posterKey(ref),
    posterLight: PosterR2.posterKey(ref, "light"),
  });
  if (kept === false) {
    return changed;
  }
  // A look of poster the story had none of is drawn now, before the
  // content makes the snapshot whole, so no revision is ever served
  // without it.
  await drawMissing(session, media, ref, revision, kept.missing);
  const { form, content } = await shown;
  // Kept as they leave their author, after the digest is taken: no
  // beat says when it was made (core's UNDATED).
  await PublicationR2.putPublicStory(media, ref, revision, undatedStory(form));
  await PublicationR2.putContent(media, ref, revision, {
    ...content,
    beats: undated(content.beats),
  });
  return { kind: "kept" };
}

/**
 * Draws each look of poster the revision lacks from the session, which
 * shows the revision, and keeps it there, saying so: a missing poster
 * is never passed over in silence.
 */
async function drawMissing(
  session: Session,
  media: R2Bucket,
  ref: Story.Ref,
  revision: string,
  missing: readonly PosterR2.Look[],
): Promise<void> {
  for (const look of missing) {
    console.error(
      `${ref.storyId} at ${revision}: no ${look} poster to keep; drawn for the submission`,
    );
    const png = await PosterOps.drawLook(session, look);
    await PublicationR2.putPoster(media, ref, revision, look, png);
  }
}

export type { FreezeContextAccess as ContextAccess };
