/**
 * Measures how Callouts lay out labels across a fixed corpus of
 * figures, for comparing a change to Callouts before and after:
 *
 *     node packages/scene/scripts/callouts-corpus.ts measure out.json [--png dir] [--only a,b] [--set name] [--numbered] [--light] [--steps] [--order reverse|shuffle:seed] [--resume]
 *     node packages/scene/scripts/callouts-corpus.ts compare before.json after.json
 *     node packages/scene/scripts/callouts-corpus.ts time out.json [--only a,b] [--set name] [--times n]
 *     node packages/scene/scripts/callouts-corpus.ts sheet out.png dirA dirB case…
 *
 * The corpus: every anatomy figure with every part labeled (a figure of
 * more than LOTS parts with an even LOTS of them, as a story would
 * pick), each at story size (6 wide, or 7 tall for a tall one); the
 * tissue figures again with "open" as their guide says; every species
 * in its plan's default pose and in one other mood; every crustacean
 * in profile facing right, a crab with all its parts labeled and each
 * with its first walking leg alone, where its claw's arm lies over the
 * leg (#242); every anemone seen from above, withdrawn, with its mouth
 * alone, which its column lies over; and the Rig's four plans and a
 * Person, each with all its
 * parts labeled.
 *
 * For each layout it records the warnings on the Callouts, every
 * leader's length, and how much of each runs inside parts of the
 * drawing other than its own (`inside`), measured by geometry alone,
 * not by Callouts' own rules, so the measure holds whatever rule
 * Callouts follows. A leader whose `inside` passes CROSSES runs across
 * a body. And each leader that ends on another part (`on`): where
 * another part's fill or stroke is drawn over its own at the leader's
 * first point, so the dot sits on that part and names it. And each
 * leader that runs through another label's words (`words`). One frame
 * at a time, as a loaded machine needs.
 *
 * `--set` measures one of the three sets of cases a change is held to
 * (callouts-sets.json, notebooks/callouts.md): "sample", every sixth
 * case and six known to change; "nested", every third of the most
 * nested besides; and "heldOut", one case of each figure in no earlier
 * set, drawn at random before any change was measured on it.
 * `--numbered` gives the labels "numbered": "auto", and each layout
 * records how many labels are numbered (`badges`).
 *
 * With `--steps`, each layout is searched for in slices, as a viewer
 * does (steps.ts), and `held` records the longest the page would have
 * been held, so `compare` can say both ways draw the same.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { renderAsync } from "@resvg/resvg-js";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { BACKGROUND, LIGHT_BACKGROUND } from "../src/color.ts";
import { LIGHT } from "../src/effects.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { FONT_FILES, createShaper } from "../src/shape.ts";
import type { Box } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { COVER_ALPHA } from "../src/lint.ts";
import { markLines } from "../src/region.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import type { Numbering } from "../src/callouts.ts";
import { hearCosts, hearNumbering } from "../src/callouts.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { SearchPending, Searches } from "../src/steps.ts";
import { frameToSvg } from "../src/svg.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIGURES = path.join(HERE, "..", "anatomy", "figures");
const SPECIES = path.join(HERE, "..", "rigs", "species");

/** The most labels a figure is given: more is a legend's job ("numbered"). */
const LOTS = 16;

/** How far into other parts a leader runs before it counts as crossing a body. */
const CROSSES = 0.5;

/** The tissue units, whose guide says to give their Callouts "open". */
const TISSUES = [
  "nephron",
  "renal_corpuscle",
  "liver_lobule",
  "portal_triad",
  "pulmonary_alveolus",
  "intestinal_villus",
];

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const shaper = await createShaper({
  loadMathEngine: () => import("../src/math-engine.ts"),
  fonts: Object.fromEntries(
    Object.entries(FONT_FILES).map(([face, file]) => [
      face,
      new Uint8Array(
        fs.readFileSync(new URL(file, new URL("../fonts/", import.meta.url))),
      ),
    ]),
  ),
});

/** Every asset on disk, pinned at its version. */
const files = new Map<string, string>();
for (const dir of [FIGURES, SPECIES]) {
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    files.set(f.replace(/\.json$/, ""), path.join(dir, f));
  }
}
const texts = new Map<string, string>();
const text = (name: string): string => {
  let t = texts.get(name);
  if (t === undefined) {
    t = fs.readFileSync(files.get(name)!, "utf8");
    texts.set(name, t);
  }
  return t;
};
const PINS: AssetTable = Object.fromEntries(
  [...files.keys()].map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);
