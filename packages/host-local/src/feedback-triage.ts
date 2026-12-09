/**
 * Triage of scene_feedback reports: each one is new until someone
 * acknowledges it, and is kept until it is cleared with a disposition.
 * Clearing deletes the report and keeps a record that names no part of
 * its message: its id, when, and the issue filed or why it was
 * dismissed. An escalated report keeps its message until the
 * maintainer clears it again with a final disposition, and `--resolve`.
 *
 * These commands run over a local install's feedback.jsonl (`vizmode
 * feedback`, feedback-store.ts). The hosted service runs the same steps
 * by the same rules in its own index, behind its review routes (`pnpm
 * --filter @vizmode/mcp review feedback`), and prints reports and
 * records with the same functions, so that a scheduled triage task can
 * be tried locally first.
 *
 * Each step's record is created only where none is: a store's `mark`
 * is atomic create-only. Of two runs that reach for one report at
 * once, one acknowledges or clears it and the other is refused, so a
 * report is never filed twice.
 */

import { parseArgs } from "node:util";
import type { FeedbackEntry } from "@vizmode/core";
import { feedbackSince, formatReport, reportSubject } from "./feedback.ts";

/** Where a report stands. */
export type ReportState = "new" | "acknowledged" | "escalated" | "cleared";

/** The states a store keeps a record for; `new` is having none. */
export type MarkedState = Exclude<ReportState, "new">;

export const MARKED: readonly MarkedState[] = [
  "acknowledged",
  "escalated",
  "cleared",
];

/** That someone took a report up, and when. */
export interface Acknowledgement {
  readonly id: string;
  readonly at: string;
}

/** How a report was disposed of: never any of its message. */
export interface DispositionRecord {
  readonly id: string;
  /** When it was recorded. */
  readonly at: string;
  /**
   * `deleted` only on the hosted service: its person deleted their
   * account before triage cleared it.
   */
  readonly disposition: "issue" | "dismissed" | "escalated" | "deleted";
  /** The issue filed for it, for `issue`. */
  readonly issue?: string;
  /** Why, for `dismissed` and `escalated`. */
  readonly reason?: string;
  /**
   * On a final record, the escalation that came before it: without its
   * reason once the report was deleted with its account.
   */
  readonly escalated?: { readonly at: string; readonly reason?: string };
}

/** A report with its id and where it stands. */
export interface TriagedReport extends FeedbackEntry {
  readonly id: string;
  readonly state: ReportState;
}

/**
 * Where reports and their records are kept: feedback.jsonl beside a
 * folder of records locally, or a bucket's objects when hosted.
 */
export interface TriageStore {
  /** Where it writes, for the prompt that asks for `--yes`. */
  readonly where: string;
  /** Why it cannot write, when it cannot. */
  readonly readOnly?: string;
  /** The ids of every report whose message is still kept. */
  reportIds(): Promise<string[]>;
  /** A report's content, or null when it is not kept. */
  report(id: string): Promise<FeedbackEntry | null>;
  /** Deletes a report's content; deleting one already gone succeeds. */
  forget(id: string): Promise<void>;
  /** The ids that have a record in one state. */
  markIds(state: MarkedState): Promise<string[]>;
  /** A record, or null when there is none. */
  readMark(state: MarkedState, id: string): Promise<unknown>;
  /** Creates a record only if there is none: false if there was. */
  mark(state: MarkedState, id: string, record: object): Promise<boolean>;
}

/**
 * A report's id: the time it was filed, then eight hex digits. Hosted,
 * they are its key's random suffix; locally, its message's hash.
 */
export const REPORT_ID =
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z-[0-9a-f]{8}$/;

/** When the report with this id was filed. */
export function filedAt(id: string): number {
  return Date.parse(id.slice(0, id.lastIndexOf("-")));
}

/** How many reads go out at once, well inside any API's limits. */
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

/** Each id's state, for the ids that have one past `new`. */
async function states(store: TriageStore): Promise<Map<string, MarkedState>> {
  const out = new Map<string, MarkedState>();
  // Later states win: a cleared report was acknowledged too.
  for (const state of MARKED) {
    for (const id of await store.markIds(state)) {
      out.set(id, state);
    }
  }
  return out;
}

/** How many reports or dispositions a page holds unless asked. */
export const TRIAGE_PAGE = 50;

