/** Reaching a person's studio from the Worker or one of their stories. */

import type { Env } from "../cloudflare.ts";
import type * as Studio from "./studio.ts";
import type { StudioDomain } from "./studio-domain.ts";

/** The studio's Durable Object, by its id. */
export function studio(
  env: Pick<Env, "StudioDomain">,
  ref: Studio.Ref,
): DurableObjectStub<StudioDomain> {
  return env.StudioDomain.get(env.StudioDomain.idFromName(ref.studioId));
}
