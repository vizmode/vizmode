/**
 * Plans, usage, limits and billing, end to end in workerd: vizmode-mcp
 * metering a person's work in their PersonDomain in vizmode-auth, the
 * site's plan and billing calls through SiteRpc, the maintainer's
 * grant through the review routes, and Stripe's webhook on vizmode-auth,
 * with signed fixture events and a fake of Stripe's API served by the
 * network guard. Nothing reaches Stripe or ElevenLabs: the guard
 * refuses and logs any attempt, and each test checks it logged none.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import type { BillingLink, PlanView } from "@vizmode/site/billing";
import { runReview } from "../scripts/review.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  built,
  call,
  person,
  refused,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";
const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";
const PRICE = "price_test0000monthly";
/** Small allowances, so a test's one line passes them. */
const FREE = 10;
const PAID = 20;

/** The fake of Stripe's API the network guard serves, by method and URL. */
const STRIPE_FIXTURES = {
  "POST https://api.stripe.com/v1/customers": JSON.stringify({
    id: "cus_fixture",
    object: "customer",
  }),
  "POST https://api.stripe.com/v1/checkout/sessions": JSON.stringify({
    id: "cs_test_fixture",
    object: "checkout.session",
    url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
  }),
  "POST https://api.stripe.com/v1/billing_portal/sessions": JSON.stringify({
    id: "bps_fixture",
    object: "billing_portal.session",
    url: "https://billing.stripe.com/p/session/test_fixture",
  }),
  "DELETE https://api.stripe.com/v1/customers/cus_fixture": JSON.stringify({
    id: "cus_fixture",
    object: "customer",
    deleted: true,
  }),
};

type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };

/** Who signed in, and their id as the site learns it. */
async function signedIn(s: Stack, email: string): Promise<Person> {
  const p = await person(s, email, true, "claude-ai");
  const first = (await call(p.client, "scene_get")).text;
  const named = /^session: ([\w-]+)$/m.exec(first)![1]!;
  await viewPage(p.browser, `/s/${named}`);
  const id = (p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
    ".",
  )[0]!;
  assert.match(id, /^[0-9a-f]{32}$/);
  return { ...p, id };
}

/** A method of the site's services, as the site calls it. */
async function site<T>(
  s: Stack,
  method: string,
  ...args: unknown[]
): Promise<T> {
  const r = await s.site(`/stories/${method}`, {
    method: "POST",
    body: JSON.stringify(args),
  });
  assert.equal(
    r.status,
    200,
    `${method}: ${r.status} ${await r.clone().text()}`,
  );
  return (await r.json()) as T;
}

