/**
 * Speech requests, queued and retried, so a line is late rather than
 * lost.
 *
 * A speech service limits how many requests an account may have open
 * at once: ElevenLabs answers a sixth concurrent request with 429
 * "concurrent_limit_exceeded (max 5 concurrent)". A beat's lines are
 * spoken in parallel, and several sessions, or Claude Desktop's two
 * server processes, may speak at the same time, so without a limit
 * lines were refused and played silent. Requests now wait their turn in
 * a queue shared by the process, first come first served, so a beat's
 * first line is asked for first. A request refused for being one too
 * many, by this process or another, is tried again after a growing
 * pause.
 */

import type { Speech, TTSProvider } from "./host.ts";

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
 * How many speech requests one process has open at once, by default:
 * under ElevenLabs' five, so a second process, or the user's own use of
 * the account, still has room.
 */
export const SPEECH_CONCURRENCY = 3;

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

export interface RetryOptions {
  /** How many times a refused request is tried again. */
  readonly retries?: number;
  /** The first pause, in ms; each after doubles, up to `maxDelay`. */
  readonly delay?: number;
  readonly maxDelay?: number;
  /** Waits; a test passes one that does not. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Spreads retries so processes refused together do not retry together. */
  readonly random?: () => number;
  /** Told of each retry, for a log. */
  readonly onRetry?: (attempt: number, ms: number, err: SpeechError) => void;
}

/**
 * Whether a refusal will likely pass if asked again: too many requests
 * at once (429), or the service busy for the moment (503).
 */
function transient(err: unknown): err is SpeechError {
  return (
    err instanceof SpeechError && (err.status === 429 || err.status === 503)
  );
}

/**
 * A speech service whose requests wait their turn in `queue` and are
 * tried again when refused for being too many. A request holds its
 * place while it waits to retry, so a process that is being refused
 * asks less often, not more. Other failures, and a request still
 * refused after its retries, fail as before: the line plays silent,
 * with captions.
 */
export function queuedSpeech(
  tts: TTSProvider,
  queue: SpeechQueue,
  options: RetryOptions = {},
): TTSProvider {
  const retries = options.retries ?? 8;
  const delay = options.delay ?? 500;
  const maxDelay = options.maxDelay ?? 8000;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = options.random ?? Math.random;
  return {
    voiceKey: tts.voiceKey,
    speak(text, context): Promise<Speech> {
      return queue.run(async () => {
        for (let attempt = 1; ; attempt++) {
          try {
            return await tts.speak(text, context);
          } catch (err) {
            if (!transient(err) || attempt > retries) {
              throw err;
            }
            const backoff = Math.min(maxDelay, delay * 2 ** (attempt - 1));
            const ms = Math.max(
              (err.retryAfter ?? 0) * 1000,
              backoff * (0.75 + 0.5 * random()),
            );
            options.onRetry?.(attempt, ms, err);
            await sleep(ms);
          }
        }
      });
    },
  };
}