setAssetLoader((name, version) => {
  if (!files.has(name)) {
    return undefined;
  }
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

/** One layout of the corpus. */
interface Case {
  readonly name: string;
  readonly figure: SceneNode;
  /** The parts labeled, by key, with their names. */
  readonly parts: readonly (readonly [string, string])[];
  readonly open?: readonly string[];
  /** Whether the layout may number the labels ("numbered": "auto"). */
  readonly numbered?: boolean;
}

/** An even `n` of a list, first and last kept. */
function evenly<T>(list: readonly T[], n: number): T[] {
  if (list.length <= n) {
    return [...list];
  }
  return Array.from(
    { length: n },
    (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]!,
  );
}

function run(nodes: SceneNode[], name = "corpus"): Frame {
  const scene: Scene = { name, nodes, params: {}, camera: {} };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

/**
 * A layout drawn once its assets have loaded. `name` names its scene:
 * a scene drawn again under the same name takes the labels' layout
 * kept from before, so a layout checked on the way is drawn under
 * another, and the one measured is laid out afresh.
 */
async function settled(nodes: SceneNode[], name?: string): Promise<Frame> {
  let f = run(nodes, name);
  for (let i = 0; i < 5 && f.pending !== undefined; i++) {
    await f.pending;
    f = run(nodes, name);
  }
  return f;
}

/** This process's time on a processor, in milliseconds. */
function processor(): number {
  const { user, system } = process.cpuUsage();
  return (user + system) / 1000;
}

/**
 * A layout drawn as a viewer draws one, its search in slices, with the
 * longest stretch the page was held for and how many there were.
 */
async function settledInSteps(
  nodes: SceneNode[],
): Promise<{ frame: Frame; held: number; stretches: number }> {
  let held = 0;
  let stretches = 0;
  let since = processor();
  const rest = () => {
    held = Math.max(held, processor() - since);
    stretches++;
  };
  const searches = new Searches({
    now: processor,
    next: async () => {
      rest();
      await new Promise((resolve) => setImmediate(resolve));
      since = processor();
    },
  });
  const scene: Scene = { name: "corpus", nodes, params: {}, camera: {} };
  while (true) {
    let ready: Promise<unknown> | undefined;
    since = processor();
    try {
      const frame = evaluateScene(scene, STANDARD_COMPONENTS, shaper, {
        assets: PINS,
        lint: false,
        searches,
      });
      ready = frame.pending;
      if (ready === undefined) {
        rest();
        // Again with the check's warnings, which no viewer asks for.
        return { frame: run(nodes), held, stretches };
      }
    } catch (err) {
      if (!(err instanceof SearchPending)) {
        throw err;
      }
      ready = err.ready;
    }
    await ready;
  }
}

/** A figure at story size: 6 wide, or 7 tall where 6 wide would be taller. */
async function storySized(node: SceneNode, sized: "size" | "place") {
  const at = (w: number): SceneNode =>
    sized === "size"
      ? { ...node, props: { ...node.props, size: w, at: [0, 0.4] } }
      : { ...node, place: [{ center: [0, 0.4] }, { width: w }] };
  const f = await settled([at(6)]);
  const b = f.nodes.get(node.id)?.box;
  const h = b === undefined ? 0 : b.y1 - b.y0;
  return h > 7 ? at((6 * 7) / h) : at(6);
}

/** Every case, or those of the figures `only` names. */
async function corpus(only?: readonly string[]): Promise<Case[]> {
  const figures =
    only === undefined
      ? undefined
      : new Set(only.map((c) => c.split(/[:+]/)[0]!));
  const out: Case[] = [];
  for (const name of [...files.keys()].sort()) {
    if (figures?.has(name) === false) {
      continue;
    }
    const file = files.get(name)!;
    const asset = JSON.parse(text(name)) as Asset & {
      parts: { key: string; name: string; offered?: false }[];
      body: { plan?: string; build?: { form?: string; legs?: string } };
    };
    if (file.startsWith(FIGURES)) {
      const parts = evenly(
        asset.parts
          .filter((p) => p.offered !== false)
          .map((p) => [p.key, p.name] as const),
        LOTS,
      );
      const figure = await storySized(
        { id: "f", use: "Anatomy", props: { figure: name } },
        "size",
      );
      out.push({ name, figure, parts });
      if (TISSUES.includes(name)) {
        out.push({ name: `${name}+open`, figure, parts, open: ["f"] });
      }
      continue;
    }
    const plan = asset.body.plan!;
    const parts = asset.parts
      .filter((p) => p.offered !== false)
      .map((p) => [p.key, p.name] as const);
    const other: Record<string, Record<string, unknown>> = {
      Quadruped: { mood: "afraid" },
      // A bird on running legs never flies.
      Avian: {
        pose: asset.body.build?.legs === "running" ? "run" : "fly",
      },
      Pinniped: { mood: "calling" },
      Fish: { mood: "fleeing", swim: 0.6 },
      Serpent: { mood: "striking" },
      Reptile: { mood: "threatening" },
      Insect: { mood: "alert", stride: 0.3 },
      Arachnid: { mood: "threat" },
    };
    for (const [mood, extra] of [
      ["rest", {}],
      [Object.values(other[plan] ?? {})[0], other[plan] ?? {}],
    ] as const) {
      const figure = await storySized(
        { id: "f", use: plan, props: { asset: name, ...extra } },
        "place",
      );
      out.push({ name: `${name}:${String(mood)}`, figure, parts });
    }
    if (plan === "Cnidarian" && asset.body.build?.form === "anemone") {
      // Seen from above, withdrawn, where the column lies over the mouth's
      // middle: a leader to the mouth ended on the column (#242).
      const figure = await storySized(
        {
          id: "f",
          use: plan,
          props: { asset: name, view: "above", mood: "withdrawn" },
        },
        "place",
      );
      out.push({
        name: `${name}:above-withdrawn`,
        figure,
        parts: parts.filter(([k]) => k === "mouth"),
      });
    }
    if (plan === "Crustacean") {
      // In profile, where a claw's arm lies over the first walking leg:
      // a crab, which faces the front at rest, with all its parts, and
      // every form with that leg alone.
      const figure = await storySized(
        { id: "f", use: plan, props: { asset: name, facing: "right" } },
        "place",
      );
      if (asset.body.build?.form === "crab") {
        out.push({ name: `${name}:profile`, figure, parts });
      }
      out.push({
        name: `${name}:leg1`,
        figure,
        parts: parts.filter(([k]) => k === "leg1"),
      });
    }
  }
  const rigs: [string, SceneNode][] = [
    ...["biped", "quadruped", "winged", "legs"].map(
      (plan): [string, SceneNode] => [
        `rig:${plan}`,
        { id: "f", use: "Rig", props: { plan } },
      ],
    ),
    ["person", { id: "f", use: "Person", props: {} }],
    [
      "person:walk",
      { id: "f", use: "Person", props: { pose: "walk", facing: "right" } },
    ],
  ];
  for (const [name, node] of rigs) {
    if (only?.includes(name) === false) {
      continue;
    }
    const figure = await storySized(node, "place");
    const f = await settled([figure]);
    // A Rig's bones, each keyed under "rig"; a Person's named parts.
    const keys =
      node.use === "Rig"
        ? new Set(
            f.marks
              .filter((m) => m.node === "f")
              .map((m) => m.key.split("/")[2]!)
              .filter(
                (k) =>
                  k !== undefined && !/^(path|text|math|group|use)\d+$/.test(k),
              ),
          )
        : [
            "head",
            "torso",
            "armL",
            "armR",
            "legL",
            "legR",
            "handL",
            "handR",
            "mouth",
            "eyeL",
            "browR",
          ];
    const parts = [...keys].map((k) => [k, k] as const);
    out.push({ name, figure, parts: evenly(parts, LOTS) });
  }
  return out;
}

/** The case's parts its figure draws, under a scene of their own. */
async function drawnParts(c: Case): Promise<Case["parts"]> {
  let shown = c.parts;
  for (let i = 0; i < c.parts.length; i++) {
    const f = await settled(nodesOf({ ...c, parts: shown }), "parts drawn");
    const missing = f.issues
      .filter((x) => x.severity === "error" && x.node === "c")
      .map(
        (x) =>
          /names "f\.([^"]+)", but "f(?:" has no part|\.[^"]+" is not drawn now)/.exec(
            x.message,
          )?.[1],
      )
      .filter((k) => k !== undefined);
    if (missing.length === 0) {
      break;
    }
    shown = shown.filter(([k]) => !missing.includes(k));
  }
  return shown;
}

