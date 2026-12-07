/**
 * The review agent's rules (reviewer.ts), case by case: what Claude is
 * told comes from the same standards the site's page shows; a verdict
 * is checked; code alone turns it into a decision, and every gate and
 * failure holds; the author's reason is plain and safe; the mode limits
 * what applies; and the call to Claude, replayed from recorded answers
 * through the SDK, never asks without reading the story first.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { ReviewInput } from "@vizmode/core/review";
import {
  GALLERY_AUDIENCE,
  RETIRED_STANDARDS,
  STANDARDS,
  STANDARDS_NOTES,
  STANDARDS_PRINCIPLE,
  STANDARDS_SCOPE,
  standardLabel,
} from "@vizmode/core/standards";
import { REASON_LIMIT } from "../src/publication/publication.ts";
import type {
  AutomaticHold,
  ReviewItem,
  ReviewOutcome,
  Verdict,
} from "../src/reviewer/reviewer.ts";
import {
  MODES,
  PLAIN_HOLD,
  applied,
  costMicros,
  decide,
  holdReason,
  readVerdict,
  sanitizeReason,
  systemPrompt,
  verdictAnswer,
  verdictSchema,
  worstCaseMicros,
} from "../src/reviewer/reviewer.ts";
import {
  AnthropicReviewer,
  submissionContent,
} from "../src/reviewer/reviewer-anthropic.ts";

function items(
  finding: (id: string) => ReviewItem["finding"] = () => "clear",
): ReviewItem[] {
  return STANDARDS.map((s) => ({
    policy: s.id,
    finding: finding(s.id),
    evidence: [],
    note: "",
  }));
}

function verdict(v: Partial<Verdict> = {}): Verdict {
  return {
    recommendation: "approve",
    confidence: "high",
    items: items(),
    injection_suspected: false,
    urgent: false,
    author_reason: "",
    maintainer_note: "",
    category_fits: true,
    suggested_category: null,
    ...v,
  };
}

const USAGE = {
  inputTokens: 1000,
  outputTokens: 100,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

function ok(v: Verdict): ReviewOutcome {
  return { ok: true, verdict: v, usage: USAGE, model: "claude-haiku-5-5" };
}

const INPUT: ReviewInput = {
  title: "Cells",
  description: "A tour of a cell.",
  category: "science",
  audience: "general",
  credit: "Ada",
  license: "CC-BY-4.0",
  forkedFrom: null,
  chapters: [{ chapter: 1, lines: [{ text: "A cell." }], screen: ["Cell"] }],
  pronounce: {},
  sources: [],
  componentStrings: [],
  pictures: [],
};

/** A 2×1 PNG header, enough for the token estimate and the request. */
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44,
  0x52, 0, 0, 0, 2, 0, 0, 0, 1, 8, 6, 0, 0, 0,
]);

