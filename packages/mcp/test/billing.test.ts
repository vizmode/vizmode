/**
 * Voice minutes, usage, limits and billing, end to end in workerd:
 * vizmode-mcp metering a person's work against their minutes in their
 * PersonDomain in vizmode-auth, the site's minutes and billing calls
 * through SiteRpc, the maintainer's grant through the review routes,
 * and Stripe's webhook on vizmode-auth: thin events' notifications,
 * signed, each read back from a fake of Stripe's API served by the
 * network guard (`GET /v2/core/events/:id`, then the object it is
 * about), with Checkout, customers, refunds and a payment's metadata
 * faked the same way. Nothing reaches Stripe or ElevenLabs: the guard
 * refuses and logs any attempt, and each test checks it logged none.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, suite, test } from "node:test";
import { CHARS_PER_MINUTE } from "@vizmode/auth/usage";
import type { BillingLink, CreditsView } from "@vizmode/site/billing";
import { runReview } from "../scripts/review.ts";
import type * as Audit from "@vizmode/auth/audit";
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
import { standinPerson } from "./stripe-fixtures.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";
const WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
const SECRET_KEY = "sk_test_0000000000000000000000000000";
/** Someone who never signed in here, whose payment a refund is of. */
const STRANGER = "f".repeat(32);
/** The 30-minute pack, in characters, as its payment's metadata says. */
const PACK_CHARS = 30 * CHARS_PER_MINUTE;

/**
 * Ada, as the stand-in names her: the fixtures below name her before
 * she signs in, as the metadata on her payments would.
 */
const ADA = standinPerson("ada@example.com");

const API = "https://api.stripe.com";

/** What this service sets on a pack's payment. */
function packMeta(personId: string) {
  return { personId, pack: "30", chars: String(PACK_CHARS), kind: "checkout" };
}

/** A pack's PaymentIntent, succeeded. */
function intent(id: string, personId: string) {
  return {
    id,
    object: "payment_intent",
    amount: 500,
    amount_received: 500,
    currency: "usd",
    status: "succeeded",
    customer: "cus_fixture",
    payment_method: "pm_fixture",
    metadata: packMeta(personId),
  };
}

/** Checkout's session for the 30-minute pack, paid. */
function session(id: string, personId: string, pi: string) {
  return {
    id,
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    amount_subtotal: 500,
    amount_total: 500,
    currency: "usd",
    customer: "cus_fixture",
    client_reference_id: personId,
    payment_intent: pi,
    metadata: packMeta(personId),
  };
}

/** A charge of a payment, refunded in full; it names no one. */
function refunded(id: string, pi: string) {
  return {
    id,
    object: "charge",
    amount: 500,
    amount_refunded: 500,
    refunded: true,
    customer: "cus_fixture",
    payment_intent: pi,
    metadata: {},
  };
}

/** A chargeback of a payment, as it stands. */
function dispute(id: string, pi: string, status: string) {
  return {
    id,
    object: "dispute",
    amount: 500,
    currency: "usd",
    charge: "ch_any",
    payment_intent: pi,
    reason: "fraudulent",
    status,
  };
}