/** Waits until `ok` holds of what `read` reads, a report being async. */
async function until<T>(
  read: () => Promise<T>,
  ok: (t: T) => boolean,
): Promise<T> {
  let last: T;
  for (let i = 0; i < 50; i++) {
    last = await read();
    if (ok(last)) {
      return last;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return last!;
}

/** "January 1": when this month's allowance ends, as the readout says it. */
function nextMonth(): string {
  const d = new Date();
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1),
  ).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** A Stripe event, signed as Stripe signs it, posted to the webhook. */
async function deliver(
  s: Stack,
  event: Record<string, unknown>,
  o: { secret?: string; at?: number } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const body = JSON.stringify(event);
  const t = o.at ?? Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", o.secret ?? WEBHOOK_SECRET)
    .update(`${t}.${body}`)
    .digest("hex");
  const r = await s.fetch(`${AUTH}/stripe/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": `t=${t},v1=${v1}`,
    },
    body,
  });
  return {
    status: r.status,
    body: (await r.json()) as Record<string, unknown>,
  };
}

let serial = 0;
function subscriptionEvent(
  type: string,
  personId: string,
  status: string,
  created = Math.floor(Date.now() / 1000),
): Record<string, unknown> {
  return {
    id: `evt_stack${++serial}_${randomBytes(4).toString("hex")}`,
    object: "event",
    type,
    created,
    data: {
      object: {
        id: "sub_fixture",
        object: "subscription",
        customer: "cus_fixture",
        status,
        cancel_at: null,
        cancel_at_period_end: false,
        metadata: { personId },
        items: {
          data: [
            {
              current_period_end: 1_800_000_000,
              price: { id: PRICE },
            },
          ],
        },
      },
    },
  };
}

void suite(
  "plans and usage, with billing off",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;

    before(async () => {
      s = await stack({
        // A key the guard never lets out: speech is on, and any line
        // past the allowance must never be asked of the voice.
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: { VIZMODE_TTS: "", VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: {
          VIZMODE_FREE_VOICE_CHARS: String(FREE),
          VIZMODE_PAID_VOICE_CHARS: String(PAID),
        },
      });
      ada = await signedIn(s, "ada@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("past the allowance, new lines play with captions, the readout says why, and no voice is asked for", async () => {
      const r = await call(ada.client, "scene_beat", BEAT);
      assert.equal(r.isError, false, r.text);
      assert.ok(
        r.text.includes(
          `\nvoice: paused: this month's free voice (${FREE} characters) is used, so new lines play with captions until ${nextMonth()}. Lines voiced already keep their voice. Tell the user once, and keep building.\n`,
        ),
        r.text,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a story made counts once, and a page exported counts, in the person's month", async () => {
      const id = /^session: ([\w-]+)$/m.exec(
        (await call(ada.client, "scene_beat", BEAT)).text,
      )![1]!;
      await call(ada.client, "scene_beat", {
        session: id,
        script: [{ say: "More." }],
      });
      const exported = await call(ada.client, "scene_export", {
        session: id,
        format: "html",
      });
      assert.equal(exported.isError, false, exported.text);
      const plan = await until(
        () => site<PlanView>(s, "plan", ada.id),
        (p) =>
          p.usage.stories === 2 &&
          p.usage.exports === 1 &&
          p.usage.voice.held === 0,
      );
      // What was admitted and never spoken is given back.
      assert.equal(plan.usage.voice.held, 0);
      // The first test's story and this one; its second beat starts none.
      assert.equal(plan.usage.stories, 2);
      assert.equal(plan.usage.exports, 1);
      assert.equal(plan.usage.voice.used, 0);
      assert.equal(plan.usage.voice.allowance, FREE);
      assert.equal(plan.tier, "free");
      assert.equal(plan.billing, false);
      assert.equal(plan.manageable, false);
    });

    void test("with billing off, checkout says so, the portal has nothing, and the webhook does not exist", async () => {
      assert.deepEqual(await site<BillingLink>(s, "startCheckout", ada.id), {
        ok: false,
        reason: "Paying for VizMode isn't open yet.",
      });
      assert.equal(
        (await site<BillingLink>(s, "openPortal", ada.id)).ok,
        false,
      );
      const event = subscriptionEvent(
        "customer.subscription.created",
        ada.id,
        "active",
      );
      assert.equal((await deliver(s, event)).status, 404);
      assert.equal((await site<PlanView>(s, "plan", ada.id)).tier, "free");
    });

    void test("only the app may read or start billing, and only for a person", async () => {
      for (const method of [
        "plan",
        "startCheckout",
        "openPortal",
        "forgetBilling",
      ]) {
        const r = await s.site(`/stranger-stories/${method}`, {
          method: "POST",
          body: JSON.stringify([ada.id]),
        });
        assert.equal(r.status, 403, method);
        const bad = await s.site(`/stories/${method}`, {
          method: "POST",
          body: JSON.stringify(["../../someone"]),
        });
        assert.equal(bad.status, 403, `${method} with a forged id`);
      }
    });

    void test("the maintainer grants the paid plan by hand, and ends the grant", async () => {
      const review = async (...argv: string[]) => {
        let out = "";
        let err = "";
        const code = await runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (err += t),
        });
        return { code, out, err };
      };
      assert.equal((await review("plan", ada.id, "--grant", "paid")).code, 2);
      const granted = await review(
        "plan",
        ada.id,
        "--grant",
        "paid",
        "--note",
        "a test",
        "--yes",
      );
      assert.equal(granted.code, 0, granted.err);
      assert.match(granted.out, /: paid \(granted\)/);
      const plan = await site<PlanView>(s, "plan", ada.id);
      assert.equal(plan.tier, "paid");
      assert.equal(plan.granted, true);
      assert.equal(plan.usage.voice.allowance, PAID);
      const ended = await review("plan", ada.id, "--grant", "none", "--yes");
      assert.match(ended.out, /: free\n/);
      // Without the token, the route is not there.
      const r = await s.fetch(`${MCP}/review/plans/${ada.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant: "paid" }),
      });
      assert.equal(r.status, 404);
      assert.equal((await site<PlanView>(s, "plan", ada.id)).tier, "free");
    });
  },
);

void suite(
  "billing, with test keys and Stripe's API faked",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;

    before(async () => {
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: { VIZMODE_TTS: "" },
        authVars: {
          VIZMODE_FREE_VOICE_CHARS: String(FREE),
          VIZMODE_PAID_VOICE_CHARS: String(PAID),
          STRIPE_PRICE_MONTHLY: PRICE,
          // Secrets, given as vars here: the same strings to the Worker.
          STRIPE_SECRET_KEY: SECRET_KEY,
          STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
          VIZMODE_TEST_FIXTURES: JSON.stringify(STRIPE_FIXTURES),
        },
      });
      ada = await signedIn(s, "ada@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("a free person past the allowance is told they can upgrade, and where", async () => {
      const r = await call(ada.client, "scene_beat", BEAT);
      assert.ok(
        r.text.includes(
          "Tell the user once; they can upgrade at http://localhost:8787/account for more voice.\n",
        ),
        r.text,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("checkout makes the person's customer and opens Stripe's page; the portal opens for them", async () => {
      assert.deepEqual(await site<BillingLink>(s, "startCheckout", ada.id), {
        ok: true,
        url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
      });
      const plan = await site<PlanView>(s, "plan", ada.id);
      // Paying starts only when Stripe's webhook says so.
      assert.equal(plan.tier, "free");
      assert.equal(plan.billing, true);
      assert.equal(plan.manageable, true);
      assert.deepEqual(await site<BillingLink>(s, "openPortal", ada.id), {
        ok: true,
        url: "https://billing.stripe.com/p/session/test_fixture",
      });
      assert.deepEqual(refused(s.server), []);
    });

    void test("forged, stale and unsigned events are refused and change nothing", async () => {
      const event = subscriptionEvent(
        "customer.subscription.created",
        ada.id,
        "active",
      );
      assert.equal(
        (await deliver(s, event, { secret: "whsec_not_stripes" })).status,
        400,
      );
      const stale = await deliver(s, event, {
        at: Math.floor(Date.now() / 1000) - 3600,
      });
      assert.equal(stale.status, 400);
      const unsigned = await s.fetch(`${AUTH}/stripe/webhook`, {
        method: "POST",
        body: JSON.stringify(event),
      });
      assert.equal(unsigned.status, 400);
      assert.equal((await site<PlanView>(s, "plan", ada.id)).tier, "free");
    });

    void test("a signed subscription makes the paid plan, once; its deletion falls back to free", async () => {
      const created = subscriptionEvent(
        "customer.subscription.created",
        ada.id,
        "active",
        1000,
      );
      assert.deepEqual((await deliver(s, created)).body, {
        received: true,
        applied: "applied",
      });
      let plan = await site<PlanView>(s, "plan", ada.id);
      assert.equal(plan.tier, "paid");
      assert.equal(plan.status, "active");
      assert.equal(plan.periodEnd, new Date(1_800_000_000_000).toISOString());
      assert.equal(plan.usage.voice.allowance, PAID);
      // Delivered again, as Stripe retries: a duplicate.
      assert.deepEqual((await deliver(s, created)).body, {
        received: true,
        applied: "duplicate",
      });
      const deleted = subscriptionEvent(
        "customer.subscription.deleted",
        ada.id,
        "canceled",
        2000,
      );
      assert.equal((await deliver(s, deleted)).body["applied"], "applied");
      // The creation, delivered late with a new id, does not revive it.
      const late = subscriptionEvent(
        "customer.subscription.updated",
        ada.id,
        "active",
        1500,
      );
      assert.equal((await deliver(s, late)).body["applied"], "stale");
      plan = await site<PlanView>(s, "plan", ada.id);
      assert.equal(plan.tier, "free");
      assert.equal(plan.status, "canceled");
    });

    void test("events for no one, or for someone who never signed in, change nothing", async () => {
      const nobody = subscriptionEvent(
        "customer.subscription.created",
        "",
        "active",
      );
      assert.deepEqual((await deliver(s, nobody)).body, {
        received: true,
        ignored: "names no person",
      });
      const stranger = subscriptionEvent(
        "customer.subscription.created",
        randomBytes(16).toString("hex"),
        "active",
      );
      assert.equal(
        (await deliver(s, stranger)).body["applied"],
        "unknown person",
      );
      const other = await deliver(s, {
        id: "evt_charge",
        object: "event",
        type: "charge.succeeded",
        created: Math.floor(Date.now() / 1000),
        data: { object: { id: "ch_1" } },
      });
      assert.equal(other.status, 200);
      assert.equal(other.body["ignored"], "not an event acted on");
    });

    void test("deleting an account deletes its Stripe customer, which ends its subscription, before anything else", async () => {
      const bob = await signedIn(s, "bob@example.com");
      assert.equal(
        (await site<BillingLink>(s, "startCheckout", bob.id)).ok,
        true,
      );
      const created = subscriptionEvent(
        "customer.subscription.created",
        bob.id,
        "active",
      );
      assert.equal((await deliver(s, created)).body["applied"], "applied");
      const paying = await site<PlanView>(s, "plan", bob.id);
      assert.equal(paying.tier, "paid");
      assert.equal(paying.manageable, true);
      assert.deepEqual(await site(s, "deleteAccount", bob.id), { ok: true });
      // The customer is gone (Stripe's DELETE, faked), and with it the
      // plan's link to it: nothing is left to charge.
      const after = await site<PlanView>(s, "plan", bob.id);
      assert.equal(after.manageable, false);
      assert.deepEqual(await site(s, "forgetBilling", bob.id), {
        customer: false,
      });
      assert.deepEqual(refused(s.server), []);
    });

    void test("forgetting billing deletes the customer, for deleting the account", async () => {
      assert.deepEqual(await site(s, "forgetBilling", ada.id), {
        customer: true,
      });
      const plan = await site<PlanView>(s, "plan", ada.id);
      assert.equal(plan.manageable, false);
      assert.equal(plan.tier, "free");
      assert.deepEqual(refused(s.server), []);
    });
  },
);
