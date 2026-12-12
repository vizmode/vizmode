/**
 * Faults the tests make on purpose in narration (Env's
 * VIZMODE_TEST_FAULTS), taken only where the tests' network guard is
 * on, which no deployed Worker has:
 *
 * - `test-voice`: a speech service made in the Worker, speaking in the
 *   story's voice as ElevenLabs does, since the guard lets no request
 *   reach ElevenLabs; with `voice-ms:N`, each line takes N ms to say,
 *   so a story being voiced stays so long enough to be seen;
 * - `put-audio:N`: the first N puts of narration audio fail as R2 fails
 *   when it is unavailable for a moment (10043);
 * - `voice-retry-ms:N`: the story voices failed lines again N ms after
 *   each failure, rather than after core's voiceRetryDelay;
 * - `last-sweep:N`: the first N last sweeps of a deleted account
 *   (account-ops.ts's finishDeletion) fail before they begin, as when
 *   the service is unavailable for a moment;
 * - `test-web`, with `picture-ms:N`: pictures are fetched from a web
 *   made in the Worker (testWeb), within N ms;
 * - `public-alarm-ms:N`: the PublicDomain's alarm waits N ms once it has
 *   worked out when it runs next, so a request comes in while it runs.
 * - `voice-hold`: each line waits to be said while the media bucket holds
 *   VOICE_HOLD_KEY, so a test keeps a story being narrated for as long
 *   as its checks take, whatever the load, and then lets it go.
 */

import type { Speech, TTSProvider } from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import { VOICE_HOLD_KEY } from "./voice-hold.ts";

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

/**
 * A speech service that says each line as its own bytes, a tenth of a
 * second a character, in whichever voice the story names: its audio is
 * cached under that voice's name, as ElevenLabs' is.
 */
export const testVoice: TTSProvider = {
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
    speak: async (text, context) => {
      await new Promise((r) => setTimeout(r, ms));
      return testVoice.speak(text, context);
    },
  };
}

/** `voice`, each line waiting to be said while VOICE_HOLD_KEY is there. */
export function heldVoice(voice: TTSProvider, media: R2Bucket): TTSProvider {
  return {
    speak: async (text, context) => {
      while ((await media.head(VOICE_HOLD_KEY)) !== null) {
        await new Promise((r) => setTimeout(r, 100));
      }
      return voice.speak(text, context);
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
