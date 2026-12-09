/**
 * Billing, at its boundaries, with no Stripe account and no network:
 *
 * - the webhook signature, as Stripe documents the scheme, attacked:
 *   a forged or altered body, the wrong secret, a stale or future
 *   timestamp, a downgrade to `v0`, a malformed header;
 * - events read down to what minutes need, and payments that aren't
 *   this service's dropped;
 * - events applied to a person's minutes in their own SQLite: once
 *   each by id, a payment credited once whichever event says it was
 *   paid, refunds in parts, never another customer's, and never kept
 *   for someone who never signed in;
 * - Checkout and forgetting, against a fake Stripe API, and the
 *   requests the real client would send, against a fake fetch.
 *
 * The ledger and auto top-up are test/credits.test.ts's.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";
import {
  FakeStripe,
  PACK_70_CHARS,
  TEST_SECRET_KEY,
  TEST_WEBHOOK_SECRET,
  charge,
  checkoutSession,
  dispute,
  event,
  paymentIntent,
  sign,
} from "./stripe.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const { checkStripeSignature } =
  await import("../src/billing/stripe-signature.ts");
const { billingOf, summarize } = await import("../src/billing/billing.ts");
const BillingOps = await import("../src/billing/billing-ops.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const CreditsSql = await import("../src/credits/credits-sql.ts");
const CreditsOps = await import("../src/credits/credits-ops.ts");
const { DEFAULT_PRICING } = await import("../src/credits/credits.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");
const { stripeApi, StripeError } = await import("../src/billing/stripe.ts");

const ADA = "a".repeat(32);
const now = () => Math.floor(Date.now() / 1000);

function ledger(signedIn = true) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...CreditsSql.migrations,
    ...BillingSql.migrations,
  ]);
  const person = signedIn
    ? {
        personId: ADA,
        provider: "standin",
        subject: "ada",
        email: "ada@example.com",
        name: "Ada",
        createdAt: 0,
        signedInAt: 0,
      }
    : undefined;
  const access = {
    context: {
      sql,
      personId: ADA,
      person,
      pricing: DEFAULT_PRICING,
      billing: true,
      canBuy: true,
    },
  };
  const apply = (e: Record<string, unknown>) => {
    const s = summarize(e);
    assert.ok(s !== null, `${String(e["type"])} is summarized`);
    return BillingOps.applyEvent(access, s, Date.now());
  };
  const account = () => CreditsSql.selectAccount(sql, { personId: ADA });
  const balance = () => CreditsSql.boughtBalance(sql, { personId: ADA });
  return { sql, access, apply, account, balance };
}

void suite("the webhook's signature", () => {
  const body = JSON.stringify(
    event("checkout.session.completed", checkoutSession({ personId: ADA })),
  );

  void test("a body signed with the endpoint's secret, just now, verifies", async () => {
    const check = await checkStripeSignature(
      body,
      sign(body),
      TEST_WEBHOOK_SECRET,
      now(),
    );
    assert.equal(check.ok, true);
  });

  void test("a body changed by one character after signing does not", async () => {
    const header = sign(body);
    const changed = body.replace(ADA, "b".repeat(32));
    const check = await checkStripeSignature(
      changed,
      header,
      TEST_WEBHOOK_SECRET,
      now(),
    );
    assert.deepEqual(check, { ok: false, why: "mismatch" });
  });

  void test("a body signed with another secret does not", async () => {
    const header = sign(body, "whsec_someone_else_entirely");
    const check = await checkStripeSignature(
      body,
      header,
      TEST_WEBHOOK_SECRET,
      now(),
    );
    assert.deepEqual(check, { ok: false, why: "mismatch" });
  });

  void test("a genuine signature replayed past the tolerance is stale, and so is one from the future", async () => {
    const old = sign(body, TEST_WEBHOOK_SECRET, now() - 301);
    assert.deepEqual(
      await checkStripeSignature(body, old, TEST_WEBHOOK_SECRET, now()),
      { ok: false, why: "stale" },
    );
    const ahead = sign(body, TEST_WEBHOOK_SECRET, now() + 301);
    assert.deepEqual(
      await checkStripeSignature(body, ahead, TEST_WEBHOOK_SECRET, now()),
      { ok: false, why: "stale" },
    );
    const edge = sign(body, TEST_WEBHOOK_SECRET, now() - 290);
    assert.equal(
      (await checkStripeSignature(body, edge, TEST_WEBHOOK_SECRET, now())).ok,
      true,
    );
  });

  void test("a timestamp moved after signing breaks the signature", async () => {
    const header = sign(body, TEST_WEBHOOK_SECRET, now() - 3600);
    const moved = header.replace(/t=\d+/, `t=${now()}`);
    assert.deepEqual(
      await checkStripeSignature(body, moved, TEST_WEBHOOK_SECRET, now()),
      { ok: false, why: "mismatch" },
    );
  });

  void test("while a secret is rolled, any one v1 of several may match; other schemes never count", async () => {
    const good = sign(body).split(",")[1]!;
    const t = now();
    const bad = `v1=${"0".repeat(64)}`;
    const both = `t=${t},${bad},${sign(body, TEST_WEBHOOK_SECRET, t).split(",")[1]!},secret=whsec_****,payload=abc`;
    assert.equal(
      (await checkStripeSignature(body, both, TEST_WEBHOOK_SECRET, t)).ok,
      true,
    );
    // The right HMAC under v0 alone is a downgrade, and refused.
    const downgrade = `t=${t},${good.replace("v1=", "v0=")}`;
    assert.deepEqual(
      await checkStripeSignature(body, downgrade, TEST_WEBHOOK_SECRET, t),
      { ok: false, why: "malformed" },
    );
  });

  void test("no header, no timestamp, no signature, or a signature not 64 hex digits is malformed", async () => {
    for (const header of [
      null,
      "",
      "v1=" + "a".repeat(64),
      `t=${now()}`,
      `t=${now()},v1=xyz`,
      `t=${now()},v1=${"a".repeat(63)}`,
      `t=abc,v1=${"a".repeat(64)}`,
    ]) {
      assert.deepEqual(
        await checkStripeSignature(body, header, TEST_WEBHOOK_SECRET, now()),
        { ok: false, why: "malformed" },
        String(header),
      );
    }
    // And no secret at all verifies nothing.
    assert.equal(
      (await checkStripeSignature(body, sign(body), "", now())).ok,
      false,
    );
  });
});

void suite("billing's configuration", () => {
  const keys = {
    STRIPE_SECRET_KEY: TEST_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
  };

  void test("is on with the secret key and the webhook secret alone: nothing is made in Stripe first", () => {
    assert.deepEqual(billingOf(keys), {
      secretKey: TEST_SECRET_KEY,
      webhookSecret: TEST_WEBHOOK_SECRET,
    });
    assert.equal(billingOf({}), null);
    assert.equal(billingOf({ ...keys, STRIPE_SECRET_KEY: "" }), null);
    assert.equal(billingOf({ ...keys, STRIPE_WEBHOOK_SECRET: "" }), null);
  });

  void test("keys in the wrong shape leave it off", () => {
    assert.equal(billingOf({ ...keys, STRIPE_SECRET_KEY: "pk_test_1" }), null);
    assert.equal(billingOf({ ...keys, STRIPE_WEBHOOK_SECRET: "secret" }), null);
    assert.ok(billingOf({ ...keys, STRIPE_SECRET_KEY: "rk_live_abc" }));
  });
});

void suite("events read down to what minutes need", () => {
  void test("a paid Checkout names its person, payment, pack and characters", () => {
    const s = summarize(
      event("checkout.session.completed", checkoutSession({ personId: ADA })),
    );
    assert.deepEqual(s?.payment, {
      intent: "pi_test1",
      cents: 1000,
      chars: PACK_70_CHARS,
      pack: "70",
      kind: "checkout",
      attempt: null,
      paid: true,
      method: null,
      saved: false,
      failure: null,
      promo: null,
    });
    assert.equal(s?.personId, ADA);
    assert.equal(s?.customer, "cus_test1");
    const unpaid = summarize(
      event(
        "checkout.session.completed",
        checkoutSession({ personId: ADA, paid: false }),
      ),
    );
    assert.equal(unpaid?.payment?.paid, false);
  });

  void test("a PaymentIntent says its card, whether it was saved, and a failure's code", () => {
    const ok = summarize(
      event("payment_intent.succeeded", paymentIntent({ personId: ADA })),
    );
    assert.equal(ok?.payment?.paid, true);
    assert.equal(ok?.payment?.method, "pm_test1");
    assert.equal(ok?.payment?.saved, true);
    const auto = summarize(
      event(
        "payment_intent.payment_failed",
        paymentIntent({
          personId: ADA,
          kind: "auto",
          attempt: 3,
          failure: "authentication_required",
        }),
      ),
    );
    assert.equal(auto?.payment?.kind, "auto");
    assert.equal(auto?.payment?.attempt, 3);
    assert.equal(auto?.payment?.paid, false);
    assert.equal(auto?.payment?.saved, false);
    assert.equal(auto?.payment?.failure, "authentication_required");
  });

  void test("a refund says what was refunded in all, and its person only if the charge does", () => {
    const s = summarize(event("charge.refunded", charge({ refunded: 400 })));
    assert.deepEqual(s?.refund, {
      intent: "pi_test1",
      cents: 1000,
      refunded: 400,
    });
    assert.equal(s?.personId, null);
    assert.equal(
      summarize(
        event("charge.refunded", charge({ refunded: 400, personId: ADA })),
      )?.personId,
      ADA,
    );
  });

  void test("payments not this service's, events not acted on, and ones missing what they need are dropped", () => {
    // A subscription's Checkout, or one with no pack's metadata.
    const sub = { ...checkoutSession({ personId: ADA }), mode: "subscription" };
    assert.equal(summarize(event("checkout.session.completed", sub)), null);
    const bare = { ...checkoutSession({ personId: ADA }), metadata: {} };
    assert.equal(summarize(event("checkout.session.completed", bare)), null);
    const huge = {
      ...paymentIntent({ personId: ADA }),
      metadata: { personId: ADA, kind: "checkout", chars: "999999999999" },
    };
    assert.equal(summarize(event("payment_intent.succeeded", huge)), null);
    for (const type of [
      "customer.subscription.updated",
      "invoice.paid",
      "charge.succeeded",
    ]) {
      assert.equal(
        summarize(event(type, paymentIntent({ personId: ADA }))),
        null,
        type,
      );
    }
    assert.equal(summarize({ type: "payment_intent.succeeded" }), null);
    assert.equal(
      summarize(
        event("charge.refunded", {
          ...charge({ refunded: 1 }),
          payment_intent: null,
        }),
      ),
      null,
    );
  });
});

void suite("events applied to minutes", () => {
  void test("a Checkout paid credits its pack; the same payment's own event credits nothing more, and saves the card", () => {
    const { apply, balance, account } = ledger();
    assert.equal(
      apply(
        event("checkout.session.completed", checkoutSession({ personId: ADA })),
      ),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS);
    assert.equal(account()?.customerId, "cus_test1");
    assert.equal(account()?.paymentMethod, null);
    assert.equal(
      apply(
        event("payment_intent.succeeded", paymentIntent({ personId: ADA })),
      ),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS);
    assert.equal(account()?.paymentMethod, "pm_test1");
  });

  void test("a redelivered event changes nothing twice", () => {
    const { apply, balance } = ledger();
    const e = event(
      "payment_intent.succeeded",
      paymentIntent({ personId: ADA }),
    );
    assert.equal(apply(e), "applied");
    assert.equal(apply(e), "duplicate");
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("a Checkout not yet paid credits nothing until its PaymentIntent succeeds", () => {
    const { apply, balance } = ledger();
    assert.equal(
      apply(
        event(
          "checkout.session.completed",
          checkoutSession({ personId: ADA, paid: false }),
        ),
      ),
      "ignored",
    );
    assert.equal(balance(), 0);
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("a refund in parts takes back each part once, and never more than is left", () => {
    const { apply, balance, access } = ledger();
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    // Stripe says what was refunded in all: $4 of $10, then $4 again
    // (a redelivery under a new id), then all of it.
    assert.equal(
      apply(event("charge.refunded", charge({ refunded: 400 }))),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    assert.equal(
      apply(event("charge.refunded", charge({ refunded: 400 }))),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    // Most of what is left is spent before the rest is refunded.
    CreditsOps.spend(access, [{ chars: 30_000, at: Date.now() }], Date.now());
    assert.equal(
      apply(event("charge.refunded", charge({ refunded: 1000 }))),
      "applied",
    );
    assert.equal(balance(), 0);
    const refunds = CreditsSql.selectEntries(access.context.sql, {
      personId: ADA,
    }).filter((e) => e.kind === "refund");
    assert.deepEqual(
      refunds.map((e) => e.cents),
      [-400, -600],
    );
    assert.match(refunds[1]!.note ?? "", /spent before the refund/);
  });

  void test("a chargeback takes back what is left of its payment, once, and auto top-up stops with its card forgotten", () => {
    const { apply, balance, access, account } = ledger();
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    assert.equal(account()?.paymentMethod, "pm_test1");
    assert.equal(
      CreditsOps.setAutoTopUp(
        access,
        { on: true, pack: "70", ceilingCents: 2000 },
        Date.now(),
      ),
      null,
    );
    // A dispute names no person: whose it is comes from its payment,
    // as a refund's does (billing-routes.ts).
    const s = summarize(event("charge.dispute.created", dispute({})));
    assert.equal(s?.personId, null);
    assert.equal(s?.refund?.intent, "pi_test1");
    CreditsOps.spend(access, [{ chars: 10_000, at: Date.now() }], Date.now());
    assert.equal(
      apply(event("charge.dispute.created", dispute({}))),
      "applied",
    );
    assert.equal(balance(), 0);
    assert.equal(account()?.autoTopUp, 0);
    assert.equal(account()?.paymentMethod, null);
    // Told again, under a new event id, it takes nothing more.
    CreditsOps.grant(access, 5, null, Date.now());
    apply(event("charge.dispute.created", dispute({})));
    assert.equal(balance(), 5 * 860);
    const taken = CreditsSql.selectEntries(access.context.sql, {
      personId: ADA,
    }).filter((e) => e.kind === "refund");
    assert.deepEqual(
      taken.map((e) => e.cents),
      [-1000],
    );
    assert.match(taken[0]!.note ?? "", /disputed/);
    // Auto top-up can't be turned on again until a purchase saves a card.
    assert.match(
      CreditsOps.setAutoTopUp(
        access,
        { on: true, pack: "70", ceilingCents: 2000 },
        Date.now(),
      ) ?? "",
      /Buy minutes once first/,
    );
  });

  void test("a refund told before its payment is credited is kept, and taken once when the payment is", () => {
    const { apply, balance, access } = ledger();
    // Stripe's events come in any order: the refund of $4, told twice
    // (a redelivery under a new id), and then $4 again in all, before
    // the payment's own success.
    const refunded = event("charge.refunded", charge({ refunded: 400 }));
    assert.equal(apply(refunded), "pending");
    assert.equal(apply(refunded), "duplicate");
    assert.equal(
      apply(event("charge.refunded", charge({ refunded: 400 }))),
      "pending",
    );
    assert.equal(balance(), 0);
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    // Its Checkout's completion, after, credits nothing more and takes
    // nothing more.
    apply(
      event("checkout.session.completed", checkoutSession({ personId: ADA })),
    );
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    const refunds = CreditsSql.selectEntries(access.context.sql, {
      personId: ADA,
    }).filter((e) => e.kind === "refund");
    assert.deepEqual(
      refunds.map((e) => e.cents),
      [-400],
    );
    // The rest refunded later is taken as ever.
    apply(event("charge.refunded", charge({ refunded: 1000 })));
    assert.equal(balance(), 0);
  });

  void test("a chargeback told before its payment is credited is kept: taken when the payment is, and its card never saved", () => {
    const { apply, balance, access, account } = ledger();
    assert.equal(
      apply(event("charge.dispute.created", dispute({}))),
      "pending",
    );
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    assert.equal(balance(), 0);
    assert.equal(account()?.paymentMethod, null, "the card isn't kept");
    assert.equal(account()?.autoTopUp, 0);
    const taken = CreditsSql.selectEntries(access.context.sql, {
      personId: ADA,
    }).filter((e) => e.kind === "refund");
    assert.deepEqual(
      taken.map((e) => [e.cents, e.note]),
      [[-1000, "disputed"]],
    );
    // Told again, it takes nothing twice.
    CreditsOps.grant(access, 5, null, Date.now());
    apply(event("charge.dispute.created", dispute({})));
    assert.equal(balance(), 5 * 860);
  });

  void test("an event naming another customer than the person's changes nothing, and is kept", () => {
    const { apply, balance } = ledger();
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    const theirs = event(
      "payment_intent.succeeded",
      paymentIntent({
        personId: ADA,
        id: "pi_theirs",
        customer: "cus_someone_else",
      }),
    );
    assert.equal(apply(theirs), "another customer");
    assert.equal(apply(theirs), "duplicate");
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("an event for someone who never signed in is not kept", () => {
    const { apply, sql } = ledger(false);
    const e = event(
      "payment_intent.succeeded",
      paymentIntent({ personId: ADA }),
    );
    assert.equal(apply(e), "unknown person");
    assert.equal(
      BillingSql.hasEvent(sql, { personId: ADA }, e["id"] as string),
      false,
    );
  });

  void test("a top-up's failure turns auto top-up off with its reason; a Checkout's failure is the person's to retry there", () => {
    const { apply, account, access } = ledger();
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    assert.equal(
      CreditsOps.setAutoTopUp(
        access,
        { on: true, pack: "70", ceilingCents: 3000 },
        Date.now(),
      ),
      null,
    );
    apply(
      event(
        "payment_intent.payment_failed",
        paymentIntent({ personId: ADA, id: "pi_c2", failure: "card_declined" }),
      ),
    );
    assert.equal(account()?.autoTopUp, 1);
    apply(
      event(
        "payment_intent.payment_failed",
        paymentIntent({
          personId: ADA,
          id: "pi_a1",
          kind: "auto",
          attempt: 1,
          failure: "authentication_required",
        }),
      ),
    );
    assert.equal(account()?.autoTopUp, 0);
    assert.equal(account()?.notice, "authentication");
    assert.equal(account()?.topUpAttempt, 1);
  });
});

void suite("buying and forgetting", () => {
  const returns = BillingOps.returnsOf("https://vizmode.ai");

  void test("a first purchase makes the person's customer, keeps it, and opens Checkout for the pack", async () => {
    const { access, account } = ledger();
    const api = new FakeStripe();
    const link = await BillingOps.checkout(
      access,
      api,
      "70",
      returns,
      Date.now,
    );
    assert.deepEqual(link, {
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_test_made",
      session: "cs_test_made",
    });
    assert.equal(api.customers.length, 1);
    assert.equal(api.customers[0]!.email, "ada@example.com");
    assert.equal(account()?.customerId, `cus_for_${ADA.slice(0, 8)}`);
    assert.deepEqual(api.checkouts[0]!.pack, {
      id: "70",
      minutes: 70,
      cents: 1000,
    });
    assert.equal(api.checkouts[0]!.chars, PACK_70_CHARS);
    assert.equal(
      api.checkouts[0]!.successUrl,
      "https://vizmode.ai/account?billing=done#minutes",
    );
    assert.equal(
      api.checkouts[0]!.cancelUrl,
      "https://vizmode.ai/account?billing=cancelled#minutes",
    );
    // A second reuses the customer.
    await BillingOps.checkout(access, api, "30", returns, Date.now);
    assert.equal(api.customers.length, 1);
    assert.equal(api.checkouts[1]!.customer, `cus_for_${ADA.slice(0, 8)}`);
  });

  void test("no Checkout for a pack not offered, nor for no one", async () => {
    const api = new FakeStripe();
    const { access } = ledger();
    assert.equal(
      (await BillingOps.checkout(access, api, "10", returns, Date.now)).ok,
      false,
    );
    const nobody = ledger(false);
    assert.equal(
      (await BillingOps.checkout(nobody.access, api, "70", returns, Date.now))
        .ok,
      false,
    );
    assert.equal(api.checkouts.length, 0);
  });

  void test("Stripe unreachable is said plainly, and nothing is kept", async () => {
    const { access, account } = ledger();
    const api = new FakeStripe();
    api.createCustomer = () =>
      Promise.reject(new StripeError(503, "down", null));
    const link = await BillingOps.checkout(
      access,
      api,
      "70",
      returns,
      Date.now,
    );
    assert.deepEqual(link, {
      ok: false,
      reason: "Stripe couldn't be reached just now. Try again in a minute.",
    });
    assert.equal(account()?.customerId ?? null, null);
  });

  void test("forgetting deletes the customer, which detaches the card, then the link and the events; the minutes stay", async () => {
    const { access, apply, account, balance, sql } = ledger();
    const e = event(
      "payment_intent.succeeded",
      paymentIntent({ personId: ADA }),
    );
    apply(e);
    CreditsOps.setAutoTopUp(
      access,
      { on: true, pack: "70", ceilingCents: 2000 },
      Date.now(),
    );
    const api = new FakeStripe();
    assert.deepEqual(await BillingOps.forget(access, api, Date.now), {
      customer: true,
    });
    assert.deepEqual(api.deleted, ["cus_test1"]);
    assert.equal(account()?.customerId, null);
    assert.equal(account()?.paymentMethod, null);
    assert.equal(account()?.autoTopUp, 0);
    assert.equal(
      BillingSql.hasEvent(sql, { personId: ADA }, e["id"] as string),
      false,
    );
    assert.equal(balance(), PACK_70_CHARS);
    assert.deepEqual(await BillingOps.forget(access, api, Date.now), {
      customer: false,
    });
  });

  void test("forgetting a customer while billing is off refuses, and keeps everything", async () => {
    const { access, apply, account } = ledger();
    apply(event("payment_intent.succeeded", paymentIntent({ personId: ADA })));
    await assert.rejects(
      BillingOps.forget(access, null, Date.now),
      /billing is off/,
    );
    assert.equal(account()?.customerId, "cus_test1");
  });
});

void suite("the Stripe client's requests", () => {
  interface Sent {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: URLSearchParams;
  }
  function fake(answer: (s: Sent) => Response) {
    const sent: Sent[] = [];
    const fetcher = ((url: string, init: RequestInit) => {
      const s = {
        url,
        method: init.method ?? "GET",
        headers: init.headers as Record<string, string>,
        body: new URLSearchParams((init.body as string | undefined) ?? ""),
      };
      sent.push(s);
      return Promise.resolve(answer(s));
    }) as unknown as typeof fetch;
    return { sent, api: stripeApi(TEST_SECRET_KEY, fetcher) };
  }
  const ok = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200 });
  const pack = { id: "70", minutes: 70, cents: 1000 };

  void test("a pack's Checkout pays once, prices itself, saves the card, names the person, and pins the API version", async () => {
    const { sent, api } = fake(() =>
      ok({
        id: "cs_test_1",
        url: "https://checkout.stripe.com/c/pay/cs_test_1",
      }),
    );
    await api.createCheckout({
      personId: ADA,
      customer: "cus_1",
      pack,
      chars: PACK_70_CHARS,
      successUrl: "https://vizmode.ai/account?billing=done",
      cancelUrl: "https://vizmode.ai/account?billing=cancelled",
    });
    const s = sent[0]!;
    assert.equal(s.url, "https://api.stripe.com/v1/checkout/sessions");
    assert.equal(s.method, "POST");
    assert.equal(s.headers["authorization"], `Bearer ${TEST_SECRET_KEY}`);
    assert.equal(s.headers["stripe-version"], "2026-11-18.endive");
    assert.equal(s.body.get("mode"), "payment");
    // Cards alone (Apple Pay and Google Pay ride on them): a bank debit
    // would leave auto top-up's charges processing for days.
    assert.deepEqual(s.body.getAll("payment_method_types[0]"), ["card"]);
    assert.equal(s.body.get("payment_method_types[1]"), null);
    assert.equal(s.body.get("line_items[0][price_data][currency]"), "usd");
    assert.equal(s.body.get("line_items[0][price_data][unit_amount]"), "1000");
    assert.equal(
      s.body.get("line_items[0][price_data][product_data][name]"),
      "70 minutes of narration",
    );
    assert.equal(s.body.has("line_items[0][price]"), false);
    assert.equal(
      s.body.get("payment_intent_data[setup_future_usage]"),
      "off_session",
    );
    assert.equal(s.body.get("payment_intent_data[metadata][personId]"), ADA);
    assert.equal(
      s.body.get("payment_intent_data[metadata][chars]"),
      String(PACK_70_CHARS),
    );
    assert.equal(s.body.get("payment_intent_data[metadata][kind]"), "checkout");
    assert.equal(s.body.get("metadata[personId]"), ADA);
    assert.equal(s.body.get("client_reference_id"), ADA);
    assert.equal(s.body.get("customer"), "cus_1");
  });

  void test("a top-up charges the saved card off session, confirmed, once per attempt", async () => {
    const { sent, api } = fake(() => ok({ id: "pi_1", status: "succeeded" }));
    const intent = await api.chargeSaved({
      personId: ADA,
      customer: "cus_1",
      paymentMethod: "pm_1",
      pack,
      chars: PACK_70_CHARS,
      attempt: 4,
    });
    assert.deepEqual(intent, { id: "pi_1", status: "succeeded" });
    const s = sent[0]!;
    assert.equal(s.url, "https://api.stripe.com/v1/payment_intents");
    assert.equal(s.headers["idempotency-key"], `vizmode-topup-${ADA}-4`);
    assert.equal(s.body.get("amount"), "1000");
    assert.equal(s.body.get("currency"), "usd");
    assert.equal(s.body.get("payment_method"), "pm_1");
    assert.equal(s.body.get("off_session"), "true");
    assert.equal(s.body.get("confirm"), "true");
    assert.equal(s.body.get("metadata[kind]"), "auto");
    assert.equal(s.body.get("metadata[attempt]"), "4");
  });

  void test("a card refused, or a bank asking for the person, is a declined StripeError", async () => {
    const { api } = fake(
      () =>
        new Response(
          JSON.stringify({
            error: {
              type: "card_error",
              code: "authentication_required",
              message: "This payment requires authentication.",
            },
          }),
          { status: 402 },
        ),
    );
    await assert.rejects(
      api.chargeSaved({
        personId: ADA,
        customer: "cus_1",
        paymentMethod: "pm_1",
        pack,
        chars: 1,
        attempt: 1,
      }),
      (err: unknown) =>
        err instanceof StripeError &&
        err.declined &&
        err.code === "authentication_required",
    );
    const down = fake(() => new Response("{}", { status: 500 }));
    await assert.rejects(
      down.api.chargeSaved({
        personId: ADA,
        customer: "cus_1",
        paymentMethod: "pm_1",
        pack,
        chars: 1,
        attempt: 1,
      }),
      (err: unknown) => err instanceof StripeError && !err.declined,
    );
  });

  void test("a refund's payment is read by GET for its person", async () => {
    const { sent, api } = fake(() =>
      ok({ id: "pi_1", metadata: { personId: ADA, chars: "100", n: 3 } }),
    );
    assert.deepEqual(await api.paymentIntentMetadata("pi_1"), {
      personId: ADA,
      chars: "100",
    });
    assert.equal(sent[0]!.method, "GET");
    assert.equal(
      sent[0]!.url,
      "https://api.stripe.com/v1/payment_intents/pi_1",
    );
  });

  void test("a customer is made once per person, by an idempotency key, with the person in its metadata", async () => {
    const { sent, api } = fake(() => ok({ id: "cus_1" }));
    await api.createCustomer({
      personId: ADA,
      email: "ada@example.com",
      name: null,
    });
    assert.equal(
      sent[0]!.headers["idempotency-key"],
      `vizmode-customer-${ADA}`,
    );
    assert.equal(sent[0]!.body.get("metadata[personId]"), ADA);
    assert.equal(sent[0]!.body.has("name"), false);
  });

  void test("a customer already deleted is no error", async () => {
    const gone = fake(
      () =>
        new Response(JSON.stringify({ error: { code: "resource_missing" } }), {
          status: 404,
        }),
    );
    await gone.api.deleteCustomer("cus_gone");
    assert.equal(gone.sent[0]!.method, "DELETE");
    assert.equal(
      gone.sent[0]!.url,
      "https://api.stripe.com/v1/customers/cus_gone",
    );
  });

  void test("a session without an https url is refused rather than followed", async () => {
    const { api } = fake(() => ok({ id: "cs_1", url: "javascript:alert(1)" }));
    await assert.rejects(
      api.createCheckout({
        personId: ADA,
        customer: "cus_1",
        pack,
        chars: 1,
        successUrl: "https://x",
        cancelUrl: "https://x",
      }),
      StripeError,
    );
  });
});
