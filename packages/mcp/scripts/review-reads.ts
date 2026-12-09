/**
 * `review reads`: the read model (src/reads/, src/mirror/), the global
 * D1 every page of the site reads, which the PublicDomain mirrors.
 *
 *     review reads [status] [--json]
 *         what waits in the PublicDomain's outbox: entities not yet
 *         written to D1, those failing, and edge tags not yet purged
 *     review reads backfill --yes
 *         marks every entity the PublicDomain holds rows of, then every
 *         one the read model holds rows of, a page at a time, and
 *         writes each to D1 as the PublicDomain holds it now (a row it
 *         no longer has is deleted), until both sides are covered and
 *         the outbox is empty. Marking twice marks once and each write
 *         writes what the writer holds, so it is safe to run again at
 *         any time; run once after the deploy that adds the read model,
 *         before turning the site's edge cache on.
 *     review reads verify [--json]
 *         compares the read model to the PublicDomain, entity by
 *         entity, from both sides, and lists each that differs; an
 *         entity the outbox is still writing is skipped. Changes
 *         nothing. Exits 1 when anything differs.
 */

import type { ReviewIo } from "./review.ts";

export const READS_USAGE = `       review reads [status] [--json]
       review reads backfill --yes
       review reads verify [--json]
`;

/** The options `review reads` reads. */
export interface ReadsValues {
  readonly json?: boolean;
  readonly yes?: boolean;
}

/** A step of the backfill or the verification, as the route answers. */
interface Step {
  readonly keys: number;
  readonly next: string | null;
  readonly waiting: { readonly dirty: number; readonly purges: number };
  readonly differences: readonly string[];
}

/** Steps a side takes at most, so a cursor that never ends stops. */
const MAX_STEPS = 10_000;

export async function reads(
  sub: string | undefined,
  values: ReadsValues,
  io: ReviewIo,
  usage: string,
): Promise<number> {
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/reads${route}`, {
      ...init,
      headers: {
        ...(init.headers as Record<string, string> | undefined),
        authorization: `Bearer ${io.token}`,
      },
    });
  const refused = async (r: Response) => {
    io.err(`refused (${r.status}): ${(await r.text()).trim()}\n`);
    return 1;
  };
  if (sub === undefined || sub === "status") {
    const r = await call("");
    if (!r.ok) {
      return refused(r);
    }
    const status = (await r.json()) as {
      dirty: number;
      purges: number;
      failing: number;
      next: number | null;
    };
    io.out(
      values.json === true
        ? `${JSON.stringify(status, null, 2)}\n`
        : `waiting: ${status.dirty} entities (${status.failing} failing), ${status.purges} edge tags${
            status.next === null
              ? ""
              : `; next try ${new Date(status.next).toISOString()}`
          }\n`,
    );
    return 0;
  }
  if (sub !== "backfill" && sub !== "verify") {
    io.err(usage);
    return 2;
  }
  if (sub === "backfill" && values.yes !== true) {
    io.err("backfill writes the read model: add --yes\n");
    return 2;
  }
  const differences: string[] = [];
  let keys = 0;
  let last: Step | null = null;
  for (const side of ["writer", "read-model"] as const) {
    let cursor = "";
    for (let i = 0; i < MAX_STEPS; i++) {
      const r = await call(`/${sub}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ side, cursor }),
      });
      if (!r.ok) {
        return refused(r);
      }
      const step = (await r.json()) as Step;
      last = step;
      keys += step.keys;
      differences.push(...step.differences);
      if (values.json !== true) {
        io.out(
          `${side}: ${step.keys} entities${
            sub === "verify" && step.differences.length > 0
              ? `, ${step.differences.length} differ`
              : ""
          }\n`,
        );
      }
      if (step.next === null) {
        break;
      }
      cursor = step.next;
    }
  }
  if (values.json === true) {
    io.out(
      `${JSON.stringify({ keys, waiting: last?.waiting ?? null, differences }, null, 2)}\n`,
    );
  } else {
    for (const d of differences) {
      io.out(`differs: ${d}\n`);
    }
    io.out(
      `${sub === "backfill" ? "written" : "compared"}: ${keys} entities; ${
        sub === "verify" ? `${differences.length} differ; ` : ""
      }waiting: ${last?.waiting.dirty ?? 0} entities, ${last?.waiting.purges ?? 0} edge tags\n`,
    );
  }
  return sub === "verify" && differences.length > 0 ? 1 : 0;
}