/** The most one page holds, whatever is asked. */
export const MAX_TRIAGE_PAGE = 500;

/** A page's length: what was asked, from 1 to MAX_TRIAGE_PAGE. */
function pageLimit(asked: number | undefined): number {
  const n =
    asked !== undefined && Number.isFinite(asked)
      ? Math.floor(asked)
      : TRIAGE_PAGE;
  return Math.max(1, Math.min(n, MAX_TRIAGE_PAGE));
}

/** Report ids in the order they were filed: by code point, as keys sort. */
function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Which reports a list asks for. */
export interface ReportQuery {
  /** Those in these states; all but cleared ones when absent. */
  readonly states?: ReadonlySet<ReportState>;
  /** Those filed at or after this time. */
  readonly since?: number;
  /** Those after this report, the last one a page showed. */
  readonly after?: string;
}

/** One page of reports, and the cursor to the next: its last report's id. */
export interface ReportPage {
  readonly reports: TriagedReport[];
  readonly next: string | null;
}

/**
 * The reports a query asks for, oldest first, at most `limit`, and
 * whether more follow. Only their ids and states are listed (a listing
 * a thousand at a time); only the reports shown are fetched.
 */
async function selectReports(
  store: TriageStore,
  o: ReportQuery,
  limit: number,
): Promise<ReportPage> {
  const known = await states(store);
  const wanted = (await store.reportIds())
    .map((id): { id: string; state: ReportState } => ({
      id,
      state: known.get(id) ?? "new",
    }))
    .filter(
      (r) =>
        r.state !== "cleared" &&
        (o.states === undefined || o.states.has(r.state)) &&
        (o.since === undefined || filedAt(r.id) >= o.since) &&
        (o.after === undefined || r.id > o.after),
    )
    .sort((a, b) => byId(a.id, b.id));
  const chosen = wanted.slice(0, limit);
  const reports = await inBatches(chosen, async (r) => {
    const entry = await store.report(r.id);
    return entry === null ? null : { ...entry, id: r.id, state: r.state };
  });
  return {
    reports: reports.filter((r) => r !== null),
    next: wanted.length > limit ? chosen.at(-1)!.id : null,
  };
}

/**
 * One page of the reports still kept, oldest first: in the given
 * states (all but cleared ones when none are given), filed at or after
 * `since`, after `after`, at most `limit` (TRIAGE_PAGE unless said, at
 * most MAX_TRIAGE_PAGE). A page's cursor is its last report's id, so a
 * report filed, acknowledged or cleared between pages moves no other.
 */
export function reportPage(
  store: TriageStore,
  o: ReportQuery & { readonly limit?: number } = {},
): Promise<ReportPage> {
  return selectReports(store, o, pageLimit(o.limit));
}

/**
 * Every report a query asks for, oldest first, however many: for a
 * caller that means to read them all. The commands read a page.
 */
export async function listReports(
  store: TriageStore,
  o: ReportQuery = {},
): Promise<TriagedReport[]> {
  return (await selectReports(store, o, Number.POSITIVE_INFINITY)).reports;
}

/** One page of dispositions, and the cursor to the next. */
export interface DispositionPage {
  readonly records: DispositionRecord[];
  readonly next: string | null;
}

/**
 * One page of the dispositions recorded, newest report first, after
 * the report `after`, the last one a page showed: at most `limit`
 * records are read (TRIAGE_PAGE unless said). With `since`, only those
 * recorded at or after it are shown, so a page may show fewer than it
 * read; `next` still leads on.
 */
export async function dispositionPage(
  store: TriageStore,
  o: {
    readonly since?: number;
    readonly after?: string;
    readonly limit?: number;
  } = {},
): Promise<DispositionPage> {
  const limit = pageLimit(o.limit);
  const cleared = new Set(await store.markIds("cleared"));
  const open = (await store.markIds("escalated")).filter(
    (id) => !cleared.has(id),
  );
  const wanted = [
    ...[...cleared].map((id) => ["cleared", id] as const),
    ...open.map((id) => ["escalated", id] as const),
  ]
    .filter(([, id]) => o.after === undefined || id < o.after)
    .sort(([, a], [, b]) => byId(b, a));
  const chosen = wanted.slice(0, limit);
  const records = await inBatches(chosen, ([state, id]) =>
    store.readMark(state, id),
  );
  return {
    records: records
      .filter((r): r is DispositionRecord => r !== null)
      .filter((r) => o.since === undefined || Date.parse(r.at) >= o.since),
    next: wanted.length > limit ? chosen.at(-1)![1] : null,
  };
}