function nodesOf(c: Case): SceneNode[] {
  return [
    c.figure,
    {
      id: "c",
      use: "Callouts",
      props: {
        around: "f",
        ...(c.open === undefined ? {} : { open: c.open }),
        ...(c.numbered === true ? { numbered: "auto" } : {}),
        labels: c.parts.map(([k, name]) => ({ to: `f.${k}`, text: name })),
      },
    },
  ];
}

type Ring = Float64Array;

/** Whether a point lies inside rings, even-odd. */
function within(rings: readonly Ring[], x: number, y: number): boolean {
  let odd = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i]!;
      const yi = r[i + 1]!;
      const xj = r[j]!;
      const yj = r[j + 1]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        odd = !odd;
      }
    }
  }
  return odd;
}

/** A filled shape of the figure, its clips with it, and its part's keys. */
interface Shape {
  readonly keys: readonly string[];
  readonly rings: readonly Ring[];
  readonly clips: readonly (readonly Ring[])[];
  readonly box: readonly [number, number, number, number];
}

function shapesOf(f: Frame): Shape[] {
  const out: Shape[] = [];
  for (const m of f.marks) {
    if (
      m.node !== "f" ||
      m.fill === null ||
      m.fill[3] * m.opacity < 0.1 ||
      m.glyph !== undefined
    ) {
      continue;
    }
    const rings = markLines(m);
    if (rings.length === 0) {
      continue;
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const r of rings) {
      for (let i = 0; i < r.length; i += 2) {
        x0 = Math.min(x0, r[i]!);
        x1 = Math.max(x1, r[i]!);
        y0 = Math.min(y0, r[i + 1]!);
        y1 = Math.max(y1, r[i + 1]!);
      }
    }
    const clips = (m.clip ?? []).map((c) =>
      markLines({
        ...m,
        path: c.path,
        matrix: c.matrix,
        fill: [0, 0, 0, 1],
      }),
    );
    out.push({
      keys: m.key.split("/").slice(1),
      rings,
      clips,
      box: [x0, y0, x1, y1],
    });
  }
  return out;
}

