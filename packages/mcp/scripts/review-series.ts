/**
 * `review series`: series in review, one series and its stories, and
 * the curated studio's own series, made, ordered and deleted by hand
 * (src/review/review-series.ts). A series is approved, held or declined
 * as a story is, by its page's id: `review approve <page> --yes`.
 *
 *     review series [list] [--state in-review] [--json]
 *     review series show <page> [--json]
 *     review series create --title "…" --description "…" [--category <id>]
 *             [--cover <gallery id>] <gallery ids in order…> --yes
 *     review series order <page> <gallery ids in order…> --yes
 *     review series words <page> [--title "…"] [--description "…"] --yes
 *     review series delete <page> --yes
 *
 * `words` changes a curated series' title or description and sends
 * them to review as a person's new words go: the gallery shows the
 * approved words until `review approve <page> --yes`.
 */

import type { ReviewIo } from "./review.ts";

/** A series as the routes answer it (review-series.ts's SeriesShown). */
export interface SeriesShown {
  readonly kind: "series";
  readonly page: string;
  readonly author: string;
  readonly curated: boolean;
  readonly shared: boolean;
  readonly state: string | null;
  readonly entry: {
    readonly title: string;
    readonly description: string;
  } | null;
  readonly change: {
    readonly state: string;
    readonly entry: { readonly title: string; readonly description: string };
    readonly reason: string | null;
  } | null;
  readonly reason: string | null;
  readonly submittedAt: string | null;
  readonly live: {
    readonly title: string;
    readonly description: string | null;
    readonly category: string | null;
  } | null;
  readonly stories: readonly {
    readonly galleryId: string | null;
    readonly title: string | null;
    readonly state: string | null;
  }[];
  readonly verdicts?: readonly {
    readonly source: string;
    readonly decision: string;
    readonly applied: boolean;
    readonly reason: string | null;
    readonly decidedAt: number;
  }[];
}

/** The options `review series` reads. */
export interface SeriesValues {
  readonly state?: string;
  readonly json?: boolean;
  readonly yes?: boolean;
  readonly title?: string;
  readonly description?: string;
  readonly category?: string;
  readonly cover?: string;
  readonly origin?: string;
  readonly local?: boolean;
}

export const SERIES_USAGE = `       review series [list] [--state in-review|held|published|declined] [--json]
       review series show <page> [--json]
       review series create --title "…" --description "…" [--category <id>] [--cover <gallery id>] <gallery ids…> --yes
       review series order <page> <gallery ids…> --yes
       review series words <page> [--title "…"] [--description "…"] --yes
       review series delete <page> --yes
`;

const ID = /^[\w-]{1,64}$/;

/** One line of a list: its page, state, title and size. */
export function seriesLine(s: SeriesShown): string {
  const title = s.change?.entry.title ?? s.entry?.title ?? s.live?.title ?? "";
  const published = s.stories.filter((x) => x.state === "published").length;
  const change =
    s.change === null
      ? ""
      : ` · new words ${s.change.state}${s.change.reason === null ? "" : ` (${s.change.reason})`}`;
  const why = s.reason === null ? "" : ` · ${s.reason}`;
  return `${s.page}  series  ${s.state ?? "not submitted"}  "${title}"  ${s.stories.length} stories, ${published} published${s.curated ? " · curated" : ""}${why}${change}\n`;
}

/** A series in full: its words, its stories in order, and the decisions. */
export function seriesText(s: SeriesShown): string {
  const words = s.change?.entry ?? s.entry;
  return [
    `${s.page}: series, ${s.state ?? "not submitted"}${s.reason === null ? "" : ` (${s.reason})`}${s.shared ? " · shared by link" : ""}`,
    ...(s.change === null
      ? []
      : [
          `new words for the published series, ${s.change.state}; the gallery shows the approved words until they are approved`,
        ]),
    `title: ${words?.title ?? s.live?.title ?? ""}`,
    `description: ${words?.description ?? s.live?.description ?? ""}`,
    ...(s.change === null || s.entry === null
      ? []
      : [`approved: "${s.entry.title}" · ${s.entry.description}`]),
    `category: ${s.live?.category ?? "none"} · by ${s.curated ? "the curated studio" : s.author}${s.submittedAt === null ? "" : ` · submitted ${s.submittedAt}`}`,
    "stories:",
    ...s.stories.map(
      (x, i) =>
        `  ${i + 1}. ${x.galleryId ?? "(no gallery id)"}  ${x.state ?? "not submitted"}  "${x.title ?? ""}"`,
    ),
    ...((s.verdicts ?? []).length === 0
      ? []
      : [
          "decisions:",
          ...(s.verdicts ?? []).map(
            (v) =>
              `  ${new Date(v.decidedAt).toISOString()} ${v.source}: ${v.decision}${v.applied ? "" : " (not applied)"}${v.reason === null ? "" : ` · ${v.reason}`}`,
          ),
        ]),
    "",
  ].join("\n");
}

