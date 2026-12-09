/**
 * The seam billing joins (account/account-hooks.ts): deleting an account
 * runs every close hook first, with the person's id, before anything of
 * theirs is deleted, billing's above all, which deletes their Stripe
 * customer through vizmode-auth (forgetBilling); and a hook that fails
 * stops the deletion with nothing deleted, so no one's account is gone
 * while a subscription of theirs could still be charged. Over stand-ins
 * for the objects, which record what each was asked, in order.
 * test/billing.test.ts deletes an account with a customer against the
 * fake of Stripe; test/account.test.ts, one with billing off.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
// The account's reads reach the read model's queries, whose aspects
// load their migrations as text, as the bundler does.
import "./sqlite.ts";

// Loaded by address and typed here by what the tests call: their own
// types bring in the Worker's, which this project leaves out.
interface CloseHook {
  readonly name: string;
  close(personId: string): Promise<void>;
}

interface Deleting {
  deleteAccount(
    env: unknown,
    personId: string,
    hooks?: readonly CloseHook[],
  ): Promise<{ ok: boolean; problems?: readonly string[] }>;
  UNFINISHED: string;
}
const AccountOps = (await import(
  new URL("../src/account/account-ops.ts", import.meta.url).href
)) as Deleting;
const { closeHooks } = (await import(
  new URL("../src/account/account-hooks.ts", import.meta.url).href
)) as { closeHooks: (env: unknown) => readonly CloseHook[] };

const PERSON = "d".repeat(32);

/** The Worker's bindings, as far as deleting an account reaches them. */
function envRecording(
  asked: string[],
  stories = 2,
  forgetBilling: (personId: string) => Promise<{ customer: boolean }> = () =>
    Promise.resolve({ customer: false }),
) {
  let left = stories;
  const stub = (name: string, methods: Record<string, () => unknown>) => ({
    idFromName: (n: string) => n,
    get: () =>
      new Proxy(methods, {
        get: (target, method: string) => () => {
          asked.push(`${name}.${method}`);
          return Promise.resolve(target[method]?.());
        },
      }),
  });
  return {
    AUTH: {
      forgetBilling: (personId: string) => {
        asked.push(`auth.forgetBilling ${personId}`);
        return forgetBilling(personId);
      },
    },
    StudioDomain: stub("studio", {
      closeStories: () => left-- > 0,
      wipe: () => undefined,
    }),
    PublicDomain: stub("public", {
      forgetStudio: () => false,
      forgetFeedbackOf: () => 0,
    }),
    media: {
      list: () => {
        asked.push("media.list");
        return Promise.resolve({ objects: [], truncated: false });
      },
      delete: () => Promise.resolve(),
    },
  };
}

void suite("deleting an account's close hooks", () => {
  void test("are billing's: deleting the account deletes its Stripe customer before anything else", async () => {
    const asked: string[] = [];
    const env = envRecording(asked, 1, () =>
      Promise.resolve({ customer: true }),
    );
    assert.deepEqual(
      closeHooks(env).map((h) => h.name),
      ["billing"],
    );
    assert.deepEqual(await AccountOps.deleteAccount(env, PERSON), {
      ok: true,
    });
    assert.deepEqual(asked, [
      `auth.forgetBilling ${PERSON}`,
      "studio.closeStories",
      "studio.closeStories",
      "public.forgetStudio",
      "public.forgetFeedbackOf",
      "media.list",
      "studio.wipe",
    ]);
  });

  void test("stop the deletion when Stripe can't be asked, with nothing deleted", async () => {
    const asked: string[] = [];
    const env = envRecording(asked, 1, () =>
      Promise.reject(new Error("Stripe did not answer")),
    );
    const done = await AccountOps.deleteAccount(env, PERSON);
    assert.equal(done.ok, false);
    assert.match(done.problems!.join(" "), /nothing was deleted/);
    assert.deepEqual(asked, [`auth.forgetBilling ${PERSON}`]);
  });

  void test("run first, with the person's id, before anything is deleted", async () => {
    const asked: string[] = [];
    const hook: CloseHook = {
      name: "subscription",
      close: (personId) => {
        asked.push(`subscription.close ${personId}`);
        return Promise.resolve();
      },
    };
    const done = await AccountOps.deleteAccount(envRecording(asked), PERSON, [
      hook,
    ]);
    assert.deepEqual(done, { ok: true });
    assert.deepEqual(asked, [
      `subscription.close ${PERSON}`,
      "studio.closeStories",
      "studio.closeStories",
      "studio.closeStories",
      "public.forgetStudio",
      "public.forgetFeedbackOf",
      "media.list",
      "studio.wipe",
    ]);
  });

  void test("stop everything when one fails, and nothing is deleted", async () => {
    const asked: string[] = [];
    const failing: CloseHook = {
      name: "subscription",
      close: () => Promise.reject(new Error("Stripe did not answer")),
    };
    const later: CloseHook = {
      name: "later",
      close: () => {
        asked.push("later.close");
        return Promise.resolve();
      },
    };
    const done = await AccountOps.deleteAccount(envRecording(asked), PERSON, [
      failing,
      later,
    ]);
    assert.equal(done.ok, false);
    assert.match(done.problems!.join(" "), /nothing was deleted/);
    assert.deepEqual(asked, [], "no object was asked anything");
  });
});