/** The leaders the Callouts drew, by label key: each a polyline or several. */
function leadersOf(f: Frame): Map<string, [number, number][][]> {
  const out = new Map<string, [number, number][][]>();
  for (const m of f.marks) {
    if (m.node !== "c" || !m.key.endsWith("/leader")) {
      continue;
    }
    const key = m.key.split("/")[1]!;
    const lines = markLines(m).map((l) => {
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < l.length; i += 2) {
        pts.push([l[i]!, l[i + 1]!]);
      }
      return pts;
    });
    out.set(key, [...(out.get(key) ?? []), ...lines]);
  }
  return out;
}

/**
 * The leaders that run through another label's words, each as its own
 * label's key and the other's: a leader that enters the box of the
 * words by more than 0.02. The check says it of two labels once or not
 * at all, so its warnings count fewer.
 */
function throughWords(f: Frame): string[] {
  const words = new Map<string, Box>();
  for (const m of f.marks) {
    const key = m.key.split("/")[1]!;
    if (m.node !== "c" || /\/(leader|dot\d*)$/.test(m.key)) {
      continue;
    }
    const b = markBox(m);
    const a = words.get(key) ?? b;
    words.set(key, {
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1),
    });
  }
  const out: string[] = [];
  for (const [by, lines] of leadersOf(f)) {
    for (const [key, b] of words) {
      const enters = lines.some((pts) =>
        pts.some((q, i) => i > 0 && segmentEnters(pts[i - 1]!, q, b, 0.02)),
      );
      if (key !== by && enters) {
        out.push(`${by} through ${key}`);
      }
    }
  }
  return out;
}

/** Whether a segment enters a box by more than a margin. */
function segmentEnters(
  a: readonly [number, number],
  b: readonly [number, number],
  box: Box,
  margin: number,
): boolean {
  let from = 0;
  let to = 1;
  for (const [p, d, lo, hi] of [
    [a[0], b[0] - a[0], box.x0 + margin, box.x1 - margin],
    [a[1], b[1] - a[1], box.y0 + margin, box.y1 - margin],
  ] as const) {
    if (d === 0) {
      if (p <= lo || p >= hi) {
        return false;
      }
      continue;
    }
    const [u, v] = [(lo - p) / d, (hi - p) / d];
    from = Math.max(from, Math.min(u, v));
    to = Math.min(to, Math.max(u, v));
  }
  return from < to;
}

/**
 * The leaders that end on another part, by label key, each with the
 * key of the mark drawn over its own part at its first point: the
 * topmost fill of the figure there that hides what lies beneath it
 * (COVER_ALPHA, as the check counts a cover), where that fill is not
 * the label's own part and the part is drawn beneath it.
 */
function endsOnOthers(f: Frame): Record<string, string> {
  const drawn = f.marks.filter((m) => m.node === "f" && m.glyph === undefined);
  const lines = new Map(drawn.map((m) => [m, markLines(m)]));
  const clips = new Map(
    drawn.map((m) => [
      m,
      (m.clip ?? []).map((c) =>
        markLines({ ...m, path: c.path, matrix: c.matrix, fill: [0, 0, 0, 1] }),
      ),
    ]),
  );
  type Drawn = (typeof drawn)[number];
  /** Whether a mark's fill or stroke, at least so opaque, is at a point. */
  const holds = (m: Drawn, x: number, y: number, least: number): boolean =>
    ((m.fill !== null &&
      m.fill[3] > 0 &&
      m.fill[3] * m.opacity >= least &&
      within(lines.get(m)!, x, y)) ||
      (m.stroke !== null &&
        m.stroke[3] > 0 &&
        m.stroke[3] * m.opacity >= least &&
        lines.get(m)!.some((l) => near(l, x, y) <= m.width / 2))) &&
    clips.get(m)!.every((c) => within(c, x, y));
  const out: Record<string, string> = {};
  for (const [key, leaders] of leadersOf(f)) {
    const own = (m: Drawn) => m.key.split("/").slice(1).includes(key);
    for (const pts of leaders) {
      const [x, y] = pts[0]!;
      const last = drawn.findLastIndex((m) => own(m) && holds(m, x, y, 0));
      const top = drawn.findLast(
        (m, i) => i > last && !own(m) && holds(m, x, y, COVER_ALPHA),
      );
      if (last >= 0 && top !== undefined) {
        out[key] = top.key.slice(2);
      }
    }
  }
  return out;
}

