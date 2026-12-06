/** Reaching a person's object from this Worker. */

import type { Env } from "../cloudflare.ts";
import type * as Person from "./person.ts";
import type { PersonDomain } from "./person-domain.ts";

export function person(
  env: Pick<Env, "PersonDomain">,
  ref: Person.Ref,
): DurableObjectStub<PersonDomain> {
  return env.PersonDomain.get(env.PersonDomain.idFromName(ref.personId));
}
