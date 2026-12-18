/**
 * How a body system's structures are found (scripts/body.ts), and what
 * every system says of itself.
 *
 * A system's structures are its source's, not a hand list:
 * - BodyParts3D's are every mesh beneath the system's roots, classes in
 *   the is-a tree or wholes in the part-of tree, each named by its own
 *   concept (`conceptsOf`) and its side, so every mesh is counted once.
 *   A concept the source names once for both sides ("lumbar artery",
 *   the halves of the cerebellum), with meshes on each, is a structure
 *   of each side.
 * - The Human Reference Atlas's are every node of a model that has a
 *   mesh, named by the node.
 * Each system (scripts/body/) says how its structures make its figures'
 * parts, a part for each thing a patient or a story would name, and why
 * any structure is drawn in none. Where it lists a figure's parts, it
 * makes them with `partOf`; where the trees' own names are the list,
 * as the vessels', it says what a figure draws and keyed.ts makes a part
 * of each structure that shows large enough to point at.
 */

import fs from "node:fs";
import path from "node:path";
import type { FigureSpec, PartSpec, Source } from "../anatomy.ts";
import { MISPLACED, readGlb } from "../anatomy.ts";
import type { Lists, Side } from "../bodyparts3d.ts";
import { headerOf, idOf, meshOf, meshesOf, sided } from "../bodyparts3d.ts";
import { bothSides, meshesOfPart } from "../specs.ts";

/**
 * Where BodyParts3D's halves meet across (mm, its x). The brain's two
 * halves, each cut flat at the midline, end there; the body's left is +x.
 */
export const MIDLINE = -0.6556;

/** BodyParts3D's lists, and the directory the sources are in. */
export interface Sources {
  readonly lists: Lists;
  readonly data: string;
}

export interface Context extends Sources {
  /** A system by its name, as another's figure may draw its structures. */
  system(name: string): Found;
}

/** One structure a source names, as a census counts it. */
export interface Structure {
  /** Its term as the source names it: "right putamen", "cervix". */
  readonly term: string;
  /** Its term without its side: "putamen". */
  readonly kind: string;
  /** Its FMA concept, where the source gives one or FMA has the term. */
  readonly fma: string | null;
  /**
   * The side of a paired structure: its term's, or the one its meshes
   * lie on, where the source names both sides' once. Null for one
   * unpaired.
   */
  readonly side: Side | null;
  /** Where it lies: its side, or an unpaired one's off the middle, as the spleen's. */
  readonly lies: Side | null;
  readonly source: Source;
  /** How the source's trees hold it, for the census. */
  readonly found: string;
  /** BodyParts3D's meshes, by file id. */
  readonly els: readonly string[];
  /** The Atlas's model, under the data directory, and its node. */
  readonly model?: string;
  readonly node?: string;
}

/** A figure, and its spec or how it is made, which may draw to measure. */
export interface Figure {
  readonly name: string;
  readonly spec: FigureSpec | (() => Promise<FigureSpec>);
}

/** A body system: its census from its source's trees, and its figures. */
export interface System {
  readonly name: string;
  readonly title: string;
  /**
   * The body's regions and systems its figures are filed under for
   * search, unless a figure's spec says its own.
   */
  readonly regions: readonly string[];
  readonly systems: readonly string[];
  census(ctx: Context): Structure[];
  figures(
    ctx: Context,
    structures: readonly Structure[],
  ): Figure[] | Promise<Figure[]>;
  /**
   * Why a structure the source names is drawn in no figure, by its
   * term. A structure neither drawn nor given a reason fails the census.
   */
  readonly leftOut: readonly (readonly [RegExp, string])[];
  /**
   * FMA's labels for the concepts its figures of the Atlas give by id,
   * where they aren't found by their labels (`fmaByLabel`).
   */
  readonly terms?: Readonly<Record<string, string>>;
  /** Its Atlas parts FMA has no concept for, by key, and why. */
  readonly unnamed?: Readonly<Record<string, string>>;
}

/** A system with the structures its census finds. */
export interface Found extends System {
  readonly structures: readonly Structure[];
}

// ----- BodyParts3D -------------------------------------------------------------------

/** Whether one concept is the other's ancestor, by each one's parents. */
function above(
  a: string,
  b: string,
  parents: ReadonlyMap<string, readonly string[]>,
): boolean {
  const seen = new Set<string>();
  const queue = [...(parents.get(b) ?? [])];
  for (let c = queue.pop(); c !== undefined; c = queue.pop()) {
    if (c === a) {
      return true;
    }
    if (!seen.has(c)) {
      seen.add(c);
      queue.push(...(parents.get(c) ?? []));
    }
  }
  return false;
}

const concepts = new WeakMap<Lists, Map<string, string>>();

