/**
 * Voice minutes, usage, limits and billing, end to end in workerd:
 * vizmode-mcp metering a person's work against their minutes in their
 * PersonDomain in vizmode-auth, the site's minutes and billing calls
 * through SiteRpc, the maintainer's grant through the review routes,
 * and Stripe's webhook on vizmode-auth, with signed fixture events and
 * a fake of Stripe's API served by the network guard: Checkout, an
 * auto top-up's charge, and a refunded payment's metadata. Nothing
 * reaches Stripe or ElevenLabs: the guard refuses and logs any
 * attempt, and each test checks it logged none.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import { CHARS_PER_MINUTE } from "@vizmode/auth/usage";
import type { BillingLink, CreditsView } from "@vizmode/site/billing";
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
/** Someone who never signed in here, whose payment a refund is of. */
const STRANGER = "f".repeat(32);
/** The 30-minute pack, in characters, as its payment's metadata says. */
const PACK_CHARS = 30 * CHARS_PER_MINUTE;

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
  // An auto top-up's off-session charge of the saved card.
  "POST https://api.stripe.com/v1/payment_intents": JSON.stringify({
    id: "pi_auto_fixture",
    object: "payment_intent",
    amount: 1000,
    status: "succeeded",
  }),
  // A refunded payment, read for whose it was (a GET, by URL alone).
  "https://api.stripe.com/v1/payment_intents/pi_fixture_1": JSON.stringify({
    id: "pi_fixture_1",
    object: "payment_intent",
    metadata: {
      personId: STRANGER,
      pack: "30",
      chars: "30100",
      kind: "checkout",
    },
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
function event(
  type: string,
  object: Record<string, unknown>,
): Record<string, unknown> {
  return {
    id: `evt_stack${++serial}_${randomBytes(4).toString("hex")}`,
    object: "event",
    api_version: "2026-11-18.endive",
    type,
    created: Math.floor(Date.now() / 1000),
    data: { object },
  };
}

/** What this service sets on a pack's payment, as its events carry it. */
function packMeta(personId: string, kind = "checkout") {
  return {
    personId,
    pack: "30",
    chars: String(PACK_CHARS),
    kind,
  };
}

/** Checkout's completion for the 30-minute pack, paid. */
function checkoutCompleted(personId: string, intent: string) {
  return event("checkout.session.completed", {
    id: `cs_test_${intent}`,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    amount_total: 500,
    currency: "usd",
    customer: "cus_fixture",
    client_reference_id: personId,
    payment_intent: intent,
    metadata: packMeta(personId),
  });
}

/** The pack's PaymentIntent succeeding, its card saved for later. */
function intentSucceeded(personId: string, intent: string) {
  return event("payment_intent.succeeded", {
    id: intent,
    object: "payment_intent",
    amount: 500,
    amount_received: 500,
    currency: "usd",
    status: "succeeded",
    customer: "cus_fixture",
    payment_method: "pm_fixture",
    setup_future_usage: "off_session",
    metadata: packMeta(personId),
  });
}

void suite(
  "voice minutes, with billing off",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;

    before(async () => {
      s = await stack({
        // A key the guard never lets out: speech is on, and any line
        // past the person's minutes must never be asked of the voice.
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: { VIZMODE_TTS: "", VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: { VIZMODE_FREE_MINUTES: "0" },
      });
      ada = await signedIn(s, "ada@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("out of minutes, new lines play with captions, the readout says why, and no voice is asked for", async () => {
      const r = await call(ada.client, "scene_beat", BEAT);
      assert.equal(r.isError, false, r.text);
      assert.ok(
        r.text.includes(
          "\nvoice: paused: the user's voice minutes are used up (none free, and none bought), so new lines show captions in the player. Once the user has minutes again, new beats are narrated again; the lines left with captions only if the user asks, from the captions button in the player. Tell the user once in this conversation, in one sentence beside your answer; don't repeat it in later replies, and keep building.\n",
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
      const credits = await until(
        () => site<CreditsView>(s, "credits", ada.id),
        (c) => c.usage.stories === 2 && c.usage.exports === 1 && c.held === 0,
      );
      // What was admitted and never spoken is given back.
      assert.equal(credits.held, 0);
      // The first test's story and this one; its second beat starts none.
      assert.equal(credits.usage.stories, 2);
      assert.equal(credits.usage.exports, 1);
      assert.deepEqual(credits.free, { allowance: 0, used: 0, left: 0 });
      assert.equal(credits.bought, 0);
      assert.equal(credits.billing, false);
      assert.equal(credits.canBuy, false);
      assert.equal(credits.charsPerMinute, CHARS_PER_MINUTE);
    });

    void test("with billing off, buying says so, auto top-up can't be set, and the webhook does not exist", async () => {
      assert.deepEqual(await site<BillingLink>(s, "buyMinutes", ada.id, "30"), {
        ok: false,
        reason: "Buying minutes isn't open yet.",
      });
      assert.deepEqual(
        await site(s, "setAutoTopUp", ada.id, {
          on: true,
          pack: "30",
          ceilingCents: 2000,
        }),
        { ok: false, reason: "Buying minutes isn't open yet." },
      );
      const e = checkoutCompleted(ada.id, "pi_billing_off");
      assert.equal((await deliver(s, e)).status, 404);
      assert.equal((await site<CreditsView>(s, "credits", ada.id)).bought, 0);
    });

    void test("only the app may read minutes or start billing, and only for a person", async () => {
      for (const method of [
        "credits",
        "buyMinutes",
        "setAutoTopUp",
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

    void test("the maintainer gives minutes by hand, which never expire", async () => {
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
      assert.equal((await review("minutes", ada.id, "--grant", "30")).code, 2);
      assert.equal(
        (await review("minutes", ada.id, "--grant", "lots", "--yes")).code,
        2,
      );
      const given = await review(
        "minutes",
        ada.id,
        "--grant",
        "30",
        "--note",
        "a test",
        "--yes",
      );
      assert.equal(given.code, 0, given.err);
      assert.match(
        given.out,
        /: 0 of 0 free minutes left in \d{4}-\d{2}, 30 bought;/,
      );
      const credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.bought, 30 * CHARS_PER_MINUTE);
      assert.deepEqual(
        credits.history.map((h) => [h.kind, h.minutes, h.cents]),
        [["grant", 30, null]],
      );
      // Without the token, the route is not there.
      const r = await s.fetch(`${MCP}/review/minutes/${ada.id}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ grant: 1000 }),
      });
      assert.equal(r.status, 404);
      assert.equal(
        (await site<CreditsView>(s, "credits", ada.id)).bought,
        30 * CHARS_PER_MINUTE,
      );
    });
  },
);

void suite(
  "buying minutes, with test keys and Stripe's API faked",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let ada: Person;

    before(async () => {
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: { VIZMODE_TTS: "" },
        authVars: {
          VIZMODE_FREE_MINUTES: "0",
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

    void test("out of minutes, the person is told they can buy them, and where", async () => {
      const r = await call(ada.client, "scene_beat", BEAT);
      assert.ok(
        r.text.includes(
          "Once the user gets more at http://localhost:8787/account#minutes, new beats are narrated again; the lines left with captions only if the user asks, from the captions button in the player. Tell the user once in this conversation, in one sentence beside your answer, with the link; don't repeat it in later replies, and keep building.\n",
        ),
        r.text,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("buying makes the person's customer and opens Checkout for the pack; a pack not offered is refused", async () => {
      assert.deepEqual(await site<BillingLink>(s, "buyMinutes", ada.id, "30"), {
        ok: true,
        url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
      });
      assert.equal(
        (await site<BillingLink>(s, "buyMinutes", ada.id, "1")).ok,
        false,
      );
      const credits = await site<CreditsView>(s, "credits", ada.id);
      // Minutes arrive only when Stripe's webhook says the payment did.
      assert.equal(credits.bought, 0);
      assert.equal(credits.canBuy, true);
      assert.deepEqual(
        credits.packs.map((p) => [p.id, p.minutes, p.cents]),
        [
          ["30", 30, 500],
          ["70", 70, 1000],
          ["150", 150, 2000],
        ],
      );
      // No card yet: auto top-up waits for a first purchase.
      assert.equal(credits.autoTopUp.cardSaved, false);
      const refusedTopUp = await site<{ ok: boolean; reason?: string }>(
        s,
        "setAutoTopUp",
        ada.id,
        { on: true, pack: "70", ceilingCents: 2000 },
      );
      assert.equal(refusedTopUp.ok, false);
      assert.match(refusedTopUp.reason ?? "", /Buy minutes once first/);
      assert.deepEqual(refused(s.server), []);
    });

    void test("forged, stale and unsigned events are refused and change nothing", async () => {
      const e = checkoutCompleted(ada.id, "pi_forged");
      assert.equal(
        (await deliver(s, e, { secret: "whsec_not_stripes" })).status,
        400,
      );
      const stale = await deliver(s, e, {
        at: Math.floor(Date.now() / 1000) - 3600,
      });
      assert.equal(stale.status, 400);
      const unsigned = await s.fetch(`${AUTH}/stripe/webhook`, {
        method: "POST",
        body: JSON.stringify(e),
      });
      assert.equal(unsigned.status, 400);
      assert.equal((await site<CreditsView>(s, "credits", ada.id)).bought, 0);
    });

    void test("a pack paid for is credited once, whichever event says so, and its card is saved", async () => {
      const completed = checkoutCompleted(ada.id, "pi_fixture_1");
      assert.deepEqual((await deliver(s, completed)).body, {
        received: true,
        applied: "applied",
      });
      let credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.bought, PACK_CHARS);
      // Delivered again, as Stripe retries: a duplicate.
      assert.deepEqual((await deliver(s, completed)).body, {
        received: true,
        applied: "duplicate",
      });
      // The same payment's own event: applied, crediting nothing more,
      // and saving the card for auto top-up.
      const succeeded = intentSucceeded(ada.id, "pi_fixture_1");
      assert.equal((await deliver(s, succeeded)).body["applied"], "applied");
      credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.bought, PACK_CHARS);
      assert.equal(credits.autoTopUp.cardSaved, true);
      assert.deepEqual(
        credits.history.map((h) => [h.kind, h.minutes, h.cents]),
        [["purchase", 30, 500]],
      );
    });

    void test("a refund takes back what is left of the pack; then auto top-up, turned on, buys it again at once", async () => {
      // A charge carries none of its payment's metadata: whose it was
      // is read from the PaymentIntent (faked, as a stranger's here,
      // who never signed in, so nothing is applied).
      const refund = (metadata: Record<string, string>) =>
        event("charge.refunded", {
          id: "ch_fixture_1",
          object: "charge",
          amount: 500,
          amount_refunded: 500,
          customer: "cus_fixture",
          payment_intent: "pi_fixture_1",
          metadata,
        });
      assert.equal(
        (await deliver(s, refund({}))).body["applied"],
        "unknown person",
      );
      // A charge that does name its person is applied to them.
      assert.equal(
        (await deliver(s, refund({ personId: ada.id }))).body["applied"],
        "applied",
      );
      let credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.bought, 0);
      assert.equal(credits.history[0]!.kind, "refund");
      assert.equal(credits.history[0]!.cents, -500);
      // A limit under the pack's price is refused, and says why.
      const low = await site<{ ok: boolean; reason?: string }>(
        s,
        "setAutoTopUp",
        ada.id,
        { on: true, pack: "70", ceilingCents: 500 },
      );
      assert.equal(low.ok, false);
      assert.match(low.reason ?? "", /whole dollars, from \$10/);
      const on = await site<{ ok: boolean; credits?: CreditsView }>(
        s,
        "setAutoTopUp",
        ada.id,
        { on: true, pack: "70", ceilingCents: 2000 },
      );
      assert.equal(on.ok, true);
      assert.equal(on.credits?.autoTopUp.on, true);
      // Below the threshold already: the saved card is charged (faked),
      // and the pack credited from Stripe's answer.
      credits = await until(
        () => site<CreditsView>(s, "credits", ada.id),
        (c) => c.bought > 0,
      );
      assert.equal(credits.bought, 70 * CHARS_PER_MINUTE);
      assert.equal(credits.autoTopUp.spentCents, 1000);
      assert.deepEqual(
        credits.history.map((h) => h.kind),
        ["auto", "refund", "purchase"],
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a top-up's failed charge turns auto top-up off and says so", async () => {
      const failed = event("payment_intent.payment_failed", {
        id: "pi_auto_failed",
        object: "payment_intent",
        amount: 1000,
        currency: "usd",
        status: "requires_payment_method",
        customer: "cus_fixture",
        last_payment_error: { code: "card_declined", type: "card_error" },
        metadata: { ...packMeta(ada.id, "auto"), pack: "70", attempt: "2" },
      });
      assert.equal((await deliver(s, failed)).body["applied"], "applied");
      const credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.autoTopUp.on, false);
      assert.equal(credits.notice, "declined");
    });

    void test("events for no one, or for someone who never signed in, change nothing", async () => {
      const nobody = checkoutCompleted("", "pi_nobody");
      assert.deepEqual((await deliver(s, nobody)).body, {
        received: true,
        ignored: "names no person",
      });
      const stranger = checkoutCompleted(
        randomBytes(16).toString("hex"),
        "pi_stranger",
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

    void test("deleting an account deletes its Stripe customer, and its saved card, before anything else", async () => {
      const bob = await signedIn(s, "bob@example.com");
      assert.equal(
        (await site<BillingLink>(s, "buyMinutes", bob.id, "30")).ok,
        true,
      );
      assert.deepEqual(await site(s, "deleteAccount", bob.id), { ok: true });
      // The customer is gone (Stripe's DELETE, faked), and with it the
      // link to it: nothing is left to charge.
      assert.deepEqual(await site(s, "forgetBilling", bob.id), {
        customer: false,
      });
      assert.deepEqual(refused(s.server), []);
    });

    void test("forgetting billing deletes the customer and turns auto top-up off", async () => {
      assert.deepEqual(await site(s, "forgetBilling", ada.id), {
        customer: true,
      });
      const credits = await site<CreditsView>(s, "credits", ada.id);
      assert.equal(credits.autoTopUp.cardSaved, false);
      assert.equal(credits.autoTopUp.on, false);
      // The minutes bought stay the person's.
      assert.equal(credits.bought, 70 * CHARS_PER_MINUTE);
      assert.deepEqual(refused(s.server), []);
    });
  },
);
