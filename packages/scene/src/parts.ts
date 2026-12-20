/**
 * Names inside a node: "nucleus.pore".
 *
 * A name inside a node is one of three things: a declared part, a box
 * the component names through `parts()` or a TeX term keyed with
 * `\cssId`; an anchor, a point the component names through
 * `anchors()`; or a keyed element of its drawing, every mark whose key
 * path passes through that key. The last needs nothing from the
 * component's author but stable keys, which components give anyway so
 * that morphs match, so a drawing keyed "nucleolus" can be pointed at,
 * placed against, focused and pulsed by that name.
 *
 * A name both an anchor and a keyed element means each where its kind
 * is wanted: the anchor where a point is, a place, @node.name and a
 * Bubble's tail; the element where a drawing is, a Callouts label, a
 * Connector's end, focus, pulse and a remove. The evaluator warns of a
 * story's own component that names both alike (`sharedNames`).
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
 * What the keys of a ring a focus or a pulse draws round an anchor carry
 * after the node id: "bob/~ring/fringe".
 */
export const RING_KEY = "~ring";

/** Whether a mark is a ring round an anchor rather than a node's own drawing. */
export function isRingMark(m: Mark): boolean {
  return m.key.includes(`/${RING_KEY}/`);
}

/**
 * The element keys a mark's key path passes through, leaving out the
 * node's id, keys flatten made up, and a glyph's own key, which names
 * a letter rather than a piece of the drawing, as does its halo's. A
 * ring round an anchor is drawn over the node but is none of its
 * drawing, so it has none.
 */
export function elementKeys(mark: Mark): string[] {
  return keysBelow(
    mark.key.slice(mark.node.length + 1),
    mark.glyph !== undefined || mark.halo === true,
  );
}

/**
 * The element keys of a key path below its node, "er/upper/path0": as
 * `elementKeys`, where `letter` says its last key names a letter.
 */
export function keysBelow(path: string, letter: boolean): string[] {
  const segments = path.split("/");
  if (segments[0] === RING_KEY) {
    return [];
  }
  if (letter) {
    segments.pop();
  }
  return segments.filter((s) => !AUTO_KEY.test(s));
}

/**
 * The keys a labeled part is drawn under, down to its own, from the
 * element keys of a mark of it: the gill cover of a fish,
 * ["fish", "swimmer", "head", "gillCover"], for "fish.gillCover"; none
 * where the mark is none of it. A warning names the pieces around it
 * by them (`pieceName`).
 */
export function chainTo(keys: readonly string[], name: string): string[] {
  return keys.slice(0, keysEnd(keys, name) + 1);
}

/**
 * A piece of a node's drawing as a leader's warning names it, by the
 * element keys it is drawn under (`elementKeys`): as far as they share
 * the keys down to the labeled part (`chain`, none for a piece of
 * another node) and one more, so the femur beside a condyle in the
 * version "ext" is "knee.ext.femur", not all of "ext", and the
 * centrosome a centriole is drawn in is "cell.centrosome", not the whole
 * cell; inside a cutaway (`cutaways`, by "node/key"), by the cutaway's
 * key and its own, "t.inside.spine"; elsewhere by its first key,
 * "er.upper"; and by the node where it is keyed by none. Callouts weigh
 * a layout by these names and the check warns by them, so the two count
 * the same parts, named as the author can aim at them.
 */
export function pieceName(
  node: string,
  keys: readonly string[],
  chain: readonly string[],
  cutaways: ReadonlySet<string>,
): string {
  if (keys.length === 0) {
    return node;
  }
  let shared = 0;
  while (shared < chain.length - 1 && keys[shared] === chain[shared]) {
    shared++;
  }
  if (shared === 0 && cutaways.has(`${node}/${keys[0]}`)) {
    shared = 1;
  }
  return `${node}.${keys.slice(0, shared + 1).join(".")}`;
}

/**
 * Where in a mark's element keys (elementKeys) the element a name
 * inside its node names ends, or -1 when the mark is none of it. The
 * name is a key, "r10", which any element keyed so fits, however deep;
 * or a path of keys through nested groups, "counter.r10", each inside
 * the one before, though not always just inside it, so the r10 of the
 * group keyed counter fits and the r10 of the group keyed log does not.
 */
export function elementEnd(mark: Mark, name: string): number {
  return keysEnd(elementKeys(mark), name);
}