/**
 * Each mesh's own concept, by its file id: the one its header names; for
 * a header that is empty or names none of the concepts that hold it, the
 * most specific the is-a list gives it, the one with the fewest meshes
 * (anatomy.ts's rule), else the part-of list's. On a tie, the one
 * beneath the other in that list's tree; where neither is, the longer
 * term, which names the more specific concept.
 */
function conceptsOf({ lists, data }: Sources): ReadonlyMap<string, string> {
  const had = concepts.get(lists);
  if (had !== undefined) {
    return had;
  }
  const out = new Map<string, string>();
  const nameOf = (fma: string) => lists.name.get(fma)!;
  for (const list of [lists.isa, lists.partof]) {
    for (const [fma, els] of list) {
      const term = nameOf(fma).toLowerCase();
      for (const el of els) {
        if (!out.has(el) && headerOf(data, el).name.toLowerCase() === term) {
          out.set(el, fma);
        }
      }
    }
  }
  for (const [list, parents] of [
    [lists.isa, isaParents(lists)],
    [lists.partof, lists.wholes],
  ] as const) {
    const best = new Map<string, string>();
    for (const [fma, els] of list) {
      for (const el of els) {
        const b = best.get(el);
        const size = b === undefined ? Infinity : list.get(b)!.size;
        if (
          els.size < size ||
          (els.size === size &&
            (above(b!, fma, parents) ||
              (!above(fma, b!, parents) &&
                nameOf(fma).length > nameOf(b!).length)))
        ) {
          best.set(el, fma);
        }
      }
    }
    for (const [el, fma] of best) {
      if (!out.has(el)) {
        out.set(el, fma);
      }
    }
  }
  concepts.set(lists, out);
  return out;
}

/**
 * The side a mesh lies on, by the box its header gives: the one it
 * reaches farther to, of the middle where the model's halves meet. Null
 * for one that crosses the middle, by more than half a millimeter or a
 * tenth of its width.
 */
export function lyingSide(data: string, el: string): Side | null {
  const [lo, hi] = headerOf(data, el).box;
  const right = MIDLINE - lo[0]!;
  const left = hi[0]! - MIDLINE;
  const over = Math.min(right, left);
  return over > 0.5 || over > 0.1 * (right + left)
    ? null
    : left > right
      ? "left"
      : "right";
}

/**
 * Every structure beneath these concepts, is-a classes or part-of
 * wholes, in the order of their meshes' ids, none of them misplaced
 * (anatomy.ts's MISPLACED).
 */
export function structuresUnder(
  ctx: Sources,
  roots: readonly string[],
): Structure[] {
  const { lists, data } = ctx;
  const own = conceptsOf(ctx);
  const els = new Set(roots.flatMap((r) => [...meshesOf(lists, r)]));
  // Each concept's meshes, with the side each lies on.
  const held = new Map<string, { lies: Side | null; el: string }[]>();
  for (const el of [...els].sort()) {
    if (el in MISPLACED) {
      continue;
    }
    let fma = own.get(el)!;
    const lies = lyingSide(data, el);
    // A mesh lies where it lies, whatever its header says: FJ1469M, a
    // left mirror file, names the right flexor pollicis brevis. It is
    // then the other side's concept.
    const term = lists.name.get(fma)!;
    const { side } = sided(term);
    if (side !== null && lies !== null && side !== lies) {
      fma = idOf(lists, term.replace(new RegExp(`\\b${side}\\b`), lies));
    }
    held.set(fma, [...(held.get(fma) ?? []), { lies, el }]);
  }
  const out: Structure[] = [];
  for (const [fma, meshes] of held) {
    const term = lists.name.get(fma)!;
    const { side, kind } = sided(term);
    const base = {
      term,
      kind,
      fma,
      source: "bodyparts3d",
    } as const;
    const on = (lies: Side) =>
      meshes.filter((m) => m.lies === lies).map((m) => m.el);
    const [right, left] = [on("right"), on("left")];
    const all = meshes.map((m) => m.el);
    if (side !== null) {
      const moved = all.some(
        (el) => sided(lists.name.get(own.get(el)!)!).side !== side,
      );
      out.push({
        ...base,
        side,
        lies: side,
        found: moved
          ? `the other side's concept; its mesh lies on the ${side}`
          : "its concept",
        els: all,
      });
    } else if (
      right.length > 0 &&
      left.length > 0 &&
      right.length + left.length === all.length
    ) {
      for (const [s, mine] of [
        ["right", right],
        ["left", left],
      ] as const) {
        out.push({
          ...base,
          side: s,
          lies: s,
          found: `its concept, for both sides; its ${s} half by where its meshes lie`,
          els: mine,
        });
      }
    } else {
      out.push({
        ...base,
        side: null,
        lies:
          right.length === all.length
            ? "right"
            : left.length === all.length
              ? "left"
              : null,
        found: "its concept",
        els: all,
      });
    }
  }
  return out.sort((a, b) => (a.els[0]! < b.els[0]! ? -1 : 1));
}

