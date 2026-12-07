/**
 * What else must end when a person deletes their account, before
 * anything of theirs is deleted: billing. Their Stripe customer is
 * deleted first (vizmode-auth's forgetBilling), which cancels any
 * subscription at once, so no one is charged for an account that is
 * gone; and an account whose customer could not be deleted is not
 * deleted: deleting stops at the first hook that fails, with nothing yet
 * deleted, and the person is told to try again. With billing off, or for
 * someone who never had a customer, forgetting billing does nothing.
 *
 * Every hook must be safe to run again: a deletion asked for twice,
 * or finished by a second run after the first stopped part way, runs
 * each hook each time.
 */

import type { Env } from "../cloudflare.ts";

export interface CloseHook {
  /** What it ends, for the log: "billing". */
  readonly name: string;
  /** Ends it for the person; throws if it could not, which stops the deletion. */
  close(personId: string): Promise<void>;
}

/** The hooks a deletion runs, in order. */
export function closeHooks(env: Pick<Env, "AUTH">): readonly CloseHook[] {
  return [
    {
      name: "billing",
      close: async (personId) => {
        await env.AUTH.forgetBilling(personId);
      },
    },
  ];
}
