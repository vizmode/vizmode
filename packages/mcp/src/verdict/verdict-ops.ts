/**
 * The review agent's side of the PublicDomain: which submissions wait
 * for it, starting their Workflows, the gates before it spends, and
 * recording a verdict and applying its decision in one step with the
 * submission it decides, only if that is still the revision in review.
 *
 * Code decides (reviewer.ts's `decide`), and the mode says how much of
 * the decision applies: none in shadow, holds and declines in assist,
 * all of it in auto. The maintainer's own decisions are recorded here
 * too, beside the agent's, as the calibration set.
 */

import * as RankSql from "../rank/rank-sql.ts";
import type * as Public from "../public/public.ts";
import type * as Publication from "../publication/publication.ts";
import * as PublicationOps from "../publication/publication-ops.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import * as SeriesPage from "../series-page/series-page.ts";
import * as SeriesPageOps from "../series-page/series-page-ops.ts";
import type {
  AutomaticHold,
  Decision,
  FailureKind,
  ReviewOutcome,
  ReviewUsage,
} from "../reviewer/reviewer.ts";
import {
  DEFAULT_CEILING_MICROS,
  DEFAULT_MODE,
  NO_USAGE,
  PROMPT_VERSION,
  applied,
  costMicros,
  decide,
  isPricedModel,
  worstCaseMicros,
} from "../reviewer/reviewer.ts";
import { STANDARDS_VERSION } from "@vizmode/core/standards";
import type * as Verdict from "./verdict.ts";
import {
  budgetDayOf,
  instanceIdOf,
  monthOf,
  nextBudgetDay,
} from "./verdict.ts";
import * as VerdictSql from "./verdict-sql.ts";

interface VerdictContextAccess {
  readonly context: Public.Context;
}

/** The mode and ceiling, the defaults before the maintainer sets them. */
export function settings(access: VerdictContextAccess): Verdict.Settings {
  const set = VerdictSql.selectSettings(access.context.sql);
  return {
    mode: set.mode ?? DEFAULT_MODE,
    ceilingMicros: set.ceilingMicros ?? DEFAULT_CEILING_MICROS,
  };
}

export function setSettings(
  access: VerdictContextAccess,
  change: Partial<Verdict.Settings>,
  now: number,
): Verdict.Settings {
  const next = { ...settings(access), ...change };
  VerdictSql.putSettings(access.context.sql, next, now);
  return next;
}

/**
 * Notes that a submission waits for the agent, if it is in review,
 * prepared (its snapshot kept), and the agent runs: answers whether
 * the sweep has work.
 */
export function request(
  access: VerdictContextAccess,
  standing: PublicationOps.Standing,
  studioId: string,
  now: number,
): boolean {
  if (settings(access).mode === "off") {
    return false;
  }
  const { sql } = access.context;
  const sub = PublicationOps.submission(access, standing.galleryId);
  if (sub?.state !== "in-review" || !sub.prepared) {
    return false;
  }
  const instanceId = instanceIdOf(sub.galleryId, sub.revision);
  const had = VerdictSql.selectTask(sql, sub.storyId);
  if (had?.instanceId === instanceId) {
    return had.startedAt === null;
  }
  VerdictSql.putTask(sql, {
    storyId: sub.storyId,
    galleryId: sub.galleryId,
    studioId,
    target: sub.target,
    revision: sub.revision,
    instanceId,
    rerun: false,
    requestedAt: now,
    startedAt: null,
  });
  return true;
}

/**
 * Notes that a series' words wait for the agent, if they are in review
 * and the agent runs: its change while one waits, else its own. A
 * series' task is keyed by its page's id where a story's is by its
 * story's, which never look alike (a page id is 22 characters of
 * base64url; a story's name begins with its date).
 */
