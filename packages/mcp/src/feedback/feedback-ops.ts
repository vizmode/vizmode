/**
 * Triage of the hosted service's feedback, as the PublicDomain runs it:
 * the index of every report (feedback-sql.ts) beside its content in R2
 * (feedback-r2.ts). The maintainer, or a scheduled task with their
 * token, lists new reports, takes one up, and clears it with a
 * disposition, through the review routes (review-api.ts).
 *
 * Each step decides and writes the report's row in one synchronous step
 * of the object, before anything awaits R2, so of two runs that reach
 * for one report at once, one takes the step and the other is refused
 * with where the report stands. Content is deleted after its row says
 * cleared: if deleting fails, the row still says so, and the next clear
 * of the report, or the backfill, deletes what was left.
 *
 * Nothing expires a report. Its content goes when it is cleared, or
 * when its person's account is deleted (forgetPerson).
 */

import { decodeKeyset, encodeKeyset, pageSize } from "../util/keyset.ts";
import type * as Public from "../public/public.ts";
import * as Feedback from "./feedback.ts";
import * as FeedbackR2 from "./feedback-r2.ts";
import * as FeedbackSql from "./feedback-sql.ts";

interface FeedbackContextAccess {
  readonly context: Public.Context;
}

/** How many reports or records a page holds unless asked. */
export const FEEDBACK_PAGE = 50;

/** The most reports or records one page holds. */
export const MAX_FEEDBACK_PAGE = 200;

/** A page's place in a list, as a route passes it on. */
export interface PageAsk {
  readonly cursor?: unknown;
  readonly limit?: unknown;
}

/** Indexes a report as it is filed; false if it was indexed already. */
export function file(
  access: FeedbackContextAccess,
  def: Feedback.Def,
): boolean {
  if (!Feedback.isReportId(def.reportId)) {
    throw new Error(`${JSON.stringify(def.reportId)} is not a report id`);
  }
  return (
    FeedbackSql.insert(access.context.sql, Feedback.filed(def)) !== undefined
  );
}

/**
 * One page of a state's reports with their content, oldest filed first:
 * the first, or the one after the page whose `next` is `cursor`
 * (util/keyset.ts), which names the last report shown. A cursor of
 * another state's list, or one that cannot be read, gives the first
 * page. Cleared reports are never listed: their content is gone.
 */
export async function reports(
  access: FeedbackContextAccess,
  state: Feedback.State,
  ask: PageAsk = {},
): Promise<Feedback.ReportPage> {
  const { sql, env } = access.context;
  const list = `feedback:${state}`;
  const at = decodeKeyset(ask.cursor, list, ["id"] as const);
  const limit = pageSize(ask.limit, FEEDBACK_PAGE, MAX_FEEDBACK_PAGE);
  const found =
    state === "cleared"
      ? []
      : FeedbackSql.listByState(sql, state, at?.[0], limit + 1);
  const page = found.slice(0, limit);
  const backfilled = FeedbackSql.selectBackfilled(sql) !== null;
  const views = await inBatches(page, async (row) =>
    viewOf(row, await FeedbackR2.getFeedback(env.media, row)),
  );
  const last = page.at(-1);
  return {
    reports: views.filter((v) => v.report !== null),
    next:
      found.length > limit && last !== undefined
        ? encodeKeyset(list, [last.reportId])
        : null,
    backfilled,
  };
}

/** One report, whatever its state, with its content while it is kept. */
export async function report(
  access: FeedbackContextAccess,
  ref: Feedback.Ref,
): Promise<Feedback.View | null> {
  const row = FeedbackSql.select(access.context.sql, ref);
  if (row === undefined) {
    return null;
  }
  const content =
    row.state === "cleared"
      ? null
      : await FeedbackR2.getFeedback(access.context.env.media, row);
  return viewOf(row, content);
}

