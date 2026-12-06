/**
 * Cookies, always `__Host-`: Secure, for this host alone and its whole
 * path, so no other host under the same domain can set or read them.
 * Browsers keep Secure cookies on http://localhost too, which is how
 * local development works (Chrome and Firefox; Safari does not).
 */

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (header === null) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === name) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

export interface CookieOptions {
  /** Seconds; 0 clears the cookie. */
  readonly maxAge: number;
  /**
   * Lax lets the cookie ride a top-level navigation from another site,
   * as a provider's redirect back is, and never a cross-site POST or
   * subresource. Strict is for cookies only this site's own pages need.
   */
  readonly sameSite?: "Lax" | "Strict";
}

export function hostCookie(
  name: string,
  value: string,
  options: CookieOptions,
): string {
  if (!name.startsWith("__Host-")) {
    throw new Error(`cookie ${name} is not a __Host- cookie`);
  }
  return [
    `${name}=${value}`,
    "Path=/",
    "Secure",
    "HttpOnly",
    `SameSite=${options.sameSite ?? "Lax"}`,
    `Max-Age=${options.maxAge}`,
  ].join("; ");
}

export function clearCookie(name: string): string {
  return hostCookie(name, "", { maxAge: 0 });
}
