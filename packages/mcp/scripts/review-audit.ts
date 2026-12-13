/**
 * `review audit`: the billing audit trail (vizmode-auth's
 * src/audit/audit.ts, through src/review/review-audit.ts).
 *
 *     review audit [--log-only] [--json]
 *         verifies the chain end to end: the directory's log of every
 *         ledger entry, row by row, and then, unless --log-only, every
 *         person's own chain against it, visited through Cloudflare's
 *         API (production only); shows the anchors the bucket holds,
 *         each checked against the log, and the daily runs; and lists
 *         the discrepancies reconciliation recorded. Exits 1 when
 *         anything fails to verify: a break, an anchor that disagrees, a
 *         chain that disagrees with the log, or a ledger gone missing.
 *         Discrepancies are listed for you to judge; they don't change
 *         the exit.
 *     review audit run --yes
 *         the daily run now, as the schedule makes it at 03:17 UTC:
 *         today's anchor, and the day two days back reconciled with
 *         Stripe and ElevenLabs
 *     review audit tell --yes
 *         every person's object, visited through Cloudflare's API, tells
 *         the log the entries of its ledger it doesn't hold yet, as it
 *         would with its next change: for ledgers written before the log
 *         or whose last telling failed. Run before `review audit run`
 *         when `review audit` counts entries not yet told.
 */

import type * as Audit from "@vizmode/auth/audit";
import type { ReviewIo } from "./review.ts";

/** The options `review audit` reads. */
export interface AuditValues {
  readonly json?: boolean;
  readonly yes?: boolean;
  readonly "log-only"?: boolean;
}

export const AUDIT_USAGE = `       review audit [--log-only] [--json]
       review audit run --yes
       review audit tell --yes
`;

/** How long a 429 is waited out, in ms: the limit's minute, and a second. */
const LIMIT_WAIT_MS = 61_000;
const LIMIT_RETRIES = 3;

/** One batch of objects per call, as the route takes them. */
const BATCH = 100;

/** What the visit to people's objects found, summed over its batches. */
export interface People {
  readonly visited: number;
  readonly empty: number;
  readonly ledgers: number;
  readonly entries: number;
  readonly untold: number;
  /** Chains that break, or disagree with the log. */
  readonly failing: readonly Audit.PersonChecked[];
  /** Ledgers the log holds open that no object holds. */
  readonly missing: readonly string[];
  readonly failed: readonly string[];
}

export async function audit(
  sub: string | undefined,
  values: AuditValues,
  io: ReviewIo,
  usage: string,
): Promise<number> {
  const call = async (route: string, init: RequestInit = {}) => {
    for (let tries = 0; ; tries++) {
      const r = await io.fetch(`${io.origin}/review/audit${route}`, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          authorization: `Bearer ${io.token}`,
        },
      });
      if (r.status !== 429 || tries >= LIMIT_RETRIES) {
        return r;
      }
      io.err("the audit routes are limited; waiting a minute\n");
      await (io.wait ?? wait)(LIMIT_WAIT_MS);
    }
  };
  const post = (route: string, body: unknown) =>
    call(route, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const refused = async (r: Response) => {
    io.err(
      r.status === 404
        ? "refused: the review routes answer 404 to a wrong token, or where VIZMODE_REVIEW_TOKEN is not set\n"
        : `refused (${r.status}): ${(await r.text()).trim()}\n`,
    );
    return 1;
  };
  if (sub === "run") {
    if (values.yes !== true) {
      io.err(
        "the run writes today's anchor and records what it finds: add --yes\n",
      );
      return 2;
    }
    const r = await post("/run", {});
    if (!r.ok) {
      return refused(r);
    }
    const { runs } = (await r.json()) as { runs: Audit.Run[] };
    io.out(
      values.json === true
        ? `${JSON.stringify({ runs }, null, 2)}\n`
        : runs.map(runLine).join(""),
    );
    return 0;
  }
  if (sub === "tell") {
    if (values.yes !== true) {
      io.err(
        "the telling adds every untold entry to the log, which keeps it for good: add --yes\n",
      );
      return 2;
    }
    if (io.objects === undefined) {
      io.err(
        "people's objects are listed through Cloudflare's API, which a local stack has none of\n",
      );
      return 2;
    }
    let objects: string[];
    try {
      objects = await io.objects("people");
    } catch (err) {
      io.err(`listing the people failed: ${(err as Error).message}\n`);
      return 1;
    }
    let told = 0;
    const failed: string[] = [];
    for (let i = 0; i < objects.length; i += BATCH) {
      const t = await post("/tell", { objects: objects.slice(i, i + BATCH) });
      if (!t.ok) {
        return refused(t);
      }
      const got = (await t.json()) as Audit.Told;
      told += got.told;
      failed.push(...got.failed);
    }
    io.out(
      values.json === true
        ? `${JSON.stringify({ visited: objects.length, told, failed }, null, 2)}\n`
        : `told the log ${told.toLocaleString("en-US")} entries, from ${objects.length.toLocaleString("en-US")} records${failed.length === 0 ? "" : `; ${failed.length} could not be asked: ${failed.join("; ")}`}\n`,
    );
    return failed.length === 0 ? 0 : 1;
  }
  if (sub !== undefined) {
    io.err(`audit: no such command ${sub}\n${usage}`);
    return 2;
  }
  const r = await call("");
  if (!r.ok) {
    return refused(r);
  }
  const report = (await r.json()) as Audit.Report;
  let people: People | null = null;
  let unvisited: string | null = null;
  if (values["log-only"] === true) {
    unvisited = "not visited (--log-only)";
  } else if (io.objects === undefined) {
    unvisited =
      "not visited: they are listed through Cloudflare's API, which a local stack has none of";
  } else {
    let objects: string[];
    try {
      objects = await io.objects("people");
    } catch (err) {
      io.err(`listing the people failed: ${(err as Error).message}\n`);
      return 1;
    }
    const seen = new Set<string>();
    const failing: Audit.PersonChecked[] = [];
    const failed: string[] = [];
    let empty = 0;
    let entries = 0;
    let untold = 0;
    for (let i = 0; i < objects.length; i += BATCH) {
      const v = await post("/people", { objects: objects.slice(i, i + BATCH) });
      if (!v.ok) {
        return refused(v);
      }
      const got = (await v.json()) as Audit.Visited;
      empty += got.empty;
      failed.push(...got.failed);
      for (const c of got.ledgers) {
        seen.add(c.ledger);
        entries += c.entries;
        untold += c.untold;
        if (c.broken !== null || c.agrees === false) {
          failing.push(c);
        }
      }
    }
    people = {
      visited: objects.length,
      empty,
      ledgers: seen.size,
      entries,
      untold,
      failing,
      missing: report.open.filter((l) => !seen.has(l)),
      failed,
    };
  }
  const ok =
    report.log.broken.length === 0 &&
    report.anchorFailures === 0 &&
    (people === null ||
      (people.failing.length === 0 &&
        people.missing.length === 0 &&
        people.failed.length === 0));
  if (values.json === true) {
    const { open: _, ...shown } = report;
    io.out(`${JSON.stringify({ ...shown, people, ok }, null, 2)}\n`);
  } else {
    io.out(formatAudit(report, people, unvisited));
  }
  return ok ? 0 : 1;
}

