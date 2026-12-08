/**
 * Every page and state sign-in and consent can show, rendered by the
 * same functions the Worker calls, with the data each needs: for the
 * rendering tests (pages.test.ts) and for the browser check that looks
 * at each in Chrome and WebKit (../e2e/pages.e2e.ts).
 */

import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import { consentPage } from "../src/authorize/consent.ts";
import { problemPage } from "../src/page/problem-page.ts";
import * as problems from "../src/page/problems.ts";
import type * as Person from "../src/person/person.ts";
import type { Offer, Purpose } from "../src/signin/signin-pages.ts";
import {
  homePage,
  signedOutPage,
  signinPage,
  workCardPage,
} from "../src/signin/signin-pages.ts";
import { standinPage } from "../src/standin/standin-page.ts";
import type { Problem } from "../src/util/http.ts";

export interface State {
  /** A file name: what the state is. */
  readonly name: string;
  readonly render: () => Response;
}

/** Where the e2e's consent forms are answered: the client's redirect. */
export const LOOPBACK_REDIRECT = "http://127.0.0.1:33418/callback";
export const HTTPS_REDIRECT = "https://app.client.example/oauth/callback";
/** A viewer's origin, where the stand-in's form may end up. */
export const VIEWER_ORIGIN = "http://localhost:38787";

const ada: Person.Val = {
  personId: "p-ada",
  provider: "google",
  subject: "1",
  email: "ada.lovelace@example.com",
  name: "Ada Lovelace",
  createdAt: 0,
  signedInAt: 0,
};

const grace: Person.Val = {
  personId: "p-grace",
  provider: "github",
  subject: "2",
  email: "grace@example.com",
  name: null,
  createdAt: 0,
  signedInAt: 0,
};

/** A member of an organization's, whom auto-connect made a work account. */
const alex: Person.Val = {
  personId: "a".repeat(32),
  provider: "claude",
  subject: "https://identity.anthropic.com/issuers/iss_acme#alex@acme.com",
  email: "alex@acme.com",
  name: null,
  createdAt: 0,
  signedInAt: 0,
};

/** A sign-in link's code, as the work card carries it. */
const CODE = `${"a".repeat(32)}.${"c".repeat(43)}`;

const RETURN = "/signin?return_to=http%3A%2F%2Flocalhost%3A8788%2Fauthorize";

function offers(...names: Offer["name"][]): Offer[] {
  const labels = {
    google: "Google",
    github: "GitHub",
    standin: "the stand-in",
  } as const;
  return names.map((name) => ({
    name,
    label: labels[name],
    href: `/signin/${name}?return_to=x`,
  }));
}

function consent(
  details: Partial<ConsentDescription>,
  person: Person.Val,
  scopes: string[],
  /** A registered client: no domain vouches for it. */
  registered = false,
): () => Response {
  const { clientDomain, ...d }: ConsentDescription = {
    clientId: "https://claude.ai/oauth/claude-code-client-metadata",
    clientName: "Claude Code",
    clientDomain: "claude.ai",
    redirectUri: LOOPBACK_REDIRECT,
    redirectHost: "127.0.0.1",
    redirectIsLoopback: true,
    scope: scopes,
    ...details,
  };
  return () =>
    consentPage({
      details:
        registered || clientDomain === undefined ? d : { ...d, clientDomain },
      handle: "h4ndle-of-the-consent",
      headers: new Headers(),
      person,
      scopes,
      returnTo: "http://localhost:8788/authorize?client_id=x",
    });
}

function signin(purpose: Purpose, ...names: Offer["name"][]) {
  return () => signinPage(offers(...names), purpose);
}

function problem(status: number, p: Problem): () => Response {
  return () => problemPage(status, p);
}

const again = { href: RETURN, label: "Start again" };

