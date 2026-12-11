/**
 * Faults the tests make on purpose in narration (Env's
 * VIZMODE_TEST_FAULTS), taken only where the tests' network guard is
 * on, which no deployed Worker has:
 *
 * - `test-voice`: a voice made in the Worker, keyed as ElevenLabs' is,
 *   since the guard lets no request reach ElevenLabs; with
 *   `voice-ms:N`, each line takes N ms to say, so a story being voiced
 *   stays so long enough to be seen;
 * - `put-audio:N`: the first N puts of narration audio fail as R2 fails
 *   when it is unavailable for a moment (10043);
 * - `voice-retry-ms:N`: the story voices failed lines again N ms after
 *   each failure, rather than after core's voiceRetryDelay;
 * - `last-sweep:N`: the first N last sweeps of a deleted account
 *   (account-ops.ts's finishDeletion) fail before they begin, as when
 *   the service is unavailable for a moment;
 * - `test-web`, with `picture-ms:N`: pictures are fetched from a web
 *   made in the Worker (testWeb), within N ms.
 */

import type { Speech, TTSProvider } from "@vizmode/core/hosted";
import { DEFAULT_MODEL, pronunciationOn } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";

type Guarded = Pick<Env, "VIZMODE_NO_NETWORK" | "VIZMODE_TEST_FAULTS">;

/** The fault by this name, and what follows its colon ("" for none). */
export function testFault(env: Guarded, name: string): string | undefined {
  if (env.VIZMODE_NO_NETWORK === undefined) {
    return undefined;
  }
  for (const f of (env.VIZMODE_TEST_FAULTS ?? "").split(",")) {
    const [n, value = ""] = f.trim().split(":");
    if (n === name) {
      return value;
    }
  }
  return undefined;
}

/** A fault's whole number, as `put-audio:3` gives it, or undefined. */
export function testCount(env: Guarded, name: string): number | undefined {
  const value = Number(testFault(env, name));
  return Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** The test voice's key, as the hosted service keys ElevenLabs' voice. */
export const TEST_VOICE = "elevenlabs:test-voice:test-model";

/**
 * A voice that says each line as its own bytes, a tenth of a second a
 * character. It takes pronunciations as the service's own model does.
 */
export const testVoice: TTSProvider = {
  voiceKey: TEST_VOICE,
  pronunciation: pronunciationOn(DEFAULT_MODEL),
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: new TextEncoder().encode(text),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  },
};

/** The test voice, each line taking `ms` to say (`voice-ms:N`). */
export function slowTestVoice(ms: number): TTSProvider {
  return {
    voiceKey: TEST_VOICE,
    pronunciation: pronunciationOn(DEFAULT_MODEL),
    speak: async (text, context) => {
      await new Promise((r) => setTimeout(r, ms));
      return testVoice.speak(text, context);
    },
  };
}

/** Last sweeps failed so far, in this isolate. */
let failedSweeps = 0;

/** Whether this last sweep of a deleted account fails (`last-sweep:N`). */
export function lastSweepFails(env: Guarded): boolean {
  const failing = testCount(env, "last-sweep");
  if (failing === undefined || failedSweeps >= failing) {
    return false;
  }
  failedSweeps++;
  return true;
}

/** Puts of narration audio failed so far, in this isolate. */
let failedPuts = 0;

/**
 * The bucket as narration stores to it: with `put-audio:N`, the first
 * N puts under `assets/audio/` throw what R2 threw in production.
 */
export function narrationMedia(env: Guarded & Pick<Env, "media">): R2Bucket {
  const media = env.media;
  const failing = testCount(env, "put-audio");
  if (failing === undefined) {
    return media;
  }
  const put: R2Bucket["put"] = (key, value, options) => {
    if (key.startsWith("assets/audio/") && failedPuts < failing) {
      failedPuts++;
      return Promise.reject(
        new Error(
          "put: Please look at https://www.cloudflarestatus.com for issues or contact customer support. (10043)",
        ),
      );
    }
    return media.put(key, value, options);
  };
  // What media-r2.ts asks of a bucket, the binding's own but for put.
  const bucket: Pick<R2Bucket, "get" | "head" | "put" | "delete"> = {
    get: (key: string) => media.get(key),
    head: (key) => media.head(key),
    put,
    delete: (keys) => media.delete(keys),
  };
  return bucket as R2Bucket;
}