/**
 * Every disposition recorded at or after `since`, oldest first, read
 * whole: for a caller that means to read them all. The command reads a
 * page (dispositionPage).
 */
export async function listDispositions(
  store: TriageStore,
  since?: number,
): Promise<DispositionRecord[]> {
  const cleared = await store.markIds("cleared");
  const open = (await store.markIds("escalated")).filter(
    (id) => !cleared.includes(id),
  );
  const records = await inBatches(
    [
      ...cleared.map((id) => ["cleared", id] as const),
      ...open.map((id) => ["escalated", id] as const),
    ],
    ([state, id]) => store.readMark(state, id),
  );
  return records
    .filter((r): r is DispositionRecord => r !== null)
    .filter((r) => since === undefined || Date.parse(r.at) >= since)
    .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}

/** What a step did, or why it was refused. */
export type Outcome =
  | {
      readonly ok: true;
      readonly id: string;
      readonly state: MarkedState;
      readonly record: object;
    }
  | {
      readonly ok: false;
      readonly id: string;
      readonly state?: ReportState;
      readonly error: string;
      readonly record?: object;
    };

/** How a report is cleared. */
export type Disposition =
  | { readonly disposition: "issue"; readonly issue: string }
  | { readonly disposition: "dismissed"; readonly reason: string }
  | { readonly disposition: "escalated"; readonly reason: string };

/**
 * Takes a new report up. Of two runs acknowledging one report at once,
 * exactly one succeeds.
 */
export async function acknowledge(
  store: TriageStore,
  id: string,
  now = new Date(),
): Promise<Outcome> {
  const known = await stateOf(store, id);
  if (known !== "new") {
    return refusal(store, id, known);
  }
  const record: Acknowledgement = { id, at: now.toISOString() };
  return (await store.mark("acknowledged", id, record))
    ? { ok: true, id, state: "acknowledged", record }
    : refusal(store, id, "acknowledged");
}

/**
 * Records a report's disposition. `issue` and `dismissed` are final:
 * they delete its content. `escalated` keeps it for the maintainer,
 * whose final disposition then needs `resolve`. Of two runs clearing
 * one report at once, exactly one succeeds.
 */
export async function clear(
  store: TriageStore,
  id: string,
  how: Disposition,
  o: { resolve?: boolean; now?: Date } = {},
): Promise<Outcome> {
  const at = (o.now ?? new Date()).toISOString();
  const known = await stateOf(store, id);
  if (known === null) {
    return refusal(store, id, known);
  }
  if (known === "cleared") {
    // A clear that stopped before deleting the content left it behind.
    await store.forget(id);
    return refusal(store, id, known);
  }
  if (how.disposition === "escalated") {
    if (known === "escalated") {
      return refusal(store, id, known);
    }
    const record: DispositionRecord = { id, at, ...how };
    if (!(await store.mark("escalated", id, record))) {
      return refusal(store, id, "escalated");
    }
    // A run that cleared it meanwhile, not knowing, has deleted it: say
    // so, rather than that it is kept.
    return (await store.readMark("cleared", id)) === null
      ? { ok: true, id, state: "escalated", record }
      : refusal(store, id, "cleared");
  }
  const escalation =
    known === "escalated"
      ? ((await store.readMark("escalated", id)) as DispositionRecord | null)
      : null;
  if (escalation !== null && o.resolve !== true) {
    return {
      ok: false,
      id,
      state: "escalated",
      error: "it is escalated: it is the maintainer's to clear, with --resolve",
      record: escalation,
    };
  }
  const record: DispositionRecord = {
    id,
    at,
    ...how,
    ...(escalation === null
      ? {}
      : {
          escalated: { at: escalation.at, reason: escalation.reason ?? "" },
        }),
  };
  if (!(await store.mark("cleared", id, record))) {
    return refusal(store, id, "cleared");
  }
  await store.forget(id);
  return { ok: true, id, state: "cleared", record };
}

/** Where one report stands, or null when there is no such report. */
async function stateOf(
  store: TriageStore,
  id: string,
): Promise<ReportState | null> {
  for (const state of [...MARKED].reverse()) {
    if ((await store.readMark(state, id)) !== null) {
      return state;
    }
  }
  return (await store.report(id)) === null ? null : "new";
}