export const STATES: readonly State[] = [
  {
    name: "signin-connect",
    render: signin(
      { kind: "connect", client: "Claude Code", domain: "claude.ai" },
      "google",
      "github",
    ),
  },
  {
    name: "signin-connect-unverified",
    render: signin(
      { kind: "connect", client: "Example Client" },
      "google",
      "github",
    ),
  },
  {
    name: "signin-stories",
    render: signin({ kind: "stories" }, "google", "github"),
  },
  {
    name: "signin-unknown",
    render: signin({ kind: "connect-unknown" }, "google", "github"),
  },
  {
    name: "signin-local",
    render: signin(
      { kind: "connect", client: "Claude Code", domain: "claude.ai" },
      "standin",
    ),
  },
  {
    name: "standin",
    render: () =>
      standinPage(
        new URLSearchParams({
          client_id: "vizmode-auth",
          redirect_uri: "http://localhost:8788/signin/standin/callback",
          response_type: "code",
          state: "s",
          code_challenge: "c".repeat(43),
          code_challenge_method: "S256",
        }),
        VIEWER_ORIGIN,
      ),
  },
  {
    name: "consent-loopback",
    render: consent({}, ada, ["explainers", "offline_access"]),
  },
  {
    name: "consent-https",
    render: consent(
      {
        clientId: "https://client.example/oauth/metadata.json",
        clientName: "Example Notebook",
        clientDomain: "client.example",
        redirectUri: HTTPS_REDIRECT,
        redirectHost: "app.client.example",
        redirectIsLoopback: false,
      },
      grace,
      ["explainers"],
    ),
  },
  {
    name: "consent-unverified",
    render: consent(
      { clientId: "c1f0e2", clientName: "Registered Client" },
      ada,
      ["explainers", "offline_access"],
      true,
    ),
  },
  {
    name: "consent-hostile",
    render: consent(
      {
        clientId: "c-hostile",
        clientName:
          '<script>alert("x")</script> An app whose name runs on and on to push the page\'s own words out of sight',
      },
      {
        ...grace,
        email: '"><img src=x onerror=alert(1)>@example.com',
      },
      ["explainers", "offline_access"],
      true,
    ),
  },
  {
    name: "error-expired",
    render: problem(400, { ...problems.expired(), action: again }),
  },
  { name: "error-tampered", render: problem(400, problems.stateUnreadable()) },
  {
    name: "error-other-browser",
    render: problem(400, problems.otherBrowser()),
  },
  {
    name: "error-unverified-email",
    render: problem(403, { ...problems.unverified("GitHub"), action: again }),
  },
  {
    name: "error-canceled",
    render: problem(403, { ...problems.canceled("Google"), action: again }),
  },
  {
    name: "error-provider-refused",
    render: problem(403, {
      ...problems.providerRefused("Google"),
      action: again,
    }),
  },
  {
    name: "error-provider-down",
    render: problem(502, { ...problems.providerDown("GitHub"), action: again }),
  },
  {
    name: "error-code-refused",
    render: problem(400, { ...problems.codeRefused("Google"), action: again }),
  },
  { name: "error-bad-return", render: problem(400, problems.badReturn()) },
  { name: "error-no-return", render: problem(400, problems.noReturn()) },
  {
    name: "error-unknown-provider",
    render: problem(404, problems.unknownProvider()),
  },
  {
    name: "error-bad-client-request",
    render: problem(
      400,
      problems.badClientRequest(
        "Invalid redirect URI. The redirect URI provided does not match any registered URI for this client.",
      ),
    ),
  },
  {
    name: "error-client-unverifiable",
    render: problem(400, problems.clientUnverifiable("client.example")),
  },
  {
    name: "error-consent-stale",
    render: problem(400, problems.consentStale()),
  },
  {
    name: "error-signed-out-before-choosing",
    render: problem(400, problems.signedOutBeforeChoosing()),
  },
  {
    name: "error-signed-out-before-returning",
    render: problem(400, problems.signedOutBeforeReturning()),
  },
  { name: "error-rate-limited", render: problem(429, problems.rateLimited()) },
  { name: "error-no-providers", render: problem(503, problems.noProviders()) },
  {
    name: "error-not-configured",
    render: problem(500, problems.notConfigured("VIZMODE_AUTH_KEY")),
  },
  { name: "error-unexpected", render: problem(500, problems.unexpected()) },
  { name: "error-not-found", render: problem(404, problems.notFound()) },
  {
    name: "error-standin-refused",
    render: problem(
      400,
      problems.standinRefused("That redirect URI is not registered."),
    ),
  },
  {
    name: "signin-site",
    render: signin({ kind: "site" }, "google", "github"),
  },
  {
    name: "signin-connect-work",
    render: () =>
      signinPage(
        offers("google", "github"),
        { kind: "connect", client: "Claude Code", domain: "claude.ai" },
        alex,
      ),
  },
  {
    name: "work-card",
    render: () =>
      workCardPage({
        person: alex,
        organization: null,
        other: null,
        code: CODE,
        site: "http://localhost:4321",
      }),
  },
  {
    name: "work-card-switch",
    render: () =>
      workCardPage({
        person: alex,
        organization: null,
        other: ada,
        code: CODE,
        site: "http://localhost:4321",
      }),
  },
  {
    name: "work-card-organization",
    render: () =>
      workCardPage({
        person: { ...alex, provider: "organization", email: "" },
        organization: "Acme Corporation",
        other: null,
        code: CODE,
        site: "http://localhost:4321",
      }),
  },
  { name: "error-link-used", render: problem(400, problems.siteLinkUsed()) },
  {
    name: "error-link-expired",
    render: problem(400, problems.siteLinkExpired()),
  },
  {
    name: "error-link-unknown",
    render: problem(400, problems.siteLinkUnknown()),
  },
  {
    name: "error-work-account-gone",
    render: problem(410, problems.workAccountGone()),
  },
  {
    name: "error-organization-blocked",
    render: problem(403, problems.organizationBlocked()),
  },
  {
    name: "error-not-from-card",
    render: problem(403, problems.notFromCard()),
  },
  { name: "home-signed-in", render: () => homePage(ada) },
  { name: "home-signed-out", render: () => homePage(undefined) },
  { name: "signed-out", render: () => signedOutPage(new Headers()) },
];
