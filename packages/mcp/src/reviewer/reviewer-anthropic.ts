/**
 * The review agent's call to Claude, through Anthropic's SDK: two turns.
 *
 * 1. The system prompt and a first turn of VizMode's own words, with one
 *    tool, read_submission. Claude calls it.
 * 2. That call answered with the story: its words as one JSON text
 *    block, then each picture after a label of ours. Claude answers its
 *    verdict as structured output (output_config.format), which may sit
 *    beside a tool in one request (the structured outputs docs: "JSON
 *    outputs and strict tool use … work together").
 *
 * The story reaches Claude only inside that tool result, so nothing in
 * it can pose as VizMode's instructions. Turn 2 sends turn 1's content
 * back unchanged, thinking blocks and all, as preserved thinking asks,
 * and reads the stable prefix (tool and system prompt) from the cache.
 *
 * No refusal fallback: a fallback model would quietly review under
 * other judgment, so a refusal is a hold (notebooks/review-agent.md).
 * Every way this ends without a valid verdict is a failure, which the
 * decision table holds; nothing here throws for a reason the model
 * gave. Network and API errors throw, for the Workflow step to retry.
 */

import Anthropic from "@anthropic-ai/sdk";
import type {
  ContentBlockParam,
  Message,
  MessageCreateParamsNonStreaming,
  MessageParam,
} from "@anthropic-ai/sdk/resources/messages";
import { base64 } from "@vizmode/core/story";
import type {
  Effort,
  ReviewOutcome,
  ReviewRequest,
  ReviewUsage,
  Reviewer,
} from "./reviewer.ts";
import {
  FIRST_TURN,
  MAX_INPUT_TOKENS,
  MAX_OUTPUT_TOKENS,
  NO_USAGE,
  READ_SUBMISSION,
  estimateInputTokens,
  readVerdict,
  systemPrompt,
  verdictSchema,
} from "./reviewer.ts";

/** The SDK's own retries of 429 and 5xx, before the step's. */
const SDK_RETRIES = 2;

/** How long one request may take: a review thinks, then answers. */
const REQUEST_TIMEOUT_MS = 4 * 60 * 1000;

export interface AnthropicReviewerOptions {
  readonly apiKey: string;
  readonly model: string;
  readonly effort: Effort;
  /** For tests and the eval's dry run: the SDK's fetch. */
  readonly fetch?: typeof fetch;
  /** For the eval: no retries, to see each failure. */
  readonly maxRetries?: number;
}

/** What Claude is sent on both turns: the same, so the prefix caches. */
function request(
  model: string,
  effort: Effort,
  messages: MessageParam[],
): MessageCreateParamsNonStreaming {
  return {
    model,
    max_tokens: MAX_OUTPUT_TOKENS,
    system: [
      {
        type: "text",
        text: systemPrompt(),
        cache_control: { type: "ephemeral" },
      },
    ],
    tools: [READ_SUBMISSION],
    tool_choice: { type: "auto" },
    thinking: { type: "adaptive" },
    output_config: {
      effort,
      format: { type: "json_schema", schema: verdictSchema() },
    },
    messages,
  };
}

function usageOf(...messages: Message[]): ReviewUsage {
  return messages.reduce(
    (sum, m) => ({
      inputTokens: sum.inputTokens + m.usage.input_tokens,
      outputTokens: sum.outputTokens + m.usage.output_tokens,
      cacheReadTokens:
        sum.cacheReadTokens + (m.usage.cache_read_input_tokens ?? 0),
      cacheWriteTokens:
        sum.cacheWriteTokens + (m.usage.cache_creation_input_tokens ?? 0),
    }),
    NO_USAGE,
  );
}

/** The tool result: the story's words, then each picture after its label. */
export function submissionContent(
  r: ReviewRequest,
): Exclude<ContentBlockParam, string>[] {
  const blocks: Exclude<ContentBlockParam, string>[] = [
    { type: "text", text: JSON.stringify(r.input) },
  ];
  r.pictures.forEach((p, i) => {
    blocks.push({ type: "text", text: `Picture ${i + 1}: ${p.label}` });
    blocks.push({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: base64(p.png) },
    });
  });
  return blocks;
}

export class AnthropicReviewer implements Reviewer {
  readonly model: string;
  readonly #effort: Effort;
  readonly #client: Anthropic;

  constructor(o: AnthropicReviewerOptions) {
    this.model = o.model;
    this.#effort = o.effort;
    this.#client = new Anthropic({
      apiKey: o.apiKey,
      maxRetries: o.maxRetries ?? SDK_RETRIES,
      timeout: REQUEST_TIMEOUT_MS,
      ...(o.fetch === undefined ? {} : { fetch: o.fetch }),
    });
  }

  async review(r: ReviewRequest): Promise<ReviewOutcome> {
    const fail = (
      kind: Extract<ReviewOutcome, { ok: false }>["kind"],
      error: string,
      usage: ReviewUsage,
      refusal?: string | null,
    ): ReviewOutcome => ({
      ok: false,
      kind,
      error,
      usage,
      model: this.model,
      ...(refusal === undefined ? {} : { refusal }),
    });
    const estimate = estimateInputTokens(r);
    if (estimate > MAX_INPUT_TOKENS) {
      return fail(
        "over-budget",
        `the story is about ${estimate} tokens, over the cap of ${MAX_INPUT_TOKENS}`,
        NO_USAGE,
      );
    }
    const messages: MessageParam[] = [
      { role: "user", content: r.firstTurn ?? FIRST_TURN },
    ];
    const first = await this.#client.messages.create(
      request(this.model, this.#effort, messages),
    );
    if (first.stop_reason === "refusal") {
      return fail(
        "refusal",
        "the model refused before reading the story",
        usageOf(first),
        first.stop_details?.category ?? null,
      );
    }
    const call = first.content.find(
      (b) => b.type === "tool_use" && b.name === READ_SUBMISSION.name,
    );
    if (first.stop_reason !== "tool_use" || call?.type !== "tool_use") {
      return fail(
        "no-read",
        `the model answered without reading the story (stop: ${first.stop_reason})`,
        usageOf(first),
      );
    }
    messages.push({ role: "assistant", content: first.content });
    messages.push({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: call.id,
          content: submissionContent(r) as never,
        },
      ],
    });
    const second = await this.#client.messages.create(
      request(this.model, this.#effort, messages),
    );
    const usage = usageOf(first, second);
    if (second.stop_reason === "refusal") {
      return fail(
        "refusal",
        "the model refused to review the story",
        usage,
        second.stop_details?.category ?? null,
      );
    }
    if (second.stop_reason === "max_tokens") {
      return fail("max-tokens", "the verdict was cut off", usage);
    }
    if (second.stop_reason !== "end_turn") {
      return fail(
        "invalid",
        `the review ended with ${second.stop_reason}, not a verdict`,
        usage,
      );
    }
    const text = second.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return fail("invalid", "the verdict is not JSON", usage);
    }
    const read = readVerdict(json);
    if ("error" in read) {
      return fail("invalid", read.error, usage);
    }
    return { ok: true, verdict: read.verdict, usage, model: this.model };
  }
}
