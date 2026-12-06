/**
 * Whether a scene draws anything: a scene is a drawing of what the
 * explanation is about, with words in support, and a beat that ends on
 * words and boxes alone has left the drawing out. That is no error, but
 * it is the commonest way a story falls short, so a check says so.
 */

import type { Scene } from "@vizmode/scene";

/**
 * Components that set words: text, formulas, labeled boxes, tables.
 * Code and Page are not among them: source code or a page of writing is
 * itself the thing an explanation of it draws.
 */
const WORDS: ReadonlySet<string> = new Set([
  "Text",
  "Math",
  "Box",
  "Table",
  "Checklist",
  "Timeline",
  "Scale",
  "Notes",
  "Brace",
  "Module",
]);

/**
 * Components that neither draw a thing nor set words of their own:
 * layouts, lines and pointers between other nodes, labels on them,
 * controls and sound. They count for neither side.
 */
const NEUTRAL: ReadonlySet<string> = new Set([
  "Row",
  "Column",
  "Grid",
  "Group",
  "Cycle",
  "Quadrant",
  "Staircase",
  "Tiers",
  "Bands",
  "Funnel",
  "Graph",
  "Arrow",
  "Line",
  "Connector",
  "Callouts",
  "Dimension",
  "Arc",
  "Dot",
  "Dots",
  "Slider",
  "Toggle",
  "Button",
  "Tone",
  "Spans",
  "Colorbar",
]);

/** The fewest word nodes a scene ends on before it is called all words. */
const FEW = 3;

/**
 * A warning when the scene a beat ends on is words alone: at least a
 * few nodes of text, formulas or boxes, and nothing drawn, neither a
 * figure, a shape, a plot nor a component of the session's own. A
 * scene with no words, or few, is left alone, as is any that draws.
 */
export function wordsOnly(scene: Scene): string | undefined {
  let words = 0;
  for (const node of scene.nodes) {
    if (WORDS.has(node.use)) {
      words++;
    } else if (!NEUTRAL.has(node.use)) {
      return undefined;
    }
  }
  if (words < FEW) {
    return undefined;
  }
  return `the beat ends on words alone (${words} nodes of text, formulas or boxes, and nothing drawn): draw what the explanation is about, the thing itself, its parts and what they do, and let the words label it; if no standard component draws it, write one in the beat's "library" (guide: components)`;
}
