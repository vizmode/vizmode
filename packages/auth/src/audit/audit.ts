/**
 * The billing audit trail (#183; notebooks/costs.md, "A tamper-evident
 * audit trail for billing"), in three parts:
 *
 * 1. **The chain.** Each person's ledger of minutes is hash-chained in
 *    their PersonDomain (credits/credits-chain.ts), and each entry is
 *    told to the DirectoryDomain as it is written, under the ledger's
 *    pseudonym. The directory keeps every entry told in one log, itself
 *    hash-chained in the order told, and checks as it appends that each
 *    entry hashes to its hash and links to the last one told of its
 *    ledger. So a ledger rewritten whole, hashes and all, no longer
 *    matches the directory's copy, and the copy can't be rewritten
 *    without breaking the log.
 * 2. **The anchor.** Once a day the log's head (how many rows, and the
 *    last one's hash) is written to an R2 bucket under a bucket lock,
 *    where it can be neither overwritten nor deleted for the lock's
 *    retention. Rewriting the log then disagrees with an anchor no one
 *    here can change. The anchor names no one: a count and a hash.
 * 3. **Reconciliation.** Once a day the log is compared with Stripe's
 *    balance transactions (what money moved) and ElevenLabs' billed
 *    characters (what voice was made). A difference is recorded as a
 *    discrepancy, for the maintainer, and nothing is acted on.
 *
 * `review audit` verifies the log end to end, every person's own chain
 * against it, and the anchors in the bucket, and lists what
 * reconciliation found.
 */

import type * as Credits from "../credits/credits.ts";
import { GENESIS } from "../credits/credits-chain.ts";
import { sha256Hex } from "../util/sha256.ts";

/** An entry of a ledger as told: all it records, sealed. */
export type Entry = Credits.Entry & {
  readonly prevHash: string;
  readonly hash: string;
};

/**
 * A row of the directory's log: an entry told, or a ledger closed (its
 * account deleted), with the log's own link and hash.
 */
export interface Row extends Omit<Entry, "kind" | "pot"> {
  readonly n: number;
  readonly toldAt: number;
  readonly event: "entry" | "close";
  readonly ledger: string;
  /** For a close, "close" and "", with its head's seq and hash. */
  readonly kind: Credits.EntryKind | "close";
  readonly pot: Credits.Pot | "";
  readonly logPrev: string;
  readonly logHash: string;
}

/** The encoding's version, the first thing the log's hash covers. */
const LOG_ENCODING = "vizmode.audit.1";

/**
 * The log's hash of a row: its place, the row before, what happened,
 * to which ledger, and the entry's own hash, which covers the rest.
 */
export function logHashOf(
  r: Pick<
    Row,
    "n" | "logPrev" | "event" | "ledger" | "seq" | "hash" | "toldAt"
  >,
): string {
  return sha256Hex(
    JSON.stringify([
      LOG_ENCODING,
      r.n,
      r.logPrev,
      r.event,
      r.ledger,
      r.seq,
      r.hash,
      r.toldAt,
    ]),
  );
}

/** The log's head: how many rows, and the last one's hash. */
export interface Head {
  readonly n: number;
  readonly logHash: string;
}

/** An empty log's head. */
export const EMPTY: Head = { n: 0, logHash: GENESIS };

/** What a ledger's object answers when it tells its entries. */
export interface Recorded {
  /** The last entry the log now holds of the ledger. */
  readonly seq: number;
  readonly hash: string;
  /** Rows appended by this telling. */
  readonly appended: number;
}

/** A day's anchor, as written to the bucket: a count and a hash. */
export interface Anchor {
  readonly version: "vizmode.anchor.1";
  /** The UTC day it was written, as "2026-12-12". */
  readonly day: string;
  readonly n: number;
  readonly logHash: string;
  /** Ledgers and entries the log held then. */
  readonly ledgers: number;
  readonly entries: number;
  /** When, ISO. */
  readonly at: string;
}

/** The bucket's key of a day's anchor. */
export function anchorKey(day: string): string {
  return `anchors/${day}.json`;
}

/** What a part of the daily run did, by day and part. */
export interface Run {
  /** The UTC day it is of: the anchor's own, or the day reconciled. */
  readonly day: string;
  readonly part: "anchor" | "stripe" | "voice";
  readonly at: number;
  readonly state:
    | "written"
    | "exists"
    | "unbound"
    | "matched"
    | "discrepancies"
    | "skipped"
    | "failed";
  readonly detail: string;
}

/** Something found that doesn't agree, for the maintainer to judge. */
export interface Discrepancy {
  readonly id: number;
  readonly foundAt: number;
  readonly source: "chain" | "anchor" | "stripe" | "voice";
  /** The UTC day it is of, if a day's. */
  readonly day: string | null;
  /** What it is about: a ledger, a PaymentIntent, an anchor's key. */
  readonly subject: string | null;
  readonly detail: string;
}

/** A discrepancy to record, its id and time the directory's. */
export type Finding = Omit<Discrepancy, "id" | "foundAt">;

