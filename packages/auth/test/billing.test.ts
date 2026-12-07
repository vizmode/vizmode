/**
 * Billing, at its boundaries, with no Stripe account and no network:
 *
 * - the webhook signature, as Stripe documents the scheme, attacked:
 *   a forged or altered body, the wrong secret, a stale or future
 *   timestamp, a downgrade to `v0`, a malformed header;
 * - events read down to what a plan needs, in the current API's shapes
 *   and the older invoice shape;
 * - events applied to a plan in the person's own SQLite: once each by
 *   id, whatever order they come in, never reviving an ended
 *   subscription, never taking another customer's, and never kept for
 *   someone who never signed in; past due and cancelled fall back to
 *   free;
 * - Checkout, the portal and forgetting, against a fake Stripe API, and
 *   the requests the real client would send, against a fake fetch.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";
import {
  FakeStripe,
  TEST_PRICE,
  TEST_SECRET_KEY,
  TEST_WEBHOOK_SECRET,
  checkoutSession,
  event,
  invoice,
  sign,
  subscription,
} from "./stripe.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const { checkStripeSignature } =
  await import("../src/billing/stripe-signature.ts");
const { billingOf, summarize } = await import("../src/billing/billing.ts");
const BillingOps = await import("../src/billing/billing-ops.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const PlanSql = await import("../src/plan/plan-sql.ts");
const { tierOf } = await import("../src/plan/plan.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");
const { stripeApi, StripeError } = await import("../src/billing/stripe.ts");

const ADA = "a".repeat(32);
const now = () => Math.floor(Date.now() / 1000);

function ledger(signedIn = true) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...PlanSql.migrations,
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
  const access = { context: { sql, personId: ADA, person } };
  const apply = (e: Record<string, unknown>) => {
    const s = summarize(e);
    assert.ok(s !== null, `${String(e["type"])} is summarized`);
    return BillingOps.applyEvent(access, s, Date.now());
  };
  const plan = () => PlanSql.select(sql, { personId: ADA });
  return { sql, access, apply, plan };
}

void suite("the webhook's signature", () => {
  const body = JSON.stringify(
    event("invoice.paid", invoice({ personId: ADA })),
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
  const all = {
    STRIPE_SECRET_KEY: TEST_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: TEST_WEBHOOK_SECRET,
    STRIPE_PRICE_MONTHLY: TEST_PRICE,
  };

  void test("is on only with the secret key, the webhook secret and the monthly price", () => {
    assert.notEqual(billingOf(all), null);
    for (const missing of Object.keys(all)) {
      assert.equal(billingOf({ ...all, [missing]: "" }), null, missing);
      assert.equal(
        billingOf({ ...all, [missing]: undefined as unknown as string }),
        null,
      );
    }
  });

  void test("keys in the wrong shape leave it off", () => {
    assert.equal(
      billingOf({ ...all, STRIPE_SECRET_KEY: "pk_test_publishable" }),
      null,
    );
    assert.equal(billingOf({ ...all, STRIPE_WEBHOOK_SECRET: "secret" }), null);
    assert.equal(billingOf({ ...all, STRIPE_PRICE_MONTHLY: "prod_123" }), null);
    // A restricted key is a secret key too.
    assert.notEqual(
      billingOf({ ...all, STRIPE_SECRET_KEY: "rk_live_abc" }),
      null,
    );
  });

  void test("a yearly price is offered only when it is one", () => {
    assert.equal(billingOf(all)!.prices.year, null);
    assert.equal(
      billingOf({ ...all, STRIPE_PRICE_YEARLY: "price_year1" })!.prices.year,
      "price_year1",
    );
  });
});

void suite("events read down to what a plan needs", () => {
  void test("a subscription's status, price, period and whom it is for", () => {
    const s = summarize(
      event(
        "customer.subscription.updated",
        subscription({
          personId: ADA,
          status: "past_due",
          cancelAtPeriodEnd: true,
        }),
      ),
    )!;
    assert.equal(s.personId, ADA);
    assert.equal(s.customer, "cus_test1");
    assert.deepEqual(s.subscription, {
      id: "sub_test1",
      status: "past_due",
      priceId: TEST_PRICE,
      currentPeriodEnd: 1_800_000_000,
      cancelAtPeriodEnd: true,
    });
  });

  void test("a checkout names its person by client_reference_id; a payment-mode one is not ours", () => {
    const s = summarize(
      event("checkout.session.completed", checkoutSession({ personId: ADA })),
    )!;
    assert.equal(s.personId, ADA);
    assert.equal(s.subscriptionId, "sub_test1");
    assert.equal(
      summarize(
        event("checkout.session.completed", {
          ...checkoutSession({ personId: ADA }),
          mode: "payment",
        }),
      ),
      null,
    );
  });

  void test("an invoice's subscription, under parent now and at the top in older versions", () => {
    const s = summarize(
      event("invoice.payment_failed", invoice({ personId: ADA })),
    )!;
    assert.equal(s.personId, ADA);
    assert.equal(s.subscriptionId, "sub_test1");
    const older = summarize(
      event("invoice.paid", {
        id: "in_old",
        customer: "cus_test1",
        subscription: "sub_old",
        subscription_details: { metadata: { personId: ADA } },
      }),
    )!;
    assert.equal(older.personId, ADA);
    assert.equal(older.subscriptionId, "sub_old");
  });

  void test("events not acted on, and ones missing what they need, are dropped", () => {
    assert.equal(summarize(event("charge.succeeded", { id: "ch_1" })), null);
    assert.equal(summarize({ type: "invoice.paid" }), null);
    assert.equal(summarize(null), null);
    assert.equal(
      summarize(event("customer.subscription.updated", { id: "sub_1" })),
      null,
    );
  });
});

void suite("events applied to a plan", () => {
  void test("a checkout and its subscription make the paid plan, linking the customer", () => {
    const l = ledger();
    assert.equal(tierOf(l.plan()), "free");
    assert.equal(
      l.apply(
        event("checkout.session.completed", checkoutSession({ personId: ADA })),
      ),
      "applied",
    );
    assert.equal(tierOf(l.plan()), "free");
    assert.equal(
      l.apply(
        event(
          "customer.subscription.created",
          subscription({ personId: ADA, status: "active" }),
        ),
      ),
      "applied",
    );
    assert.equal(tierOf(l.plan()), "paid");
    assert.equal(l.plan()!.customerId, "cus_test1");
    assert.equal(l.plan()!.subscriptionId, "sub_test1");
    assert.equal(l.plan()!.currentPeriodEnd, 1_800_000_000);
  });

  void test("a redelivered event changes nothing twice", () => {
    const l = ledger();
    const created = event(
      "customer.subscription.created",
      subscription({ personId: ADA, status: "active" }),
    );
    assert.equal(l.apply(created), "applied");
    const failed = event("invoice.payment_failed", invoice({ personId: ADA }));
    assert.equal(l.apply(failed), "applied");
    const at = l.plan()!.paymentFailedAt;
    assert.notEqual(at, null);
    assert.equal(
      l.apply(event("invoice.paid", invoice({ personId: ADA }))),
      "applied",
    );
    assert.equal(l.plan()!.paymentFailedAt, null);
    // The failure delivered again is a duplicate, and does not mark it.
    assert.equal(l.apply(failed), "duplicate");
    assert.equal(l.plan()!.paymentFailedAt, null);
    assert.equal(l.apply(created), "duplicate");
  });

  void test("past due, unpaid and incomplete fall back to free; active again is paid", () => {
    const l = ledger();
    let t = 1_000;
    const step = (status: string) =>
      l.apply(
        event(
          "customer.subscription.updated",
          subscription({ personId: ADA, status }),
          ++t,
        ),
      );
    step("active");
    assert.equal(tierOf(l.plan()), "paid");
    for (const status of ["past_due", "unpaid", "incomplete", "paused"]) {
      step(status);
      assert.equal(tierOf(l.plan()), "free", status);
    }
    step("trialing");
    assert.equal(tierOf(l.plan()), "paid");
  });

  void test("an update delivered after the subscription's deletion never revives it", () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "active" }),
        100,
      ),
    );
    l.apply(
      event(
        "customer.subscription.deleted",
        subscription({ personId: ADA, status: "canceled" }),
        200,
      ),
    );
    assert.equal(tierOf(l.plan()), "free");
    // An update made before the deletion, delivered after it, and even
    // one dated the same second.
    assert.equal(
      l.apply(
        event(
          "customer.subscription.updated",
          subscription({ personId: ADA, status: "active" }),
          150,
        ),
      ),
      "stale",
    );
    assert.equal(
      l.apply(
        event(
          "customer.subscription.updated",
          subscription({ personId: ADA, status: "active" }),
          200,
        ),
      ),
      "stale",
    );
    assert.equal(l.plan()!.status, "canceled");
    assert.equal(tierOf(l.plan()), "free");
  });

  void test("an older snapshot delivered after a newer one changes nothing", () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.updated",
        subscription({ personId: ADA, status: "past_due" }),
        300,
      ),
    );
    assert.equal(
      l.apply(
        event(
          "customer.subscription.updated",
          subscription({ personId: ADA, status: "active" }),
          250,
        ),
      ),
      "stale",
    );
    assert.equal(l.plan()!.status, "past_due");
  });

  void test("a new subscription after a cancelled one is the plan; an old one ending does not end it", () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.deleted",
        subscription({ personId: ADA, status: "canceled" }),
        100,
      ),
    );
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ id: "sub_test2", personId: ADA, status: "active" }),
        200,
      ),
    );
    assert.equal(tierOf(l.plan()), "paid");
    assert.equal(
      l.apply(
        event(
          "customer.subscription.deleted",
          subscription({ personId: ADA, status: "canceled" }),
          300,
        ),
      ),
      "stale",
    );
    assert.equal(l.plan()!.subscriptionId, "sub_test2");
    assert.equal(tierOf(l.plan()), "paid");
  });

  void test("an event naming another customer than the person's changes nothing, and is kept", () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "past_due" }),
      ),
    );
    const intruding = event(
      "customer.subscription.updated",
      subscription({
        personId: ADA,
        customer: "cus_someone_else",
        status: "active",
      }),
    );
    assert.equal(l.apply(intruding), "another customer");
    assert.equal(tierOf(l.plan()), "free");
    assert.equal(l.plan()!.customerId, "cus_test1");
    assert.equal(l.apply(intruding), "duplicate");
  });

  void test("an event for someone who never signed in is not kept", () => {
    const l = ledger(false);
    assert.equal(
      l.apply(
        event(
          "customer.subscription.created",
          subscription({ personId: ADA, status: "active" }),
        ),
      ),
      "unknown person",
    );
    assert.equal(l.plan(), undefined);
  });

  void test("invoices mark a failed payment only for the person's own subscription", () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "active" }),
      ),
    );
    l.apply(
      event(
        "invoice.payment_failed",
        invoice({ personId: ADA, subscription: "sub_other" }),
      ),
    );
    assert.equal(l.plan()!.paymentFailedAt, null);
    // An invoice never changes the plan's status: the subscription's do.
    assert.equal(tierOf(l.plan()), "paid");
  });

  void test("the maintainer's grant is the paid plan whatever billing says, until it ends", () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "canceled" }),
      ),
    );
    BillingOps.grant(l.access, "paid", "a teacher, comped", Date.now());
    assert.equal(tierOf(l.plan()), "paid");
    BillingOps.grant(l.access, null, null, Date.now());
    assert.equal(tierOf(l.plan()), "free");
  });
});

void suite("checkout, the portal and forgetting", () => {
  const config = {
    secretKey: TEST_SECRET_KEY,
    webhookSecret: TEST_WEBHOOK_SECRET,
    prices: { month: TEST_PRICE, year: null },
  };
  const returns = BillingOps.returnsOf("https://vizmode.ai");

  void test("a first checkout makes the person's customer, keeps it, and opens Stripe's page", async () => {
    const l = ledger();
    const stripe = new FakeStripe();
    const link = await BillingOps.checkout(
      l.access,
      stripe,
      config,
      "month",
      returns,
      Date.now,
    );
    assert.deepEqual(link, {
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_test_made",
    });
    assert.deepEqual(stripe.customers, [
      { personId: ADA, email: "ada@example.com", name: "Ada" },
    ]);
    assert.equal(stripe.checkouts[0]!.customer, l.plan()!.customerId);
    assert.equal(stripe.checkouts[0]!.price, TEST_PRICE);
    assert.equal(
      stripe.checkouts[0]!.successUrl,
      "https://vizmode.ai/account?billing=done",
    );
    // A second reuses the customer.
    await BillingOps.checkout(
      l.access,
      stripe,
      config,
      "month",
      returns,
      Date.now,
    );
    assert.equal(stripe.customers.length, 1);
    assert.equal(stripe.checkouts.length, 2);
  });

  void test("no checkout while paid, none yearly while no yearly price, none for no one", async () => {
    const stripe = new FakeStripe();
    const paid = ledger();
    paid.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "active" }),
      ),
    );
    const already = await BillingOps.checkout(
      paid.access,
      stripe,
      config,
      "month",
      returns,
      Date.now,
    );
    assert.equal(already.ok, false);
    const yearly = await BillingOps.checkout(
      ledger().access,
      stripe,
      config,
      "year",
      returns,
      Date.now,
    );
    assert.equal(yearly.ok, false);
    const nobody = await BillingOps.checkout(
      ledger(false).access,
      stripe,
      config,
      "month",
      returns,
      Date.now,
    );
    assert.equal(nobody.ok, false);
    assert.equal(stripe.checkouts.length, 0);
  });

  void test("the portal opens for a customer, back to the account page, and for no one else", async () => {
    const stripe = new FakeStripe();
    const l = ledger();
    assert.equal(
      (await BillingOps.portal(l.access, stripe, returns)).ok,
      false,
    );
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "active" }),
      ),
    );
    assert.deepEqual(await BillingOps.portal(l.access, stripe, returns), {
      ok: true,
      url: "https://billing.stripe.com/p/session/test_made",
    });
    assert.deepEqual(stripe.portals, [
      { customer: "cus_test1", returnUrl: "https://vizmode.ai/account" },
    ]);
  });

  void test("forgetting deletes the customer, which cancels the subscription, then the link and the events", async () => {
    const stripe = new FakeStripe();
    const l = ledger();
    const created = event(
      "customer.subscription.created",
      subscription({ personId: ADA, status: "active" }),
    );
    l.apply(created);
    assert.deepEqual(await BillingOps.forget(l.access, stripe, Date.now), {
      customer: true,
    });
    assert.deepEqual(stripe.deleted, ["cus_test1"]);
    assert.equal(l.plan()!.customerId, null);
    assert.equal(tierOf(l.plan()), "free");
    assert.equal(
      BillingSql.hasEvent(l.sql, { personId: ADA }, String(created["id"])),
      false,
    );
    // The subscription's last event, arriving after, links nothing again.
    l.apply(
      event(
        "customer.subscription.deleted",
        subscription({ personId: ADA, status: "canceled" }),
      ),
    );
    assert.equal(l.plan()!.customerId, null);
  });

  void test("forgetting a customer while billing is off refuses, and keeps everything", async () => {
    const l = ledger();
    l.apply(
      event(
        "customer.subscription.created",
        subscription({ personId: ADA, status: "active" }),
      ),
    );
    await assert.rejects(
      BillingOps.forget(l.access, null, Date.now),
      /billing is off/,
    );
    assert.equal(l.plan()!.customerId, "cus_test1");
    // Someone with no customer is forgotten with billing off.
    assert.deepEqual(await BillingOps.forget(ledger().access, null, Date.now), {
      customer: false,
    });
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

  void test("a subscription checkout names the person three ways, and pins the API version", async () => {
    const { sent, api } = fake(() =>
      ok({
        id: "cs_test_1",
        url: "https://checkout.stripe.com/c/pay/cs_test_1",
      }),
    );
    await api.createCheckout({
      personId: ADA,
      customer: "cus_1",
      price: TEST_PRICE,
      successUrl: "https://vizmode.ai/account?billing=done",
      cancelUrl: "https://vizmode.ai/account?billing=cancelled",
    });
    const s = sent[0]!;
    assert.equal(s.url, "https://api.stripe.com/v1/checkout/sessions");
    assert.equal(s.method, "POST");
    assert.equal(s.headers["authorization"], `Bearer ${TEST_SECRET_KEY}`);
    assert.equal(s.headers["stripe-version"], "2026-11-18.endive");
    assert.equal(s.body.get("mode"), "subscription");
    assert.equal(s.body.get("line_items[0][price]"), TEST_PRICE);
    assert.equal(s.body.get("line_items[0][quantity]"), "1");
    assert.equal(s.body.get("client_reference_id"), ADA);
    assert.equal(s.body.get("metadata[personId]"), ADA);
    assert.equal(s.body.get("subscription_data[metadata][personId]"), ADA);
    assert.equal(s.body.get("customer"), "cus_1");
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
    assert.equal(sent[0]!.body.get("email"), "ada@example.com");
    assert.equal(sent[0]!.body.has("name"), false);
  });

  void test("Stripe's refusal is a StripeError; a customer already deleted is no error", async () => {
    const { api } = fake(
      () =>
        new Response(
          JSON.stringify({
            error: { message: "No such price", code: "resource_missing" },
          }),
          {
            status: 400,
          },
        ),
    );
    await assert.rejects(
      api.createCheckout({
        personId: ADA,
        customer: "cus_1",
        price: "price_gone",
        successUrl: "https://x",
        cancelUrl: "https://x",
      }),
      (err: unknown) => err instanceof StripeError && err.status === 400,
    );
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
    const { api } = fake(() => ok({ id: "bps_1", url: "javascript:alert(1)" }));
    await assert.rejects(
      api.createPortal("cus_1", "https://vizmode.ai/account"),
      StripeError,
    );
  });
});
