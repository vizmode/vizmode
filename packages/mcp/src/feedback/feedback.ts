/**
 * The reports Claude files with scene_feedback on the hosted service,
 * kept for VizMode's developers until they are triaged. Each is core's
 * FeedbackEntry, the shape a local install writes to feedback.jsonl,
 * with the fields a hosted report always has made required, so that
 * one printer reads both (@vizmode/host-local's feedback.ts).
 *
 * A report's content is one object in R2 (feedback-r2.ts); its row of
 * the PublicDomain's index (feedback-sql.ts) says whose it is and where
 * it stands. This file holds the rules of where a report goes from each
 * state, pure, so they are tested alone.
 *
 * Pure: the review CLI, which runs in Node, imports the shapes too.
 */

import type { FeedbackEntry } from "@vizmode/core/hosted";

interface FeedbackVal extends FeedbackEntry {
  /** The person's opaque id, their studio's; never their email. */
  readonly person: string;
  readonly beats: number;
}

/** Where a report stands. */
type State = "new" | "acknowledged" | "escalated" | "cleared";

/** The states a list of reports may ask for: those whose content is kept. */
const LISTED: readonly State[] = ["new", "acknowledged", "escalated"];

/**
 * How a cleared report was disposed of: an issue filed, dismissed, or
 * `deleted`, when its person deleted their account before triage did.
 */
type Final = "issue" | "dismissed" | "deleted";

interface FeedbackRef {
  readonly reportId: string;
}

/** What the index learns of a report as it is filed. */
interface FeedbackDef extends FeedbackRef {
  readonly personId: string | null;
  readonly filedAt: number;
}

/** A report's row of the index (migration feedback/0001 says each column). */
interface FeedbackIndexed extends FeedbackDef {
  readonly state: State;
  readonly acknowledgedAt: number | null;
  readonly escalatedAt: number | null;
  readonly escalatedReason: string | null;
  readonly clearedAt: number | null;
  readonly disposition: Final | null;
  readonly issue: string | null;
  readonly reason: string | null;
}

/** How triage asks a report to be cleared. */
type Disposition =
  | { readonly disposition: "issue"; readonly issue: string }
  | { readonly disposition: "dismissed"; readonly reason: string }
  | { readonly disposition: "escalated"; readonly reason: string };

/** That a run took a report up, and when. */
interface Acknowledgement {
  readonly id: string;
  readonly at: string;
}

/**
 * How a report was disposed of, or why it waits for the maintainer:
 * never any of its message, and never whose it was. The shape of
 * @vizmode/host-local's DispositionRecord, with `deleted` besides.
 */
interface DispositionRecord {
  readonly id: string;
  /** When it was recorded. */
  readonly at: string;
  readonly disposition: Final | "escalated";
  /** The issue filed for it, for `issue`. */
  readonly issue?: string;
  /** Why, for `dismissed` and `escalated`. */
  readonly reason?: string;
  /**
   * On a cleared record, the escalation that came before it: its reason
   * gone once the report was deleted with its account, since triage's
   * words may quote it.
   */
  readonly escalated?: { readonly at: string; readonly reason?: string };
}

/** A report as triage reads it: where it stands, and its content while kept. */
interface View {
  readonly id: string;
  readonly state: State;
  readonly filedAt: string;
  /** Its content; null once cleared, or if it is gone from R2. */
  readonly report: FeedbackVal | null;
  /** The record of its last step; null while it is new. */
  readonly record: Acknowledgement | DispositionRecord | null;
}

/** What a step did, or why it was refused. */
type Outcome =
  | {
      readonly ok: true;
      readonly id: string;
      readonly state: State;
      readonly record: Acknowledgement | DispositionRecord;
    }
  | {
      readonly ok: false;
      readonly id: string;
      /** Where the report stands; absent when there is no such report. */
      readonly state?: State;
      readonly error: string;
      readonly record?: Acknowledgement | DispositionRecord;
    };

/** One page of reports in a state. */
interface ReportPage {
  /** Each with its content; one whose content is gone is left out. */
  readonly reports: readonly View[];
  /** The cursor of the next page, or null on the last. */
  readonly next: string | null;
  /**
   * Whether the backfill has indexed every report R2 held before the
   * index: until it has, those are not listed.
   */
  readonly backfilled: boolean;
}

/** One page of dispositions, the newest report first. */
interface DispositionPage {
  readonly records: readonly DispositionRecord[];
  readonly next: string | null;
}

/** Which objects one call of the backfill reads next. */
interface BackfillStep {
  /**
   * `reports`, the objects under `feedback/`, then `records`, triage's
   * records from before the index, under `feedback-triage/`.
   */
  readonly phase: "reports" | "records";
  /** R2's cursor within the phase. */
  readonly cursor?: string;
}