/** Characters ElevenLabs billed on a UTC day, as the voice's side says. */
export interface VoiceBilled {
  readonly day: string;
  /** Null when ElevenLabs could not be asked, and why. */
  readonly chars: number | null;
  readonly error: string | null;
}

/** The log verified end to end, and its anchors against the bucket. */
export interface LogVerified {
  readonly rows: number;
  readonly ledgers: number;
  readonly closed: number;
  readonly head: Head;
  /** The first rows that fail, at most a few, in order. */
  readonly broken: readonly {
    readonly n: number;
    readonly ledger: string;
    readonly seq: number;
    readonly reason: string;
  }[];
}

/** An anchor, as the bucket holds it, checked against the log. */
export interface AnchorChecked {
  readonly day: string;
  readonly n: number;
  readonly logHash: string;
  /** "matches", or why not. */
  readonly check: string;
}

/** What `review audit` shows. */
export interface Report {
  readonly log: LogVerified;
  /** Whether the anchors' bucket is bound (README, "Billing"). */
  readonly bucket: boolean;
  /** Every anchor in the bucket, checked, the newest first; at most 30. */
  readonly anchors: readonly AnchorChecked[];
  /** How many anchors the bucket holds in all, and how many failed. */
  readonly anchorCount: number;
  readonly anchorFailures: number;
  /** The daily runs' latest, the newest first. */
  readonly runs: readonly Run[];
  /** Discrepancies, the newest first, at most 100. */
  readonly discrepancies: readonly Discrepancy[];
  /** Ledgers the log holds that are not closed: to find missing ones. */
  readonly open: readonly string[];
}

/** A ledger's own chain, checked by its object against the log. */
export interface PersonChecked {
  readonly ledger: string;
  readonly entries: number;
  /** Where its own chain breaks, if it does. */
  readonly broken: { readonly seq: number; readonly reason: string } | null;
  /**
   * Whether it holds every entry the log holds of it, unchanged: the
   * log's last entry of it is in its chain with the same hash. Null
   * with nothing told yet.
   */
  readonly agrees: boolean | null;
  /** Why not, when it doesn't. */
  readonly disagreement: string | null;
  /** Entries not yet told to the log. */
  readonly untold: number;
}

/** One batch of `review audit`'s visit to people's objects. */
/**
 * One batch of `review audit tell`: how many objects were asked, how
 * many entries the log took from them, and each failure's reason
 * without the object it was.
 */
export interface Told {
  readonly visited: number;
  readonly told: number;
  readonly failed: readonly string[];
}

export interface Visited {
  readonly visited: number;
  /** Objects holding no ledger. */
  readonly empty: number;
  readonly ledgers: readonly PersonChecked[];
  /** Objects that could not be asked, by reason, never by which. */
  readonly failed: readonly string[];
}

const HEX64 = /^[0-9a-f]{64}$/;

/** Whether a value is a ledger's pseudonym. */
export function isLedger(v: unknown): v is string {
  return typeof v === "string" && HEX64.test(v);
}

/** Whether a telling is sealed entries, in order, as a ledger sends them. */
export function isEntries(v: unknown): v is Entry[] {
  if (!Array.isArray(v) || v.length > TELL_BATCH) {
    return false;
  }
  let seq = 0;
  for (const e of v as Record<string, unknown>[]) {
    if (
      typeof e !== "object" ||
      e === null ||
      !Number.isSafeInteger(e.seq) ||
      (e.seq as number) <= seq ||
      !Number.isSafeInteger(e.at) ||
      typeof e.kind !== "string" ||
      typeof e.pot !== "string" ||
      typeof e.month !== "string" ||
      !Number.isSafeInteger(e.chars) ||
      !(e.cents === null || Number.isSafeInteger(e.cents)) ||
      !(e.paymentIntent === null || typeof e.paymentIntent === "string") ||
      !(e.note === null || typeof e.note === "string") ||
      !(e.lot === null || typeof e.lot === "string") ||
      !(e.expiresAt === null || Number.isSafeInteger(e.expiresAt)) ||
      !HEX64.test(String(e.prevHash)) ||
      !HEX64.test(String(e.hash))
    ) {
      return false;
    }
    seq = e.seq as number;
  }
  return true;
}

/** The most entries one telling carries. */
export const TELL_BATCH = 200;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The UTC day of a time, as "2026-12-12". */
export function dayOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Whether a value is a UTC day, as "2026-12-12". */
export function isDay(v: unknown): v is string {
  return (
    typeof v === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    dayOf(Date.parse(`${v}T00:00:00Z`) || 0) === v
  );
}

/** When a UTC day begins, in ms. */
export function dayStart(day: string): number {
  return Date.parse(`${day}T00:00:00Z`);
}

/** The UTC day `days` before a time's. */
export function daysBefore(ms: number, days: number): string {
  return dayOf(ms - days * DAY_MS);
}

/**
 * The day a daily run reconciles: the one two days before it, so the
 * span compared around it (a day either side) is wholly past, and late
 * webhooks and ElevenLabs' own counts have had a day to settle.
 */
export function reconciledDay(now: number): string {
  return daysBefore(now, 2);
}

export { DAY_MS };
