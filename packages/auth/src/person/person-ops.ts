/** Who an account signs in as, and how long a work account is kept. */

import type { Env } from "../cloudflare.ts";
import type * as Person from "./person.ts";
import { WORK_RETENTION_MS, isWork } from "./person.ts";

/**
 * When the person's account is deleted for going unused: `retention`
 * after the last assertion that vouched for a work account; never for
 * anyone else (null).
 */
export function deletedAt(
  person: Pick<Person.Val, "provider" | "signedInAt">,
  retention: number,
): number | null {
  return isWork(person) ? person.signedInAt + retention : null;
}

/**
 * How long a work account is kept after its last assertion: 180 days,
 * or, only where the tests run (VIZMODE_NO_NETWORK, which no deployed
 * Worker sets), what VIZMODE_TEST_RETENTION_MS says, so the deletion
 * itself can be seen to run.
 */
export function retentionOf(
  env: Pick<Env, "VIZMODE_NO_NETWORK" | "VIZMODE_TEST_RETENTION_MS">,
): number {
  const test = Number(env.VIZMODE_TEST_RETENTION_MS ?? "");
  return env.VIZMODE_NO_NETWORK !== undefined &&
    Number.isFinite(test) &&
    test > 0
    ? test
    : WORK_RETENTION_MS;
}

/**
 * The person an account signs in as: a digest of the provider and its
 * subject, so the same account is always the same person and the id
 * reveals neither. The same email at two providers is two people until
 * accounts can be linked on purpose: linking by email alone would let
 * whoever controls an address at one provider into the other's studio.
 */
export async function personIdOf(
  provider: string,
  subject: string,
): Promise<string> {
  const bytes = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(
        `vizmode-person\u0000${provider}\u0000${subject}`,
      ),
    ),
  );
  return [...bytes.subarray(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
