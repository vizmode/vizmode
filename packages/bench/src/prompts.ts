/**
 * The bench's prompts and their hidden rubrics (notebooks/bench.md,
 * "The prompt set"): each a short request as a person types it, with
 * the claims a good answer conveys (`must`), what a viewer should see
 * (`show`), the misconceptions it must not teach (`avoid`), the catalog
 * assets that fit, and the one reply a clarifying question gets.
 *
 * The rules a prompt meets are checked here, by `promptProblems`, and
 * held by a test. So is the rule that model-facing text never shares a
 * phrase with a prompt or a claim (`leaks`): a guide tuned on the very
 * words that score it would make the bench measure recall.
 */

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** One claim of a rubric, weighted where it counts toward coverage. */
export interface Claim {
  readonly id: string;
  readonly claim: string;
  readonly weight: number;
}

export interface Prompt {
  readonly id: string;
  readonly version: number;
  readonly category: string;
  readonly prompt: string;
  readonly must: readonly Claim[];
  readonly show: readonly Claim[];
  readonly avoid: readonly { readonly id: string; readonly claim: string }[];
  readonly assets: {
    readonly expected: readonly string[];
    readonly acceptable: readonly string[];
  };
  readonly ifAsked: string;
  readonly sources: readonly {
    readonly title: string;
    readonly url?: string;
  }[];
}

export interface PromptSet {
  readonly split: string;
  readonly version: number;
  readonly canary: string;
  readonly prompts: readonly Prompt[];
}

const here = path.dirname(fileURLToPath(import.meta.url));

/** The dev split, in the repository. */
export const DEV = path.resolve(here, "../prompts/dev.json");

/** Reads a split, and its digest, which every result records. */
export async function loadPrompts(
  file: string,
): Promise<{ set: PromptSet; digest: string }> {
  const text = await fs.readFile(file, "utf8");
  return {
    set: JSON.parse(text) as PromptSet,
    digest: createHash("sha256").update(text).digest("hex").slice(0, 16),
  };
}

/** VizMode's own words, which a prompt written as a person would never uses. */
const VOCABULARY = /\b(beats?|scenes?|components?|callouts|narrat\w*)\b/i;

/** What is wrong with a split, one line a problem; none for a good one. */
export function promptProblems(set: PromptSet): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const p of set.prompts) {
    const at = `prompt ${p.id}`;
    if (ids.has(p.id)) {
      problems.push(`${at}: the id is used twice`);
    }
    ids.add(p.id);
    const words = p.prompt.trim().split(/\s+/).length;
    if (words < 3 || words > 25) {
      problems.push(`${at}: ${words} words, where a prompt has 3 to 25`);
    }
    if (VOCABULARY.test(p.prompt)) {
      problems.push(`${at}: names VizMode's own vocabulary`);
    }
    if (p.must.length < 3 || p.must.length > 7) {
      problems.push(`${at}: ${p.must.length} must claims, where 3 to 7 fit`);
    }
    if (p.show.length < 1 || p.show.length > 3) {
      problems.push(`${at}: ${p.show.length} show claims, where 1 to 3 fit`);
    }
    if (p.avoid.length < 1 || p.avoid.length > 3) {
      problems.push(`${at}: ${p.avoid.length} avoid claims, where 1 to 3 fit`);
    }
    const claimIds = [...p.must, ...p.show, ...p.avoid].map((c) => c.id);
    if (new Set(claimIds).size !== claimIds.length) {
      problems.push(`${at}: a claim id is used twice`);
    }
    for (const c of [...p.must, ...p.show]) {
      if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 3) {
        problems.push(`${at}: claim ${c.id} weighs ${c.weight}, not 1 to 3`);
      }
    }
    if (p.ifAsked.trim() === "") {
      problems.push(`${at}: no reply for a clarifying question`);
    }
    if (p.sources.length === 0) {
      problems.push(`${at}: no source for its claims`);
    }
  }
  return problems;
}

/** A text's words, lower case, with punctuation dropped. */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w !== "");
}

/** Every run of `n` words of a text, joined by spaces. */
export function shingles(text: string, n = 5): Set<string> {
  const words = wordsOf(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= words.length; i++) {
    out.add(words.slice(i, i + n).join(" "));
  }
  return out;
}

/**
 * The phrases of five words a split's prompts and claims share with
 * model-facing text, each with where it is; none when they share none.
 */
export function leaks(
  set: PromptSet,
  texts: readonly { readonly name: string; readonly text: string }[],
): string[] {
  const bench = new Map<string, string>();
  for (const p of set.prompts) {
    const parts: [string, string][] = [
      [`${p.id} prompt`, p.prompt],
      ...[...p.must, ...p.show, ...p.avoid].map((c): [string, string] => [
        `${p.id} ${c.id}`,
        c.claim,
      ]),
    ];
    for (const [where, text] of parts) {
      for (const s of shingles(text)) {
        bench.set(s, where);
      }
    }
  }
  const found: string[] = [];
  for (const { name, text } of texts) {
    for (const s of shingles(text)) {
      const where = bench.get(s);
      if (where !== undefined) {
        found.push(`"${s}": ${where}, and ${name}`);
      }
    }
  }
  return found;
}
