/**
 * How the Account page's islands post their changes: a form post to
 * /account, answered as JSON (pages/account.astro), whose refusals come
 * back in the service's own sentences.
 */

/** What every island says when the post itself fails. */
export const UNAVAILABLE =
  "VizMode's account service did not answer. Try again in a minute.";

export async function postAccount<T>(
  fields: Readonly<Record<string, string>>,
): Promise<T> {
  const body = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    body.set(k, v);
  }
  const r = await fetch("/account", {
    method: "POST",
    body,
    headers: { accept: "application/json" },
  });
  if (!r.ok && r.status !== 400) {
    throw new Error(String(r.status));
  }
  return (await r.json()) as T;
}

/**
 * The window event the Account page sends as the person's handle
 * changes, with the new handle as its detail, so the header's account
 * menu names them by it at once.
 */
export const HANDLE_CHANGED = "vizmode:handle";

/**
 * A date as the Account page says it: "March 6, 2027". In UTC, as the
 * service counts holds, and so the same on the server that renders the
 * page as in the browser that hydrates it, wherever that is.
 */
export function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * The window event the Account page sends as the person's voice minutes
 * change, a purchase arriving or a code redeemed, with the menu's
 * minutes (credit-words.ts's MenuMinutes, null once neither low nor
 * out) as its detail, so the header's badge follows at once.
 */
export const MINUTES_CHANGED = "vizmode:minutes";

/**
 * The window event sent as the person turns "Narrate new beats" on or
 * off, in the account menu or on the Account page, with the setting as
 * its detail (a boolean), so the other follows at once.
 */
export const NARRATE_CHANGED = "vizmode:narrate";
