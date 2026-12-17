/**
 * Circuit: a schematic of standard symbols the author places on a grid,
 * wired terminal to terminal, with the current drawn as charges moving
 * round the paths it takes.
 *
 * Coordinates are grid units: a two-terminal part spans one, terminal to
 * terminal, so parts placed a whole unit apart meet end to end. The
 * author places the parts and names the terminals each wire joins; the
 * routes are found (circuit-route.ts), leaving each terminal the way its
 * lead points and keeping off the parts. A dot marks every junction.
 *
 * Nothing here simulates. A current is a path the author names, through
 * the parts in the order it passes them, and how far its charges have
 * moved, "charge", a number a param drives: an integral of the current
 * makes them start, speed up, slow and stop as the current does. A
 * switch's "closed", a lamp's "glow" and a capacitor's "charge" are
 * numbers too, for a Toggle or an animate to move.
 */

import { formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Matrix, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  apply,
  multiply,
  rotate,
  scale,
  translate,
  union,
} from "./geometry.ts";
import type { End } from "./circuit-route.ts";
import { Field, key, onSegment, same } from "./circuit-route.ts";
import * as P from "./path.ts";
import { transformPath } from "./path.ts";
import { suggest } from "./suggest.ts";
import * as libm from "./libm.ts";

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const KINDS = [
  "battery",
  "cell",
  "resistor",
  "capacitor",
  "inductor",
  "lamp",
  "switch",
  "diode",
  "led",
  "meter",
  "npn",
  "pnp",
  "nmos",
  "pmos",
  "ground",
  "supply",
  "terminal",
] as const;

type Kind = (typeof KINDS)[number];

const DIRS = ["right", "up", "left", "down"] as const;
type Dir = (typeof DIRS)[number];

const point = z.tuple([z.number(), z.number()]);

const partSchema = z
  .object({
    name: z
      .string()
      .regex(
        NAME,
        'a part\'s name is letters, digits and "_", starting with a letter, such as "R1"',
      ),
    kind: z.enum(KINDS),
    at: point,
    dir: z.enum(DIRS).optional(),
    mirror: z.boolean().default(false),
    label: z.string().optional(),
    side: z.enum(["above", "below", "left", "right"]).optional(),
    closed: z.number().optional(),
    glow: z.number().optional(),
    charge: z.number().optional(),
    letter: z.string().optional(),
    color: z.string().optional(),
  })
  .strict();

const currentSchema = z
  .object({
    through: z.array(z.string()).min(2),
    charge: z.number().default(0),
    carriers: z.enum(["conventional", "electrons"]).default("conventional"),
    name: z
      .string()
      .regex(NAME, 'a name is letters, digits and "_", such as "main"')
      .optional(),
    color: z.string().optional(),
  })
  .strict();

const circuitProps = z.object({
  parts: z.array(partSchema).min(1),
  wires: z.array(z.array(z.union([z.string(), point])).min(2)).default([]),
  currents: z.array(currentSchema).default([]),
  unit: z.number().positive().default(1.5),
  size: z.number().positive().default(0.3),
});

type CircuitProps = z.infer<typeof circuitProps>;
type PartProps = z.infer<typeof partSchema>;

// ----- Symbols ----------------------------------------------------------------

/** A terminal in a symbol's own coordinates: where it is, and its lead's way out. */
interface LocalTerminal {
  readonly name: string;
  readonly at: Vec;
  readonly out?: Vec;
  /** What the terminal is, for a list of them: "the anode". */
  readonly means?: string;
}

interface Symbol {
  /** The way the symbol points as drawn, before "dir" turns it. */
  readonly natural: Dir;
  readonly terminals: readonly LocalTerminal[];
  /** Its body, which wires keep off, with every terminal on its edge. */
  readonly box: readonly [number, number, number, number];
  /**
   * How far its light reaches from its middle at full glow, for a part
   * that gives light: its label stands clear of it, lit or not, so the
   * label neither sits in the glow nor moves as the part lights.
   */
  readonly light?: number;
}

const TWO: readonly LocalTerminal[] = [
  { name: "a", at: [-0.5, 0], out: [-1, 0] },
  { name: "b", at: [0.5, 0], out: [1, 0] },
];

const TRANSISTOR_BOX = [-0.5, -0.5, 0.22, 0.5] as const;

const SYMBOLS: Readonly<Record<Kind, Symbol>> = {
  battery: {
    natural: "right",
    terminals: [
      { name: "-", at: [-0.5, 0], out: [-1, 0], means: "negative" },
      { name: "+", at: [0.5, 0], out: [1, 0], means: "positive" },
    ],
    box: [-0.5, -0.2, 0.5, 0.2],
  },
  cell: {
    natural: "right",
    terminals: [
      { name: "-", at: [-0.5, 0], out: [-1, 0], means: "negative" },
      { name: "+", at: [0.5, 0], out: [1, 0], means: "positive" },
    ],
    box: [-0.5, -0.2, 0.5, 0.2],
  },
  resistor: { natural: "right", terminals: TWO, box: [-0.5, -0.12, 0.5, 0.12] },
  capacitor: {
    natural: "right",
    terminals: TWO,
    box: [-0.5, -0.24, 0.5, 0.24],
  },
  inductor: { natural: "right", terminals: TWO, box: [-0.5, -0.1, 0.5, 0.1] },
  lamp: {
    natural: "right",
    terminals: TWO,
    box: [-0.5, -0.22, 0.5, 0.22],
    // The glow's ring at full glow (drawSymbol's lamp): 2.2 times the bulb.
    light: 0.22 * 2.2,
  },
  switch: { natural: "right", terminals: TWO, box: [-0.5, -0.12, 0.5, 0.27] },
  diode: {
    natural: "right",
    terminals: [
      { name: "a", at: [-0.5, 0], out: [-1, 0], means: "anode" },
      { name: "b", at: [0.5, 0], out: [1, 0], means: "cathode" },
    ],
    box: [-0.5, -0.16, 0.5, 0.16],
  },
  led: {
    natural: "right",
    terminals: [
      { name: "a", at: [-0.5, 0], out: [-1, 0], means: "anode" },
      { name: "b", at: [0.5, 0], out: [1, 0], means: "cathode" },
    ],
    box: [-0.5, -0.16, 0.5, 0.36],
    // The triangle, and the glow its light spreads round it.
    light: 0.15 + 0.2,
  },
  meter: { natural: "right", terminals: TWO, box: [-0.5, -0.25, 0.5, 0.25] },
  npn: {
    natural: "down",
    terminals: [
      { name: "b", at: [-0.5, 0], out: [-1, 0], means: "base" },
      { name: "c", at: [0, 0.5], out: [0, 1], means: "collector" },
      { name: "e", at: [0, -0.5], out: [0, -1], means: "emitter" },
    ],
    box: TRANSISTOR_BOX,
  },
  pnp: {
    natural: "down",
    terminals: [
      { name: "b", at: [-0.5, 0], out: [-1, 0], means: "base" },
      { name: "c", at: [0, -0.5], out: [0, -1], means: "collector" },
      { name: "e", at: [0, 0.5], out: [0, 1], means: "emitter" },
    ],
    box: TRANSISTOR_BOX,
  },
  nmos: {
    natural: "down",
    terminals: [
      { name: "g", at: [-0.5, 0], out: [-1, 0], means: "gate" },
      { name: "d", at: [0, 0.5], out: [0, 1], means: "drain" },
      { name: "s", at: [0, -0.5], out: [0, -1], means: "source" },
    ],
    box: [-0.5, -0.5, 0.08, 0.5],
  },
  pmos: {
    natural: "down",
    terminals: [
      { name: "g", at: [-0.5, 0], out: [-1, 0], means: "gate" },
      { name: "d", at: [0, -0.5], out: [0, -1], means: "drain" },
      { name: "s", at: [0, 0.5], out: [0, 1], means: "source" },
    ],
    box: [-0.5, -0.5, 0.08, 0.5],
  },
  ground: {
    natural: "down",
    terminals: [{ name: "", at: [0, 0], out: [0, 1] }],
    box: [-0.2, -0.36, 0.2, 0],
  },
  supply: {
    natural: "up",
    terminals: [{ name: "", at: [0, 0], out: [0, -1] }],
    box: [-0.2, 0, 0.2, 0.2],
  },
  terminal: {
    natural: "right",
    terminals: [{ name: "", at: [0, 0] }],
    box: [0, 0, 0, 0],
  },
};

