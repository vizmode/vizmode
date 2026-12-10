/**
 * The gate every hosted story's speech requests pass (issue #176): one
 * for the whole service, in the VoiceDomain (voice/), so that however
 * many stories speak at once, no more requests are open at ElevenLabs
 * than the account allows, and a busy moment queues fairly rather than
 * storming ElevenLabs with requests it refuses.
 *
 * - **The limit is ElevenLabs' own.** Every answer, speech or refusal,
 *   says how many requests the account has open and the most it may
 *   (`current-concurrent-requests`, `maximum-concurrent-requests`). The
 *   gate takes the most as its limit, starting from VIZMODE_VOICE_CONCURRENCY
 *   (10, Pro's, unless set) until an answer says. Requests open that the
 *   gate didn't let through, from another client of the same account,
 *   are left room for while the answers show them.
 * - **First come, first served.** A request waits in line by when its
 *   line first asked, kept across retries, so one refused and tried
 *   again keeps its place. A slot returned goes to the head of the line
 *   at once.
 * - **Refused, it backs off.** A 429 pauses every grant for the service's
 *   Retry-After, or half a second doubling to eight while refusals go
 *   on; the refused request asks again in its place.
 * - **Nothing holds a slot for long.** A slot not returned within a
 *   minute, as when its story was evicted mid-request, is taken back.
 * - **Waiting never fails.** A request waits up to WAIT_MS in one call,
 *   then asks again (gate-client), for as long as it takes.
 *
 * The gate is in memory: it coordinates requests while they are made,
 * and nothing in it needs to outlive them. An object restarted, as by a
 * deploy, forgets the slots it gave; their requests end within seconds,
 * and ElevenLabs' refusals cover the moment. It holds nothing anyone
 * reads: it is off every read path.
 */

import type { Concurrency, SpeechOutcome } from "@vizmode/core/hosted";

/** The limit until ElevenLabs says the account's: Pro's, for v4 Turbo. */
export const DEFAULT_CONCURRENCY = 10;

/** How long a slot may be held before the gate takes it back. */
export const SLOT_MS = 60_000;

/** How long one call waits for a slot before answering to ask again. */
export const WAIT_MS = 20_000;

/** The first pause after a refusal, and the longest. */
export const BACKOFF_MS = 500;
export const MAX_BACKOFF_MS = 8_000;

/**
 * How long requests ElevenLabs counted that the gate didn't let through
 * are left room for after an answer last showed them.
 */
export const EXTERNAL_MS = 30_000;

/** A call's answer: a slot to hold, or null to ask again. */
export interface Grant {
  readonly slot: string | null;
}

/** What the gate holds now, for the tests and the maintainer. */
export interface Status {
  /** The most it lets through at once: the account's, less others' use. */
  readonly allowed: number;
  /** The account's most, as ElevenLabs last said, or the configured one. */
  readonly limit: number;
  /** Requests open at ElevenLabs that the gate didn't let through. */
  readonly external: number;
  readonly held: number;
  readonly waiting: number;
  /** Until when grants pause after a refusal, in ms, or 0. */
  readonly pausedUntil: number;
  /** The most slots ever held at once since the object started. */
  readonly most: number;
}

export type { Concurrency, SpeechOutcome };