/** Where in element keys the element a name names ends, as `elementEnd`. */
export function keysEnd(keys: readonly string[], name: string): number {
  const whole = keys.indexOf(name);
  if (whole >= 0 || !name.includes(".")) {
    return whole;
  }
  let at = -1;
  for (const key of name.split(".")) {
    at = keys.indexOf(key, at + 1);
    if (at < 0) {
      return -1;
    }
  }
  return at;
}

/** Whether a mark is drawn by the element a name inside its node names. */
export function inElement(mark: Mark, name: string): boolean {
  return elementEnd(mark, name) >= 0;
}

/** The marks of a node's element keyed `name`, or at the path `name`. */
export function elementMarks(
  marks: readonly Mark[],
  node: string,
  name: string,
): Mark[] {
  return marks.filter((m) => m.node === node && inElement(m, name));
}

/**
 * Why a path of keys, "counter.r10", is ambiguous in a node's drawing:
 * more than one element fits it, the r10 of two groups both keyed
 * counter. Undefined for a path that one element fits, or none, and for
 * a single key, which names every element keyed so, as it always has.
 */
export function ambiguousPath(
  marks: readonly Mark[],
  node: string,
  name: string,
): string | undefined {
  if (!name.includes(".")) {
    return undefined;
  }
  // Each element by its whole key path, made-up keys and all, and by
  // the path of keys an author could write for it.
  const found = new Map<string, string>();
  for (const m of marks) {
    if (m.node !== node) {
      continue;
    }
    const end = elementEnd(m, name);
    if (end < 0) {
      continue;
    }
    const keys = elementKeys(m).slice(0, end + 1);
    const last = keys.at(-1)!;
    // Its raw key path up to the element, made-up keys included.
    const raw = m.key.split("/");
    let seen = -1;
    let cut = raw.length;
    for (let i = 1; i < raw.length; i++) {
      if (!AUTO_KEY.test(raw[i]!) && ++seen === end && raw[i] === last) {
        cut = i + 1;
        break;
      }
    }
    found.set(raw.slice(0, cut).join("/"), keys.join("."));
  }
  if (found.size <= 1) {
    return undefined;
  }
  const paths = [...new Set(found.values())];
  const shown = paths
    .slice(0, 6)
    .map((p) => `"${node}.${p}"`)
    .join(", ");
  return paths.length === found.size
    ? `"${node}.${name}" fits ${found.size} keyed elements, so it names none of them; name one by its whole path: ${shown}${paths.length > 6 ? ", …" : ""}`
    : `"${node}.${name}" fits ${found.size} keyed elements, ${shown}${paths.length > 6 ? ", …" : ""}, and keys alone cannot tell ${paths.length === 1 ? "them" : "some of them"} apart: give the groups that hold them keys of their own, different from each other`;
}

/**
 * Whether a name inside a node picks one of a numbered run of keyed
 * elements, "r*" for one of r0, r1, …, rather than naming one.
 */
export function isPick(name: string): boolean {
  return name.includes("*");
}

/**
 * How near in size to the largest a numbered element must be to be
 * picked for being nearer the viewer instead.
 */
const NEARLY_AS_LARGE = 0.85;

/**
 * The keyed element of a node a picking name stands for at this moment:
 * of those whose key fits it, "*" standing for a number ("r*" fits r0
 * and r12, "r*a" fits r3a), the one that shows most. That is the
 * largest as drawn, by the longer sides of its pieces added up, its
 * paint's opacity counted and pieces lying far apart counted down, and of those nearly as large the nearest the viewer, by
 * depth, so in a turning drawing it is the part broadside and in front.
 * Undefined when none fits, or none shows.
 */