export function requestSeries(
  access: VerdictContextAccess,
  sub: SeriesPage.SubmissionVal,
  now: number,
): boolean {
  if (settings(access).mode === "off") {
    return false;
  }
  const waiting = SeriesPage.waitingOf(sub);
  if (waiting.state !== "in-review") {
    return false;
  }
  const { sql } = access.context;
  const instanceId = instanceIdOf(sub.pageId, waiting.revision);
  const had = VerdictSql.selectTask(sql, sub.pageId);
  if (had?.instanceId === instanceId) {
    return had.startedAt === null;
  }
  VerdictSql.putTask(
    sql,
    seriesTask(sub, waiting.revision, instanceId, false, now),
  );
  return true;
}

function seriesTask(
  sub: SeriesPage.SubmissionVal,
  revision: string,
  instanceId: string,
  rerun: boolean,
  now: number,
): Verdict.Task {
  return {
    storyId: sub.pageId,
    galleryId: sub.pageId,
    studioId: sub.studioId,
    target: "series",
    revision,
    instanceId,
    rerun,
    requestedAt: now,
    startedAt: null,
  };
}

/** Asks the agent again about what review would decide on now. */
export function rerun(
  access: VerdictContextAccess,
  galleryId: string,
  instanceId: string,
  now: number,
): Verdict.Task | null {
  const sub = PublicationOps.submission(access, galleryId);
  if (sub === null) {
    const series = SeriesPageOps.submission(access, galleryId);
    if (series === undefined) {
      return null;
    }
    const task = seriesTask(
      series,
      SeriesPage.waitingOf(series).revision,
      instanceId,
      true,
      now,
    );
    VerdictSql.putTask(access.context.sql, task);
    return task;
  }
  const task: Verdict.Task = {
    storyId: sub.storyId,
    galleryId,
    studioId: sub.author,
    target: sub.target,
    revision: sub.revision,
    instanceId,
    rerun: true,
    requestedAt: now,
    startedAt: null,
  };
  VerdictSql.putTask(access.context.sql, task);
  return task;
}

/**
 * Ends a review that found its submission no longer in review at its
 * revision (withdrawn, decided or replaced): its task, if still that
 * review's, stops counting as begun (`room`).
 */
export function ended(
  access: VerdictContextAccess,
  storyId: string,
  instanceId: string,
): void {
  VerdictSql.deleteTask(access.context.sql, storyId, instanceId);
}

/** The tasks the sweep would start now. */
export function waiting(
  access: VerdictContextAccess,
  limit: number,
): Verdict.Task[] {
  return VerdictSql.selectWaiting(access.context.sql, limit);
}

export function started(
  access: VerdictContextAccess,
  instanceIds: readonly string[],
  now: number,
): void {
  for (const id of instanceIds) {
    VerdictSql.markStarted(access.context.sql, id, now);
  }
}

/** What the Workflow reads of a submission still in review. */
export interface Begun {
  readonly storyId: string;
  readonly studioId: string;
  readonly galleryId: string;
  readonly target: Publication.Target;
  readonly revision: string;
  readonly title: string;
  readonly description: string;
  readonly category: string;
  readonly audience: Publication.Entry["audience"];
  readonly sources: Publication.Entry["sources"];
  readonly credit: string | null;
  readonly license: string | null;
  readonly forkedFrom: {
    readonly title: string | null;
    readonly license: string | null;
    readonly credit: string | null;
  } | null;
  /**
   * For a series, the titles of its published stories, in order, for
   * context: each was reviewed as itself, and only the series' own words
   * are judged.
   */
  readonly stories?: readonly string[];
}

/**
 * A series' words, if they still wait in review at the revision a task
 * names (or are held there and asked about again); null otherwise.
 */