/** What one call of the backfill did, and where the next starts. */
interface Backfilled {
  /** Reports newly indexed. */
  readonly indexed: number;
  /** Records from before the index that moved a report on. */
  readonly applied: number;
  /** Contents deleted that a cleared report had left. */
  readonly deleted: number;
  /** Records from before the index deleted, once the index held what they say. */
  readonly forgotten: number;
  /** The next call's step, or null once the backfill is done. */
  readonly next: BackfillStep | null;
}

/** Where reports live in the media bucket, apart from what viewers fetch. */
const PREFIX = "feedback/";

/**
 * A report's id: the time it was filed, then eight hex digits. Hosted,
 * they are its key's random suffix; locally, its message's hash.
 */
const REPORT_ID = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z-[0-9a-f]{8}$/;

function isReportId(id: unknown): id is string {
  return typeof id === "string" && REPORT_ID.test(id);
}

/**
 * A report's key: its time first, so that keys sort as the reports were
 * filed, then a random suffix, since two may be filed in one moment.
 */
function objectKey(at: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  const suffix = [...bytes].map((b) => b.toString(16).padStart(2, "0"));
  return `${PREFIX}${at}-${suffix.join("")}.json`;
}

/** The report's id, from its key; undefined for a key that holds no report. */
function reportId(key: string): string | undefined {
  const id = /^feedback\/([^/]+)\.json$/.exec(key)?.[1];
  return isReportId(id) ? id : undefined;
}

function reportKey(id: string): string {
  return `${PREFIX}${id}.json`;
}

/** When the report with this id was filed, in ms. */
function filedAtOf(id: string): number {
  return Date.parse(id.slice(0, id.lastIndexOf("-")));
}

/**
 * Where triage kept its records before the index, one object per report
 * in each state it reached, when they were written straight to R2 over
 * its S3 API. Only the backfill reads them now (FeedbackOps.backfill).
 */
const TRIAGE_PREFIX = "feedback-triage/";

/** The state and report a record's key names, or undefined. */
function triageKeyOf(
  key: string,
): { readonly state: Exclude<State, "new">; readonly id: string } | undefined {
  const m =
    /^feedback-triage\/(acknowledged|escalated|cleared)\/([^/]+)\.json$/.exec(
      key,
    );
  if (m === null || !isReportId(m[2])) {
    return undefined;
  }
  return { state: m[1] as Exclude<State, "new">, id: m[2] };
}

/** The longest reason or issue link a record keeps. */
const NOTE_LIMIT = 500;

/**
 * What is wrong with a disposition as asked, as a route answers it;
 * undefined if nothing is. A link is an http(s) URL, a reason some
 * words; each at most NOTE_LIMIT characters.
 */
