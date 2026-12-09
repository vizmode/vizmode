/** Reaching a promo code's object from this Worker. */

import type { Env } from "../cloudflare.ts";
import type * as Promo from "./promo.ts";
import type { PromoDomain } from "./promo-domain.ts";

/** The code's object, by the code as codeKey normalized it. */
export function promo(
  env: Pick<Env, "PromoDomain">,
  ref: Promo.Ref,
): DurableObjectStub<PromoDomain> {
  return env.PromoDomain.get(env.PromoDomain.idFromName(ref.code));
}

/**
 * The calls a person's object makes of codes' objects: through their
 * stubs in a Worker, and through a fake in the unit tests.
 */
export interface PromoPort {
  reserve(ask: Promo.Ask): Promise<Promo.Answer>;
  commit(code: string, useId: string): Promise<unknown>;
  release(code: string, useId: string): Promise<unknown>;
  /** Forgets who used a code, for a person deleting their account. */
  forget(code: string, personId: string): Promise<unknown>;
}

/** The port onto each code's own object. */
export function promoPort(env: Pick<Env, "PromoDomain">): PromoPort {
  return {
    reserve: (ask) => promo(env, ask).reserve(ask),
    commit: (code, useId) => promo(env, { code }).commit(code, useId),
    release: (code, useId) => promo(env, { code }).release(code, useId),
    forget: (code, personId) => promo(env, { code }).forget(code, personId),
  };
}
