/**
 * Whether a scene draws anything: a scene is a drawing of what the
 * explanation is about, with words in support, and a beat that ends on
 * words and boxes alone has left the drawing out. That is no error, but
 * it is the commonest way a story falls short, so a check says so.
 *
 * A diagram is a drawing too. Boxes joined by Connectors, a Staircase
 * of levels, a Graph or a Table of rows and columns draw how their
 * parts relate, and for a subject made of parts and the paths between
 * them that structure is the thing itself. Only words with nothing
 * relating them are warned of.
 */

import type { Scene, SceneNode } from "@vizmode/scene";

/**
 * Components that set words: text, formulas, labeled boxes, lists.
 * Code and Page are not among them: source code or a page of writing is
 * itself the thing an explanation of it draws. A Table is among them
 * unless it has rows and columns both (see `structured`).
 */
const WORDS: ReadonlySet<string> = new Set([
  "Text",
  "Math",
  "Box",
  "Table",
  "Checklist",
  "Notes",
  "Brace",
  "Module",
]);

/**
 * Components that neither draw a thing nor set words of their own:
 * layouts and frames, lines and pointers, labels on other nodes,
 * controls and sound. They count for neither side, except a Connector,
 * or an Arrow, that joins two nodes (see `joins`).
 */
const NEUTRAL: ReadonlySet<string> = new Set([
  "Row",
  "Column",
  "Grid",
  "Group",
  "Arrow",
  "Line",
  "Connector",
  "Callouts",
  "Dimension",
  "Angle",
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
 * figure, a shape, a plot, a component of the session's own, a diagram
 * form, a Table of rows and columns, nor a line joining two nodes. A
 * scene with no words, or few, is left alone, as is any that draws.
 */
export function wordsOnly(scene: Scene): string | undefined {
  let words = 0;
  for (const node of scene.nodes) {
    if (WORDS.has(node.use) && !structured(node) && !bare(node)) {
      words++;
    } else if (!NEUTRAL.has(node.use) || joins(node)) {
      return undefined;
    }
  }
  if (words < FEW) {
    return undefined;
  }
  return `the beat ends on words alone (${words} nodes of text, formulas or boxes, and nothing drawn): draw what the explanation is about, the thing itself, its parts and what they do, and let the words label it; for parts and the paths between them, join them with Connectors or use a diagram form (Graph, Staircase, Cycle, Tiers, Funnel); if no standard component draws it, write one in the beat's "library" (guide: components)`;
}

/** A Box with no words in it, such as a bar of a chart: no words at all. */
function bare(node: SceneNode): boolean {
  if (node.use !== "Box") {
    return false;
  }
  const { label, caption } = (node.props ?? {}) as {
    label?: unknown;
    caption?: unknown;
  };
  return (label === undefined || label === "") && caption === undefined;
}

/** A Table with at least two columns and two rows: a grid, not a list. */
function structured(node: SceneNode): boolean {
  if (node.use !== "Table") {
    return false;
  }
  const { columns, rows } = (node.props ?? {}) as {
    columns?: unknown;
    rows?: unknown;
  };
  return (
    Array.isArray(columns) &&
    columns.length >= 2 &&
    Array.isArray(rows) &&
    rows.length >= 2
  );
}

/**
 * Whether a line joins two different nodes: a Connector, whose ends
 * name them, or an Arrow whose two ends are each read from a node
 * (`{"$": "@a.right"}`). An Arrow in open space, or with both ends on
 * one node, points rather than joins.
 */
function joins(node: SceneNode): boolean {
  const props = (node.props ?? {}) as { from?: unknown; to?: unknown };
  if (node.use === "Connector") {
    const from = endNodes(props.from);
    const to = endNodes(props.to);
    return from.length > 0 && to.length > 0 && !sameNodes(from, to);
  }
  if (node.use === "Arrow") {
    const from = readNodes(props.from);
    const to = readNodes(props.to);
    return from.length > 0 && to.length > 0 && !sameNodes(from, to);
  }
  return false;
}

/** The node a Connector's end names: "a", or "a.part" for a part of a. */
function endNodes(end: unknown): string[] {
  return typeof end === "string" && end !== "" ? [end.split(".")[0]!] : [];
}

/** The nodes an expression reads, each `@id` in it. */
function readNodes(end: unknown): string[] {
  if (typeof end !== "object" || end === null || !("$" in end)) {
    return [];
  }
  const source = end.$;
  if (typeof source !== "string") {
    return [];
  }
  return [...source.matchAll(/@([A-Za-z_][\w-]*)/g)].map((m) => m[1]!);
}

function sameNodes(a: readonly string[], b: readonly string[]): boolean {
  const x = new Set(a);
  const y = new Set(b);
  return x.size === y.size && [...y].every((id) => x.has(id));
}
