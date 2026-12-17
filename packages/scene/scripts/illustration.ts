/**
 * Reads a 2D illustration (SVG) into what scripts/anatomy.ts draws a
 * figure from: a label image, each pixel the cell of the part in front
 * there (notebooks/anatomy.md, "The tissue units").
 *
 * The Human Reference Atlas draws its functional tissue units as SVGs
 * whose `Crosswalk` group holds one group per structure or cell type
 * (`Hepatocyte`, `Distal_Convoluted_Tubule`), each shape in it one
 * cell or one segment, named in the Atlas's catalog. Those shapes are
 * what a part is: they are drawn here, every one its own flat color,
 * in document order, so a later shape covers an earlier one as the
 * illustration does, and the colors read back as the cell each pixel
 * shows. The illustration's own art and shading are left out: the
 * house shades from the label image, as for meshes.
 *
 * The file is untrusted data. Nothing in it is run: it is parsed here,
 * only its shapes' geometry is kept, and the SVG resvg draws is written
 * by this script, with no styles, links, images or text of the file's.
 */

import { renderAsync } from "@resvg/resvg-js";

/** An element of an SVG: its tag, attributes and children. */
export interface SvgNode {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly kids: SvgNode[];
}

/** The shapes resvg fills, whose geometry a part is made of. */
const SHAPES = new Set([
  "path",
  "polygon",
  "polyline",
  "rect",
  "circle",
  "ellipse",
]);

/** The attributes of a shape that are its geometry, kept; nothing else is. */
const GEOMETRY: Readonly<Record<string, readonly string[]>> = {
  path: ["d"],
  polygon: ["points"],
  polyline: ["points"],
  rect: ["x", "y", "width", "height", "rx", "ry"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
};

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function unentity(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") {
      const n =
        e[1] === "x" || e[1] === "X"
          ? parseInt(e.slice(2), 16)
          : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : all;
    }
    return ENTITIES[e] ?? all;
  });
}

/**
 * Parses an SVG's elements: tags, attributes and nesting. Text, comments,
 * processing instructions and CDATA are skipped, since nothing drawn
 * here reads them.
 */
