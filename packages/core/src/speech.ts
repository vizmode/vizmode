/**
 * Speech requests, queued and retried, so a line is late rather than
 * lost.
 *
 * A speech service limits how many requests an account may have open at
 * once, by its plan: ElevenLabs answers one past the limit with 429, as
 * "concurrent_limit_exceeded (max 5 concurrent)" on the Creator plan. A
 * beat's lines are spoken in parallel, and several sessions, or Claude
 * Desktop's two server processes, may speak at the same time, so
 * without a limit lines were refused and played silent. Requests now
 * wait their turn in a queue shared by the process, first come first
 * served, so a beat's first line is asked for first. A request refused
 * for being one too many, by this process or another, or failing for
 * any other reason that may pass, is tried again after a growing pause
 * (retry.ts).
 */

import type { Speech, TTSProvider } from "./host.ts";
import type { RetryOptions, RetryPolicy } from "./retry.ts";
import { retrying } from "./retry.ts";

/**
 * How many characters speaking `text` costs, as a speech service bills
 * them: by character, so a letter outside the basic plane is one.
 */
export function speechCharacters(text: string): number {
  let n = 0;
  for (const _ of text) {
    n++;
  }
  return n;
}

/** A speech service's refusal, with what it said and when to try again. */
export class SpeechError extends Error {
  /** The HTTP status. */
  readonly status: number;
  /** Seconds to wait before trying again, when the service said. */
  readonly retryAfter: number | undefined;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.name = "SpeechError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

/**
 * How many speech requests one process has open at once, by default: a
 * local server's, across its sessions (VIZMODE_TTS_CONCURRENCY sets
 * another), or a hosted story's, in its isolate. ElevenLabs' Pro plan,
 * the hosted service's, allows 10 at once on Multilingual v2 and 20 on
 * Flash and Turbo (its models page), so 5 leaves room for another story
 * speaking at the same time. Nothing yet holds all the hosted service's
 * stories together under the account's limit: issue #176.
 */
export const SPEECH_CONCURRENCY = 5;

/** Runs tasks at most `limit` at a time, in the order they come. */
export class SpeechQueue {
  readonly limit: number;
  #running = 0;
  readonly #waiting: (() => void)[] = [];

  constructor(limit: number = SPEECH_CONCURRENCY) {
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error(
        `speech concurrency is ${String(limit)}; give a whole number of requests at once, 1 or more`,
      );
    }
    this.limit = limit;
  }

  /** How many tasks are running now. */
  get running(): number {
    return this.#running;
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.#running >= this.limit) {
      await new Promise<void>((resolve) => this.#waiting.push(resolve));
    } else {
      this.#running++;
    }
    try {
      return await task();
    } finally {
      // The slot passes straight to the next in line, if there is one.
      const next = this.#waiting.shift();
      if (next === undefined) {
        this.#running--;
      } else {
        next();
      }
    }
  }
}

/**
 * Speech requests: up to seven tries within half a minute of pauses.
 * A line's speech is made after its commit is answered, so this holds
 * no answer; a frame or film at a word waits for it.
 */
export const SPEECH_RETRY: RetryPolicy = {
  attempts: 7,
  delay: 500,
  maxDelay: 8000,
  budget: 30_000,
};

export interface SpeechRetryOptions extends Omit<
  RetryOptions,
  "attempts" | "retry"
> {
  /** How many times a request that failed for a reason that may pass is tried again. */
  readonly retries?: number;
}

/**
 * A speech service whose requests wait their turn in `queue` and are
 * tried again when they fail for a reason that may pass (retry.ts's
 * whenToRetry): too many at once (429, waiting out the service's
 * Retry-After), the service's own failure (5xx), a connection reset.
 * A request holds its place while it waits to retry, so a process that
 * is being refused asks less often, not more. A request refused for
 * what it asks (another 4xx) fails at once, and one still failing
 * after its retries fails as before: the line plays with captions, and
 * the session tries it again later (Session's voiceLater).
 */
export function queuedSpeech(
  tts: TTSProvider,
  queue: SpeechQueue,
  options: SpeechRetryOptions = {},
): TTSProvider {
  const { retries, ...rest } = options;
  const policy: RetryOptions = {
    ...SPEECH_RETRY,
    ...rest,
    ...(retries === undefined ? {} : { attempts: retries + 1 }),
  };
  return {
    voiceKey: tts.voiceKey,
    speak(text, context): Promise<Speech> {
      return queue.run(() => retrying(() => tts.speak(text, context), policy));
    },
  };
}
