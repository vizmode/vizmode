/**
 * An issuer of identity assertions: whoever signs the JWTs a client
 * exchanges at the token endpoint for an organization's member, with
 * the JWT bearer grant (auto-connect, ema/). Two kinds are trusted:
 *
 * - **Claude's**, one per Claude organization, at
 *   `https://identity.anthropic.com/issuers/<id>`. Anthropic signs its
 *   assertions for the organization's members. Any of these is trusted
 *   with no registration, so any organization can turn auto-connect on
 *   by itself: its assertions reach only accounts made under its own
 *   issuer, since every account is keyed within its issuer and never
 *   joined across issuers or to a Google or GitHub account
 *   (ema/ema-ops.ts's accountKey).
 * - **An organization's own identity provider's**, trusted only once
 *   the maintainer registers it (`review issuer add`).
 */

/** Where Claude's issuers live, and their exact form. */
export const CLAUDE_ISSUER_ORIGIN = "https://identity.anthropic.com";

/**
 * A Claude issuer, matched on the string as sent, never as parsed: an
 * upper-case host, a port, a dot segment or an escape is not Claude's
 * form, and a URL parser would make some of them Claude's. The id is
 * one path segment, which keeps out `/agents`, the issuer Anthropic
 * signs Claude Tag's agent tokens with for every organization at once.
 */
const CLAUDE_ISSUER =
  /^https:\/\/identity\.anthropic\.com\/issuers\/[A-Za-z0-9_-]{1,128}$/;

/** Which kind of issuer signed an assertion, and so whose account it reaches. */
type Kind = "claude" | "organization";

export function isClaudeIssuer(iss: string): boolean {
  return CLAUDE_ISSUER.test(iss);
}

export function kindOf(iss: string): Kind {
  return isClaudeIssuer(iss) ? "claude" : "organization";
}

/** The longest issuer URL kept, far past any identity provider's. */
const MAX_ISSUER = 512;

/**
 * Why an issuer URL cannot be registered, or nothing: it must be https,
 * written as a URL parser writes it back (so it is matched exactly, as
 * assertions carry it), with no credentials, query or fragment, and on
 * Anthropic's host only in Claude's form.
 */
export function issuerProblem(iss: string): string | undefined {
  if (iss.length > MAX_ISSUER) {
    return `an issuer URL is at most ${MAX_ISSUER} characters`;
  }
  const url = URL.parse(iss);
  if (url?.protocol !== "https:") {
    return "an issuer is an https URL";
  }
  if (url.username !== "" || url.password !== "") {
    return "an issuer URL has no credentials";
  }
  if (url.search !== "" || url.hash !== "" || /[?#]/.test(iss)) {
    return "an issuer URL has no query or fragment";
  }
  const written =
    url.pathname === "/" && !iss.endsWith("/") ? url.origin : url.href;
  if (written !== iss) {
    return `write the issuer as ${written}, exactly as its assertions name it`;
  }
  if (
    url.hostname === new URL(CLAUDE_ISSUER_ORIGIN).hostname &&
    !isClaudeIssuer(iss)
  ) {
    return "on identity.anthropic.com, only Claude's issuers, https://identity.anthropic.com/issuers/<id>";
  }
  return undefined;
}

/** An issuer, by its URL, exactly as its assertions' `iss` names it. */
interface IssuerRef {
  readonly issuer: string;
}

/** What the maintainer registers of an issuer. */
interface IssuerDef extends IssuerRef {
  /** The organization's name, for the maintainer's list. */
  readonly name: string;
  /**
   * The tenant id the organization's admin entered in Claude, if one
   * was given: assertions must then carry it as `aud_tenant`. VizMode
   * has no tenants of its own and asks for none.
   */
  readonly tenant: string | null;
}

interface IssuerVal extends IssuerDef {
  readonly registeredAt: number;
}

/**
 * What the maintainer has done about an issuer beyond registering it,
 * for any issuer, Claude's too: blocked it, or given someone who asks
 * to administer its organization's connection a code to prove it by.
 * They enter the code as the Tenant ID in Claude's auto-connect setup,
 * and the next assertion carries it as `aud_tenant`, which only
 * someone who can edit that setup can cause (PLAN.md, decision 11).
 */
interface IssuerStanding extends IssuerRef {
  /** When its assertions began to be refused; null while trusted. */
  readonly blockedAt: number | null;
  /** The code to prove administration by, while one is outstanding. */
  readonly proofCode: string | null;
  /**
   * Whom the code was given to, as the maintainer noted them: kept while
   * the code works, and once it is entered, until the organization's
   * record is removed (issuer-domain.ts).
   */
  readonly proofContact: string | null;
  readonly proofIssuedAt: number | null;
  /** When an assertion first carried the code. */
  readonly provenAt: number | null;
}

/** How long a proof code works once given. */
export const PROOF_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** What an assertion's issuer said of it, once spent (issuer-domain.ts). */
type Admission =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "blocked" | "unregistered" | "tenant" | "replayed";
    };

/** Whether the issuer may make another account now, and if not, when. */
type AccountAdmission =
  | { readonly ok: true }
  | { readonly ok: false; readonly retryAfterSeconds: number };

export type {
  Kind,
  IssuerRef as Ref,
  IssuerDef as Def,
  IssuerVal as Val,
  IssuerStanding as Standing,
  Admission,
  AccountAdmission,
};
