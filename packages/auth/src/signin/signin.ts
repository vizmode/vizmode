/**
 * Sign-in through a provider: Google and GitHub, and in local
 * development a stand-in that speaks the same OAuth and OpenID Connect.
 * Our own code, after MSL's LoginProvider and encrypted-state flow,
 * with the state bound to the browser that began it, a verified email
 * required, and the places sign-in may return to fixed.
 */

import type { Profile } from "../person/person.ts";

/** An OAuth 2.0 provider, as the flow uses one. */
interface Provider {
  readonly name: "google" | "github" | "standin";
  /** On the button: "Continue with …". */
  readonly label: string;
  readonly authorizeEndpoint: string;
  readonly tokenEndpoint: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly scope: string;
  /** Further parameters for the authorization request. */
  readonly authorizeParams?: Readonly<Record<string, string>>;
  /**
   * How the provider is reached for the code exchange and the profile:
   * the network for Google and GitHub, the stand-in's handler in this
   * Worker for the stand-in, as Requests and Responses either way.
   */
  readonly fetch: (request: Request) => Promise<Response>;
  /**
   * Who the access token belongs to. Throws an HttpError a person can
   * read when the provider will not vouch for a verified email.
   */
  profile(tokens: TokenResponse): Promise<Profile>;
}

/** A provider's answer to the code exchange (RFC 6749 §5.1). */
interface TokenResponse {
  readonly access_token: string;
  readonly token_type: string;
  readonly expires_in?: number;
  readonly scope?: string;
  readonly id_token?: string;
}

/**
 * Where sign-in goes once it is done: the authorization request that
 * sent the browser here, on this origin; a page of the site's, whose
 * origin shares this one's cookies (in production it is this origin);
 * or a viewer's origin, which gets a code for the browser holding the
 * verifier of `challenge`.
 */
type Return =
  | { readonly kind: "authorize"; readonly url: string }
  | { readonly kind: "site"; readonly url: string }
  | {
      readonly kind: "viewer";
      readonly url: string;
      readonly challenge: string;
    };

/**
 * What travels through the provider and back as `state`, sealed: the
 * provider, the PKCE verifier for its code, where to return, and the
 * digest of the binding cookie the browser that began it holds.
 */
interface FlowState {
  readonly provider: Provider["name"];
  readonly verifier: string;
  readonly back: Return;
  /** Names the binding cookie, so flows in two tabs keep their own. */
  readonly flow: string;
  readonly binding: string;
  readonly began: number;
}

export type { Provider, TokenResponse, Return, FlowState };