function beginSeries(
  access: VerdictContextAccess,
  p: Verdict.TaskParams,
): Begun | null {
  const sub = SeriesPageOps.submission(access, p.galleryId);
  if (sub === undefined) {
    return null;
  }
  const waiting = SeriesPage.waitingOf(sub);
  if (
    (waiting.state !== "in-review" && !(p.rerun && waiting.state === "held")) ||
    waiting.revision !== p.revision
  ) {
    return null;
  }
  const page = SeriesPageOps.pageOf(access, sub.pageId);
  const seen =
    page === undefined ? undefined : SeriesPageOps.seen(access, page);
  const published = (seen?.members ?? []).filter((m) => m.galleryId !== null);
  const titles = PublicationSql.selectByStories(
    access.context.sql,
    published.map((m) => m.storyId),
  );
  const titleOf = new Map(titles.map((v) => [v.storyId, v.entry.title]));
  return {
    storyId: sub.pageId,
    studioId: sub.studioId,
    galleryId: sub.pageId,
    target: "series",
    revision: waiting.revision,
    title: waiting.entry.title,
    description: waiting.entry.description,
    category: page?.live?.category ?? "",
    audience: "general",
    sources: [],
    credit: null,
    license: null,
    forkedFrom: null,
    stories: published.flatMap((m) => {
      const title = titleOf.get(m.storyId);
      return title === undefined ? [] : [title];
    }),
  };
}

/**
 * The submission a task names, if it is still in review at that
 * revision, or held there and asked about again by the maintainer (a
 * held story waits for a person, and a rerun is that person asking the
 * agent); null once it was otherwise decided, withdrawn or changed.
 */
export function begin(
  access: VerdictContextAccess,
  p: Verdict.TaskParams,
): Begun | null {
  if (p.target === "series") {
    return beginSeries(access, p);
  }
  const sub = PublicationOps.submission(access, p.galleryId, p.target);
  if (
    (sub?.state !== "in-review" && !(p.rerun && sub?.state === "held")) ||
    sub === null ||
    !sub.prepared ||
    sub.revision !== p.revision ||
    sub.target !== p.target
  ) {
    return null;
  }
  const { sql } = access.context;
  const shown: Publication.Shown | undefined =
    p.target === "change"
      ? PublicationSql.selectChange(sql, { storyId: sub.storyId })
      : PublicationSql.select(sql, { storyId: sub.storyId });
  const origin = shown?.origin ?? null;
  return {
    storyId: sub.storyId,
    studioId: sub.author,
    galleryId: sub.galleryId,
    target: sub.target,
    revision: sub.revision,
    title: sub.entry.title,
    description: sub.entry.description,
    category: sub.category,
    audience: sub.entry.audience,
    sources: sub.entry.sources,
    credit: sub.license?.credit ?? null,
    license: sub.license?.id ?? null,
    forkedFrom:
      origin === null
        ? null
        : {
            title: origin.title,
            license: origin.license?.id ?? null,
            credit: origin.license?.credit ?? null,
          },
  };
}

/** The verdict the model gave for exactly this input, to reuse. */
export function reusable(
  access: VerdictContextAccess,
  digest: string,
): ReviewOutcome | null {
  const found = VerdictSql.selectByDigest(access.context.sql, digest);
  const verdict = found?.verdict ?? null;
  const model = found?.model ?? null;
  if (verdict === null || model === null) {
    return null;
  }
  return {
    ok: true,
    verdict,
    usage: NO_USAGE,
    model,
  };
}

/**
 * Whether the agent may spend on a review now, and what it reserved.
 * Past the person's daily cap, when their next day begins: the review
 * waits for it, rather than be held for a quota.
 */
export type Gate =
  | { readonly go: true; readonly reservedMicros: number }
  | {
      readonly go: false;
      readonly why: "daily-cap";
      /** When the person's next day begins. */
      readonly retryAt: number;
      /**
       * When the gate was asked, on the clock that counts the days;
       * absent from a gate a review kept before this was recorded.
       */
      readonly at?: number;
    }
  | { readonly go: false; readonly why: "off" | "ceiling" | "unpriced" };

/**
 * The gates before the agent spends, in one step: the mode, the
 * person's daily cap (not for a maintainer's rerun), and the monthly
 * ceiling, which reserves the worst case a review could cost.
 */