export function parseSvg(text: string): SvgNode {
  const root: SvgNode = { tag: "#root", attrs: {}, kids: [] };
  const stack: SvgNode[] = [root];
  const tag =
    /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
  const attr = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let i = 0;
  while (i < text.length) {
    const lt = text.indexOf("<", i);
    if (lt < 0) {
      break;
    }
    if (text.startsWith("<!--", lt)) {
      const end = text.indexOf("-->", lt + 4);
      i = end < 0 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith("<![CDATA[", lt)) {
      const end = text.indexOf("]]>", lt + 9);
      i = end < 0 ? text.length : end + 3;
      continue;
    }
    if (text.startsWith("<?", lt) || text.startsWith("<!", lt)) {
      const end = text.indexOf(">", lt + 2);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    tag.lastIndex = lt;
    const m = tag.exec(text);
    if (m === null) {
      throw new Error(`the SVG has a tag it can't read at ${lt}`);
    }
    i = tag.lastIndex;
    const [, close, name, attrText, self] = m;
    if (close === "/") {
      const top = stack.pop();
      if (top === undefined || top.tag !== name) {
        throw new Error(`the SVG closes <${name}> where <${top?.tag}> is open`);
      }
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (attrText ?? "").matchAll(attr)) {
      attrs[a[1]!] = unentity(a[2] ?? a[3] ?? "");
    }
    // A style sheet's text is kept, as its rules say what a class fills.
    if (name === "style" && self !== "/") {
      const end = text.indexOf("</style>", i);
      if (end < 0) {
        throw new Error("the SVG's <style> never closes");
      }
      attrs["#text"] = text.slice(i, end).replace(/<!\[CDATA\[|\]\]>/g, "");
      i = end + "</style>".length;
      stack[stack.length - 1]!.kids.push({ tag: name, attrs, kids: [] });
      continue;
    }
    const node: SvgNode = { tag: name!, attrs, kids: [] };
    stack[stack.length - 1]!.kids.push(node);
    if (self !== "/") {
      stack.push(node);
    }
  }
  if (stack.length !== 1) {
    throw new Error(`the SVG ends with <${stack[stack.length - 1]!.tag}> open`);
  }
  const svg = root.kids.find((k) => k.tag === "svg");
  if (svg === undefined) {
    throw new Error("the file has no <svg>");
  }
  return svg;
}

/**
 * An id as the Atlas's catalog writes it: Illustrator escapes characters
 * in ids as `_xHH_` (`B_x5F_Cell` is `B_Cell`).
 */
export function unescapeId(id: string): string {
  return id.replace(/_x([0-9A-Fa-f]{2})_/g, (_, h: string) =>
    String.fromCharCode(parseInt(h, 16)),
  );
}

/** The first node, depth first, whose id (unescaped) is `id`. */
export function findById(node: SvgNode, id: string): SvgNode | undefined {
  if (node.attrs.id !== undefined && unescapeId(node.attrs.id) === id) {
    return node;
  }
  for (const k of node.kids) {
    const found = findById(k, id);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

/** The viewBox: [x, y, width, height]. */
export function viewBoxOf(svg: SvgNode): [number, number, number, number] {
  const vb = (svg.attrs.viewBox ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n))) {
    throw new Error("the SVG has no viewBox");
  }
  return vb as [number, number, number, number];
}

/** A shape found in a part's groups, and the transforms above it. */
export interface Cell {
  /** The part it belongs to, by index in the spec's parts. */
  readonly part: number;
  /** Its own id, unescaped, if it has one: "Hepatocyte_12". */
  readonly id: string;
  /** Its tag and geometry, nothing else. */
  readonly tag: string;
  readonly geometry: Readonly<Record<string, string>>;
  /** Its ancestors' and its own transforms, outermost first. */
  readonly transforms: readonly string[];
  /** For a shape of the art, its fill as the file paints it. */
  readonly fill?: string;
}

/**
 * Every shape of the named groups, in document order, each with the
 * part it is of. `parts[i]` lists the ids (unescaped) of groups or
 * shapes, beneath `under`, that part `i` is; a shape named by two parts
 * goes to the one naming the group nearer it. Throws on an id found
 * nowhere, or a part with no shape.
 */
export function cellsOf(
  under: SvgNode,
  parts: readonly (readonly string[])[],
): Cell[] {
  const owner = new Map<string, number>();
  parts.forEach((ids, i) => {
    for (const id of ids) {
      if (owner.has(id)) {
        throw new Error(`the group "${id}" is named by two parts`);
      }
      if (findById(under, id) === undefined) {
        throw new Error(`no group or shape is "${id}"`);
      }
      owner.set(id, i);
    }
  });
  const out: Cell[] = [];
  const walk = (n: SvgNode, part: number, transforms: readonly string[]) => {
    const id = n.attrs.id === undefined ? "" : unescapeId(n.attrs.id);
    const mine = owner.get(id) ?? part;
    const t =
      n.attrs.transform === undefined
        ? transforms
        : [...transforms, n.attrs.transform];
    if (SHAPES.has(n.tag)) {
      if (mine >= 0) {
        out.push(cellOf(n, mine, t));
      }
      return;
    }
    if (n.tag === "g" || n.tag === "svg") {
      for (const k of n.kids) {
        walk(k, mine, t);
      }
    }
  };
  walk(under, -1, []);
  parts.forEach((ids, i) => {
    if (!out.some((c) => c.part === i)) {
      throw new Error(`${ids.join(", ")}: no shape`);
    }
  });
  return out;
}

/** A shape as a cell of a part: its geometry, and nothing else of it. */
function cellOf(n: SvgNode, part: number, transforms: readonly string[]): Cell {
  const geometry: Record<string, string> = {};
  for (const a of GEOMETRY[n.tag]!) {
    if (n.attrs[a] !== undefined) {
      geometry[a] = n.attrs[a];
    }
  }
  const id = n.attrs.id === undefined ? "" : unescapeId(n.attrs.id);
  return { part, id, tag: n.tag, geometry, transforms };
}

/**
 * The art's filled shapes, outside the `Crosswalk` group, in document
 * order, each as a cell of the part `partOf` gives its fill (fillsOf's,
 * "~" before a tint's); a shape it gives none is left out.
 */
export function artCells(
  svg: SvgNode,
  partOf: (fill: string) => number | undefined,
): Cell[] {
  const fills = fillsOf(svg);
  const out: Cell[] = [];
  const walk = (n: SvgNode, transforms: readonly string[]) => {
    const id = n.attrs.id === undefined ? "" : unescapeId(n.attrs.id);
    if (id === "Crosswalk" || n.tag === "defs" || n.tag === "clipPath") {
      return;
    }
    const t =
      n.attrs.transform === undefined
        ? transforms
        : [...transforms, n.attrs.transform];
    if (SHAPES.has(n.tag)) {
      const fill = fills.get(n) ?? "none";
      const part = fill === "none" ? undefined : partOf(fill);
      if (part !== undefined) {
        out.push({ ...cellOf(n, part, t), fill });
      }
      return;
    }
    for (const k of n.kids) {
      walk(k, t);
    }
  };
  walk(svg, []);
  return out;
}

const escapeAttr = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/**
 * The SVG that draws each cell filled flat in its own color, the cell's
 * index plus one as 24-bit RGB, with no antialiasing, over `box` of the
 * illustration ([x, y, width, height]) at `W`×`H` pixels.
 */
export function labelSvg(
  cells: readonly Cell[],
  box: readonly [number, number, number, number],
  W: number,
  H: number,
): string {
  const body = cells
    .map((c, i) => {
      const n = i + 1;
      const color = `#${n.toString(16).padStart(6, "0")}`;
      const attrs = Object.entries(c.geometry)
        .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
        .join("");
      const shape = `<${c.tag}${attrs} fill="${color}" stroke="none"/>`;
      return c.transforms.reduceRight(
        (inner, t) => `<g transform="${escapeAttr(t)}">${inner}</g>`,
        shape,
      );
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${box.join(" ")}" shape-rendering="crispEdges" preserveAspectRatio="none">\n${body}\n</svg>\n`;
}

/**
 * Draws a label SVG (labelSvg) with resvg and reads each pixel back as
 * the index of the cell it shows, or -1.
 */
export async function rasterLabels(
  svg: string,
  W: number,
  H: number,
): Promise<Int32Array> {
  const img = await renderAsync(svg, {
    fitTo: { mode: "width", value: W },
    shapeRendering: 0,
    font: { loadSystemFonts: false },
  });
  if (img.width !== W || img.height !== H) {
    throw new Error(`resvg drew ${img.width}×${img.height}, not ${W}×${H}`);
  }
  const px = img.pixels;
  const out = new Int32Array(W * H);
  for (let k = 0; k < W * H; k++) {
    const a = px[k * 4 + 3]!;
    out[k] =
      a < 128
        ? -1
        : ((px[k * 4]! << 16) | (px[k * 4 + 1]! << 8) | px[k * 4 + 2]!) - 1;
  }
  return out;
}

/** A style rule of the SVG's `<style>`: the classes it selects, and its fill. */
interface Rule {
  readonly classes: readonly string[];
  readonly props: Readonly<Record<string, string>>;
}

function rulesOf(svg: SvgNode): Rule[] {
  const out: Rule[] = [];
  const texts: string[] = [];
  const walk = (n: SvgNode) => {
    if (n.tag === "style" && n.attrs["#text"] !== undefined) {
      texts.push(n.attrs["#text"]);
    }
    n.kids.forEach(walk);
  };
  walk(svg);
  for (const css of texts) {
    for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const classes = m[1]!
        .split(",")
        .map((s) => s.trim())
        .filter((s) => /^\.[\w-]+$/.test(s))
        .map((s) => s.slice(1));
      const props: Record<string, string> = {};
      for (const d of m[2]!.split(";")) {
        const at = d.indexOf(":");
        if (at > 0) {
          props[d.slice(0, at).trim()] = d.slice(at + 1).trim();
        }
      }
      out.push({ classes, props });
    }
  }
  return out;
}

/**
 * Each shape's fill as the file paints it, by its classes' rules and
 * its own and its groups' `fill`, lower case; "none" for a shape
 * unfilled. Only plain colors are read: a gradient's fill is "url". A
 * shape laid over others as a tint (a multiply blend, or less than
 * opaque, itself or in its group) has "~" before its color: it hides
 * nothing beneath it unless a part claims its color.
 */
export function fillsOf(svg: SvgNode): Map<SvgNode, string> {
  const rules = rulesOf(svg);
  const out = new Map<SvgNode, string>();
  const props = (n: SvgNode): Record<string, string> => {
    const got: Record<string, string> = {};
    const classes = (n.attrs.class ?? "").split(/\s+/).filter((c) => c);
    for (const r of rules) {
      if (r.classes.some((c) => classes.includes(c))) {
        Object.assign(got, r.props);
      }
    }
    for (const a of ["fill", "opacity", "fill-opacity", "mix-blend-mode"]) {
      if (n.attrs[a] !== undefined) {
        got[a] = n.attrs[a];
      }
    }
    return got;
  };
  const walk = (n: SvgNode, inherited: string, tint: boolean) => {
    const p = props(n);
    const fill = (p.fill ?? inherited).toLowerCase();
    const over =
      tint ||
      (p["mix-blend-mode"] !== undefined && p["mix-blend-mode"] !== "normal") ||
      Number(p.opacity ?? 1) < 1 ||
      Number(p["fill-opacity"] ?? 1) < 1;
    if (SHAPES.has(n.tag)) {
      const plain = fill.startsWith("url") ? "url" : fill;
      out.set(n, over && plain !== "none" ? `~${plain}` : plain);
    }
    for (const k of n.kids) {
      walk(k, fill, over);
    }
  };
  walk(svg, "#000", false);
  return out;
}