/** The objects the fake API serves, by the path it serves each at. */
const OBJECTS: Record<string, Record<string, unknown>> = {
  "/v1/checkout/sessions/cs_ada_1": session("cs_ada_1", ADA, "pi_ada_1"),
  "/v1/checkout/sessions/cs_nobody": session("cs_nobody", "", "pi_nobody"),
  "/v1/checkout/sessions/cs_stranger": session(
    "cs_stranger",
    STRANGER,
    "pi_stranger",
  ),
  "/v1/payment_intents/pi_ada_1": intent("pi_ada_1", ADA),
  "/v1/payment_intents/pi_ada_2": intent("pi_ada_2", ADA),
  "/v1/payment_intents/pi_ada_3": intent("pi_ada_3", ADA),
  "/v1/payment_intents/pi_stranger": intent("pi_stranger", STRANGER),
  "/v1/charges/ch_stranger": refunded("ch_stranger", "pi_stranger"),
  "/v1/charges/ch_ada_1": refunded("ch_ada_1", "pi_ada_1"),
  "/v1/disputes/du_ada_open": dispute(
    "du_ada_open",
    "pi_ada_2",
    "needs_response",
  ),
  "/v1/disputes/du_ada_won": dispute("du_ada_won", "pi_ada_2", "won"),
  "/v1/radar/early_fraud_warnings/issfr_ada": {
    id: "issfr_ada",
    object: "radar.early_fraud_warning",
    actionable: true,
    charge: "ch_ada_3",
    fraud_type: "made_with_stolen_card",
    livemode: false,
    payment_intent: "pi_ada_3",
  },
  "/v1/radar/early_fraud_warnings/issfr_done": {
    id: "issfr_done",
    object: "radar.early_fraud_warning",
    actionable: false,
    charge: "ch_ada_3",
    payment_intent: "pi_ada_3",
  },
};

/** The events the fake API serves: id, type, and the object's path. */
const EVENTS: Record<string, readonly [string, string]> = {
  evt_completed_ada: [
    "v1.checkout.session.completed",
    "/v1/checkout/sessions/cs_ada_1",
  ],
  evt_succeeded_ada: [
    "v1.payment_intent.succeeded",
    "/v1/payment_intents/pi_ada_1",
  ],
  evt_bought_ada_2: [
    "v1.payment_intent.succeeded",
    "/v1/payment_intents/pi_ada_2",
  ],
  evt_bought_ada_3: [
    "v1.payment_intent.succeeded",
    "/v1/payment_intents/pi_ada_3",
  ],
  evt_refund_stranger: ["v1.charge.refunded", "/v1/charges/ch_stranger"],
  evt_refund_ada: ["v1.charge.refunded", "/v1/charges/ch_ada_1"],
  evt_dispute_ada: ["v1.charge.dispute.created", "/v1/disputes/du_ada_open"],
  evt_dispute_won_ada: ["v1.charge.dispute.closed", "/v1/disputes/du_ada_won"],
  evt_warning_ada: [
    "v1.radar.early_fraud_warning.created",
    "/v1/radar/early_fraud_warnings/issfr_ada",
  ],
  evt_warning_done: [
    "v1.radar.early_fraud_warning.created",
    "/v1/radar/early_fraud_warnings/issfr_done",
  ],
  evt_nobody: [
    "v1.checkout.session.completed",
    "/v1/checkout/sessions/cs_nobody",
  ],
  evt_stranger: [
    "v1.checkout.session.completed",
    "/v1/checkout/sessions/cs_stranger",
  ],
};

/** The fake of Stripe's API the network guard serves, by method and URL. */
const STRIPE_FIXTURES: Record<string, string> = {
  [`POST ${API}/v1/customers`]: JSON.stringify({
    id: "cus_fixture",
    object: "customer",
  }),
  [`POST ${API}/v1/checkout/sessions`]: JSON.stringify({
    id: "cs_test_fixture",
    object: "checkout.session",
    url: "https://checkout.stripe.com/c/pay/cs_test_fixture",
  }),
  // An early fraud warning's refund of what is left unspent.
  [`POST ${API}/v1/refunds`]: JSON.stringify({
    id: "re_fixture",
    object: "refund",
    status: "succeeded",
  }),
  [`DELETE ${API}/v1/customers/cus_fixture`]: JSON.stringify({
    id: "cus_fixture",
    object: "customer",
    deleted: true,
  }),
  // Reads, a GET's fixture named by its URL alone.
  ...Object.fromEntries(
    Object.entries(OBJECTS).map(([path, o]) => [
      `${API}${path}`,
      JSON.stringify(o),
    ]),
  ),
  ...Object.fromEntries(
    Object.entries(EVENTS).map(([id, [type, path]]) => [
      `${API}/v2/core/events/${id}`,
      JSON.stringify({
        id,
        object: "v2.core.event",
        type,
        created: new Date().toISOString(),
        livemode: false,
        related_object: {
          id: path.slice(path.lastIndexOf("/") + 1),
          type: String(OBJECTS[path]!["object"]),
          url: path,
        },
      }),
    ]),
  ),
};

