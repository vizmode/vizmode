/** Where a redirect on this origin may go. */

/**
 * A place on this origin to return to, or its root: never another
 * origin. Judged by where the URL parser lands, not by the text, since
 * the parser drops tabs and newlines and reads `\` as `/`, so that
 * `/\t/evil.example` is `//evil.example`, another host.
 */
export function localPath(origin: string, to: string | null): string {
  const home = new URL("/", origin);
  if (to === null || !to.startsWith("/")) {
    return home.toString();
  }
  try {
    const there = new URL(to, origin);
    return there.origin === home.origin ? there.toString() : home.toString();
  } catch {
    return home.toString();
  }
}