async function refusal(
  store: TriageStore,
  id: string,
  state: ReportState | null,
): Promise<Outcome> {
  if (state === null) {
    return { ok: false, id, error: "there is no such report" };
  }
  const record =
    state === "new" ? null : ((await store.readMark(state, id)) as object);
  return {
    ok: false,
    id,
    state,
    error: `it is already ${state}`,
    ...(record === null ? {} : { record }),
  };
}

/** Where a command's output goes. */
export interface FeedbackIO {
  out(text: string): void;
  err(text: string): void;
}

export const USAGE = `usage:
  feedback [list] [--new] [--acknowledged] [--escalated] [--since 7d] [--limit 50] [--cursor <id>] [--json]
  feedback list --state new|acknowledged|escalated [...]
  feedback show <id> [--json]
  feedback ack <id> --yes [--json]
  feedback clear <id> --issue <url> --yes [--json]
  feedback clear <id> --dismissed "<reason>" --yes [--json]
  feedback clear <id> --escalated "<reason>" --yes [--json]
  feedback clear <id> (--issue <url> | --dismissed "<reason>") --resolve --yes [--json]
  feedback dispositions [--since 7d] [--limit 50] [--cursor <id>] [--json]
list and dispositions show a page, 50 unless --limit says; a last line
"more: … --cursor <id>" (on stderr with --json) reads the next.`;

/**
 * Runs one feedback command, as `vizmode feedback` does, and returns
 * its exit code: 0 when done, 1 when refused (the JSON says why and
 * where the report stands), 2 for a command given wrongly or a write
 * without `--yes`.
 */
export async function runFeedback(
  store: TriageStore,
  argv: readonly string[],
  io: FeedbackIO,
): Promise<number> {
  const [first] = argv;
  const command = first === undefined || first.startsWith("-") ? "list" : first;
  const rest = command === first ? argv.slice(1) : argv;
  const usage = (why: string): number => {
    io.err(`vizmode feedback: ${why}\n${USAGE}\n`);
    return 2;
  };
  try {
    switch (command) {
      case "list":
        return await list(store, rest, io, usage);
      case "dispositions":
        return await dispositions(store, rest, io, usage);
      case "show":
        return await show(store, rest, io, usage);
      case "ack":
      case "clear":
        return await write(store, command, rest, io, usage);
      default:
        return usage(`no command ${JSON.stringify(command)}`);
    }
  } catch (err) {
    io.err(`vizmode feedback: ${(err as Error).message}\n`);
    return 1;
  }
}

type Usage = (why: string) => number;

function since(given: string | undefined): number | undefined | false {
  if (given === undefined) {
    return undefined;
  }
  return feedbackSince(given) ?? false;
}

async function list(
  store: TriageStore,
  argv: readonly string[],
  io: FeedbackIO,
  usage: Usage,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      new: { type: "boolean" },
      acknowledged: { type: "boolean" },
      escalated: { type: "boolean" },
      state: { type: "string" },
      since: { type: "string" },
      json: { type: "boolean" },
      limit: { type: "string" },
      cursor: { type: "string" },
    },
  });
  const from = since(values.since);
  if (from === false) {
    return usage("--since: give a span such as 7d, 12h or 30m, or a date");
  }
  if (positionals.length > 0) {
    return usage(`list takes no ${JSON.stringify(positionals[0])}`);
  }
  const paging = pagingOf(values, usage);
  if (typeof paging === "number") {
    return paging;
  }
  const listed = ["new", "acknowledged", "escalated"] as const;
  if (
    values.state !== undefined &&
    !(listed as readonly string[]).includes(values.state)
  ) {
    return usage(`--state: one of ${listed.join(", ")}`);
  }
  // --state new, as the hosted service's command says it, or --new.
  const chosen = listed.filter((s) => values[s] === true || values.state === s);
  const page = await reportPage(store, {
    ...(chosen.length === 0 ? {} : { states: new Set(chosen) }),
    ...(from === undefined ? {} : { since: from }),
    ...paging,
  });
  io.out(
    page.reports
      .map((r) =>
        values.json === true
          ? `${JSON.stringify(r)}\n`
          : formatReport(`${r.id}  ${r.state}  ${reportSubject(r)}`, r),
      )
      .join(""),
  );
  more(page.next, values.json === true, io);
  return 0;
}

