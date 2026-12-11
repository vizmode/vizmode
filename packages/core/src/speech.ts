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

/**
 * How many requests the speech service's account has open, as it says
 * with each answer: ElevenLabs' `current-concurrent-requests` and
 * `maximum-concurrent-requests` headers, on its speech and its refusals.
 */
export interface Concurrency {
  /** The account's requests open as it answered, this one included. */
  readonly current: number;
  /** The most the account's plan allows open at once. */
  readonly maximum: number;
}

/** The concurrency the headers say, if both are whole numbers. */
export function concurrencyOf(headers: {
  get(name: string): string | null;
}): Concurrency | undefined {
  const said = (name: string) => {
    const value = headers.get(name);
    return value === null || !/^\s*\d{1,6}\s*$/.test(value)
      ? undefined
      : Number(value);
  };
  const current = said("current-concurrent-requests");
  const maximum = said("maximum-concurrent-requests");
  return current === undefined || maximum === undefined || maximum < 1
    ? undefined
    : { current, maximum };
}

/** A speech service's refusal, with what it said and when to try again. */
export class SpeechError extends Error {
  /** The HTTP status. */
  readonly status: number;
  /** Seconds to wait before trying again, when the service said. */
  readonly retryAfter: number | undefined;
  /** The account's requests open, when the service said. */
  readonly concurrency: Concurrency | undefined;

  constructor(
    message: string,
    status: number,
    retryAfter?: number,
    concurrency?: Concurrency,
  ) {
    super(message);
    this.name = "SpeechError";
    this.status = status;
    this.retryAfter = retryAfter;
    this.concurrency = concurrency;
  }
}

/**
 * How many speech requests one process has open at once, by default: a
 * local server's, across its sessions (VIZMODE_TTS_CONCURRENCY sets
 * another), or a hosted story's, in its isolate. ElevenLabs' Pro plan,
 * the hosted service's, allows 10 at once on v4 Turbo, so 5 leaves room
 * for another story speaking at the same time. Hosted, every story's
 * requests also pass one gate for the whole service, which holds them
 * all under the account's limit (SpeechGate; vizmode-mcp's gate/).
 */
export const SPEECH_CONCURRENCY = 5;

/**
 * Runs tasks at most `limit` at a time, in the order they come, and
 * fewer while the speech service says its account allows fewer
 * (`learn`).
 */
export class SpeechQueue {
  readonly limit: number;
  /** The most the service's account allows at once, once it has said. */
  #ceiling = Number.POSITIVE_INFINITY;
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

  /** How many may run at once now: the limit, or the account's if lower. */
  get allowed(): number {
    return Math.max(1, Math.min(this.limit, this.#ceiling));
  }

  /**
   * Notes the most the service's account allows at once, as its answer
   * said (Concurrency.maximum): the queue runs no more than that, and
   * starts tasks in line if that allows more than before.
   */
  learn(maximum: number): void {
    if (!Number.isInteger(maximum) || maximum < 1) {
      return;
    }
    this.#ceiling = maximum;
    this.#pump();
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.#running >= this.allowed || this.#waiting.length > 0) {
      await new Promise<void>((resolve) => {
        this.#waiting.push(resolve);
      });
    } else {
      this.#running++;
    }
    try {
      return await task();
    } finally {
      this.#running--;
      this.#pump();
    }
  }

  /** Starts the next in line while there is room. */
  #pump(): void {
    while (this.#running < this.allowed && this.#waiting.length > 0) {
      this.#running++;
      this.#waiting.shift()!();
    }
  }
}

/**
 * A slot to make one speech request in, from a gate shared by more
 * than one process: the hosted service's, which holds every story's
 * requests under the account's limit. Returned once the request is
 * answered, with what the answer said.
 */
export interface SpeechSlot {
  release(outcome: SpeechOutcome): void;
}

/** What a speech request's answer said, for the gate it was made in. */
export interface SpeechOutcome {
  /** Refused for being one too many (429): the gate backs off. */
  readonly refused: boolean;
  /** Seconds the service said to wait, when it said. */
  readonly retryAfter?: number;
  /** The account's requests open, when the service said. */
  readonly concurrency?: Concurrency;
}

/**
 * Hands out slots for speech requests, first come first served. A
 * request that can't have one yet waits for it; it never fails for
 * waiting. `since` is when the line first asked, kept across its
 * retries, so a request refused and tried again keeps its place.
 */
export interface SpeechGate {
  acquire(since: number): Promise<SpeechSlot>;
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
  /**
   * The gate every try takes a slot from, beneath the queue's own
   * bound: the hosted service's, across its stories.
   */
  readonly gate?: SpeechGate;
}

/** What an answer, or a refusal, said of the account's requests. */
function outcomeOf(
  answer: { readonly speech: Speech } | { readonly err: unknown },
): SpeechOutcome {
  if ("speech" in answer) {
    const c = answer.speech.concurrency;
    return { refused: false, ...(c === undefined ? {} : { concurrency: c }) };
  }
  const err = answer.err;
  if (!(err instanceof SpeechError)) {
    return { refused: false };
  }
  return {
    refused: err.status === 429,
    ...(err.retryAfter === undefined ? {} : { retryAfter: err.retryAfter }),
    ...(err.concurrency === undefined ? {} : { concurrency: err.concurrency }),
  };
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
 *
 * The queue runs no more at once than the service says the account
 * allows (its concurrency headers), whatever it was given. With a
 * `gate`, each try also holds one of the gate's slots while it is made,
 * and tells the gate what the service said.
 */
export function queuedSpeech(
  tts: TTSProvider,
  queue: SpeechQueue,
  options: SpeechRetryOptions = {},
): TTSProvider {
  const { retries, gate, ...rest } = options;
  const policy: RetryOptions = {
    ...SPEECH_RETRY,
    ...rest,
    ...(retries === undefined ? {} : { attempts: retries + 1 }),
  };
  const attempt = async (
    text: string,
    context: Parameters<TTSProvider["speak"]>[1],
    since: number,
  ): Promise<Speech> => {
    const slot = await gate?.acquire(since);
    let outcome: SpeechOutcome = { refused: false };
    try {
      const speech = await tts.speak(text, context);
      outcome = outcomeOf({ speech });
      return speech;
    } catch (err) {
      outcome = outcomeOf({ err });
      throw err;
    } finally {
      slot?.release(outcome);
      if (outcome.concurrency !== undefined) {
        queue.learn(outcome.concurrency.maximum);
      }
    }
  };
  return {
    voiceKey: tts.voiceKey,
    ...(tts.pronunciation === undefined
      ? {}
      : { pronunciation: tts.pronunciation }),
    speak(text, context): Promise<Speech> {
      const since = Date.now();
      return queue.run(() =>
        retrying(() => attempt(text, context, since), policy),
      );
    },
  };
}
