/**
 * Whether a form post came from a page of ours, for the posts that
 * change who a browser is signed in as. The session cookie is
 * SameSite=Lax, so another site's post arrives without it, but the
 * answer's Set-Cookie still lands: another site could sign a person in
 * as someone else, or out, with a form, were these not checked.
 */

/**
 * Whether the post came from one of `origins`: its Origin is one of
 * them, or, where a browser sends none, Sec-Fetch-Site says it came
 * from this origin. A post with neither header is refused: every
 * browser that runs forms sends one or the other.
 */
export function postedFrom(
  request: Request,
  origins: readonly string[],
): boolean {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (origin !== null && origin !== "null") {
    return (
      origins.some((o) => new URL(o).origin === origin) && site !== "cross-site"
    );
  }
  return site === "same-origin";
}