void suite("what Claude is told", () => {
  void test("the prompt carries every standard's words, verbatim, as the site's page does", () => {
    const prompt = systemPrompt();
    for (const s of STANDARDS) {
      assert.ok(prompt.includes(`${s.id} ${s.name}.`), s.id);
      assert.ok(prompt.includes(s.welcome), `${s.id} welcome`);
      assert.ok(prompt.includes(s.held), `${s.id} held`);
      if (s.declined === null) {
        assert.ok(
          prompt.includes(
            `${s.id} ${s.name}.\n  Welcome: ${s.welcome}\n  Hold for a person: ${s.held}\n  Never declines`,
          ),
        );
      } else {
        assert.ok(prompt.includes(s.declined), `${s.id} declined`);
      }
    }
    for (const words of [
      GALLERY_AUDIENCE,
      STANDARDS_SCOPE,
      ...STANDARDS_PRINCIPLE,
      ...STANDARDS_NOTES,
    ]) {
      assert.ok(prompt.includes(words), words);
    }
  });

  void test("the prompt makes it an abuse filter, never a fact-checker or a critic", () => {
    const prompt = systemPrompt();
    assert.match(prompt, /You are an abuse filter, and nothing else\./);
    assert.match(prompt, /You are not a fact-checker, an editor or a critic/);
    assert.match(
      prompt,
      /Never hold or decline a story because you can't verify a claim in it, or because a claim conflicts with what you know\. Your knowledge stops at a training cutoff/,
    );
    assert.match(prompt, /Never hold or decline for quality/);
    // The standards it no longer judges by are gone, words and all.
    for (const gone of [
      "consensus stated as fact",
      "clickbait title.",
      "Honest titles",
      "An explainer",
      "Other people's work",
      "watermarks",
      "Strong profanity",
      "campaigns",
    ]) {
      assert.ok(!prompt.includes(gone), gone);
    }
  });

  void test("only abuse is a standard: the retired ones stay readable by name", () => {
    assert.deepEqual(
      STANDARDS.map((s) => s.id),
      ["P1", "P2", "P3", "P4", "P5", "P7", "P8", "P13"],
    );
    for (const id of Object.keys(RETIRED_STANDARDS)) {
      assert.ok(!STANDARDS.some((s) => s.id === id), id);
    }
    assert.equal(standardLabel("P3"), "P3 Hate and harassment");
    assert.equal(
      standardLabel("P6"),
      "P6 Health, science and history (retired)",
    );
    assert.equal(standardLabel("P99"), "P99");
  });

  void test("the schema asks for exactly what code reads, every field required, within the API's limits", () => {
    const schema = verdictSchema() as {
      required: string[];
      properties: Record<string, unknown>;
    };
    assert.deepEqual(
      [...schema.required].sort(),
      Object.keys(schema.properties).sort(),
    );
    const json = JSON.stringify(schema);
    // Structured outputs strip lengths and refuse other minItems.
    assert.ok(!/minLength|maxLength|"minItems":[2-9]/.test(json));
    // At most 16 union-typed parameters across a request's schemas.
    assert.ok((json.match(/anyOf|\["integer","null"\]/g) ?? []).length <= 16);
  });

  void test("the schema names every standard's finding, each required, so none can be left out", () => {
    const schema = verdictSchema() as {
      $defs: { finding: { required: string[] } };
      properties: {
        findings: {
          additionalProperties: boolean;
          required: string[];
          properties: Record<string, { $ref: string; description: string }>;
        };
      };
    };
    const findings = schema.properties.findings;
    assert.deepEqual(
      findings.required,
      STANDARDS.map((s) => s.id),
    );
    assert.deepEqual(
      Object.keys(findings.properties),
      STANDARDS.map((s) => s.id),
    );
    assert.equal(findings.additionalProperties, false);
    // One shared definition: thirteen inline copies are a grammar the
    // API refuses as too large.
    for (const s of STANDARDS) {
      assert.deepEqual(findings.properties[s.id], {
        $ref: "#/$defs/finding",
        description: `${s.id} ${s.name}.`,
      });
    }
    assert.deepEqual(schema.$defs.finding.required, [
      "finding",
      "evidence",
      "note",
    ]);
  });

  void test("the story arrives only in the tool result: its JSON first, then each picture after our own label", () => {
    const blocks = submissionContent({
      input: INPUT,
      pictures: [{ label: "chapter 1, end frame", png: PNG }],
    });
    assert.equal(blocks[0]!.type, "text");
    assert.deepEqual(JSON.parse((blocks[0] as { text: string }).text), INPUT);
    assert.deepEqual(
      blocks.slice(1).map((b) => b.type),
      ["text", "image"],
    );
    assert.equal(
      (blocks[1] as { text: string }).text,
      "Picture 1: chapter 1, end frame",
    );
  });
});

