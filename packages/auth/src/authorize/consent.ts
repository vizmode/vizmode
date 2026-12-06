/**
 * The consent page. It shows what MCP's authorization and its security
 * guidance ask, in the shape people know from Google's and GitHub's:
 * the two parties side by side; the client's name, with its domain for
 * a client known by its metadata document, or a note that a registered
 * client's name is only what it says of itself; who is signed in, and
 * a way to switch; what the client will be able to do, in plain words;
 * a warning when the tokens go to this computer, where any program
 * could be listening; Deny and Allow; and the host either choice
 * returns to. Everything a client supplied is escaped, since a client
 * chooses it.
 */

import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import type { IconName } from "../page/page-marks.ts";
import { ICONS, SYMBOL_TILE } from "../page/page-marks.ts";
import { accountRow, clip, initial, page, providerName } from "../page/page.ts";
import type * as Person from "../person/person.ts";
import { escapeHtml } from "../util/http.ts";

/** What each scope lets a client do, in plain words. */
const GRANTS: Readonly<
  Record<
    string,
    { readonly icon: IconName; readonly title: string; readonly text: string }
  >
> = {
  explainers: {
    icon: "story",
    title: "Make and edit your stories",
    text: "Create stories in your VizMode account, change them turn by turn, and see what you do while they play.",
  },
  offline_access: {
    icon: "renew",
    title: "Stay connected",
    text: "Without asking you again, until it goes 30 days unused, and for a year at most.",
  },
};

/**
 * Where the browser goes once the form is answered: the client's
 * redirect URI. A browser holds a form's redirects to the page's
 * form-action, so the consent page alone allows this one target, as a
 * CSP source: an http(s) origin, or a native app's private-use scheme.
 * A host CSP cannot write, such as an IPv6 literal, allows nothing.
 */
export function formTarget(redirectUri: string): string[] {
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return [];
  }
  if (url.protocol === "http:" || url.protocol === "https:") {
    return /^https?:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(url.origin)
      ? [url.origin]
      : [];
  }
  return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) ? [url.protocol] : [];
}

export function consentPage(o: {
  readonly details: ConsentDescription;
  readonly handle: string;
  readonly headers: Headers;
  readonly person: Person.Val;
  readonly scopes: readonly string[];
  /** This request, to come back to after signing in as someone else. */
  readonly returnTo: string;
}): Response {
  const d = o.details;
  const name = clip(d.clientName, 60);
  const app = escapeHtml(name);
  const credential =
    d.clientDomain === undefined
      ? `<p class="credential unverified">${ICONS.caution}<span><b>Unverified app.</b> VizMode cannot tell who made it, so its name is only what it says it is.</span></p>`
      : `<p class="credential verified">${ICONS.verified}<span>Published by <b>${escapeHtml(d.clientDomain)}</b></span></p>`;
  const grants = o.scopes
    .map((s) => {
      const g = GRANTS[s];
      return g === undefined
        ? `<li>${ICONS.story}<p><b>${escapeHtml(s)}</b></p></li>`
        : `<li>${ICONS[g.icon]}<p><b>${escapeHtml(g.title)}</b><span>${escapeHtml(g.text)}</span></p></li>`;
    })
    .join("\n");
  const real = o.person.provider === "google" || o.person.provider === "github";
  const provider = escapeHtml(providerName(o.person.provider));
  const never = real
    ? `It will not get your ${provider} password, or anything else from your ${provider} account.`
    : "It will not get your password, or anything else from the account you signed in with.";
  const local = d.redirectIsLoopback
    ? `<div class="note attention with-icon" role="note">${ICONS.computer}<p><b>This sends access to a program on this computer</b><span>Any program running here can use any name. Allow only if you just started connecting from an app on this computer.</span></p></div>`
    : "";
  return page({
    title: `Allow ${name} to use VizMode?`,
    headers: o.headers,
    formTargets: formTarget(d.redirectUri),
    body: `<div class="parties" aria-hidden="true"><span class="party"><span class="monogram">${escapeHtml(initial(name))}</span></span><span class="joint"><i></i><i></i><i></i></span><span class="party">${SYMBOL_TILE}</span></div>
<h1 class="title">Allow ${app} <span class="unsaid">to use your VizMode account?</span></h1>
${credential}
<form method="post" action="/authorize">
<input type="hidden" name="handle" value="${escapeHtml(o.handle)}">
<input type="hidden" name="return_to" value="${escapeHtml(o.returnTo)}">
${accountRow(o.person, '<button class="linkish" formaction="/signout">Switch<span class="vh"> account</span></button>')}
<section class="grants" aria-labelledby="grants">
<h2 id="grants">${app} will be able to</h2>
<ul>
${grants}
<li class="never">${ICONS.lock}<p>${never}</p></li>
</ul>
</section>
${local}
<div class="actions">
  <button class="button" name="decision" value="deny">Deny</button>
  <button class="button primary" name="decision" value="approve">Allow</button>
</div>
<p class="destination">Either way, you go back to <b>${escapeHtml(d.redirectHost)}</b>.</p>
</form>`,
  });
}