/** Parts with one terminal stand for a connection drawn elsewhere. */
function single(kind: Kind): boolean {
  return SYMBOLS[kind].terminals.length === 1;
}

const ANGLE: Readonly<Record<Dir, number>> = {
  right: 0,
  up: 90,
  left: 180,
  down: 270,
};

// ----- Layout -------------------------------------------------------------------

interface Terminal {
  readonly part: string;
  /** "R1.a", or for a part with one terminal its name alone. */
  readonly name: string;
  readonly at: Vec;
  readonly out?: Vec;
}

interface Placed {
  readonly p: PartProps;
  readonly index: number;
  readonly symbol: Symbol;
  /** From the symbol's own coordinates to grid units. */
  readonly grid: Matrix;
  readonly terminals: readonly Terminal[];
  /** Its body in grid units. */
  readonly body: Box;
}

/** A stretch of a current's path, in grid units. */
interface Stretch {
  readonly from: Vec;
  readonly to: Vec;
  /**
   * The part whose body it crosses, where its charges are not drawn: a
   * resistor's zigzag, a lamp's circle, a source between its plates, a
   * transistor, a switch while it is open (closed, its blade is wire).
   */
  readonly core?: string;
}

/**
 * Where each terminal's lead meets a part's body, in the symbol's own
 * coordinates. Charges run along the leads and vanish into the body,
 * coming out the other side in step, so they never sit on a symbol's
 * lines; a part with no leads to speak of, a supply or a ground, has
 * none here.
 */
const CORES: Partial<Record<Kind, Readonly<Record<string, Vec>>>> = {
  battery: { "-": [-0.18, 0], "+": [0.18, 0] },
  cell: { "-": [-0.05, 0], "+": [0.05, 0] },
  capacitor: { a: [-0.22, 0], b: [0.22, 0] },
  resistor: { a: [-0.3, 0], b: [0.3, 0] },
  inductor: { a: [-0.3, 0], b: [0.3, 0] },
  lamp: { a: [-0.22, 0], b: [0.22, 0] },
  meter: { a: [-0.25, 0], b: [0.25, 0] },
  diode: { a: [-0.14, 0], b: [0.14, 0] },
  led: { a: [-0.14, 0], b: [0.14, 0] },
  switch: { a: [-0.25, 0], b: [0.25, 0] },
  npn: { b: [-0.38, 0], c: [0, 0.3], e: [0, -0.3] },
  pnp: { b: [-0.38, 0], c: [0, -0.3], e: [0, 0.3] },
  nmos: { g: [-0.2, 0], d: [0, 0.18], s: [0, -0.18] },
  pmos: { g: [-0.31, 0], d: [0, -0.18], s: [0, 0.18] },
};

/** The path through a part, in at one terminal and out at another. */
function passage(part: Placed, entry: Terminal, exit: Terminal): Stretch[] {
  const cores = CORES[part.p.kind];
  if (cores === undefined || entry === exit) {
    return entry === exit ? [] : [{ from: entry.at, to: exit.at }];
  }
  const own = (t: Terminal) => t.name.slice(part.p.name.length + 1);
  const a = apply(part.grid, ...cores[own(entry)]!);
  const b = apply(part.grid, ...cores[own(exit)]!);
  return [
    { from: entry.at, to: a },
    { from: a, to: b, core: part.p.name },
    { from: b, to: exit.at },
  ];
}

interface Layout {
  readonly parts: readonly Placed[];
  readonly byName: ReadonlyMap<string, Placed>;
  readonly wires: readonly Vec[][];
  /** Wires that could not keep clear of the parts, by index. */
  readonly blocked: readonly number[];
  readonly junctions: readonly Vec[];
  readonly currents: readonly (readonly Stretch[])[];
  /** The middle of every part's body, for labels to stand away from. */
  readonly middle: Vec;
}

function place(p: PartProps, index: number): Placed {
  const symbol = SYMBOLS[p.kind];
  const dir = p.dir ?? symbol.natural;
  const turn = ((ANGLE[dir] - ANGLE[symbol.natural]) * Math.PI) / 180;
  const vertical = symbol.natural === "up" || symbol.natural === "down";
  const flip: Matrix = p.mirror
    ? vertical
      ? scale(-1, 1)
      : scale(1, -1)
    : [1, 0, 0, 1, 0, 0];
  const grid = multiply(
    translate(p.at[0], p.at[1]),
    multiply(snapRotation(turn), flip),
  );
  const terminals = symbol.terminals.map((t): Terminal => {
    const at = apply(grid, t.at[0], t.at[1]);
    const out = t.out === undefined ? undefined : direction(grid, t.out);
    return {
      part: p.name,
      name: t.name === "" ? p.name : `${p.name}.${t.name}`,
      at: [round(at[0]), round(at[1])],
      ...(out === undefined ? {} : { out }),
    };
  });
  const [x0, y0, x1, y1] = symbol.box;
  let body: Box = EMPTY_BOX;
  for (const [x, y] of [
    [x0, y0],
    [x1, y1],
    [x0, y1],
    [x1, y0],
  ] as const) {
    const q = apply(grid, x, y);
    body = union(body, { x0: q[0], y0: q[1], x1: q[0], y1: q[1] });
  }
  return { p, index, symbol, grid, terminals, body };
}