export function gate(
  access: VerdictContextAccess,
  ask: {
    readonly studioId: string;
    readonly model: string;
    readonly rerun: boolean;
    /** Agent reviews one person may have in a day (reviewer-env.ts). */
    readonly dailyCap: number;
    /** The tests' shorter day (reviewer-env.ts's budgetDayMsOf). */
    readonly dayMs?: number;
  },
  now: number,
): Gate {
  const { sql } = access.context;
  const set = settings(access);
  if (set.mode === "off") {
    return { go: false, why: "off" };
  }
  if (!isPricedModel(ask.model)) {
    return { go: false, why: "unpriced" };
  }
  const day = budgetDayOf(now, ask.dayMs);
  if (
    !ask.rerun &&
    VerdictSql.selectDaily(sql, ask.studioId, day) >= ask.dailyCap
  ) {
    return {
      go: false,
      why: "daily-cap",
      retryAt: nextBudgetDay(now, ask.dayMs),
      at: now,
    };
  }
  const spend = VerdictSql.selectSpend(sql, monthOf(now));
  const worst = worstCaseMicros(ask.model);
  if (spend.reservedMicros + spend.spentMicros + worst > set.ceilingMicros) {
    return { go: false, why: "ceiling" };
  }
  VerdictSql.putSpend(sql, {
    ...spend,
    reservedMicros: spend.reservedMicros + worst,
  });
  if (!ask.rerun) {
    VerdictSql.countDaily(sql, ask.studioId, day);
  }
  return { go: true, reservedMicros: worst };
}

/**
 * How long a series' stories waiting their turn wait before asking
 * again, while reviews of the person's are still under way: those
 * count as begun until they end (`room`), so room may come before the
 * day turns.
 */
export const ROOM_RECHECK_MS = 5 * 60_000;

/** How many more of a person's submissions the agent may review today. */
export interface Room {
  /** Null where the agent has no daily limit: it is not running. */
  readonly room: number | null;
  /** When to ask again while there is none; null while there is. */
  readonly retryAt: number | null;
  /** The daily limit itself, as the owner is told; null with no limit. */
  readonly perDay: number | null;
}

/**
 * How many more submissions of `studioId`'s the agent may review today
 * without one waiting at the gate for the next day (`gate`), for a
 * series' stories submitted together (series-queue/): the cap, less the
 * reviews counted today, less those begun and not yet ended, which
 * count once they reach the gate (every task but a maintainer's rerun,
 * and each submission still being prepared, which becomes a task). A
 * review between its gate and its end is counted twice, which only
 * ever asks a story to wait a little longer, never holds one. A review
 * waiting at the gate for the person's next day keeps its task, so it
 * is begun, and counted, once: it takes one of that day's reviews. Null
 * where the agent doesn't run (no key, or mode off): the maintainer
 * reviews, and nothing need wait.
 */
export function room(
  access: VerdictContextAccess,
  ask: {
    readonly studioId: string;
    readonly running: boolean;
    readonly dailyCap: number;
    readonly dayMs?: number;
  },
  now: number,
): Room {
  if (!ask.running || settings(access).mode === "off") {
    return { room: null, retryAt: null, perDay: null };
  }
  const { sql } = access.context;
  const counted = VerdictSql.selectDaily(
    sql,
    ask.studioId,
    budgetDayOf(now, ask.dayMs),
  );
  const begun =
    VerdictSql.countTasksOf(sql, ask.studioId) +
    PublicationSql.countPreparing(sql, ask.studioId);
  const left = Math.max(0, ask.dailyCap - counted - begun);
  const turns = nextBudgetDay(now, ask.dayMs);
  return {
    room: left,
    retryAt:
      left > 0
        ? null
        : begun > 0
          ? Math.min(now + ROOM_RECHECK_MS, turns)
          : turns,
    perDay: ask.dailyCap,
  };
}

/** How a review ended, for the step that records it. */
export interface Settle {
  readonly params: Verdict.TaskParams;
  readonly instanceId: string;
  /** The author's studio; null when the review failed before reading it. */
  readonly studioId: string | null;
  readonly digest: string | null;
  readonly model: string;
  /** What asking came to; null when it never asked. */
  readonly outcome: ReviewOutcome | null;
  /** Why it never asked, or why it failed after: a hold either way. */
  readonly failure: {
    readonly kind: FailureKind;
    readonly error: string;
  } | null;
  readonly holds: readonly AutomaticHold[];
  /** What the gate reserved, released now that the cost is known. */
  readonly reservedMicros: number;
  /** Reused from an earlier verdict: nothing was spent. */
  readonly reused: boolean;
  readonly pictures: number;
}