/** How far a point lies from a polyline. */
function near(l: Float64Array, x: number, y: number): number {
  let out = Infinity;
  for (let i = 2; i + 1 < l.length; i += 2) {
    const [ax, ay] = [l[i - 2]!, l[i - 1]!];
    const [dx, dy] = [l[i]! - ax, l[i + 1]! - ay];
    const n = dx * dx + dy * dy;
    const t =
      n === 0
        ? 0
        : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / n));
    out = Math.min(out, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return out;
}

/** How long a leader runs inside shapes that are not its own part's. */
function insideOthers(
  pts: readonly [number, number][],
  shapes: readonly Shape[],
  own: string,
): number {
  const others = shapes.filter((s) => !s.keys.includes(own));
  let n = 0;
  const STEP = 0.02;
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1]!;
    const [bx, by] = pts[k]!;
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(len / STEP));
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const hit = others.some(
        (o) =>
          x >= o.box[0] &&
          x <= o.box[2] &&
          y >= o.box[1] &&
          y <= o.box[3] &&
          within(o.rings, x, y) &&
          o.clips.every((c) => within(c, x, y)),
      );
      if (hit) {
        n += len / steps;
      }
    }
  }
  return n;
}

function lengthOf(pts: readonly [number, number][]): number {
  let n = 0;
  for (let k = 1; k < pts.length; k++) {
    n += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
  }
  return n;
}

/** What a figure's layout takes with leaders alone and with "auto", in processor time, in milliseconds. */
interface Timed {
  readonly name: string;
  readonly leaders: number;
  readonly auto: number;
  /** How many warnings each draws. */
  readonly warnings: readonly [leaders: number, auto: number];
  /** The computer's load as it was timed: busy with other work, it inflates both. */
  readonly load: number;
  /** The work of each, as the layout counts it, and whether numbering stopped at its budget. */
  readonly work?: Numbering;
}

/** How many times over each side is timed unless `--times` says: the least of them stands. */
const TIMES = 3;

/** How long a figure is timed for in all, in milliseconds: a small one more times over, as chance moves it more. */
const ENOUGH = 4000;

/** How many times over two figures are laid out before any is timed. */
const WARM = 6;

/**
 * Times each figure's layout with leaders alone and with "auto", in turn
 * in one process, so that both meet the same load: the layout and the
 * check of it together, as the engine answers a beat. Each under a scene
 * of its own name, since a scene drawn again takes the layout kept.
 */
async function timeAll(args: string[]): Promise<void> {
  const out = args[0]!;
  const at = args.indexOf("--times");
  const times = at < 0 ? TIMES : Number(args[at + 1]);
  const results: Timed[] = [];
  const cases = await casesOf(args);
  // Untimed first: the first figure a process lays out runs code not yet
  // compiled, which would be charged to it.
  for (const c of await corpus(["ankle_ligaments", "eye_inside"])) {
    for (let k = 0; k < WARM; k++) {
      run(nodesOf({ ...c, numbered: true }), `warm ${k}`);
    }
  }
  for (const c of cases) {
    const parts = await drawnParts(c);
    let work: Numbering | undefined;
    hearNumbering((n) => {
      work = n;
    });
    const took = { leaders: Infinity, auto: Infinity };
    const warnings: [number, number] = [0, 0];
    let spent = 0;
    for (let k = 0; k < times || (spent < ENOUGH && k < 6 * times); k++) {
      // Whichever goes first meets colder code, so they take turns.
      const order = k % 2 === 0 ? ([0, 1] as const) : ([1, 0] as const);
      for (const auto of order) {
        const nodes = nodesOf({ ...c, parts, numbered: auto === 1 });
        const c0 = process.cpuUsage();
        const f = run(nodes, `${c.name} ${k} ${auto}`);
        const used = process.cpuUsage(c0);
        const ms = (used.user + used.system) / 1000;
        const side = auto === 1 ? "auto" : "leaders";
        spent += ms;
        took[side] = Math.min(took[side], ms);
        warnings[auto] = f.issues.filter(
          (x) => x.severity === "warning" && x.node === "c",
        ).length;
      }
    }
    hearNumbering(undefined);
    results.push({
      name: c.name,
      leaders: Math.round(took.leaders),
      auto: Math.round(took.auto),
      warnings,
      load: Math.round(os.loadavg()[0]!),
      ...(work === undefined ? {} : { work }),
    });
    fs.writeFileSync(out, JSON.stringify(results, null, 1));
    const last = results.at(-1)!;
    console.log(
      `${c.name}: leaders ${last.leaders} ms, auto ${last.auto} ms, x${(last.auto / last.leaders).toFixed(2)}, ${warnings.join(" > ")} warnings, load ${last.load}${work === undefined ? "" : `, work ${JSON.stringify(work)}`}`,
    );
  }
}