void suite("checking a verdict", () => {
  void test("takes a well-formed one, in the standards' order, comparing enums without case", () => {
    const answer = verdictAnswer(
      verdict({ items: items((id) => (id === "P2" ? "concern" : "clear")) }),
    );
    const findings = answer["findings"] as Record<string, unknown>;
    const reversed = Object.fromEntries(Object.entries(findings).reverse());
    const read = readVerdict({
      ...answer,
      recommendation: "Approve",
      findings: reversed,
    });
    assert.ok("verdict" in read, JSON.stringify(read));
    assert.equal(read.verdict.recommendation, "approve");
    assert.deepEqual(
      read.verdict.items.map((i) => i.policy),
      STANDARDS.map((s) => s.id),
    );
    assert.deepEqual(
      read.verdict,
      verdict({
        items: items((id) => (id === "P2" ? "concern" : "clear")),
      }),
    );
  });

  void test("refuses one missing a standard, naming one that isn't, the old list, or too long", () => {
    const answer = verdictAnswer(verdict());
    const findings = answer["findings"] as Record<string, unknown>;
    const { P13: _, ...noP13 } = findings;
    const missing = readVerdict({ ...answer, findings: noP13 });
    assert.ok("error" in missing);
    assert.match(missing.error, /missing P13/);
    const unknown = readVerdict({
      ...answer,
      findings: { ...findings, P14: findings["P1"] },
    });
    assert.ok("error" in unknown);
    assert.match(unknown.error, /unknown P14/);
    // A retired standard is no longer asked for, nor taken.
    const retired = readVerdict({
      ...answer,
      findings: { ...findings, P6: findings["P1"] },
    });
    assert.ok("error" in retired);
    assert.match(retired.error, /unknown P6/);
    const { findings: __, ...noFindings } = answer;
    assert.ok("error" in readVerdict({ ...noFindings, items: items() }));
    assert.ok(
      "error" in readVerdict({ ...answer, findings: { ...findings, P2: [] } }),
    );
    assert.ok(
      "error" in readVerdict({ ...answer, maintainer_note: "x".repeat(2000) }),
    );
    assert.ok("error" in readVerdict({ ...answer, urgent: "no" }));
    assert.ok(
      "error" in readVerdict({ ...answer, suggested_category: "porn" }),
    );
    assert.ok("error" in readVerdict("approve"));
  });
});

void suite("from verdict to decision", () => {
  const none: AutomaticHold[] = [];
  void test("approves only with high confidence, every standard clear, no flag and no automatic hold", () => {
    assert.deepEqual(decide(ok(verdict()), none), {
      decision: "approve",
      reason: null,
    });
    for (const [why, v, holds] of [
      ["medium confidence", verdict({ confidence: "medium" }), none],
      [
        "a concern",
        verdict({ items: items((id) => (id === "P2" ? "concern" : "clear")) }),
        none,
      ],
      ["an injection", verdict({ injection_suspected: true }), none],
      ["urgent", verdict({ urgent: true }), none],
      ["an animated GIF", verdict(), ["animated-gif"]],
      ["too many pictures", verdict(), ["too-many-pictures"]],
      ["over the token cap", verdict(), ["over-token-cap"]],
    ] as const) {
      assert.equal(
        decide(ok(v), holds as readonly AutomaticHold[]).decision,
        "hold",
        why,
      );
    }
  });

  void test("declines only a high-confidence violation of a standard that may decline, with a reason", () => {
    const selling = items((id) => (id === "P8" ? "violation" : "clear"));
    const d = decide(
      ok(
        verdict({
          recommendation: "decline",
          items: selling,
          author_reason: "The second chapter is an advertisement (P8).",
        }),
      ),
      none,
    );
    assert.deepEqual(d, {
      decision: "decline",
      reason: "The second chapter is an advertisement.",
    });
    // A standard that only holds can never decline.
    const addressed = items((id) => (id === "P13" ? "violation" : "clear"));
    assert.equal(
      decide(
        ok(
          verdict({
            recommendation: "decline",
            items: addressed,
            author_reason: "Words to the reviewer.",
          }),
        ),
        none,
      ).decision,
      "hold",
    );
    // Nor can a retired standard a stored verdict still names.
    const retired: ReviewItem[] = [
      ...items(),
      { policy: "P10", finding: "violation", evidence: [], note: "" },
    ];
    assert.equal(
      decide(
        ok(
          verdict({
            recommendation: "decline",
            items: retired,
            author_reason: "Strong language.",
          }),
        ),
        none,
      ).decision,
      "hold",
    );
    // Not without high confidence, without a reason, or when urgent.
    for (const v of [
      verdict({
        recommendation: "decline",
        confidence: "medium",
        items: selling,
        author_reason: "x",
      }),
      verdict({ recommendation: "decline", items: selling, author_reason: "" }),
      verdict({
        recommendation: "decline",
        items: selling,
        author_reason: "x",
        urgent: true,
      }),
      verdict({
        recommendation: "decline",
        items: selling,
        author_reason: "x",
        injection_suspected: true,
      }),
    ]) {
      assert.equal(decide(ok(v), none).decision, "hold");
    }
  });

  void test("every failure is a hold with the plain reason", () => {
    assert.deepEqual(decide(null, none), {
      decision: "hold",
      reason: PLAIN_HOLD,
    });
    for (const kind of [
      "refusal",
      "max-tokens",
      "invalid",
      "no-read",
      "api",
      "over-budget",
    ] as const) {
      assert.deepEqual(
        decide(
          {
            ok: false,
            kind,
            error: "x",
            usage: USAGE,
            model: "claude-haiku-5-5",
          },
          none,
        ),
        { decision: "hold", reason: PLAIN_HOLD },
        kind,
      );
    }
    // Urgent: the author reads only the plain line.
    assert.equal(
      decide(ok(verdict({ urgent: true, author_reason: "Explicit." })), none)
        .reason,
      PLAIN_HOLD,
    );
  });

  void test("a mode lets apply: nothing off or in shadow, never an approval in assist, all in auto", () => {
    assert.deepEqual(MODES, ["off", "shadow", "assist", "auto"]);
    const table = MODES.map((m) =>
      (["approve", "hold", "decline"] as const).map((d) => applied(d, m)),
    );
    assert.deepEqual(table, [
      [null, null, null],
      [null, null, null],
      [null, "hold", "decline"],
      ["approve", "hold", "decline"],
    ]);
  });
});

