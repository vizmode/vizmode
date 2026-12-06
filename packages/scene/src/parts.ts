/**
 * Names inside a node: "nucleus.pore".
 *
 * A name inside a node is one of three things, looked up in this order:
 * a declared part, a box the component names through `parts()` or a
 * TeX term keyed with `\cssId`; an anchor, a point the component names
 * through `anchors()`; or a keyed element of its drawing, every mark
 * whose key path passes through that key. The last needs nothing from
 * the component's author but stable keys, which components give anyway
 * so that morphs match, so a drawing keyed "nucleolus" can be pointed
 * at, placed against, focused and pulsed by that name.
 */

import type { RGBA } from "./color.ts";
import { BACKGROUND, parseColor, toOklab } from "./color.ts";
import { isExpression } from "./expr.ts";
import type { Box } from "./geometry.ts";
import { EMPTY_BOX, isEmpty, union } from "./geometry.ts";
import type { Mark, NodeInfo } from "./mark.ts";
import { markBox } from "./mark.ts";
import { contains, regionOf } from "./region.ts";

/**
 * Keys flatten gives elements that have none of their own: the kind
 * and its count among siblings. They are positions, not names.
 */
export const AUTO_KEY = /^(path|text|math|group|use)\d+$/;

/** The nine points every node's box gives, which are not the component's. */
export const BOX_POINT_NAMES: ReadonlySet<string> = new Set([
  "center",
  "top",
  "bottom",
  "left",
  "right",
  "topLeft",
  "topRight",
  "bottomLeft",
  "bottomRight",
]);

/**
 * The element keys a mark's key path passes through, leaving out the
 * node's id, keys flatten made up, and a glyph's own key, which names
 * a letter rather than a piece of the drawing, as does its halo's.
 */
export function elementKeys(mark: Mark): string[] {
  const segments = mark.key.split("/").slice(1);
  if (mark.glyph !== undefined || mark.halo === true) {
    segments.pop();
  }
  return segments.filter((s) => !AUTO_KEY.test(s));
}

/** The marks of a node's element keyed `name`. */
export function elementMarks(
  marks: readonly Mark[],
  node: string,
  name: string,
): Mark[] {
  return marks.filter((m) => m.node === node && elementKeys(m).includes(name));
}

/** The marks of a node whose drawn middle lies inside a box. */
export function marksWithin(
  marks: readonly Mark[],
  node: string,
  box: Box,
): Mark[] {
  return marks.filter((m) => {
    if (m.node !== node) {
      return false;
    }
    const b = markBox(m);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    return cx >= box.x0 && cx <= box.x1 && cy >= box.y0 && cy <= box.y1;
  });
}

/**
 * How near the background, in Oklab, a part's paint must be for it to
 * read only against what it is drawn on: black is 0.05 away, a pore
 * of dark teal 0.08, while gray-dark, the darkest gray, is 0.21.
 */
const HOLE_DISTANCE = 0.1;

const BACKGROUND_LAB = toOklab(parseColor(BACKGROUND));

/**
 * The marks a part of a node is seen against, when the part is a hole:
 * painted so near the background that it shows only as a gap in the
 * shape it is cut from, as a nuclear pore in its envelope or the hole
 * in a needle plate. A focus that kept the part lit and dimmed the
 * rest would dim that shape to the background and the hole with it,
 * so the shape beneath must stay lit too: each earlier mark of the
 * node whose paint covers a hole mark's middle. A part that reads on
 * its own has no ground, and a focus on it dims all else as before.
 */
export function groundOf(
  part: readonly Mark[],
  marks: readonly Mark[],
): Mark[] {
  const ground = new Set<Mark>();
  for (const hole of part) {
    const paint = paintOf(hole);
    if (paint === null || !nearBackground(paint)) {
      continue;
    }
    const b = markBox(hole);
    const cx = (b.x0 + b.x1) / 2;
    const cy = (b.y0 + b.y1) / 2;
    for (const m of marks) {
      if (m === hole) {
        break;
      }
      if (m.node !== hole.node || part.includes(m) || ground.has(m)) {
        continue;
      }
      if (m.fill === null || m.fill[3] === 0) {
        continue;
      }
      const region = regionOf(m, markBox(m));
      if (region !== null && contains(region, cx, cy)) {
        ground.add(m);
      }
    }
  }
  return [...ground];
}

/** What a mark is seen by: its fill, or its stroke when it has none. */
function paintOf(m: Mark): RGBA | null {
  if (m.fill !== null && m.fill[3] > 0) {
    return m.fill;
  }
  return m.stroke !== null && m.stroke[3] > 0 ? m.stroke : null;
}

function nearBackground(c: RGBA): boolean {
  const lab = toOklab(c);
  return (
    Math.hypot(
      lab[0] - BACKGROUND_LAB[0],
      lab[1] - BACKGROUND_LAB[1],
      lab[2] - BACKGROUND_LAB[2],
    ) < HOLE_DISTANCE
  );
}

/** The box around some marks, or undefined when there are none. */
export function marksBox(marks: readonly Mark[]): Box | undefined {
  const box = marks.reduce((b, m) => union(b, markBox(m)), EMPTY_BOX);
  return isEmpty(box) ? undefined : box;
}

