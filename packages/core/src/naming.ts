/**
 * A story's name: its title, the title of its page, and its
 * description, a sentence or two on what it explains. The model names
 * every story ("story": {"title", "description"} on a beat), and its
 * person may rename it (Session.rename): a field they set is theirs,
 * and the model's later naming never changes it, as a category they
 * chose stays theirs. Emptied, a field is the model's again.
 *
 * The limits are the same for both, so that the site's rename refuses
 * exactly what a beat would. It imports nothing, so the site loads it
 * alone, as @vizmode/core/naming.
 */

/** The longest title: one that fits a page's title and a gallery card. */
export const STORY_TITLE_LIMIT = 80;

/** The longest description. */
export const STORY_DESCRIPTION_LIMIT = 400;

/** The fields of a story's name. */
export type StoryNameField = "title" | "description";

/**
 * A story's name as its person sets it: a field given is set, or,
 * empty, handed back to the model; a field left out is unchanged.
 */
export interface StoryName {
  readonly title?: string;
  readonly description?: string;
}

/**
 * Why a name can't be taken as it stands, each said for the person;
 * none if it can. Each field is trimmed first.
 */
export function nameProblems(name: StoryName): string[] {
  const problems: string[] = [];
  const title = name.title?.trim();
  const description = name.description?.trim();
  if (title !== undefined && title.length > STORY_TITLE_LIMIT) {
    problems.push(
      `A title can be up to ${STORY_TITLE_LIMIT} characters; this one has ${title.length}.`,
    );
  }
  if (
    description !== undefined &&
    description.length > STORY_DESCRIPTION_LIMIT
  ) {
    problems.push(
      `A description can be up to ${STORY_DESCRIPTION_LIMIT} characters; this one has ${description.length}.`,
    );
  }
  return problems;
}