/** Takes a new report up. Of two runs at once, exactly one does. */
export function acknowledge(
  access: FeedbackContextAccess,
  ref: Feedback.Ref,
  now: number = Date.now(),
): Feedback.Outcome {
  const { sql, storage } = access.context;
  return storage.transactionSync(() =>
    step(sql, ref, (row) => Feedback.acknowledged(row, now)),
  );
}

/**
 * Records a report's disposition (feedback.ts's `cleared` has the
 * rules), then deletes its content if it is cleared. Asked of a report
 * cleared already, it is refused, and deletes any content a clear that
 * stopped short left.
 */
export async function clear(
  access: FeedbackContextAccess,
  ref: Feedback.Ref,
  how: Feedback.Disposition,
  resolve: boolean,
  now: number = Date.now(),
): Promise<Feedback.Outcome> {
  const { sql, storage, env } = access.context;
  const outcome = storage.transactionSync(() =>
    step(sql, ref, (row) => Feedback.cleared(row, how, resolve, now)),
  );
  if (outcome.state === "cleared") {
    await FeedbackR2.deleteReport(env.media, ref);
  }
  return outcome;
}

/**
 * One page of the reports disposed of, never with any of a message:
 * each cleared report's record, and each escalation still open, the
 * newest report first, after the page whose `next` is `cursor`.
 */
export function dispositions(
  access: FeedbackContextAccess,
  ask: PageAsk = {},
): Feedback.DispositionPage {
  const list = "feedback:dispositions";
  const at = decodeKeyset(ask.cursor, list, ["id"] as const);
  const limit = pageSize(ask.limit, FEEDBACK_PAGE, MAX_FEEDBACK_PAGE);
  const found = FeedbackSql.listDisposed(
    access.context.sql,
    at?.[0],
    limit + 1,
  );
  const page = found.slice(0, limit);
  const last = page.at(-1);
  return {
    records: page.map(
      (row) => Feedback.recordOf(row) as Feedback.DispositionRecord,
    ),
    next:
      found.length > limit && last !== undefined
        ? encodeKeyset(list, [last.reportId])
        : null,
  };
}

/**
 * Clears every report of a person whose account is being deleted, as
 * `deleted`: each keeps a record that names neither its words nor whose
 * it was, so a run that took one up is told it is gone rather than that
 * there never was such a report. Records cleared before already name no
 * one. Answers how many were cleared; the caller deletes their content
 * (FeedbackR2.deleteFeedbackOf).
 */
export function forgetPerson(
  access: FeedbackContextAccess,
  personId: string,
  now: number = Date.now(),
): number {
  const { sql, storage } = access.context;
  return storage.transactionSync(() => {
    const kept = FeedbackSql.selectKeptOf(sql, personId);
    for (const row of kept) {
      FeedbackSql.update(
        sql,
        Feedback.forgotten(row, now, "deleted", { issue: null, reason: null }),
      );
    }
    return kept.length;
  });
}

/** How many objects one call of the backfill reads, well under a Worker's subrequests. */
export const BACKFILL_PAGE = 100;

/**
 * One page of the backfill, which makes the index hold what R2 does: a
 * report it lacks is indexed as new, by the person its metadata (or,
 * from before that, its content) names; a record triage wrote to R2
 * before the index moves its report on, never back, and is deleted once
 * the index holds what it says; and content a cleared report left is
 * deleted. Run again, it changes nothing more,
 * so it is safe to run at any time, as often as wanted. Once the last
 * page is done the index says it is backfilled.
 */
