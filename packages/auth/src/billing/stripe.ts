/**
 * The few calls this service makes to Stripe's API, by plain `fetch`
 * with form-encoded bodies, as Stripe's API takes them, and no Stripe
 * library. Card details never pass through here: Checkout is Stripe's
 * own page, which saves the card with Stripe, and an auto top-up names
 * the saved card only by its id.
 *
 * Nothing is made in Stripe ahead of time: no product, no price. Each
 * Checkout Session states its pack's amount and name itself
 * (`price_data`), and each top-up its amount.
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
  /** `card_declined`, `authentication_required`, `resource_missing`, …. */
  readonly code: string | null;
  /** For a card error, Stripe's type of it: `card_error`. */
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

  /** Whether the card was refused, as opposed to Stripe or the network failing. */
  get declined(): boolean {
    return this.type === "card_error" || this.status === 402;
  }
}

/** What making a person's customer sends. */
export interface CustomerParams {
  readonly personId: string;
  readonly email: string;
  readonly name: string | null;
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
}

/** What an auto top-up's charge of the saved card sends. */
export interface TopUpParams {
  readonly personId: string;
  readonly customer: string;
  readonly paymentMethod: string;
  readonly pack: Pack;
  readonly chars: number;
  /** The top-up's number, the charge's idempotency key with the person. */
  readonly attempt: number;
}

/** A PaymentIntent, as far as this service reads one back. */
export interface PaymentIntent {
  readonly id: string;
  /** `succeeded`, `processing`, `requires_action`, …. */
  readonly status: string;
}

export interface StripeApi {
  /**
   * A customer for the person, its metadata naming them, so the link
   * runs both ways. Made at most once per person, whatever retries:
   * the request's idempotency key is the person's.
   */
  createCustomer(params: CustomerParams): Promise<{ readonly id: string }>;
  /**
   * A Stripe-hosted Checkout page paying once for a pack, which saves
   * the card for later charges the person isn't there for (auto top-up).
   */
  createCheckout(
    params: CheckoutParams,
  ): Promise<{ readonly id: string; readonly url: string }>;
  /**
   * Charges the saved card for a pack, off session, confirmed at once.
   * A card refused, or a bank asking the person to confirm, is a
   * StripeError that is `declined`. Sent again with the same attempt,
   * it is the same charge (an idempotency key), never a second.
   */
  chargeSaved(params: TopUpParams): Promise<PaymentIntent>;
  /** The metadata a PaymentIntent carries, to learn whose a refund is. */
  paymentIntentMetadata(id: string): Promise<Readonly<Record<string, string>>>;
  /**
   * Deletes the customer, which also detaches their saved cards
   * (Stripe's API reference, "Delete a customer"). A customer already
   * gone is no error.
   */
  deleteCustomer(customer: string): Promise<void>;
}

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
  /** What a pack's payment carries, so its events say whose and what. */
  const metadata = (
    prefix: string,
    p: { personId: string; pack: Pack; chars: number },
    kind: "checkout" | "auto",
    attempt?: number,
  ): Record<string, string> => ({
    [`${prefix}[personId]`]: p.personId,
    [`${prefix}[pack]`]: p.pack.id,
    [`${prefix}[chars]`]: String(p.chars),
    [`${prefix}[kind]`]: kind,
    ...(attempt === undefined
      ? {}
      : { [`${prefix}[attempt]`]: String(attempt) }),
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
        `vizmode-customer-${p.personId}`,
      );
      return { id: idOf(made, "customer") };
    },
    async createCheckout(p) {
      const made = await call("POST", "/v1/checkout/sessions", {
        mode: "payment",
        customer: p.customer,
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(p.pack.cents),
        "line_items[0][price_data][product_data][name]": packName(p.pack),
        "line_items[0][price_data][product_data][description]":
          "VizMode voice minutes. They never expire.",
        // The card is kept with Stripe for auto top-up, which the
        // person may turn on; Checkout says so beside the card.
        "payment_intent_data[setup_future_usage]": "off_session",
        ...metadata("payment_intent_data[metadata]", p, "checkout"),
        ...metadata("metadata", p, "checkout"),
        client_reference_id: p.personId,
        success_url: p.successUrl,
        cancel_url: p.cancelUrl,
      });
      return {
        id: idOf(made, "checkout session"),
        url: urlOf(made, "checkout session"),
      };
    },
    async chargeSaved(p) {
      const made = await call(
        "POST",
        "/v1/payment_intents",
        {
          amount: String(p.pack.cents),
          currency: "usd",
          customer: p.customer,
          payment_method: p.paymentMethod,
          off_session: "true",
          confirm: "true",
          description: `VizMode: ${packName(p.pack)} (auto top-up)`,
          ...metadata("metadata", p, "auto", p.attempt),
        },
        `vizmode-topup-${p.personId}-${p.attempt}`,
      );
      const status = made["status"];
      return {
        id: idOf(made, "payment intent"),
        status: typeof status === "string" ? status : "unknown",
      };
    },
    async paymentIntentMetadata(id) {
      const got = await call(
        "GET",
        `/v1/payment_intents/${encodeURIComponent(id)}`,
        {},
      );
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
    async deleteCustomer(customer) {
      try {
        await call(
          "DELETE",
          `/v1/customers/${encodeURIComponent(customer)}`,
          {},
        );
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
  };
}
