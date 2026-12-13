/**
 * The audit trail's operations (audit.ts): appending what a ledger
 * tells to the directory's log, verifying the log, writing and checking
 * the daily anchor, reconciling, and, in each PersonDomain, what to
 * tell and how its own chain stands against the log.
 */

import type { StripeApi } from "../billing/stripe.ts";
import { objectsOf } from "../census/census-ops.ts";
import type { Env } from "../cloudflare.ts";
import type * as Credits from "../credits/credits.ts";
import {
  GENESIS,
  checkEntry,
  ledgerOfChain,
  verifyChain,
} from "../credits/credits-chain.ts";
import * as CreditsSql from "../credits/credits-sql.ts";
import type * as Audit from "./audit.ts";
import {
  EMPTY,
  TELL_BATCH,
  anchorKey,
  dayOf,
  dayStart,
  logHashOf,
  reconciledDay,
} from "./audit.ts";
import {
  reconcileStripe,
  reconcileVoice,
  stripeSpan,
} from "./audit-reconcile.ts";
import * as AuditSql from "./audit-sql.ts";

// ---- The directory's log ----

/**
 * Appends what a ledger tells, in order: each entry not yet logged,
 * linked to the log's last row. It is checked as it comes: that it
 * hashes to its hash, and links to the last entry logged of its
 * ledger. One that doesn't is logged anyway, as told, and the break is
 * recorded as a discrepancy; one told again with another hash than the
 * log holds is not logged again, and is recorded. Run in one
 * transaction (DirectoryDomain).
 */
export function record(
  sql: SqlStorage,
  ledger: string,
  entries: readonly Audit.Entry[],
  now: number,
): Audit.Recorded {
  let head = AuditSql.selectHead(sql) ?? EMPTY;
  let last = AuditSql.selectLedgerHead(sql, ledger) ?? null;
  let appended = 0;
  const found = (detail: string) =>
    AuditSql.insertDiscrepancy(
      sql,
      { source: "chain", day: dayOf(now), subject: ledger, detail },
      now,
    );
  if (AuditSql.isClosed(sql, ledger)) {
    found("entries were told after the ledger was closed; not logged");
    return { seq: last?.seq ?? 0, hash: last?.hash ?? GENESIS, appended };
  }
  for (const e of entries) {
    const had = AuditSql.selectLogged(sql, ledger, e.seq);
    if (had !== undefined) {
      if (had.hash !== e.hash) {
        found(
          `#${e.seq} was told again with another hash than the log holds: the entry changed after it was told`,
        );
      }
      continue;
    }
    if (last !== null && e.seq < last.seq) {
      found(`#${e.seq} was told after #${last.seq}; not logged`);
      continue;
    }
    const broken = checkEntry(ledger, e, last);
    if (broken !== null) {
      found(`#${broken.seq} as told: ${broken.reason}`);
    }
    const row: Audit.Row = {
      ...e,
      n: head.n + 1,
      toldAt: now,
      event: "entry",
      ledger,
      logPrev: head.logHash,
      logHash: "",
    };
    const logHash = logHashOf(row);
    AuditSql.insertRow(sql, { ...row, logHash });
    head = { n: row.n, logHash };
    last = { seq: e.seq, hash: e.hash };
    appended++;
  }
  return { seq: last?.seq ?? 0, hash: last?.hash ?? GENESIS, appended };
}

/**
 * A ledger closed, as its account is deleted: the last entry the log
 * holds of it, so the log says why it ends there. Once.
 */
export function close(sql: SqlStorage, ledger: string, now: number): boolean {
  if (AuditSql.isClosed(sql, ledger)) {
    return false;
  }
  const head = AuditSql.selectHead(sql) ?? EMPTY;
  const last = AuditSql.selectLedgerHead(sql, ledger);
  const row: Audit.Row = {
    n: head.n + 1,
    toldAt: now,
    event: "close",
    ledger,
    seq: last?.seq ?? 0,
    at: now,
    kind: "close",
    pot: "",
    month: "",
    chars: 0,
    cents: null,
    paymentIntent: null,
    note: null,
    lot: null,
    expiresAt: null,
    prevHash: last?.hash ?? GENESIS,
    hash: last?.hash ?? GENESIS,
    logPrev: head.logHash,
    logHash: "",
  };
  AuditSql.insertRow(sql, { ...row, logHash: logHashOf(row) });
  return true;
}