/** What the record step came to. */
export interface Settled {
  /** Null when the story is gone: nothing is kept of it. */
  readonly verdict: Verdict.Val | null;
  /** Snapshots a decision freed, for the caller to delete from R2. */
  readonly superseded: readonly string[];
}

/**
 * Records a review's verdict, settles what it spent, and applies its
 * decision as the mode allows, only if the submission is still in
 * review at the revision reviewed: one synchronous step, so a decision
 * by the maintainer or a new submission can't come between.
 */
export function settle(
  access: VerdictContextAccess,
  s: Settle,
  now: number,
): Settled {
  const { sql } = access.context;
  const set = settings(access);
  const outcome: ReviewOutcome | null =
    s.outcome ??
    (s.failure === null
      ? null
      : {
          ok: false,
          kind: s.failure.kind,
          error: s.failure.error,
          usage: NO_USAGE,
          model: s.model,
        });
  const decided = decide(outcome, s.holds);
  const usage: ReviewUsage =
    s.reused || outcome === null ? NO_USAGE : outcome.usage;
  const cost = isPricedModel(s.model) ? costMicros(s.model, usage) : 0;
  const month = VerdictSql.selectSpend(sql, monthOf(now));
  VerdictSql.putSpend(sql, {
    ...month,
    reservedMicros: Math.max(0, month.reservedMicros - s.reservedMicros),
    spentMicros: month.spentMicros + cost,
    reviews: month.reviews + (s.reused || cost === 0 ? 0 : 1),
  });
  const act = applied(decided.decision, set.mode);
  /** The verdict as recorded, for whose studio, applied or not. */
  const record = (studioId: string, didApply: boolean) =>
    VerdictSql.insert(
      sql,
      {
        galleryId: s.params.galleryId,
        storyId: s.params.storyId,
        studioId: s.studioId ?? studioId,
        target: s.params.target,
        revision: s.params.revision,
        digest: s.digest,
        source: "agent",
        mode: set.mode,
        model: s.model,
        standardsVersion: STANDARDS_VERSION,
        promptVersion: PROMPT_VERSION,
        verdict: outcome?.ok === true ? outcome.verdict : null,
        decision: decided.decision,
        applied: didApply,
        reason: decided.reason,
        holds: s.holds,
        failure: outcome?.ok === false ? outcome.kind : null,
        error:
          outcome?.ok === false
            ? outcome.error +
              (outcome.refusal === undefined || outcome.refusal === null
                ? ""
                : ` (${outcome.refusal})`)
            : null,
        usage,
        costMicros: cost,
        pictures: s.pictures,
      },
      now,
    );
  if (s.params.target === "series") {
    // A series' words, decided as the mode allows, only if they still
    // wait at the revision reviewed.
    const series = SeriesPageOps.submission(access, s.params.galleryId);
    if (series === undefined) {
      VerdictSql.deleteTask(sql, s.params.storyId, s.instanceId);
      return { verdict: null, superseded: [] };
    }
    const waiting = SeriesPage.waitingOf(series);
    const stillSeries =
      (waiting.state === "in-review" ||
        (s.params.rerun && waiting.state === "held")) &&
      waiting.revision === s.params.revision;
    let appliedSeries = false;
    if (act !== null && stillSeries) {
      const result = SeriesPageOps.decide(
        access,
        s.params.galleryId,
        act,
        decided.reason,
        false,
        now,
      );
      if (result.ok) {
        appliedSeries = true;
        RankSql.markChanged(sql, "members");
      }
    }
    const verdict = record(series.studioId, appliedSeries);
    VerdictSql.deleteTask(sql, s.params.storyId, s.instanceId);
    return { verdict, superseded: [] };
  }
  const sub = PublicationOps.submission(
    access,
    s.params.galleryId,
    s.params.target,
  );
  const still =
    (sub?.state === "in-review" || (s.params.rerun && sub?.state === "held")) &&
    sub.revision === s.params.revision &&
    sub.target === s.params.target;
  if (sub === null) {
    VerdictSql.deleteTask(sql, s.params.storyId, s.instanceId);
    return { verdict: null, superseded: [] };
  }
  let superseded: readonly string[] = [];
  let didApply = false;
  if (act !== null && still) {
    const result = PublicationOps.decide(
      access,
      s.params.galleryId,
      act,
      decided.reason,
      s.params.target,
    );
    if (result.ok) {
      didApply = true;
      superseded = result.superseded;
      if (result.submission.state === "published") {
        RankSql.markChanged(sql, "members");
      }
    }
  }
  const verdict = record(sub.author, didApply);
  VerdictSql.deleteTask(sql, s.params.storyId, s.instanceId);
  return { verdict, superseded };
}

