/**
 * Fold and schedule alone: what turns beats into scenes and places
 * every change, word and clock reading in time, without the evaluator,
 * the standard components, fonts or MathJax. A host that keeps sessions
 * but never draws them, such as a Durable Object, imports this rather
 * than the package, and folds with libraries that describe components
 * (core's manifest.ts) rather than run them.
 */

export * from "./audience.ts";
export * from "./beat.ts";
export * from "./say.ts";
export * from "./scene.ts";
export * from "./schedule.ts";
export * from "./timeline.ts";
export type * from "./component.ts";
export {
  arrangedItems,
  component,
  isComponent,
  standardLibrary,
} from "./component.ts";
export { isExpression } from "./expr.ts";
export {
  DATA_NAME,
  DATA_PREFIX,
  MODULE_NAME,
  dataModule,
  isComponentName,
  isDataKey,
  isDataName,
  isModuleName,
  moduleImports,
} from "./modules.ts";
export type { Frame, Issue } from "./mark.ts";
export { formatIssue } from "./mark.ts";
export { PICTURE_BY_URL, PICTURE_SRC } from "./picture-src.ts";
export { suggest } from "./suggest.ts";