/** A thin event's notification, as Stripe posts it, for an event above. */
function notified(id: string, type = EVENTS[id]?.[0] ?? "v1.charge.refunded") {
  const path = EVENTS[id]?.[1] ?? "/v1/charges/ch_any";
  return {
    id,
    object: "v2.core.event",
    type,
    livemode: false,
    created: new Date().toISOString(),
    related_object: {
      id: path.slice(path.lastIndexOf("/") + 1),
      type: "charge",
      url: path,
    },
  };
}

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

/** A body, signed as Stripe signs it, posted to the webhook. */
async function deliver(
  s: Stack,
  body: Record<string, unknown>,
  o: { secret?: string; at?: number } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const text = JSON.stringify(body);
  const t = o.at ?? Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", o.secret ?? WEBHOOK_SECRET)
    .update(`${t}.${text}`)
    .digest("hex");
  const r = await s.fetch(`${AUTH}/stripe/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": `t=${t},v1=${v1}`,
    },
    body: text,
  });
  return {
    status: r.status,
    body: (await r.json()) as Record<string, unknown>,
  };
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
          "\nvoice: paused: the user's voice minutes are used up (none free, and none bought), so new lines show captions. Once the user has minutes again, new beats are narrated again, and the user can narrate these lines from the player's captions button. Tell the user once in this conversation, in one sentence beside your answer; don't repeat it in later replies, and keep building.\n",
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

    void test("with billing off, buying says so, there is nothing to set of auto top-up, and the webhook does not exist", async () => {
      assert.deepEqual(await site<BillingLink>(s, "buyMinutes", ada.id, "30"), {
        ok: false,
        reason: "Buying minutes isn't open yet.",
      });
      // Gone from the site's service, not merely refused.
      const r = await s.site("/stories/setAutoTopUp", {
        method: "POST",
        body: JSON.stringify([ada.id, { on: true }]),
      });
      assert.notEqual(r.status, 200);
      assert.equal(
        (await deliver(s, notified("evt_completed_ada"))).status,
        404,
      );
      assert.equal((await site<CreditsView>(s, "credits", ada.id)).bought, 0);
    });

    void test("only the app may read minutes or start billing, and only for a person", async () => {
      for (const method of ["credits", "buyMinutes", "forgetBilling"]) {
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
        /: 0 of 0 free minutes left in \d{4}-\d{2}, 30 bought\n/,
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
    const credits = () => site<CreditsView>(s, "credits", ada.id);

    before(async () => {
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: { VIZMODE_TTS: "", VIZMODE_REVIEW_TOKEN: TOKEN },
        authVars: {
          VIZMODE_FREE_MINUTES: "0",
          // Secrets, given as vars here: the same strings to the Worker.
          STRIPE_SECRET_KEY: SECRET_KEY,
          STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
          VIZMODE_TEST_FIXTURES: JSON.stringify(STRIPE_FIXTURES),
        },
      });
      ada = await signedIn(s, "ada@example.com");
      // The fixtures named her before she signed in.
      assert.equal(ada.id, ADA);
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("out of minutes, the person is told they can buy them, and where", async () => {
      const r = await call(ada.client, "scene_beat", BEAT);
      assert.ok(
        r.text.includes(
          "Once the user gets more at http://localhost:8787/account#minutes, new beats are narrated again, and the user can narrate these lines from the player's captions button. Tell the user once in this conversation, in one sentence beside your answer, with the link; don't repeat it in later replies, and keep building.\n",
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
      const c = await credits();
      // Minutes arrive only when Stripe's webhook says the payment did.
      assert.equal(c.bought, 0);
      assert.equal(c.canBuy, true);
      assert.deepEqual(
        c.packs.map((p) => [p.id, p.minutes, p.cents]),
        [
          ["30", 30, 500],
          ["70", 70, 1000],
          ["150", 150, 2000],
        ],
      );
      // Nothing of auto top-up is left in what the account says.
      assert.equal("autoTopUp" in c, false);
      assert.equal("notice" in c, false);
      assert.deepEqual(refused(s.server), []);
    });

    void test("forged, stale, unsigned and snapshot bodies are refused, and change nothing", async () => {
      const n = notified("evt_completed_ada");
      assert.equal(
        (await deliver(s, n, { secret: "whsec_not_stripes" })).status,
        400,
      );
      const stale = await deliver(s, n, {
        at: Math.floor(Date.now() / 1000) - 3600,
      });
      assert.equal(stale.status, 400);
      const unsigned = await s.fetch(`${AUTH}/stripe/webhook`, {
        method: "POST",
        body: JSON.stringify(n),
      });
      assert.equal(unsigned.status, 400);
      // A snapshot event, signed: this endpoint takes thin events alone.
      const snapshot = await deliver(s, {
        id: "evt_snapshot",
        object: "event",
        type: "checkout.session.completed",
        data: { object: session("cs_ada_1", ADA, "pi_ada_1") },
      });
      assert.deepEqual(snapshot, {
        status: 400,
        body: { error: "not a thin event" },
      });
      assert.equal((await credits()).bought, 0);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a notification is only an id: what is applied is what Stripe's API says", async () => {
      // Posted as a refund, read back as a Checkout's completion.
      const lied = await deliver(
        s,
        notified("evt_completed_ada", "v1.charge.refunded"),
      );
      assert.deepEqual(lied.body, {
        received: true,
        ignored: "not the event notified",
      });
      // A type not acted on is acknowledged, and nothing is read.
      const other = await deliver(
        s,
        notified("evt_not_read", "v1.charge.succeeded"),
      );
      assert.deepEqual(other.body, {
        received: true,
        ignored: "not an event acted on",
      });
      assert.equal((await credits()).bought, 0);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a pack paid for is credited once, whichever event says so", async () => {
      assert.deepEqual((await deliver(s, notified("evt_completed_ada"))).body, {
        received: true,
        applied: "applied",
      });
      assert.equal((await credits()).bought, PACK_CHARS);
      // Delivered again, as Stripe retries: a duplicate.
      assert.deepEqual((await deliver(s, notified("evt_completed_ada"))).body, {
        received: true,
        applied: "duplicate",
      });
      // The same payment's own event: applied, crediting nothing more.
      assert.equal(
        (await deliver(s, notified("evt_succeeded_ada"))).body["applied"],
        "applied",
      );
      const c = await credits();
      assert.equal(c.bought, PACK_CHARS);
      assert.deepEqual(
        c.history.map((h) => [h.kind, h.minutes, h.cents]),
        [["purchase", 30, 500]],
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a refund is read for whose payment it was, and takes back what is left of the pack", async () => {
      // A charge carries none of its payment's metadata: whose it was
      // is read from the PaymentIntent (a stranger's here, who never
      // signed in, so nothing is applied).
      assert.equal(
        (await deliver(s, notified("evt_refund_stranger"))).body["applied"],
        "unknown person",
      );
      assert.equal(
        (await deliver(s, notified("evt_refund_ada"))).body["applied"],
        "applied",
      );
      const c = await credits();
      assert.equal(c.bought, 0);
      assert.equal(c.history[0]!.kind, "refund");
      assert.equal(c.history[0]!.cents, -500);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a chargeback takes back what is left, and a chargeback won gives it back", async () => {
      await deliver(s, notified("evt_bought_ada_2"));
      assert.equal((await credits()).bought, PACK_CHARS);
      assert.equal(
        (await deliver(s, notified("evt_dispute_ada"))).body["applied"],
        "applied",
      );
      assert.equal((await credits()).bought, 0);
      assert.equal(
        (await deliver(s, notified("evt_dispute_won_ada"))).body["applied"],
        "applied",
      );
      const c = await credits();
      assert.equal(c.bought, PACK_CHARS);
      assert.deepEqual(
        c.history.slice(0, 3).map((h) => [h.kind, h.cents]),
        [
          ["restored", 500],
          ["refund", -500],
          ["purchase", 500],
        ],
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("an early fraud warning refunds what is left unspent of its payment, once; one not actionable, nothing", async () => {
      await deliver(s, notified("evt_bought_ada_3"));
      assert.equal((await credits()).bought, 2 * PACK_CHARS);
      assert.equal(
        (await deliver(s, notified("evt_warning_done"))).body["ignored"],
        "disputed or refunded already",
      );
      assert.deepEqual((await deliver(s, notified("evt_warning_ada"))).body, {
        received: true,
        applied: "applied",
      });
      // The refund (POST /v1/refunds, faked) was of all of pi_ada_3:
      // none of it was spent, so its minutes are taken back.
      const c = await credits();
      assert.equal(c.bought, PACK_CHARS);
      assert.equal(c.history[0]!.kind, "refund");
      assert.equal(c.history[0]!.cents, -500);
      assert.equal(
        (await deliver(s, notified("evt_warning_ada"))).body["applied"],
        "duplicate",
      );
      assert.equal((await credits()).bought, PACK_CHARS);
      assert.deepEqual(refused(s.server), []);
    });

    void test("events for no one, or for someone who never signed in, change nothing", async () => {
      assert.deepEqual((await deliver(s, notified("evt_nobody"))).body, {
        received: true,
        ignored: "names no person",
      });
      assert.equal(
        (await deliver(s, notified("evt_stranger"))).body["applied"],
        "unknown person",
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("deleting an account deletes its Stripe customer before anything else", async () => {
      const bob = await signedIn(s, "bob@example.com");
      assert.equal(
        (await site<BillingLink>(s, "buyMinutes", bob.id, "30")).ok,
        true,
      );
      assert.deepEqual(await site(s, "deleteAccount", bob.id), { ok: true });
      // The customer is gone (Stripe's DELETE, faked), and with it the
      // link to it.
      assert.deepEqual(await site(s, "forgetBilling", bob.id), {
        customer: false,
      });
      assert.deepEqual(refused(s.server), []);
    });

    void test("forgetting billing deletes the customer; the minutes bought stay the person's", async () => {
      assert.deepEqual(await site(s, "forgetBilling", ada.id), {
        customer: true,
      });
      assert.equal((await credits()).bought, PACK_CHARS);
      assert.deepEqual(refused(s.server), []);
    });

    void test("the audit log holds every entry the ledgers wrote, chained, and verifies", async () => {
      const r = await s.fetch(`${MCP}/review/audit`, {
        headers: { authorization: `Bearer ${TOKEN}` },
      });
      assert.equal(r.status, 200);
      const report = (await r.json()) as Audit.Report;
      // Ada's three purchases, her refund, chargeback, restoral and
      // fraud refund, each told to the directory as it was written.
      assert.ok(report.log.rows >= 7, `${report.log.rows} rows`);
      assert.deepEqual(report.log.broken, []);
      // The anchors' bucket is bound (wrangler.jsonc; a local one here).
      assert.equal(report.bucket, true);
      // Hers is open; any of Bob's closed with his account.
      assert.equal(report.open.length, 1);
      assert.equal(report.log.ledgers, report.open.length + report.log.closed);
      assert.deepEqual(
        report.discrepancies.filter((d) => d.source === "chain"),
        [],
      );
      assert.deepEqual(refused(s.server), []);
    });
  },
);