export function pickElement(
  marks: readonly Mark[],
  node: string,
  pattern: string,
): string | undefined {
  const fits = new RegExp(
    `^${pattern
      .split("*")
      .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\d+")}$`,
  );
  const found = new Map<
    string,
    { box: Box; extent: number; shows: number; depth: number; count: number }
  >();
  for (const m of marks) {
    if (m.node !== node) {
      continue;
    }
    const key = elementKeys(m).find((k) => fits.test(k));
    if (key === undefined) {
      continue;
    }
    const paint = Math.max(
      m.fill === null ? 0 : m.fill[3],
      m.stroke === null || m.width <= 0 ? 0 : m.stroke[3],
    );
    const shows = paint * m.opacity;
    const was = found.get(key) ?? {
      box: EMPTY_BOX,
      extent: 0,
      shows: 0,
      depth: 0,
      count: 0,
    };
    const b = markBox(m);
    found.set(key, {
      box: shows > 0 ? union(was.box, b) : was.box,
      // What it draws, piece by piece: a part pulled apart into pieces
      // draws no more than it did whole, though its box spans the gap.
      extent: was.extent + (shows > 0 ? Math.max(b.x1 - b.x0, b.y1 - b.y0) : 0),
      shows: Math.max(was.shows, shows),
      depth: was.depth + (m.depth ?? 0),
      count: was.count + 1,
    });
  }
  const scored = [...found]
    .filter(([, f]) => f.shows > 0 && !isEmpty(f.box))
    .map(([key, f]) => ({
      key,
      // Pieces spread wider than they draw, as a rung pulled apart in
      // two, make a poor mark to point at: they count for less.
      size:
        f.extent *
        Math.min(1, f.shows) *
        Math.min(
          1,
          f.extent / Math.max(1e-9, f.box.x1 - f.box.x0, f.box.y1 - f.box.y0),
        ),
      depth: f.depth / f.count,
      at: [(f.box.x0 + f.box.x1) / 2, (f.box.y0 + f.box.y1) / 2] as const,
    }));
  if (scored.length === 0) {
    return undefined;
  }
  const largest = Math.max(...scored.map((s) => s.size));
  const large = scored.filter((s) => s.size >= NEARLY_AS_LARGE * largest);
  // Of those, the nearest; and of those about as near, as a drawing
  // that repeats has several, the one nearest the run's middle, so the
  // pick moves along the drawing as it turns rather than leaping
  // from one end to the other.
  const depths = large.map((s) => s.depth);
  const nearest = Math.min(...depths);
  const tie = 0.1 * (Math.max(...depths) - nearest) + 1e-6;
  const cx = scored.reduce((sum, s) => sum + s.at[0], 0) / scored.length;
  const cy = scored.reduce((sum, s) => sum + s.at[1], 0) / scored.length;
  return large
    .filter((s) => s.depth <= nearest + tie)
    .sort(
      (a, b) =>
        Math.hypot(a.at[0] - cx, a.at[1] - cy) -
          Math.hypot(b.at[0] - cx, b.at[1] - cy) || b.size - a.size,
    )[0]!.key;
}

/** The most keyed elements a parts list gives one node, before it stops. */
const LISTED = 160;

/**
 * Every name inside each node, with where it is drawn, for an author
 * who wrote a component and wants to know what it draws: each keyed
 * element in drawing order, with the middle and size of what it draws
 * and its depth where it has one, nested keys indented under the key
 * that holds them; then its declared parts and anchors. Positions are
 * in the frame, as the readout's boxes are.
 */