/** What one layout measures. */
interface Measured {
  readonly name: string;
  readonly labels: number;
  readonly warnings: string[];
  /** How many warnings the search counted the layout to cost, which the check should give. */
  readonly cost?: number;
  /** With "auto", the work of the leaders and of the numbering tried after, where they draw a warning. */
  readonly work?: Numbering;
  /** How many labels are numbered. */
  readonly badges?: number;
  /** How many of the warnings are of each label's leader, by key; see `warningsBy`. */
  readonly by?: Readonly<Record<string, number>>;
  /** The warnings on the figure itself, beneath its labels. */
  readonly figure?: number;
  readonly length: number;
  readonly max: number;
  readonly inside: number;
  readonly crossing: number;
  /** Each label's leader length and inside, by key. */
  readonly leaders: Record<string, [number, number]>;
  /** The leaders that end on another part, by key; see `endsOnOthers`. */
  readonly on?: Record<string, string>;
  /** The leaders through other labels' words; see `throughWords`. */
  readonly words?: readonly string[];
  readonly ms: number;
  /**
   * The processor time the layout took, in milliseconds: on a computer
   * busy with other work, the wall time says more of the others.
   */
  readonly cpu: number;
  /**
   * A digest of every mark the case drew, to the last digit, so that
   * `compare` can say two versions draw the same.
   */
  readonly drawing?: string;
  /**
   * With `--steps`: the longest the page was held for at once, in
   * milliseconds of processor time, and in how many stretches.
   */
  readonly held?: number;
  readonly stretches?: number;
}

const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * How many warnings the check gives each label on a leader: those of its
 * leader, two that cross being of both, and that its part can't be seen.
 */
function warningsBy(f: Frame): Record<string, number> {
  const out: Record<string, number> = {};
  for (const { node, severity, message } of f.issues) {
    const said =
      node === "c" && severity === "warning"
        ? /^(?:the leaders? of its labels?|its label) "([^"]+)"(?: and "([^"]+)" cross)?/.exec(
            message,
          )
        : null;
    for (const key of said?.slice(1) ?? []) {
      if (key !== undefined) {
        out[key] = (out[key] ?? 0) + 1;
      }
    }
  }
  return out;
}

/** What the search counted the last layout to cost. */
let cost: number | undefined;
hearCosts((c) => {
  cost = c;
});

/** What the last layout's numbering took. */
let numbering: Numbering | undefined;

function measure(c: Case, f: Frame, ms: number, cpu: number): Measured {
  const shapes = shapesOf(f);
  const leaders: Record<string, [number, number]> = {};
  let length = 0;
  let max = 0;
  let inside = 0;
  let crossing = 0;
  for (const [key, lines] of leadersOf(f)) {
    let l = 0;
    let i = 0;
    for (const pts of lines) {
      l += lengthOf(pts);
      i += insideOthers(pts, shapes, key);
    }
    leaders[key] = [round(l), round(i)];
    length += l;
    max = Math.max(max, l);
    inside += i;
    if (i > CROSSES) {
      crossing++;
    }
  }
  return {
    name: c.name,
    labels: c.parts.length,
    warnings: f.issues
      .filter((i) => i.severity === "warning" && i.node === "c")
      .map(formatIssue),
    ...(cost === undefined ? {} : { cost }),
    ...(numbering === undefined ? {} : { work: numbering }),
    by: warningsBy(f),
    badges: f.marks.filter((m) => m.node === "c" && m.key.endsWith("/badge"))
      .length,
    figure: f.issues.filter((i) => i.severity === "warning" && i.node === "f")
      .length,
    length: round(length),
    max: round(max),
    inside: round(inside),
    crossing,
    leaders,
    on: endsOnOthers(f),
    words: throughWords(f),
    ms: Math.round(ms),
    cpu: Math.round(cpu),
    drawing: versionOf(JSON.stringify([f.view, f.marks])),
  };
}

async function png(f: Frame, light: boolean, width = 960): Promise<Buffer> {
  const svg = frameToSvg(f, {
    width,
    ...(light
      ? { look: LIGHT, background: LIGHT_BACKGROUND }
      : { background: BACKGROUND }),
  });
  return (await renderAsync(svg)).asPng();
}

const safe = (name: string) => name.replace(/[^a-z0-9_+-]/gi, "_");

/**
 * The cases in the order asked: as listed, reversed, or shuffled by a
 * seeded generator (`shuffle:7`), the same on every machine. A layout
 * is a function of its scene alone, so every order measures the same.
 */
function ordered(cases: Case[], order: string | undefined): Case[] {
  if (order === undefined || order === "forward") {
    return cases;
  }
  if (order === "reverse") {
    return [...cases].reverse();
  }
  const seed = /^shuffle:(\d+)$/.exec(order)?.[1];
  if (seed === undefined) {
    throw new Error(
      `--order takes forward, reverse or shuffle:<seed>, not ${order}`,
    );
  }
  let t = Number(seed) >>> 0;
  const next = (): number => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...cases];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** The cases `--only` or `--set` names, or all of them. */
