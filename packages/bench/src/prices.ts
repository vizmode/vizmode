/**
 * What the bench's models cost, at list price, per request. Kept here
 * and not in the gallery reviewer's table (mcp's reviewer.ts PRICES),
 * which names the models review may run on: the bench also prices
 * Fable 5.2, and Haiku 5.5 past 100,000 tokens, where a story's later
 * requests are.
 */

/** Usage of one request, or a sum of them. */
export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export const NO_USAGE: Usage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/** Dollars per million tokens. */
interface Price {
  readonly input: number;
  readonly cacheWrite: number;
  readonly cacheRead: number;
  readonly output: number;
}

/**
 * List prices on 2026-12-17 (the claude-api reference, cached
 * 2026-11-03): cache writes at 1.25 times input (five-minute cache),
 * reads as listed. Haiku 5.5 is $0.10 / $0.50 for a prompt of up to
 * 100,000 tokens and $0.50 / $2.50 beyond, its cache rates assumed to
 * scale alike.
 */
const PRICES: Readonly<Record<string, readonly [Price, Price?]>> = {
  "claude-fable-5-2": [
    { input: 8, cacheWrite: 10, cacheRead: 0.2, output: 40 },
  ],
  "claude-opus-5-5": [{ input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 }],
  "claude-sonnet-5-5": [
    { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 },
  ],
  "claude-haiku-5-5": [
    { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
    { input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 },
  ],
};

/** The bench's short names for the models. */
export const MODELS: Readonly<Record<string, string>> = {
  fable: "claude-fable-5-2",
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
};

/** A model's short name, "opus", or its id where it has none. */
export function shortName(model: string): string {
  return Object.entries(MODELS).find(([, id]) => id === model)?.[0] ?? model;
}

export function isPriced(model: string): boolean {
  return PRICES[model] !== undefined;
}

/** One request's cost in micro-dollars, priced by its prompt's size. */
export function requestMicros(model: string, u: Usage): number {
  const prices = PRICES[model];
  if (prices === undefined) {
    throw new Error(`no price is known for the model ${model}`);
  }
  const prompt = u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens;
  const p = prompt > 100_000 && prices[1] !== undefined ? prices[1] : prices[0];
  return Math.ceil(
    u.inputTokens * p.input +
      u.cacheWriteTokens * p.cacheWrite +
      u.cacheReadTokens * p.cacheRead +
      u.outputTokens * p.output,
  );
}

export function addUsage(sum: Usage, u: Usage): Usage {
  return {
    inputTokens: sum.inputTokens + u.inputTokens,
    outputTokens: sum.outputTokens + u.outputTokens,
    cacheReadTokens: sum.cacheReadTokens + u.cacheReadTokens,
    cacheWriteTokens: sum.cacheWriteTokens + u.cacheWriteTokens,
  };
}

/** A Messages API response's usage, as the bench counts it. */
export function usageOf(m: {
  readonly usage: {
    readonly input_tokens: number;
    readonly output_tokens: number;
    readonly cache_read_input_tokens?: number | null;
    readonly cache_creation_input_tokens?: number | null;
  };
}): Usage {
  return {
    inputTokens: m.usage.input_tokens,
    outputTokens: m.usage.output_tokens,
    cacheReadTokens: m.usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: m.usage.cache_creation_input_tokens ?? 0,
  };
}

export const dollars = (micros: number): string =>
  `$${(micros / 1e6).toFixed(2)}`;
