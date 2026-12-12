/**
 * Billing, at its boundaries, with no Stripe account and no network:
 *
 * - the webhook signature, as Stripe documents the scheme, attacked:
 *   a forged or altered body, the wrong secret, a stale or future
 *   timestamp, a downgrade to `v0`, a malformed header;
 * - who may post to the webhook: Stripe's webhook addresses, in
 *   production;
 * - thin events: a notification's id and type, and the event and its
 *   object as Stripe's API answers them, read down to what minutes
 *   need, and payments that aren't this service's dropped;
 * - events applied to a person's minutes in their own SQLite: once
 *   each by id, a payment credited once whichever event says it was
 *   paid, refunds in parts, chargebacks taken and, won, given back,
 *   never another customer's, and never kept for someone who never
 *   signed in;
 * - an early fraud warning, refunding what is left unspent, once, under
 *   a random key kept in the ledger;
 * - Checkout under Managed Payments, the customer's idempotency key,
 *   and forgetting, against a fake Stripe API, and the requests the
 *   real client would send, against a fake fetch.
 *
 * The ledger is test/credits.test.ts's.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";
import {
  FakeStripe,
  PACK_70_CHARS,
  TEST_RESTRICTED_KEY,
  TEST_SECRET_KEY,
  TEST_WEBHOOK_SECRET,
  charge,
  checkoutSession,
  dispute,
  earlyFraudWarning,
  notification,
  paymentIntent,
  sign,
  thin,
} from "./stripe.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const { checkStripeSignature } =
  await import("../src/billing/stripe-signature.ts");
const { billingOf, notificationOf, objectOf, summarize, HANDLED_EVENTS } =
  await import("../src/billing/billing.ts");
const BillingOps = await import("../src/billing/billing-ops.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const { fromStripe } = await import("../src/billing/billing-routes.ts");
const { STRIPE_WEBHOOK_IPS } = await import("../src/billing/stripe-ips.ts");
const CreditsSql = await import("../src/credits/credits-sql.ts");
const CreditsOps = await import("../src/credits/credits-ops.ts");
const { DEFAULT_PRICING } = await import("../src/credits/credits.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");
const { stripeApi, StripeError, TAX_CODE } =
  await import("../src/billing/stripe.ts");

const ADA = "a".repeat(32);
const now = () => Math.floor(Date.now() / 1000);
/** The month's free minutes, in characters, which are spent first. */
const FREE = DEFAULT_PRICING.freeMinutes * 860;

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
  /** The summary of an event about this object, as the route reads it. */
  const read = (type: string, object: Record<string, unknown>) => {
    const s = summarize(thin(type, object), object);
    assert.ok(s !== null, `${type} is summarized`);
    return s;
  };
  const apply = (type: string, object: Record<string, unknown>) =>
    BillingOps.applyEvent(access, read(type, object), Date.now());
  const account = () => CreditsSql.selectAccount(sql, { personId: ADA });
  const balance = () => CreditsSql.boughtBalance(sql, { personId: ADA });
  const entries = () => CreditsSql.selectEntries(sql, { personId: ADA });
  return { sql, access, read, apply, account, balance, entries };
}

