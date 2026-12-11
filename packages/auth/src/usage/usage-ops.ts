/**
 * Admitting costly work against a person's minutes and limits, before
 * it is done, and counting it from the reports of the stories that did
 * it, after. Both run in the person's object, one request at a time,
 * so what is left of their minutes or a limit is exact when it is read.
 */

import type { CreditsContext } from "../credits/credits-ops.ts";
import * as CreditsOps from "../credits/credits-ops.ts";
import { charsOf } from "../credits/credits.ts";
import { LIMITS, level, waitFor } from "./usage-limit.ts";
import type {
  Admission,
  LimitedKind,
  MonthUsage,
  Refusal,
  UsageEntry,
  UsageReport,
  Work,
} from "./usage.ts";
import {
  METERED_KINDS,
  isLimitedKind,
  monthOf,
  nextMonthStart,
} from "./usage.ts";
import * as UsageSql from "./usage-sql.ts";

/**
 * What admitting and counting work needs: the person's own storage,
 * and their minutes' pricing, as the ledger does.
 */
export type UsageContext = CreditsContext;

interface UsageContextAccess {
  readonly context: UsageContext;
}

/**
 * How long voice admitted stays held for the story that asked: well
 * past a beat's narration, which takes seconds. A story that never
 * reports, as one deleted mid-speech, holds nothing past it.
 */
export const HOLD_MS = 15 * 60 * 1000;

/** The most a report may carry, and the most one entry may count. */
const MAX_ENTRIES = 1000;
const MAX_AMOUNT = 1_000_000;

/** A whole number of units, from 0 to MAX_AMOUNT, or an error. */
function units(value: unknown, what: string): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > MAX_AMOUNT
  ) {
    throw new Error(`${what} is not a count of work`);
  }
  return value;
}

/**
 * How much of the work may be done now. Voice is admitted up to what
 * is left of the person's minutes (this month's free ones and those
 * bought), less what other stories hold, and up to what its limit has
 * room for; what is admitted is held until the story reports. Other
 * work is admitted whole or not at all, by its limit alone. Voice the
 * person did not ask for by hand is refused while "Narrate new beats"
 * is off. A refusal says which stopped it and until when.
 */
export function admit(
  access: UsageContextAccess,
  work: Work,
  now: number,
): Admission {
  const { context } = access;
  const { sql } = context;
  if (!isLimitedKind(work.kind)) {
    throw new Error("not a kind of work");
  }
  const amount = units(work.amount, "amount");
  const limit = LIMITS[work.kind];
  const tokens = level(
    UsageSql.selectBucket(sql, context, work.kind),
    limit,
    now,
  );
  const rate = (): Refusal => ({
    reason: "rate",
    kind: work.kind,
    limit: limit.capacity,
    until: now + waitFor(tokens, amount, limit),
    buy: false,
  });
  if (work.kind !== "voice") {
    if (amount === 0) {
      return { granted: 0, hold: null, refusal: null };
    }
    if (tokens < amount) {
      return { granted: 0, hold: null, refusal: rate() };
    }
    UsageSql.saveBucket(sql, context, work.kind, {
      tokens: tokens - amount,
      updatedAt: now,
    });
    return { granted: amount, hold: null, refusal: null };
  }
  if (work.asked !== true && !CreditsOps.narratesNew(access)) {
    // "Narrate new beats" is off: nothing is held or spent, and the
    // story's lines show captions until the person narrates it by hand.
    return {
      granted: 0,
      hold: null,
      refusal: {
        reason: "off",
        kind: "voice",
        limit: 0,
        until: Number.MAX_SAFE_INTEGER,
        buy: false,
      },
    };
  }
  UsageSql.deleteExpiredHolds(sql, context, now);
  const month = monthOf(now);
  const held = UsageSql.heldAll(sql, context);
  const left = Math.max(0, CreditsOps.total(access, now) - held);
  const room = Math.floor(tokens);
  const granted = Math.min(amount, left, room);
  let refusal: Refusal | null = null;
  if (granted < amount) {
    refusal =
      left <= room
        ? {
            reason: "minutes",
            kind: "voice",
            limit: charsOf(context.pricing.freeMinutes),
            until: nextMonthStart(now),
            buy: context.canBuy,
          }
        : rate();
  }
  const after = { month: left - granted, hour: room - granted };
  if (granted === 0) {
    return { granted: 0, hold: null, refusal, left: after };
  }
  UsageSql.saveBucket(sql, context, "voice", {
    tokens: tokens - granted,
    updatedAt: now,
  });
  const hold = crypto.randomUUID();
  UsageSql.insertHold(sql, context, {
    holdId: hold,
    kind: "voice",
    month,
    amount: granted,
    expiresAt: now + HOLD_MS,
  });
  return { granted, hold, refusal, left: after };
}

