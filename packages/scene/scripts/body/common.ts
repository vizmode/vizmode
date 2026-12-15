/**
 * What the body's systems share (scripts/body.ts): their census
 * from the sources' trees, their parts, and the checks.
 *
 * writes anatomy/specs/<figure>.json for every figure of the systems
 * named (all unless named): nervous, eye, ear, reproductive, muscles,
 * skin. With --draw it draws them as well (scripts/anatomy.ts), all or
 * the ones named, leaves out of each spec the parts that show nowhere in
 * it, and writes the figures and the index. --census prints each
 * system's census: what its source names, which figures draw each
 * structure, and what is left out and why. --check looks every
 * BodyParts3D term up in FMA (EBI's OLS, cached in --data) and measures
 * each paired structure against its other side mirrored.
 *
 * A system's structures are its source's, not a hand list:
 * - BodyParts3D's are every mesh beneath the system's classes in the is-a
 *   tree or its wholes in the part-of tree, each named by its own concept
 *   (the one its file's header names) and its side, so every mesh is
 *   counted once. Where the model keeps a structure as two halves under
 *   one name (the cerebellum, the pons), each half is a structure of its
 *   side.
 * - The Human Reference Atlas's are every node of a model that has a
 *   mesh, named by the node.
 * Each system (scripts/body/) groups its structures into a figure's
 * parts by the trees where they say how (a lobe is its gyri, by the
 * part-of tree), names them for patients, and says why any structure is
 * left out.
 */

import fs from "node:fs";
import path from "node:path";
import type { FigureSpec, PartSpec, Source } from "../anatomy.ts";
import { readGlb, toTriangle } from "../anatomy.ts";
import type { Lists } from "../skeleton.ts";
import { sided } from "../skeleton.ts";

export type Side = "right" | "left";

/**
 * Where BodyParts3D's halves meet across (mm, its x). The brain's two
 * halves, each cut flat at the midline, end there; the body's left is +x.
 */
export const MIDLINE = -0.6556;

export interface Context {
  readonly lists: Lists;
  readonly data: string;
}

/** One structure a source names, as a census counts it. */
export interface Structure {
  /** Its term as the source names it: "right putamen", "cervix". */
  readonly term: string;
  /** Its term without its side: "putamen". */
  readonly kind: string;
  /** Its FMA concept, where the source gives one or FMA has the term. */
  readonly fma: string | null;
  readonly side: Side | null;
  readonly source: Source;
  /** How the source's trees hold it, for the census. */
  readonly found: string;
  /** BodyParts3D's meshes, by file id. */
  readonly els?: readonly string[];
  /** The Atlas's model, under the data directory, and its node. */
  readonly model?: string;
  readonly node?: string;
}

export interface Figure {
  readonly name: string;
  readonly spec: FigureSpec;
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
  figures(ctx: Context, structures: readonly Structure[]): Promise<Figure[]>;
  /**
   * Why a structure the source names is drawn in no figure, by its
   * term. A structure neither drawn nor given a reason fails the census.
   */
  readonly leftOut: readonly (readonly [RegExp, string])[];
}

// ----- BodyParts3D -------------------------------------------------------------------

/** A mesh's header: its English name and its box. */
function header(
  data: string,
  el: string,
): { name: string; lo: number[]; hi: number[] } {
  const file = path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99", `${el}.obj`);
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(1024);
  fs.readSync(fd, head, 0, 1024, 0);
  fs.closeSync(fd);
  const text = head.toString();
  // Some meshes' headers leave the name empty (FJ1450, a muscle of the
  // hand): the mesh is then named by its most specific concept.
  const name = /^# English name :(.*)$/m.exec(text)?.[1]?.trim() ?? "";
  const m = /^# Bounds\(mm\): \(([^)]+)\)-\(([^)]+)\)/m.exec(text);
  if (m === null) {
    throw new Error(`${el} has no bounds in its header`);
  }
  return {
    name,
    lo: m[1]!.split(",").map(Number),
    hi: m[2]!.split(",").map(Number),
  };
}