/** A rotation by a multiple of a right angle, exactly. */
function snapRotation(radians: number): Matrix {
  const m = rotate(radians);
  return m.map((v) => Math.round(v)) as unknown as Matrix;
}

function direction(m: Matrix, v: Vec): Vec {
  return [
    Math.round(m[0] * v[0] + m[2] * v[1]),
    Math.round(m[1] * v[0] + m[3] * v[1]),
  ];
}

function round(v: number): number {
  return Math.round(v * 1e6) / 1e6;
}

/** What a terminal of a part is called, for a list of them. */
function terminalList(part: Placed): string {
  const ts = part.symbol.terminals;
  return ts
    .map(
      (t) =>
        `"${part.p.name}.${t.name}"${t.means === undefined ? "" : ` (${t.means})`}`,
    )
    .join(", ");
}

/**
 * The terminal a wire's stop or a current's step names: "R1.a", or a
 * part with one terminal by its name alone. Throws an error that names
 * the terminals there are.
 */
function terminalOf(
  name: string,
  byName: ReadonlyMap<string, Placed>,
  prop: string,
): Terminal {
  const dot = name.indexOf(".");
  const partName = dot < 0 ? name : name.slice(0, dot);
  const own = dot < 0 ? undefined : name.slice(dot + 1).replace("−", "-");
  const part = byName.get(partName);
  if (part === undefined) {
    const names = [...byName.keys()];
    throw new RenderError(
      `"${name}" names no part${suggest(partName, names)}; the parts are ${names.join(", ")}`,
      prop,
    );
  }
  if (single(part.p.kind)) {
    if (own !== undefined) {
      throw new RenderError(
        `${part.p.kind} ${partName} has one terminal, named by the part alone: write "${partName}"`,
        prop,
      );
    }
    return part.terminals[0]!;
  }
  if (own === undefined) {
    throw new RenderError(
      `"${name}" is a ${part.p.kind} with ${part.terminals.length} terminals; name one: ${terminalList(part)}`,
      prop,
    );
  }
  const t = part.terminals.find((x) => x.name === `${partName}.${own}`);
  if (t === undefined) {
    throw new RenderError(
      `${part.p.kind} ${partName} has no terminal "${own}"; its terminals are ${terminalList(part)}`,
      prop,
    );
  }
  return t;
}

const kept = new Map<string, Layout>();
const KEPT = 64;

/**
 * The circuit's geometry, kept while what places it holds, so a switch
 * thrown or a lamp lit reroutes nothing; each part carries the props it
 * has now.
 */
function layout(p: CircuitProps): Layout {
  const id = JSON.stringify([
    p.parts.map((q) => [q.name, q.kind, q.at, q.dir, q.mirror]),
    p.wires,
    p.currents.map((c) => [c.through, c.name]),
  ]);
  let g = kept.get(id);
  if (g === undefined) {
    g = build(p);
    kept.set(id, g);
    if (kept.size > KEPT) {
      kept.delete(kept.keys().next().value!);
    }
  }
  const parts = g.parts.map((q) => ({ ...q, p: p.parts[q.index]! }));
  return {
    ...g,
    parts,
    byName: new Map(parts.map((q) => [q.p.name, q])),
  };
}

function build(p: CircuitProps): Layout {
  const byName = new Map<string, Placed>();
  const parts = p.parts.map((q, i) => {
    if (byName.has(q.name)) {
      throw new RenderError(
        `two parts are named "${q.name}"; give each its own "name"`,
        `parts[${i}].name`,
      );
    }
    if (/^(wire|current)\d+$/.test(q.name) || q.name === "junctions") {
      throw new RenderError(
        `the name "${q.name}" is taken by a piece the circuit draws itself; give the part another "name"`,
        `parts[${i}].name`,
      );
    }
    const placed = place(q, i);
    byName.set(q.name, placed);
    return placed;
  });
  const currentNames = new Set<string>();
  p.currents.forEach((c, i) => {
    const name = c.name ?? `current${i + 1}`;
    if (
      byName.has(name) ||
      currentNames.has(name) ||
      /^wire\d+$/.test(name) ||
      name === "junctions"
    ) {
      throw new RenderError(
        `the name "${name}" is taken by a part or another piece of the circuit; give the current a "name" of its own`,
        `currents[${i}].name`,
      );
    }
    currentNames.add(name);
  });
  const terminals = parts.flatMap((q) => q.terminals);
  const bodies = parts
    .filter((q) => q.p.kind !== "terminal")
    .map((q) => q.body);
  const stops: End[][] = p.wires.map((wire, w) =>
    wire.map((s, k): End => {
      if (typeof s === "string") {
        const t = terminalOf(s, byName, `wires[${w}][${k}]`);
        return t.out === undefined ? { at: t.at } : { at: t.at, out: t.out };
      }
      return { at: [s[0], s[1]] };
    }),
  );
  const field = new Field(
    bodies,
    terminals,
    stops.flatMap((s) => s.filter((e) => e.out === undefined).map((e) => e.at)),
  );
  const blocked: number[] = [];
  const wires = stops.map((s, w) => {
    const r = field.route(s);
    if (r.blocked) {
      blocked.push(w);
    }
    return r.points;
  });
  const net = netOf(
    wires,
    terminals.map((t) => t.at),
  );
  const junctions = findJunctions(net, terminals);
  const currents = p.currents.map((c, i) =>
    tracePath(c.through, byName, net, `currents[${i}].through`),
  );
  let all: Box = EMPTY_BOX;
  for (const q of parts) {
    all = union(all, q.body);
  }
  return {
    parts,
    byName,
    wires,
    blocked,
    junctions,
    currents,
    middle: [(all.x0 + all.x1) / 2, (all.y0 + all.y1) / 2],
  };
}

/**
 * Where three or more conductors meet, each wire running from a point
 * and each part's lead there counting once: a wire's end on another
 * wire, a wire's end where two parts meet, a branch where two wires
 * that share a run part ways. Where two wires cross without either
 * ending or turning, they are not joined, and get no dot.
 */
function findJunctions(net: Net, terminals: readonly Terminal[]): Vec[] {
  const out: Vec[] = [];
  for (const [k, p] of net.points) {
    const runs = net.runs.get(k)?.length ?? 0;
    if (runs === 0) {
      continue;
    }
    const leads = terminals.filter((t) => same(t.at, p)).length;
    if (runs + leads >= 3) {
      out.push(p);
    }
  }
  return out;
}