/** A concept's wholes in the part-of tree, nearest first, by name. */
export function wholesOf(lists: Lists, fma: string): string[] {
  const out: string[] = [];
  const queue = [fma];
  while (true) {
    const c = queue.shift();
    if (c === undefined) {
      break;
    }
    for (const w of lists.wholes.get(c) ?? []) {
      const n = lists.name.get(w)!;
      if (!out.includes(n)) {
        out.push(n);
        queue.push(w);
      }
    }
  }
  return out;
}

/** A concept's classes in the is-a tree, by name. */
export function classesOf(lists: Lists, fma: string): string[] {
  const parents = isaParents(lists);
  const out: string[] = [];
  const queue = [fma];
  while (true) {
    const c = queue.shift();
    if (c === undefined) {
      break;
    }
    for (const p of parents.get(c) ?? []) {
      const n = lists.name.get(p)!;
      if (!out.includes(n)) {
        out.push(n);
        queue.push(p);
      }
    }
  }
  return out;
}

const parentsOf = new WeakMap<Lists, Map<string, string[]>>();

/** Each concept's is-a parents, by FMA id. */
export function isaParents(lists: Lists): ReadonlyMap<string, string[]> {
  const had = parentsOf.get(lists);
  if (had !== undefined) {
    return had;
  }
  const out = new Map<string, string[]>();
  for (const [p, kids] of lists.kids) {
    for (const k of kids) {
      out.set(k, [...(out.get(k) ?? []), p]);
    }
  }
  parentsOf.set(lists, out);
  return out;
}

/**
 * A part drawn from these structures' meshes, with their FMA concepts;
 * a figure of these systems is drawn once, never for each side, so its
 * meshes are named outright.
 */
export function partOf(
  key: string,
  name: string,
  system: string,
  of: readonly Structure[],
  more: Partial<PartSpec> = {},
): PartSpec {
  if (of.length === 0) {
    throw new Error(`${key}: no structure`);
  }
  const els = of.flatMap((s) => s.els);
  const nodes = of.flatMap((s) => (s.node === undefined ? [] : [s.node]));
  const fma = [...new Set(of.flatMap((s) => (s.fma === null ? [] : [s.fma])))];
  return {
    key,
    name,
    system,
    ...(els.length > 0 ? { elements: els } : {}),
    ...(nodes.length > 0 ? { nodes } : {}),
    ...(fma.length > 0 ? { fma } : {}),
    ...more,
  };
}

/** The source's sling behind the gut, a half of it on each side. */
const SLING = ["FJ2551", "FJ2546"];

/**
 * The rectum as the two parts its one mesh holds: the canal starts where
 * the puborectalis slings round the gut, by that muscle's upper edge on
 * the middle, and is the rest of it, to the anus.
 */
export function gutEnd(ctx: Sources, rectum: PartSpec): readonly PartSpec[] {
  const behind = SLING.flatMap((el) => meshOf(ctx.data, el).v).filter(
    ([x]) => Math.abs(x! - MIDLINE) < 6,
  );
  // Its front ends lie on the middle too, at the pubis.
  const back = Math.max(...behind.map(([, y]) => y!));
  const at = Math.max(
    ...behind.filter(([, y]) => y! > back - 12).map(([, , z]) => z!),
  );
  return [
    { ...rectum, parted: { at, keep: "above" } },
    {
      ...rectum,
      key: "anal_canal",
      name: "Anal canal, the last of the gut, where hemorrhoids swell",
      fma: ["FMA15703"],
      parted: { at, keep: "below" },
    },
  ];
}

// ----- The Human Reference Atlas ---------------------------------------------------

/** A node of an Atlas model: its name, its parent's, and whether it has a mesh. */
export interface Node {
  readonly name: string;
  readonly parent: string | null;
  readonly mesh: boolean;
  readonly children: readonly string[];
}

/** An Atlas model's nodes, in the order its tree lists them. */
export function modelNodes(data: string, file: string): Node[] {
  const buf = fs.readFileSync(path.join(data, file));
  const json = JSON.parse(
    buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"),
  ) as {
    scene?: number;
    scenes: { nodes: number[] }[];
    nodes: { name?: string; mesh?: number; children?: number[] }[];
  };
  const out: Node[] = [];
  const walk = (i: number, parent: string | null) => {
    const n = json.nodes[i]!;
    const name = n.name ?? `node ${i}`;
    out.push({
      name,
      parent,
      mesh: n.mesh !== undefined,
      children: (n.children ?? []).map(
        (c) => json.nodes[c]!.name ?? `node ${c}`,
      ),
    });
    for (const c of n.children ?? []) {
      walk(c, name);
    }
  };
  for (const r of json.scenes[json.scene ?? 0]!.nodes) {
    walk(r, null);
  }
  return out;
}

