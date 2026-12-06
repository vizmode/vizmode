/**
 * Triage of scene_feedback reports: each one is new until someone
 * acknowledges it, and is kept until it is cleared with a disposition.
 * Clearing deletes the report and keeps a record that names no part of
 * its message: its id, when, and the issue filed or why it was
 * dismissed. An escalated report keeps its message until the
 * maintainer clears it again with a final disposition, and `--resolve`.
 *
 * The same commands run over a local install's feedback.jsonl
 * (`vizmode feedback`, feedback-store.ts) and over the hosted service's
 * bucket (`pnpm --filter @vizmode/mcp feedback`), so that a scheduled
 * triage task can be tried locally first.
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
  readonly disposition: "issue" | "dismissed" | "escalated";
  /** The issue filed for it, for `issue`. */
  readonly issue?: string;
  /** Why, for `dismissed` and `escalated`. */
  readonly reason?: string;
  /** On a final record, the escalation that came before it. */
  readonly escalated?: { readonly at: string; readonly reason: string };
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

/**
 * The reports still kept, oldest first, in the given states (all but
 * cleared ones when none are given) and filed at or after `since`.
 * Only those are fetched.
 */
export async function listReports(
  store: TriageStore,
  o: { states?: ReadonlySet<ReportState>; since?: number } = {},
): Promise<TriagedReport[]> {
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
        (o.since === undefined || filedAt(r.id) >= o.since),
    );
  const reports = await inBatches(wanted, async (r) => {
    const entry = await store.report(r.id);
    return entry === null ? null : { ...entry, id: r.id, state: r.state };
  });
  return reports
    .filter((r) => r !== null)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Every disposition recorded at or after `since`, oldest first. */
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
  feedback [list] [--new] [--acknowledged] [--escalated] [--since 7d] [--json]
  feedback ack <id> --yes [--json]
  feedback clear <id> --issue <url> --yes [--json]
  feedback clear <id> --dismissed "<reason>" --yes [--json]
  feedback clear <id> --escalated "<reason>" --yes [--json]
  feedback clear <id> (--issue <url> | --dismissed "<reason>") --resolve --yes [--json]
  feedback dispositions [--since 7d] [--json]`;

/**
 * Runs one feedback command, as `vizmode feedback` and the hosted
 * service's script both do, and returns its exit code: 0 when done, 1
 * when refused (the JSON says why and where the report stands), 2 for
 * a command given wrongly or a write without `--yes`.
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
      since: { type: "string" },
      json: { type: "boolean" },
    },
  });
  const from = since(values.since);
  if (from === false) {
    return usage("--since: give a span such as 7d, 12h or 30m, or a date");
  }
  if (positionals.length > 0) {
    return usage(`list takes no ${JSON.stringify(positionals[0])}`);
  }
  const chosen = (["new", "acknowledged", "escalated"] as const).filter(
    (s) => values[s] === true,
  );
  const reports = await listReports(store, {
    ...(chosen.length === 0 ? {} : { states: new Set(chosen) }),
    ...(from === undefined ? {} : { since: from }),
  });
  io.out(
    reports
      .map((r) =>
        values.json === true
          ? `${JSON.stringify(r)}\n`
          : formatReport(`${r.id}  ${r.state}  ${reportSubject(r)}`, r),
      )
      .join(""),
  );
  return 0;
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
    },
  });
  const from = since(values.since);
  if (from === false) {
    return usage("--since: give a span such as 7d, 12h or 30m, or a date");
  }
  if (positionals.length > 0) {
    return usage(`dispositions takes no ${JSON.stringify(positionals[0])}`);
  }
  const records = await listDispositions(store, from);
  io.out(
    records
      .map((r) =>
        values.json === true
          ? `${JSON.stringify(r)}\n`
          : `${r.at}  ${r.id}  ${describe(r)}\n`,
      )
      .join(""),
  );
  return 0;
}

/** A disposition in words, as `dispositions` prints it. */
function describe(r: DispositionRecord): string {
  const what =
    r.disposition === "issue"
      ? `issue ${r.issue ?? ""}`
      : `${r.disposition}: ${r.reason ?? ""}`;
  return r.escalated === undefined
    ? what
    : `${what}  (escalated ${r.escalated.at}: ${r.escalated.reason})`;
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
    : `cleared ${id}: ${describe(r)}; its report is deleted`;
}
