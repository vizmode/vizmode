/**
 * How the gallery ranks its stories, by the votes and views people give
 * them: the scores both implementations of the contract compute
 * (vizmode-mcp's PublicDomain, in its snapshots, and the fixtures, in
 * memory), so the two order the gallery alike.
 *
 * Three orders, as the gallery's sort offers them:
 *
 * - **Popular**, the default: how well liked a story is, decayed by
 *   its age, in the manner of Hacker News's front page and Reddit's
 *   "hot", so that new stories get their turn and a well-liked one
 *   keeps its place for weeks, not for ever.
 * - **Top**: how well liked, of all time: the lower bound of the
 *   Wilson score interval on its votes.
 * - **Newest**: the order of publishing, newest first.
 *
 * Search ranks by how well a story matches (search.ts) and breaks ties
 * by the order chosen, Popular unless another is.
 *
 * **How well liked: the Wilson lower bound.** A story's thumbs up and
 * down are a sample of what everyone who watched it thought. The
 * fraction of thumbs up alone ranks one vote of one up (100%) above
 * ninety-nine up and one down (99%); the difference alone ranks a
 * story many people disliked as much as they liked above one a few
 * people only liked. The lower bound of the 95% Wilson interval asks
 * instead how high the true fraction surely is, given the votes so
 * far: 0.21 for one up, 0.44 for three up, 0.95 for ninety-nine up and
 * one down. A story with no votes scores 0. Evan Miller's "How Not To
 * Sort By Average Rating" (2009) is the usual account. Its upper
 * bound, how high the fraction could still be, breaks Top's ties, so a
 * story nobody voted on stays above one only voted down.
 *
 * **Views count lightly, beneath votes.** A view (starting to play, at
 * most once per visitor per story per day) says a story reached
 * someone, not that they liked it; reach depends on where a link was
 * posted, and a view can't disapprove. So views add a small credit, on
 * a log scale, since attention is heavy-tailed: almost nothing below
 * ten views (VIEW_KNEE), and at most VIEW_WEIGHT at ten thousand
 * (VIEW_SATURATION), which is a little more than one vote up gives
 * (0.21). A story with votes is ranked by them; views matter where
 * there are none, as for a new story, and between stories voted alike.
 *
 * **Popular's quality.** Q = W + U × (FLOOR + VIEW_WEIGHT × v), where W
 * is the Wilson lower bound, U its upper bound (1 with no votes), and
 * v the view credit from 0 to 1. FLOOR gives a story nobody has voted
 * on a place by its age alone, so a new gallery, or a new story, is
 * ordered newest first; scaling the floor and the views by U sinks a
 * story voted down below one not voted on at all, by as much as the
 * votes are sure of. Q runs from near 0 to at most 1 + 1 × (0.1 +
 * 0.25) = 1.35.
 *
 * **Decayed by age, with a half-life of a week.** Popular is Q ×
 * 2^(−age / HALF_LIFE). Hacker News and Reddit tune theirs to hours,
 * for news. Stories here explain things and stay true for years, and
 * the gallery is small and its votes come slowly, so a new story needs
 * days to be seen and voted on. A week's half-life gives it that, and
 * since Q is bounded, no story can stay above a new one nobody has yet
 * voted on for more than log₂(1.35 / 0.1) ≈ 3.75 half-lives, about 26
 * days: Popular stays fresh, and Top keeps the best of all time. One
 * vote up, against none, is worth about 11 days; a hundred views about
 * 6.
 *
 * The decay makes every score fall at the same rate, so it never
 * changes which of two stories is ahead: only a vote or a view does.
 * The score is kept as its logarithm, log₂(Q) + publishedAt /
 * HALF_LIFE, which orders stories exactly as Q × 2^(−age / HALF_LIFE)
 * does at any moment, without the moment, and never underflows.
 */

/** The gallery's orders, as its sort offers them. */
export const GALLERY_SORTS = ["popular", "top", "newest"] as const;

export type GallerySort = (typeof GALLERY_SORTS)[number];

/** The order the gallery shows unless another is asked for. */
export const DEFAULT_SORT: GallerySort = "popular";

export function isGallerySort(value: unknown): value is GallerySort {
  return GALLERY_SORTS.some((s) => s === value);
}

/** The sort a URL's `sort` names, or undefined for any other value. */
export function parseSort(value: string | null): GallerySort | undefined {
  return isGallerySort(value) ? value : undefined;
}

/** What people gave a story: its votes and its views. */
export interface Tally {
  readonly up: number;
  readonly down: number;
  readonly views: number;
}

