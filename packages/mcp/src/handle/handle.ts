/**
 * A person's handle, kept in the one index of handles: the PublicDomain
 * (public.ts), since a handle is public and must be found without
 * knowing whose it is, and since one object deciding every claim in
 * turn is what makes a claim atomic. The rules of a handle's form are
 * the site's (@vizmode/site/handles), read by both.
 *
 * A row is a person's own handle, one they gave up and that still leads
 * to them, or one of a deleted account, held a while and leading
 * nowhere (migrations/handle/0001-initial.sql).
 */

interface HandleRef {
  readonly handle: string;
}

interface HandleVal extends HandleRef {
  /** Whose it is or was; null once their account is deleted. */
  readonly personId: string | null;
  readonly claimedAt: number;
  /** When it was given up; null while it is someone's own. */
  readonly releasedAt: number | null;
  /** Until when it stays held, once given up; null while someone's own. */
  readonly heldUntil: number | null;
}

/** What a handle finds, as a page asks. */
export type Found =
  | { readonly kind: "own"; readonly personId: string; readonly handle: string }
  | {
      readonly kind: "moved";
      readonly personId: string;
      /** The handle they have now. */
      readonly handle: string;
    };

/**
 * The studio whose stories are VizMode's own, imported by the
 * maintainer (review-ops.ts's CURATED, which test/handles.test.ts
 * holds this to): its handle is VizMode's name, which no person may
 * take.
 */
export const CURATED_STUDIO = "vizmode-curated";
export const CURATED_HANDLE = "vizmode";

export type { HandleRef as Ref, HandleVal as Val };