/**
 * A node's element names in the order they are drawn, for messages.
 * Numbered runs, such as the 240 heads of a membrane, are written as
 * one range, "h0…h239", so the list stays short enough to read.
 */
export function elementNames(marks: readonly Mark[], node: string): string[] {
  const seen = new Set<string>();
  for (const m of marks) {
    if (m.node === node) {
      for (const k of elementKeys(m)) {
        seen.add(k);
      }
    }
  }
  const runs = new Map<string, number[]>();
  const out: (string | { prefix: string })[] = [];
  for (const name of seen) {
    const match = /^(.*?)(\d+)$/.exec(name);
    if (match === null) {
      out.push(name);
      continue;
    }
    const [, prefix, n] = match as unknown as [string, string, string];
    let run = runs.get(prefix);
    if (run === undefined) {
      run = [];
      runs.set(prefix, run);
      out.push({ prefix });
    }
    run.push(Number(n));
  }
  return out.map((x) => {
    if (typeof x === "string") {
      return x;
    }
    const run = runs.get(x.prefix)!;
    if (run.length <= 3) {
      return run.map((n) => `${x.prefix}${n}`).join(", ");
    }
    return `${x.prefix}${Math.min(...run)}…${x.prefix}${Math.max(...run)}`;
  });
}

/**
 * Says what a node has, for a message naming something it lacks: its
 * parts, its component's anchors and its keyed elements.
 */
export function describeNames(info: NodeInfo, marks: readonly Mark[]): string {
  const parts = Object.keys(info.parts);
  const anchors = Object.keys(info.anchors).filter(
    (a) => !BOX_POINT_NAMES.has(a),
  );
  const elements = elementNames(marks, info.id).filter(
    (e) => !parts.includes(e) && !anchors.includes(e),
  );
  const lists = [
    parts.length > 0 ? `parts ${clip(parts)}` : "",
    anchors.length > 0 ? `anchors ${clip(anchors)}` : "",
    elements.length > 0 ? `keyed elements ${clip(elements)}` : "",
  ].filter((s) => s !== "");
  return lists.length === 0
    ? `it has no parts, anchors or keyed elements; key the elements of its drawing, or name the whole node`
    : `it has ${lists.join("; ")}`;
}

/**
 * The node names a component's node prop holds, with where each sits.
 * The path is a prop, such as "from", or a path into one through lists
 * and objects, "labels.*.to", where `*` is every item. At the end of the
 * path a string is one name and a list of strings is several.
 */
export function nodeNamesIn(
  props: Readonly<Record<string, unknown>>,
  path: string,
): { prop: string; value: string }[] {
  const out: { prop: string; value: string }[] = [];
  const walk = (v: unknown, rest: readonly string[], where: string): void => {
    if (rest.length === 0) {
      if (typeof v === "string") {
        out.push({ prop: where, value: v });
      } else if (Array.isArray(v)) {
        v.forEach((x, i) => {
          if (typeof x === "string") {
            out.push({ prop: `${where}[${i}]`, value: x });
          }
        });
      }
      return;
    }
    const [head, ...tail] = rest as [string, ...string[]];
    if (head === "*") {
      if (Array.isArray(v)) {
        v.forEach((x, i) => walk(x, tail, `${where}[${i}]`));
      } else if (isRecord(v)) {
        for (const [k, x] of Object.entries(v)) {
          walk(x, tail, `${where}.${k}`);
        }
      }
    } else if (isRecord(v) && head in v) {
      walk(v[head], tail, where === "" ? head : `${where}.${head}`);
    }
  };
  walk(props, path.split("."), "");
  return out;
}

/**
 * The expressions standing on a node prop's path, which hide the names
 * there from everything that reads them before the props are computed:
 * the order nodes are placed in, and which parts are measured. `rest`
 * is what of the path lies below the expression, empty when it stands
 * where a name would.
 */
export function computedNamesIn(
  props: Readonly<Record<string, unknown>>,
  path: string,
): { prop: string; src: string; rest: readonly string[] }[] {
  const out: { prop: string; src: string; rest: readonly string[] }[] = [];
  const walk = (v: unknown, rest: readonly string[], where: string): void => {
    if (isExpression(v)) {
      out.push({ prop: where, src: v.$, rest });
      return;
    }
    if (rest.length === 0) {
      // A list of names may hold an expression in place of one.
      if (Array.isArray(v)) {
        v.forEach((x, i) => {
          if (isExpression(x)) {
            out.push({ prop: `${where}[${i}]`, src: x.$, rest: [] });
          }
        });
      }
      return;
    }
    const [head, ...tail] = rest as [string, ...string[]];
    if (head === "*") {
      if (Array.isArray(v)) {
        v.forEach((x, i) => walk(x, tail, `${where}[${i}]`));
      } else if (isRecord(v)) {
        for (const [k, x] of Object.entries(v)) {
          walk(x, tail, `${where}.${k}`);
        }
      }
    } else if (isRecord(v) && head in v) {
      walk(v[head], tail, where === "" ? head : `${where}.${head}`);
    }
  };
  walk(props, path.split("."), "");
  return out;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** A list for a message, cut after its first 24 names. */
function clip(names: readonly string[]): string {
  return names.length <= 24
    ? names.join(", ")
    : `${names.slice(0, 24).join(", ")} and ${names.length - 24} more`;
}
