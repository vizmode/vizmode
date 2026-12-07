/**
 * The few calls this service makes to Stripe's API, by plain `fetch`
 * with form-encoded bodies, as Stripe's API takes them, and no Stripe
 * library. Card details never pass through here: Checkout and the
 * customer portal are Stripe's own pages, and this only makes the
 * sessions that send a person to them.
 *
 * The secret key is read only by this Worker, from its secret
 * STRIPE_SECRET_KEY, and sent only to api.stripe.com.
 */

/** The API version every request pins, so a response's shape is known. */
export const STRIPE_API_VERSION = "2026-11-18.endive";

const API = "https://api.stripe.com";

/** Stripe's refusal, with its HTTP status and its error code. */
export class StripeError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null) {
    super(message);
    this.name = "StripeError";
    this.status = status;
    this.code = code;
  }
}

/** What making a person's customer sends. */
export interface CustomerParams {
  readonly personId: string;
  readonly email: string;
  readonly name: string | null;
}

/** What a subscription Checkout Session sends. */
export interface CheckoutParams {
  readonly personId: string;
  readonly customer: string;
  readonly price: string;
  readonly successUrl: string;
  readonly cancelUrl: string;
}

export interface StripeApi {
  /**
   * A customer for the person, its metadata naming them, so the link
   * runs both ways. Made at most once per person, whatever retries:
   * the request's idempotency key is the person's.
   */
  createCustomer(params: CustomerParams): Promise<{ readonly id: string }>;
  /** A Stripe-hosted Checkout page for a subscription to `price`. */
  createCheckout(
    params: CheckoutParams,
  ): Promise<{ readonly id: string; readonly url: string }>;
  /** A Stripe-hosted portal page where the customer manages billing. */
  createPortal(
    customer: string,
    returnUrl: string,
  ): Promise<{ readonly url: string }>;
  /**
   * Deletes the customer, which also cancels their subscriptions at
   * once (Stripe's API reference, "Delete a customer"). A customer
   * already gone is no error.
   */
  deleteCustomer(customer: string): Promise<void>;
}

/** Stripe's API, with this secret key, over `fetcher` (fetch by default). */
export function stripeApi(
  secretKey: string,
  fetcher: typeof fetch = (input, init) => fetch(input, init),
): StripeApi {
  const call = async (
    method: "POST" | "DELETE",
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
      throw new StripeError(
        res.status,
        `Stripe answered ${res.status}: ${(typeof error["message"] === "string" ? error["message"] : "no message").slice(0, 200)}`,
        typeof error["code"] === "string" ? error["code"] : null,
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
        mode: "subscription",
        customer: p.customer,
        "line_items[0][price]": p.price,
        "line_items[0][quantity]": "1",
        success_url: p.successUrl,
        cancel_url: p.cancelUrl,
        client_reference_id: p.personId,
        "metadata[personId]": p.personId,
        "subscription_data[metadata][personId]": p.personId,
      });
      return {
        id: idOf(made, "checkout session"),
        url: urlOf(made, "checkout session"),
      };
    },
    async createPortal(customer, returnUrl) {
      const made = await call("POST", "/v1/billing_portal/sessions", {
        customer,
        return_url: returnUrl,
      });
      return { url: urlOf(made, "portal session") };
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