/** The wires as a graph: points, and the straight runs between them. */
interface Net {
  readonly points: Map<string, Vec>;
  readonly runs: Map<string, { to: string; length: number }[]>;
}

function netOf(wires: readonly Vec[][], terminals: readonly Vec[]): Net {
  const points = new Map<string, Vec>();
  const note = (p: Vec) => points.set(key(p), p);
  for (const w of wires) {
    w.forEach(note);
  }
  terminals.forEach(note);
  const runs = new Map<string, { to: string; length: number }[]>();
  // Two wires that share a run share it once.
  const joined = new Set<string>();
  const join = (a: Vec, b: Vec) => {
    const length = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
    const ka = key(a);
    const kb = key(b);
    const pair = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    if (length < 1e-9 || joined.has(pair)) {
      return;
    }
    joined.add(pair);
    (runs.get(ka) ?? runs.set(ka, []).get(ka)!).push({ to: kb, length });
    (runs.get(kb) ?? runs.set(kb, []).get(kb)!).push({ to: ka, length });
  };
  for (const w of wires) {
    for (let i = 0; i + 1 < w.length; i++) {
      const a = w[i]!;
      const b = w[i + 1]!;
      // Split the run at every point on it, so a wire that ends on
      // another's middle joins it there.
      const on = [...points.values()]
        .filter((p) => onSegment(p, a, b))
        .sort(
          (p, q) =>
            Math.abs(p[0] - a[0]) +
            Math.abs(p[1] - a[1]) -
            (Math.abs(q[0] - a[0]) + Math.abs(q[1] - a[1])),
        );
      for (let k = 0; k + 1 < on.length; k++) {
        join(on[k]!, on[k + 1]!);
      }
    }
  }
  return { points, runs };
}

/** The shortest way along the wires from one point to any of several. */
function shortest(net: Net, from: Vec, to: readonly Vec[]): Vec[] | null {
  const goal = new Set(to.map(key));
  const start = key(from);
  const dist = new Map<string, number>([[start, 0]]);
  const prev = new Map<string, string>();
  const open = new Set([start]);
  while (open.size > 0) {
    let here = "";
    let best = Infinity;
    for (const k of open) {
      const d = dist.get(k)!;
      if (d < best) {
        best = d;
        here = k;
      }
    }
    open.delete(here);
    if (goal.has(here)) {
      const path: Vec[] = [];
      for (let k: string | undefined = here; k !== undefined; k = prev.get(k)) {
        path.push(net.points.get(k)!);
      }
      return path.reverse();
    }
    for (const { to: next, length } of net.runs.get(here) ?? []) {
      const d = best + length;
      if (d < (dist.get(next) ?? Infinity) - 1e-9) {
        dist.set(next, d);
        prev.set(next, here);
        open.add(next);
      }
    }
  }
  return null;
}

/**
 * The path a current takes: through each named part in turn, along the
 * wires from one to the next and back to the first. A part with two
 * terminals is passed in at one and out at the other; a transistor out
 * at whichever terminal leads on to the next. Between two parts of one
 * terminal each, grounds or supplies, the path needs no wire: they are
 * joined off the drawing.
 */
function tracePath(
  through: readonly string[],
  byName: ReadonlyMap<string, Placed>,
  net: Net,
  prop: string,
): Stretch[] {
  const steps = through.map((name) => {
    const dot = name.indexOf(".");
    const part = byName.get(dot < 0 ? name : name.slice(0, dot));
    if (part === undefined) {
      terminalOf(name, byName, prop);
    }
    return {
      name,
      part: part!,
      fixed: dot < 0 ? undefined : terminalOf(name, byName, prop),
    };
  });
  // Try each way out of the first part; the first that closes the loop
  // is the path.
  const first = steps[0]!;
  const exits = first.fixed
    ? [first.fixed]
    : [...first.part.terminals].reverse();
  let failure: RenderError | undefined;
  for (const exit of exits) {
    try {
      return walk(steps, exit, net, prop);
    } catch (err) {
      if (!(err instanceof RenderError)) {
        throw err;
      }
      failure ??= err;
    }
  }
  throw failure!;
}

interface Step {
  readonly name: string;
  readonly part: Placed;
  /** The terminal named, for a step that names one: "Q1.b". */
  readonly fixed: Terminal | undefined;
}

function walk(
  steps: readonly Step[],
  firstExit: Terminal,
  net: Net,
  prop: string,
): Stretch[] {
  const n = steps.length;
  const out: Stretch[] = [];
  const first = steps[0]!;
  const passes = (s: Step) => !s.fixed && !single(s.part.p.kind);
  // Where the current came into the step it is at, and leaves it.
  let entry: Terminal | undefined;
  let exit: Terminal | undefined = firstExit;
  for (let i = 0; i < n; i++) {
    const here = steps[i]!;
    const next = steps[(i + 1) % n]!;
    let into: Terminal;
    if (here.fixed && next.fixed && here.part === next.part) {
      // From one terminal of a part to another, through it.
      out.push(...passage(here.part, here.fixed, next.fixed));
      into = next.fixed;
    } else if (single(here.part.p.kind) && single(next.part.p.kind)) {
      // Joined off the drawing.
      into = next.part.terminals[0]!;
    } else {
      const leaving: readonly Terminal[] =
        i === 0
          ? [firstExit]
          : here.fixed
            ? [here.fixed]
            : single(here.part.p.kind)
              ? [here.part.terminals[0]!]
              : exit !== undefined
                ? [exit]
                : here.part.terminals.filter((t) => t !== entry);
      let targets: readonly Terminal[] = next.fixed
        ? [next.fixed]
        : next.part.terminals;
      if (i === n - 1 && passes(first)) {
        targets = targets.filter((t) => t !== firstExit);
      }
      let best: { path: Vec[]; from: Terminal } | undefined;
      for (const from of leaving) {
        const path = shortest(
          net,
          from.at,
          targets.filter((t) => t !== from).map((t) => t.at),
        );
        if (
          path !== null &&
          (best === undefined || length(path) < length(best.path))
        ) {
          best = { path, from };
        }
      }
      if (best === undefined) {
        throw new RenderError(
          `the current cannot get from ${here.name} to ${next.name} along the wires: list the parts in the order the current passes them, each wired to the next and the last to the first`,
          prop,
        );
      }
      if (i > 0 && passes(here) && entry !== undefined) {
        out.push(...passage(here.part, entry, best.from));
      }
      for (let k = 0; k + 1 < best.path.length; k++) {
        out.push({ from: best.path[k]!, to: best.path[k + 1]! });
      }
      const arrived = best.path.at(-1)!;
      into = targets.find((t) => same(t.at, arrived))!;
    }
    entry = into;
    // A part with two terminals leaves by the other; one with three by
    // whichever leads on, found at the next leg.
    exit =
      next.part.terminals.length === 2 && passes(next)
        ? next.part.terminals.find((t) => t !== into)
        : undefined;
  }
  if (passes(first) && entry !== undefined) {
    if (entry === firstExit) {
      throw new RenderError(
        `the current comes back into ${first.name} where it left it; list the parts in the order the current passes them, each wired to the next and the last to the first`,
        prop,
      );
    }
    out.push(...passage(first.part, entry, firstExit));
  }
  return out;
}

