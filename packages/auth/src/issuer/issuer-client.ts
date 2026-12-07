/** Reaching an issuer's object from this Worker. */

import type { Env } from "../cloudflare.ts";
import type * as Issuer from "./issuer.ts";
import type { IssuerDomain } from "./issuer-domain.ts";

export function issuer(
  env: Pick<Env, "IssuerDomain">,
  ref: Issuer.Ref,
): DurableObjectStub<IssuerDomain> {
  return env.IssuerDomain.get(env.IssuerDomain.idFromName(ref.issuer));
}
