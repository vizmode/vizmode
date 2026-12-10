/**
 * `review stats`: the census (src/review/review-stats.ts), bare totals
 * of what VizMode holds and does, with nothing of whom.
 *
 *     review stats [--active] [--json]
 *     review stats backfill --yes
 *
 * STATS_HELP says what each number counts; `review stats --help`
 * prints it.
 */

import type { Activity, Family, Visited } from "@vizmode/auth/census";
import { CHARS_PER_MINUTE } from "@vizmode/auth/usage";
import type { Stats } from "../src/census/census.ts";
import type { ReviewIo } from "./review.ts";

export type { Stats };

/** The options `review stats` reads. */
export interface StatsValues {
  readonly json?: boolean;
  readonly yes?: boolean;
  readonly active?: boolean;
  readonly help?: boolean;
}

export const STATS_USAGE = `       review stats [--active] [--json]
       review stats backfill --yes
       review stats --help
`;

export const STATS_HELP = `review stats: VizMode's totals, with nothing of whom.

Accounts       accounts there are now: personal ones by how they sign in
               (Google, GitHub), and work accounts, which an organization's
               Claude connects; "new" counts those made in the last 7 and 30
               days (today and the days before it, UTC) that still exist.
               A deleted account leaves every count at once.
Organizations  issuers of work accounts with an account now, and issuers
               you registered (review issuer).
Stories        stories there are now that ever showed a beat, then every
               story, with the empty ones a conversation began and the
               clean-up discards within a day; "new", stories with a beat
               begun in the last 7 and 30 days. Then stories anyone with the
               link can watch, stories in the gallery, and stories in a
               series. The curated studio's imported stories count too.
Series         series there are, then those shared by link and those in the
               gallery.
Narration      characters voiced this month and last (UTC), and the same in
               minutes at ${CHARS_PER_MINUTE} characters a minute, as people's minutes
               are counted. Narration reused from before is free and not
               counted. A deleted account's narration stays in its month.
Voice gate     ElevenLabs requests open now, of the most the account allows
               at once (learned from ElevenLabs' answers), and those waiting.
Exports        story pages exported this month and last.
Reviews        stories' own submissions by state, changes waiting on
               published stories, and series in review.
Feedback       reports Claude filed that are open (new, acknowledged or
               escalated), and every report there has been.
Active         with --active: people who signed in, or made a story, voiced
               narration, exported, published or voted, in the last 7 days,
               of every person; read from each person's own record through
               Cloudflare's API, so it takes a moment. Nothing new is stored.

A number marked ≥ is a lower bound: accounts, stories, series and usage
are counted exactly from the moment \`review stats backfill --yes\` has
reached everyone, once, after the deploy that began the census. Work
accounts, organizations, shared and published counts, reviews and
feedback are exact always, from indexes VizMode already keeps.

review stats backfill --yes
               has every person's and every studio's record tell the census
               what it lacks, listed through Cloudflare's API with the
               wrangler login; safe to run again, since a record that told
               everything adds nothing.
`;

const MONTH = new Intl.DateTimeFormat("en-US", {
  month: "long",
  timeZone: "UTC",
});

function monthName(month: string): string {
  return MONTH.format(new Date(`${month}-01T00:00:00Z`));
}

const NUMBER = new Intl.NumberFormat("en-US");

function n(value: number): string {
  return NUMBER.format(value);
}

/** How a sign-in kind reads. */
function kindName(kind: string): string {
  return (
    { google: "Google", github: "GitHub", standin: "stand-in" }[kind] ?? kind
  );
}

/** The sum of a record's numbers. */
function sum(r: Readonly<Record<string, number>>): number {
  return Object.values(r).reduce((a, b) => a + b, 0);
}

/** A record's numbers, in the order of `states`, with any others after. */
function states(
  r: Readonly<Record<string, number>>,
  order: readonly string[],
): string {
  const keys = [...order, ...Object.keys(r).filter((k) => !order.includes(k))];
  return keys.map((k) => `${n(r[k] ?? 0)} ${k.replace("-", " ")}`).join(", ");
}

