/**
 * Reconciliation (audit.ts): the ledger's entries, as the directory's
 * log holds them, against what Stripe and ElevenLabs say happened.
 * Pure: each comparison takes both sides and answers what disagrees.
 * Nothing found is acted on; it is recorded for the maintainer.
 */

import type { Move } from "../billing/stripe.ts";
import type * as Audit from "./audit.ts";
import { DAY_MS, dayOf, dayStart } from "./audit.ts";

/**
 * The span each side is read over around the day reconciled: the day
 * before it and the day after it too. The ledger writes an entry when
 * Stripe's event arrives, which may be minutes or hours after Stripe
 * made the transaction (a delivery that failed is retried), so a
 * payment late on one day can be credited early on the next. Each
 * payment touched on the day is compared over the whole span.
 */
export function stripeSpan(day: string): { from: number; to: number } {
  const start = dayStart(day);
  return { from: start - DAY_MS, to: start + 2 * DAY_MS };
}

/** What moved of one payment, by kind, in cents. */
interface Sums {
  paid: number;
  refunded: number;
  disputed: number;
}

const ZERO = (): Sums => ({ paid: 0, refunded: 0, disputed: 0 });

/**
 * Every payment touched on `day`, by either side, compared over the
 * span: what was paid, refunded, and taken by a chargeback (less what
 * a chargeback won gave back). Amounts are US cents, tax included, as
 * the ledger keeps them and as a Managed Payments PaymentIntent states
 * them in the integration's currency.
 */
export function reconcileStripe(
  day: string,
  moves: readonly Move[],
  entries: readonly Audit.Row[],
): { readonly compared: number; readonly findings: Audit.Finding[] } {
  const start = dayStart(day);
  const end = start + DAY_MS;
  const within = (t: number) => t >= start && t < end;
  const stripe = new Map<string, Sums>();
  const ledger = new Map<string, Sums>();
  const touched = new Set<string>();
  const findings: Audit.Finding[] = [];
  for (const m of moves) {
    if (m.paymentIntent === null) {
      continue;
    }
    const s = stripe.get(m.paymentIntent) ?? ZERO();
    stripe.set(m.paymentIntent, s);
    switch (m.category) {
      case "charge":
        s.paid += m.amount;
        break;
      case "refund":
        s.refunded -= m.amount;
        break;
      case "refund_failure":
        s.refunded -= m.amount;
        break;
      case "dispute":
        s.disputed -= m.amount;
        break;
      case "dispute_reversal":
        s.disputed -= m.amount;
        break;
      default:
        // Fees and the rest move no minutes.
        continue;
    }
    if (m.currency !== "usd" && within(m.created)) {
      findings.push({
        source: "stripe",
        day,
        subject: m.paymentIntent,
        detail: `${m.id} is in ${m.currency}, not usd: compared as if cents`,
      });
    }
    if (within(m.created)) {
      touched.add(m.paymentIntent);
    }
  }
  for (const e of entries) {
    if (e.paymentIntent === null || e.cents === null) {
      continue;
    }
    const s = ledger.get(e.paymentIntent) ?? ZERO();
    ledger.set(e.paymentIntent, s);
    if (e.kind === "purchase") {
      s.paid += e.cents;
    } else if (e.kind === "refund" && (e.note ?? "").startsWith("disputed")) {
      s.disputed -= e.cents;
    } else if (e.kind === "refund") {
      s.refunded -= e.cents;
    } else if (e.kind === "restore") {
      s.disputed -= e.cents;
    } else {
      continue;
    }
    if (within(e.at)) {
      touched.add(e.paymentIntent);
    }
  }
  const span = `${dayOf(start - DAY_MS)} to ${dayOf(end)}`;
  for (const intent of [...touched].sort()) {
    const s = stripe.get(intent) ?? ZERO();
    const l = ledger.get(intent) ?? ZERO();
    for (const [what, a, b] of [
      ["paid", s.paid, l.paid],
      ["refunded", s.refunded, l.refunded],
      ["taken by a chargeback", s.disputed, l.disputed],
    ] as const) {
      if (a !== b) {
        findings.push({
          source: "stripe",
          day,
          subject: intent,
          detail: `${what}, ${span}: Stripe ${cents(a)}, the ledger ${cents(b)}`,
        });
      }
    }
  }
  return { compared: touched.size, findings };
}

/**
 * How far the characters ElevenLabs billed for a day may differ from
 * those the ledger spent before it is a discrepancy: 2%, or 2,000
 * characters (about two minutes), whichever is more. Some voice is
 * never a person's to spend (the curated studio's imports, a line
 * voiced again after a failure), and a spend is written when its story
 * reports it, which can fall on the next day.
 */
export const VOICE_TOLERANCE = { ratio: 0.02, chars: 2000 } as const;

/** A day's billed characters against the ledger's spends. */
export function reconcileVoice(
  billed: Audit.VoiceBilled,
  entries: readonly Audit.Row[],
): {
  readonly state: Audit.Run["state"];
  readonly detail: string;
  readonly finding: Audit.Finding | null;
} {
  const start = dayStart(billed.day);
  const spent = entries
    .filter((e) => e.kind === "spend" && e.at >= start && e.at < start + DAY_MS)
    .reduce((sum, e) => sum - e.chars, 0);
  if (billed.chars === null) {
    return {
      state: "failed",
      detail: `ElevenLabs could not be asked (${billed.error ?? "no reason"}); the ledger spent ${n(spent)} characters`,
      finding: null,
    };
  }
  const detail = `ElevenLabs billed ${n(billed.chars)} characters; the ledger spent ${n(spent)}`;
  const allowed = Math.max(
    VOICE_TOLERANCE.chars,
    Math.ceil(VOICE_TOLERANCE.ratio * Math.max(billed.chars, spent)),
  );
  if (Math.abs(billed.chars - spent) <= allowed) {
    return { state: "matched", detail, finding: null };
  }
  return {
    state: "discrepancies",
    detail,
    finding: {
      source: "voice",
      day: billed.day,
      subject: null,
      detail: `${detail}: ${n(Math.abs(billed.chars - spent))} apart, past the ${n(allowed)} allowed`,
    },
  };
}

function cents(c: number): string {
  return `${c}¢`;
}

function n(x: number): string {
  return x.toLocaleString("en-US");
}
