/**
 * The plan and billing service vizmode.ai's account page uses, beside
 * the story service (contract.ts), over the same STORIES binding:
 * vizmode-mcp's SiteRpc implements both, and passes these calls on to
 * the person's object in vizmode-auth, which keeps their plan and usage
 * and alone holds Stripe's keys.
 *
 * Paying is Stripe's own pages: Checkout to subscribe, the customer
 * portal to change a card, see invoices or cancel. No card detail ever
 * reaches VizMode. Every method takes the signed-in person, as the
 * site names them, and nothing a client sent decides a plan: only
 * Stripe's verified webhooks, and the maintainer, change one.
 */

/** A month's usage, against the plan's voice for the month. */
export interface MonthUsage {
  /** "2026-12": calendar months, in UTC. */
  readonly month: string;
  /** When the next month starts, and the voice allowance with it (ISO). */
  readonly resetsAt: string;
  readonly voice: {
    /** Characters voiced this month. */
    readonly used: number;
    /** Characters admitted and still being voiced, a moment from now. */
    readonly held: number;
    /** The plan's characters for the month: free, or the paid fair-use ceiling. */
    readonly allowance: number;
  };
  /** Stories started this month (a first beat, or a copy). */
  readonly stories: number;
  /** Pages exported afresh this month. */
  readonly exports: number;
  /** Stories submitted to the gallery this month. */
  readonly publications: number;
}

/** The person's plan and this month's usage. */
export interface PlanView {
  /** What they may use now: past due, cancelled or unpaid is free. */
  readonly tier: "free" | "paid";
  /**
   * Their subscription's status as Stripe last said it (active,
   * trialing, past_due, canceled, unpaid, incomplete, …); null if they
   * never subscribed.
   */
  readonly status: string | null;
  /** When the paid period ends or renews (ISO), while there is one. */
  readonly periodEnd: string | null;
  /** Whether it ends at the period's end, as they asked in the portal. */
  readonly cancelsAtPeriodEnd: boolean;
  /** Whether the last payment failed and none has succeeded since. */
  readonly paymentFailed: boolean;
  /** Whether the maintainer granted the paid plan by hand. */
  readonly granted: boolean;
  /** Whether paying is open: false until Stripe is configured. */
  readonly billing: boolean;
  /** Whether paying by the year is offered too, besides by the month. */
  readonly yearly: boolean;
  /** Whether there is billing to manage in Stripe's portal. */
  readonly manageable: boolean;
  readonly usage: MonthUsage;
}

/** A Stripe page to send the person to, or why there is none, for them. */
export type BillingLink =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: string };

export interface BillingService {
  /** The person's plan and this month's usage. */
  plan(personId: string): Promise<PlanView>;
  /**
   * A Stripe Checkout page subscribing them to the paid plan, billed by
   * the month (the default) or the year. It returns to the account page
   * with `?billing=done` or `?billing=cancelled`; the plan changes only
   * when Stripe's webhook says so, a moment later, so the page should
   * read `plan` again rather than trust the query.
   */
  startCheckout(
    personId: string,
    interval?: "month" | "year",
  ): Promise<BillingLink>;
  /** Stripe's customer portal: cards, invoices, cancelling. */
  openPortal(personId: string): Promise<BillingLink>;
  /**
   * For deleting the account, before anything else of the person goes:
   * deletes their Stripe customer, which cancels any subscription at
   * once, and forgets the link. Throws if they have a customer and
   * Stripe cannot be asked, so no account is deleted while still being
   * charged. Says whether there was a customer.
   */
  forgetBilling(personId: string): Promise<{ readonly customer: boolean }>;
}