function length(path: readonly Vec[]): number {
  let l = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    l +=
      Math.abs(path[i + 1]![0] - path[i]![0]) +
      Math.abs(path[i + 1]![1] - path[i]![1]);
  }
  return l;
}

// ----- Drawing ------------------------------------------------------------------

/** Stroke widths, in scene units. */
const LINE = 0.04;
const HEAVY = 0.075;

/** How far apart a current's charges are, in grid units. */
const SPACING = 0.7;

/** A charge's radius, in grid units. */
const CARRIER = 0.055;

function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), clamp01(t)));
}

interface Pen {
  /** From the symbol's own coordinates to the scene's. */
  readonly m: Matrix;
  /** Scene units per grid unit. */
  readonly u: number;
  readonly color: string;
}

function stroke(
  pen: Pen,
  points: readonly Vec[],
  key: string,
  extra: Partial<PathElement> = {},
): PathElement {
  return {
    kind: "path",
    key,
    d: transformPath(P.polyline(points), pen.m),
    color: pen.color,
    width: LINE,
    fill: null,
    cap: "butt",
    join: "round",
    ...extra,
  };
}

function ring(
  pen: Pen,
  at: Vec,
  r: number,
  key: string,
  extra: Partial<PathElement> = {},
): PathElement {
  return {
    kind: "path",
    key,
    d: transformPath(P.circle(at[0], at[1], r), pen.m),
    color: pen.color,
    width: LINE,
    fill: null,
    ...extra,
  };
}

/** A sign drawn level whatever way the part points: "+" or "-". */
function sign(
  pen: Pen,
  at: Vec,
  r: number,
  plus: boolean,
  key: string,
  color: string,
  opacity = 1,
): PathElement {
  const [x, y] = apply(pen.m, at[0], at[1]);
  const s = r * pen.u;
  const d: P.Path = [
    ...P.polyline([
      [x - s, y],
      [x + s, y],
    ]),
    ...(plus
      ? P.polyline([
          [x, y - s],
          [x, y + s],
        ])
      : []),
  ];
  return {
    kind: "path",
    key,
    d,
    color,
    width: LINE * 0.8,
    fill: null,
    cap: "round",
    opacity,
  };
}

function arrowHead(pen: Pen, tip: Vec, from: Vec, key: string): PathElement {
  const dx = tip[0] - from[0];
  const dy = tip[1] - from[1];
  const l = Math.hypot(dx, dy);
  const ux = dx / l;
  const uy = dy / l;
  const len = 0.09;
  const half = 0.045;
  const base: Vec = [tip[0] - ux * len, tip[1] - uy * len];
  return {
    kind: "path",
    key,
    d: transformPath(
      P.polyline(
        [
          tip,
          [base[0] - uy * half, base[1] + ux * half],
          [base[0] + uy * half, base[1] - ux * half],
        ],
        true,
      ),
      pen.m,
    ),
    fill: pen.color,
    stroke: null,
  };
}

