/** HTTP errors a route throws, and the answers and headers it gives. */

import type { IconName } from "../page/page-marks.ts";

/**
 * What a person reads when a request stops: what happened, and what to
 * do about it, in the brand's voice (brand/README.md). The words live
 * in page/problems.ts; the page that shows them is page/problem-page.ts.
 */
export interface Problem {
  /** The icon beside the heading. */
  readonly icon?: IconName;
  /** The heading: what happened, in a few words. */
  readonly title: string;
  /** What happened, and why when that helps. */
  readonly what: string;
  /** What to do now. */
  readonly next: string;
  /** A way to do it from the page: a link on this origin. */
  readonly action?: { readonly href: string; readonly label: string };
  /** The words of the request's own error, for the developer of the app. */
  readonly detail?: string;
  /** Seconds to wait before trying again, sent as Retry-After. */
  readonly retryAfter?: number;
}

export class HttpError extends Error {
  readonly status: number;
  readonly problem: Problem;

  constructor(status: number, problem: Problem | string) {
    const p: Problem =
      typeof problem === "string"
        ? { title: "VizMode stopped this request", what: problem, next: "" }
        : problem;
    super(p.next === "" ? p.what : `${p.what} ${p.next}`);
    this.name = "HttpError";
    this.status = status;
    this.problem = p;
  }

  /** The same error, with a way forward from its page. */
  withAction(action: NonNullable<Problem["action"]>): HttpError {
    return new HttpError(this.status, { ...this.problem, action });
  }
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

/** Text from anywhere, made safe to put in HTML text or a quoted attribute. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Headers every page here carries: never framed (a sign-in or consent
 * page in a frame invites clickjacking), never cached or measured, no scripts at
 * all, fonts and images from this origin only, and forms that post
 * only to this origin, or to `formTargets`: the one client redirect a
 * consent page's form is answered with, since a browser holds a form's
 * redirect to form-action too.
 */
export function pageHeaders(
  headers = new Headers(),
  formTargets: readonly string[] = [],
): Headers {
  headers.set("content-type", "text/html; charset=utf-8");
  // no-transform also keeps Cloudflare's edge from injecting its
  // analytics beacon: these pages count no one.
  headers.set("cache-control", "no-store, no-transform");
  headers.set(
    "content-security-policy",
    [
      "default-src 'none'",
      "style-src 'unsafe-inline'",
      "img-src 'self'",
      "font-src 'self'",
      `form-action ${["'self'", ...formTargets].join(" ")}`,
      "frame-ancestors 'none'",
      "base-uri 'none'",
    ].join("; "),
  );
  headers.set("x-frame-options", "DENY");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  return headers;
}

/** A redirect carrying `headers`, such as the cookies it sets. */
export function redirect(location: string, headers = new Headers()): Response {
  headers.set("location", location);
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 302, headers });
}
