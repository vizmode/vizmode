/**
 * The bench's report (notebooks/bench.md, "The internal report"): a
 * page a person reads, report.md, and every number behind it,
 * results.json, both at the run's root. Every score links to the story
 * it is of: its page, which plays with no server, and its sheet.
 *
 * The headline score of a story is the mean of the headline judges'
 * verdicts on it (Fable 5.2 and Opus 5.5 where both judged). Every other
 * judge's agreement with them is reported beside, for choosing the
 * smallest judge that measures well.
 */

import fs from "node:fs/promises";
import path from "node:path";
import type { AuthorMeta } from "./author.ts";
import type { Dimension, Judgment, Scores } from "./judge.ts";
import { DIMENSIONS, scaled } from "./judge.ts";
import type { Measures } from "./measures.ts";
import { dollars, shortName } from "./prices.ts";
import type { Prompt } from "./prompts.ts";
import {
  alphaInterval,
  clusterInterval,
  mean,
  meanAbsDiff,
  median,
  spearman,
} from "./stats.ts";

/** What run.json says of a run. */
export interface RunInfo {
  readonly id: string;
  readonly started: string;
  readonly commit: string;
  readonly split: string;
  readonly splitVersion: number;
  readonly digest: string;
  readonly harness: number;
  readonly models: readonly string[];
  readonly runs: number;
  readonly prompts: readonly string[];
  readonly dry: boolean;
  readonly effort: string;
}

/** One story's results. */
export interface StoryResult {
  readonly prompt: string;
  readonly category: string;
  readonly model: string;
  readonly run: number;
  /** The story's folder, from the run's root. */
  readonly dir: string;
  readonly meta: AuthorMeta;
  readonly measures: Measures;
  readonly judgments: readonly Judgment[];
}

/**
 * The judges whose mean is the headline, of those that judged: Opus 5.5
 * alone by default, Fable 5.2 too when a run asks it.
 */
export const HEADLINE = ["fable", "opus"] as const;

const fixed = (n: number, d = 0): string =>
  Number.isNaN(n) ? "–" : n.toFixed(d);
const pct = (n: number): string =>
  Number.isNaN(n) ? "–" : `${Math.round(n * 100)}%`;

/** A story's judgments by a judge, failures left out. */
function byJudge(s: StoryResult, judge: string): Judgment[] {
  return s.judgments.filter((j) => j.judge === judge && j.failure === null);
}

/** The mean of a story's scores by some judges; null when none judged it. */
export function headline(
  s: StoryResult,
  judges: readonly string[],
  of: (sc: Scores) => number = (sc) => sc.story,
): number | null {
  const scores = judges.flatMap((j) => byJudge(s, j)).map((j) => of(j.scores));
  return scores.length === 0 ? null : mean(scores);
}

/** A story's mean score by one judge over its samples; null when it didn't judge. */
function judgeMean(
  s: StoryResult,
  judge: string,
  of: (sc: Scores) => number,
): number | null {
  const js = byJudge(s, judge);
  return js.length === 0 ? null : mean(js.map((j) => of(j.scores)));
}

/**
 * One judge's agreement with each other judge named, alone: its mean
 * over its samples against theirs, the same number of verdicts on each
 * side, averaged over those judges. Comparing a judge with the mean of
 * two would flatter it, as a mean of four verdicts is steadier than any
 * one judge's two.
 */
function agreement(
  stories: readonly StoryResult[],
  judge: string,
  refs: readonly string[],
  of: (sc: Scores) => number,
): { rho: number; alpha: number; diff: number } {
  const each = refs.map((r) => {
    const [x, y] = pairs(
      stories,
      (s) => judgeMean(s, judge, of),
      (s) => judgeMean(s, r, of),
    );
    return {
      rho: spearman(x, y),
      alpha: alphaInterval(x, y),
      diff: meanAbsDiff(x, y),
    };
  });
  return {
    rho: mean(each.map((e) => e.rho)),
    alpha: mean(each.map((e) => e.alpha)),
    diff: mean(each.map((e) => e.diff)),
  };
}