function dispositionProblem(how: Disposition): string | undefined {
  if (how.disposition === "issue") {
    if (
      !/^https?:\/\/\S+$/.test(how.issue) ||
      !URL.canParse(how.issue) ||
      how.issue.length > NOTE_LIMIT
    ) {
      return `issue: the issue's http(s) URL, at most ${NOTE_LIMIT} characters`;
    }
    return undefined;
  }
  if (how.reason.trim() === "") {
    return `${how.disposition}: say why`;
  }
  if (how.reason.length > NOTE_LIMIT) {
    return `${how.disposition}: at most ${NOTE_LIMIT} characters`;
  }
  return undefined;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

/** The record of a report's last step, as triage reads it; null while new. */
function recordOf(
  row: FeedbackIndexed,
): Acknowledgement | DispositionRecord | null {
  const id = row.reportId;
  switch (row.state) {
    case "new":
      return null;
    case "acknowledged":
      return { id, at: iso(row.acknowledgedAt ?? row.filedAt) };
    case "escalated":
      return {
        id,
        at: iso(row.escalatedAt ?? row.filedAt),
        disposition: "escalated",
        reason: row.escalatedReason ?? "",
      };
    case "cleared":
      return {
        id,
        at: iso(row.clearedAt ?? row.filedAt),
        disposition: row.disposition ?? "dismissed",
        ...(row.issue === null ? {} : { issue: row.issue }),
        ...(row.reason === null ? {} : { reason: row.reason }),
        ...(row.escalatedAt === null
          ? {}
          : {
              escalated: {
                at: iso(row.escalatedAt),
                ...(row.escalatedReason === null
                  ? {}
                  : { reason: row.escalatedReason }),
              },
            }),
      };
  }
}

/** A step's result: the row as it now stands, or why not. */
type Step =
  | { readonly ok: true; readonly row: FeedbackIndexed }
  | { readonly ok: false; readonly error: string };

function already(row: FeedbackIndexed): Step {
  return { ok: false, error: `it is already ${row.state}` };
}

/** Takes a new report up; refused in any other state. */
function acknowledged(row: FeedbackIndexed, now: number): Step {
  if (row.state !== "new") {
    return already(row);
  }
  return {
    ok: true,
    row: { ...row, state: "acknowledged", acknowledgedAt: now },
  };
}

/**
 * A report's disposition. `escalated` keeps it for the maintainer;
 * `issue` and `dismissed` clear it, and forget whose it was. An
 * escalated report clears only with `resolve`, the maintainer's word.
 */
function cleared(
  row: FeedbackIndexed,
  how: Disposition,
  resolve: boolean,
  now: number,
): Step {
  if (row.state === "cleared") {
    return already(row);
  }
  if (how.disposition === "escalated") {
    if (row.state === "escalated") {
      return already(row);
    }
    return {
      ok: true,
      row: {
        ...row,
        state: "escalated",
        escalatedAt: now,
        escalatedReason: how.reason.trim(),
      },
    };
  }
  if (row.state === "escalated" && !resolve) {
    return {
      ok: false,
      error: "it is escalated: it is the maintainer's to clear, with --resolve",
    };
  }
  return {
    ok: true,
    row: forgotten(row, now, how.disposition, {
      issue: how.disposition === "issue" ? how.issue : null,
      reason: how.disposition === "dismissed" ? how.reason.trim() : null,
    }),
  };
}

/**
 * A report cleared: its disposition kept, and whose it was forgotten.
 * Deleted with its account, it keeps no word of triage's either: an
 * escalation's reason may quote the report.
 */
function forgotten(
  row: FeedbackIndexed,
  now: number,
  disposition: Final,
  note: { readonly issue: string | null; readonly reason: string | null },
): FeedbackIndexed {
  return {
    ...row,
    personId: null,
    ...(disposition === "deleted" ? { escalatedReason: null } : {}),
    state: "cleared",
    clearedAt: now,
    disposition,
    issue: note.issue,
    reason: note.reason,
  };
}

/** A row for a report just filed: new. */
function filed(def: FeedbackDef): FeedbackIndexed {
  return {
    ...def,
    state: "new",
    acknowledgedAt: null,
    escalatedAt: null,
    escalatedReason: null,
    clearedAt: null,
    disposition: null,
    issue: null,
    reason: null,
  };
}

/** How far along a state is: a step never goes back. */
const RANK: Readonly<Record<State, number>> = {
  new: 0,
  acknowledged: 1,
  escalated: 2,
  cleared: 3,
};

/**
 * Whether the index holds what a record kept in R2 before it says: its
 * report is at the record's state or past it, so the record is spent.
 */
function holdsLegacy(
  row: FeedbackIndexed,
  state: Exclude<State, "new">,
): boolean {
  return RANK[state] <= RANK[row.state];
}

/**
 * A record kept in R2 before the index (TRIAGE_PREFIX), as a step on
 * the row: undefined when it would take the report back, or when the
 * record cannot be read as its state's.
 */
function fromLegacy(
  row: FeedbackIndexed,
  state: Exclude<State, "new">,
  record: unknown,
): FeedbackIndexed | undefined {
  if (RANK[state] <= RANK[row.state] || typeof record !== "object") {
    return undefined;
  }
  const r = (record ?? {}) as Record<string, unknown>;
  const at = typeof r["at"] === "string" ? Date.parse(r["at"]) : Number.NaN;
  if (Number.isNaN(at)) {
    return undefined;
  }
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  if (state === "acknowledged") {
    return { ...row, state, acknowledgedAt: at };
  }
  if (state === "escalated") {
    return {
      ...row,
      state,
      escalatedAt: at,
      escalatedReason: text(r["reason"]),
    };
  }
  const disposition = r["disposition"];
  if (disposition !== "issue" && disposition !== "dismissed") {
    return undefined;
  }
  const up = r["escalated"] as { at?: unknown; reason?: unknown } | undefined;
  const upAt = typeof up?.at === "string" ? Date.parse(up.at) : Number.NaN;
  return {
    ...forgotten(row, at, disposition, {
      issue: text(r["issue"]),
      reason: text(r["reason"]),
    }),
    ...(Number.isNaN(upAt)
      ? {}
      : { escalatedAt: upAt, escalatedReason: text(up?.reason) }),
  };
}

export type {
  Acknowledgement,
  Backfilled,
  BackfillStep,
  DispositionPage,
  ReportPage,
  Disposition,
  DispositionRecord,
  FeedbackDef as Def,
  Final,
  FeedbackIndexed as Indexed,
  Outcome,
  FeedbackRef as Ref,
  State,
  Step,
  FeedbackVal as Val,
  View,
};
export {
  LISTED,
  NOTE_LIMIT,
  PREFIX,
  REPORT_ID,
  TRIAGE_PREFIX,
  acknowledged,
  holdsLegacy,
  cleared,
  dispositionProblem,
  filed,
  filedAtOf,
  forgotten,
  fromLegacy,
  isReportId,
  objectKey,
  recordOf,
  reportId,
  reportKey,
  triageKeyOf,
};
