/**
 * The service's one ElevenLabs account, shared by every hosted story:
 * one VoiceDomain for the whole service, by name, holding the gate
 * (gate/), how many speech requests are open at once. It coordinates
 * requests from many objects in one place, which is what a Durable
 * Object is for; it is on no read path.
 */

import type { Env } from "../cloudflare.ts";
import type { Gate } from "../gate/gate-ops.ts";

/** The one VoiceDomain's name. */
export const VOICE_NAME = "voice";

interface VoiceContext {
  readonly env: Env;
  readonly state: DurableObjectState;
  /** The gate, in this object's memory. */
  readonly gate: Gate;
}

export type { VoiceContext as Context };
