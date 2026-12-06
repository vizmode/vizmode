/** HTTP errors a route throws, answered with their status. */

export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

/** The answer for an error a route threw: its own status, or a 500. */
export function toHttpErrorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return new Response(error.message, {
      status: error.status,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return new Response("internal error", { status: 500 });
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