function drawSymbol(part: Placed, pen: Pen): Element[] {
  const q = part.p;
  const out: Element[] = [];
  const lead = (a: number, b: number) =>
    out.push(
      stroke(
        pen,
        [
          [a, 0],
          [b, 0],
        ],
        "lead",
      ),
    );
  switch (q.kind) {
    case "battery":
    case "cell": {
      const plates =
        q.kind === "cell" ? [-0.05, 0.05] : [-0.18, -0.06, 0.06, 0.18];
      lead(-0.5, plates[0]!);
      lead(plates.at(-1)!, 0.5);
      plates.forEach((x, i) => {
        const long = i % 2 === 1;
        out.push(
          stroke(
            pen,
            [
              [x, long ? -0.2 : -0.1],
              [x, long ? 0.2 : 0.1],
            ],
            "plate",
            { width: long ? LINE : HEAVY, cap: "butt" },
          ),
        );
      });
      out.push(
        sign(
          pen,
          [plates.at(-1)! + 0.11, 0.17],
          0.045,
          true,
          "plus",
          pen.color,
        ),
      );
      break;
    }
    case "resistor": {
      const zig: Vec[] = [
        [-0.5, 0],
        [-0.3, 0],
      ];
      for (let i = 0; i < 6; i++) {
        zig.push([-0.25 + i * 0.1, i % 2 === 0 ? 0.1 : -0.1]);
      }
      zig.push([0.3, 0], [0.5, 0]);
      out.push(stroke(pen, zig, "body"));
      break;
    }
    case "capacitor": {
      lead(-0.5, -0.06);
      lead(0.06, 0.5);
      for (const x of [-0.06, 0.06]) {
        out.push(
          stroke(
            pen,
            [
              [x, -0.2],
              [x, 0.2],
            ],
            "plate",
            { cap: "butt" },
          ),
        );
      }
      // Its charge as signs beside the plates: positive on the plate
      // the current flows into, which is "a" for a positive charge.
      const c = Math.max(-1, Math.min(1, q.charge ?? 0));
      const rows = [0.09, -0.09, 0.2, -0.2];
      const count = Math.abs(c) * rows.length;
      rows.forEach((y, k) => {
        const shown = clamp01(count - k);
        if (shown <= 0) {
          return;
        }
        const plusSide = c > 0 ? -1 : 1;
        out.push(
          sign(pen, [plusSide * 0.16, y], 0.032, true, "plus", "red", shown),
          sign(
            pen,
            [-plusSide * 0.16, y],
            0.032,
            false,
            "minus",
            "blue",
            shown,
          ),
        );
      });
      break;
    }
    case "inductor": {
      lead(-0.5, -0.3);
      lead(0.3, 0.5);
      const b = new P.PathBuilder();
      for (let i = 0; i < 4; i++) {
        P.arcSegments(
          b,
          -0.225 + i * 0.15,
          0,
          0.075,
          0.075,
          Math.PI,
          0,
          i === 0,
        );
      }
      out.push({
        kind: "path",
        key: "body",
        d: transformPath(b.build(), pen.m),
        color: pen.color,
        width: LINE,
        fill: null,
        cap: "butt",
      });
      break;
    }
    case "lamp": {
      const r = 0.22;
      const glow = clamp01(q.glow ?? 0);
      const light = q.color ?? "yellow";
      lead(-0.5, -r);
      lead(r, 0.5);
      if (glow > 0) {
        out.push(
          ring(pen, [0, 0], r * (1.6 + 0.6 * glow), "halo", {
            fill: light,
            stroke: null,
            opacity: 0.22 * glow,
            spill: true,
            trueColor: true,
            blur: 0.12 * pen.u,
          }),
          ring(pen, [0, 0], r, "light", {
            fill: light,
            stroke: null,
            opacity: 0.85 * glow,
            glow: 0.25 * pen.u * glow,
            trueColor: true,
          }),
        );
      }
      out.push(ring(pen, [0, 0], r, "body"));
      const k = r * Math.SQRT1_2;
      out.push(
        stroke(
          pen,
          [
            [-k, -k],
            [k, k],
          ],
          "filament",
        ),
        stroke(
          pen,
          [
            [-k, k],
            [k, -k],
          ],
          "filament",
        ),
      );
      break;
    }
    case "switch": {
      const closed = clamp01(q.closed ?? 0);
      const angle = ((1 - closed) * 30 * Math.PI) / 180;
      // Open posts, the leads meeting their rings, and the blade from
      // the first ring's edge to the second's as it closes.
      const post = 0.045;
      lead(-0.5, -0.25 - post);
      lead(0.25 + post, 0.5);
      const c = libm.cos(angle);
      const sn = libm.sin(angle);
      out.push(
        stroke(
          pen,
          [
            [-0.25 + post * c, post * sn],
            [-0.25 + (0.5 - post) * c, (0.5 - post) * sn],
          ],
          "blade",
          { cap: "round" },
        ),
        ring(pen, [-0.25, 0], post, "post", { width: LINE * 0.8 }),
        ring(pen, [0.25, 0], post, "post", { width: LINE * 0.8 }),
      );
      break;
    }
    case "diode":
    case "led": {
      const led = q.kind === "led";
      const glow = led ? clamp01(q.glow ?? 0) : 0;
      const light = q.color ?? "red";
      lead(-0.5, -0.14);
      lead(0.14, 0.5);
      const tri: Vec[] = [
        [-0.14, 0.15],
        [-0.14, -0.15],
        [0.14, 0],
      ];
      if (led && glow > 0) {
        // The light fades in under the outline.
        out.push({
          kind: "path",
          key: "light",
          d: transformPath(P.polyline(tri, true), pen.m),
          fill: light,
          stroke: null,
          opacity: glow,
          glow: 0.2 * pen.u * glow,
          trueColor: true,
        });
      }
      out.push({
        kind: "path",
        key: "body",
        d: transformPath(P.polyline(tri, true), pen.m),
        color: pen.color,
        width: LINE,
        join: "round",
        fill: led ? null : pen.color,
      });
      out.push(
        stroke(
          pen,
          [
            [0.14, -0.15],
            [0.14, 0.15],
          ],
          "bar",
          { cap: "butt" },
        ),
      );
      if (led) {
        const lit = glow > 0 ? mix(pen.color, light, glow) : pen.color;
        const arrowPen = { ...pen, color: lit };
        for (const dx of [-0.06, 0.06]) {
          const a: Vec = [dx, 0.2];
          const b: Vec = [dx + 0.11, 0.33];
          out.push(
            stroke(arrowPen, [a, b], "rays"),
            arrowHead(arrowPen, b, a, "rays"),
          );
        }
      }
      break;
    }
    case "meter": {
      const r = 0.25;
      lead(-0.5, -r);
      lead(r, 0.5);
      out.push(ring(pen, [0, 0], r, "body"));
      const [x, y] = apply(pen.m, 0, 0);
      out.push({
        kind: "text",
        key: "letter",
        text: q.letter ?? "A",
        at: [x, y],
        size: 0.26 * pen.u,
        align: "center",
        valign: "middle",
        color: pen.color,
      });
      break;
    }
    case "npn":
    case "pnp": {
      const npn = q.kind === "npn";
      out.push(ring(pen, [-0.08, 0], 0.3, "case"));
      out.push(
        stroke(
          pen,
          [
            [-0.5, 0],
            [-0.18, 0],
          ],
          "lead",
        ),
        stroke(
          pen,
          [
            [-0.18, -0.16],
            [-0.18, 0.16],
          ],
          "base",
          { width: HEAVY, cap: "butt" },
        ),
        stroke(
          pen,
          [
            [-0.18, 0.07],
            [0, 0.2],
            [0, 0.5],
          ],
          npn ? "collector" : "emitter",
        ),
        stroke(
          pen,
          [
            [-0.18, -0.07],
            [0, -0.2],
            [0, -0.5],
          ],
          npn ? "emitter" : "collector",
        ),
      );
      // The emitter's arrow: out of the transistor for npn, in for pnp.
      out.push(
        npn
          ? arrowHead(pen, [0, -0.2], [-0.18, -0.07], "arrow")
          : arrowHead(pen, [-0.13, 0.106], [0, 0.2], "arrow"),
      );
      break;
    }
    case "nmos":
    case "pmos": {
      const nmos = q.kind === "nmos";
      out.push(
        stroke(
          pen,
          [
            [-0.2, -0.2],
            [-0.2, 0.2],
          ],
          "gate",
          { cap: "butt" },
        ),
        stroke(
          pen,
          [
            [-0.1, -0.25],
            [-0.1, 0.25],
          ],
          "channel",
          { width: HEAVY, cap: "butt" },
        ),
        stroke(
          pen,
          [
            [-0.1, 0.18],
            [0, 0.18],
            [0, 0.5],
          ],
          nmos ? "drain" : "source",
        ),
        stroke(
          pen,
          [
            [-0.1, -0.18],
            [0, -0.18],
            [0, -0.5],
          ],
          nmos ? "source" : "drain",
        ),
      );
      if (nmos) {
        out.push(
          stroke(
            pen,
            [
              [-0.5, 0],
              [-0.2, 0],
            ],
            "lead",
          ),
        );
      } else {
        out.push(
          stroke(
            pen,
            [
              [-0.5, 0],
              [-0.31, 0],
            ],
            "lead",
          ),
          ring(pen, [-0.255, 0], 0.055, "bubble"),
        );
      }
      break;
    }
    case "ground": {
      out.push(
        stroke(
          pen,
          [
            [0, 0],
            [0, -0.2],
          ],
          "lead",
        ),
      );
      [
        [-0.2, 0.2],
        [-0.28, 0.13],
        [-0.36, 0.06],
      ].forEach(([y, w]) =>
        out.push(
          stroke(
            pen,
            [
              [-w!, y!],
              [w!, y!],
            ],
            "bars",
          ),
        ),
      );
      break;
    }
    case "supply": {
      out.push(
        stroke(
          pen,
          [
            [0, 0],
            [0, 0.2],
          ],
          "lead",
        ),
        stroke(
          pen,
          [
            [-0.2, 0.2],
            [0.2, 0.2],
          ],
          "bar",
        ),
      );
      break;
    }
    case "terminal": {
      out.push(ring(pen, [0, 0], 0.06, "body"));
      break;
    }
  }
  // Pieces drawn alike are numbered in order: lead, lead2.
  const seen = new Map<string, number>();
  return out.map((el) => {
    const k = el.key!;
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n === 1 ? el : { ...el, key: `${k}${n}` };
  });
}

