/**
 * The order in which the views of several turns play. Kept free of
 * imports: the viewer bundles it.
 */

/** When a turn's view last appeared, started playing, and finished. */
export interface TurnTimes {
  readonly opened?: string;
  readonly played?: string;
  readonly ended?: string;
}

/** How long a view waits for the view of the turn above to appear. */
export const ABOVE_GRACE = 4000;

/**
 * Whether a view should hold its new turn while the turn above plays.
 *
 * When Claude commits several turns in one reply, the host makes a view
 * for each, often all at once and long after the commits, and the views
 * cannot see each other. Each reports to the server when it appears, plays
 * and ends, so a view holds while the turn above is playing, or its view
 * is up and has yet to play, or may still be appearing. It never holds for
 * a turn nobody is going to play.
 *
 * `now` and `since` (when this view began to wait) are epoch ms;
 * `duration` is the turn above's length in seconds.
 */
export function holdForTurnAbove(
  above: TurnTimes | undefined,
  o: {
    readonly now: number;
    readonly since: number;
    readonly duration: number;
  },
): boolean {
  const time = (s: string | undefined) =>
    s === undefined ? null : Date.parse(s);
  const played = time(above?.played);
  const ended = time(above?.ended);
  const opened = time(above?.opened);
  if (played !== null) {
    // Playing, or paused not long ago; a turn left paused stops holding.
    return (
      (ended === null || ended < played) &&
      o.now - played < (o.duration + 15) * 1000
    );
  }
  if (opened !== null && o.now - opened < 10 * 60_000) {
    // Its view is up and will play first, perhaps after its own wait.
    return true;
  }
  return o.now - o.since < ABOVE_GRACE;
}