async function casesOf(args: readonly string[]): Promise<Case[]> {
  const flag = (n: string) => {
    const i = args.indexOf(n);
    return i < 0 ? undefined : args[i + 1];
  };
  const set = flag("--set");
  const sets = JSON.parse(
    fs.readFileSync(path.join(HERE, "callouts-sets.json"), "utf8"),
  ) as Record<string, string[]>;
  if (set !== undefined && sets[set] === undefined) {
    throw new Error(`--set takes ${Object.keys(sets).join(", ")}, not ${set}`);
  }
  const only =
    flag("--only")?.split(",") ?? (set === undefined ? undefined : sets[set]);
  const all = await corpus(only);
  return only === undefined ? all : all.filter((c) => only.includes(c.name));
}

async function measureAll(args: string[]): Promise<void> {
  const out = args[0]!;
  const flag = (n: string) => {
    const i = args.indexOf(n);
    return i < 0 ? undefined : args[i + 1];
  };
  const dir = flag("--png");
  const numbered = args.includes("--numbered");
  const light = args.includes("--light");
  const steps = args.includes("--steps");
  const cases = ordered(
    (await casesOf(args)).map((c) => ({ ...c, numbered })),
    flag("--order"),
  );
  // A run starts afresh unless asked to go on with one cut short: a
  // file kept from older code once passed its stale layouts off as a
  // change's, and looked like layouts that depend on the order run in.
  const resume = args.includes("--resume");
  hearNumbering((n) => {
    numbering = n;
  });
  const results: Measured[] =
    resume && fs.existsSync(out)
      ? (JSON.parse(fs.readFileSync(out, "utf8")) as Measured[])
      : [];
  const done = new Set(results.map((r) => r.name));
  if (dir !== undefined) {
    fs.mkdirSync(dir, { recursive: true });
  }
  for (const c of cases) {
    if (done.has(c.name)) {
      continue;
    }
    cost = undefined;
    numbering = undefined;
    const t0 = performance.now();
    const c0 = process.cpuUsage();
    const stepped = steps ? await settledInSteps(nodesOf(c)) : undefined;
    const f = stepped?.frame ?? (await settled(nodesOf(c)));
    if (f.issues.some((x) => x.severity === "error" && x.node === "c")) {
      // A part drawn only in some moods, fangs shown as the mouth opens,
      // is not there to label in the others: drop it and lay out again.
      const shown = await drawnParts(c);
      if (shown.length < c.parts.length) {
        cases.splice(cases.indexOf(c) + 1, 0, { ...c, parts: shown });
        continue;
      }
    }
    const used = process.cpuUsage(c0);
    const m: Measured = {
      ...measure(
        c,
        f,
        performance.now() - t0,
        (used.user + used.system) / 1000,
      ),
      ...(stepped === undefined
        ? {}
        : { held: round(stepped.held), stretches: stepped.stretches }),
    };
    const at = results.findIndex((r) => r.name === c.name);
    if (at >= 0) {
      results[at] = m;
    } else {
      results.push(m);
    }
    fs.writeFileSync(out, JSON.stringify(results, null, 1));
    if (dir !== undefined) {
      fs.writeFileSync(
        path.join(dir, `${safe(c.name)}.png`),
        await png(f, false),
      );
      if (light) {
        fs.writeFileSync(
          path.join(dir, `${safe(c.name)}.light.png`),
          await png(f, true),
        );
      }
    }
    console.log(
      `${c.name}: ${m.warnings.length} warnings, length ${m.length}, max ${m.max}, inside ${m.inside}, crossing ${m.crossing} (${m.ms} ms, ${m.cpu} ms processor)`,
    );
  }
}

function totals(rs: readonly Measured[]) {
  return {
    layouts: rs.length,
    warnings: rs.reduce((n, r) => n + r.warnings.length, 0),
    length: round(rs.reduce((n, r) => n + r.length, 0)),
    inside: round(rs.reduce((n, r) => n + r.inside, 0)),
    crossing: rs.reduce((n, r) => n + r.crossing, 0),
    maxOfMax: round(Math.max(...rs.map((r) => r.max))),
    sumOfMax: round(rs.reduce((n, r) => n + r.max, 0)),
    on: rs.reduce((n, r) => n + Object.keys(r.on ?? {}).length, 0),
    words: rs.reduce((n, r) => n + (r.words ?? []).length, 0),
  };
}

