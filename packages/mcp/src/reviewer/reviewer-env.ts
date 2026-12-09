/**
 * Which reviewer the Worker's configuration makes: Anthropic's, with the
 * key and model it names; the fixture, in the tests alone; or none, and
 * then the agent does not run and submissions wait for the maintainer.
 */

import type { Env } from "../cloudflare.ts";
import type { Effort, Reviewer } from "./reviewer.ts";
import {
  DAILY_REVIEWS_PER_PERSON,
  DEFAULT_REVIEW_EFFORT,
  DEFAULT_REVIEW_MODEL,
  EFFORTS,
} from "./reviewer.ts";
import { AnthropicReviewer } from "./reviewer-anthropic.ts";
import { FIXTURE_MODEL, FixtureReviewer } from "./reviewer-fixture.ts";

type ReviewEnv = Pick<
  Env,
  | "ANTHROPIC_API_KEY"
  | "REVIEW_MODEL"
  | "REVIEW_EFFORT"
  | "VIZMODE_REVIEWER"
  | "VIZMODE_NO_NETWORK"
  | "REVIEW_DAILY_PER_PERSON"
>;

function fixture(env: ReviewEnv): boolean {
  return env.VIZMODE_REVIEWER === "fixture" && env.VIZMODE_NO_NETWORK === "1";
}

/** The model the agent asks. */
export function modelOf(env: ReviewEnv): string {
  if (fixture(env)) {
    return FIXTURE_MODEL;
  }
  const given = env.REVIEW_MODEL?.trim();
  return given === undefined || given === "" ? DEFAULT_REVIEW_MODEL : given;
}

export function effortOf(env: ReviewEnv): Effort {
  const given = env.REVIEW_EFFORT?.trim() as Effort | undefined;
  return given !== undefined && EFFORTS.includes(given)
    ? given
    : DEFAULT_REVIEW_EFFORT;
}

/** Agent reviews one person may have in a day; past it, the maintainer's. */
export function dailyCapOf(env: ReviewEnv): number {
  const n = Number(env.REVIEW_DAILY_PER_PERSON);
  return Number.isInteger(n) && n > 0 ? n : DAILY_REVIEWS_PER_PERSON;
}

/**
 * The length of the day the daily cap counts in, in ms, where the tests
 * shorten it (VIZMODE_REVIEW_DAY_MS, with the network guard on alone);
 * undefined for the UTC day.
 */
export function budgetDayMsOf(
  env: Pick<Env, "VIZMODE_REVIEW_DAY_MS" | "VIZMODE_NO_NETWORK">,
): number | undefined {
  const n = Number(env.VIZMODE_REVIEW_DAY_MS);
  return env.VIZMODE_NO_NETWORK === "1" && Number.isFinite(n) && n > 0
    ? n
    : undefined;
}

/** Whether the agent can run: a key, or the tests' fixture. */
export function agentConfigured(env: ReviewEnv): boolean {
  return (
    fixture(env) ||
    (env.ANTHROPIC_API_KEY !== undefined && env.ANTHROPIC_API_KEY.trim() !== "")
  );
}

/** The reviewer, or null where the agent does not run. */
export function reviewerOf(env: ReviewEnv): Reviewer | null {
  if (fixture(env)) {
    return new FixtureReviewer();
  }
  const apiKey = env.ANTHROPIC_API_KEY?.trim();
  if (apiKey === undefined || apiKey === "") {
    return null;
  }
  return new AnthropicReviewer({
    apiKey,
    model: modelOf(env),
    effort: effortOf(env),
  });
}