type Side = "above" | "below" | "left" | "right";

/** Where a part's label goes when its "side" names none: away from the middle. */
function labelSide(part: Placed, g: Layout): Side {
  const q = part.p;
  if (q.side !== undefined) {
    return q.side;
  }
  const b = part.body;
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  switch (q.kind) {
    case "supply":
      return "above";
    case "ground":
      return "below";
    case "npn":
    case "pnp":
    case "nmos":
    case "pmos": {
      // Opposite the base or gate.
      const t = part.terminals[0]!;
      const o = t.out!;
      return Math.abs(o[0]) > 0
        ? o[0] < 0
          ? "right"
          : "left"
        : o[1] < 0
          ? "above"
          : "below";
    }
    case "terminal": {
      // Opposite the wire that leaves it.
      const at = part.terminals[0]!.at;
      for (const w of g.wires) {
        const i = same(w[0]!, at) ? 1 : same(w.at(-1)!, at) ? w.length - 2 : -1;
        if (i >= 0 && w[i] !== undefined) {
          const dx = w[i][0] - at[0];
          const dy = w[i][1] - at[1];
          return Math.abs(dx) >= Math.abs(dy)
            ? dx > 0
              ? "left"
              : "right"
            : dy > 0
              ? "below"
              : "above";
        }
      }
      return "left";
    }
    default: {
      const horizontal = b.x1 - b.x0 > b.y1 - b.y0;
      return horizontal
        ? cy >= g.middle[1]
          ? "above"
          : "below"
        : cx >= g.middle[0]
          ? "right"
          : "left";
    }
  }
}

const LABEL_GAP = 0.12;

/**
 * What a part's label stands clear of: its body, and for a part that
 * gives light, the light at full glow (Symbol's light).
 */
function labelClear(part: Placed): Box {
  const reach = part.symbol.light;
  if (reach === undefined) {
    return part.body;
  }
  const [mx, my] = apply(part.grid, 0, 0);
  return union(part.body, {
    x0: mx - reach,
    y0: my - reach,
    x1: mx + reach,
    y1: my + reach,
  });
}

function labelOf(
  part: Placed,
  g: Layout,
  p: CircuitProps,
): TextElement | undefined {
  const text = part.p.label;
  if (text === undefined || text === "") {
    return undefined;
  }
  const u = p.unit;
  const side = labelSide(part, g);
  const b = labelClear(part);
  const single1 = part.p.kind === "terminal";
  const pad = single1 ? 0.1 : 0;
  const x0 = (b.x0 - pad) * u;
  const x1 = (b.x1 + pad) * u;
  const y0 = (b.y0 - pad) * u;
  const y1 = (b.y1 + pad) * u;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const at: Vec =
    side === "above"
      ? [cx, y1 + LABEL_GAP]
      : side === "below"
        ? [cx, y0 - LABEL_GAP]
        : side === "left"
          ? [x0 - LABEL_GAP, cy]
          : [x1 + LABEL_GAP, cy];
  return {
    kind: "text",
    key: "label",
    text,
    size: p.size,
    at,
    align: side === "left" ? "right" : side === "right" ? "left" : "center",
    valign: side === "above" ? "bottom" : side === "below" ? "top" : "middle",
    color: "gray-light",
    halo: true,
  };
}

/** The charges of one current, as dots spaced along its path. */
function carriers(
  path: readonly Stretch[],
  charge: number,
  u: number,
  hidden: (s: Stretch) => boolean,
): P.Path {
  const lengths = path.map((s) =>
    Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]),
  );
  const total = lengths.reduce((a, b) => a + b, 0);
  if (total < 1e-6) {
    return [];
  }
  const n = Math.max(1, Math.round(total / SPACING));
  const step = total / n;
  const offset = ((charge % step) + step) % step;
  const out: P.Subpath[] = [];
  // How far into its stretch a dot is drawn smaller as it nears a part,
  // so it slips into the part rather than winking out.
  const taper = 0.12;
  for (let k = 0; k < n; k++) {
    let d = offset + k * step;
    let i = 0;
    while (i < path.length - 1 && d > lengths[i]!) {
      d -= lengths[i]!;
      i++;
    }
    const s = path[i]!;
    if (hidden(s)) {
      continue;
    }
    const l = lengths[i]!;
    const t = l > 0 ? d / l : 0;
    // Distance to the nearest part along the path, either way.
    const before = insideNear(path, lengths, i, -1, hidden);
    const after = insideNear(path, lengths, i, 1, hidden);
    const toPart = Math.min(before + d, after + (l - d));
    const r = CARRIER * clamp01(toPart / taper);
    if (r < 0.005) {
      continue;
    }
    const x = (s.from[0] + (s.to[0] - s.from[0]) * t) * u;
    const y = (s.from[1] + (s.to[1] - s.from[1]) * t) * u;
    out.push(...P.circle(x, y, r * u));
  }
  return out;
}

/**
 * How far along the path, from the end of stretch i that faces `way`,
 * the next stretch inside a part begins; Infinity when none is near.
 */
function insideNear(
  path: readonly Stretch[],
  lengths: readonly number[],
  i: number,
  way: 1 | -1,
  hidden: (s: Stretch) => boolean,
): number {
  let d = 0;
  for (let k = 1; k <= path.length; k++) {
    const j = (i + way * k + path.length * 2) % path.length;
    if (hidden(path[j]!)) {
      return d;
    }
    d += lengths[j]!;
    if (d > 1) {
      return Infinity;
    }
  }
  return Infinity;
}