/** Pairs of values two ways of scoring gave the same stories. */
function pairs(
  stories: readonly StoryResult[],
  a: (s: StoryResult) => number | null,
  b: (s: StoryResult) => number | null,
): [number[], number[]] {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const s of stories) {
    const x = a(s);
    const y = b(s);
    if (x !== null && y !== null) {
      xs.push(x);
      ys.push(y);
    }
  }
  return [xs, ys];
}

/** The share of claims two judgments credit alike (met, partly, not). */
function claimAgreement(a: Scores, b: Scores): [number, number] {
  let same = 0;
  let all = 0;
  for (const [id, credit] of Object.entries(a.claims)) {
    const other = b.claims[id];
    if (other !== undefined) {
      all++;
      same += credit === other ? 1 : 0;
    }
  }
  return [same, all];
}

const COMPONENTS: readonly { name: string; of: (sc: Scores) => number }[] = [
  { name: "story", of: (sc) => sc.story },
  { name: "coverage", of: (sc) => sc.coverage },
  ...DIMENSIONS.map((d: Dimension) => ({
    name: d,
    of: (sc: Scores) => scaled(sc.dimensions[d]),
  })),
];

/** The report, as Markdown. */
export function report(
  info: RunInfo,
  prompts: readonly Prompt[],
  all: readonly StoryResult[],
): string {
  // A story the infrastructure failed is no measure of its author: it
  // is listed, and left out of every number.
  const stories = all.filter((s) => s.meta.ending !== "infrastructure");
  const failed = all.filter((s) => s.meta.ending === "infrastructure");
  const judges = [
    ...new Set(stories.flatMap((s) => s.judgments.map((j) => j.judge))),
  ].sort(
    (a, b) =>
      ["haiku", "sonnet", "opus", "fable"].indexOf(a) -
      ["haiku", "sonnet", "opus", "fable"].indexOf(b),
  );
  const heads = HEADLINE.filter((h) => judges.includes(h));
  const models = info.models;
  const authoring = stories.reduce((n, s) => n + s.meta.micros, 0);
  const judging = stories.reduce(
    (n, s) => n + s.judgments.reduce((m, j) => m + j.micros, 0),
    0,
  );
  const lines: string[] = [];
  const out = (...l: string[]) => lines.push(...l);

  out(
    `# Story bench: ${info.id}`,
    "",
    info.dry
      ? "**DRY RUN.** A fake model wrote and judged these stories: the numbers test the harness, not a model.\n"
      : "",
    `- **Run:** ${info.started.slice(0, 16).replace("T", " ")} UTC, commit \`${info.commit.slice(0, 10)}\`, harness version ${info.harness}, reviewer version ${stories[0]?.judgments[0]?.reviewer ?? "–"}.`,
    `- **Prompts:** the ${info.split} split, version ${info.splitVersion} (digest \`${info.digest}\`), ${info.prompts.length} prompts × ${info.runs} ${info.runs === 1 ? "run" : "runs"} × ${models.length} authors = ${all.length} stories${failed.length === 0 ? "" : `, of which ${failed.length} the infrastructure failed (${failed.map((s) => s.dir).join(", ")}), left out of every number below`}.`,
    `- **Authors:** ${models.map((m) => `${shortName(m)} (\`${m}\`)`).join(", ")}, each at ${info.effort === "default" ? "its default effort, as users get it" : `effort ${info.effort}`}.`,
    `- **Judges:** ${judges.length === 0 ? "none yet" : judges.join(", ")}; ${heads.length === 0 ? "no headline judge yet" : heads.length === 1 ? `the headline is ${heads[0]}'s` : `the headline is the mean of ${heads.join(" and ")}`}.`,
    `- **Spent:** ${dollars(authoring)} writing, ${dollars(judging)} judging, ${dollars(authoring + judging)} in all, at list prices.`,
    "",
    "Each story was written from the prompt alone, by a model with VizMode's tools on a server of its own on this computer, offline and with no voice: captions only. A judge then read its words and the pictures drawn of it, against a rubric the author never saw. The **story score** (0–100) is the mean of six parts: **coverage**, the weighted share of the rubric's claims conveyed, and five 1–5 dimensions put on 0–100: **accuracy**, **use of the medium** (the subject drawn, and the drawing carrying the explanation), **clarity**, **sync and pacing**, **visual quality**. Intervals are 95%, by a bootstrap over prompts. notebooks/bench.md says why each part is there.",
    "",
  );

  // The board.
  out(
    "## The board",
    "",
    "| author | stories | completed | story score | 95% interval | coverage | accuracy | medium | clarity | sync | visual | cost a story | minutes a story |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const m of models) {
    const rs = stories.filter((s) => s.model === m);
    const score = (s: StoryResult, of?: (sc: Scores) => number) =>
      headline(s, heads, of);
    const scores = rs
      .map((s) => score(s))
      .filter((x): x is number => x !== null);
    const clusters = info.prompts.map((p) =>
      rs
        .filter((s) => s.prompt === p)
        .map((s) => score(s))
        .filter((x): x is number => x !== null),
    );
    const [lo, hi] = clusterInterval(clusters);
    const part = (of: (sc: Scores) => number, d = 0) =>
      fixed(
        mean(
          rs.map((s) => score(s, of)).filter((x): x is number => x !== null),
        ),
        d,
      );
    out(
      `| ${shortName(m)} | ${rs.length} | ${rs.filter((s) => s.measures.completed).length} | **${fixed(mean(scores))}** | ${fixed(lo)}–${fixed(hi)} | ${part((sc) => sc.coverage)} | ${DIMENSIONS.map((d) => part((sc) => sc.dimensions[d], 1)).join(" | ")} | ${dollars(mean(rs.map((s) => s.meta.micros)))} | ${fixed(mean(rs.map((s) => s.meta.seconds / 60)), 1)} |`,
    );
  }
  out(
    "",
    "Coverage and the story score are 0–100; the five dimensions are on their own 1–5 scales here.",
    "",
  );

  // By prompt.
  out(
    "## Each story",
    "",
    "Each cell is the story's headline score, then links to the story itself (it plays in a browser, with captions) and its sheet of every chapter's end.",
    "",
    `| prompt | category | ${models.map(shortName).join(" | ")} |`,
    `|---|---|${models.map(() => "---").join("|")}|`,
  );
  for (const p of prompts.filter((p) => info.prompts.includes(p.id))) {
    const cells = models.map((m) =>
      all
        .filter((s) => s.prompt === p.id && s.model === m)
        .sort((a, b) => a.run - b.run)
        .map((s) => {
          if (s.meta.ending === "infrastructure") {
            return `not written: ${(s.meta.failure ?? "the infrastructure failed").replace(/\s+/g, " ").replace(/\|/g, "/").slice(0, 90)}`;
          }
          const h = headline(s, heads);
          const end = s.meta.ending === "done" ? "" : ` (${s.meta.ending})`;
          const links =
            s.meta.session === null
              ? "no story"
              : `[story](${s.dir}/story.html) · [sheet](${s.dir}/sheet-dark-1.png)`;
          return `**${h === null ? "–" : fixed(h)}**${end} ${links}`;
        })
        .join("<br>"),
    );
    out(`| ${p.id}: “${p.prompt}” | ${p.category} | ${cells.join(" | ")} |`);
  }
  out("");

  // Objective measures.
  out(
    "## What the authors did",
    "",
    "Read from each run's record, with no model. Means a story, but where it says otherwise.",
    "",
    "| author | beats | words | length (s) | beat calls | refused | recovered | abandoned | warnings standing | looked at its work | manual reads | guide topics | searches | own components | chat characters | asked first | requests | tool calls | input tokens | output tokens | first commit (s, median) | endings |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
  );
  for (const m of models) {
    const rs = stories.filter((s) => s.model === m);
    const ms = rs.map((s) => s.measures);
    const avg = (f: (x: Measures) => number, d = 1) =>
      fixed(mean(ms.map(f)), d);
    const endings = Object.entries(
      rs.reduce<Record<string, number>>((acc, s) => {
        acc[s.meta.ending] = (acc[s.meta.ending] ?? 0) + 1;
        return acc;
      }, {}),
    )
      .map(([e, n]) => `${e} ${n}`)
      .join(", ");
    const input = mean(
      rs.map(
        (s) =>
          s.meta.usage.inputTokens +
          s.meta.usage.cacheReadTokens +
          s.meta.usage.cacheWriteTokens,
      ),
    );
    out(
      `| ${shortName(m)} | ${avg((x) => x.beats)} | ${avg((x) => x.words, 0)} | ${avg((x) => x.length, 0)} | ${avg((x) => x.beatCalls)} | ${avg((x) => x.refusals)} | ${avg((x) => x.recovered)} | ${avg((x) => x.abandoned)} | ${avg((x) => x.warningsStanding)} | ${avg((x) => x.looked)} | ${avg((x) => x.manualReads)} | ${avg((x) => x.topics.length)} | ${avg((x) => x.searches.length)} | ${avg((x) => x.ownComponents.length)} | ${avg((x) => x.chatChars, 0)} | ${rs.filter((s) => s.measures.asked).length} of ${rs.length} | ${fixed(mean(rs.map((s) => s.meta.requests)), 1)} | ${fixed(mean(rs.map((s) => s.meta.toolCalls)), 1)} | ${Math.round(input).toLocaleString("en-US")} | ${Math.round(mean(rs.map((s) => s.meta.usage.outputTokens))).toLocaleString("en-US")} | ${fixed(median(rs.map((s) => s.meta.firstCommit).filter((x): x is number => x !== null)), 0)} | ${endings} |`,
    );
  }
  out("");
  const classes = ["format", "reference", "timing", "check", "other"] as const;
  out(
    "Refusals by class, in all:",
    "",
    `| author | ${classes.join(" | ")} |`,
    `|---|${classes.map(() => "---").join("|")}|`,
    ...models.map(
      (m) =>
        `| ${shortName(m)} | ${classes
          .map((c) =>
            stories
              .filter((s) => s.model === m)
              .reduce((n, s) => n + s.measures.refusalsBy[c], 0),
          )
          .join(" | ")} |`,
    ),
    "",
  );
  const kinds = [
    "overlap",
    "off-camera",
    "small-text",
    "wraps",
    "edge",
    "callouts",
    "slow",
    "other",
  ] as const;
  out(
    "Warnings standing in the final stories, by kind, in all:",
    "",
    `| author | ${kinds.join(" | ")} |`,
    `|---|${kinds.map(() => "---").join("|")}|`,
    ...models.map(
      (m) =>
        `| ${shortName(m)} | ${kinds
          .map((k) =>
            stories
              .filter((s) => s.model === m)
              .reduce((n, s) => n + s.measures.warningsBy[k], 0),
          )
          .join(" | ")} |`,
    ),
    "",
  );

  // The asset funnel.
  const assetPrompts = prompts.filter(
    (p) => info.prompts.includes(p.id) && p.assets.expected.length > 0,
  );
  if (assetPrompts.length > 0) {
    out(
      "## Finding the catalog's assets",
      "",
      `On the ${assetPrompts.length} prompts whose subject the catalog draws (${assetPrompts.map((p) => p.id).join(", ")}): whether the author searched, whether a fitting asset was among what its searches answered, and whether the final story draws one.`,
      "",
      "| author | stories | searched | found | used | drew |",
      "|---|---|---|---|---|---|",
    );
    for (const m of models) {
      const rs = stories.filter(
        (s) => s.model === m && assetPrompts.some((p) => p.id === s.prompt),
      );
      out(
        `| ${shortName(m)} | ${rs.length} | ${rs.filter((s) => s.measures.assets.searched).length} | ${rs.filter((s) => s.measures.assets.found).length} | ${rs.filter((s) => s.measures.assets.used).length} | ${rs.map((s) => `${s.prompt}: ${s.measures.assets.drawn.join(", ") || "none"}`).join("; ")} |`,
      );
    }
    out("");
  }

  // The judges.
  if (judges.length > 0) {
    out(
      "## The judges",
      "",
      "Every judge read the same stories, pictures and rubric. With no human labels yet, each is measured against the others: its **consistency** with itself (its two samples of each story) and its **agreement** with the strong judges (Fable 5.2 and Opus 5.5): its mean over its samples against each strong judge's alone, averaged over them, so each is measured against the other and every judge on the same footing. ρ is Spearman's rank correlation of story scores across stories; α is Krippendorff's α (interval); |Δ| is the mean absolute difference in points of 100; claims is the share of rubric claims credited alike.",
      "",
      "| judge | verdicts | failed | cost a story | self ρ | self |Δ| | self claims | vs strong ρ | vs strong α | vs strong |Δ| | vs strong claims |",
      "|---|---|---|---|---|---|---|---|---|---|---|",
    );
    for (const j of judges) {
      const all = stories.flatMap((s) =>
        s.judgments.filter((x) => x.judge === j),
      );
      const failed = all.filter((x) => x.failure !== null).length;
      const perStory = mean(
        stories
          .filter((s) => s.judgments.some((x) => x.judge === j))
          .map(
            (s) =>
              s.judgments
                .filter((x) => x.judge === j)
                .reduce((n, x) => n + x.micros, 0) /
              Math.max(
                1,
                new Set(
                  s.judgments.filter((x) => x.judge === j).map((x) => x.sample),
                ).size,
              ),
          ),
      );
      // Itself: sample 1 against sample 2.
      const s1 = (s: StoryResult) =>
        byJudge(s, j).find((x) => x.sample === 1)?.scores.story ?? null;
      const s2 = (s: StoryResult) =>
        byJudge(s, j).find((x) => x.sample === 2)?.scores.story ?? null;
      const [a1, a2] = pairs(stories, s1, s2);
      let same = 0;
      let count = 0;
      for (const s of stories) {
        const x = byJudge(s, j).find((y) => y.sample === 1);
        const y = byJudge(s, j).find((z) => z.sample === 2);
        if (x !== undefined && y !== undefined) {
          const [a, b] = claimAgreement(x.scores, y.scores);
          same += a;
          count += b;
        }
      }
      // The strong judges, but itself.
      const ref = heads.filter((h) => h !== j);
      const vs = agreement(stories, j, ref, (sc) => sc.story);
      let rsame = 0;
      let rcount = 0;
      for (const s of stories) {
        for (const x of byJudge(s, j)) {
          for (const r of ref.flatMap((h) => byJudge(s, h))) {
            const [a, b] = claimAgreement(x.scores, r.scores);
            rsame += a;
            rcount += b;
          }
        }
      }
      out(
        `| ${j} | ${all.length} | ${failed} | ${dollars(perStory)} | ${fixed(spearman(a1, a2), 2)} | ${fixed(meanAbsDiff(a1, a2), 1)} | ${count === 0 ? "–" : pct(same / count)} | ${fixed(vs.rho, 2)} | ${fixed(vs.alpha, 2)} | ${fixed(vs.diff, 1)} | ${rcount === 0 ? "–" : pct(rsame / rcount)} |`,
      );
    }
    out(
      "",
      "Agreement with the strong judges, by part (ρ, then |Δ| in points of 100):",
      "",
      `| judge | ${COMPONENTS.map((c) => c.name).join(" | ")} |`,
      `|---|${COMPONENTS.map(() => "---").join("|")}|`,
    );
    for (const j of judges) {
      const ref = heads.filter((h) => h !== j);
      out(
        `| ${j} | ${COMPONENTS.map((c) => {
          const vs = agreement(stories, j, ref, c.of);
          return `${fixed(vs.rho, 2)}, ${fixed(vs.diff, 0)}`;
        }).join(" | ")} |`,
      );
    }
    out(
      "",
      "The board as each judge alone would have it (mean story score of each author):",
      "",
      `| judge | ${models.map((m) => shortName(m)).join(" | ")} |`,
      `|---|${models.map(() => "---").join("|")}|`,
      ...judges.map(
        (j) =>
          `| ${j} | ${models
            .map((m) =>
              fixed(
                mean(
                  stories
                    .filter((s) => s.model === m)
                    .map((s) => judgeMean(s, j, (sc) => sc.story))
                    .filter((v) => v !== null),
                ),
                1,
              ),
            )
            .join(" | ")} |`,
      ),
      "",
    );
    // Each strong judge's own model's stories, against the other's view of them.
    const gaps = heads.flatMap((h) => {
      const own = models.find((m) => shortName(m) === h);
      const other = heads.filter((x) => x !== h);
      if (own === undefined || other.length === 0) {
        return [];
      }
      const mine = stories.filter((s) => s.model === own);
      const others = stories.filter((s) => s.model !== own);
      const gap = (rs: readonly StoryResult[]) => {
        const [x, y] = pairs(
          rs,
          (s) => judgeMean(s, h, (sc) => sc.story),
          (s) => headline(s, other),
        );
        return mean(x.map((v, i) => v - y[i]!));
      };
      return [
        `| ${h} | ${fixed(gap(mine), 1)} | ${fixed(gap(others), 1)} | ${fixed(gap(mine) - gap(others), 1)} |`,
      ];
    });
    if (gaps.length > 0) {
      out(
        "Self-preference: each strong judge's score minus the other's, on its own model's stories and on the rest. A judge that favors its own model shows a larger gap on its own stories.",
        "",
        "| judge | own model's stories | the others' | difference |",
        "|---|---|---|---|",
        ...gaps,
        "",
      );
    }
    const flags = stories.flatMap((s) =>
      s.judgments.flatMap((j) => j.scores.flags.map((f) => `${j.judge}: ${f}`)),
    );
    const failures = stories.flatMap((s) =>
      s.judgments
        .filter((j) => j.failure !== null)
        .map((j) => `- ${s.dir}, ${j.judge} sample ${j.sample}: ${j.failure}`),
    );
    out(
      `The evidence rule flagged ${flags.length} things across ${stories.reduce((n, s) => n + s.judgments.length, 0)} verdicts: ${
        Object.entries(
          flags.reduce<Record<string, number>>((acc, f) => {
            const key = f
              .replace(/\b[mv]\d+\b/g, "a claim")
              .replace(/\d+/g, "N");
            acc[key] = (acc[key] ?? 0) + 1;
            return acc;
          }, {}),
        )
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([f, n]) => `${f} (${n})`)
          .join("; ") || "none"
      }.`,
      "",
      ...(failures.length === 0
        ? []
        : ["Failed verdicts:", "", ...failures, ""]),
    );
  }

  // The network.
  const refused = stories.flatMap((s) =>
    s.meta.network.map((n) => `- ${s.dir}: ${n}`),
  );
  out(
    "## The network",
    "",
    refused.length === 0
      ? "No server tried to reach another computer."
      : `Servers tried to reach another computer, and were refused:\n\n${refused.join("\n")}`,
    "",
  );
  return `${lines.join("\n")}\n`;
}

/** Reads a run's stories from its folder. */
export async function readStories(root: string): Promise<StoryResult[]> {
  const raw = await fs
    .readFile(path.join(root, "results.json"), "utf8")
    .catch(() => null);
  return raw === null
    ? []
    : (JSON.parse(raw) as { stories: StoryResult[] }).stories;
}
