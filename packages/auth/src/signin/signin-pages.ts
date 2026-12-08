/**
 * Sign-in's own pages: the choice of provider, the page after signing
 * out, and the page at the issuer's root, which says who is signed in
 * here until the site takes that address.
 */

import type { Account } from "../page/page.ts";
import {
  accountRow,
  breakableEmail,
  clip,
  page,
  stateIcon,
} from "../page/page.ts";
import {
  GITHUB_MARK,
  GOOGLE_G,
  ICONS,
  STANDIN_MARK,
} from "../page/page-marks.ts";
import { escapeHtml } from "../util/http.ts";

/** What a person is signing in for, as far as it is known. */
export type Purpose =
  | {
      readonly kind: "connect";
      /** The app's name: self-asserted unless `domain` is set. */
      readonly client: string;
      /** A metadata-document client's verified domain. */
      readonly domain?: string;
    }
  | { readonly kind: "connect-unknown" }
  | { readonly kind: "stories" }
  /** A page of the site's, such as My stories, signed out. */
  | { readonly kind: "site" };

/** A provider as the chooser offers it. */
export interface Offer {
  readonly name: "google" | "github" | "standin";
  /** As the button names it: "Google", "GitHub", "the stand-in". */
  readonly label: string;
  /** Where its button goes, on this origin. */
  readonly href: string;
}

const MARKS: Readonly<Record<Offer["name"], string>> = {
  google: GOOGLE_G,
  github: GITHUB_MARK,
  standin: STANDIN_MARK,
};

/**
 * How a work account reaches the site, said on sign-in's chooser for
 * the site, where a member whose session ended lands: they have no
 * Google or GitHub sign-in to choose.
 */
const FROM_CLAUDE =
  "Use VizMode through your organization’s Claude? Open it from Claude: in any story, choose Share, then Open on vizmode.ai.";

/**
 * Sign-in's chooser. `work` is the work account this browser is signed
 * in to, if any, which counts as signed out here (signin-flow.ts's
 * signedIn), and which signing in another way ends.
 */
export function signinPage(
  offered: readonly Offer[],
  purpose: Purpose,
  work?: Account,
): Response {
  let heading: string;
  let lede: string;
  if (purpose.kind === "connect") {
    const name = escapeHtml(clip(purpose.client, 60));
    heading = `Sign in <span class="unsaid">to connect ${name}</span>`;
    lede =
      purpose.domain === undefined
        ? `VizMode keeps the stories ${name} makes under your account.`
        : `VizMode keeps the stories ${name} makes under your account. The app is published by <b>${escapeHtml(purpose.domain)}</b>.`;
  } else if (purpose.kind === "stories") {
    heading = `Sign in <span class="unsaid">to see your stories</span>`;
    lede = "VizMode keeps the stories Claude makes for you under your account.";
  } else {
    heading = `Sign in <span class="unsaid">to VizMode</span>`;
    lede = "VizMode keeps the stories Claude makes for you under your account.";
  }
  const buttons = offered
    .map(
      (o) =>
        `<a class="provider${o.name === "standin" ? " plain" : ""}" href="${escapeHtml(o.href)}">${MARKS[o.name]}<span>Continue with ${escapeHtml(o.label)}</span></a>`,
    )
    .join("\n");
  const real = offered.filter((o) => o.name !== "standin").map((o) => o.label);
  const from =
    real.length === 0
      ? "the provider"
      : real.length === 1
        ? real[0]!
        : `${real.slice(0, -1).join(", ")} or ${real.at(-1)!}`;
  const signedInAtWork =
    work === undefined
      ? ""
      : `<div class="note with-icon" role="note">${ICONS.person}<p><b>This browser is signed in to your work account${work.email === "" ? "" : `, ${breakableEmail(work.email)}`}</b><span>Only your organization’s Claude connects it. Signing in here signs it out in this browser.</span></p></div>`;
  return page({
    title: "Sign in",
    preload: ["google-sans-500"],
    body: `<h1 class="title">${heading}</h1>
<p class="lede">${lede}</p>
${signedInAtWork}
<div class="providers">
${buttons}
</div>
<p class="fine">VizMode asks ${escapeHtml(from)} only for your name and verified email address.</p>
${purpose.kind === "site" ? `<p class="fine">${escapeHtml(FROM_CLAUDE)}</p>` : ""}`,
  });
}