void suite("the webhook's signature", () => {
  const body = JSON.stringify(
    notification("v1.checkout.session.completed", {
      id: "cs_test_1",
      type: "checkout.session",
      url: "/v1/checkout/sessions/cs_test_1",
    }),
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
    const changed = body.replace("cs_test_1", "cs_test_2");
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

  void test("production takes a restricted key only: a full secret key leaves billing off", () => {
    const production = { ...keys, VIZMODE_ISSUER: "https://vizmode.ai" };
    assert.equal(billingOf(production), null);
    assert.equal(
      billingOf({
        ...production,
        STRIPE_SECRET_KEY: ["sk", "live", "abc"].join("_"),
      }),
      null,
    );
    assert.deepEqual(
      billingOf({ ...production, STRIPE_SECRET_KEY: TEST_RESTRICTED_KEY }),
      { secretKey: TEST_RESTRICTED_KEY, webhookSecret: TEST_WEBHOOK_SECRET },
    );
    // On this computer, a test mode secret key is enough.
    assert.ok(billingOf({ ...keys, VIZMODE_ISSUER: "http://localhost:8788" }));
  });
});

void suite("who may post to the webhook", () => {
  const from = (address: string | null) =>
    new Request("https://vizmode.ai/stripe/webhook", {
      method: "POST",
      headers: address === null ? {} : { "cf-connecting-ip": address },
    });

  void test("in production, Stripe's webhook addresses alone", () => {
    for (const address of STRIPE_WEBHOOK_IPS) {
      assert.equal(fromStripe(from(address), "https://vizmode.ai"), true);
    }
    for (const address of ["203.0.113.9", "13.112.224.240", "", null]) {
      // 13.112.224.240 is one of api.stripe.com's, not a webhook address.
      assert.equal(
        fromStripe(from(address), "https://vizmode.ai"),
        false,
        String(address),
      );
    }
  });

  void test("on this computer, any address, for stripe listen; the signature still decides", () => {
    assert.equal(fromStripe(from(null), "http://localhost:8788"), true);
    assert.equal(
      fromStripe(from("203.0.113.9"), "http://127.0.0.1:8788"),
      true,
    );
    // An http issuer that isn't loopback is not this computer.
    assert.equal(fromStripe(from(null), "http://vizmode.ai"), false);
  });

  void test("the list is Stripe's, as docs.stripe.com/ips gives it: fifteen addresses", () => {
    assert.equal(STRIPE_WEBHOOK_IPS.length, 15);
    assert.equal(new Set(STRIPE_WEBHOOK_IPS).size, 15);
    for (const address of STRIPE_WEBHOOK_IPS) {
      assert.match(address, /^(\d{1,3}\.){3}\d{1,3}$/);
    }
  });
});

void suite("thin events read down to what minutes need", () => {
  void test("a notification gives an id and a type, and nothing else is trusted", () => {
    const n = notification("v1.charge.refunded", {
      id: "ch_1",
      type: "charge",
      url: "/v1/charges/ch_1",
    });
    assert.deepEqual(notificationOf(n), {
      id: n["id"],
      type: "v1.charge.refunded",
    });
    // A snapshot event is not a thin one.
    assert.equal(
      notificationOf({ id: "evt_1", object: "event", type: "charge.refunded" }),
      null,
    );
    assert.equal(notificationOf({ object: "v2.core.event" }), null);
    assert.equal(notificationOf("evt_1"), null);
  });

  void test("each type acted on names the object it is about; others none", () => {
    assert.deepEqual(
      HANDLED_EVENTS.map((t) => [t, objectOf(t)]),
      [
        ["v1.checkout.session.completed", "checkout.session"],
        ["v1.checkout.session.expired", "checkout.session"],
        ["v1.checkout.session.async_payment_failed", "checkout.session"],
        ["v1.payment_intent.succeeded", "payment_intent"],
        ["v1.charge.refunded", "charge"],
        ["v1.charge.dispute.created", "charge.dispute"],
        ["v1.charge.dispute.closed", "charge.dispute"],
        ["v1.radar.early_fraud_warning.created", "radar.early_fraud_warning"],
      ],
    );
    for (const type of [
      "checkout.session.completed",
      "v1.payment_intent.payment_failed",
      "v1.customer.created",
      "v2.core.account.updated",
    ]) {
      assert.equal(objectOf(type), null, type);
    }
  });

  void test("a paid Checkout names its person, payment, pack and characters", () => {
    const { read } = ledger();
    const s = read(
      "v1.checkout.session.completed",
      checkoutSession({ personId: ADA }),
    );
    assert.deepEqual(s.payment, {
      intent: "pi_test1",
      cents: 1000,
      chars: PACK_70_CHARS,
      pack: "70",
      paid: true,
      promo: null,
    });
    assert.equal(s.personId, ADA);
    assert.equal(s.customer, "cus_test1");
    assert.equal(
      read(
        "v1.checkout.session.completed",
        checkoutSession({ personId: ADA, paid: false }),
      ).payment?.paid,
      false,
    );
  });

  void test("a payment counts what was charged, tax included, as refunds and chargebacks do", () => {
    const { read } = ledger();
    // $10 and 20% VAT: Managed Payments added it on top.
    const taxed = {
      ...checkoutSession({ personId: ADA }),
      amount_subtotal: 1000,
      amount_total: 1200,
    };
    assert.equal(
      read("v1.checkout.session.completed", taxed).payment?.cents,
      1200,
    );
  });

  void test("a PaymentIntent that succeeded credits; one in any other state does not", () => {
    const { read } = ledger();
    assert.equal(
      read("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }))
        .payment?.paid,
      true,
    );
    assert.equal(
      read("v1.payment_intent.succeeded", {
        ...paymentIntent({ personId: ADA }),
        status: "processing",
      }).payment?.paid,
      false,
    );
  });

  void test("a refund says what was refunded in all, and its person only if the charge does", () => {
    const { read } = ledger();
    const s = read("v1.charge.refunded", charge({ refunded: 400 }));
    assert.deepEqual(s.refund, {
      intent: "pi_test1",
      cents: 1000,
      refunded: 400,
    });
    assert.equal(s.personId, null);
    assert.equal(
      read("v1.charge.refunded", charge({ refunded: 400, personId: ADA }))
        .personId,
      ADA,
    );
  });

  void test("a dispute says its amount and whether its money is the service's again", () => {
    const { read } = ledger();
    const open = read("v1.charge.dispute.created", dispute({}));
    assert.equal(open.personId, null);
    assert.deepEqual(open.dispute, {
      intent: "pi_test1",
      cents: 1000,
      returned: false,
    });
    for (const [status, returned] of [
      ["won", true],
      ["warning_closed", true],
      ["prevented", true],
      ["lost", false],
      ["needs_response", false],
      ["warning_needs_response", false],
      ["under_review", false],
    ] as const) {
      assert.equal(
        read("v1.charge.dispute.closed", dispute({ status })).dispute?.returned,
        returned,
        status,
      );
    }
  });

  void test("an early fraud warning names its payment, and whether it can be acted on", () => {
    const { read } = ledger();
    const s = read(
      "v1.radar.early_fraud_warning.created",
      earlyFraudWarning({}),
    );
    assert.deepEqual(s.warning, { intent: "pi_test1", actionable: true });
    assert.equal(s.personId, null);
    assert.equal(
      read(
        "v1.radar.early_fraud_warning.created",
        earlyFraudWarning({ actionable: false }),
      ).warning?.actionable,
      false,
    );
    const noPayment = { ...earlyFraudWarning({}), payment_intent: null };
    assert.equal(
      summarize(
        thin("v1.radar.early_fraud_warning.created", noPayment),
        noPayment,
      ),
      null,
    );
  });

  void test("payments not this service's, events not acted on, and objects missing what they need are dropped", () => {
    const none = (type: string, object: Record<string, unknown>) =>
      assert.equal(summarize(thin(type, object), object), null, type);
    // A subscription's Checkout, or one with no pack's metadata.
    none("v1.checkout.session.completed", {
      ...checkoutSession({ personId: ADA }),
      mode: "subscription",
    });
    none("v1.checkout.session.completed", {
      ...checkoutSession({ personId: ADA }),
      metadata: {},
    });
    // An auto top-up's, from before: there is no such kind now.
    none("v1.payment_intent.succeeded", {
      ...paymentIntent({ personId: ADA }),
      metadata: {
        personId: ADA,
        kind: "auto",
        chars: "60200",
        attempt: "1",
      },
    });
    none("v1.payment_intent.succeeded", {
      ...paymentIntent({ personId: ADA }),
      metadata: { personId: ADA, kind: "checkout", chars: "999999999999" },
    });
    for (const type of [
      "v1.customer.subscription.updated",
      "v1.invoice.paid",
      "v1.charge.succeeded",
      "v1.payment_intent.payment_failed",
      "payment_intent.succeeded",
    ]) {
      none(type, paymentIntent({ personId: ADA }));
    }
    none("v1.charge.refunded", {
      ...charge({ refunded: 1 }),
      payment_intent: null,
    });
    none("v1.charge.dispute.created", { ...dispute({}), status: null });
  });
});

void suite("events applied to minutes", () => {
  void test("a Checkout paid credits its pack; the same payment's own event credits nothing more", () => {
    const { apply, balance, account } = ledger();
    assert.equal(
      apply(
        "v1.checkout.session.completed",
        checkoutSession({ personId: ADA }),
      ),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS);
    assert.equal(account()?.customerId, "cus_test1");
    assert.equal(
      apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA })),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("a redelivered event changes nothing twice", () => {
    const { access, read, balance } = ledger();
    const s = read(
      "v1.payment_intent.succeeded",
      paymentIntent({ personId: ADA }),
    );
    assert.equal(BillingOps.applyEvent(access, s, Date.now()), "applied");
    assert.equal(BillingOps.applyEvent(access, s, Date.now()), "duplicate");
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("a Checkout not yet paid credits nothing until its PaymentIntent succeeds", () => {
    const { apply, balance } = ledger();
    assert.equal(
      apply(
        "v1.checkout.session.completed",
        checkoutSession({ personId: ADA, paid: false }),
      ),
      "ignored",
    );
    assert.equal(balance(), 0);
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("a refund in parts takes back each part once, and never more than is left", () => {
    const { apply, balance, access, entries } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    // Stripe says what was refunded in all: $4 of $10, then $4 again
    // (a redelivery under a new id), then all of it.
    assert.equal(
      apply("v1.charge.refunded", charge({ refunded: 400 })),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    assert.equal(
      apply("v1.charge.refunded", charge({ refunded: 400 })),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    // Most of what is left is spent before the rest is refunded.
    CreditsOps.spend(access, [{ chars: 30_000, at: Date.now() }], Date.now());
    assert.equal(
      apply("v1.charge.refunded", charge({ refunded: 1000 })),
      "applied",
    );
    assert.equal(balance(), 0);
    const refunds = entries().filter((e) => e.kind === "refund");
    assert.deepEqual(
      refunds.map((e) => e.cents),
      [-400, -600],
    );
    assert.match(refunds[1]!.note ?? "", /spent before the refund/);
  });

  void test("a chargeback takes back what is left of its payment, once", () => {
    const { apply, balance, access, entries } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    CreditsOps.spend(access, [{ chars: 10_000, at: Date.now() }], Date.now());
    assert.equal(apply("v1.charge.dispute.created", dispute({})), "applied");
    assert.equal(balance(), 0);
    // Told again, under a new event id, it takes nothing more.
    CreditsOps.grant(access, 5, null, Date.now());
    apply("v1.charge.dispute.created", dispute({}));
    assert.equal(balance(), 5 * 860);
    const taken = entries().filter((e) => e.kind === "refund");
    assert.deepEqual(
      taken.map((e) => e.cents),
      [-1000],
    );
    assert.match(taken[0]!.note ?? "", /^disputed/);
  });

  void test("a chargeback won gives back what it took, once, and the payment counts as unrefunded again", () => {
    const { apply, balance, access, entries } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    CreditsOps.spend(access, [{ chars: 10_000, at: Date.now() }], Date.now());
    const kept = balance();
    apply("v1.charge.dispute.created", dispute({}));
    assert.equal(balance(), 0);
    assert.equal(
      apply("v1.charge.dispute.closed", dispute({ status: "won" })),
      "applied",
    );
    assert.equal(balance(), kept);
    // Told again under a new id: given back once.
    apply("v1.charge.dispute.closed", dispute({ status: "won" }));
    assert.equal(balance(), kept);
    const restored = entries().filter((e) => e.kind === "restore");
    assert.deepEqual(
      restored.map((e) => [e.chars, e.cents]),
      [[kept, 1000]],
    );
    assert.deepEqual(
      CreditsSql.refundedOf(access.context.sql, access.context, "pi_test1"),
      { cents: 0, chars: 0 },
    );
    // The history says so.
    const view = CreditsOps.view(
      access,
      {
        month: "2026-12",
        voiced: 0,
        stories: 0,
        exports: 0,
        publications: 0,
      },
      Date.now(),
    );
    assert.deepEqual(
      view.history.map((h) => [h.kind, h.cents]),
      [
        ["restored", 1000],
        ["refund", -1000],
        ["purchase", 1000],
      ],
    );
    // A refund later is of the whole payment again.
    apply("v1.charge.refunded", charge({ refunded: 1000 }));
    assert.equal(balance(), 0);
  });

  void test("a chargeback lost keeps what it took", () => {
    const { apply, balance } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    apply("v1.charge.dispute.created", dispute({}));
    assert.equal(
      apply("v1.charge.dispute.closed", dispute({ status: "lost" })),
      "applied",
    );
    assert.equal(balance(), 0);
  });

  void test("a chargeback whose opening is read after it was won takes nothing", () => {
    const { apply, balance, entries } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    // The closing is told first; then the opening, read now, says won.
    apply("v1.charge.dispute.closed", dispute({ status: "won" }));
    assert.equal(
      apply("v1.charge.dispute.created", dispute({ status: "won" })),
      "applied",
    );
    assert.equal(balance(), PACK_70_CHARS);
    assert.deepEqual(
      entries().map((e) => e.kind),
      ["purchase"],
    );
  });

  void test("a refund told before its payment is credited is kept, and taken once when the payment is", () => {
    const { access, read, apply, balance, entries } = ledger();
    // Stripe's events come in any order: the refund of $4, told twice
    // (a redelivery), and then $4 again in all, before the payment's
    // own success.
    const refunded = read("v1.charge.refunded", charge({ refunded: 400 }));
    assert.equal(
      BillingOps.applyEvent(access, refunded, Date.now()),
      "pending",
    );
    assert.equal(
      BillingOps.applyEvent(access, refunded, Date.now()),
      "duplicate",
    );
    assert.equal(
      apply("v1.charge.refunded", charge({ refunded: 400 })),
      "pending",
    );
    assert.equal(balance(), 0);
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    // Its Checkout's completion, after, credits nothing more and takes
    // nothing more.
    apply("v1.checkout.session.completed", checkoutSession({ personId: ADA }));
    assert.equal(balance(), PACK_70_CHARS - Math.round(PACK_70_CHARS * 0.4));
    assert.deepEqual(
      entries()
        .filter((e) => e.kind === "refund")
        .map((e) => e.cents),
      [-400],
    );
    // The rest refunded later is taken as ever.
    apply("v1.charge.refunded", charge({ refunded: 1000 }));
    assert.equal(balance(), 0);
  });

  void test("a chargeback told before its payment is credited is kept, and taken when the payment is", () => {
    const { apply, balance, access, entries } = ledger();
    assert.equal(apply("v1.charge.dispute.created", dispute({})), "pending");
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    assert.equal(balance(), 0);
    assert.deepEqual(
      entries()
        .filter((e) => e.kind === "refund")
        .map((e) => [e.cents, e.note]),
      [[-1000, "disputed"]],
    );
    // Told again, it takes nothing twice.
    CreditsOps.grant(access, 5, null, Date.now());
    apply("v1.charge.dispute.created", dispute({}));
    assert.equal(balance(), 5 * 860);
  });

  void test("a chargeback won before its payment is credited never takes anything", () => {
    const { apply, balance } = ledger();
    assert.equal(apply("v1.charge.dispute.created", dispute({})), "pending");
    apply("v1.charge.dispute.closed", dispute({ status: "won" }));
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("an event naming another customer than the person's changes nothing, and is kept", () => {
    const { access, read, apply, balance } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    const theirs = read(
      "v1.payment_intent.succeeded",
      paymentIntent({
        personId: ADA,
        id: "pi_theirs",
        customer: "cus_someone_else",
      }),
    );
    assert.equal(
      BillingOps.applyEvent(access, theirs, Date.now()),
      "another customer",
    );
    assert.equal(
      BillingOps.applyEvent(access, theirs, Date.now()),
      "duplicate",
    );
    assert.equal(balance(), PACK_70_CHARS);
  });

  void test("an event for someone who never signed in is not kept", () => {
    const { access, read, sql } = ledger(false);
    const s = read(
      "v1.payment_intent.succeeded",
      paymentIntent({ personId: ADA }),
    );
    assert.equal(
      BillingOps.applyEvent(access, s, Date.now()),
      "unknown person",
    );
    assert.equal(BillingSql.hasEvent(sql, { personId: ADA }, s.id), false);
  });
});

void suite("an early fraud warning", () => {
  /** A ledger with the 70-minute pack bought for $10, and a fake Stripe. */
  function warned() {
    const l = ledger();
    l.apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
    const api = new FakeStripe();
    let n = 0;
    const key = () => `refund-key-${++n}`;
    let t = Date.now();
    const clock = () => t;
    const later = (ms: number) => (t += ms);
    const warning = l.read(
      "v1.radar.early_fraud_warning.created",
      earlyFraudWarning({}),
    );
    const act = (s = warning) =>
      BillingOps.earlyFraudWarning(l.access, api, s, key, clock);
    return { ...l, api, warning, act, later };
  }

  void test("refunds the share of the payment left unspent, taking its minutes back first", async () => {
    const { access, act, api, balance, entries } = warned();
    // A quarter of the pack spent.
    CreditsOps.spend(
      access,
      [{ chars: FREE + PACK_70_CHARS / 4, at: Date.now() }],
      Date.now(),
    );
    assert.equal(await act(), "applied");
    assert.deepEqual(api.refunds, [
      { intent: "pi_test1", cents: 750, idempotencyKey: "refund-key-1" },
    ]);
    assert.equal(balance(), 0);
    const taken = entries().filter((e) => e.kind === "refund");
    assert.deepEqual(
      taken.map((e) => [e.cents, e.note]),
      [[-750, "early fraud warning"]],
    );
    const plan = CreditsSql.selectFraudRefund(
      access.context.sql,
      access.context,
      "pi_test1",
    );
    assert.equal(plan?.refundId, "re_test1");
    assert.notEqual(plan?.doneAt, null);
  });

  void test("told again, it is the same: no second refund, nothing more taken", async () => {
    const { act, api, read, balance } = warned();
    await act();
    assert.equal(await act(), "duplicate");
    // A second delivery under another event id: the plan is done.
    const again = read(
      "v1.radar.early_fraud_warning.created",
      earlyFraudWarning({}),
    );
    assert.equal(await act(again), "applied");
    assert.equal(api.refunds.length, 1);
    assert.equal(balance(), 0);
  });

  void test("its refund's own event, after, takes nothing more", async () => {
    const { act, apply, balance, access, entries } = warned();
    CreditsOps.grant(access, 5, null, Date.now());
    await act();
    assert.equal(balance(), 5 * 860);
    apply("v1.charge.refunded", charge({ refunded: 1000 }));
    assert.equal(balance(), 5 * 860);
    assert.equal(entries().filter((e) => e.kind === "refund").length, 1);
  });

  void test("with nothing left unspent, nothing is refunded and Stripe isn't asked", async () => {
    const { access, act, api } = warned();
    CreditsOps.spend(
      access,
      [{ chars: FREE + PACK_70_CHARS, at: Date.now() }],
      Date.now(),
    );
    assert.equal(await act(), "applied");
    assert.deepEqual(api.refunds, []);
  });

  void test("Stripe unreachable: the minutes stay taken, and the retry asks under the same key", async () => {
    const { act, api, balance } = warned();
    api.refundOutcomes = ["unreachable"];
    await assert.rejects(act(), StripeError);
    assert.equal(balance(), 0);
    assert.equal(await act(), "applied");
    assert.deepEqual(
      api.refunds.map((r) => [r.cents, r.idempotencyKey]),
      [
        [1000, "refund-key-1"],
        [1000, "refund-key-1"],
      ],
    );
  });

  void test("a retry later than Stripe remembers keys looks for the refund first, and makes none if it was made", async () => {
    const { act, api, later } = warned();
    api.refundOutcomes = ["unreachable"];
    await assert.rejects(act());
    later(BillingOps.FRAUD_REFUND_LOOKUP_MS);
    api.found = "re_made_then";
    assert.equal(await act(), "applied");
    assert.deepEqual(api.lookups, [["pi_test1", "refund-key-1"]]);
    assert.equal(api.refunds.length, 1);
  });

  void test("refused by Stripe (refunded or disputed meanwhile), it is done, and that event settles the rest", async () => {
    const { act, api, access } = warned();
    api.refundOutcomes = ["refused"];
    assert.equal(await act(), "applied");
    const plan = CreditsSql.selectFraudRefund(
      access.context.sql,
      access.context,
      "pi_test1",
    );
    assert.equal(plan?.refundId, null);
    assert.notEqual(plan?.doneAt, null);
  });

  void test("on a payment not yet credited, it waits to be told again", async () => {
    const l = ledger();
    const api = new FakeStripe();
    const s = l.read(
      "v1.radar.early_fraud_warning.created",
      earlyFraudWarning({}),
    );
    assert.equal(
      await BillingOps.earlyFraudWarning(l.access, api, s, () => "k", Date.now),
      "pending",
    );
    assert.equal(BillingSql.hasEvent(l.sql, { personId: ADA }, s.id), false);
    assert.deepEqual(api.refunds, []);
  });
});

void suite("buying and forgetting", () => {
  const returns = BillingOps.returnsOf("https://vizmode.ai");

  void test("a first purchase makes the person's customer under a random key, keeps it, and opens Checkout for the pack", async () => {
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
    assert.match(api.customers[0]!.idempotencyKey, /^[0-9a-f-]{36}$/);
    assert.equal(api.customers[0]!.idempotencyKey.includes(ADA), false);
    assert.equal(account()?.customerId, `cus_for_${ADA.slice(0, 8)}`);
    assert.equal(account()?.customerKey, null);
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

  void test("a customer whose answer was lost is asked for again under the same key", async () => {
    const { access, account } = ledger();
    const api = new FakeStripe();
    const made = api.createCustomer.bind(api);
    let lost = true;
    api.createCustomer = async (p) => {
      const out = await made(p);
      if (lost) {
        lost = false;
        throw new StripeError(503, "Stripe could not be reached", null);
      }
      return out;
    };
    assert.equal(
      (await BillingOps.checkout(access, api, "70", returns, Date.now)).ok,
      false,
    );
    assert.equal(account()?.customerId, null);
    assert.equal(
      (await BillingOps.checkout(access, api, "70", returns, Date.now)).ok,
      true,
    );
    assert.equal(
      api.customers[0]!.idempotencyKey,
      api.customers[1]!.idempotencyKey,
    );
  });

  void test("a key Stripe refuses is dropped, so the next try makes a new one", async () => {
    const { access, account } = ledger();
    const api = new FakeStripe();
    api.createCustomer = (p) => {
      api.customers.push(p);
      return Promise.reject(
        new StripeError(
          400,
          "Keys for idempotent requests can only be used with the same parameters they were first used with.",
          null,
          "idempotency_error",
        ),
      );
    };
    await BillingOps.checkout(access, api, "70", returns, Date.now);
    assert.equal(account()?.customerKey, null);
    await BillingOps.checkout(access, api, "70", returns, Date.now);
    assert.notEqual(
      api.customers[0]!.idempotencyKey,
      api.customers[1]!.idempotencyKey,
    );
  });

  void test("an account deleted and made again never asks under the deleted customer's key", async () => {
    const { access } = ledger();
    const api = new FakeStripe();
    await BillingOps.checkout(access, api, "70", returns, Date.now);
    await BillingOps.forget(access, api, Date.now);
    await BillingOps.checkout(access, api, "70", returns, Date.now);
    assert.equal(api.customers.length, 2);
    assert.notEqual(
      api.customers[0]!.idempotencyKey,
      api.customers[1]!.idempotencyKey,
    );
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

  void test("forgetting deletes the customer, then the link, its key, and the events; the minutes stay", async () => {
    const { access, read, account, balance, sql } = ledger();
    const s = read(
      "v1.payment_intent.succeeded",
      paymentIntent({ personId: ADA }),
    );
    BillingOps.applyEvent(access, s, Date.now());
    const api = new FakeStripe();
    assert.deepEqual(await BillingOps.forget(access, api, Date.now), {
      customer: true,
    });
    assert.deepEqual(api.deleted, ["cus_test1"]);
    assert.equal(account()?.customerId, null);
    assert.equal(account()?.customerKey, null);
    assert.equal(BillingSql.hasEvent(sql, { personId: ADA }, s.id), false);
    assert.equal(balance(), PACK_70_CHARS);
    assert.deepEqual(await BillingOps.forget(access, api, Date.now), {
      customer: false,
    });
  });

  void test("forgetting a customer while billing is off refuses, and keeps everything", async () => {
    const { access, apply, account } = ledger();
    apply("v1.payment_intent.succeeded", paymentIntent({ personId: ADA }));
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

  void test("a pack's Checkout is sold under Managed Payments, priced and taxed by the session, names the person, and pins the API version", async () => {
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
    // docs.stripe.com/payments/managed-payments/set-up: the parameter
    // that enables it, and an eligible tax code on the product.
    assert.equal(s.body.get("managed_payments[enabled]"), "true");
    assert.equal(TAX_CODE, "txcd_10105001");
    assert.equal(
      s.body.get("line_items[0][price_data][product_data][tax_code]"),
      "txcd_10105001",
    );
    assert.equal(
      s.body.get("line_items[0][price_data][tax_behavior]"),
      "exclusive",
    );
    // What Managed Payments controls, or doesn't support, is never
    // sent (.../managed-payments/update-checkout); payment_method_types
    // also 400s at this API version.
    const keys = [...s.body.keys()];
    for (const banned of [
      "payment_method_types",
      "allowed_payment_method_types",
      "excluded_payment_method_types",
      "payment_method_configuration",
      "adaptive_pricing",
      "automatic_tax",
      "tax_id_collection",
      "customer_update",
      "shipping_address_collection",
      "custom_text[submit]",
      "invoice_creation",
      "payment_intent_data[setup_future_usage]",
      "payment_intent_data[statement_descriptor",
      "payment_intent_data[receipt_email]",
    ]) {
      assert.equal(
        keys.some((k) => k.startsWith(banned)),
        false,
        banned,
      );
    }
    assert.equal(s.body.get("line_items[0][price_data][currency]"), "usd");
    assert.equal(s.body.get("line_items[0][price_data][unit_amount]"), "1000");
    assert.equal(
      s.body.get("line_items[0][price_data][product_data][name]"),
      "70 minutes of narration",
    );
    assert.equal(s.body.has("line_items[0][price]"), false);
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

  void test("a customer is made under the key it is given, with the person in its metadata", async () => {
    const { sent, api } = fake(() => ok({ id: "cus_1" }));
    const key = crypto.randomUUID();
    await api.createCustomer({
      personId: ADA,
      email: "ada@example.com",
      name: null,
      idempotencyKey: key,
    });
    assert.equal(sent[0]!.headers["idempotency-key"], key);
    assert.equal(sent[0]!.body.get("metadata[personId]"), ADA);
    assert.equal(sent[0]!.body.has("name"), false);
  });

  void test("a thin event is read back from the v2 API, and its object from v1", async () => {
    const { sent, api } = fake((s) =>
      s.url.includes("/v2/")
        ? ok({
            id: "evt_test_65abc",
            object: "v2.core.event",
            type: "v1.charge.refunded",
            created: "2026-12-12T10:00:00.000Z",
            related_object: {
              id: "ch_1",
              type: "charge",
              url: "/v1/charges/ch_1",
            },
          })
        : ok({ id: "ch_1", object: "charge", amount: 1000 }),
    );
    assert.deepEqual(await api.event("evt_test_65abc"), {
      id: "evt_test_65abc",
      type: "v1.charge.refunded",
      created: Date.UTC(2026, 11, 12, 10) / 1000,
      related: "ch_1",
    });
    assert.equal(sent[0]!.method, "GET");
    assert.equal(
      sent[0]!.url,
      "https://api.stripe.com/v2/core/events/evt_test_65abc",
    );
    assert.equal(sent[0]!.headers["stripe-version"], "2026-11-18.endive");
    assert.equal((await api.object("charge", "ch_1"))["amount"], 1000);
    assert.equal(sent[1]!.url, "https://api.stripe.com/v1/charges/ch_1");
    for (const [kind, url] of [
      ["checkout.session", "/v1/checkout/sessions/x_1"],
      ["payment_intent", "/v1/payment_intents/x_1"],
      ["charge.dispute", "/v1/disputes/x_1"],
      ["radar.early_fraud_warning", "/v1/radar/early_fraud_warnings/x_1"],
    ] as const) {
      const one = fake(() => ok({ id: "x_1", object: "other" }));
      // The object must be what the event's type says it is about.
      await assert.rejects(one.api.object(kind, "x_1"), StripeError);
      assert.equal(one.sent[0]!.url, `https://api.stripe.com${url}`);
    }
  });

  void test("an id that isn't one is never put in a path", async () => {
    const { sent, api } = fake(() => ok({}));
    for (const bad of ["../v1/customers", "evt_1/expire", "a b", ""]) {
      await assert.rejects(api.event(bad), StripeError, bad);
      await assert.rejects(api.object("charge", bad), StripeError, bad);
    }
    assert.equal(sent.length, 0);
  });

  void test("a refund is asked once per key, with the key in its metadata to find it by later", async () => {
    const { sent, api } = fake((s) =>
      s.method === "POST"
        ? ok({ id: "re_1", object: "refund" })
        : ok({
            object: "list",
            data: [
              { id: "re_other", metadata: {} },
              { id: "re_1", metadata: { vizmodeRefund: "k-1" } },
            ],
          }),
    );
    assert.deepEqual(
      await api.createRefund({
        intent: "pi_1",
        cents: 750,
        idempotencyKey: "k-1",
      }),
      { id: "re_1" },
    );
    const s = sent[0]!;
    assert.equal(s.url, "https://api.stripe.com/v1/refunds");
    assert.equal(s.headers["idempotency-key"], "k-1");
    assert.equal(s.body.get("payment_intent"), "pi_1");
    assert.equal(s.body.get("amount"), "750");
    assert.equal(s.body.get("reason"), "fraudulent");
    assert.equal(s.body.get("metadata[vizmodeRefund]"), "k-1");
    assert.equal(await api.findRefund("pi_1", "k-1"), "re_1");
    assert.equal(await api.findRefund("pi_1", "k-2"), null);
    assert.equal(
      sent[1]!.url,
      "https://api.stripe.com/v1/refunds?payment_intent=pi_1&limit=100",
    );
    assert.equal(sent[1]!.method, "GET");
    assert.equal(sent[1]!.headers["idempotency-key"], undefined);
  });

  void test("Stripe's refusals are told apart from its failures", async () => {
    const refused = fake(
      () =>
        new Response(
          JSON.stringify({
            error: {
              type: "invalid_request_error",
              code: "charge_already_refunded",
            },
          }),
          { status: 400 },
        ),
    );
    await assert.rejects(
      refused.api.createRefund({
        intent: "pi_1",
        cents: 1,
        idempotencyKey: "k",
      }),
      (err: unknown) =>
        err instanceof StripeError &&
        err.refused &&
        err.code === "charge_already_refunded",
    );
    for (const status of [429, 500, 503]) {
      const down = fake(() => new Response("{}", { status }));
      await assert.rejects(
        down.api.createRefund({
          intent: "pi_1",
          cents: 1,
          idempotencyKey: "k",
        }),
        (err: unknown) => err instanceof StripeError && !err.refused,
        String(status),
      );
    }
  });

  void test("a payment's metadata is read by GET for its person", async () => {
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

  void test("nothing the client sends charges anyone off session", () => {
    const { api } = fake(() => ok({}));
    assert.equal("chargeSaved" in api, false);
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
