/**
 * The directory: one object for the service, listing what no single
 * issuer's object can: every issuer the maintainer registered, and
 * every account an assertion made, found by a digest of its email.
 * Neither is read when an assertion is exchanged; the issuer's own
 * object is (issuer/).
 */

/** An account an assertion made, as the directory finds it. */
interface MemberVal {
  readonly personId: string;
  readonly issuer: string;
  /** A digest of the email, lower-cased, never the email itself. */
  readonly emailHash: string;
  readonly createdAt: number;
}

export type { MemberVal as Member };

/** The name of the one directory object. */
export const DIRECTORY = "directory";
