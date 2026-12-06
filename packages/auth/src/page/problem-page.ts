/**
 * The page for a request that stopped: what happened, what to do, a
 * way to do it when there is one, and, folded away, the words of the
 * app's own error for whoever builds it.
 */

import type { Problem } from "../util/http.ts";
import { HttpError, escapeHtml } from "../util/http.ts";
import { page, stateIcon } from "./page.ts";
import { unexpected } from "./problems.ts";

export function problemPage(
  status: number,
  p: Problem,
  headers = new Headers(),
): Response {
  if (p.retryAfter !== undefined) {
    headers.set("retry-after", String(p.retryAfter));
  }
  const action =
    p.action === undefined
      ? ""
      : `<div class="actions one"><a class="button primary" href="${escapeHtml(p.action.href)}">${escapeHtml(p.action.label)}</a></div>`;
  const detail =
    p.detail === undefined
      ? ""
      : `<details class="detail"><summary>Details for the app’s developer</summary><code>${escapeHtml(p.detail)}</code></details>`;
  return page({
    title: p.title,
    status,
    headers,
    body: `${stateIcon(p.icon ?? "stop")}
<h1 class="title">${escapeHtml(p.title)}</h1>
<p class="lede">${escapeHtml(p.what)}</p>
${p.next === "" ? "" : `<p class="next">${escapeHtml(p.next)}</p>`}
${action}
${detail}`,
  });
}

/**
 * The answer for an error a route threw: its own page, or, for an
 * error nobody planned for, a page that says nothing of it.
 */
export function toHttpErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return problemPage(error.status, error.problem);
  }
  console.error(error);
  return problemPage(500, unexpected());
}