export const NO_TALLY: Tally = { up: 0, down: 0, views: 0 };

/** The confidence of the Wilson interval: 95%, two-sided. */
export const WILSON_Z = 1.96;

/** Views below about this many add almost nothing. */
export const VIEW_KNEE = 10;

/** Views past this many add nothing more. */
export const VIEW_SATURATION = 10_000;

/** The most views can add to Popular's quality: a little over one vote up. */
export const VIEW_WEIGHT = 0.25;

/** The quality of a story nobody has voted on or watched. */
export const FLOOR = 0.1;

/** Popular's half-life: a week, in ms. */
export const HALF_LIFE_MS = 7 * 24 * 60 * 60 * 1000;

/** A count as the scores read it: a whole number, at least 0. */
function count(n: number): number {
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * The Wilson score interval on `up` of `up + down` at WILSON_Z: its
 * lower and upper bounds, from 0 to 1. With no votes, [0, 1]: nothing
 * is known.
 */
export function wilson(
  up: number,
  down: number,
): { readonly lower: number; readonly upper: number } {
  const u = count(up);
  const n = u + count(down);
  if (n === 0) {
    return { lower: 0, upper: 1 };
  }
  const z2 = WILSON_Z * WILSON_Z;
  const p = u / n;
  const centre = p + z2 / (2 * n);
  const spread = WILSON_Z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
  const scale = 1 + z2 / n;
  return {
    lower: Math.max(0, (centre - spread) / scale),
    upper: Math.min(1, (centre + spread) / scale),
  };
}

/**
 * What a story's views count for, from 0 to 1: log-scaled, nearly
 * nothing below VIEW_KNEE, 1 at VIEW_SATURATION and past it.
 */
export function viewCredit(views: number): number {
  const v = Math.min(count(views), VIEW_SATURATION);
  return (
    Math.log10(1 + v / VIEW_KNEE) / Math.log10(1 + VIEW_SATURATION / VIEW_KNEE)
  );
}

/** Popular's quality of a story (see above), before its age. */
export function quality(tally: Tally): number {
  const { lower, upper } = wilson(tally.up, tally.down);
  return lower + upper * (FLOOR + VIEW_WEIGHT * viewCredit(tally.views));
}

/**
 * A story's Popular score: log₂ of its quality plus its age in
 * half-lives, counted from the epoch, so that a higher score is
 * ahead, and ahead at every moment, as Q × 2^(−age / HALF_LIFE) is.
 */
export function popularScore(tally: Tally, publishedAt: number): number {
  return Math.log2(Math.max(quality(tally), 1e-9)) + publishedAt / HALF_LIFE_MS;
}

/** A published story as the gallery ranks it. */
export interface Ranked {
  /** Its gallery id, which settles the last tie. */
  readonly id: string;
  readonly tally: Tally;
  /** When it was published, in ms. */
  readonly publishedAt: number;
  /** Its place in the order of publishing: higher is newer. */
  readonly seq: number;
}

/** Newer first: the order of publishing, then the id. */
function newer(a: Ranked, b: Ranked): number {
  return b.seq - a.seq || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * Compares two stories in a sort's order: negative if `a` comes first.
 * The order is total, so every story has one place.
 *
 * - popular: the Popular score, higher first;
 * - top: the Wilson lower bound, then its upper bound, then views,
 *   each higher first;
 * - newest: newer first.
 *
 * Every tie goes to the newer story.
 */
export function compareRanked(
  sort: GallerySort,
): (a: Ranked, b: Ranked) => number {
  switch (sort) {
    case "popular":
      return (a, b) =>
        popularScore(b.tally, b.publishedAt) -
          popularScore(a.tally, a.publishedAt) || newer(a, b);
    case "top":
      return (a, b) => {
        const wa = wilson(a.tally.up, a.tally.down);
        const wb = wilson(b.tally.up, b.tally.down);
        return (
          wb.lower - wa.lower ||
          wb.upper - wa.upper ||
          count(b.tally.views) - count(a.tally.views) ||
          newer(a, b)
        );
      };
    case "newest":
      return newer;
  }
}

/**
 * Each story's place in a sort's order, from 1: what a snapshot of the
 * gallery keeps, and a cursor names.
 */
export function rank(
  stories: readonly Ranked[],
  sort: GallerySort,
): Map<string, number> {
  const sorted = [...stories].sort(compareRanked(sort));
  return new Map(sorted.map((s, i) => [s.id, i + 1]));
}