function render(p: CircuitProps, ctx: RenderContext): Element[] {
  const g = layout(p);
  const u = p.unit;
  for (const w of g.blocked) {
    ctx.warn(
      `wire ${w + 1} finds no way that keeps off the parts, so it runs over them; move a part, or give the wire a point to pass through, such as ["R1.b", [3, 2], "L1.a"]`,
      `wires[${w}]`,
    );
  }
  for (const part of g.parts) {
    const q = part.p;
    const where = `parts[${part.index}]`;
    if (q.closed !== undefined && q.kind !== "switch") {
      ctx.warn(
        `"closed" throws a switch; ${q.name} is a ${q.kind}`,
        `${where}.closed`,
      );
    }
    if (q.glow !== undefined && q.kind !== "lamp" && q.kind !== "led") {
      ctx.warn(
        `"glow" lights a lamp or an led; ${q.name} is a ${q.kind}`,
        `${where}.glow`,
      );
    }
    if (q.charge !== undefined && q.kind !== "capacitor") {
      ctx.warn(
        `a part's "charge" fills a capacitor; ${q.name} is a ${q.kind} (a current's "charge" moves its charges)`,
        `${where}.charge`,
      );
    }
  }
  const out: Element[] = [];
  // Wires first, so the parts and their labels lie over them.
  g.wires.forEach((w, i) => {
    out.push({
      kind: "group",
      key: `wire${i + 1}`,
      children: [
        {
          kind: "path",
          key: "shaft",
          d: P.polyline(trimmed(w, g).map(([x, y]) => [x * u, y * u])),
          color: "ink",
          width: LINE,
          fill: null,
          cap: "square",
          join: "round",
        },
      ],
    });
  });
  if (g.junctions.length > 0) {
    out.push({
      kind: "path",
      key: "junctions",
      d: g.junctions.flatMap(([x, y]) => P.circle(x * u, y * u, 0.07 * u)),
      fill: "ink",
      stroke: null,
    });
  }
  for (const part of g.parts) {
    const q = part.p;
    const color =
      q.color !== undefined && q.kind !== "lamp" && q.kind !== "led"
        ? q.color
        : "ink";
    const pen: Pen = { m: multiply(scale(u, u), part.grid), u, color };
    const children = drawSymbol(part, pen);
    const label = labelOf(part, g, p);
    if (label !== undefined) {
      children.push(label);
    }
    out.push({ kind: "group", key: q.name, children });
  }
  p.currents.forEach((c, i) => {
    const path = g.currents[i]!;
    const sign = c.carriers === "electrons" ? -1 : 1;
    const hidden = (s: Stretch) => {
      if (s.core === undefined) {
        return false;
      }
      const q = g.byName.get(s.core)!.p;
      return q.kind !== "switch" || (q.closed ?? 0) < 0.5;
    };
    const dots = carriers(path, sign * c.charge, u, hidden);
    const color =
      c.color ?? (c.carriers === "electrons" ? "blue-light" : "yellow");
    out.push({
      kind: "group",
      key: c.name ?? `current${i + 1}`,
      children: [
        // The whole path, unseen, for a flow step to travel round.
        {
          kind: "path",
          key: "shaft",
          d: P.polyline(
            [path[0]!.from, ...path.map((s) => s.to)].map(([x, y]) => [
              x * u,
              y * u,
            ]),
          ),
          color,
          width: LINE,
          fill: null,
          opacity: 0,
        },
        {
          kind: "path",
          key: "charges",
          d: dots,
          fill: color,
          stroke: null,
        },
      ],
    });
  });
  return out;
}

/** A wire's points, its ends drawn back to the ring of an open terminal. */
function trimmed(w: readonly Vec[], g: Layout): Vec[] {
  const out = [...w];
  const r = 0.06;
  const pull = (end: number, toward: number) => {
    const a = out[end]!;
    const b = out[toward]!;
    const isOpen = g.parts.some(
      (q) => q.p.kind === "terminal" && same(q.terminals[0]!.at, a),
    );
    if (!isOpen) {
      return;
    }
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > r) {
      out[end] = [
        a[0] + ((b[0] - a[0]) * r) / l,
        a[1] + ((b[1] - a[1]) * r) / l,
      ];
    }
  };
  if (out.length >= 2) {
    pull(0, 1);
    pull(out.length - 1, out.length - 2);
  }
  return out;
}

function boundsOf(p: CircuitProps, ctx: RenderContext): Box {
  const g = layout(p);
  const u = p.unit;
  let box: Box = EMPTY_BOX;
  for (const part of g.parts) {
    const b = part.body;
    box = union(box, {
      x0: b.x0 * u,
      y0: b.y0 * u,
      x1: b.x1 * u,
      y1: b.y1 * u,
    });
    const label = labelOf(part, g, p);
    if (label !== undefined) {
      box = union(box, ctx.measure(label));
    }
  }
  for (const w of g.wires) {
    for (const [x, y] of w) {
      box = union(box, { x0: x * u, y0: y * u, x1: x * u, y1: y * u });
    }
  }
  const pad = LINE;
  return {
    x0: box.x0 - pad,
    y0: box.y0 - pad,
    x1: box.x1 + pad,
    y1: box.y1 + pad,
  };
}

export const Circuit = component({
  describe:
    'A circuit schematic: symbols on a grid, wired terminal to terminal, with current as moving charges. Each part is {"name", "kind", "at": [x, y], "dir"?, "label"?}: a two-terminal part spans one grid unit, terminal to terminal. Kinds: battery, cell, resistor, capacitor, inductor, lamp, switch, diode, led, meter ("letter": "V"), npn, pnp, nmos, pmos, ground, supply, terminal. "dir" turns it: a battery points to its +, a diode along its arrow. Terminals: "R1.a" and "R1.b" ("a" the back end, diode anode), "B1.+" and "B1.-", a transistor\'s "Q1.b", "Q1.c", "Q1.e" (MOSFET g, d, s); a ground, supply or terminal by its name alone. A wire lists the terminals or [x, y] points it joins, routed square around the parts. A switch\'s "closed" (0 to 1), a lamp\'s or led\'s "glow" and a capacitor\'s "charge" take params. "currents": [{"through": ["B1", "S1", "L1"], "charge"}] moves charges along that loop as "charge" grows. Parts, wires (wire1, …) and currents (current1, …) are keyed parts; terminals are anchors, @c.R1.a.',
  props: circuitProps,
  render: (p, ctx) => render(p, ctx),
  bounds: (p, ctx) => {
    const b = boundsOf(p, ctx);
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p) => {
    const g = layout(p);
    const out: Record<string, Vec> = {};
    for (const part of g.parts) {
      for (const t of part.terminals) {
        if (t.name !== part.p.name) {
          out[t.name] = [t.at[0] * p.unit, t.at[1] * p.unit];
        }
      }
    }
    return out;
  },
});

// Exposed for tests: the routes and paths a circuit's props make.
export { layout as circuitLayout };
