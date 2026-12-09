/**
 * A story's name as its person may set it, as core keeps it
 * (@vizmode/core's naming.ts): the same limits for the site's details
 * as for the model's naming, so neither takes what the other refuses.
 */

export {
  STORY_DESCRIPTION_LIMIT,
  STORY_TITLE_LIMIT,
  nameProblems,
  withoutControls,
} from "@vizmode/core/naming";
export type { StoryName, StoryNameField } from "@vizmode/core/naming";

/**
 * Why a story in the gallery, or in review for it, can't lose its title
 * or description: the gallery shows both.
 */
export const GALLERY_NEEDS_NAME =
  "A story in the gallery, or in review for it, needs a title and a description.";