/**
 * Every mesh beneath these concepts, is-a classes or part-of wholes,
 * grouped into structures: each mesh named by the concept its header
 * names (else its most specific, the concept with the fewest meshes),
 * and sided by its term, or else by which half of the body it lies in.
 */
export function structuresUnder(
  ctx: Context,
  roots: readonly string[],
): Structure[] {
  const { lists, data } = ctx;
  const els = new Set<string>();
  for (const root of roots) {
    const fma = lists.id.get(root);
    if (fma === undefined) {
      throw new Error(`BodyParts3D's lists name no "${root}"`);
    }
    for (const el of [
      ...(lists.isa.get(fma) ?? []),
      ...(lists.partof.get(fma) ?? []),
    ]) {
      els.add(el);
    }
  }
  const byMesh = conceptsByMesh(lists);
  const groups = new Map<string, Structure & { els: string[] }>();
  for (const el of [...els].sort()) {
    const h = header(data, el);
    const own = [...(byMesh.get(el) ?? [])];
    const named = own.find(
      (c) => lists.name.get(c)!.toLowerCase() === h.name.toLowerCase(),
    );
    const given =
      named ??
      own.sort(
        (a, b) =>
          (lists.isa.get(a)?.size ?? Infinity) -
          (lists.isa.get(b)?.size ?? Infinity),
      )[0];
    if (given === undefined) {
      throw new Error(`${el} is in no concept`);
    }
    const s = sided(lists.name.get(given)!);
    const lies: Side | null =
      h.hi[0]! < MIDLINE + 0.5
        ? "right"
        : h.lo[0]! > MIDLINE - 0.5
          ? "left"
          : null;
    // A mesh lies where it lies, whatever its header says: FJ1469M, a
    // left mirror file, names the right flexor pollicis brevis. It is
    // then the other side's concept.
    const side = lies !== null && s.side !== lies ? lies : s.side;
    const other =
      s.side !== null && side !== s.side
        ? lists.id.get(
            lists.name
              .get(given)!
              .replace(new RegExp(`\\b${s.side}\\b`), side!),
          )
        : undefined;
    const fma = other ?? given;
    const term = lists.name.get(fma)!;
    const key = `${term}|${side}`;
    const g = groups.get(key);
    if (g === undefined) {
      groups.set(key, {
        term,
        kind: s.kind,
        fma,
        side,
        source: "bodyparts3d",
        found:
          s.side !== null && side !== s.side
            ? `header, which says ${s.side}; its mesh lies on the ${side}`
            : s.side === null && side !== null
              ? `${named === undefined ? "most specific concept" : "header"}; its ${side} half by where its mesh lies`
              : named === undefined
                ? "most specific concept"
                : "header",
        els: [el],
      });
    } else {
      g.els.push(el);
    }
  }
  return [...groups.values()];
}

let meshConcepts: Map<string, Set<string>> | null = null;

/** Every concept that names each mesh, is-a list and part-of. */
function conceptsByMesh(lists: Lists): Map<string, Set<string>> {
  if (meshConcepts === null) {
    meshConcepts = new Map();
    for (const list of [lists.isa, lists.partof]) {
      for (const [c, els] of list) {
        for (const el of els) {
          const set = meshConcepts.get(el) ?? new Set();
          set.add(c);
          meshConcepts.set(el, set);
        }
      }
    }
  }
  return meshConcepts;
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

let parentsOf: Map<string, string[]> | null = null;

function isaParents(lists: Lists): Map<string, string[]> {
  if (parentsOf === null) {
    parentsOf = new Map();
    for (const [p, kids] of lists.kids) {
      for (const k of kids) {
        parentsOf.set(k, [...(parentsOf.get(k) ?? []), p]);
      }
    }
  }
  return parentsOf;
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
  const els = of.flatMap((s) => s.els ?? []);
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
        source: "hra" as const,
        found: `node ${n.name}${n.parent === null ? "" : `, under ${n.parent}`}${side !== named ? `, which lies on the body's ${side}` : ""}`,
        model,
        node: n.name,
      };
    });
}