/** How many breaks verification lists before it only counts. */
const BREAKS_SHOWN = 10;

/** How many rows of the log are read at a time. */
const PAGE = 500;

/**
 * The log verified end to end: every row in place, linked to the row
 * before and hashing to its hash; every entry hashing to its own hash
 * and linked to the last entry of its ledger before it; nothing after a
 * ledger closed. Only reads.
 */
export function verifyLog(sql: SqlStorage): Audit.LogVerified {
  const broken: Audit.LogVerified["broken"][number][] = [];
  const lastOf = new Map<string, { seq: number; hash: string }>();
  const closed = new Set<string>();
  let prev: Audit.Head = EMPTY;
  let total = 0;
  const fail = (r: Audit.Row, reason: string) => {
    if (broken.length < BREAKS_SHOWN) {
      broken.push({ n: r.n, ledger: r.ledger, seq: r.seq, reason });
    }
  };
  while (true) {
    const page = AuditSql.selectRows(sql, prev.n, PAGE);
    for (const r of page) {
      total++;
      if (r.n !== prev.n + 1) {
        fail(r, `rows ${prev.n + 1}–${r.n - 1} are missing before it`);
      } else if (r.logPrev !== prev.logHash) {
        fail(r, `it links to another row than ${prev.n}: a row was changed`);
      }
      if (logHashOf(r) !== r.logHash) {
        fail(r, "changed: the row no longer hashes to its hash");
      }
      const last = lastOf.get(r.ledger) ?? null;
      if (closed.has(r.ledger)) {
        fail(r, "it follows its ledger's close");
      }
      if (r.event === "close") {
        closed.add(r.ledger);
        if (r.seq !== (last?.seq ?? 0) || r.hash !== (last?.hash ?? GENESIS)) {
          fail(r, "the close names another last entry than the log holds");
        }
      } else {
        const e = checkEntry(r.ledger, r as unknown as Credits.Entry, last);
        if (e !== null) {
          fail(r, `#${e.seq}: ${e.reason}`);
        }
        lastOf.set(r.ledger, { seq: r.seq, hash: r.hash });
      }
      prev = { n: r.n, logHash: r.logHash };
    }
    if (page.length < PAGE) {
      break;
    }
  }
  const failures = broken.length;
  return {
    rows: total,
    ledgers: lastOf.size + [...closed].filter((l) => !lastOf.has(l)).length,
    closed: closed.size,
    head: prev,
    broken: failures === 0 ? [] : broken,
  };
}

// ---- The anchor ----

/**
 * The bucket the anchors are written to, under a bucket lock: R2's
 * binding, as far as the anchor uses it, so the tests can fake it.
 */
export interface AnchorBucket {
  put(
    key: string,
    value: string,
    options: {
      readonly onlyIf: Headers;
      readonly httpMetadata: { readonly contentType: string };
    },
  ): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  list(options: {
    readonly prefix: string;
    readonly cursor?: string;
  }): Promise<{
    readonly objects: readonly { readonly key: string }[];
    readonly truncated: boolean;
    readonly cursor?: string;
  }>;
}

/**
 * Writes today's anchor: the log's head, and how many ledgers and
 * entries it holds, never anything that names anyone. Written once a
 * day, under `If-None-Match: *`, so it never replaces one: a second
 * run the same day finds the first and leaves it, and the bucket's lock
 * refuses any overwrite or delete in any case (R2's bucket locks:
 * "changes to protected objects are blocked ... This includes
 * overwrites, deletes"). With no bucket bound, says so and writes
 * nothing.
 */