export function listParts(
  frame: {
    readonly marks: readonly Mark[];
    readonly nodes: ReadonlyMap<string, NodeInfo>;
  },
  ids: readonly string[],
): string {
  const n = (v: number) => String(Math.round(v * 100) / 100);
  const out: string[] = [];
  for (const id of ids) {
    const info = frame.nodes.get(id);
    if (info === undefined) {
      out.push(
        `"${id}": no such node is drawn here; the nodes are ${[...frame.nodes.keys()].join(", ") || "none"}`,
      );
      continue;
    }
    const found = new Map<
      string,
      {
        depth: number;
        box: Box;
        shows: number;
        depthSum: number;
        depthCount: number;
      }
    >();
    for (const m of frame.marks) {
      if (m.node !== id) {
        continue;
      }
      const keys = elementKeys(m);
      const paint = Math.max(
        m.fill === null ? 0 : m.fill[3],
        m.stroke === null || m.width <= 0 ? 0 : m.stroke[3],
      );
      for (let depth = 0; depth < keys.length; depth++) {
        // Each key under the keys that hold it, so a key used again
        // under another, as each half of a rung is, lists in each place.
        const path = keys.slice(0, depth + 1).join("/");
        const was = found.get(path) ?? {
          depth,
          box: EMPTY_BOX,
          shows: 0,
          depthSum: 0,
          depthCount: 0,
        };
        found.set(path, {
          depth,
          box: union(was.box, markBox(m)),
          shows: Math.max(was.shows, paint * m.opacity),
          depthSum: was.depthSum + (m.depth ?? 0),
          depthCount: was.depthCount + (m.depth === undefined ? 0 : 1),
        });
      }
    }
    out.push(
      `"${id}" (${info.component}): its keyed elements, in drawing order, each named "${id}.<key>", with the middle and size of what it draws in the 16×9 frame${[...found.values()].some((f) => f.depthCount > 0) ? ", and its depth (smaller is nearer)" : ""}:`,
    );
    if (found.size === 0) {
      out.push(
        "  none: key the elements of its drawing to name them, or name the whole node",
      );
    }
    let listed = 0;
    for (const [path, f] of found) {
      if (listed === LISTED) {
        out.push(`  … and ${found.size - LISTED} more`);
        break;
      }
      listed++;
      const key = path.split("/").at(-1)!;
      const at = isEmpty(f.box)
        ? "draws nothing"
        : `at ${n((f.box.x0 + f.box.x1) / 2)},${n((f.box.y0 + f.box.y1) / 2)} size ${n(f.box.x1 - f.box.x0)}×${n(f.box.y1 - f.box.y0)}`;
      const depth =
        f.depthCount > 0 ? ` depth ${n(f.depthSum / f.depthCount)}` : "";
      const hidden = f.shows <= 0 ? " (hidden: opacity 0)" : "";
      out.push(`  ${"  ".repeat(f.depth)}${key}  ${at}${depth}${hidden}`);
    }
    // A keyed element another node names is boxed among the parts too;
    // it is listed above already.
    const keyed = new Set([...found.keys()].map((p) => p.split("/").at(-1)));
    const parts = Object.entries(info.parts).filter(
      ([name]) => !keyed.has(name),
    );
    if (parts.length > 0) {
      out.push(
        `  declared parts: ${parts
          .map(
            ([name, b]) =>
              `${name} at ${n((b.x0 + b.x1) / 2)},${n((b.y0 + b.y1) / 2)} size ${n(b.x1 - b.x0)}×${n(b.y1 - b.y0)}`,
          )
          .join(" · ")}`,
      );
    }
    // A keyed element a drag holds is an anchor too; it is listed above.
    const anchors = Object.entries(info.anchors).filter(
      ([name]) => !BOX_POINT_NAMES.has(name) && !keyed.has(name),
    );
    if (anchors.length > 0) {
      // A numbered run, as a chart's hundreds of units, as its first and
      // last, so the list stays short enough to read.
      const runs = new Map<string, number>();
      for (const [name] of anchors) {
        const prefix = /^(.*?)\d+$/.exec(name)?.[1];
        if (prefix !== undefined) {
          runs.set(prefix, (runs.get(prefix) ?? 0) + 1);
        }
      }
      const said = new Set<string>();
      const items: string[] = [];
      anchors.forEach(([name, p], i) => {
        const prefix = /^(.*?)\d+$/.exec(name)?.[1];
        if (prefix === undefined || runs.get(prefix)! <= 3) {
          items.push(`${name} ${n(p[0])},${n(p[1])}`);
          return;
        }
        if (said.has(prefix)) {
          return;
        }
        said.add(prefix);
        const run = anchors
          .slice(i)
          .filter(([m]) => /^(.*?)\d+$/.exec(m)?.[1] === prefix);
        const [lastName, last] = run.at(-1)!;
        items.push(
          `${name} ${n(p[0])},${n(p[1])} … ${lastName} ${n(last[0])},${n(last[1])} (${run.length})`,
        );
      });
      out.push(`  anchors: ${items.join(" · ")}`);
    }
  }
  return out.join("\n");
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
 * Every keyed element name a node draws, each once, for suggesting the
 * name an author meant: whole, where `elementNames` shortens runs.
 */
export function elementKeysOf(marks: readonly Mark[], node: string): string[] {
  return [
    ...new Set(
      marks.filter((m) => m.node === node).flatMap((m) => elementKeys(m)),
    ),
  ];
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
  // What it draws at other moments is not what it has now.
  const now = (n: string): boolean => info.absent?.(n) === undefined;
  const parts = Object.keys(info.parts).filter(now);
  const anchors = Object.keys(info.anchors).filter(
    (a) => !BOX_POINT_NAMES.has(a) && now(a),
  );
  const elements = elementNames(marks, info.id).filter(
    (e) => !parts.includes(e) && !anchors.includes(e) && now(e),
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