/**
 * Each label's FMA concept, by its exact label in FMA (EBI's OLS), kept
 * in --data's fma-search.json so a figure asks once; null for none.
 */
export async function fmaByLabel(
  data: string,
  labels: readonly string[],
): Promise<Map<string, string | null>> {
  const file = path.join(data, "fma-search.json");
  const kept = new Map<string, string | null>(
    fs.existsSync(file)
      ? Object.entries(
          JSON.parse(fs.readFileSync(file, "utf8")) as Record<
            string,
            string | null
          >,
        )
      : [],
  );
  for (const label of labels) {
    if (kept.has(label)) {
      continue;
    }
    const res = await fetch(
      `https://www.ebi.ac.uk/ols4/api/search?q=${encodeURIComponent(label)}&ontology=fma&exact=true&fieldList=label,obo_id`,
    );
    const body = res.ok
      ? ((await res.json()) as {
          response?: { docs?: { label: string; obo_id: string }[] };
        })
      : {};
    const doc = (body.response?.docs ?? []).find(
      (d) => d.label.toLowerCase() === label.toLowerCase(),
    );
    kept.set(label, doc === undefined ? null : doc.obo_id.toUpperCase());
  }
  fs.writeFileSync(
    file,
    `${JSON.stringify(Object.fromEntries([...kept].sort(([a], [b]) => a.localeCompare(b))), null, 2)}\n`,
  );
  return kept;
}

// ----- Laterality -------------------------------------------------------------------

interface Tris {
  readonly v: number[][];
  readonly t: number[][][];
}

function trisOf(data: string, el: string): Tris {
  const lines = fs
    .readFileSync(
      path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99", `${el}.obj`),
      "utf8",
    )
    .split("\n");
  const v = lines
    .filter((l) => l.startsWith("v "))
    .map((l) => l.trim().split(/\s+/).slice(1).map(Number));
  const t = lines
    .filter((l) => l.startsWith("f "))
    .flatMap((l) => {
      const f = l
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((x) => Number(x.split("/")[0]) - 1);
      return f
        .slice(1, -1)
        .map((_, k) => [v[f[0]!]!, v[f[k + 1]!]!, v[f[k + 2]!]!]);
    });
  return { v, t };
}

/**
 * How near a left structure is to its right mirrored: each left vertex
 * reflected across the plane midway between the two (x = c, fitted from
 * their means), and its distance to the right's surface. A mirror
 * remeshed lies within a few tenths of a millimeter all over; two sides
 * modeled apart lie millimeters apart in places. Exact vertices miss a
 * mirror remeshed, or one about the model's own midline (−0.66 mm), not
 * x = 0. Returns the median and the 90th percentile, in millimeters,
 * capped at 3.
 */
