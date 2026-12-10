/**
 * `review posters`: the posters of kept revisions (src/poster/
 * poster-backfill.ts), each a story's picture in the gallery, on its
 * page and in series, dark and light, as a page's theme picks.
 *
 *     review posters [status] [--json]
 *         how many revisions kept for the gallery or for a link have
 *         both posters, and each that lacks one, with the looks it lacks
 *     review posters backfill (--dry-run | --yes) [--json]
 *         draws each look a revision lacks from the revision's own
 *         content, as its story's poster is drawn, and keeps it under
 *         the revision, one revision a request; a revision with both is
 *         never touched. --dry-run asks each whether it could be drawn
 *         and draws nothing. Exits 1 if any could not be drawn.
 */

import type { ReviewIo } from "./review.ts";

export const POSTERS_USAGE = `       review posters [status] [--json]
       review posters backfill (--dry-run | --yes) [--json]
`;

/** The options `review posters` reads. */
export interface PostersValues {
  readonly json?: boolean;
  readonly yes?: boolean;
  readonly "dry-run"?: boolean;
}

type Look = "dark" | "light";

/** A kept revision lacking a look, as GET /review/posters answers. */
interface Missing {
  readonly kind: "published" | "shared";
  readonly storyId: string;
  readonly revision: string;
  readonly looks: readonly Look[];
}

interface Found {
  readonly whole: number;
  readonly missing: readonly Missing[];
}

/** What POST /review/posters/draw answers. */
interface Drawn {
  readonly drawn: readonly Look[];
  readonly lacked: readonly Look[];
  readonly bytes: Partial<Record<Look, number>>;
}

function lineOf(m: Missing): string {
  return `${m.kind} ${m.storyId} at ${m.revision}: no ${m.looks.join(" or ")} poster`;
}

export async function posters(
  sub: string | undefined,
  values: PostersValues,
  io: ReviewIo,
  usage: string,
): Promise<number> {
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/posters${route}`, {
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
  if (sub !== undefined && sub !== "status" && sub !== "backfill") {
    io.err(usage);
    return 2;
  }
  const dryRun = values["dry-run"] === true;
  if (sub === "backfill" && !dryRun && values.yes !== true) {
    io.err("backfill draws and keeps posters: add --yes, or --dry-run\n");
    return 2;
  }
  const r = await call("");
  if (!r.ok) {
    return refused(r);
  }
  const found = (await r.json()) as Found;
  if (sub !== "backfill") {
    io.out(
      values.json === true
        ? `${JSON.stringify(found, null, 2)}\n`
        : `${found.whole} revisions have both posters; ${found.missing.length} lack one\n${found.missing
            .map((m) => `  ${lineOf(m)}\n`)
            .join("")}`,
    );
    return 0;
  }
  const results: (Missing & { readonly outcome: Drawn | string })[] = [];
  let failed = 0;
  for (const m of found.missing) {
    const d = await call("/draw", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: m.kind,
        storyId: m.storyId,
        revision: m.revision,
        dryRun,
      }),
    });
    const outcome = d.ok
      ? ((await d.json()) as Drawn)
      : `refused (${d.status}): ${(await d.text()).trim()}`;
    if (typeof outcome === "string") {
      failed++;
    }
    results.push({ ...m, outcome });
    if (values.json !== true) {
      io.out(
        typeof outcome === "string"
          ? `${lineOf(m)}; ${outcome}\n`
          : outcome.lacked.length === 0
            ? `${m.kind} ${m.storyId} at ${m.revision}: has both by now; untouched\n`
            : dryRun
              ? `${lineOf(m)}; would draw ${outcome.lacked.join(" and ")}\n`
              : `${lineOf(m)}; drew ${outcome.drawn
                  .map((look) => `${look} (${outcome.bytes[look]} bytes)`)
                  .join(" and ")}\n`,
      );
    }
  }
  const drawn = results.filter(
    (x) => typeof x.outcome !== "string" && x.outcome.drawn.length > 0,
  ).length;
  if (values.json === true) {
    io.out(
      `${JSON.stringify({ whole: found.whole, dryRun, results }, null, 2)}\n`,
    );
  } else {
    io.out(
      `${dryRun ? "dry run: " : ""}${found.whole} revisions had both posters and were left alone; ${found.missing.length} lacked one: ${
        dryRun
          ? `${found.missing.length - failed} could be drawn`
          : `${drawn} drawn`
      }${failed > 0 ? `, ${failed} could not be` : ""}\n`,
    );
  }
  return failed > 0 ? 1 : 0;
}
