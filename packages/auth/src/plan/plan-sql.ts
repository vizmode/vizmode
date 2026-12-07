/** A person's plan row (plan.ts). */

import migration0001 from "../../migrations/plan/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one } from "../util/sql.ts";
import type * as Plan from "./plan.ts";

const planMigrations: readonly Migration[] = [
  { aspect: "plan", version: 1, name: "initial", sql: migration0001 },
];

const COLUMNS =
  "personId, customerId, subscriptionId, status, priceId, " +
  "currentPeriodEnd, cancelAtPeriodEnd, subscriptionEventAt, " +
  "paymentFailedAt, grantedPlan, grantNote, updatedAt";

function selectPlan(sql: SqlStorage, ref: Plan.Ref): Plan.Val | undefined {
  return first<Plan.Val>(
    sql,
    "SELECT " + COLUMNS + " FROM Plan WHERE personId = ?",
    ref.personId,
  );
}

/** Any plan row the object holds, whoever's: one object holds one person. */
function selectAnyPlan(sql: SqlStorage): Plan.Val | undefined {
  return first<Plan.Val>(sql, "SELECT " + COLUMNS + " FROM Plan LIMIT 1");
}

/** The person's plan, made free if they have none yet. */
function ensurePlan(sql: SqlStorage, ref: Plan.Ref, now: number): Plan.Val {
  sql.exec(
    "INSERT INTO Plan (personId, updatedAt) VALUES (?, ?) " +
      "ON CONFLICT (personId) DO NOTHING",
    ref.personId,
    now,
  );
  return selectPlan(sql, ref)!;
}

/** What may change of a plan; each field left out stays as it is. */
interface PlanChange extends Plan.Ref {
  readonly customerId?: string | null;
  readonly subscriptionId?: string | null;
  readonly status?: string | null;
  readonly priceId?: string | null;
  readonly currentPeriodEnd?: number | null;
  readonly cancelAtPeriodEnd?: number;
  readonly subscriptionEventAt?: number | null;
  readonly paymentFailedAt?: number | null;
  readonly grantedPlan?: string | null;
  readonly grantNote?: string | null;
}

function updatePlan(
  sql: SqlStorage,
  change: PlanChange,
  now: number,
): Plan.Val {
  const columns: string[] = [];
  const values: unknown[] = [];
  const set = (column: string, value: unknown) => {
    if (value !== undefined) {
      columns.push(column + " = ?");
      values.push(value);
    }
  };
  set("customerId", change.customerId);
  set("subscriptionId", change.subscriptionId);
  set("status", change.status);
  set("priceId", change.priceId);
  set("currentPeriodEnd", change.currentPeriodEnd);
  set("cancelAtPeriodEnd", change.cancelAtPeriodEnd);
  set("subscriptionEventAt", change.subscriptionEventAt);
  set("paymentFailedAt", change.paymentFailedAt);
  set("grantedPlan", change.grantedPlan);
  set("grantNote", change.grantNote);
  ensurePlan(sql, change, now);
  columns.push("updatedAt = ?");
  values.push(now);
  return one<Plan.Val>(
    sql,
    "UPDATE Plan SET " +
      columns.join(", ") +
      " WHERE personId = ? RETURNING " +
      COLUMNS,
    ...values,
    change.personId,
  );
}

/**
 * Forgets everything billing said of the person: their customer and
 * subscription. What the maintainer granted stays with the person.
 */
function clearBilling(sql: SqlStorage, ref: Plan.Ref, now: number): void {
  sql.exec(
    "UPDATE Plan SET customerId = NULL, subscriptionId = NULL, " +
      "status = NULL, priceId = NULL, currentPeriodEnd = NULL, " +
      "cancelAtPeriodEnd = 0, subscriptionEventAt = NULL, " +
      "paymentFailedAt = NULL, updatedAt = ? WHERE personId = ?",
    now,
    ref.personId,
  );
}

export type { PlanChange as Change };

export {
  planMigrations as migrations,
  selectPlan as select,
  selectAnyPlan as selectAny,
  ensurePlan as ensure,
  updatePlan as update,
  clearBilling,
};