/** The report as `review audit` prints it. */
export function formatAudit(
  report: Audit.Report,
  people: People | null,
  unvisited: string | null,
): string {
  const n = (x: number) => x.toLocaleString("en-US");
  const short = (h: string) => `${h.slice(0, 12)}…`;
  const lines: string[] = [];
  const { log } = report;
  lines.push(
    `log: ${n(log.rows)} rows, ${n(log.ledgers)} ledgers (${n(log.closed)} closed); head row ${log.head.n}, ${short(log.head.logHash)}`,
  );
  if (log.broken.length === 0) {
    lines.push("  verified end to end: every row and every entry holds");
  } else {
    lines.push(`  BROKEN, first at row ${log.broken[0]!.n}:`);
    for (const b of log.broken) {
      lines.push(
        `    row ${b.n}, ledger ${short(b.ledger)} #${b.seq}: ${b.reason}`,
      );
    }
  }
  if (people === null) {
    lines.push(`people's own chains: ${unvisited ?? "not visited"}`);
  } else {
    lines.push(
      `people's own chains: ${n(people.visited)} records visited, ${n(people.ledgers)} ledgers, ${n(people.entries)} entries` +
        (people.untold > 0
          ? `, ${n(people.untold)} not yet told to the log`
          : ""),
    );
    if (
      people.failing.length === 0 &&
      people.missing.length === 0 &&
      people.failed.length === 0
    ) {
      lines.push("  every chain verifies and agrees with the log");
    }
    for (const c of people.failing) {
      lines.push(
        `  ledger ${short(c.ledger)}: ${
          c.broken !== null
            ? `breaks at #${c.broken.seq}: ${c.broken.reason}`
            : (c.disagreement ?? "disagrees with the log")
        }`,
      );
    }
    for (const l of people.missing) {
      lines.push(
        `  ledger ${short(l)}: the log holds it open, and no record holds it: its ledger was removed`,
      );
    }
    if (people.failed.length > 0) {
      lines.push(
        `  ${n(people.failed.length)} records could not be asked: ${[...new Set(people.failed)].join("; ")}`,
      );
    }
  }
  if (!report.bucket) {
    lines.push(
      "anchors: none: the AUDIT_ANCHORS bucket is not bound (packages/auth/README.md, Billing)",
    );
  } else if (report.anchorCount === 0) {
    lines.push("anchors: the bucket holds none yet");
  } else {
    lines.push(
      `anchors: ${n(report.anchorCount)} in the bucket, ${
        report.anchorFailures === 0
          ? "every one matching the log"
          : `${n(report.anchorFailures)} NOT matching the log`
      }; the latest:`,
    );
    for (const a of report.anchors.slice(0, 7)) {
      lines.push(`  ${a.day}  row ${a.n}  ${short(a.logHash)}  ${a.check}`);
    }
  }
  if (report.runs.length === 0) {
    lines.push("runs: none yet");
  } else {
    lines.push("runs:");
    lines.push(...report.runs.map((r) => `  ${runLine(r).trimEnd()}`));
  }
  if (report.discrepancies.length === 0) {
    lines.push("discrepancies: none");
  } else {
    lines.push(
      `discrepancies (${report.discrepancies.length}, the newest first; recorded, not acted on):`,
    );
    for (const d of report.discrepancies) {
      lines.push(
        `  ${new Date(d.foundAt).toISOString().slice(0, 10)} ${d.source}${d.day === null ? "" : ` ${d.day}`}${d.subject === null ? "" : ` ${d.subject.length === 64 ? short(d.subject) : d.subject}`}: ${d.detail}`,
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

function runLine(r: Audit.Run): string {
  return `${r.day} ${r.part.padEnd(6)} ${r.state.padEnd(13)} ${r.detail}\n`;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