export async function anchor(
  sql: SqlStorage,
  bucket: AnchorBucket | undefined,
  now: number,
): Promise<Audit.Run> {
  const day = dayOf(now);
  const run = (state: Audit.Run["state"], detail: string): Audit.Run => {
    const r: Audit.Run = { day, part: "anchor", at: now, state, detail };
    AuditSql.upsertRun(sql, r);
    return r;
  };
  if (bucket === undefined) {
    return run(
      "unbound",
      "no anchor written: the AUDIT_ANCHORS bucket is not bound (packages/auth/README.md, Billing)",
    );
  }
  const head = AuditSql.selectHead(sql) ?? EMPTY;
  const counts = AuditSql.selectCounts(sql);
  const body: Audit.Anchor = {
    version: "vizmode.anchor.1",
    day,
    n: head.n,
    logHash: head.logHash,
    ledgers: counts.ledgers ?? 0,
    entries: counts.entries ?? 0,
    at: new Date(now).toISOString(),
  };
  const key = anchorKey(day);
  try {
    const written = await bucket.put(key, JSON.stringify(body), {
      onlyIf: new Headers({ "if-none-match": "*" }),
      httpMetadata: { contentType: "application/json" },
    });
    if (written !== null) {
      return run("written", `${key}: row ${head.n}, ${head.logHash}`);
    }
  } catch (err) {
    // A locked object refuses a write before its precondition is
    // checked (R2's bucket locks, "Notes"), so one already there may
    // answer either way: look before calling it a failure.
    const there = await bucket.get(key).catch(() => null);
    if (there === null) {
      return run(
        "failed",
        `${key} could not be written: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return run("exists", `${key} was already written today; left as it is`);
}

/** How many anchors the report shows; all are checked. */
const ANCHORS_SHOWN = 30;

/**
 * Every anchor in the bucket, checked against the log: the row it names
 * must be there with the hash it names. One that disagrees means the
 * log was changed after the anchor was written, and is recorded as a
 * discrepancy. Only reads the bucket.
 */
export async function checkAnchors(
  sql: SqlStorage,
  bucket: AnchorBucket,
  now: number,
): Promise<{
  readonly anchors: Audit.AnchorChecked[];
  readonly count: number;
  readonly failures: number;
}> {
  const keys: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await bucket.list({
      prefix: "anchors/",
      ...(cursor === undefined ? {} : { cursor }),
    });
    keys.push(...page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor !== undefined);
  keys.sort().reverse();
  const checked: Audit.AnchorChecked[] = [];
  let failures = 0;
  for (const key of keys) {
    const got = await bucket.get(key);
    let a: Partial<Audit.Anchor> = {};
    try {
      a = JSON.parse((await got?.text()) ?? "{}") as Partial<Audit.Anchor>;
    } catch {
      a = {};
    }
    const check = checkAnchor(sql, key, a);
    if (check !== "matches") {
      failures++;
      AuditSql.insertDiscrepancy(
        sql,
        { source: "anchor", day: a.day ?? null, subject: key, detail: check },
        now,
      );
    }
    if (checked.length < ANCHORS_SHOWN) {
      checked.push({
        day: typeof a.day === "string" ? a.day : key,
        n: typeof a.n === "number" ? a.n : -1,
        logHash: typeof a.logHash === "string" ? a.logHash : "",
        check,
      });
    }
  }
  return { anchors: checked, count: keys.length, failures };
}

function checkAnchor(
  sql: SqlStorage,
  key: string,
  a: Partial<Audit.Anchor>,
): string {
  if (
    a.version !== "vizmode.anchor.1" ||
    typeof a.n !== "number" ||
    typeof a.logHash !== "string" ||
    typeof a.day !== "string"
  ) {
    return "not an anchor";
  }
  if (key !== anchorKey(a.day)) {
    return `it names ${a.day}, under another day's key`;
  }
  if (a.n === 0) {
    return a.logHash === GENESIS
      ? "matches"
      : "an empty log's anchor with a hash";
  }
  const row = AuditSql.selectRow(sql, a.n);
  if (row === undefined) {
    return `the log has no row ${a.n}: rows were removed after it was written`;
  }
  return row.logHash === a.logHash
    ? "matches"
    : `row ${a.n} no longer hashes as anchored: the log was changed after ${a.day}`;
}

// ---- Reconciliation ----

/**
 * Reconciles a day's payments with Stripe's balance transactions
 * (audit-reconcile.ts), and records what it found. With billing off,
 * skipped: no money moves.
 */
export async function reconcileWithStripe(
  sql: SqlStorage,
  api: StripeApi | null,
  day: string,
  now: number,
): Promise<Audit.Run> {
  const run = (state: Audit.Run["state"], detail: string): Audit.Run => {
    const r: Audit.Run = { day, part: "stripe", at: now, state, detail };
    AuditSql.upsertRun(sql, r);
    return r;
  };
  if (api === null) {
    return run("skipped", "billing is off");
  }
  const { from, to } = stripeSpan(day);
  let moves;
  try {
    moves = await api.balanceTransactions(from, to);
  } catch (err) {
    return run(
      "failed",
      `Stripe could not be asked: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const entries = AuditSql.selectEntriesIn(sql, from, to);
  const { compared, findings } = reconcileStripe(day, moves, entries);
  for (const f of findings) {
    AuditSql.insertDiscrepancy(sql, f, now);
  }
  return findings.length === 0
    ? run("matched", `${compared} payments compared; all agree`)
    : run(
        "discrepancies",
        `${compared} payments compared; ${findings.length} differences`,
      );
}

/** Reconciles a day's voice with what ElevenLabs billed, and records it. */
export function reconcileWithVoice(
  sql: SqlStorage,
  billed: Audit.VoiceBilled,
  now: number,
): Audit.Run {
  const from = dayStart(billed.day);
  const entries = AuditSql.selectEntriesIn(sql, from, from + 86_400_000);
  const { state, detail, finding } = reconcileVoice(billed, entries);
  if (finding !== null) {
    AuditSql.insertDiscrepancy(sql, finding, now);
  }
  const r: Audit.Run = {
    day: billed.day,
    part: "voice",
    at: now,
    state,
    detail,
  };
  AuditSql.upsertRun(sql, r);
  return r;
}

/**
 * The daily run: today's anchor, then the reconciliation of the day
 * two days back (reconciledDay) with Stripe and, when vizmode-mcp
 * could say what ElevenLabs billed, with the voice. Each part records
 * its run; none stops another.
 */
export async function daily(
  sql: SqlStorage,
  bucket: AnchorBucket | undefined,
  api: StripeApi | null,
  voice: Audit.VoiceBilled | null,
  now: number,
): Promise<Audit.Run[]> {
  const runs = [
    await anchor(sql, bucket, now),
    await reconcileWithStripe(sql, api, reconciledDay(now), now),
  ];
  if (voice !== null) {
    runs.push(reconcileWithVoice(sql, voice, now));
  }
  return runs;
}

/** How many runs and discrepancies the report lists. */
const RUNS_SHOWN = 21;
const DISCREPANCIES_SHOWN = 100;

/**
 * What `review audit` shows: the log verified, the anchors in the
 * bucket checked against it, the latest runs and discrepancies, and the
 * ledgers the log holds open, for the visit to people's objects to find
 * any missing.
 */
export async function report(
  sql: SqlStorage,
  bucket: AnchorBucket | undefined,
  now: number,
): Promise<Audit.Report> {
  const log = verifyLog(sql);
  for (const b of log.broken) {
    AuditSql.insertDiscrepancy(
      sql,
      {
        source: "chain",
        day: null,
        subject: b.ledger,
        detail: `log row ${b.n} (#${b.seq}): ${b.reason}`,
      },
      now,
    );
  }
  const anchors =
    bucket === undefined
      ? { anchors: [], count: 0, failures: 0 }
      : await checkAnchors(sql, bucket, now);
  return {
    log,
    bucket: bucket !== undefined,
    anchors: anchors.anchors,
    anchorCount: anchors.count,
    anchorFailures: anchors.failures,
    runs: AuditSql.selectRuns(sql, RUNS_SHOWN),
    discrepancies: AuditSql.selectDiscrepancies(sql, DISCREPANCIES_SHOWN),
    open: AuditSql.selectOpen(sql),
  };
}

/**
 * One batch of `review audit`'s visit: each person's object checks its
 * own chain against the log (PersonDomain's auditCheck). Answers what
 * each ledger said, by its pseudonym, and each failure's reason without
 * the object it was.
 */
export async function visitPeople(
  env: Pick<Env, "PersonDomain">,
  objects: unknown,
): Promise<Audit.Visited> {
  const ids = objectsOf(objects);
  const ledgers: Audit.PersonChecked[] = [];
  const failed: string[] = [];
  let empty = 0;
  for (const id of ids) {
    try {
      const checked = await env.PersonDomain.get(
        env.PersonDomain.idFromString(id),
      ).auditCheck();
      if (checked === null) {
        empty++;
      } else {
        ledgers.push(checked);
      }
    } catch (err) {
      failed.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { visited: ids.length, empty, ledgers, failed };
}

/**
 * One batch of `review audit tell`: each person's object tells the log
 * every entry of its ledger the log doesn't hold yet (PersonDomain's
 * auditTell), as it would with its next change: for ledgers written
 * before the log, or whose last telling failed.
 */
export async function tellPeople(
  env: Pick<Env, "PersonDomain">,
  objects: unknown,
): Promise<Audit.Told> {
  const ids = objectsOf(objects);
  const failed: string[] = [];
  let told = 0;
  for (const id of ids) {
    try {
      told += await env.PersonDomain.get(
        env.PersonDomain.idFromString(id),
      ).auditTell();
    } catch (err) {
      failed.push(err instanceof Error ? err.message : String(err));
    }
  }
  return { visited: ids.length, told, failed };
}

// ---- In each PersonDomain ----

/** The ledger's entries the log doesn't hold yet, a batch of them. */
export function untold(sql: SqlStorage): {
  readonly ledger: string;
  readonly entries: Audit.Entry[];
} | null {
  const told = AuditSql.selectTold(sql);
  const entries = CreditsSql.selectEntriesAfter(
    sql,
    told?.seq ?? 0,
    TELL_BATCH,
  );
  const ledger = CreditsSql.selectLedger(sql);
  if (entries.length === 0 || ledger === undefined) {
    return null;
  }
  return {
    ledger,
    entries: entries.map(({ personId: _, ...e }) => e as Audit.Entry),
  };
}

/**
 * Tells the log every entry it doesn't hold, a batch at a time, through
 * `record` (the directory's auditRecord), keeping what it then holds.
 * Stops when the log takes less than was told (a ledger it holds
 * closed): telling again would only be refused again. Answers how many
 * entries the log took.
 */
export async function tellLedger(
  sql: SqlStorage,
  record: (
    ledger: string,
    entries: Audit.Entry[],
  ) => Audit.Recorded | Promise<Audit.Recorded>,
): Promise<number> {
  let taken = 0;
  while (true) {
    const batch = untold(sql);
    if (batch === null) {
      return taken;
    }
    const recorded = await record(batch.ledger, batch.entries);
    told(sql, batch.ledger, recorded);
    taken += recorded.appended;
    if (recorded.seq < batch.entries[batch.entries.length - 1]!.seq) {
      return taken;
    }
  }
}

/** Keeps what the log now holds of the ledger. */
export function told(
  sql: SqlStorage,
  ledger: string,
  recorded: Audit.Recorded,
): void {
  AuditSql.upsertTold(sql, { ledger, seq: recorded.seq, hash: recorded.hash });
}

/**
 * The object's own chain verified, and set against the last entry the
 * log holds of it: that entry must be in the chain with the same hash,
 * so every entry up to it is as the log holds it. Only reads.
 */
export function checkPerson(
  sql: SqlStorage,
  logged: { readonly seq: number; readonly hash: string } | null,
): Audit.PersonChecked | null {
  const chain = CreditsSql.selectChain(sql);
  const ledger = ledgerOfChain(chain);
  if (ledger === null) {
    return logged === null
      ? null
      : {
          ledger: "",
          entries: 0,
          broken: null,
          agrees: false,
          disagreement: `the log holds #${logged.seq} of it, and it holds no entries`,
          untold: 0,
        };
  }
  const verified = verifyChain(ledger, chain);
  let agrees: boolean | null = null;
  let disagreement: string | null = null;
  if (logged !== null) {
    const at = chain.find((e) => e.seq === logged.seq);
    agrees = at !== undefined && at.hash === logged.hash;
    disagreement = agrees
      ? null
      : at === undefined
        ? `the log holds #${logged.seq} of it, which it no longer has: entries were removed`
        : `#${logged.seq} differs from the log's: it was changed after it was told`;
  }
  return {
    ledger,
    entries: chain.length,
    broken: verified.broken,
    agrees,
    disagreement,
    untold: chain.filter((e) => e.seq > (logged?.seq ?? 0)).length,
  };
}
