/** The Stripe events applied to a person, by id (billing-ops.ts). */

import migration0001 from "../../migrations/billing/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first } from "../util/sql.ts";

const billingMigrations: readonly Migration[] = [
  { aspect: "billing", version: 1, name: "initial", sql: migration0001 },
];

interface PersonRef {
  readonly personId: string;
}

/**
 * How long an event's id is kept: well past the three days Stripe
 * retries a delivery for, and the fifteen it lets a person resend one.
 */
export const EVENT_KEPT_MS = 60 * 24 * 60 * 60 * 1000;

function hasEvent(sql: SqlStorage, ref: PersonRef, eventId: string): boolean {
  return (
    first<{ found: number }>(
      sql,
      "SELECT 1 AS found FROM StripeEvent WHERE personId = ? AND eventId = ?",
      ref.personId,
      eventId,
    ) !== undefined
  );
}

function insertEvent(
  sql: SqlStorage,
  ref: PersonRef,
  event: {
    readonly id: string;
    readonly type: string;
    readonly created: number;
  },
  now: number,
): void {
  sql.exec(
    "INSERT INTO StripeEvent (personId, eventId, type, created, receivedAt) " +
      "VALUES (?, ?, ?, ?, ?)",
    ref.personId,
    event.id,
    event.type,
    event.created,
    now,
  );
  sql.exec(
    "DELETE FROM StripeEvent WHERE personId = ? AND receivedAt < ?",
    ref.personId,
    now - EVENT_KEPT_MS,
  );
}

function deleteEvents(sql: SqlStorage, ref: PersonRef): void {
  sql.exec("DELETE FROM StripeEvent WHERE personId = ?", ref.personId);
}

export { billingMigrations as migrations, hasEvent, insertEvent, deleteEvents };
