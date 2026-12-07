/**
 * Trying work again when it fails for a reason that may pass: a
 * storage service unavailable for a moment, a connection reset, a
 * service refusing one request too many. One helper for every host, so
 * that a speech request, the put that stores its audio and the
 * registry write that holds it all retry alike, and one judgment of
 * which failures are worth trying again.
 *
 * Retries here are few and short, so that nothing anyone waits on is
 * held long. A failure that outlasts them is not the end: where the
 * work is a line's speech, the session tries again later on its own
 * (Session's voiceLater), and again when the line is next needed.
 */

/**
 * When a failure may pass if the work is tried again:
 *
 * - "now": a moment from now, with backoff (a service busy or
 *   unavailable, a connection reset, a rate limit);
 * - "later": not now, but on a later round (a Durable Object that says
 *   it is overloaded, where retrying at once adds to the load, and
 *   failures nothing says the cause of);
 * - "never": the request itself is wrong (a refusal for what was asked,
 *   or a fault in VizMode), so asking again gets the same answer.
 */
export type Retry = "now" | "later" | "never";

/**
 * The error codes Cloudflare's storage (R2) ends a message with that
 * may pass (developers.cloudflare.com/r2/api/error-codes): an internal
 * error, a body cut short, the service unavailable, the client cut off,
 * too many requests. Its other codes say the request is wrong.
 */
const TRANSIENT_STORAGE_CODES: ReadonlySet<number> = new Set([
  10001, 10013, 10043, 10054, 10058,
]);

/** What a network failure says, in the runtimes VizMode runs on. */
const NETWORK =
  /network connection lost|fetch failed|socket hang up|other side closed|connection (?:reset|refused|closed|lost)|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE|EAI_AGAIN|UND_ERR_SOCKET|timed out/i;

const NETWORK_CODES: ReadonlySet<string> = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
  "UND_ERR_CONNECT_TIMEOUT",
]);

/** Whether an HTTP status may pass: a timeout, too early, too many, or the server's. */
function transientStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

/** The storage error code a message ends with, as in "put: … (10043)". */
export function storageCode(message: string): number | undefined {
  const m = /\((\d{5,6})\)\s*$/.exec(message);
  return m === null ? undefined : Number(m[1]);
}

function field(err: unknown, name: string): unknown {
  return typeof err === "object" && err !== null
    ? (err as Record<string, unknown>)[name]
    : undefined;
}

/** Whether the error, or one that caused it, is a network failure. */
function network(err: unknown, depth = 0): boolean {
  if (depth > 4 || typeof err !== "object" || err === null) {
    return false;
  }
  const code = field(err, "code");
  if (typeof code === "string" && NETWORK_CODES.has(code)) {
    return true;
  }
  const message = field(err, "message");
  if (typeof message === "string" && NETWORK.test(message)) {
    return true;
  }
  return network(field(err, "cause"), depth + 1);
}

/**
 * When the failure `err` may pass, judged by what it carries: a Durable
 * Object's `overloaded` and `retryable`, an HTTP `status` (a speech
 * service's, a route's), a storage code at the end of its message, or
 * the words of a network failure. A JavaScript engine's own error is a
 * fault in VizMode, which no retry mends.
 */
export function whenToRetry(err: unknown): Retry {
  if (field(err, "overloaded") === true) {
    return "later";
  }
  if (field(err, "retryable") === true) {
    return "now";
  }
  const status = field(err, "status");
  if (typeof status === "number" && status >= 400) {
    return transientStatus(status) ? "now" : "never";
  }
  const message = field(err, "message");
  const code = typeof message === "string" ? storageCode(message) : undefined;
  if (code !== undefined) {
    return TRANSIENT_STORAGE_CODES.has(code) ? "now" : "never";
  }
  if (network(err)) {
    return "now";
  }
  if (
    err instanceof TypeError ||
    err instanceof RangeError ||
    err instanceof ReferenceError ||
    err instanceof SyntaxError
  ) {
    return "never";
  }
  return "later";
}

/** Seconds the failure says to wait before trying again, if it says. */
function retryAfter(err: unknown): number | undefined {
  const after = field(err, "retryAfter");
  return typeof after === "number" && Number.isFinite(after) && after > 0
    ? after
    : undefined;
}

export interface RetryPolicy {
  /** How many times the work is tried in all, the first included. */
  readonly attempts: number;
  /** The first pause, in ms; each after doubles, up to `maxDelay`. */
  readonly delay: number;
  readonly maxDelay: number;
  /**
   * The most the pauses may add up to, in ms: a pause past it, as a
   * long Retry-After asks, is not waited, and the failure stands.
   */
  readonly budget: number;
}

/**
 * Storage and registry calls: four tries within about three and a half
 * seconds of pauses, so a readout that waits on a read is never held
 * long. The first pause is half a second, since R2 takes one write a
 * second to a key, and a put tried again sooner may be refused for it.
 */
export const STORAGE_RETRY: RetryPolicy = {
  attempts: 4,
  delay: 500,
  maxDelay: 2000,
  budget: 5000,
};

export interface RetryOptions extends Partial<RetryPolicy> {
  /** Waits; a test passes one that does not. */
  readonly sleep?: (ms: number) => Promise<void>;
  /** Spreads retries, so callers refused together do not retry together. */
  readonly random?: () => number;
  /** Which failures to try again now; whenToRetry by default. */
  readonly retry?: (err: unknown) => boolean;
  /** Told of each retry, for a log. */
  readonly onRetry?: (attempt: number, ms: number, err: unknown) => void;
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Does `work`, trying again after a pause when it fails for a reason
 * that may pass now (whenToRetry), up to the policy's attempts and
 * budget. Each pause doubles, spread a quarter either way, and is at
 * least what the failure's Retry-After asks. The last failure is
 * thrown as it was, so its caller judges it as before. Only work that
 * can be done twice may be given: an idempotent write, a read.
 */
export async function retrying<T>(
  work: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const policy = { ...STORAGE_RETRY, ...options };
  const sleep = options.sleep ?? wait;
  const random = options.random ?? Math.random;
  const again = options.retry ?? ((err) => whenToRetry(err) === "now");
  let waited = 0;
  for (let attempt = 1; ; attempt++) {
    try {
      return await work(attempt);
    } catch (err) {
      if (attempt >= policy.attempts || !again(err)) {
        throw err;
      }
      const backoff = Math.min(
        policy.maxDelay,
        policy.delay * 2 ** (attempt - 1),
      );
      const ms = Math.max(
        (retryAfter(err) ?? 0) * 1000,
        backoff * (0.75 + 0.5 * random()),
      );
      if (waited + ms > policy.budget) {
        throw err;
      }
      waited += ms;
      options.onRetry?.(attempt, ms, err);
      await sleep(ms);
    }
  }
}

/**
 * How long a session waits before voicing again lines whose speech
 * failed for a reason that may pass, `failingFor` ms after the first
 * such failure of the run: half as long as it has been failing, from
 * 20 s up to half an hour, spread a fifth either way. Undefined once it
 * has failed for a day: from then on the lines are voiced again only
 * when next needed (a play, a commit, an export).
 */
export function voiceRetryDelay(
  failingFor: number,
  random: () => number = Math.random,
): number | undefined {
  if (failingFor > VOICE_RETRY_FOR) {
    return undefined;
  }
  const base = Math.min(30 * 60_000, Math.max(20_000, failingFor / 2));
  return Math.round(base * (0.8 + 0.4 * random()));
}

/** How long lines are voiced again on their own, in ms: a day. */
export const VOICE_RETRY_FOR = 24 * 60 * 60_000;
