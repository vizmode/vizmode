/**
 * The ledger's hash chain (#183, notebooks/costs.md, "A tamper-evident
 * audit trail"). Every entry carries the hash of the entry before it,
 * and its own hash over a canonical encoding of what it records and
 * that link. Changing, removing or reordering any entry breaks the
 * chain at that entry or the one after it, and so every hash after.
 *
 * An entry names its ledger by a pseudonym, never the person's id: the
 * directory keeps a copy of every entry (audit/), and its daily anchor
 * is written where nothing can be deleted, so neither may hold
 * anything that names a person. The pseudonym is the digest of the
 * person's id, so only someone who already holds the id can find the
 * ledger, and the hash still commits each entry to its person. It also
 * covers when the ledger's first entry was made: an account deleted
 * and made again under the same sign-in has the same person id, and
 * its new ledger is another ledger, whose chain begins again.
 */

import { sha256Hex } from "../util/sha256.ts";
import type * as Credits from "./credits.ts";

/** What the first entry of a ledger links to. */
export const GENESIS = "0".repeat(64);

/** The encoding's version, the first thing hashed, so it can change. */
const ENCODING = "vizmode.ledger.1";

/**
 * The pseudonym a person's ledger is known by outside their object: of
 * the person, and of when its first entry was made (`openedAt`, ms).
 */
export function ledgerOf(personId: string, openedAt: number): string {
  return sha256Hex(`vizmode.ledger\u0000${personId}\u0000${openedAt}`);
}

/** The pseudonym of the ledger a chain is, from its first entry. */
export function ledgerOfChain(
  chain: readonly (Pick<Credits.Entry, "at"> & { readonly personId: string })[],
): string | null {
  const first = chain[0];
  return first === undefined ? null : ledgerOf(first.personId, first.at);
}

/** What an entry's hash covers: all it records, but its own hash. */
export type Hashed = Omit<Credits.Entry, "hash">;

/**
 * The canonical encoding: a JSON array in a fixed order, of integers,
 * strings and nulls only, which JSON writes one way.
 */
export function encode(ledger: string, e: Hashed): string {
  return JSON.stringify([
    ENCODING,
    ledger,
    e.seq,
    e.at,
    e.kind,
    e.pot,
    e.month,
    e.chars,
    e.cents,
    e.paymentIntent,
    e.note,
    e.lot,
    e.expiresAt,
    e.prevHash,
  ]);
}

export function hashOf(ledger: string, e: Hashed): string {
  return sha256Hex(encode(ledger, e));
}

/** Where a chain first fails, and why, in words for the maintainer. */
export interface Break {
  readonly seq: number;
  readonly reason: string;
}

/** A chain verified: how long, its head, and where it breaks, if it does. */
export interface Verified {
  readonly entries: number;
  readonly head: { readonly seq: number; readonly hash: string } | null;
  readonly broken: Break | null;
}

/**
 * Verifies a ledger's entries, given in the order of their numbers:
 * each one's hash is what its contents hash to, and each links to the
 * one before it (the first, to GENESIS). The first failure is where it
 * breaks. A last entry removed leaves a shorter chain that verifies:
 * that is caught against the directory's copy (audit/).
 */
export function verifyChain(
  ledger: string,
  entries: readonly Credits.Entry[],
): Verified {
  let prev: Credits.Entry | null = null;
  for (const e of entries) {
    const broken = checkEntry(ledger, e, prev);
    if (broken !== null) {
      return { entries: entries.length, head: headOf(prev), broken };
    }
    prev = e;
  }
  return { entries: entries.length, head: headOf(prev), broken: null };
}

/** Whether one entry holds, after `prev`; why not, if it doesn't. */
export function checkEntry(
  ledger: string,
  e: Credits.Entry,
  prev: Pick<Credits.Entry, "seq" | "hash"> | null,
): Break | null {
  if (e.hash === null || e.prevHash === null) {
    return { seq: e.seq, reason: "not sealed: it has no hash" };
  }
  const expected = prev === null ? GENESIS : prev.hash;
  if (e.prevHash !== expected) {
    return {
      seq: e.seq,
      reason:
        prev === null
          ? "the first entry links to another before it: earlier entries are missing"
          : e.seq !== prev.seq + 1
            ? `it links to another entry than #${prev.seq}: #${prev.seq + 1}–#${e.seq - 1} are missing`
            : `it links to another entry than #${prev.seq}: #${prev.seq} was changed, or entries were reordered`,
    };
  }
  if (hashOf(ledger, e) !== e.hash) {
    return {
      seq: e.seq,
      reason: "changed: what it records no longer hashes to its hash",
    };
  }
  return null;
}

function headOf(
  e: Pick<Credits.Entry, "seq" | "hash"> | null,
): Verified["head"] {
  return e?.hash == null ? null : { seq: e.seq, hash: e.hash };
}