/**
 * Counts what a story reports it did, each entry once however often it
 * is sent: entries numbered at or below the last the story had applied
 * are passed over. Characters voiced count in the month they were
 * voiced, come out of their hold, and are spent from the person's
 * minutes, free ones first; a released hold gives back to the limit
 * what it kept and was never spoken. A story counts as made once.
 * Answers the number of the last entry applied, which the story may
 * forget up to.
 */
export function report(
  access: UsageContextAccess,
  given: UsageReport,
  now: number,
): number {
  const { context } = access;
  const { sql } = context;
  if (
    typeof given?.source !== "string" ||
    given.source.length === 0 ||
    given.source.length > 128 ||
    !Array.isArray(given.entries) ||
    given.entries.length > MAX_ENTRIES
  ) {
    throw new Error("not a usage report");
  }
  const entries = (given.entries as readonly unknown[])
    .map(entryOf)
    .sort((a, b) => a.seq - b.seq);
  const had = UsageSql.selectSource(sql, context, given.source);
  let applied = had?.appliedSeq ?? 0;
  let storyCounted = had?.storyCounted ?? 0;
  const spends: CreditsOps.Spend[] = [];
  for (const e of entries) {
    if (e.seq <= applied) {
      continue;
    }
    applied = e.seq;
    switch (e.kind) {
      case "voice":
        if (e.amount > 0) {
          UsageSql.addToMonth(sql, context, monthOf(e.at), "voice", e.amount);
          spends.push({ chars: e.amount, at: e.at });
        }
        if (e.hold !== null) {
          UsageSql.spendHold(sql, context, e.hold, e.amount);
          if (e.release) {
            release(access, e.hold, now);
          }
        }
        break;
      case "story":
        if (storyCounted === 0) {
          UsageSql.addToMonth(sql, context, monthOf(e.at), "story", 1);
          storyCounted = 1;
        }
        break;
      default:
        if (e.amount > 0) {
          UsageSql.addToMonth(sql, context, monthOf(e.at), e.kind, e.amount);
        }
    }
  }
  CreditsOps.spend(access, spends, now);
  UsageSql.saveSource(sql, context, given.source, {
    appliedSeq: applied,
    storyCounted,
  });
  return applied;
}

/** Ends a hold, giving back to the voice limit what it kept unspoken. */
function release(access: UsageContextAccess, holdId: string, now: number) {
  const { context } = access;
  const hold = UsageSql.selectHold(context.sql, context, holdId);
  if (hold === undefined) {
    return;
  }
  UsageSql.deleteHold(context.sql, context, holdId);
  const limit = LIMITS.voice;
  const tokens = level(
    UsageSql.selectBucket(context.sql, context, "voice"),
    limit,
    now,
  );
  UsageSql.saveBucket(context.sql, context, "voice", {
    tokens: Math.min(limit.capacity, tokens + hold.amount),
    updatedAt: now,
  });
}

/** An entry as reported, checked field by field. */
function entryOf(value: unknown): UsageEntry {
  const e = (value ?? {}) as Record<string, unknown>;
  const kind = e["kind"];
  if (!METERED_KINDS.some((k) => k === kind)) {
    throw new Error("an entry's kind is not metered work");
  }
  const seq = e["seq"];
  if (typeof seq !== "number" || !Number.isInteger(seq) || seq < 1) {
    throw new Error("an entry's seq is not a whole number from 1");
  }
  const at = e["at"];
  if (typeof at !== "number" || !Number.isFinite(at) || at < 0) {
    throw new Error("an entry's time is not a time");
  }
  const hold = e["hold"];
  if (hold !== null && (typeof hold !== "string" || hold.length > 64)) {
    throw new Error("an entry's hold is not a hold");
  }
  return {
    seq,
    kind: kind as UsageEntry["kind"],
    amount: units(e["amount"], "an entry's amount"),
    at,
    hold,
    release: e["release"] === true,
  };
}

/** This month's work, counted. */
export function monthUsage(
  access: UsageContextAccess,
  now: number,
): MonthUsage {
  const { context } = access;
  const month = monthOf(now);
  const used = UsageSql.selectMonth(context.sql, context, month);
  return {
    month,
    voiced: used.voice ?? 0,
    stories: used.story ?? 0,
    exports: used.export ?? 0,
    publications: used.publish ?? 0,
  };
}

export type { UsageContextAccess as ContextAccess, LimitedKind };
