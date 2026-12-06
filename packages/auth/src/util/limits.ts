/**
 * Rate limits, per address, on the routes a stranger can call at will:
 * sign-in, the token endpoint, registration. Workers' rate limiting is
 * per location and approximate, which is what this needs: to make
 * guessing and flooding slow, not to meter anyone exactly.
 */

import { HttpError } from "./http.ts";

/** The address a request came from, as Cloudflare saw it. */
export function addressOf(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

export async function limited(
  limiter: RateLimit,
  request: Request,
  key = addressOf(request),
): Promise<void> {
  const { success } = await limiter.limit({ key });
  if (!success) {
    throw new HttpError(
      429,
      "Too many attempts. Wait a minute, then try again.",
    );
  }
}

/** The same, as the OAuth error a token or registration client reads. */
export async function limitedOAuth(
  limiter: RateLimit,
  request: Request,
): Promise<Response | undefined> {
  const { success } = await limiter.limit({ key: addressOf(request) });
  if (success) {
    return undefined;
  }
  return new Response(
    JSON.stringify({
      error: "temporarily_unavailable",
      error_description: "too many requests; retry in a minute",
    }),
    {
      status: 429,
      headers: {
        "content-type": "application/json",
        "retry-after": "60",
        "cache-control": "no-store",
      },
    },
  );
}
