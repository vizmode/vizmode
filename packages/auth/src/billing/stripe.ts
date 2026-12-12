/**
 * The few calls this service makes to Stripe's API, by plain `fetch`
 * with form-encoded bodies, as Stripe's API takes them, and no Stripe
 * library. Card details never pass through here: Checkout is Stripe's
 * own page, and nothing is ever charged without the person there.
 *
 * Every pack is sold under Stripe's Managed Payments: Stripe, through
 * Link, is the merchant of record, and calculates, collects and remits
 * the sales tax and VAT (notebooks/costs.md, 2026-12-12). Nothing is
 * made in Stripe ahead of time: no product, no price. Each Checkout
 * Session states its pack's amount, name and tax code itself
 * (`price_data`).
 *
 * The secret key is read only by this Worker, from its secret
 * STRIPE_SECRET_KEY, and sent only to api.stripe.com.
 */

import type { Pack } from "../credits/credits.ts";

/** The API version every request pins, so a response's shape is known. */
export const STRIPE_API_VERSION = "2026-11-18.endive";

const API = "https://api.stripe.com";

/** Stripe's refusal, with its HTTP status and its error code. */
export class StripeError extends Error {
  readonly status: number;
  /** `resource_missing`, `charge_already_refunded`, …. */
  readonly code: string | null;
  /** Stripe's type of it: `invalid_request_error`, `idempotency_error`, …. */
  readonly type: string | null;

  constructor(
    status: number,
    message: string,
    code: string | null,
    type: string | null = null,
  ) {
    super(message);
    this.name = "StripeError";
    this.status = status;
    this.code = code;
    this.type = type;
  }

  /**
   * Whether Stripe refused the request itself, for good (a 4xx other
   * than a rate limit), as opposed to Stripe or the network failing,
   * which a retry may mend.
   */
  get refused(): boolean {
    return this.status >= 400 && this.status < 500 && this.status !== 429;
  }
}

/** What making a person's customer sends. */
export interface CustomerParams {
  readonly personId: string;
  readonly email: string;
  readonly name: string | null;
  /**
   * The request's idempotency key: random, made for this attempt and
   * kept in the person's ledger until a customer is linked, so a retry
   * of a lost answer is the same customer; never a personal identifier
   * (Stripe's API reference, "Idempotent requests").
   */
  readonly idempotencyKey: string;
}

/** What a pack's Checkout Session sends. */
export interface CheckoutParams {
  readonly personId: string;
  readonly customer: string;
  readonly pack: Pack;
  /** The characters the pack adds, as the ledger counts them. */
  readonly chars: number;
  readonly successUrl: string;
  readonly cancelUrl: string;
  /**
   * A discount code's: what the pack costs with it, the code's use the
   * payment is named by, what it takes off in words ("20%"), and when
   * the session expires, in ms, so the use it holds is held no longer.
   */
  readonly discount?: CheckoutDiscount | null;
}

/** A discount on a Checkout, from a promo code (redemption/). */
export interface CheckoutDiscount {
  readonly cents: number;
  readonly useId: string;
  readonly off: string;
  readonly expiresAt: number;
}

/** Where a Checkout Session stands, as Stripe says it. */
export type CheckoutStatus = "open" | "complete" | "expired";

/**
 * A refund this service asks for: of what is left unspent of a payment
 * an early fraud warning named (billing-ops.ts). The key is random and
 * kept in the person's ledger, so a retry is the same refund.
 */
export interface RefundParams {
  readonly intent: string;
  readonly cents: number;
  readonly idempotencyKey: string;
}

/** A thin event, as Stripe's API answers it when read back. */
export interface ThinEvent {
  readonly id: string;
  /** `v1.checkout.session.completed`, …. */
  readonly type: string;
  /** When Stripe made it, in seconds. */
  readonly created: number;
  /** The id of the object it is about, which is read next. */
  readonly related: string;
}

/**
 * The objects a handled event is about, named as the event's type names
 * them (`v1.charge.dispute.closed` is about a `charge.dispute`): where
 * the API serves each, and what its `object` field says.
 */
export const OBJECTS = {
  "checkout.session": {
    path: "/v1/checkout/sessions/",
    object: "checkout.session",
  },
  payment_intent: { path: "/v1/payment_intents/", object: "payment_intent" },
  charge: { path: "/v1/charges/", object: "charge" },
  "charge.dispute": { path: "/v1/disputes/", object: "dispute" },
  "radar.early_fraud_warning": {
    path: "/v1/radar/early_fraud_warnings/",
    object: "radar.early_fraud_warning",
  },
} as const;

export type ObjectKind = keyof typeof OBJECTS;