/**
 * A node's term and side, from its name: "VH_M_peripheral_zone_of_
 * prostate_R" is the peripheral zone of the prostate, on the right.
 */
export function nodeTerm(name: string): { kind: string; side: Side | null } {
  const bare = name.replace(/^(VH_[MF]_|Allen_)/, "");
  const m = /_([LR])$/.exec(bare);
  return {
    kind: (m === null ? bare : bare.slice(0, -2))
      .replaceAll("_", " ")
      .replace(/ +/g, " ")
      .trim(),
    side: m === null ? null : m[1] === "R" ? "right" : "left",
  };
}

/** Every node of a model that has a mesh, as a structure. */
export function modelStructures(data: string, model: string): Structure[] {
  const meshes = readGlb(path.join(data, model));
  return modelNodes(data, model)
    .filter((n) => n.mesh)
    .map((n) => {
      const { kind, side: named } = nodeTerm(n.name);
      // A node lies where it lies, whatever its name says: the prostate
      // model's vas_deferens_L lies on the body's right. The Atlas's
      // body has its midline at x = 0, the body's left toward +x.
      let lo = Infinity;
      let hi = -Infinity;
      for (const m of meshes.get(n.name) ?? []) {
        for (let i = 0; i < m.pos.length; i += 3) {
          lo = Math.min(lo, m.pos[i]!);
          hi = Math.max(hi, m.pos[i]!);
        }
      }
      // By its middle: a duct may run to the midline from its side.
      const mid = (lo + hi) / 2;
      const lies: Side | null = mid < -2 ? "right" : mid > 2 ? "left" : null;
      const side = named !== null && lies !== null ? lies : named;
      return {
        term: side === null ? kind : `${kind} (${side})`,
        kind,
        fma: null,
        side,
        lies,
        source: "hra" as const,
        found: `node ${n.name}${n.parent === null ? "" : `, under ${n.parent}`}${side !== named ? `, which lies on the body's ${side}` : ""}`,
        els: [],
        model,
        node: n.name,
      };
    });
}

// ----- The census -------------------------------------------------------------------

export interface CensusRow {
  readonly structure: Structure;
  /** The figures that draw it. */
  readonly figures: readonly string[];
  /** Why none does, where none does; null for no reason given. */
  readonly why: string | null;
}

/**
 * What a reason's pattern is tested against: the term, with the side
 * where the term does not say it ("external intercostal muscle (left)",
 * the left of a mesh pair the source names once).
 */
function subjectOf(s: Structure): string {
  return s.side !== null && !s.term.includes(s.side)
    ? `${s.term} (${s.side})`
    : s.term;
}

/**
 * Each structure with the figures that draw it, of any system, or why
 * none does. A node is drawn where a part names it or a node above it.
 * The faint skeleton behind an organ's figure (`context`) draws nothing.
 */
export function censusOf(
  system: System,
  structures: readonly Structure[],
  figures: readonly { readonly name: string; readonly spec: FigureSpec }[],
  { lists, data }: Sources,
): CensusRow[] {
  const draws = figures.map(({ name, spec }) => ({
    name,
    from: new Set(
      spec.parts
        .filter((p) => p.system !== "context")
        .flatMap((p) => [
          ...meshesOfPart(lists, p, null),
          ...bothSides(p.nodes),
        ]),
    ),
    hidden: new Set(spec.hidden),
  }));
  const above = new Map<string, string[]>();
  for (const model of new Set(
    structures.flatMap((s) => (s.model === undefined ? [] : [s.model])),
  )) {
    const parent = new Map(
      modelNodes(data, model).map((n) => [n.name, n.parent]),
    );
    for (const name of parent.keys()) {
      const chain = [name];
      for (let at = parent.get(name); at != null; at = parent.get(at)) {
        chain.push(at);
      }
      above.set(name, chain);
    }
  }
  return structures.map((structure) => {
    const { node } = structure;
    const from = node === undefined ? structure.els : above.get(node)!;
    const within = (key: "from" | "hidden") =>
      draws.filter((d) => from.some((x) => d[key].has(x))).map((d) => d.name);
    const drawn = within("from");
    const behind = within("hidden");
    const why =
      drawn.length > 0
        ? null
        : (system.leftOut.find(([re]) => re.test(subjectOf(structure)))?.[1] ??
          (behind.length > 0
            ? `hidden behind other parts in ${behind.join(", ")}`
            : null));
    return { structure, figures: drawn, why };
  });
}
