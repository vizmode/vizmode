/**
 * The person's account, as the Account page changes it (pages/
 * account.astro): their handle, the name they are credited by, and
 * deleting the account. Kept apart from the page so the tests can read
 * it without a Worker.
 *
 * Every change is a post from the site's own page, by the person
 * signed in there. Astro refuses a form posted from another site
 * (`security.checkOrigin`), and the session cookie is SameSite=Lax, so
 * another site's post arrives signed out; `fromThisSite` refuses any
 * post that does not say it came from this site at all, whatever its
 * content type, before anything is read.
 */

import type { Deletion } from "./contract/contract.ts";
import type { Env } from "./env.ts";
import { SESSION_COOKIE } from "./session.ts";
import { storiesOf } from "./stories.ts";

/**
 * Whether a post came from one of this site's own pages: its Origin is
 * this site's, or, where a browser sends no Origin, its Sec-Fetch-Site
 * says same-origin. A post that says neither is refused: every browser
 * this site supports sends one or the other.
 */
export function fromThisSite(request: Request, env: Env): boolean {
  const site = new URL(env.VIZMODE_ORIGIN).origin;
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (origin !== null && origin !== "null") {
    return (
      origin === site && (fetchSite === null || fetchSite === "same-origin")
    );
  }
  return fetchSite === "same-origin";
}

/** The session token the request's cookie holds, if any. */
export function sessionToken(request: Request): string | undefined {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq !== -1 && part.slice(0, eq).trim() === SESSION_COOKIE) {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

/** The session cookie, cleared: the account it named is gone. */
export function clearedSession(): string {
  return `${SESSION_COOKIE}=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax`;
}

/** What the person is told when deleting stopped before it was done. */
export const NOT_DELETED =
  "Your account couldn't be deleted just now. Try again in a minute; anything already deleted stays deleted.";

/**
 * Deletes the account of the person signed in with `token`, in the
 * order that leaves them able to try again should any step fail:
 *
 * 1. Their stories and everything else the stories service keeps of
 *    them (its deleteAccount), while they are still signed in, so a
 *    failure here leaves them signed in to try again.
 * 2. Their sign-in (vizmode-auth's closeAccount, which takes the
 *    session itself as proof): every browser, every assistant's access,
 *    and who they are.
 * 3. The stories service once more, which finds nothing unless an
 *    assistant made something in the moment between the two, and then
 *    deletes that too: after step 2 no assistant reaches VizMode as
 *    them again. It runs this last sweep again on its own until it
 *    succeeds, since the person, signed out for good, can't.
 */
export async function closeAccount(
  env: Env,
  personId: string,
  token: string,
): Promise<Deletion> {
  const stories = storiesOf(env);
  const first = await stories.deleteAccount(personId);
  if (!first.ok) {
    return first;
  }
  if (!(await env.AUTH.closeAccount(token))) {
    return { ok: false, problems: [NOT_DELETED] };
  }
  const after = await stories
    .deleteAccount(personId, true)
    .catch((err: unknown) => {
      console.error(err);
      return { ok: false } as const;
    });
  if (!after.ok) {
    // The stories service runs it again until it succeeds.
    console.error("vizmode: an account's last sweep will run again");
  }
  return { ok: true };
}