/** Characters as minutes, at the rate people's minutes are counted. */
function minutes(chars: number): string {
  const m = chars / CHARS_PER_MINUTE;
  return m === 0 || m >= 10 ? n(Math.round(m)) : m.toFixed(1);
}

const REVIEW_STATES = ["in-review", "held", "published", "declined"];

/** The gate's row, or none from a Worker that has no VoiceDomain yet. */
export function gateRows(s: Stats): [string, string][] {
  if (s.voice === undefined) {
    return [];
  }
  const g = s.voice.gate;
  return [
    [
      "Voice gate",
      `${n(g.held)} of ${n(g.allowed)} open (the account allows ${n(g.limit)}) · ${n(g.waiting)} waiting${g.pausedUntil > 0 ? " · paused after a refusal" : ""}`,
    ],
  ];
}

/** The totals as a short table; `≥` where a family is not backfilled. */
export function statsText(s: Stats, activity?: Activity): string {
  const p = s.people;
  const st = s.stories;
  const people = p.backfilledAt === null ? "≥" : "";
  const studios = st.backfilledAt === null ? "≥" : "";
  const personal = sum(p.personal);
  const kinds = [
    `${people}${n(p.personal["google"] ?? 0)} Google`,
    `${people}${n(p.personal["github"] ?? 0)} GitHub`,
    ...Object.entries(p.personal)
      .filter(([k]) => k !== "google" && k !== "github")
      .map(([k, v]) => `${people}${n(v)} ${kindName(k)}`),
    `${n(p.work)} work`,
  ];
  const [now, before] = p.months;
  const voice = (m: (typeof p.months)[number] | undefined) => {
    const chars = m?.used["voice"] ?? 0;
    return `${monthName(m?.month ?? "")} ${people}${n(chars)} characters (${people}${minutes(chars)} min)`;
  };
  const exports = (m: (typeof p.months)[number] | undefined) =>
    `${monthName(m?.month ?? "")} ${people}${n(m?.used["export"] ?? 0)}`;
  const open =
    (st.feedback["new"] ?? 0) +
    (st.feedback["acknowledged"] ?? 0) +
    (st.feedback["escalated"] ?? 0);
  const rows: [string, string][] = [
    [
      "Accounts",
      `${people}${n(personal + p.work)} (${kinds.join(", ")}) · new ${people}${n(p.personalNew7 + p.workNew7)} in 7 days, ${people}${n(p.personalNew30 + p.workNew30)} in 30`,
    ],
    [
      "Organizations",
      `${n(p.organizations)} with work accounts · ${n(p.registered)} registered`,
    ],
    [
      "Stories",
      `${studios}${n(st.shown)} with a beat, ${studios}${n(st.stories)} with empty ones · new ${studios}${n(st.shownNew7)} in 7 days, ${studios}${n(st.shownNew30)} in 30`,
    ],
    [
      "",
      `${n(st.shared)} shared by link · ${n(st.reviews.stories["published"] ?? 0)} published · ${studios}${n(st.placed)} in a series`,
    ],
    [
      "Series",
      `${studios}${n(st.series)} · ${n(st.seriesShared)} shared by link · ${n(st.reviews.series["published"] ?? 0)} published`,
    ],
    ["Narration", `${voice(now)} · ${voice(before)}`],
    ...gateRows(s),
    ["Exports", `${exports(now)} · ${exports(before)}`],
    ["Reviews", `stories: ${states(st.reviews.stories, REVIEW_STATES)}`],
    [
      "",
      `changes waiting: ${states(st.reviews.changes, ["in-review", "held"])} · series: ${states(st.reviews.series, REVIEW_STATES)}`,
    ],
    [
      "Feedback",
      `${n(open)} open (${states(st.feedback, ["new", "acknowledged", "escalated"]).replace(/, \d+ cleared/, "")}) · ${n(sum(st.feedback))} in all`,
    ],
    ...(activity === undefined
      ? []
      : ([
          [
            "Active",
            `${n(activity.active)} of ${n(activity.people)} people in the last 7 days${activity.failed > 0 ? ` (${n(activity.failed)} records could not be read)` : ""}`,
          ],
        ] as [string, string][])),
  ];
  const when = s.at.slice(0, 16).replace("T", " ");
  const lines = [
    `VizMode at ${when} UTC`,
    "",
    ...rows.map(([label, text]) => `${label.padEnd(14)} ${text}`),
  ];
  if (people !== "" || studios !== "") {
    const unreached = [
      ...(people === "" ? [] : ["every person"]),
      ...(studios === "" ? [] : ["every studio"]),
    ].join(" and ");
    lines.push(
      "",
      `≥ marks a lower bound, until \`review stats backfill --yes\` has reached ${unreached}.`,
    );
  }
  lines.push("review stats --help says what each number counts.");
  return `${lines.join("\n")}\n`;
}

