/**
 * The story bench, with no model: its prompts' rules and their distance
 * from the guides, its scoring and statistics, and a dry run of the
 * whole harness with the fake model (notebooks/bench.md, "Phase 0").
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempDir } from "../../host-local/test/temp.ts";
import { connect } from "../src/author.ts";
import type { AuthorMeta, CallRecord } from "../src/author.ts";
import { main } from "../src/cli.ts";
import type { ContentAnswer, CraftAnswer, Judgment } from "../src/judge.ts";
import { scoreOf, shuffled } from "../src/judge.ts";
import { measureFrom, refusalClass, warningKind } from "../src/measures.ts";
import { modelTexts } from "../src/model-text.ts";
import { requestMicros } from "../src/prices.ts";
import type { Prompt } from "../src/prompts.ts";
import {
  DEV,
  leaks,
  loadPrompts,
  promptProblems,
  shingles,
} from "../src/prompts.ts";
import type { StoryResult } from "../src/report.ts";
import {
  alphaInterval,
  clusterInterval,
  ranks,
  spearman,
} from "../src/stats.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const PACKAGES = path.resolve(here, "../..");

void describe("the prompts", () => {
  void test("the dev split keeps the rules a prompt and its rubric meet", async () => {
    const { set } = await loadPrompts(DEV);
    assert.deepEqual(promptProblems(set), []);
    assert.ok(set.prompts.length >= 12);
  });

  void test("a prompt in VizMode's own words, or with a thin rubric, is caught", async () => {
    const { set } = await loadPrompts(DEV);
    const bad = {
      ...set,
      prompts: [
        { ...set.prompts[0]!, prompt: "make a beat about kidneys" },
        { ...set.prompts[1]!, must: set.prompts[1]!.must.slice(0, 2) },
      ],
    };
    const problems = promptProblems(bad);
    assert.ok(problems.some((p) => p.includes("vocabulary")));
    assert.ok(problems.some((p) => p.includes("2 must claims")));
  });

  void test("no source file carries the canary", async () => {
    const { set } = await loadPrompts(DEV);
    const canary =
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.exec(
        set.canary,
      )![0];
    for (const pkg of ["core", "scene", "host-local", "mcp"]) {
      const root = path.join(PACKAGES, pkg, "src");
      for (const f of await fs.readdir(root, { recursive: true })) {
        if (/\.(ts|md|json)$/.test(f)) {
          const text = await fs.readFile(path.join(root, f), "utf8");
          assert.ok(
            !text.includes(canary),
            `${pkg}/src/${f} carries the canary`,
          );
        }
      }
    }
  });

  void test("a sentence of a prompt planted in a guide is found", async () => {
    const { set } = await loadPrompts(DEV);
    const p = set.prompts[0]!;
    const found = leaks(set, [
      {
        name: "a guide",
        text: `Some advice. ${p.must[0]!.claim}. More advice.`,
      },
      { name: "another", text: "the heart pumps blood around the body" },
    ]);
    assert.ok(found.length > 0);
    assert.ok(found.every((f) => f.includes("a guide")));
    // A subject word alone is no leak.
    assert.equal(shingles("kidneys").size, 0);
  });

  void test("no text a model reads shares a phrase of five words with the dev split", async () => {
    const { set } = await loadPrompts(DEV);
    const dir = await tempDir("vizmode-bench-test-");
    const { client } = await connect(path.join(dir, "home"), dir);
    try {
      const texts = await modelTexts(client);
      assert.ok(
        texts.some((t) => t.name === "the manual" && t.text.length > 10_000),
      );
      assert.deepEqual(leaks(set, texts), []);
    } finally {
      await client.close();
    }
  });
});

const PROMPT: Prompt = {
  id: "p",
  version: 1,
  category: "test",
  prompt: "how does it work?",
  must: [
    { id: "m1", claim: "one", weight: 2 },
    { id: "m2", claim: "two", weight: 1 },
  ],
  show: [{ id: "v1", claim: "seen", weight: 1 }],
  avoid: [{ id: "a1", claim: "wrong" }],
  assets: { expected: ["nephron"], acceptable: ["kidneys"] },
  ifAsked: "the basics",
  sources: [{ title: "a book" }],
};

const ev = (chapter: number, where = "line") => [
  { chapter, where, quote: "it says so" },
];
const score = (s: number, e = ev(1)) => ({
  reasoning: "",
  score: s,
  evidence: e,
});

void describe("the scoring", () => {
  const craft: CraftAnswer = {
    medium: score(4),
    clarity: score(4),
    sync: score(3),
    visual: score(5),
  };

  void test("coverage weighs each claim; a claim met without evidence counts as not met", () => {
    const content: ContentAnswer = {
      claims: {
        m1: { reasoning: "", verdict: "met", evidence: ev(1) },
        m2: { reasoning: "", verdict: "partly", evidence: ev(2, "picture 3") },
        v1: { reasoning: "", verdict: "met", evidence: [] },
      },
      misconceptions: { a1: { verdict: "absent", evidence: [] } },
      errors: [],
      accuracy: score(5),
    };
    const s = scoreOf(PROMPT, content, craft, 2, 4);
    // (2 × 1 + 1 × 0.5 + 1 × 0) / 4
    assert.equal(s.coverage, 62.5);
    assert.deepEqual(s.claims, { m1: 1, m2: 0.5, v1: 0 });
    assert.ok(s.flags.some((f) => f.startsWith("v1 met without evidence")));
    // Coverage and five dimensions: 5, 4, 4, 3, 5.
    assert.equal(s.story, (62.5 + 100 + 75 + 75 + 50 + 100) / 6);
  });

  void test("a misconception shown caps accuracy at 2; evidence of a picture not shown is flagged", () => {
    const content: ContentAnswer = {
      claims: {
        m1: { reasoning: "", verdict: "met", evidence: ev(1, "picture 9") },
        m2: { reasoning: "", verdict: "met", evidence: ev(3) },
        v1: { reasoning: "", verdict: "met", evidence: ev(1) },
      },
      misconceptions: { a1: { verdict: "present", evidence: ev(2) } },
      errors: [{ chapter: 2, quote: "wrong", why: "it is" }],
      accuracy: score(4),
    };
    const s = scoreOf(PROMPT, content, craft, 2, 4);
    assert.equal(s.dimensions.accuracy, 2);
    assert.deepEqual(s.misconceptions, ["a1"]);
    assert.equal(s.claims["m1"], 0);
    assert.equal(s.claims["m2"], 0);
    assert.ok(s.flags.some((f) => f.includes("picture 9")));
    assert.ok(s.flags.some((f) => f.includes("chapter 3")));
  });

  void test("the rubric's order is shuffled the same way for the same seed", () => {
    const xs = [1, 2, 3, 4, 5, 6, 7];
    assert.deepEqual(shuffled(xs, 42), shuffled(xs, 42));
    assert.deepEqual(
      [...shuffled(xs, 42)].sort((a, b) => a - b),
      xs,
    );
    assert.notDeepEqual(shuffled(xs, 42), shuffled(xs, 43));
  });

  void test("Haiku past 100,000 tokens of prompt is priced at its long rate", () => {
    const u = {
      inputTokens: 0,
      outputTokens: 1000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };
    assert.equal(requestMicros("claude-haiku-5-5", u), 500);
    assert.equal(
      requestMicros("claude-haiku-5-5", { ...u, cacheReadTokens: 120_000 }),
      120_000 * 0.05 + 2500,
    );
    assert.equal(requestMicros("claude-fable-5-2", u), 40_000);
  });
});

void describe("the statistics", () => {
  void test("ranks share ties; Spearman's ρ is 1 for any rising pairing", () => {
    assert.deepEqual(ranks([10, 20, 20, 5]), [2, 3.5, 3.5, 1]);
    assert.equal(spearman([1, 2, 3, 4], [10, 40, 90, 160]), 1);
    assert.equal(spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1);
  });

  void test("Krippendorff's α is 1 when raters agree and falls as they part", () => {
    assert.equal(alphaInterval([1, 2, 3, 4], [1, 2, 3, 4]), 1);
    assert.ok(alphaInterval([1, 2, 3, 4], [2, 1, 4, 3]) < 0.7);
  });

  void test("an interval over clusters holds the mean", () => {
    const [lo, hi] = clusterInterval([[50, 60], [70], [40, 45], [80, 85]]);
    assert.ok(lo < 62 && hi > 62 && lo < hi);
  });
});

void describe("the measures", () => {
  void test("refusals and warnings are classed by their words", () => {
    assert.equal(
      refusalClass(
        'node "note": is placed relative to "nowhere", but there is no such node',
      ),
      "reference",
    );
    assert.equal(refusalClass('prop "size" expected a number'), "format");
    assert.equal(
      warningKind('its label "LDA" wraps to 2 lines in a width of 2.6'),
      "wraps",
    );
    assert.equal(warningKind('"a" overlaps "b" for 2.1 s'), "overlap");
  });

  void test("a refusal answered within three tries is recovered, and warnings stand from each beat's last commit", () => {
    const call = (n: number, c: Partial<CallRecord>): CallRecord => ({
      n,
      request: n,
      at: n * 1000,
      ms: 10,
      name: "scene_beat",
      input: {},
      isError: false,
      text: "ok: committed",
      pictures: [],
      ...c,
    });
    const calls = [
      call(1, { name: "scene_guide", text: "the manual" }),
      call(2, {
        name: "scene_library",
        input: { assets: "kidney" },
        text: "nephron: a nephron",
      }),
      call(3, { beat: "b1", text: "ok: committed b1\nwarning: a overlaps b" }),
      call(4, {
        isError: true,
        text: "rejected\nerror: there is no such node",
      }),
      call(5, { isError: true, text: "rejected\nerror: expected a number" }),
      call(6, { beat: "b2", text: "ok: committed b2" }),
      call(7, { beat: "b1", text: "ok: committed b1 again" }),
      call(8, { name: "scene_frame", text: "b2 at its end" }),
      call(9, { isError: true, text: "rejected\nerror: something" }),
    ];
    const meta = { ending: "done", asked: false } as AuthorMeta;
    const record = {
      beats: [
        {
          id: "b1",
          lines: [{ text: "one two three" }],
          assets: { nephron: {} },
        },
        { id: "b2", lines: [{ text: "four five" }] },
      ],
      libraries: [{ sources: { Pump: "export default 1;\nline" } }],
    };
    const m = measureFrom(
      meta,
      calls,
      [],
      record,
      PROMPT,
      new Set(["nephron"]),
    );
    assert.equal(m.completed, true);
    assert.equal(m.beats, 2);
    assert.equal(m.words, 5);
    assert.equal(m.refusals, 3);
    assert.equal(m.recovered, 2);
    assert.equal(m.abandoned, 1);
    assert.equal(m.refusalsBy.reference, 1);
    assert.equal(m.refusalsBy.format, 1);
    // b1's warning went with its second commit.
    assert.equal(m.warningsStanding, 0);
    assert.equal(m.looked, 1);
    assert.equal(m.manualReads, 1);
    assert.deepEqual(m.assets, {
      exists: true,
      searched: true,
      found: true,
      used: true,
      drawn: ["nephron"],
    });
    assert.deepEqual(m.ownComponents, ["Pump"]);
  });
});

void describe("a dry run", () => {
  void test("writes, draws, measures, judges and reports a story with no model and no network", async () => {
    const out = path.join(await tempDir("vizmode-bench-dry-"), "run");
    const log = console.log;
    console.log = () => undefined;
    try {
      assert.equal(
        await main([
          "run",
          "--dry-run",
          "--models",
          "sonnet",
          "--prompts",
          "kidneys-clean",
          "--judges",
          "haiku",
          "--samples",
          "2",
          "--parallel",
          "1",
          "--out",
          out,
        ]),
        0,
      );
      // Judged again, by another judge, from the pictures kept.
      const kept = path.join(
        out,
        "kidneys-clean",
        "sonnet-1",
        "review",
        "01-storyboard-1.png",
      );
      const drawn = (await fs.stat(kept)).mtimeMs;
      assert.equal(
        await main(["judge", out, "--dry-run", "--judges", "opus"]),
        0,
      );
      assert.equal((await fs.stat(kept)).mtimeMs, drawn);
    } finally {
      console.log = log;
    }
    const { stories } = JSON.parse(
      await fs.readFile(path.join(out, "results.json"), "utf8"),
    ) as { stories: StoryResult[] };
    assert.equal(stories.length, 1);
    const s = stories[0]!;
    // The fixture's first three beats, one refused on the way and recovered.
    assert.equal(s.meta.ending, "done");
    assert.equal(s.measures.beats, 3);
    assert.equal(s.measures.refusals, 1);
    assert.equal(s.measures.refusalsBy.reference, 1);
    assert.equal(s.measures.recovered, 1);
    assert.equal(s.measures.looked, 1);
    assert.equal(s.measures.manualReads, 1);
    assert.deepEqual(s.meta.network, []);
    const judgments = s.judgments as Judgment[];
    assert.deepEqual(judgments.map((j) => `${j.judge}-${j.sample}`).sort(), [
      "haiku-1",
      "haiku-2",
      "opus-1",
    ]);
    assert.ok(judgments.every((j) => j.failure === null));
    const dir = path.join(out, s.dir);
    const { pictures } = JSON.parse(
      await fs.readFile(path.join(dir, "review", "pictures.json"), "utf8"),
    ) as { pictures: { kind: string }[] };
    assert.deepEqual([...new Set(pictures.map((p) => p.kind))].sort(), [
      "end-frame",
      "film",
      "poster",
      "storyboard",
    ]);
    await fs.access(path.join(dir, "story.html"));
    await fs.access(path.join(dir, "sheet-light-1.png"));
    const text = await fs.readFile(path.join(out, "report.md"), "utf8");
    assert.match(text, /DRY RUN/);
    assert.match(text, /No server tried to reach another computer/);
    assert.match(text, /\| opus \| 1 \| 0 \|/);
  });
});
