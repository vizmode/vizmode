/**
 * The review agent's records in the PublicDomain (migrations/verdict):
 * each verdict on a submission, the agent's and the maintainer's; the
 * submissions waiting for the agent; and what it spent.
 */

import type * as Publication from "../publication/publication.ts";
import type {
  AutomaticHold,
  Decision,
  FailureKind,
  Mode,
  ReviewUsage,
  Verdict,
} from "../reviewer/reviewer.ts";

export type Source = "agent" | "maintainer";

interface VerdictRef {
  readonly verdictId: number;
}

/** A verdict as recorded: what was reviewed, by whom, and what came of it. */
interface VerdictDef {
  readonly galleryId: string;
  readonly storyId: string;
  readonly studioId: string;
  readonly target: Publication.Target;
  readonly revision: string;
  readonly digest: string | null;
  readonly source: Source;
  /** The agent's mode as it decided; null for the maintainer's. */
  readonly mode: Mode | null;
  readonly model: string | null;
  readonly standardsVersion: string | null;
  readonly promptVersion: string | null;
  /** The model's verdict; null for a failure or the maintainer's. */
  readonly verdict: Verdict | null;
  /** What the decision table came to, or the maintainer decided. */
  readonly decision: Decision;
  /** Whether it changed the submission. */
  readonly applied: boolean;
  /** What the author reads (or would, in shadow); null on approve. */
  readonly reason: string | null;
  readonly holds: readonly AutomaticHold[];
  readonly failure: FailureKind | null;
  readonly error: string | null;
  readonly usage: ReviewUsage;
  readonly costMicros: number;
  /** How many pictures the agent was shown. */
  readonly pictures: number;
  /**
   * A maintainer's decline that judged nothing of the content, as a
   * duplicate taken out for its replacement; left out of agreement.
   */
  readonly withdrawn?: boolean;
}

interface VerdictVal extends VerdictRef, VerdictDef {
  readonly decidedAt: number;
  readonly withdrawn: boolean;
}

interface VerdictRow {
  readonly verdictId: number;
  readonly galleryId: string;
  readonly storyId: string;
  readonly studioId: string;
  readonly target: string;
  readonly revision: string;
  readonly digest: string | null;
  readonly source: string;
  readonly mode: string | null;
  readonly model: string | null;
  readonly standardsVersion: string | null;
  readonly promptVersion: string | null;
  readonly recommendation: string | null;
  readonly confidence: string | null;
  readonly decision: string;
  readonly applied: number;
  readonly reason: string | null;
  readonly verdict: string | null;
  readonly holds: string | null;
  readonly injection: number;
  readonly urgent: number;
  readonly failure: string | null;
  readonly error: string | null;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheWriteTokens: number;
  readonly costMicros: number;
  readonly pictures: number;
  readonly decidedAt: number;
  readonly withdrawn: number;
}

function fromRow(row: VerdictRow): VerdictVal {
  return {
    verdictId: row.verdictId,
    galleryId: row.galleryId,
    storyId: row.storyId,
    studioId: row.studioId,
    target: row.target as Publication.Target,
    revision: row.revision,
    digest: row.digest,
    source: row.source as Source,
    mode: row.mode as Mode | null,
    model: row.model,
    standardsVersion: row.standardsVersion,
    promptVersion: row.promptVersion,
    verdict: row.verdict === null ? null : (JSON.parse(row.verdict) as Verdict),
    decision: row.decision as Decision,
    applied: row.applied === 1,
    reason: row.reason,
    holds: row.holds === null ? [] : (JSON.parse(row.holds) as AutomaticHold[]),
    failure: row.failure as FailureKind | null,
    error: row.error,
    usage: {
      inputTokens: row.inputTokens,
      outputTokens: row.outputTokens,
      cacheReadTokens: row.cacheReadTokens,
      cacheWriteTokens: row.cacheWriteTokens,
    },
    costMicros: row.costMicros,
    pictures: row.pictures,
    decidedAt: row.decidedAt,
    withdrawn: row.withdrawn === 1,
  };
}

/** A submission waiting for the agent. */
interface Task {
  readonly storyId: string;
  readonly galleryId: string;
  readonly studioId: string;
  readonly target: Publication.Target;
  readonly revision: string;
  readonly instanceId: string;
  readonly rerun: boolean;
  readonly requestedAt: number;
  readonly startedAt: number | null;
}

/** What the Workflow is made with: which submission, at which revision. */
interface TaskParams {
  readonly storyId: string;
  readonly galleryId: string;
  readonly target: Publication.Target;
  readonly revision: string;
  /** Asked again by the maintainer: no earlier verdict is reused. */
  readonly rerun: boolean;
}

/** A month's spending, in micro-dollars. */
interface Spend {
  readonly month: string;
  readonly reservedMicros: number;
  readonly spentMicros: number;
  readonly reviews: number;
}

/** The maintainer's settings, or the defaults before they set any. */
interface Settings {
  readonly mode: Mode;
  readonly ceilingMicros: number;
}

/**
 * The id of a submission's review Workflow: letters, digits, `_` and
 * `-`, at most 100, never a leading `-` (a gallery id may begin with
 * one, hence the prefix). The same revision is one instance, so a
 * repeated sweep makes none.
 */
function instanceIdOf(galleryId: string, revision: string): string {
  return `r-${galleryId}-${revision}`.slice(0, 100);
}

/** A maintainer's rerun: a new instance each time it is asked. */
function rerunIdOf(galleryId: string, at: number): string {
  return `x-${galleryId}-${at.toString(36)}`;
}

/** The UTC month and day of a time: "2026-12", "2026-12-07". */
function monthOf(at: number): string {
  return new Date(at).toISOString().slice(0, 7);
}

function dayOf(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The day a person's daily reviews are counted in: the UTC day, or in
 * the tests a shorter span of `dayMs` (VIZMODE_REVIEW_DAY_MS), named so
 * that later spans sort after earlier ones, as days do.
 */
function budgetDayOf(at: number, dayMs?: number): string {
  return dayMs === undefined
    ? dayOf(at)
    : `t${String(Math.floor(at / dayMs)).padStart(16, "0")}`;
}

/** When the next of those days begins. */
function nextBudgetDay(at: number, dayMs?: number): number {
  const span = dayMs ?? DAY_MS;
  return (Math.floor(at / span) + 1) * span;
}

/**
 * The event a review waiting for its person's next day takes as the
 * day's turn (review-workflow.ts). Only the tests send it, once they
 * have turned the day on their clock (PublicDomain's setReviewClock);
 * otherwise the wait ends as the day turns.
 */
const DAY_TURNED = "day-turned";

export type {
  VerdictRef as Ref,
  VerdictDef as Def,
  VerdictVal as Val,
  VerdictRow as Row,
  Task,
  TaskParams,
  Spend,
  Settings,
};
export {
  fromRow,
  instanceIdOf,
  rerunIdOf,
  monthOf,
  dayOf,
  budgetDayOf,
  nextBudgetDay,
  DAY_TURNED,
};