/** `--limit` and `--cursor` as a page asks for them, or a usage error's code. */
function pagingOf(
  values: { readonly limit?: string; readonly cursor?: string },
  usage: Usage,
): { limit?: number; after?: string } | number {
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (
    limit !== undefined &&
    !(Number.isInteger(limit) && limit > 0 && limit <= MAX_TRIAGE_PAGE)
  ) {
    return usage(`--limit: a whole number from 1 to ${MAX_TRIAGE_PAGE}`);
  }
  if (values.cursor !== undefined && !REPORT_ID.test(values.cursor)) {
    return usage(
      "--cursor: the report id a page's last line `more: … --cursor <id>` gave",
    );
  }
  return {
    ...(limit === undefined ? {} : { limit }),
    ...(values.cursor === undefined ? {} : { after: values.cursor }),
  };
}

/**
 * Says how to read the next page, when there is one: after the page's
 * lines, or on stderr with --json, whose output is one JSON line each.
 */
function more(next: string | null, json: boolean, io: FeedbackIO): void {
  if (next === null) {
    return;
  }
  const line = `more: run it again with --cursor ${next}\n`;
  if (json) {
    io.err(line);
  } else {
    io.out(line);
  }
}

async function dispositions(
  store: TriageStore,
  argv: readonly string[],
  io: FeedbackIO,
  usage: Usage,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      since: { type: "string" },
      json: { type: "boolean" },
      limit: { type: "string" },
      cursor: { type: "string" },
    },
  });
  const from = since(values.since);
  if (from === false) {
    return usage("--since: give a span such as 7d, 12h or 30m, or a date");
  }
  if (positionals.length > 0) {
    return usage(`dispositions takes no ${JSON.stringify(positionals[0])}`);
  }
  const paging = pagingOf(values, usage);
  if (typeof paging === "number") {
    return paging;
  }
  const page = await dispositionPage(store, {
    ...(from === undefined ? {} : { since: from }),
    ...paging,
  });
  io.out(
    page.records
      .map((r) =>
        values.json === true
          ? `${JSON.stringify(r)}\n`
          : `${r.at}  ${r.id}  ${describeDisposition(r)}\n`,
      )
      .join(""),
  );
  more(page.next, values.json === true, io);
  return 0;
}

/**
 * A disposition in words, as `dispositions` prints it here and the
 * hosted service's `review feedback` prints its own.
 */
export function describeDisposition(r: DispositionRecord): string {
  const what =
    r.disposition === "issue"
      ? `issue ${r.issue ?? ""}`
      : r.disposition === "deleted"
        ? "deleted with its account"
        : `${r.disposition}: ${r.reason ?? ""}`;
  return r.escalated === undefined
    ? what
    : `${what}  (escalated ${r.escalated.at}${r.escalated.reason === undefined ? "" : `: ${r.escalated.reason}`})`;
}

/** One report as `show` gives it: where it stands, its content while kept. */
export interface ReportView {
  readonly id: string;
  readonly state: ReportState;
  readonly filedAt: string;
  /** Its content; null once it is cleared. */
  readonly report: FeedbackEntry | null;
  /** The record of its last step; null while it is new. */
  readonly record: Acknowledgement | DispositionRecord | null;
}

/**
 * A report as `list` prints it, its id, state and subject over its
 * message, with what triage recorded of it, if anything, after them.
 */
export function formatView(v: ReportView): string {
  const record =
    v.record === null
      ? ""
      : "disposition" in v.record
        ? `  ${v.record.at}  ${describeDisposition(v.record)}`
        : `  acknowledged ${v.record.at}`;
  if (v.report === null) {
    return `${v.id}  ${v.state}  filed ${v.filedAt}${record}\n  (its message is deleted)\n\n`;
  }
  return formatReport(
    `${v.id}  ${v.state}  ${reportSubject(v.report)}${record}`,
    v.report,
  );
}

/** One report, whatever its state; null when there is no such report. */
export async function showReport(
  store: TriageStore,
  id: string,
): Promise<ReportView | null> {
  const state = await stateOf(store, id);
  if (state === null) {
    return null;
  }
  const report = state === "cleared" ? null : await store.report(id);
  const record =
    state === "new"
      ? null
      : ((await store.readMark(state, id)) as
          | Acknowledgement
          | DispositionRecord
          | null);
  return {
    id,
    state,
    filedAt: new Date(filedAt(id)).toISOString(),
    report,
    record,
  };
}

