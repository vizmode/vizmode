/**
 * The gallery's categories, as core keeps them (@vizmode/core's
 * categories.ts, which says how they were chosen): one list, read by
 * the model's tools that set a story's category and by the site's
 * gallery, search and share sheet alike.
 */

export {
  CATEGORIES,
  CATEGORY_IDS,
  categoryOf,
  isCategoryId,
  parseCategory,
} from "@vizmode/core/categories";
export type { Category, CategoryId } from "@vizmode/core/categories";