export interface StripeApi {
  /**
   * A customer for the person, its metadata naming them, so the link
   * runs both ways. A retry under the same key, within Stripe's 24
   * hours, is the same customer.
   */
  createCustomer(params: CustomerParams): Promise<{ readonly id: string }>;
  /**
   * A Stripe-hosted Checkout page paying once for a pack, under Managed
   * Payments: Stripe, through Link, sells it as merchant of record, and
   * the payment methods offered are Stripe's to choose.
   */
  createCheckout(
    params: CheckoutParams,
  ): Promise<{ readonly id: string; readonly url: string }>;
  /**
   * A thin event read back by its id (`GET /v2/core/events/:id`), so
   * what is acted on is what Stripe's own API says, and not only what
   * was posted.
   */
  event(id: string): Promise<ThinEvent>;
  /** An object a thin event is about, in its latest state. */
  object(
    kind: ObjectKind,
    id: string,
  ): Promise<Readonly<Record<string, unknown>>>;
  /** The metadata a PaymentIntent carries, to learn whose a charge is. */
  paymentIntentMetadata(id: string): Promise<Readonly<Record<string, string>>>;
  /** Refunds part of a payment, once per key. */
  createRefund(params: RefundParams): Promise<{ readonly id: string }>;
  /**
   * The refund this service asked for under `key`, if Stripe made one:
   * for a retry after Stripe may have forgotten the key (24 hours).
   */
  findRefund(intent: string, key: string): Promise<string | null>;
  /** Whether a Checkout Session is open, complete or expired. */
  checkoutStatus(id: string): Promise<CheckoutStatus>;
  /**
   * Expires an open Checkout Session, so it can no longer be paid. One
   * not open is a StripeError.
   */
  expireCheckout(id: string): Promise<void>;
  /**
   * Deletes the customer (Stripe's API reference, "Delete a
   * customer"). A customer already gone is no error.
   */
  deleteCustomer(customer: string): Promise<void>;
  /**
   * The balance transactions made in a span of time, from `from` up to
   * `to` (ms), each with the PaymentIntent its source is of: what money
   * moved, for the audit's reconciliation (audit/audit-reconcile.ts).
   * Only reads.
   */
  balanceTransactions(from: number, to: number): Promise<Move[]>;
}

/**
 * Money that moved in the Stripe account, as a balance transaction
 * says it. Managed Payments' transactions are listed with the rest:
 * "View your Managed Payments transactions in the Dashboard alongside
 * your other transactions ... Access detailed records in the Dashboard
 * or with the API" (docs.stripe.com/payments/managed-payments/
 * how-it-works, "Reports").
 */
export interface Move {
  /** `txn_…`. */
  readonly id: string;
  /**
   * Its reporting category: `charge` (a payment, card or other),
   * `refund`, `refund_failure`, `dispute`, `dispute_reversal`, `fee`,
   * … (docs.stripe.com/reports/reporting-categories).
   */
  readonly category: string;
  /** Signed, in the smallest unit of `currency`: a refund is negative. */
  readonly amount: number;
  readonly currency: string;
  /** When, in ms. */
  readonly created: number;
  /** The PaymentIntent its charge, refund or dispute is of, if any. */
  readonly paymentIntent: string | null;
}

/** The most pages of balance transactions one reconciliation reads. */
const MOVE_PAGES = 100;

/**
 * The product tax code each pack is sold under: "Artificial
 * Intelligence as a Service (AIaaS) - Cloud Based - Personal Use", one
 * of the codes Managed Payments accepts (docs.stripe.com/payments/
 * managed-payments/eligibility): narration a model voices on our
 * servers, bought by a person for their own stories.
 */
export const TAX_CODE = "txcd_10105001";

/** "75 minutes of narration". */
export function packName(pack: Pack): string {
  return `${pack.minutes} minutes of narration`;
}