/**
 * The card a sign-in link from Claude opens (signin-work.ts): whose
 * account this is, a warning for a link someone forwarded, the account
 * this browser leaves if it is signed in as someone else, and Continue,
 * the only thing here that signs in. It runs no script; Continue posts
 * the code back here.
 */
export function workCardPage(o: {
  /** The work account the link opens. */
  readonly person: Account;
  /** The organization's name, where the maintainer registered one. */
  readonly organization: string | null;
  /** Who this browser is signed in as now, if anyone else. */
  readonly other: Account | null;
  readonly code: string;
  /**
   * The site's origin, where Continue lands: a browser holds a form's
   * redirect to its page's form-action, and the site is another origin
   * wherever it is not the issuer's own, as in local development.
   */
  readonly site: string;
}): Response {
  const email = o.person.email;
  const heading =
    email === ""
      ? `Open VizMode <span class="unsaid">with your work account</span>`
      : `Open VizMode <span class="unsaid">as</span> ${breakableEmail(email)}`;
  const at =
    o.organization === null
      ? ""
      : ` at <b>${escapeHtml(clip(o.organization, 60))}</b>`;
  const other =
    o.other === null
      ? ""
      : `<div class="note with-icon" role="note">${ICONS.signedOut}<p><b>This browser is signed in as ${o.other.email === "" ? "another account" : breakableEmail(o.other.email)}</b><span>Continuing signs that account out here. Its stories stay as they are.</span></p></div>`;
  return page({
    title: email === "" ? "Open VizMode" : `Open VizMode as ${email}`,
    formTargets: [new URL(o.site).origin],
    body: `${stateIcon("person")}
<h1 class="title">${heading}</h1>
<p class="lede">Your work account${at}, through your organization’s Claude.</p>
<div class="note attention with-icon" role="note">${ICONS.caution}<p><b>Only continue if you opened this from Claude yourself</b><span>Whoever continues with this link is signed in to VizMode as you, for up to 8 hours. If someone sent it to you, close this page.</span></p></div>
${other}
<form method="post" action="/signin/claude">
<input type="hidden" name="code" value="${escapeHtml(o.code)}">
<div class="actions one">
  <button class="button primary">Continue</button>
</div>
</form>
<p class="destination">After 8 hours, open VizMode from Claude again.</p>`,
  });
}

/** After signing out, with nothing to go back to. */
export function signedOutPage(headers: Headers): Response {
  return page({
    title: "Signed out",
    headers,
    body: `${stateIcon("signedOut")}
<h1 class="title">You are signed out</h1>
<p class="lede">This browser is no longer signed in to VizMode.</p>
<p class="next">Apps you allowed, such as Claude, stay connected until their access ends. To connect one again, start from the app.</p>`,
  });
}

/** The issuer's root: who is signed in here, and a way out. */
export function homePage(who: Account | undefined): Response {
  if (who === undefined) {
    return page({
      title: "Not signed in",
      body: `${stateIcon("person")}
<h1 class="title">You are not signed in</h1>
<p class="lede">Connect VizMode from Claude, or from another app that uses MCP, and it brings you here to sign in.</p>`,
    });
  }
  return page({
    title: "Signed in",
    body: `${stateIcon("done")}
<h1 class="title">You are signed in</h1>
<p class="lede">The stories Claude makes for you through VizMode are kept under this account.</p>
${accountRow(who)}
<form method="post" action="/signout" class="actions one">
  <button class="button">Sign out</button>
</form>`,
  });
}
