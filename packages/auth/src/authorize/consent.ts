/**
 * The consent page. It shows what MCP's authorization and its security
 * guidance ask: the client's name, and its domain for a client known
 * by its metadata document, since a registered client's name is only
 * what it says of itself; the host the tokens go to, with a warning
 * when that is this computer, where any program could be listening;
 * who is signed in; and what is granted. Everything a client supplied
 * is escaped, since a client chooses it.
 */

import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import type * as Person from "../person/person.ts";
import { escapeHtml, page } from "../util/http.ts";

const SCOPE_TEXT: Readonly<Record<string, string>> = {
  explainers:
    "Make, change and read your VizMode explainers, and see what you do in them",
  offline_access: "Stay connected until you disconnect it",
};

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
  const name = escapeHtml(d.clientName);
  const who =
    d.clientDomain === undefined
      ? '<p class="muted">This app registered itself, so its name is only what it says it is.</p>'
      : `<p>Published by <strong>${escapeHtml(d.clientDomain)}</strong>.</p>`;
  const local = d.redirectIsLoopback
    ? `<p class="warn"><strong>This sends access to a program on your computer.</strong> Continue only if you just started connecting VizMode from it.</p>`
    : "";
  const scopes = o.scopes
    .map((s) => `<li>${escapeHtml(SCOPE_TEXT[s] ?? s)}</li>`)
    .join("\n");
  return page(
    `Allow ${d.clientName} to use VizMode?`,
    `${who}
<p>Access will be sent to <strong>${escapeHtml(d.redirectHost)}</strong>.</p>
${local}
<p>It will be able to:</p>
<ul>
${scopes}
</ul>
<p class="muted">Signed in as ${escapeHtml(o.person.email)}.</p>
<form method="post" action="/authorize" class="row">
  <input type="hidden" name="handle" value="${escapeHtml(o.handle)}">
  <button class="primary" name="decision" value="approve">Allow ${name}</button>
  <button name="decision" value="deny">Deny</button>
</form>
<form method="post" action="/signout">
  <input type="hidden" name="return_to" value="${escapeHtml(o.returnTo)}">
  <p class="muted">Not you? <button>Use another account</button></p>
</form>`,
    200,
    o.headers,
  );
}
