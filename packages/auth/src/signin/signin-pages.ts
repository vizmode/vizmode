/**
 * Sign-in's own pages: the choice of provider, the page after signing
 * out, and the page at the issuer's root, which says who is signed in
 * here until the site takes that address.
 */

import type { Account } from "../page/page.ts";
import { accountRow, clip, page, stateIcon } from "../page/page.ts";
import { GITHUB_MARK, GOOGLE_G, STANDIN_MARK } from "../page/page-marks.ts";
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
  | { readonly kind: "stories" };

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

export function signinPage(
  offered: readonly Offer[],
  purpose: Purpose,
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
  return page({
    title: "Sign in",
    preload: ["google-sans-500"],
    body: `<h1 class="title">${heading}</h1>
<p class="lede">${lede}</p>
<div class="providers">
${buttons}
</div>
<p class="fine">VizMode asks ${escapeHtml(from)} only for your name and verified email address.</p>`,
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
