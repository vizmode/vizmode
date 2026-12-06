/** HTTP errors a route throws, and the answers and pages it gives. */

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

/**
 * The answer for an error a route threw: its own status and message
 * on a page, or a 500 that says nothing of what went wrong.
 */
export function toHttpErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return page(
      "Sign-in stopped",
      `<p>${escapeHtml(error.message)}</p>`,
      error.status,
    );
  }
  console.error(error);
  return page("Something went wrong", "<p>Please try again.</p>", 500);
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
 * page in a frame invites clickjacking), never cached, no scripts at
 * all, and forms that post only to this origin.
 */
export function pageHeaders(headers = new Headers()): Headers {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set(
    "content-security-policy",
    "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  );
  headers.set("x-frame-options", "DENY");
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  return headers;
}

/** A small page, its body already escaped by the caller. */
export function page(
  title: string,
  body: string,
  status = 200,
  headers?: Headers,
): Response {
  return new Response(
    `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · VizMode</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { max-width: 30rem; margin: 4rem auto; padding: 0 1.25rem; line-height: 1.5; }
  h1 { font-size: 1.35rem; }
  .warn { border-left: 3px solid #d97706; padding-left: 0.75rem; }
  form.row { display: flex; gap: 0.5rem; margin-top: 1.5rem; }
  button, .button { font: inherit; padding: 0.5rem 1rem; border-radius: 0.375rem;
    border: 1px solid #8884; background: none; color: inherit; cursor: pointer;
    text-decoration: none; display: inline-block; }
  button.primary { background: #2563eb; border-color: #2563eb; color: white; }
  label { display: block; margin: 0.75rem 0 0.25rem; }
  input[type=email], input[type=text] { font: inherit; width: 100%; padding: 0.4rem; box-sizing: border-box; }
  ul.providers { list-style: none; padding: 0; }
  ul.providers li { margin: 0.5rem 0; }
  .muted { opacity: 0.7; font-size: 0.9rem; }
</style>
<h1>${escapeHtml(title)}</h1>
${body}
</html>
`,
    { status, headers: pageHeaders(headers) },
  );
}

/** A redirect carrying `headers`, such as the cookies it sets. */
export function redirect(location: string, headers = new Headers()): Response {
  headers.set("location", location);
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 302, headers });
}
