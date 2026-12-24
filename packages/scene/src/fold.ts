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
  DESCRIBED,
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
export { formatIssue, inkBoxes } from "./mark.ts";
export { PICTURE_BY_URL, PICTURE_SRC } from "./picture-src.ts";
export { editDistance, suggest } from "./suggest.ts";
// What a session's readouts, primer and guides read of the standard
// library and of a frame the engine drew, as names, data and small
// functions of them, without loading the components.
export { isCiteMark } from "./cite.ts";
export { isRingMark } from "./parts.ts";
export { madeEachFrame } from "./made.ts";
export { paramsReadBy, paramsReadByProps, withSources } from "./param-use.ts";
export { SPECIES_PROP, formOf, isBodyPlan, kindOf } from "./species.ts";
export {
  FIGURE_MOTIONS,
  MOTION_SEARCH,
  motionOf,
  partShares,
} from "./figure.ts";
export { ICON_KINDS } from "./icon-kinds.ts";
export { STANDARD_NAMES, VIZMODE_NAMES } from "./standard-names.ts";