export function mirrorStat(
  data: string,
  right: readonly string[],
  left: readonly string[],
): { c: number; median: number; p90: number } {
  const r = right.map((el) => trisOf(data, el));
  const l = left.map((el) => trisOf(data, el));
  const rv = r.flatMap((m) => m.v);
  const lv = l.flatMap((m) => m.v);
  const mean = (vs: number[][]) =>
    vs.reduce((a, p) => a + p[0]!, 0) / vs.length;
  const c = (mean(rv) + mean(lv)) / 2;
  const W = 3;
  const cell = (x: number) => Math.floor(x / W);
  const grid = new Map<string, number[][][]>();
  for (const t of r.flatMap((m) => m.t)) {
    const lo = [0, 1, 2].map((i) => cell(Math.min(...t.map((p) => p[i]!)) - W));
    const hi = [0, 1, 2].map((i) => cell(Math.max(...t.map((p) => p[i]!)) + W));
    for (let x = lo[0]!; x <= hi[0]!; x++) {
      for (let y = lo[1]!; y <= hi[1]!; y++) {
        for (let z = lo[2]!; z <= hi[2]!; z++) {
          const k = `${x},${y},${z}`;
          const list = grid.get(k) ?? [];
          list.push(t);
          grid.set(k, list);
        }
      }
    }
  }
  const step = Math.max(1, Math.floor(lv.length / 3000));
  const ds = lv
    .filter((_, i) => i % step === 0)
    .map((p) => {
      const q = [2 * c - p[0]!, p[1]!, p[2]!];
      let best = W;
      for (const t of grid.get(
        `${cell(q[0]!)},${cell(q[1]!)},${cell(q[2]!)}`,
      ) ?? []) {
        best = Math.min(best, toTriangle(q, t[0]!, t[1]!, t[2]!));
      }
      return best;
    })
    .sort((a, b) => a - b);
  return {
    c,
    median: ds[Math.floor(ds.length / 2)]!,
    p90: ds[Math.floor(ds.length * 0.9)]!,
  };
}

/**
 * A pair is the other's mirror where nine-tenths of the left lies within
 * half a millimeter of the right reflected: closer than two sides of a
 * body modeled apart (BodyParts3D's tibias, 1.3 mm; its testes, below).
 */
export const MIRRORED = 0.5;

// ----- The census -------------------------------------------------------------------

/** A part's meshes, both sides' where it gives them by side. */
export function elementsOf(p: PartSpec): readonly string[] {
  const e = p.elements;
  return e === undefined ? [] : "right" in e ? [...e.right, ...e.left] : e;
}

/** A part's model nodes, both sides' where it gives them by side. */
export function nodesOf(p: PartSpec): readonly string[] {
  const n = p.nodes;
  return n === undefined ? [] : "right" in n ? [...n.right, ...n.left] : n;
}

/** What a figure's part draws, as the census's structures: by mesh and by node. */
function drawsOf(spec: FigureSpec): { els: Set<string>; nodes: Set<string> } {
  return {
    els: new Set(spec.parts.flatMap(elementsOf)),
    nodes: new Set(spec.parts.flatMap(nodesOf)),
  };
}

export interface CensusRow {
  readonly structure: Structure;
  readonly figures: readonly string[];
  readonly why: string | null;
}

/**
 * Each structure with the figures that draw it, or why none does. A
 * node is drawn where a part names it or a node above it.
 */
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

export function censusOf(
  system: System,
  structures: readonly Structure[],
  figures: readonly Figure[],
  data: string,
): CensusRow[] {
  const draws = figures.map((f) => ({ name: f.name, ...drawsOf(f.spec) }));
  const above = new Map<string, string[]>();
  for (const model of new Set(
    structures.flatMap((s) => (s.model === undefined ? [] : [s.model])),
  )) {
    const nodes = modelNodes(data, model);
    for (const n of nodes) {
      const chain: string[] = [];
      let at: string | null = n.name;
      while (at !== null) {
        chain.push(at);
        at = nodes.find((m) => m.name === at)?.parent ?? null;
      }
      above.set(n.name, chain);
    }
  }
  return structures.map((s) => {
    const fs_ = draws
      .filter((d) =>
        s.node !== undefined
          ? (above.get(s.node) ?? [s.node]).some((n) => d.nodes.has(n))
          : (s.els ?? []).some((el) => d.els.has(el)),
      )
      .map((d) => d.name);
    // Drawn in a figure, but hidden there behind other parts.
    const behind = figures
      .filter((f) =>
        (s.els ?? []).some((el) => (f.spec.hidden ?? []).includes(el)),
      )
      .map((f) => f.name);
    const why =
      fs_.length > 0
        ? null
        : (system.leftOut.find(([re]) => re.test(subjectOf(s)))?.[1] ??
          (behind.length > 0
            ? `hidden behind other parts in ${behind.join(", ")}`
            : null));
    return { structure: s, figures: fs_, why };
  });
}