/** Stripe's API, with this secret key, over `fetcher` (fetch by default). */
export function stripeApi(
  secretKey: string,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): StripeApi {
  const call = async (
    method: "GET" | "POST" | "DELETE",
    path: string,
    form: Record<string, string>,
    idempotencyKey?: string,
  ): Promise<Record<string, unknown>> => {
    const headers: Record<string, string> = {
      authorization: `Bearer ${secretKey}`,
      "stripe-version": STRIPE_API_VERSION,
    };
    let body: string | undefined;
    if (method === "POST") {
      headers["content-type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams(form).toString();
    }
    if (idempotencyKey !== undefined) {
      headers["idempotency-key"] = idempotencyKey;
    }
    let res: Response;
    try {
      res = await fetcher(`${API}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
      });
    } catch (err) {
      throw new StripeError(
        503,
        `Stripe could not be reached: ${err instanceof Error ? err.message : String(err)}`,
        null,
      );
    }
    const parsed = (await res.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!res.ok) {
      const error = (parsed["error"] ?? {}) as Record<string, unknown>;
      const text = (v: unknown) => (typeof v === "string" ? v : null);
      throw new StripeError(
        res.status,
        `Stripe answered ${res.status}: ${(text(error["message"]) ?? "no message").slice(0, 200)}`,
        text(error["code"]),
        text(error["type"]),
      );
    }
    return parsed;
  };
  const idOf = (o: Record<string, unknown>, what: string): string => {
    const id = o["id"];
    if (typeof id !== "string") {
      throw new StripeError(502, `Stripe's ${what} has no id`, null);
    }
    return id;
  };
  const urlOf = (o: Record<string, unknown>, what: string): string => {
    const url = o["url"];
    if (typeof url !== "string" || !url.startsWith("https://")) {
      throw new StripeError(502, `Stripe's ${what} has no https url`, null);
    }
    return url;
  };
  /** An id as a path segment: Stripe's ids are letters, digits and `_`. */
  const segment = (id: string): string => {
    if (!/^[A-Za-z0-9_]{1,255}$/.test(id)) {
      throw new StripeError(400, "not a Stripe id", null);
    }
    return id;
  };
  /** What a pack's payment carries, so its events say whose and what. */
  const metadata = (
    prefix: string,
    p: { personId: string; pack: Pack; chars: number },
    promo?: string,
  ): Record<string, string> => ({
    [`${prefix}[personId]`]: p.personId,
    [`${prefix}[pack]`]: p.pack.id,
    [`${prefix}[chars]`]: String(p.chars),
    [`${prefix}[kind]`]: "checkout",
    // A promo code's use, never the code itself.
    ...(promo === undefined ? {} : { [`${prefix}[promo]`]: promo }),
  });
  return {
    async createCustomer(p) {
      const made = await call(
        "POST",
        "/v1/customers",
        {
          email: p.email,
          ...(p.name === null ? {} : { name: p.name }),
          "metadata[personId]": p.personId,
        },
        p.idempotencyKey,
      );
      return { id: idOf(made, "customer") };
    },
    async createCheckout(p) {
      const d = p.discount ?? null;
      const promo = d === null ? undefined : d.useId;
      const made = await call("POST", "/v1/checkout/sessions", {
        mode: "payment",
        // Stripe, through Link, as merchant of record: it collects the
        // billing address, and the tax, and chooses the payment methods
        // (cards, Apple Pay, Google Pay, Link, and local ones), so no
        // payment_method_types, allowed_payment_method_types,
        // automatic_tax, customer_update or custom_text[submit] here
        // (docs.stripe.com/payments/managed-payments/update-checkout).
        "managed_payments[enabled]": "true",
        customer: p.customer,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(
          d === null ? p.pack.cents : d.cents,
        ),
        // The price before tax: what is added where tax is due is
        // Checkout's to show (notebooks/costs.md, 2026-12-12).
        "line_items[0][price_data][tax_behavior]": "exclusive",
        "line_items[0][price_data][product_data][name]": packName(p.pack),
        "line_items[0][price_data][product_data][tax_code]": TAX_CODE,
        "line_items[0][price_data][product_data][description]":
          d === null
            ? "VizMode voice minutes. They never expire."
            : `VizMode voice minutes. They never expire. ${d.off} off with your code.`,
        ...metadata("payment_intent_data[metadata]", p, promo),
        ...metadata("metadata", p, promo),
        client_reference_id: p.personId,
        success_url: p.successUrl,
        cancel_url: p.cancelUrl,
        // A discounted session holds a use of its code, so it is open
        // only as long as Stripe allows at the least.
        ...(d === null
          ? {}
          : { expires_at: String(Math.floor(d.expiresAt / 1000)) }),
      });
      return {
        id: idOf(made, "checkout session"),
        url: urlOf(made, "checkout session"),
      };
    },
    async event(id) {
      const got = await call("GET", `/v2/core/events/${segment(id)}`, {});
      const type = got["type"];
      const created = Date.parse(String(got["created"]));
      const related = (got["related_object"] ?? {}) as Record<string, unknown>;
      const relatedId = related["id"];
      if (
        typeof type !== "string" ||
        !Number.isFinite(created) ||
        typeof relatedId !== "string"
      ) {
        throw new StripeError(502, "Stripe's event is not one", null);
      }
      return {
        id: idOf(got, "event"),
        type,
        created: Math.floor(created / 1000),
        related: relatedId,
      };
    },
    async object(kind, id) {
      const { path, object } = OBJECTS[kind];
      const got = await call("GET", `${path}${segment(id)}`, {});
      if (got["object"] !== object || got["id"] !== id) {
        throw new StripeError(502, `Stripe's ${object} is not one`, null);
      }
      return got;
    },
    async paymentIntentMetadata(id) {
      const got = await call("GET", `/v1/payment_intents/${segment(id)}`, {});
      const out: Record<string, string> = {};
      const m = got["metadata"];
      if (typeof m === "object" && m !== null) {
        for (const [k, v] of Object.entries(m)) {
          if (typeof v === "string") {
            out[k] = v;
          }
        }
      }
      return out;
    },
    async createRefund(p) {
      const made = await call(
        "POST",
        "/v1/refunds",
        {
          payment_intent: p.intent,
          amount: String(p.cents),
          reason: "fraudulent",
          // The key again, so a retry Stripe no longer remembers can
          // find the refund it made (findRefund).
          "metadata[vizmodeRefund]": p.idempotencyKey,
        },
        p.idempotencyKey,
      );
      return { id: idOf(made, "refund") };
    },
    async findRefund(intent, key) {
      const got = await call(
        "GET",
        `/v1/refunds?payment_intent=${segment(intent)}&limit=100`,
        {},
      );
      const data = Array.isArray(got["data"]) ? got["data"] : [];
      for (const r of data as Record<string, unknown>[]) {
        const m = (r["metadata"] ?? {}) as Record<string, unknown>;
        if (m["vizmodeRefund"] === key && typeof r["id"] === "string") {
          return r["id"];
        }
      }
      return null;
    },
    async checkoutStatus(id) {
      const got = await call("GET", `/v1/checkout/sessions/${segment(id)}`, {});
      const status = got["status"];
      if (status !== "open" && status !== "complete" && status !== "expired") {
        throw new StripeError(
          502,
          "Stripe's checkout session has no status",
          null,
        );
      }
      return status;
    },
    async expireCheckout(id) {
      await call("POST", `/v1/checkout/sessions/${segment(id)}/expire`, {});
    },
    async deleteCustomer(customer) {
      try {
        await call("DELETE", `/v1/customers/${segment(customer)}`, {});
      } catch (err) {
        if (
          err instanceof StripeError &&
          (err.status === 404 || err.code === "resource_missing")
        ) {
          return;
        }
        throw err;
      }
    },
    async balanceTransactions(from, to) {
      // docs.stripe.com/api/balance_transactions/list: `created` as an
      // interval, at most 100 a page, newest first, `starting_after`
      // for the next page; each source expanded, for its PaymentIntent.
      const moves: Move[] = [];
      let after: string | null = null;
      for (let page = 0; page < MOVE_PAGES; page++) {
        const query = new URLSearchParams({
          "created[gte]": String(Math.floor(from / 1000)),
          "created[lt]": String(Math.floor(to / 1000)),
          limit: "100",
          "expand[]": "data.source",
        });
        if (after !== null) {
          query.set("starting_after", after);
        }
        const got = await call(
          "GET",
          `/v1/balance_transactions?${query.toString()}`,
          {},
        );
        const data = Array.isArray(got["data"])
          ? (got["data"] as Record<string, unknown>[])
          : [];
        for (const t of data) {
          moves.push(moveOf(t));
        }
        if (got["has_more"] !== true || data.length === 0) {
          return moves;
        }
        after = moves[moves.length - 1]!.id;
      }
      throw new StripeError(
        502,
        `more than ${MOVE_PAGES * 100} balance transactions in one span`,
        null,
      );
    },
  };
}

/** A balance transaction as a Move; one that is not one is refused. */
function moveOf(t: Record<string, unknown>): Move {
  const { id, reporting_category, amount, currency, created } = t;
  if (
    typeof id !== "string" ||
    typeof reporting_category !== "string" ||
    !Number.isSafeInteger(amount) ||
    typeof currency !== "string" ||
    !Number.isSafeInteger(created)
  ) {
    throw new StripeError(502, "Stripe's balance transaction is not one", null);
  }
  const source = t["source"];
  const intent =
    typeof source === "object" && source !== null
      ? (source as Record<string, unknown>)["payment_intent"]
      : null;
  return {
    id,
    category: reporting_category,
    amount: amount as number,
    currency,
    created: (created as number) * 1000,
    paymentIntent:
      typeof intent === "string"
        ? intent
        : typeof intent === "object" &&
            intent !== null &&
            typeof (intent as Record<string, unknown>)["id"] === "string"
          ? ((intent as Record<string, unknown>)["id"] as string)
          : null,
  };
}
