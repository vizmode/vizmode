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
 * The host makes a view for each reply that shows the scene (and, in
 * conversations from before replies had views, for each turn), often
 * all at once and long after the commits, and the views cannot see each
 * other. Each reports to the server when it appears, plays and ends, so
 * a view holds while the turn above is playing, or its view is up and
 * has yet to play, or may still be appearing. It never holds for a turn
 * nobody is going to play. For a reply's view, the turn above is the
 * reply above, taken as one turn by `replyTimes`.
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

/**
 * A reply's view as one turn, for the view of the reply after it to
 * wait on: it opened when its view appeared, played when it last started
 * one of its beats, and ended when its last beat did. Between two of its
 * beats it is still playing, so the next reply's view never starts in
 * the moment between one beat's end and the next one's start.
 *
 * `beats` are the times of the reply's own beats, in story order.
 */
export function replyTimes(
  beats: readonly (TurnTimes | undefined)[],
  opened: string | undefined,
): TurnTimes {
  let played: string | undefined;
  for (const b of beats) {
    if (
      b?.played !== undefined &&
      (played === undefined || b.played > played)
    ) {
      played = b.played;
    }
  }
  const ended = beats.at(-1)?.ended;
  return {
    ...(opened === undefined ? {} : { opened }),
    ...(played === undefined ? {} : { played }),
    ...(ended === undefined ? {} : { ended }),
  };
}
