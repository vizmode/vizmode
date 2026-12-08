/**
 * How the details dialogs, a story's (DetailsDialog.tsx) and a
 * series' (SeriesDetailsDialog.tsx), say where a field stands against
 * its limit: counted down near the end, and past it, how far, in the
 * attention tone.
 */

import type { FieldStatus } from "@vizmode/ui/react";

/** How near its limit a field starts to count down. */
export const COUNT_FROM = 20;

/**
 * Where a field stands against its limit: over it, in the attention
 * tone, with how far; or null.
 */
export function overBy(
  text: string,
  limit: number,
  what: string,
): FieldStatus | null {
  const over = text.trim().length - limit;
  return over > 0
    ? {
        tone: "attention",
        text: `${over} ${over === 1 ? "character" : "characters"} too long: a ${what} can be up to ${limit}.`,
      }
    : null;
}

/** How many characters are left, near the limit; null further off. */
export function left(text: string, limit: number): string | null {
  const n = limit - text.trim().length;
  return n >= 0 && n <= COUNT_FROM
    ? `${n} ${n === 1 ? "character" : "characters"} left.`
    : null;
}
