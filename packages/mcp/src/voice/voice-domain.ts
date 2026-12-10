/**
 * VoiceDomain: the one object, by name (VOICE_NAME), through which the
 * hosted service shares its ElevenLabs account (voice.ts). Its methods
 * are called by RPC: the gate's by this Worker's StoryDomains, before
 * and after each speech request, and the status by the maintainer's
 * stats. Never from the network.
 */

import { DurableObject } from "cloudflare:workers";
import type { Env } from "../cloudflare.ts";
import type * as GateTypes from "../gate/gate.ts";
import { DEFAULT_CONCURRENCY, WAIT_MS } from "../gate/gate.ts";
import { Gate } from "../gate/gate-ops.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Voice from "./voice.ts";

export class VoiceDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Voice.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  // ---- The gate (gate/): speech requests open at once. ----

  /**
   * A slot for one speech request, once there is room and none asked
   * before it; null after `waitMs`, and the story asks again.
   */
  acquire(since: number, waitMs?: number): Promise<GateTypes.Grant> {
    const wait =
      typeof waitMs === "number" && waitMs >= 0
        ? Math.min(waitMs, WAIT_MS)
        : WAIT_MS;
    return contextOf(this).gate.acquire(since, wait);
  }

  /** A slot returned, with what ElevenLabs answered. */
  release(slot: string, outcome: GateTypes.SpeechOutcome): void {
    contextOf(this).gate.release(slot, outcome);
  }

  gateStatus(): GateTypes.Status {
    return contextOf(this).gate.status();
  }
}

/** The configured limit until ElevenLabs says the account's. */
function concurrencyOf(env: Env): number {
  const n = Number(env.VIZMODE_VOICE_CONCURRENCY);
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_CONCURRENCY;
}

/** How long a slot may be held: a minute, or less where the tests say. */
function slotMsOf(env: Env): number | undefined {
  const n = Number(env.VIZMODE_TEST_SLOT_MS);
  return env.VIZMODE_NO_NETWORK !== undefined && Number.isInteger(n) && n > 0
    ? n
    : undefined;
}

/**
 * The context, made on first use: the object keeps nothing in storage,
 * only the gate in memory.
 */
function contextOf(domain: VoiceDomain): Voice.Context {
  if (domain.context === undefined) {
    const slotMs = slotMsOf(domain.env);
    domain.context = {
      env: domain.env,
      state: domain.ctx,
      gate: new Gate({
        limit: concurrencyOf(domain.env),
        ...(slotMs === undefined ? {} : { slotMs }),
      }),
    };
  }
  return domain.context;
}