/**
 * Records the maintainer's decision on a series beside the agent's
 * verdicts, on what it was decided on (`had`, before the decision), and
 * ends any review still waiting on it.
 */
export function recordMaintainerSeries(
  access: VerdictContextAccess,
  had: SeriesPage.SubmissionVal,
  own: boolean,
  decision: Decision,
  after: SeriesPage.SubmissionVal,
  now: number,
): void {
  const { sql } = access.context;
  const revision = SeriesPage.onChange(had, own)
    ? had.change!.revision
    : had.revision;
  VerdictSql.insert(
    sql,
    {
      galleryId: had.pageId,
      storyId: had.pageId,
      studioId: had.studioId,
      target: "series",
      revision,
      digest: null,
      source: "maintainer",
      mode: null,
      model: null,
      standardsVersion: STANDARDS_VERSION,
      promptVersion: null,
      verdict: null,
      decision,
      applied: true,
      reason:
        decision === "approve"
          ? null
          : ((SeriesPage.onChange(had, own)
              ? after.change?.reason
              : after.reason) ?? null),
      holds: [],
      failure: null,
      error: null,
      usage: NO_USAGE,
      costMicros: 0,
      pictures: 0,
    },
    now,
  );
  const task = VerdictSql.selectTask(sql, had.pageId);
  if (task?.startedAt === null) {
    VerdictSql.deleteTask(sql, had.pageId, task.instanceId);
  }
}

/**
 * Records the maintainer's decision beside the agent's verdicts, and
 * ends any review still waiting on what they decided.
 */
export function recordMaintainer(
  access: VerdictContextAccess,
  sub: PublicationOps.Submission,
  decision: Decision,
  reason: string | null,
  now: number,
  withdrawn = false,
): void {
  const { sql } = access.context;
  VerdictSql.insert(
    sql,
    {
      galleryId: sub.galleryId,
      storyId: sub.storyId,
      studioId: sub.author,
      target: sub.target,
      revision: sub.revision,
      digest: null,
      source: "maintainer",
      mode: null,
      model: null,
      standardsVersion: STANDARDS_VERSION,
      promptVersion: null,
      verdict: null,
      decision,
      applied: true,
      reason,
      holds: [],
      failure: null,
      error: null,
      usage: NO_USAGE,
      costMicros: 0,
      pictures: 0,
      withdrawn: withdrawn && decision === "decline",
    },
    now,
  );
  const task = VerdictSql.selectTask(sql, sub.storyId);
  if (task?.startedAt === null) {
    VerdictSql.deleteTask(sql, sub.storyId, task.instanceId);
  }
}

/** A submission's verdicts, newest first. */
export function verdicts(
  access: VerdictContextAccess,
  galleryId: string,
): Verdict.Val[] {
  return VerdictSql.selectByGallery(access.context.sql, galleryId, 50);
}

/** The latest agent verdict of each, for `review list`. */
export function latest(
  access: VerdictContextAccess,
  galleryIds: readonly string[],
): Verdict.Val[] {
  return VerdictSql.selectLatestAgent(access.context.sql, galleryIds);
}

export function urgent(access: VerdictContextAccess): Verdict.Val[] {
  return VerdictSql.selectUrgent(access.context.sql, 50);
}

