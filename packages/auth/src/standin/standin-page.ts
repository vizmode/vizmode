/**
 * The stand-in's sign-in form: the email and name to sign in as, and
 * whether the email counts as verified. Only ever on this computer
 * (standin.ts), drawn with the same care as the pages it stands in for.
 */

import { page } from "../page/page.ts";
import { escapeHtml } from "../util/http.ts";

/** The client's request, carried through the form as it came. */
const CARRIED = [
  "client_id",
  "redirect_uri",
  "response_type",
  "state",
  "code_challenge",
  "code_challenge_method",
] as const;

export function standinPage(
  params: URLSearchParams,
  viewerOrigin: string,
): Response {
  const carried = CARRIED.map(
    (name) =>
      `<input type="hidden" name="${name}" value="${escapeHtml(params.get(name) ?? "")}">`,
  ).join("\n");
  return page({
    title: "Stand-in sign-in",
    // The form's answer goes through sign-in's callback on to the
    // authorization endpoint, or to a viewer's callback on vizmode-mcp's
    // origin, and a browser holds those redirects to form-action too.
    formTargets: [new URL(viewerOrigin).origin],
    body: `<p class="badge attention">Stand-in · this computer only</p>
<h1 class="title">Sign in <span class="unsaid">as anyone</span></h1>
<p class="lede">This provider stands in for Google and GitHub while VizMode runs on this computer. It signs in as whatever email you type.</p>
<form method="post">
${carried}
<div class="field"><label for="email">Email</label><input id="email" type="email" name="email" required autocomplete="off" spellcheck="false" value="ada@example.com"></div>
<div class="field"><label for="name">Name</label><input id="name" type="text" name="name" autocomplete="off" value="Ada"></div>
<label class="check"><input type="checkbox" name="verified" value="1" checked><span><b>The email is verified</b><span>Clear this to see sign-in refuse an unverified email.</span></span></label>
<div class="actions one">
<button class="button primary" name="decision" value="allow">Sign in</button>
<button class="button" name="decision" value="deny" formnovalidate>Cancel</button>
</div>
</form>`,
  });
}
