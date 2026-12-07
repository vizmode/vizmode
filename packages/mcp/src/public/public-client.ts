/** Reaching the PublicDomain from this Worker's entrypoints. */

import type { Env } from "../cloudflare.ts";
import { PUBLIC_NAME } from "./public.ts";
import type { PublicDomain } from "./public-domain.ts";

/** The one PublicDomain. */
export function publicDomain(
  env: Pick<Env, "PublicDomain">,
): DurableObjectStub<PublicDomain> {
  return env.PublicDomain.get(env.PublicDomain.idFromName(PUBLIC_NAME));
}