/** Runs `review series …`; answers the exit code. */
export async function series(
  command: string | undefined,
  args: readonly string[],
  values: SeriesValues,
  io: ReviewIo,
  usage: string,
): Promise<number> {
  const call = (route: string, init: RequestInit = {}) =>
    io.fetch(`${io.origin}/review/series${route}`, {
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
  const wrong = (why: string) => {
    io.err(`${why}\n${usage}`);
    return 2;
  };
  const answer = async (r: Response) => {
    if (!r.ok) {
      return refused(r);
    }
    const s = (await r.json()) as SeriesShown;
    io.out(
      values.json === true ? `${JSON.stringify(s, null, 2)}\n` : seriesText(s),
    );
    return 0;
  };
  const where =
    values.origin !== undefined
      ? ` --origin ${values.origin}`
      : values.local === true
        ? " --local"
        : "";
  if (command === undefined || command === "list") {
    const state = values.state ?? "in-review";
    const r = await call(`?state=${encodeURIComponent(state)}`);
    if (!r.ok) {
      return refused(r);
    }
    const { series: all } = (await r.json()) as {
      series: readonly SeriesShown[];
    };
    if (values.json === true) {
      io.out(`${JSON.stringify({ series: all }, null, 2)}\n`);
      return 0;
    }
    io.out(
      all.length === 0 ? `no series ${state}\n` : all.map(seriesLine).join(""),
    );
    return 0;
  }
  if (command === "create") {
    if (values.title === undefined || values.description === undefined) {
      return wrong('create: --title "…" and --description "…"');
    }
    if (args.length === 0 || !args.every((id) => ID.test(id))) {
      return wrong("create: the stories' gallery ids, in order");
    }
    if (values.yes !== true) {
      return wrong("create makes a series and sends it to review: add --yes");
    }
    const r = await call("", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: values.title,
        description: values.description,
        stories: args,
        ...(values.category === undefined ? {} : { category: values.category }),
        ...(values.cover === undefined ? {} : { cover: values.cover }),
      }),
    });
    if (!r.ok) {
      return refused(r);
    }
    const s = (await r.json()) as SeriesShown;
    io.out(
      values.json === true ? `${JSON.stringify(s, null, 2)}\n` : seriesText(s),
    );
    io.out(
      `in review; to publish it: review approve ${s.page} --yes${where}\n`,
    );
    return 0;
  }
  const page = args[0];
  if (page === undefined || !ID.test(page)) {
    return wrong("a series' page id, as create and list show them");
  }
  if (command === "show") {
    return answer(await call(`/${page}`));
  }
  if (command === "order") {
    const ids = args.slice(1);
    if (ids.length === 0 || !ids.every((id) => ID.test(id))) {
      return wrong("order: the stories' gallery ids, in order");
    }
    if (values.yes !== true) {
      return wrong("order changes the series: add --yes");
    }
    return answer(
      await call(`/${page}/order`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ stories: ids }),
      }),
    );
  }
  if (command === "words") {
    if (values.title === undefined && values.description === undefined) {
      return wrong('words: --title "…", --description "…", or both');
    }
    if (values.yes !== true) {
      return wrong("words sends the series' new words to review: add --yes");
    }
    const code = await answer(
      await call(`/${page}/words`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...(values.title === undefined ? {} : { title: values.title }),
          ...(values.description === undefined
            ? {}
            : { description: values.description }),
        }),
      }),
    );
    if (code === 0 && values.json !== true) {
      io.out(
        `in review; to publish them: review approve ${page} --yes${where}\n`,
      );
    }
    return code;
  }
  if (command === "delete") {
    if (values.yes !== true) {
      return wrong("delete deletes the series (never its stories): add --yes");
    }
    const r = await call(`/${page}`, { method: "DELETE" });
    if (!r.ok) {
      return refused(r);
    }
    io.out(`deleted the series ${page}; its stories stay, in no series\n`);
    return 0;
  }
  return wrong(`no series command ${JSON.stringify(command)}`);
}
