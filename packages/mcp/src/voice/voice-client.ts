/** Reaching the VoiceDomain (voice.ts) from this Worker. */

import type {
  SpeechGate,
  SpeechOutcome,
  SpeechSlot,
} from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import { VOICE_NAME } from "./voice.ts";
import type { VoiceDomain } from "./voice-domain.ts";

export function voiceDomain(
  env: Pick<Env, "VoiceDomain">,
): DurableObjectStub<VoiceDomain> {
  return env.VoiceDomain.get(env.VoiceDomain.idFromName(VOICE_NAME));
}

/** A copy of an RPC answer's value, the answer itself disposed. */
function kept<A, T>(answer: A, copy: (a: A) => T): T {
  try {
    return copy(answer);
  } finally {
    (answer as Partial<Disposable>)[Symbol.dispose]?.();
  }
}

/** A slot that holds nothing, for a request the gate couldn't be asked about. */
const UNGATED: SpeechSlot = { release: () => undefined };

/**
 * The gate a story's speech requests take their slots from (gate/): one
 * call per slot, waiting in the gate up to its bound and asked again,
 * as long as it takes; and the slot returned without waiting for the
 * gate's answer, so a line's speech isn't held on it. A gate that can't
 * be reached lets the request through ungated, with the story's own
 * bound beneath it and ElevenLabs' refusals behind it, rather than
 * leaving the line silent; it says so in the log.
 */
export function voiceGate(
  env: Pick<Env, "VoiceDomain">,
  log: (line: string) => void = (line) => console.error(line),
): SpeechGate {
  return {
    async acquire(since: number): Promise<SpeechSlot> {
      while (true) {
        let slot: string | null;
        try {
          slot = kept(await voiceDomain(env).acquire(since), (g) => ({
            slot: g.slot,
          })).slot;
        } catch (err) {
          log(
            `vizmode voice: the gate could not be asked, so a speech request went ungated: ${err instanceof Error ? err.message : String(err)}`,
          );
          return UNGATED;
        }
        if (slot !== null) {
          const id = slot;
          return {
            release(outcome: SpeechOutcome): void {
              voiceDomain(env)
                .release(id, outcome)
                .catch((err: unknown) => {
                  // Unreturned, the gate takes the slot back in a minute.
                  log(
                    `vizmode voice: a slot was not returned to the gate: ${err instanceof Error ? err.message : String(err)}`,
                  );
                });
            },
          };
        }
      }
    },
  };
}