/** How the agent stands: its settings, this month's spend, and agreement. */
export interface AgentStatus extends Verdict.Settings {
  readonly spend: Verdict.Spend;
  readonly waiting: number;
  /** Of the maintainer's decisions since `since`, on what the agent judged first. */
  readonly agreement: {
    readonly compared: number;
    readonly agreed: number;
    /** The agent would have approved what the maintainer held or declined. */
    readonly falseApprovals: number;
    /** The agent would have held or declined what the maintainer approved. */
    readonly falseHolds: number;
  };
}

/** How far back agreement is counted. */
const AGREEMENT_SPAN_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * The maintainer's decision set beside the agent's latest verdict on
 * the same revision: one where they differ, or both, for agreement.
 */
export interface Disagreement {
  readonly galleryId: string;
  readonly target: Verdict.Val["target"];
  readonly revision: string;
  /** "approval": the agent approved what the maintainer held or declined; "hold": the reverse. */
  readonly kind: "approval" | "hold" | "other";
  readonly agent: Decision;
  readonly maintainer: Decision;
  readonly reason: string | null;
  readonly decidedAt: number;
}

/**
 * Each maintainer's decision of the last 90 days on a revision the
 * agent judged before it, paired with that verdict. A decline marked
 * withdrawn judged nothing of the content, so it is left out.
 */
function pairsOf(
  access: VerdictContextAccess,
  now: number,
): { readonly agent: Verdict.Val; readonly maintainer: Verdict.Val }[] {
  const all = VerdictSql.selectSince(
    access.context.sql,
    now - AGREEMENT_SPAN_MS,
  );
  const agent = new Map<string, Verdict.Val>();
  const pairs: { agent: Verdict.Val; maintainer: Verdict.Val }[] = [];
  for (const v of all) {
    const key = `${v.galleryId} ${v.revision}`;
    if (v.source === "agent") {
      agent.set(key, v);
      continue;
    }
    const a = agent.get(key);
    if (a !== undefined && !v.withdrawn) {
      pairs.push({ agent: a, maintainer: v });
    }
  }
  return pairs;
}

/** The decisions where the maintainer and the agent differed, newest first. */
export function disagreements(
  access: VerdictContextAccess,
  now: number,
): Disagreement[] {
  return pairsOf(access, now)
    .filter((p) => p.agent.decision !== p.maintainer.decision)
    .map(({ agent: a, maintainer: m }): Disagreement => ({
      galleryId: m.galleryId,
      target: m.target,
      revision: m.revision,
      kind:
        a.decision === "approve"
          ? "approval"
          : m.decision === "approve"
            ? "hold"
            : "other",
      agent: a.decision,
      maintainer: m.decision,
      reason: m.reason,
      decidedAt: m.decidedAt,
    }))
    .reverse();
}

/**
 * Marks the maintainer's declines of these submissions as withdrawn,
 * judging nothing of their content, as a duplicate's taken out for its
 * replacement; answers how many were marked.
 */
export function markWithdrawn(
  access: VerdictContextAccess,
  galleryIds: readonly string[],
): number {
  return VerdictSql.markWithdrawn(access.context.sql, galleryIds);
}

/** The agent's standing, its agreement counted over the last 90 days. */
export function status(access: VerdictContextAccess, now: number): AgentStatus {
  const { sql } = access.context;
  let compared = 0;
  let agreed = 0;
  let falseApprovals = 0;
  let falseHolds = 0;
  for (const { agent: a, maintainer: v } of pairsOf(access, now)) {
    compared++;
    if (a.decision === v.decision) {
      agreed++;
    } else if (a.decision === "approve") {
      falseApprovals++;
    } else if (v.decision === "approve") {
      falseHolds++;
    }
  }
  return {
    ...settings(access),
    spend: VerdictSql.selectSpend(sql, monthOf(now)),
    waiting: VerdictSql.selectWaiting(sql, 1000).length,
    agreement: { compared, agreed, falseApprovals, falseHolds },
  };
}

export type { VerdictContextAccess as ContextAccess };
