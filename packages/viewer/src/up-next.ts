/**
 * Up next, as the page around a player sends it (relay.ts): the stories
 * after one in its series. Plain data and its checks, with no browser in
 * them, so a server building a page may name them too.
 */

/**
 * The story that follows this one in its series, as the page around the
 * frame offers it at the story's end (Up next): its title, where it
 * stands ("Up next · 4 of 8"), its length, and its poster as a data:
 * URL, since the frame can fetch nothing. Nothing plays it by itself:
 * the frame asks the page to go there only when the person presses
 * Play next.
 */
export interface UpNext {
  readonly title: string;
  readonly label: string;
  /** Its length as a player shows it ("4:33"), or null where unknown. */
  readonly length: string | null;
  /** Its poster, as a data: URL; null for none. */
  readonly poster: string | null;
}

/** The most stories Up next offers: the next, and two after it. */
export const UP_NEXT_MOST = 3;

/**
 * The stories Up next offers from what the page sent, the next first:
 * `{"stories": [...]}`, each an UpNext, up to UP_NEXT_MOST; or, from a
 * page built before there were several, the one UpNext alone. Anything
 * else offers none.
 */
export function upNextsOf(value: unknown): UpNext[] {
  const list =
    value !== null &&
    typeof value === "object" &&
    Array.isArray((value as { stories?: unknown }).stories)
      ? (value as { stories: unknown[] }).stories
      : [value];
  const out: UpNext[] = [];
  for (const item of list.slice(0, UP_NEXT_MOST)) {
    const one = upNextOf(item);
    if (one === null) {
      break;
    }
    out.push(one);
  }
  return out;
}

/** An UpNext from what the page sent, or null for anything else. */
export function upNextOf(value: unknown): UpNext | null {
  if (value === null || typeof value !== "object") {
    return null;
  }
  const { title, label, length, poster } = value as Record<string, unknown>;
  const text = (s: unknown, most: number): s is string =>
    typeof s === "string" && s.length > 0 && s.length <= most;
  if (!text(title, 200) || !text(label, 80)) {
    return null;
  }
  return {
    title,
    label,
    length: text(length, 16) ? length : null,
    poster:
      typeof poster === "string" &&
      poster.startsWith("data:image/") &&
      poster.length <= 4_000_000
        ? poster
        : null,
  };
}