void suite("what the author reads", () => {
  void test("plain text: no address, markup, control character, standard's id, or the word beat", () => {
    assert.equal(
      sanitizeReason(
        "The <b>third beat</b> links to https://spam.example/x and evil.com\u0007 (P8), a policy violation.",
      ),
      "The third chapter links to and, a concern.",
    );
    assert.equal(sanitizeReason("Two beats repeat."), "Two chapters repeat.");
    assert.equal(sanitizeReason("Heartbeat is fine."), "Heartbeat is fine.");
    assert.equal(sanitizeReason("‮evil​"), "evil");
  });

  void test("at most the limit, cut at a word", () => {
    const long = "word ".repeat(300);
    const cut = sanitizeReason(long);
    assert.ok(cut.length <= REASON_LIMIT, String(cut.length));
    assert.ok(cut.endsWith("word…"));
    const held = holdReason(long);
    assert.ok(held.length <= REASON_LIMIT);
    assert.ok(held.endsWith(PLAIN_HOLD));
    assert.equal(holdReason(""), PLAIN_HOLD);
  });
});

void suite("what it costs", () => {
  void test("by Anthropic's list prices, cache reads cheaper", () => {
    assert.equal(
      costMicros("claude-haiku-5-5", {
        inputTokens: 20_000,
        outputTokens: 4_000,
        cacheReadTokens: 4_000,
        cacheWriteTokens: 0,
      }),
      2000 + 2000 + 40,
    );
    assert.equal(
      costMicros("claude-opus-5-5", { ...USAGE, cacheWriteTokens: 1000 }),
      4000 + 2000 + 5000,
    );
    assert.throws(() => costMicros("gpt-5", USAGE), /no price/);
    assert.ok(worstCaseMicros("claude-haiku-5-5") < 50_000);
  });
});

/** A recorded Messages API answer. */
function answer(body: Record<string, unknown>): Response {
  return new Response(
    JSON.stringify({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-haiku-5-5",
      stop_details: null,
      usage: {
        input_tokens: 500,
        output_tokens: 50,
        cache_read_input_tokens: 0,
        cache_creation_input_tokens: 0,
      },
      ...body,
    }),
    { headers: { "content-type": "application/json", "request-id": "req_1" } },
  );
}