export async function backfill(
  access: FeedbackContextAccess,
  at: Feedback.BackfillStep,
  now: number = Date.now(),
): Promise<Feedback.Backfilled> {
  const { sql, env } = access.context;
  const media = env.media;
  let indexed = 0;
  let applied = 0;
  let deleted = 0;
  let forgotten = 0;
  const prefix =
    at.phase === "reports" ? Feedback.PREFIX : Feedback.TRIAGE_PREFIX;
  const page = await FeedbackR2.listPage(
    media,
    prefix,
    at.cursor,
    BACKFILL_PAGE,
  );
  for (const o of page.objects) {
    if (at.phase === "reports") {
      const reportId = Feedback.reportId(o.key);
      if (reportId === undefined) {
        continue;
      }
      const row = FeedbackSql.select(sql, { reportId });
      if (row?.state === "cleared") {
        await FeedbackR2.deleteReport(media, row);
        deleted++;
        continue;
      }
      if (row !== undefined) {
        continue;
      }
      const personId = (await FeedbackR2.personOf(media, o)) ?? null;
      if (
        FeedbackSql.insert(
          sql,
          Feedback.filed({
            reportId,
            personId,
            filedAt: Feedback.filedAtOf(reportId),
          }),
        ) !== undefined
      ) {
        indexed++;
      }
      continue;
    }
    const named = Feedback.triageKeyOf(o.key);
    if (named === undefined) {
      continue;
    }
    const record = await FeedbackR2.readJson(media, o.key);
    const ref = { reportId: named.id };
    // Read and written with nothing between, as every step is.
    const moved = access.context.storage.transactionSync(() => {
      const row =
        FeedbackSql.select(sql, ref) ??
        // A report cleared before the index: its record only.
        (named.state === "cleared"
          ? Feedback.filed({
              reportId: named.id,
              personId: null,
              filedAt: Feedback.filedAtOf(named.id),
            })
          : undefined);
      if (row === undefined) {
        return undefined;
      }
      const next = Feedback.fromLegacy(row, named.state, record);
      if (next === undefined) {
        return undefined;
      }
      FeedbackSql.insert(sql, row);
      return FeedbackSql.update(sql, next);
    });
    if (moved !== undefined) {
      applied++;
      if (moved.state === "cleared") {
        await FeedbackR2.deleteReport(media, ref);
      }
    }
    // Spent once the index holds it: what a record says, the index now
    // keeps, and keeps as account deletion and clearing require.
    const held = FeedbackSql.select(sql, ref);
    if (held !== undefined && Feedback.holdsLegacy(held, named.state)) {
      await media.delete(o.key);
      forgotten++;
    }
  }
  const next: Feedback.BackfillStep | null =
    page.cursor !== undefined
      ? { phase: at.phase, cursor: page.cursor }
      : at.phase === "reports"
        ? { phase: "records" }
        : null;
  if (next === null) {
    FeedbackSql.insertBackfilled(sql, now);
  }
  return { indexed, applied, deleted, forgotten, next };
}

/**
 * Takes one step on a report's row: refused, with where it stands, if
 * there is no such report or the step does not go from its state.
 */
function step(
  sql: SqlStorage,
  ref: Feedback.Ref,
  take: (row: Feedback.Indexed) => Feedback.Step,
): Feedback.Outcome {
  const id = ref.reportId;
  const row = FeedbackSql.select(sql, ref);
  if (row === undefined) {
    return { ok: false, id, error: "there is no such report" };
  }
  const taken = take(row);
  if (!taken.ok) {
    const record = Feedback.recordOf(row);
    return {
      ok: false,
      id,
      state: row.state,
      error: taken.error,
      ...(record === null ? {} : { record }),
    };
  }
  const now = FeedbackSql.update(sql, taken.row);
  return { ok: true, id, state: now.state, record: Feedback.recordOf(now)! };
}

function viewOf(
  row: Feedback.Indexed,
  report: Feedback.Val | null,
): Feedback.View {
  return {
    id: row.reportId,
    state: row.state,
    filedAt: new Date(row.filedAt).toISOString(),
    report,
    record: Feedback.recordOf(row),
  };
}

/** How many reads of R2 go out at once. */
const AT_ONCE = 8;

async function inBatches<T, R>(
  items: readonly T[],
  each: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += AT_ONCE) {
    out.push(...(await Promise.all(items.slice(i, i + AT_ONCE).map(each))));
  }
  return out;
}

export type { FeedbackContextAccess as ContextAccess };
