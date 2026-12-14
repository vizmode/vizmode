/**
 * A story's category: the gallery's shelves, one per story. The model
 * sets it as it sets the title and description ("story": {"category"}
 * on a beat), for every story, shared or not, so that publishing asks
 * nothing more of anyone. The person may choose another, and the model
 * never changes their choice (session.ts). This list is the one source
 * for both: core checks beats against it, and the site's gallery,
 * share sheet and search read it as @vizmode/core/categories. It
 * imports nothing, so the site loads it alone.
 *
 * They were drawn from the subjects the first test sessions' stories
 * covered (notebooks/authoring.md): a cell, a sewing machine, the 6502,
 * Rust's borrow checker, a sword slash's glow, the normal distribution,
 * writing a proof, the major scale, the circle of fifths, an owl's
 * pellet, a hen's egg, a sprouting seed, a sunless Earth, an anxious
 * dog, narcissism, school refusal, cults, Vercingetorix, writing a
 * paper, scrambled eggs, a paper crane, cleaning a toilet. Nine shelves
 * held all of them with none holding more than about a quarter, and
 * each name says what is on it to someone who has never seen the
 * gallery. "How things work" earns its own shelf apart from science
 * because machines are among what VizMode shows best, and people
 * looking for one think "how does it work", not "physics". "People and
 * minds" is there because the user found VizMode good at social
 * concepts. "News and society" came tenth, when a test session's story of
 * the day's news had nowhere to go but History: current events aren't
 * history, and how a government or an economy runs is neither history
 * nor a mind (issue #141). It was first labeled "World and society",
 * until a nightly news story was still filed under History: with "News"
 * in its name, the AI and the reader both find it. The id kept its
 * first name, since stories and links carry it.
 *
 * Revisited on 2026-12-13, with 45 cards published: "Health and
 * medicine" came eleventh. Doctors make patient explainers, and four of
 * Science's eleven cards were medical (knee replacement, scoliosis, the
 * heart), where a patient looks for "health", not "science". Science was
 * relabeled "Science and nature", for the animals and the Earth left on
 * it, and "Language and writing" "Books and writing", since book reports
 * filled it. Their ids stay.
 *
 * One category a story, not tags: a filter of ten is read at a glance
 * and every story sits on exactly one shelf, while tags need curating
 * and leave most of them unused. Search covers what a category can't.
 *
 * Ids are stable, since stories store them; labels may be reworded.
 */

export const CATEGORIES = [
  {
    id: "science",
    label: "Science and nature",
    blurb: "Life, animals, matter, the Earth and the sky.",
  },
  {
    id: "health",
    label: "Health and medicine",
    blurb: "The body, illness, treatment and care.",
  },
  {
    id: "how-things-work",
    label: "How things work",
    blurb: "Machines, tools and the engineering inside them.",
  },
  {
    id: "computing",
    label: "Computing",
    blurb: "Chips, code, graphics and the ideas behind them.",
  },
  {
    id: "math",
    label: "Math",
    blurb: "Proofs, probability, geometry and number.",
  },
  {
    id: "music-and-art",
    label: "Music and art",
    blurb: "Scales, harmony, color and form.",
  },
  {
    id: "history",
    label: "History",
    blurb: "People, places and what happened.",
  },
  {
    id: "world-and-society",
    label: "News and society",
    blurb: "Current events, government, economics and how societies run.",
  },
  {
    id: "people-and-minds",
    label: "People and minds",
    blurb: "Psychology, behavior and how people get along.",
  },
  {
    id: "language-and-writing",
    label: "Books and writing",
    blurb: "Books, language and how to write well.",
  },
  {
    id: "food-home-and-craft",
    label: "Food, home and craft",
    blurb: "Cooking, making and looking after things.",
  },
] as const;

export type Category = (typeof CATEGORIES)[number];
export type CategoryId = Category["id"];

const BY_ID: ReadonlyMap<string, Category> = new Map(
  CATEGORIES.map((c) => [c.id, c]),
);

/** Every category's id, in the list's order. */
export const CATEGORY_IDS: readonly CategoryId[] = CATEGORIES.map((c) => c.id);

/** Whether a string is one of the categories' ids. */
export function isCategoryId(value: unknown): value is CategoryId {
  return typeof value === "string" && BY_ID.has(value);
}

/** The category with this id; undefined for anything else. */
export function categoryOf(id: string): Category | undefined {
  return BY_ID.get(id);
}

/**
 * A category id from a query parameter: one of the ids, or undefined
 * for a missing, empty or unknown value, so a stale link lists
 * everything rather than nothing.
 */
export function parseCategory(value: string | null): CategoryId | undefined {
  return isCategoryId(value) ? value : undefined;
}

/**
 * The problem with a story's "category" as a beat gives it, written
 * for its author, if any: the field, what it takes, and what it got.
 */
export function categoryError(value: unknown): string | undefined {
  return isCategoryId(value)
    ? undefined
    : `story.category: the shelf the story belongs on, one of ${CATEGORY_IDS.map((c) => `"${c}"`).join(", ")}; this one is ${JSON.stringify(value)}`;
}