async function show(
  store: TriageStore,
  argv: readonly string[],
  io: FeedbackIO,
  usage: Usage,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: { json: { type: "boolean" } },
  });
  const [id, extra] = positionals;
  if (id === undefined || extra !== undefined) {
    return usage("show takes one report id");
  }
  if (!REPORT_ID.test(id)) {
    return usage(
      `${JSON.stringify(id)} is not a report id, such as 2026-12-06T12:00:00.000Z-1a2b3c4d`,
    );
  }
  const view = await showReport(store, id);
  if (view === null) {
    const error = "there is no such report";
    if (values.json === true) {
      io.out(`${JSON.stringify({ ok: false, id, error })}\n`);
    } else {
      io.err(`vizmode feedback: ${id}: ${error}\n`);
    }
    return 1;
  }
  io.out(values.json === true ? `${JSON.stringify(view)}\n` : formatView(view));
  return 0;
}

async function write(
  store: TriageStore,
  command: "ack" | "clear",
  argv: readonly string[],
  io: FeedbackIO,
  usage: Usage,
): Promise<number> {
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    options: {
      issue: { type: "string" },
      dismissed: { type: "string" },
      escalated: { type: "string" },
      resolve: { type: "boolean" },
      yes: { type: "boolean" },
      json: { type: "boolean" },
    },
  });
  const [id, extra] = positionals;
  if (id === undefined || extra !== undefined) {
    return usage(`${command} takes one report id`);
  }
  if (!REPORT_ID.test(id)) {
    return usage(
      `${JSON.stringify(id)} is not a report id, such as 2026-12-06T12:00:00.000Z-1a2b3c4d`,
    );
  }
  let how: Disposition | undefined;
  if (command === "clear") {
    const given = [
      ...(values.issue === undefined
        ? []
        : [{ disposition: "issue", issue: values.issue } as const]),
      ...(values.dismissed === undefined
        ? []
        : [{ disposition: "dismissed", reason: values.dismissed } as const]),
      ...(values.escalated === undefined
        ? []
        : [{ disposition: "escalated", reason: values.escalated } as const]),
    ];
    if (given.length !== 1) {
      return usage(
        "clear takes one of --issue <url>, --dismissed <reason> or --escalated <reason>",
      );
    }
    how = given[0]!;
    if (how.disposition === "issue" && !/^https?:\/\/\S+$/.test(how.issue)) {
      return usage("--issue: give the issue's URL");
    }
    if (how.disposition !== "issue" && how.reason.trim() === "") {
      return usage(`--${how.disposition}: say why`);
    }
    if (how.disposition === "escalated" && values.resolve === true) {
      return usage("--resolve goes with a final --issue or --dismissed");
    }
  } else if (
    values.issue !== undefined ||
    values.dismissed !== undefined ||
    values.escalated !== undefined ||
    values.resolve === true
  ) {
    return usage("ack takes only a report id, --yes and --json");
  }
  if (values.yes !== true) {
    io.err(
      `vizmode feedback: ${command} writes to ${store.where}; run it again with --yes to go ahead\n`,
    );
    return 2;
  }
  if (store.readOnly !== undefined) {
    io.err(`vizmode feedback: ${store.readOnly}\n`);
    return 2;
  }
  const outcome =
    how === undefined
      ? await acknowledge(store, id)
      : await clear(store, id, how, { resolve: values.resolve === true });
  if (values.json === true) {
    io.out(`${JSON.stringify(outcome)}\n`);
  } else if (outcome.ok) {
    io.out(`${said(outcome.state, id, outcome.record)}\n`);
  } else {
    io.err(
      `vizmode feedback: not ${command === "ack" ? "acknowledged" : "cleared"}: ${id}: ${outcome.error}\n`,
    );
  }
  return outcome.ok ? 0 : 1;
}

/** A step done, in words. */
function said(state: MarkedState, id: string, record: object): string {
  if (state === "acknowledged") {
    return `acknowledged ${id}`;
  }
  const r = record as DispositionRecord;
  return state === "escalated"
    ? `escalated ${id}: ${r.reason ?? ""}; its report is kept until it is cleared with --resolve`
    : `cleared ${id}: ${describeDisposition(r)}; its report is deleted`;
}