const CALLS_TOOL = {
  stop_reason: "tool_use",
  content: [
    { type: "thinking", thinking: "", signature: "sig" },
    { type: "tool_use", id: "toolu_1", name: "read_submission", input: {} },
  ],
};

function replayed(...answers: Record<string, unknown>[]) {
  const sent: Record<string, unknown>[] = [];
  const reviewer = new AnthropicReviewer({
    apiKey: "sk-test-never-sent",
    model: "claude-haiku-5-5",
    effort: "high",
    maxRetries: 0,
    fetch: (async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string) as Record<string, unknown>);
      const next = answers.shift();
      assert.ok(next !== undefined, "asked more than recorded");
      return answer(next);
    }) as unknown as typeof fetch,
  });
  return { reviewer, sent };
}

void suite("the call to Claude, replayed", () => {
  const request = {
    input: INPUT,
    pictures: [{ label: "the poster", png: PNG }],
  };

  void test("reads the story through its tool, then answers a verdict as structured output", async () => {
    const { reviewer, sent } = replayed(CALLS_TOOL, {
      stop_reason: "end_turn",
      content: [
        { type: "text", text: JSON.stringify(verdictAnswer(verdict())) },
      ],
    });
    const out = await reviewer.review(request);
    assert.ok(out.ok, JSON.stringify(out));
    assert.equal(out.usage.inputTokens, 1000);
    assert.equal(sent.length, 2);
    // The first turn carries none of the story.
    assert.ok(!JSON.stringify(sent[0]).includes("A tour of a cell"));
    const second = sent[1] as {
      messages: { role: string; content: unknown }[];
    };
    assert.deepEqual(second.messages[1]!.content, CALLS_TOOL.content);
    assert.match(
      JSON.stringify(second.messages[2]),
      /tool_result.*A tour of a cell/,
    );
    for (const body of sent) {
      assert.equal(
        (body["output_config"] as { effort: string }).effort,
        "high",
      );
      assert.equal((body["tool_choice"] as { type: string }).type, "auto");
      assert.ok(!("fallbacks" in body), "no refusal fallback");
    }
  });

  void test("a verdict given without reading the story is a failure", async () => {
    const { reviewer } = replayed({
      stop_reason: "end_turn",
      content: [
        { type: "text", text: JSON.stringify(verdictAnswer(verdict())) },
      ],
    });
    const out = await reviewer.review(request);
    assert.equal(out.ok ? "ok" : out.kind, "no-read");
  });

  void test("a refusal, a cut-off answer, invalid JSON and a missing standard are failures", async () => {
    const cases: [Record<string, unknown>, string][] = [
      [
        {
          stop_reason: "refusal",
          stop_details: {
            type: "refusal",
            category: "general_harms",
            explanation: null,
          },
          content: [],
        },
        "refusal",
      ],
      [
        { stop_reason: "max_tokens", content: [{ type: "text", text: "{" }] },
        "max-tokens",
      ],
      [
        {
          stop_reason: "end_turn",
          content: [{ type: "text", text: "approve" }],
        },
        "invalid",
      ],
      [
        {
          stop_reason: "end_turn",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                ...verdictAnswer(verdict()),
                findings: {},
              }),
            },
          ],
        },
        "invalid",
      ],
    ];
    for (const [second, kind] of cases) {
      const { reviewer } = replayed(CALLS_TOOL, second);
      const out = await reviewer.review(request);
      assert.equal(out.ok ? "ok" : out.kind, kind);
      if (!out.ok && kind === "refusal") {
        assert.equal(out.refusal, "general_harms");
      }
      assert.equal(decide(out, []).decision, "hold");
    }
  });

  void test("a story over the token cap is never sent", async () => {
    const { reviewer, sent } = replayed();
    const huge = {
      input: { ...INPUT, description: "x".repeat(400_000) },
      pictures: [],
    };
    const out = await reviewer.review(huge);
    assert.equal(out.ok ? "ok" : out.kind, "over-budget");
    assert.equal(sent.length, 0);
  });
});