function compare(args: string[]): void {
  const a = JSON.parse(fs.readFileSync(args[0]!, "utf8")) as Measured[];
  const b = JSON.parse(fs.readFileSync(args[1]!, "utf8")) as Measured[];
  const byName = new Map(b.map((r) => [r.name, r]));
  const both = a.filter((r) => byName.has(r.name));
  console.log("before", JSON.stringify(totals(both)));
  console.log(
    "after ",
    JSON.stringify(totals(both.map((r) => byName.get(r.name)!))),
  );
  // The labels on a leader in both that the check warns of more after.
  const paid = both.flatMap((r) => {
    const s = byName.get(r.name)!;
    return Object.keys(r.leaders)
      .filter((k) => k in s.leaders && (s.by?.[k] ?? 0) > (r.by?.[k] ?? 0))
      .map((k) => `${r.name} ${k}`);
  });
  console.log("leaders warned of more:", paid.length, paid.join(", "));
  const changed: string[] = [];
  for (const r of both) {
    const s = byName.get(r.name)!;
    const worse: string[] = [];
    if (s.warnings.length > r.warnings.length) {
      worse.push(`warnings ${r.warnings.length}→${s.warnings.length}`);
    }
    if (s.crossing > r.crossing) {
      worse.push(`crossing ${r.crossing}→${s.crossing}`);
    }
    if (s.max > r.max + 0.05) {
      worse.push(`max ${r.max}→${s.max}`);
    }
    if (s.length > r.length + 0.05) {
      worse.push(`length ${r.length}→${s.length}`);
    }
    if (s.inside > r.inside + 0.05) {
      worse.push(`inside ${r.inside}→${s.inside}`);
    }
    const on = (m: Measured) => Object.keys(m.on ?? {}).length;
    if (on(s) > on(r)) {
      worse.push(`on another part ${on(r)}→${on(s)}`);
    }
    const words = (m: Measured) => (m.words ?? []).length;
    if (words(s) > words(r)) {
      worse.push(`through words ${words(r)}→${words(s)}`);
    }
    const same =
      JSON.stringify(r.leaders) === JSON.stringify(s.leaders) &&
      r.warnings.length === s.warnings.length;
    if (!same) {
      changed.push(r.name);
    }
    if (worse.length > 0) {
      console.log(`WORSE ${r.name}: ${worse.join(", ")}`);
    }
  }
  console.log(`changed: ${changed.length} of ${both.length}`);
  console.log(changed.join(" "));
  const digests = both.filter(
    (r) => r.drawing !== undefined && byName.get(r.name)!.drawing !== undefined,
  );
  const same = digests.filter(
    (r) => r.drawing === byName.get(r.name)!.drawing,
  ).length;
  console.log(`drawn identically: ${same} of ${digests.length}`);
}

/** A sheet of pictures, one row per case, one column per directory. */
async function sheet(args: string[]): Promise<void> {
  const [out, ...rest] = args;
  const dirs = rest.filter(
    (r) => fs.existsSync(r) && fs.statSync(r).isDirectory(),
  );
  const cases = rest.filter((r) => !dirs.includes(r));
  const light = cases.includes("--light");
  const names = cases.filter((c) => c !== "--light");
  const W = 960;
  const H = 540;
  const label = 28;
  const tiles: string[] = [];
  names.forEach((name, row) => {
    dirs.forEach((dir, col) => {
      const file = path.join(dir, `${safe(name)}${light ? ".light" : ""}.png`);
      if (!fs.existsSync(file)) {
        return;
      }
      const data = fs.readFileSync(file).toString("base64");
      const x = col * W;
      const y = row * (H + label);
      tiles.push(
        `<text x="${x + 8}" y="${y + 20}" font-size="18" fill="${light ? "#222" : "#ddd"}" font-family="sans-serif">${name} — ${path.basename(dir)}</text>`,
        `<image x="${x}" y="${y + label}" width="${W}" height="${H}" href="data:image/png;base64,${data}"/>`,
      );
    });
  });
  const w = dirs.length * W;
  const h = names.length * (H + label);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${light ? "#fff" : "#111"}"/>${tiles.join("")}</svg>`;
  const fontFiles = Object.values(FONT_FILES).map((f) =>
    fileURLToPath(new URL(f, new URL("../fonts/", import.meta.url))),
  );
  fs.writeFileSync(
    out!,
    (
      await renderAsync(svg, { font: { fontFiles, loadSystemFonts: false } })
    ).asPng(),
  );
}

const [command, ...args] = process.argv.slice(2);
if (command === "measure") {
  await measureAll(args);
} else if (command === "time") {
  await timeAll(args);
} else if (command === "compare") {
  compare(args);
} else if (command === "sheet") {
  await sheet(args);
} else if (command === "list") {
  for (const c of await corpus()) {
    console.log(c.name, c.parts.length);
  }
} else {
  console.error(
    "usage: callouts-corpus.ts measure out.json [--png dir] [--only a,b] [--set name] [--numbered] [--light] [--steps] [--order reverse|shuffle:seed] [--resume] | time out.json [--only a,b] [--set name] [--times n] | compare a.json b.json | sheet out.png dirA dirB case… [--light] | list",
  );
  process.exit(2);
}