/** Waits this long after a 429 before asking again. */
const LIMIT_WAIT_MS = 61_000;

/** How many times one request is asked again after a 429. */
const LIMIT_RETRIES = 3;

/** One batch of objects per call, as the route takes them. */
const BATCH = 100;

export async function stats(
  sub: string | undefined,
  values: StatsValues,
  io: ReviewIo,
  usage: string,
): Promise<number> {
  const call = async (route: string, init: RequestInit = {}) => {
    for (let tries = 0; ; tries++) {
      const r = await io.fetch(`${io.origin}/review/stats${route}`, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string> | undefined),
          authorization: `Bearer ${io.token}`,
        },
      });
      if (r.status !== 429 || tries >= LIMIT_RETRIES) {
        return r;
      }
      io.err("the stats routes are limited; waiting a minute\n");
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
  const listed = async (family: Family): Promise<string[] | null> => {
    if (io.objects === undefined) {
      io.err(
        "this lists every record through Cloudflare's API, which a local stack has none of\n",
      );
      return null;
    }
    try {
      return await io.objects(family);
    } catch (err) {
      io.err(`listing the ${family} failed: ${(err as Error).message}\n`);
      return null;
    }
  };
  if (values.help === true || sub === "help") {
    io.out(STATS_HELP);
    return 0;
  }
  if (sub === undefined) {
    const r = await call("");
    if (!r.ok) {
      return refused(r);
    }
    const s = (await r.json()) as Stats;
    let activity: Activity | undefined;
    if (values.active === true) {
      const objects = await listed("people");
      if (objects === null) {
        return 1;
      }
      let people = 0;
      let active = 0;
      let failed = 0;
      for (let i = 0; i < objects.length; i += BATCH) {
        const a = await post("/active", {
          objects: objects.slice(i, i + BATCH),
        });
        if (!a.ok) {
          return refused(a);
        }
        const got = (await a.json()) as Activity;
        people += got.people;
        active += got.active;
        failed += got.failed;
      }
      activity = { people, active, failed };
    }
    io.out(
      values.json === true
        ? `${JSON.stringify(activity === undefined ? s : { ...s, active: activity }, null, 2)}\n`
        : statsText(s, activity),
    );
    return 0;
  }
  if (sub === "backfill") {
    if (values.yes !== true) {
      io.err(
        "the backfill has every person's and studio's record tell the census what it lacks; add --yes\n",
      );
      return 2;
    }
    let code = 0;
    for (const family of ["people", "studios"] as const) {
      const objects = await listed(family);
      if (objects === null) {
        return 1;
      }
      let changed = 0;
      const errors: string[] = [];
      for (let i = 0; i < objects.length; i += BATCH) {
        const r = await post("/backfill", {
          family,
          objects: objects.slice(i, i + BATCH),
        });
        if (!r.ok) {
          return refused(r);
        }
        const v = (await r.json()) as Visited;
        changed += v.changed;
        errors.push(...v.errors);
      }
      if (errors.length > 0) {
        io.err(
          `${family}: ${errors.length} of ${objects.length} records could not be asked, so its totals stay lower bounds; run it again:\n${[...new Set(errors)].map((e) => `  ${e}\n`).join("")}`,
        );
        code = 1;
        continue;
      }
      const done = await post("/backfill", { done: family });
      if (!done.ok) {
        return refused(done);
      }
      io.out(
        `${family}: ${objects.length} records, ${changed} told the census what it lacked; exact from now\n`,
      );
    }
    return code;
  }
  io.err(`review stats: no such command ${sub}\n${usage}`);
  return 2;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
