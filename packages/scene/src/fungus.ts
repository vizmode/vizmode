/**
 * Fungus: a mushroom, a bracket, a puffball, a mold or a lichen, with the
 * mycelium it grows from (notebooks/assets.md, "Fungus").
 *
 * One form draws them all, because one body does. A fungus is threads,
 * hyphae, whose mass, the mycelium, spreads through what it feeds on. What
 * is seen is only what it puts up to make its spores, and that is where
 * the kinds differ: gills or tubes under a cap on a stalk, tubes under a
 * shelf, a ball that holds its spores until something strikes it, stalks
 * tipped with sporangia. A lichen is a fungus too, its threads wrapped
 * round an alga that feeds them.
 *
 * So every drawing has the same frame: what it grows in, cut open to show
 * the mycelium, and the fruiting body on its surface. `grow` takes them
 * all through the same stages: a spore, threads, a mycelium, a young
 * fruiting body, a ripe one. What is too small to see at that size is in
 * a lens, drawn by fungus-close.ts, which `organ` draws alone.
 *
 * No drawing tells an edible mushroom from a deadly one. Every species
 * says so in its notes, and so does this one's description.
 */

import {
  INTERIOR,
  lightnessOf,
  silhouette,
  toned,
  tonesOf,
} from "./anatomy.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import {
  CLOSE_H,
  CLOSE_W,
  cornered,
  drawBasidia,
  drawGleba,
  drawHypha,
  drawMycorrhiza,
  drawSporangium,
  drawSpores,
  drawThallus,
  filledAll,
  phaseOf,
  shows,
} from "./fungus-close.ts";
import type {
  FungusBuild,
  FungusColors,
  FungusDrawing,
  FungusForm,
  FungusOrgan,
} from "./fungus-types.ts";
import { FUNGUS_FORMS, FUNGUS_ORGANS } from "./fungus-types.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { band, hashed, lined, oval, seeded, through } from "./plant-geom.ts";
import { filled, SOIL, stroked } from "./plant-organs.ts";

export { FUNGUS_FORMS } from "./fungus-types.ts";

/** How deep what it grows in is cut, in units. */
const DEEP = 1.25;
const GROUND = "#8a6a4a";
const WOOD = "#a9825a";
const BARK = "#5d4a3a";
const CRUMB = "#c39a5c";
const CRUST = "#8a5a2c";
const ROCK = "#8b8b87";
/** The lens's rim and lines: a mid gray that reads on light and dark. */
const LENS_RIM = "#8c8c8c";
const LENS = 1.05;
/** How far within a body's top its "top" lies, so a label's end is on it. */
const ON = 0.03;

/** The stage it is grown at. */
const RIPE = 4;

// ----- The mycelium -------------------------------------------------------------------

interface Threads {
  readonly lines: { line: Vec[]; level: number; from: number }[];
  readonly far: number;
}

const THREADS = new Map<string, Threads>();

/**
 * A mycelium in a box: threads out from `o`, forking as they go, each
 * with how far along from the start it begins, so it can be grown.
 */
function threads(
  o: Vec,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  arc: readonly [number, number],
  seed: number,
): Threads {
  const key = JSON.stringify([o, x0, y0, x1, y1, arc, seed]);
  const was = THREADS.get(key);
  if (was !== undefined) {
    return was;
  }
  const rand = seeded(seed);
  const lines: Threads["lines"] = [];
  let far = 0;
  const run = (
    from: Vec,
    a: number,
    len: number,
    level: number,
    at: number,
  ): void => {
    const step = 0.09;
    const n = Math.max(2, Math.round(len / step));
    const line: Vec[] = [from];
    let [x, y] = from;
    let h = a;
    for (let i = 0; i < n; i++) {
      h += (rand() - 0.5) * 0.55;
      const [nx, ny] = [x + step * libm.cos(h), y + step * libm.sin(h)];
      // It turns back from the edge of what it grows in.
      if (nx < x0 || nx > x1) {
        h = Math.PI - h;
        continue;
      }
      if (ny < y0 || ny > y1) {
        h = -h;
        continue;
      }
      [x, y] = [nx, ny];
      line.push([x, y]);
    }
    if (line.length < 3) {
      return;
    }
    const length = (line.length - 1) * step;
    lines.push({ line, level, from: at });
    far = Math.max(far, at + length);
    if (level < 2) {
      const forks = level === 0 ? 5 : 2;
      for (let i = 0; i < forks; i++) {
        const f = (i + 0.6 + 0.3 * rand()) / (forks + 0.4);
        const k = Math.min(line.length - 1, Math.floor(f * line.length));
        const side = i % 2 === 0 ? 1 : -1;
        run(
          line[k]!,
          a + side * (0.5 + 0.5 * rand()),
          len * (0.42 + 0.2 * rand()) * (1 - f * 0.3),
          level + 1,
          at + k * step,
        );
      }
    }
  };
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = lerp(arc[0], arc[1], i / (n - 1)) + (rand() - 0.5) * 0.15;
    // As far as the box goes that way.
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const room = Math.min(
      c > 0 ? (x1 - o[0]) / c : c < 0 ? (x0 - o[0]) / c : Infinity,
      s > 0 ? (y1 - o[1]) / s : s < 0 ? (y0 - o[1]) / s : Infinity,
    );
    run(o, a, clamp(room, 0.8, 3) * 0.95, 0, 0);
  }
  const out = { lines, far };
  if (THREADS.size > 32) {
    THREADS.clear();
  }
  THREADS.set(key, out);
  return out;
}

const THREAD_WIDTHS = [0.034, 0.021, 0.013];

/** The mycelium grown `t` of the way. */
function drawMycelium(m: Threads, color: string, t: number): Element[] {
  if (t <= 0) {
    return [];
  }
  const upto = m.far * t;
  const at = THREAD_WIDTHS.map((): P.Subpath[] => []);
  for (const { line, level, from } of m.lines) {
    const n = Math.floor((upto - from) / 0.09) + 1;
    if (n >= 2) {
      at[level]!.push(...lined(line.slice(0, n)));
    }
  }
  const strands = at.slice(0, 2).map((d, i) =>
    path(d, {
      fill: null,
      stroke: color,
      width: THREAD_WIDTHS[i]!,
      cap: "round",
      join: "round",
    }),
  );
  return [
    group({ key: "mycelium" }, [
      ...strands,
      path(at[2]!, {
        key: "hyphae",
        fill: null,
        stroke: color,
        width: THREAD_WIDTHS[2]!,
        cap: "round",
        join: "round",
      }),
    ]),
  ];
}

/** A point on a thread near `at`, for a label to end on. */
function nearThread(m: Threads, at: Vec): Vec {
  let best: Vec = m.lines[0]!.line[0]!;
  let far = Infinity;
  for (const { line, level } of m.lines) {
    for (const p of level < 2 ? line : []) {
      const d = Math.hypot(p[0] - at[0], p[1] - at[1]);
      if (d < far) {
        [best, far] = [p, d];
      }
    }
  }
  return best;
}

// ----- A mushroom -----------------------------------------------------------------------

interface Body {
  readonly x: number;
  /** The cap: half its width, its height, and how far its edge curls in. */
  readonly rx: number;
  readonly h: number;
  readonly curl: number;
  /** Where the cap's widest line is. */
  readonly y: number;
  /** The tilt of its underside toward the viewer, 0 in a section. */
  readonly ry: number;
  readonly half: number;
  readonly foot: number;
  readonly flat: number;
  /** How far its cap has opened, 0 to 1. */
  readonly open: number;
  readonly k: number;
  /** How large it will be, beside the one in the middle. */
  readonly grown: number;
}

/** Units to a centimeter: as large as its height and its width allow. */
function scaleOf(b: FungusBuild): number {
  const tall = b.stipe.height + b.cap.height;
  return Math.min(2.65 / tall, 2.9 / b.cap.width);
}

/** A mushroom standing at `x`, `of` the size of a grown one, opened `open`. */
function bodyAt(
  b: FungusBuild,
  x: number,
  of: number,
  open: number,
  grown = 1,
): Body {
  const k = scaleOf(b) * of;
  const o = smoothstep(clamp(open));
  const W = b.cap.width * k;
  const rx = (W / 2) * lerp(0.46, 1, o);
  const young = rx * 1.15;
  const stalk = b.stipe.width * k;
  return {
    x,
    rx,
    h: lerp(young, b.cap.height * k, o),
    curl: lerp(0.55, 0.1, o),
    y: b.stipe.height * k * lerp(0.36, 1, o),
    ry: b.state.section ? 0 : rx * lerp(0.1, 0.24, o),
    half: (stalk / 2) * lerp(1.2, 1, o),
    foot: (stalk / 2) * b.stipe.bulb,
    flat: lerp(0.5, b.cap.flat, o),
    open: o,
    k,
    grown,
  };
}

/** How high the cap's top stands over its widest line, at `u` from -1 to 1. */
const domeAt = (g: Body, u: number): number =>
  g.h * libm.pow(Math.max(0, 1 - u * u), lerp(0.9, 0.34, g.flat));

/** The cap's inner edge, where its underside begins. */
const lipOf = (g: Body): Vec => [
  g.rx * (1 - g.curl * 0.35),
  g.y - g.rx * g.curl * 0.45,
];

/** The cap from its edge over its top to its other edge, its edges curled in. */
function capOutline(g: Body, inset = 0): Vec[] {
  const rx = g.rx - inset;
  const s = rx / g.rx;
  const [lx, ly] = lipOf(g);
  const out: Vec[] = [];
  const n = 32;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    const u = libm.cos(a);
    out.push([g.x + rx * u, g.y + Math.max(0, domeAt(g, u) * s)]);
  }
  const left: Vec[] = [
    [g.x - lerp(rx, lx, 0.35), lerp(g.y, ly, 0.75)],
    [g.x - Math.min(lx, rx), ly + inset],
  ];
  const right = left.map(([x, y]): Vec => [2 * g.x - x, y]).reverse();
  return [...out, ...left, ...right];
}

/** The stalk's half width at `t` up it, from its foot. */
const stalkAt = (g: Body, t: number): number =>
  lerp(g.foot, g.half, smoothstep(clamp(t / 0.45)));

function stalkOutline(g: Body, top: number, inset = 0): Vec[] {
  const n = 12;
  const side = (s: number): Vec[] =>
    Array.from({ length: n + 1 }, (_, i): Vec => {
      const t = i / n;
      return [g.x + s * (stalkAt(g, t) - inset), lerp(-0.06, top, t)];
    });
  return [...side(1), ...side(-1).reverse()];
}

/** A row of lumps round the stalk's foot, or a ring of torn veil. */
function volvaRings(g: Body, color: string): Element {
  const rows = [0.03, 0.1, 0.17];
  return filledAll(
    rows.flatMap((t, r) => {
      const w = stalkAt(g, t) * 1.07;
      const n = 6;
      return Array.from({ length: n }, (_, i) =>
        oval(
          [g.x + lerp(-w, w, (i + 0.5 * (r % 2) + 0.25) / n), g.y * t + 0.02],
          w / n + 0.012,
          0.045 + 0.012 * hashed(i, r),
          10,
        ),
      );
    }),
    color,
    { key: "volva" },
  );
}

/** Warts on the cap, each the same size however wide it has opened. */
function wartsOn(b: FungusBuild, g: Body): Vec[][] {
  const out: Vec[][] = [];
  const size = (b.cap.width * scaleOf(b) * g.grown * 0.068) / 2;
  for (let i = 0; i < b.cap.warts; i++) {
    // Even over the cap's top, as seen from a little below its rim.
    const u = libm.sin(2.399963 * i) * Math.sqrt((i + 0.5) / b.cap.warts);
    const v = hashed(i, 4);
    const x = u * 0.93;
    const top = domeAt(g, x);
    const low = g.ry * Math.sqrt(Math.max(0, 1 - x * x)) + 0.03;
    if (top - low < size) {
      continue;
    }
    const y = lerp(low + size * 0.5, top - size * 0.35, v);
    const s = size * (0.6 + 0.6 * hashed(i, 5));
    const turned = Math.sqrt(1 - x * x);
    out.push(
      Array.from({ length: 7 }, (_, j): Vec => {
        const a = (j / 7) * 2 * Math.PI;
        const r = s * (0.8 + 0.35 * hashed(i * 7 + j, 6));
        return [
          g.x + x * g.rx + r * libm.cos(a) * (0.45 + 0.55 * turned),
          g.y + y + r * libm.sin(a) * 0.7,
        ];
      }),
    );
  }
  return out;
}

function drawMushroom(b: FungusBuild, g: Body): Element[] {
  const c = b.colors;
  const cap = tonesOf(c.cap);
  const stipe = tonesOf(c.stipe);
  const under = tonesOf(c.under);
  const els: Element[] = [];
  const [lx, ly] = lipOf(g);
  const underY = ly + g.ry * 0.5;
  const ux = lx * 0.97;
  // The cap, a step lighter toward the light.
  const outline = capOutline(g);
  els.push(
    group({ key: "cap" }, [
      filled(outline, cap.shade),
      group({ clip: lined(outline, true) }, [
        filled(
          outline.map(([x, y]): Vec => [x - g.rx * 0.07, y + g.h * 0.07]),
          cap.base,
        ),
        filled(
          oval(
            [g.x - g.rx * 0.3, g.y + g.h * 0.72],
            g.rx * 0.42,
            g.h * 0.2,
            20,
            0.12,
          ),
          cap.lit,
        ),
      ]),
      ...(b.cap.warts > 0
        ? [filledAll(wartsOn(b, g), tonesOf(c.wart).base, { key: "warts" })]
        : []),
    ]),
  );
  // Its underside, the gills running out from the stalk to its edge.
  const face = oval([g.x, underY], ux, g.ry, 40);
  const marks: Vec[][] = [];
  if (b.under.type === "gills") {
    const n = b.under.count;
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 2 * Math.PI;
      const [co, si] = [libm.cos(a), libm.sin(a)];
      const from = i % 2 === 0 ? 0.2 : 0.55;
      marks.push([
        [g.x + ux * from * co, underY + g.ry * from * si],
        [g.x + ux * 0.985 * co, underY + g.ry * 0.985 * si],
      ]);
    }
  }
  const dots: Vec[][] = [];
  if (b.under.type === "pores") {
    for (let i = 0; i < 260; i++) {
      const r = Math.sqrt((i + 0.5) / 260) * 0.95;
      const a = i * 2.399963;
      dots.push(
        oval(
          [g.x + ux * r * libm.cos(a), underY + g.ry * r * libm.sin(a)],
          0.016 * Math.min(1, g.rx),
          0.008 * Math.min(1, g.rx),
          6,
        ),
      );
    }
  }
  els.push(
    group({ key: b.under.type }, [
      filled(face, under.base),
      ...(marks.length > 0
        ? [
            path(
              marks.flatMap((l) => P.polyline(l)),
              {
                fill: null,
                stroke: toned(under.base, -0.16),
                width: 0.012 * Math.max(0.5, Math.min(1, g.rx)),
              },
            ),
          ]
        : []),
      ...(dots.length > 0 ? [filledAll(dots, toned(under.base, -0.2))] : []),
    ]),
  );
  // The stalk, up into the middle of the underside.
  const trunk = stalkOutline(g, underY);
  const shade = trunk.map(([x, y]): Vec => [x + g.half * 1.1, y]);
  els.push(
    group({ key: "stipe" }, [
      cornered([trunk], stipe.base),
      group({ clip: P.polyline(trunk, true) }, [
        filled(shade, toned(stipe.base, -0.07)),
        ...(b.stipe.net
          ? [
              path(
                [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].flatMap((i) =>
                  [1, -1].flatMap((s) =>
                    P.polyline([
                      [g.x + (i / 4) * g.foot, g.y * 0.45],
                      [g.x + (i / 4) * g.foot + s * g.foot * 0.9, g.y * 1.05],
                    ]),
                  ),
                ),
                {
                  key: "net",
                  fill: null,
                  stroke: toned(c.stipe, 0.1),
                  width: 0.014,
                },
              ),
            ]
          : []),
      ]),
    ]),
  );
  if (b.stipe.volva) {
    els.push(volvaRings(g, toned(tonesOf(c.wart).base, -0.05)));
  }
  // The veil over the young gills tears from the cap's edge as it opens,
  // and what is left of it hangs round the stalk: the ring.
  if (b.stipe.ring) {
    const ring = tonesOf(c.ring);
    const torn = clamp(g.open / 0.75);
    if (torn < 1) {
      const r = lerp(1, 0.35, torn);
      els.push(
        filled(
          oval([g.x, underY], ux * r, Math.max(g.ry * r, 0.02), 28),
          ring.base,
          { key: "veil" },
        ),
      );
    } else {
      const at = lerp(underY, 0, 0.2);
      const w = g.half * 1.6;
      const fall = g.half * 0.9;
      els.push(
        group({ key: "ring" }, [
          filled(
            [
              [g.x - g.half * 1.04, at + fall * 0.3],
              [g.x + g.half * 1.04, at + fall * 0.3],
              [g.x + w, at - fall * 0.62],
              [g.x + w * 0.5, at - fall * 0.86],
              [g.x, at - fall * 0.74],
              [g.x - w * 0.5, at - fall * 0.9],
              [g.x - w, at - fall * 0.62],
            ],
            ring.base,
          ),
          stroked(
            [
              [g.x - w, at - fall * 0.62],
              [g.x - w * 0.5, at - fall * 0.9],
              [g.x, at - fall * 0.74],
              [g.x + w * 0.5, at - fall * 0.86],
              [g.x + w, at - fall * 0.62],
            ],
            toned(ring.base, -0.12),
            0.02,
          ),
        ]),
      );
    }
  }
  return els;
}

/** A mushroom cut down its middle. */
function drawCutMushroom(b: FungusBuild, g: Body): Element[] {
  const c = b.colors;
  const flesh = tonesOf(c.flesh);
  const under = tonesOf(c.under);
  const skin = 0.045;
  const [lx, ly] = lipOf(g);
  const deep = Math.min(b.under.depth * g.k, g.h * 0.6) * lerp(0.45, 1, g.open);
  const inner = g.half + (b.under.type === "gills" ? 0.05 : 0.02);
  const els: Element[] = [
    group({ key: "cap" }, [
      filled(capOutline(g), tonesOf(c.cap).base),
      ...(b.cap.warts > 0
        ? [
            filledAll(
              [-0.82, -0.55, -0.28, 0.02, 0.33, 0.6, 0.85].map((u) =>
                oval(
                  [g.x + g.rx * u, g.y + domeAt(g, u) + 0.005],
                  0.07,
                  0.05,
                  8,
                  -u,
                ),
              ),
              tonesOf(c.wart).base,
              { key: "warts" },
            ),
          ]
        : []),
    ]),
    cornered([stalkOutline(g, ly + deep)], toned(c.stipe, -0.09), {
      key: "stipe",
    }),
  ];
  els.push(
    group({ key: "flesh" }, [
      filled(capOutline(g, skin), flesh.base),
      cornered([stalkOutline(g, ly + deep, skin * 0.7)], flesh.base),
      path(
        [-0.45, -0.12, 0.2, 0.5].flatMap((u) =>
          lined(
            through([
              [g.x + u * g.half, 0.12],
              [g.x + u * g.half * 0.8, g.y * 0.6],
              [g.x + u * g.half * 1.1, ly + deep],
              [g.x + u * g.rx * 0.6, g.y + g.h * 0.45],
            ]),
          ),
        ),
        {
          fill: null,
          stroke: toned(flesh.base, -0.07),
          width: 0.014,
          cap: "round",
        },
      ),
    ]),
  );
  // A gill each side, seen on its face, or the tubes cut along.
  const arch = (u: number): number =>
    ly + deep * libm.pow(Math.max(0, 1 - u * u * 0.96), 0.55);
  const sides: Vec[][] = [1, -1].map((s) => {
    const from = inner / lx;
    const us = Array.from({ length: 13 }, (_, i) => lerp(from, 0.985, i / 12));
    return [
      ...us.map((u): Vec => [g.x + s * lx * u, arch(u)]),
      ...[...us]
        .reverse()
        .map((u): Vec => [
          g.x + s * lx * u,
          ly -
            0.02 -
            deep * 0.12 * (1 - u) * (b.under.type === "gills" ? 1 : 0),
        ]),
    ];
  });
  const lines: Vec[][] = [];
  const n = b.under.type === "pores" ? 34 : 9;
  for (const s of [1, -1]) {
    for (let i = 1; i < n; i++) {
      const u = lerp(inner / lx, 0.985, i / n);
      const x = g.x + s * lx * u;
      lines.push(
        b.under.type === "pores"
          ? [
              [x, arch(u) - 0.01],
              [x, ly - 0.015],
            ]
          : [
              [x, arch(u) - 0.015],
              [x + s * lx * 0.035, ly + 0.01],
            ],
      );
    }
  }
  // Pale gills are a step darker than the flesh they hang from.
  const face =
    Math.abs(lightnessOf(under.base) - lightnessOf(flesh.base)) < 0.1
      ? toned(flesh.base, -0.11)
      : under.base;
  els.push(
    // Between the gills and the stalk, the flesh farther back.
    cornered(
      [1, -1].map((s) => [
        [g.x + s * g.half * 0.9, ly - 0.015],
        [g.x + s * (inner + 0.01), ly - 0.015],
        [g.x + s * (inner + 0.01), ly + deep],
        [g.x + s * g.half * 0.9, ly + deep],
      ]),
      toned(flesh.base, -0.05),
    ),
    group({ key: b.under.type === "gills" ? "gills" : "tubes" }, [
      cornered(sides, face),
      path(
        lines.flatMap((l) => P.polyline(l)),
        {
          fill: null,
          stroke: toned(face, -0.13),
          width: b.under.type === "pores" ? 0.018 : 0.012,
        },
      ),
    ]),
  );
  if (b.stipe.volva) {
    els.push(volvaRings(g, toned(tonesOf(c.wart).base, -0.05)));
  }
  if (b.stipe.ring) {
    const ring = tonesOf(c.ring).base;
    const torn = clamp(g.open / 0.75);
    els.push(
      torn < 1
        ? path(
            [1, -1].flatMap((s) =>
              P.polyline([
                [g.x + s * g.half, ly - 0.04],
                [g.x + s * lerp(lx, g.half * 1.3, torn), ly - 0.03],
              ]),
            ),
            {
              key: "veil",
              fill: null,
              stroke: ring,
              width: 0.05,
              cap: "round",
            },
          )
        : path(
            [1, -1].flatMap((s) =>
              P.polyline([
                [g.x + s * g.half, ly * 0.83],
                [g.x + s * g.half * 1.8, ly * 0.83 - g.half * 0.8],
              ]),
            ),
            {
              key: "ring",
              fill: null,
              stroke: ring,
              width: 0.055,
              cap: "round",
            },
          ),
    );
  }
  return els;
}

// ----- A puffball -------------------------------------------------------------------------

interface Ball {
  readonly x: number;
  readonly rx: number;
  readonly h: number;
  readonly ripe: number;
}

function ballAt(b: FungusBuild, x: number, of: number, ripe: number): Ball {
  const k = Math.min(1.7 / b.cap.height, 2.2 / b.cap.width) * of;
  return {
    x,
    rx: ((b.cap.width * k) / 2) * lerp(0.75, 1, ripe),
    h: b.cap.height * k * lerp(0.7, 1, ripe),
    ripe,
  };
}

/** An upside-down pear, its stalk-like base in the ground; `press` 0 to 1 dents its top. */
function ballOutline(g: Ball, press = 0, inset = 0): Vec[] {
  const right: Vec[] = (
    [
      [0.56, -0.03],
      [0.56, 0.12],
      [0.66, 0.27],
      [0.9, 0.46],
      [1, 0.64],
      [0.88, 0.83],
      [0.5, 0.965],
    ] as Vec[]
  ).map(([u, v]): Vec => [
    (g.rx * (1 + press * 0.05) - inset) * u,
    g.h * v * (1 - press * 0.1 * v) - inset * (v > 0.5 ? 1 : 0),
  ]);
  const top: Vec = [0, g.h * (1 - press * 0.11) - inset];
  return through(
    [
      ...right.map(([x, y]): Vec => [g.x + x, y]),
      [g.x + top[0], top[1]],
      ...[...right].reverse().map(([x, y]): Vec => [g.x - x, y]),
    ],
    5,
    true,
  );
}

function drawPuffball(b: FungusBuild, g: Ball, press: number): Element[] {
  const c = b.colors;
  const skin = tonesOf(mix(c.flesh, c.cap, smoothstep(g.ripe)));
  const out = ballOutline(g, press);
  if (b.state.section) {
    // Ripe, its inside is a mass of spores over a sterile base.
    const gleba = mix(c.flesh, shows(c.spore), smoothstep(g.ripe) * 0.9);
    const inside = ballOutline(g, press, 0.06);
    const base = g.h * 0.36;
    const specks: Vec[][] = [];
    for (let i = 0; i < 150; i++) {
      const a = i * 2.399963;
      const r = Math.sqrt((i + 0.5) / 150) * 0.86;
      specks.push(
        oval(
          [
            g.x + g.rx * r * libm.cos(a),
            g.h * 0.66 + g.h * 0.29 * r * libm.sin(a),
          ],
          0.02,
          0.016,
          6,
        ),
      );
    }
    return [
      filled(out, skin.base, { key: "skin" }),
      group({ key: "base", clip: lined(inside, true) }, [
        filled(
          [
            [g.x - g.rx * 1.1, -g.h],
            [g.x + g.rx * 1.1, -g.h],
            [g.x + g.rx * 1.1, base + 0.16],
            [g.x - g.rx * 1.1, base + 0.16],
          ],
          tonesOf(mix(c.flesh, c.cap, 0.35)).base,
        ),
        filledAll(
          Array.from({ length: 34 }, (_, i) =>
            oval(
              [
                g.x + lerp(-0.5, 0.5, hashed(i, 1)) * g.rx * 1.2,
                hashed(i, 2) * base,
              ],
              0.035,
              0.03,
              7,
            ),
          ),
          toned(mix(c.flesh, c.cap, 0.35), -0.14),
        ),
      ]),
      group({ key: "gleba", clip: lined(inside, true) }, [
        filled(
          [
            [g.x - g.rx, base + 0.1],
            [g.x - g.rx * 0.4, base],
            [g.x + g.rx * 0.4, base],
            [g.x + g.rx, base + 0.1],
            [g.x + g.rx, g.h * 1.05],
            [g.x - g.rx, g.h * 1.05],
          ],
          gleba,
        ),
        filledAll(specks, toned(gleba, -0.1)),
      ]),
      ...hole(g, press, "#2b2119"),
    ];
  }
  // Warts and spines over it, close at its top.
  const spines: Vec[][] = [];
  const n = 90;
  for (let i = 0; i < n; i++) {
    const a = i * 2.399963;
    const r = Math.sqrt((i + 0.5) / n) * 0.93;
    const p: Vec = [
      g.x + g.rx * r * libm.cos(a),
      (g.h * 0.64 + g.h * 0.33 * r * libm.sin(a)) * (1 - press * 0.08),
    ];
    const s = 0.035 * (1 - 0.4 * r) * (0.7 + 0.6 * hashed(i, 3));
    spines.push([
      [p[0] - s, p[1] - s * 0.6],
      [p[0] + s, p[1] - s * 0.6],
      [p[0], p[1] + s * 1.3],
    ]);
  }
  return [
    group({ key: "skin" }, [
      filled(out, skin.shade),
      group({ clip: lined(out, true) }, [
        filled(
          out.map(([x, y]): Vec => [x - g.rx * 0.16, y + g.h * 0.04]),
          skin.base,
        ),
      ]),
      path(
        spines.flatMap((s) => P.polyline(s, true)),
        {
          key: "warts",
          fill: toned(skin.base, g.ripe > 0.5 ? 0.09 : -0.1),
          stroke: null,
        },
      ),
    ]),
    ...hole(g, press, "#2b2119"),
  ];
}

/** The hole that opens at a ripe one's top. */
function hole(g: Ball, press: number, color: string): Element[] {
  const r = smoothstep(clamp((g.ripe - 0.6) / 0.4));
  return r <= 0
    ? []
    : [
        filled(
          oval(
            [g.x, g.h * (1 - press * 0.11) - 0.045],
            g.rx * 0.17 * r,
            0.045 * r,
            16,
          ),
          color,
          { key: "ostiole" },
        ),
      ];
}

// ----- What each form draws whole --------------------------------------------------------

interface Whole {
  /** What it grows in, and the mycelium. */
  readonly under: Element[];
  /** What it puts up. */
  readonly body: Element[];
  readonly over: Element[];
  readonly box: readonly [number, number, number, number];
  readonly anchors: Record<string, Vec>;
  /** Where the lens's ring goes, by what the lens shows. */
  readonly ring: Vec;
  /** Where the lens goes while it grows from a spore. */
  readonly sky: Vec;
}

/** How far through a stage it is, 0 before it and 1 after. */
const stage = (grow: number, from: number): number => clamp(grow - from);

/** A tree's root through the soil, its fine tips sheathed by the fungus. */
function partnerRoots(
  b: FungusBuild,
  side: number,
  grown: number,
): { els: Element[]; tip: Vec } {
  const main = through(
    [
      [-side, -0.3],
      [-side * 0.62, -0.5],
      [-side * 0.28, -0.82],
      [side * 0.18, -0.88],
      [side * 0.55, -1.02],
    ],
    6,
  );
  const fine: Vec[][] = [];
  const tips: Vec[][] = [];
  for (let i = 0; i < 8; i++) {
    const p = main[3 + i * 2]!;
    const up = i % 2 === 0 ? 1 : -1;
    const a = up * (0.9 - 0.06 * i);
    const len = 0.24 + 0.08 * hashed(i, 2);
    const q: Vec = [
      p[0] + len * libm.cos(a),
      clamp(p[1] + len * libm.sin(a), -DEEP + 0.12, -0.16),
    ];
    fine.push([p, q]);
    for (const d of [-0.5, 0.35]) {
      tips.push([
        q,
        [
          q[0] + 0.15 * libm.cos(a + d),
          clamp(q[1] + 0.15 * libm.sin(a + d), -DEEP + 0.06, -0.1),
        ],
      ]);
    }
  }
  const bark = "#a8825a";
  return {
    els: [
      group({ key: "root" }, [
        filled(band(main, 0.17, 0.05), bark),
        path(
          [...fine, ...tips].flatMap((l) => P.polyline(l)),
          { fill: null, stroke: bark, width: 0.04, cap: "round" },
        ),
      ]),
      ...(grown > 0
        ? [
            path(
              tips.flatMap((l) => P.polyline(l)),
              {
                key: "mantle",
                fill: null,
                stroke: toned(b.colors.mycelium, -0.04),
                width: 0.085 * grown,
                cap: "round",
              },
            ),
          ]
        : []),
    ],
    tip: tips[9]![1]!,
  };
}

/** Spores in the air: out from `from`, down or up, and away to one side. */
function drifting(
  from: (i: number) => Vec,
  n: number,
  t: number,
  move: (i: number, u: number) => Vec,
  r: number,
): Vec[][] {
  const out: Vec[][] = [];
  for (let i = 0; i < n; i++) {
    const u = (t + i / n) % 1;
    // Each swells as it leaves and is gone as it goes, so none pops.
    const s = r * Math.min(1, u * 9, (1 - u) * 5);
    const [x, y] = from(i);
    const [dx, dy] = move(i, u);
    if (s > r * 0.1) {
      out.push(oval([x + dx, y + dy], s, s, 8));
    }
  }
  return out;
}

const groundBand = (x0: number, x1: number, color: string): Element =>
  filled(
    [
      [x0, 0],
      [x1, 0],
      [x1, -0.05],
      [x0, -0.05],
    ],
    color,
    { key: "ground" },
  );

function wholeGround(b: FungusBuild, lens: boolean): Whole {
  const st = b.state;
  const ball = b.form === "puffball";
  const rx = ball
    ? ballAt(b, 0, 1, 1).rx
    : bodyAt({ ...b, state: { ...st, section: false } }, 0, 1, 1).rx;
  const side = Math.max(rx * 1.5, 1.9);
  const right = side;
  const wide = lens ? Math.max(rx + 0.4, side - 0.35) + 2 * LENS : side;
  const top = ball ? 2.55 : 2.85;
  const deep = st.underground ? DEEP : 0.05;
  const box: Whole["box"] = [-side, -deep, wide, top];
  const m = threads(
    [0, -0.1],
    [-side + 0.05, -DEEP + 0.05, right - 0.05, -0.1],
    [-Math.PI + 0.12, -0.12],
    17,
  );
  const under: Element[] = [];
  const roots = b.partner ? partnerRoots(b, side, stage(st.grow, 1)) : null;
  if (st.underground) {
    under.push(
      filled(
        [
          [-side, 0],
          [right, 0],
          [right, -DEEP],
          [-side, -DEEP],
        ],
        SOIL,
        { key: "soil" },
      ),
      ...(roots?.els ?? []),
      ...drawMycelium(m, b.colors.mycelium, smoothstep(stage(st.grow, 1))),
    );
  }
  under.push(groundBand(-side, right, GROUND));
  const up = smoothstep(stage(st.grow, 2));
  const ripe = stage(st.grow, 3);
  const body: Element[] = [];
  const over: Element[] = [];
  const anchors: Record<string, Vec> = {};
  if (st.underground && st.grow > 1.5) {
    anchors["mycelium"] = nearThread(m, [-side + 0.22, -0.6]);
  }
  if (roots !== null && st.underground) {
    anchors["root"] = [-side + 0.12, -0.33];
  }
  const t = phaseOf(st.release);
  let ring: Vec = [0, -0.1];
  if (up > 0 && ball) {
    const strike =
      st.release === undefined
        ? 0
        : smoothstep(clamp((t - 0.18) / 0.06)) *
          smoothstep(clamp((0.5 - t) / 0.2));
    const others = [
      { x: -side * 0.76, of: 0.5 },
      { x: side * 0.78, of: 0.36 },
    ];
    const g = ballAt(b, 0, lerp(0.2, 1, up), ripe);
    body.push(
      ...(b.count > 1
        ? [
            group(
              { key: "young" },
              others
                .slice(0, b.count - 1)
                .flatMap(({ x, of }) =>
                  unkeyed(
                    drawPuffball(
                      { ...b, state: { ...st, section: false } },
                      ballAt(b, x, of * up, 0),
                      0,
                    ),
                  ),
                ),
            ),
          ]
        : []),
      ...drawPuffball(b, g, strike),
    );
    anchors["top"] = [0, g.h - ON];
    ring = [g.rx * 0.4, g.h * 0.66];
    if (st.release !== undefined && t > 0) {
      if (ripe < 1) {
        throw new RenderError(
          `it has no hole to puff through until it is ripe: give "release" with "grow" 4`,
          "release",
        );
      }
      // A drop falls on it, and the spores go up in a puff.
      if (t < 0.24) {
        const y = lerp(top + 0.1, g.h + 0.05, clamp(t / 0.2));
        over.push(
          filled(
            through(
              [
                [0, y + 0.16],
                [0.055, y + 0.03],
                [0, y - 0.03],
                [-0.055, y + 0.03],
              ],
              4,
              true,
            ),
            "#5b9bd0",
            { key: "raindrop" },
          ),
        );
      }
      if (t > 0.2) {
        const u = (t - 0.2) / 0.8;
        const rise = 1 - (1 - u) * (1 - u);
        const puffs: Vec[][] = [];
        for (let i = 0; i < 150; i++) {
          // Each leaves in its own moment, and some get no farther than
          // just above the hole: a cloud on a stalk.
          const a = hashed(i, 1) * 2 * Math.PI;
          const r = Math.sqrt(hashed(i, 2));
          const far = lerp(0.05, 1, Math.sqrt(hashed(i, 3)));
          const go = clamp(rise * 1.25 - 0.25 * hashed(i, 4)) * far;
          const s = 0.024 * Math.min(1, (1 - u) * 3, go * 9);
          if (s < 0.003) {
            continue;
          }
          const wide = lerp(0.06, 0.8, go * go);
          puffs.push(
            oval(
              [
                r * libm.cos(a) * wide + u * u * 0.5 * far,
                g.h + 0.62 * go + r * libm.sin(a) * wide * 0.3 * go,
              ],
              s,
              s,
              7,
            ),
          );
        }
        over.push(filledAll(puffs, shows(b.colors.spore), { key: "spores" }));
      }
    }
  } else if (up > 0) {
    const g = bodyAt(b, 0, lerp(0.22, 1, up) * lerp(0.82, 1, ripe), ripe);
    const others = [
      { x: -side * 0.74, of: 0.5, open: 0.12 },
      { x: side * 0.76, of: 0.36, open: 0 },
    ];
    const whole = { ...b, state: { ...st, section: false } };
    body.push(
      ...(b.count > 1
        ? [
            group(
              { key: "young" },
              others
                .slice(0, b.count - 1)
                .flatMap(({ x, of, open }) =>
                  unkeyed(
                    drawMushroom(
                      whole,
                      bodyAt(whole, x, of * up, open * ripe, of),
                    ),
                  ),
                ),
            ),
          ]
        : []),
      ...(st.section ? drawCutMushroom(b, g) : drawMushroom(b, g)),
    );
    const [lx, ly] = lipOf(g);
    anchors["top"] = [0, g.y + g.h - ON];
    anchors["cap"] = [g.rx * 0.5, g.y + domeAt(g, 0.5) * 0.75];
    anchors["stipe"] = [0, g.y * 0.42];
    if (ripe > 0.5 || st.section) {
      // On the side away from the lens's ring.
      anchors[b.under.type] = [-lx * 0.62, ly + g.ry * 0.5];
    }
    ring = [lx * 0.6, ly + (st.section ? b.under.depth * g.k * 0.35 : 0)];
    if (st.release !== undefined && st.release > 0) {
      if (ripe < 1) {
        throw new RenderError(
          `its spores are not ripe until its cap is open: give "release" with "grow" 4`,
          "release",
        );
      }
      const start = Math.min(1, st.release * 4);
      over.push(
        filledAll(
          drifting(
            (i) => [
              lerp(-0.92, 0.92, hashed(i, 1)) * lx,
              ly - 0.04 - g.ry * 0.3,
            ],
            64,
            t,
            (i, u) => [
              u * u * (0.75 + 0.8 * hashed(i, 3)) + 0.04 * libm.sin(u * 9 + i),
              -u * (g.y * 0.72) + u * u * 0.25,
            ],
            0.021 * start,
          ),
          shows(b.colors.spore),
          { key: "spores" },
        ),
      );
    }
  }
  if (st.exchange !== undefined && roots !== null) {
    ring = roots.tip;
  } else if (st.feed !== undefined) {
    const l = m.lines.find(
      ({ line }) => line.at(-1)![0] > rx * 0.5 && line.at(-1)![1] < -0.4,
    );
    ring = (l ?? m.lines[0]!).line.at(-1)!;
  }
  return {
    under,
    body,
    over,
    box,
    anchors,
    ring,
    sky: [0, top - LENS - 0.05],
  };
}

/** Parts without their keys: another like the one that is named. */
function unkeyed(els: readonly Element[]): Element[] {
  return els.map((e) => {
    const { key: _key, ...rest } = e;
    return "children" in rest
      ? { ...rest, children: unkeyed(rest.children) }
      : rest;
  });
}

// ----- A bracket -----------------------------------------------------------------------------

/** How far the viewer looks down on a shelf, as its width is shortened. */
const DOWN = 0.44;

function wholeBracket(b: FungusBuild, lens: boolean): Whole {
  const st = b.state;
  const [left, edge] = [-2.1, -0.35];
  const [low, top] = [-1.75, 1.95];
  const k = 1.75 / b.cap.height;
  const reach = b.cap.height * k;
  const right = edge + reach + 0.55 + (lens ? 2 * LENS - 0.25 : 0);
  const m = threads(
    [edge - 0.2, 0.1],
    [left + 0.06, low + 0.06, edge - 0.17, top - 0.06],
    [Math.PI * 0.55, Math.PI * 1.45],
    5,
  );
  const grain: Vec[][] = Array.from({ length: 11 }, (_, i) => {
    const x = lerp(left + 0.1, edge - 0.25, i / 10);
    return through(
      Array.from({ length: 6 }, (_, j): Vec => [
        x + 0.04 * libm.sin(j * 1.3 + i * 2),
        lerp(low, top, j / 5),
      ]),
      4,
    );
  });
  const under: Element[] = [
    group({ key: "wood" }, [
      filled(
        [
          [left, low],
          [edge, low],
          [edge, top],
          [left, top],
        ],
        WOOD,
      ),
      path(
        grain.flatMap((l) => lined(l)),
        { fill: null, stroke: toned(WOOD, -0.07), width: 0.018 },
      ),
    ]),
    // Where it has fed, the wood is pale and soft.
    ...(st.grow > 1 && st.underground
      ? [
          filled(
            oval(
              [edge - 0.2, 0.1],
              1.15 * smoothstep(stage(st.grow, 1)),
              1.4 * smoothstep(stage(st.grow, 1)),
              32,
            ).map(([x, y]): Vec => [Math.min(x, edge - 0.13), y]),
            mix(WOOD, "#e9d8b4", 0.4),
            { key: "rot" },
          ),
        ]
      : []),
    ...(st.underground
      ? drawMycelium(m, b.colors.mycelium, smoothstep(stage(st.grow, 1)))
      : []),
    cornered(
      [
        [
          [edge - 0.14, low],
          ...through(
            Array.from({ length: 14 }, (_, i): Vec => [
              edge + 0.035 * ((i % 2) * 2 - 1),
              lerp(low, top, i / 13),
            ]),
            3,
          ),
          [edge - 0.14, top],
        ],
      ],
      BARK,
      { key: "bark" },
    ),
  ];
  const up = smoothstep(stage(st.grow, 2)) * 0.35;
  const s = up + 0.65 * smoothstep(stage(st.grow, 3));
  const body: Element[] = [];
  const over: Element[] = [];
  const anchors: Record<string, Vec> = {};
  if (st.grow > 1.5 && st.underground) {
    anchors["mycelium"] = nearThread(m, [left + 0.2, -0.3]);
  }
  let ring: Vec = [edge - 0.15, 0.1];
  const shelves = Array.from({ length: b.count }, (_, i) => {
    const f = b.count === 1 ? 0.5 : i / (b.count - 1);
    return {
      y: lerp(low + 0.82, top - 0.68, f),
      of: (0.72 + 0.28 * libm.sin(1.1 + f * 2.2)) * (i % 2 ? 0.86 : 1),
      i,
    };
  });
  const main = shelves[Math.floor(b.count / 2)]!;
  const thick = Math.max(b.thickness * k, 0.055);
  if (s > 0) {
    const shelf = (
      y: number,
      of: number,
      seed: number,
      scaled: number,
    ): Vec[] => {
      const d = reach * of * s * scaled;
      const w = ((b.cap.width * k) / 2) * of * s * scaled * DOWN;
      const n = 22;
      return Array.from({ length: n + 1 }, (_, i): Vec => {
        const a = lerp(-Math.PI / 2, Math.PI / 2, i / n);
        const wave =
          1 + 0.045 * libm.sin(i * 1.15 + seed * 2) * Math.min(1, scaled * 1.2);
        return [
          edge + Math.max(0, d * libm.pow(libm.cos(a), 0.8) * wave),
          y + w * libm.sin(a) * wave - d * 0.05,
        ];
      });
    };
    if (st.section) {
      const cuts = shelves.map(({ y, of, i }) => {
        const d = reach * of * s;
        const line = (x: number): number =>
          y + 0.1 * libm.sin((x / d) * 2.4) - 0.06 * (x / d) + 0.02 * (i % 2);
        // Thick where it is attached, thin at its margin.
        const h = (x: number): number => thick * lerp(1.5, 0.5, x / d);
        const xs = Array.from({ length: 17 }, (_, j) => (d * j) / 16);
        const tubes = (x: number): number =>
          Math.min(b.under.depth * k, thick) *
          smoothstep(clamp((d - x) / (0.16 * d)));
        return { line, h, xs, tubes, d };
      });
      const strip = (
        hi: (c: (typeof cuts)[number], x: number) => number,
        lo: (c: (typeof cuts)[number], x: number) => number,
      ): Vec[][] =>
        cuts.map((c) => [
          ...c.xs.map((x): Vec => [edge + x, hi(c, x)]),
          ...[...c.xs].reverse().map((x): Vec => [edge + x, lo(c, x)]),
        ]);
      const tubeLines = cuts.flatMap((c) =>
        Array.from({ length: Math.round(c.d / 0.055) }, (_, j): Vec[] => {
          const x = 0.04 + j * 0.055;
          return [
            [edge + x, c.line(x)],
            [edge + x, c.line(x) - c.tubes(x)],
          ];
        }),
      );
      body.push(
        group({ key: "cap" }, [
          group({ key: "flesh" }, [
            cornered(
              strip(
                (c, x) => c.line(x) + c.h(x),
                // On beneath the tubes, which are drawn over it.
                (c, x) => c.line(x) - c.tubes(x) * 0.5 - 0.004,
              ),
              tonesOf(b.colors.flesh).base,
            ),
          ]),
          path(
            cuts.flatMap((c) =>
              lined(c.xs.map((x): Vec => [edge + x, c.line(x) + c.h(x)])),
            ),
            {
              key: "skin",
              fill: null,
              stroke: tonesOf(b.colors.zones[1] ?? b.colors.cap).base,
              width: 0.045,
              cap: "round",
            },
          ),
        ]),
        group({ key: "tubes" }, [
          cornered(
            strip(
              (c, x) => c.line(x),
              (c, x) => c.line(x) - c.tubes(x),
            ),
            tonesOf(b.colors.under).base,
          ),
          path(
            tubeLines.flatMap((l) => P.polyline(l)),
            {
              fill: null,
              stroke: toned(b.colors.under, -0.22),
              width: 0.016,
            },
          ),
        ]),
      );
      const c = cuts[Math.floor(b.count / 2)]!;
      ring = [edge + c.d * 0.6, c.line(c.d * 0.6) - c.tubes(c.d * 0.6) * 0.6];
      anchors["cap"] = [
        edge + c.d * 0.8,
        c.line(c.d * 0.8) + c.h(c.d * 0.8) * 0.6,
      ];
      anchors["tubes"] = [
        edge + c.d * 0.4,
        c.line(c.d * 0.4) - c.tubes(c.d * 0.4) * 0.5,
      ];
    } else {
      const zones = b.colors.zones;
      const n = zones.length;
      // Each shelf lies over the one below it.
      for (const { y, of, i } of shelves) {
        const outline = shelf(y, of, i, 1);
        const parts = [
          filled(
            outline.map(([px, py]): Vec => [px, py - thick]),
            toned(b.colors.under, -0.1),
          ),
          ...zones
            .map((z, j) =>
              filled(shelf(y, of, i, (j + 1) / n), tonesOf(z).base),
            )
            .reverse(),
        ];
        body.push(
          i === main.i ? group({ key: "cap" }, parts) : group({}, parts),
        );
      }
      anchors["cap"] = [edge + reach * main.of * s * 0.6, main.y];
      ring = [edge + reach * main.of * s * 0.6, main.y - 0.2];
    }
    if (st.release !== undefined && st.release > 0) {
      if (st.grow < RIPE) {
        throw new RenderError(
          `its spores are not ripe until its shelves are grown: give "release" with "grow" 4`,
          "release",
        );
      }
      const start = Math.min(1, st.release * 4);
      over.push(
        filledAll(
          drifting(
            (i) => {
              const sh = shelves[i % shelves.length]!;
              return [
                edge + reach * sh.of * lerp(0.7, 0.98, hashed(i, 1)),
                sh.y - 0.12,
              ];
            },
            60,
            phaseOf(st.release),
            (i, u) => [u * (0.15 + 0.5 * hashed(i, 2)), -u * 0.5],
            0.022 * start,
          ),
          shows(b.colors.spore),
          { key: "spores" },
        ),
      );
    }
  }
  if (st.feed !== undefined) {
    ring = m.lines.find(({ line }) => line.at(-1)![1] < -0.5)!.line.at(-1)!;
  }
  return {
    under,
    body,
    over,
    box: [left, low, right, top],
    anchors,
    ring,
    sky: [edge + 0.3 + LENS, 0.3],
  };
}

// ----- A mold ----------------------------------------------------------------------------------

function wholeMold(b: FungusBuild, lens: boolean): Whole {
  const st = b.state;
  const side = 2.35;
  const right = side;
  const wide = lens ? side + 2 * LENS + 0.1 : side;
  const top = 2.45;
  const m = threads(
    [0, -0.12],
    [-side + 0.05, -DEEP + 0.05, side - 0.05, -0.1],
    [-Math.PI + 0.12, -0.12],
    23,
  );
  const holes = Array.from({ length: 26 }, (_, i) =>
    oval(
      [
        lerp(-side + 0.15, right - 0.15, hashed(i, 1)),
        lerp(-DEEP + 0.12, -0.2, hashed(i, 2)),
      ],
      0.05 + 0.09 * hashed(i, 3),
      0.04 + 0.05 * hashed(i, 4),
      12,
      hashed(i, 5),
    ),
  );
  const spread = smoothstep(stage(st.grow, 1));
  const under: Element[] = [
    group({ key: "bread" }, [
      filled(
        [
          [-side, 0],
          [right, 0],
          [right, -DEEP],
          [-side, -DEEP],
        ],
        CRUMB,
      ),
      filledAll(holes, toned(CRUMB, -0.1)),
      filled(
        [
          [-side, 0],
          [right, 0],
          [right, -0.06],
          [-side, -0.06],
        ],
        toned(CRUST, 0.12),
      ),
    ]),
    ...(st.underground ? drawMycelium(m, b.colors.mycelium, spread) : []),
  ];
  // In the air its threads are drawn darker, to show on a white page.
  const air = toned(b.colors.mycelium, -0.2);
  const nodes = [-1.55, 0, 1.5];
  const body: Element[] = [];
  const over: Element[] = [];
  const anchors: Record<string, Vec> = {};
  if (st.grow > 1.5 && st.underground) {
    anchors["mycelium"] = nearThread(m, [-side + 0.25, -0.75]);
  }
  let ring: Vec = [0, 0];
  if (spread > 0) {
    const arcs: Vec[][] = [];
    const roots: Vec[][] = [];
    const runs: [number, number][] = [
      [0, -1.55],
      [0, 1.5],
      [-1.55, -2.3],
      [1.5, 2.3],
    ];
    for (const [i, [a, z]] of runs.entries()) {
      const t = clamp(spread * 2 - (i > 1 ? 1 : 0));
      if (t <= 0) {
        continue;
      }
      const line = through(
        [0, 0.25, 0.5, 0.75, 1].map((u): Vec => [
          lerp(a, z, u),
          0.02 + 0.3 * libm.sin(u * Math.PI) * (i > 1 ? 0.7 : 1),
        ]),
        5,
      );
      arcs.push(line.slice(0, Math.max(2, Math.ceil(line.length * t))));
    }
    for (const [i, x] of nodes.entries()) {
      const t = clamp(spread * 2 - (i === 1 ? 0 : 1));
      for (let j = 0; j < 5 && t > 0; j++) {
        const a = -Math.PI / 2 + (j - 2) * 0.42;
        roots.push(
          through(
            [0, 0.5, 1].map((u): Vec => [
              x + u * t * 0.42 * libm.cos(a) + 0.03 * libm.sin(u * 5 + j),
              0.02 + u * t * 0.42 * libm.sin(a),
            ]),
            4,
          ),
        );
      }
    }
    const line = (lines: Vec[][], key: string, color: string, w: number) =>
      path(
        lines.flatMap((l) => lined(l)),
        { key, fill: null, stroke: color, width: w, cap: "round" },
      );
    body.push(
      line(roots, "rhizoids", b.colors.mycelium, 0.028),
      line(arcs, "stolons", air, 0.045),
    );
    anchors["stolons"] = [0.75, 0.31];
    const down = roots[2];
    if (down !== undefined) {
      anchors["rhizoids"] = down[Math.floor(down.length * 0.7)]!;
    }
  }
  const up = smoothstep(stage(st.grow, 2));
  const ripe = smoothstep(stage(st.grow, 3));
  if (up > 0) {
    const stalks: Vec[][] = [];
    const heads: { c: Vec; r: number }[] = [];
    for (const [i, x] of nodes.entries()) {
      for (let j = 0; j < b.count; j++) {
        const f = b.count === 1 ? 0 : j / (b.count - 1) - 0.5;
        const h = (i === 1 ? 2 : 1.6) * (1 - 0.22 * Math.abs(f * 2)) * up;
        const c: Vec = [x + f * 0.95 * up, h];
        stalks.push(
          through([[x + f * 0.1, 0.02], [x + f * 0.5 * up, h * 0.5], c], 6),
        );
        heads.push({ c, r: 0.2 * lerp(0.35, 1, ripe) * lerp(0.4, 1, up) });
      }
    }
    const main = heads[Math.floor(b.count * 1.5)]!;
    const open =
      st.release === undefined
        ? 0
        : smoothstep(clamp(phaseOf(st.release) / 0.2)) *
          smoothstep(clamp((1 - phaseOf(st.release)) / 0.15));
    const skin = tonesOf(mix(b.colors.mycelium, b.colors.sporangium, ripe));
    body.push(
      path(
        stalks.flatMap((l) => lined(l)),
        {
          key: "sporangiophores",
          fill: null,
          stroke: air,
          width: 0.04,
          cap: "round",
        },
      ),
      ...(open > 0
        ? [
            filledAll(
              heads.map(({ c, r }) => oval(c, r * 0.5, r * 0.62, 16)),
              toned(b.colors.mycelium, -0.1),
            ),
          ]
        : []),
      group({ key: "sporangia", ...(open > 0 ? { opacity: 1 - open } : {}) }, [
        filledAll(
          heads.map(({ c, r }) => oval(c, r, r, 22)),
          skin.base,
        ),
        filledAll(
          heads.map(({ c, r }) =>
            oval([c[0] - r * 0.3, c[1] + r * 0.32], r * 0.36, r * 0.28, 14),
          ),
          toned(skin.base, 0.13),
        ),
      ]),
    );
    anchors["sporangia"] = [main.c[0] + main.r * 0.6, main.c[1] + main.r * 0.6];
    anchors["sporangiophores"] = [main.c[0] * 0.6, main.c[1] * 0.55];
    if (st.section || st.release !== undefined) {
      ring = main.c;
    }
    if (st.release !== undefined && phaseOf(st.release) > 0) {
      if (st.grow < RIPE) {
        throw new RenderError(
          `its sporangia are not ripe: give "release" with "grow" 4`,
          "release",
        );
      }
      const t = phaseOf(st.release);
      const out: Vec[][] = [];
      for (const [i, { c, r }] of heads.entries()) {
        for (let j = 0; j < 15; j++) {
          const a = j * 2.399963;
          const q = Math.sqrt((j + 0.5) / 15) * r;
          const u = clamp((t - 0.08 - 0.12 * hashed(j, i)) / 0.8);
          const size = 0.026 * Math.min(1, u * 10, (1 - u) * 4);
          if (size > 0.003) {
            out.push(
              oval(
                [
                  c[0] +
                    q * libm.cos(a) +
                    u * (0.3 + 0.9 * hashed(j, i + 5)) * (i > 5 ? 0.35 : 1),
                  Math.min(
                    top - 0.03,
                    c[1] +
                      q * libm.sin(a) +
                      0.4 * u * (hashed(j, i + 9) - 0.25),
                  ),
                ],
                size,
                size,
                7,
              ),
            );
          }
        }
      }
      over.push(filledAll(out, shows(b.colors.spore), { key: "spores" }));
    }
  }
  if (st.feed !== undefined) {
    ring = m.lines
      .find(({ line }) => line.at(-1)![0] > 1 && line.at(-1)![1] < -0.4)!
      .line.at(-1)!;
  }
  return {
    under,
    body,
    over,
    box: [-side, -DEEP, wide, top],
    anchors,
    ring,
    sky: [0, top - LENS - 0.05],
  };
}

// ----- A lichen, from above ---------------------------------------------------------------------

function wholeLichen(b: FungusBuild, lens: boolean): Whole {
  const st = b.state;
  const R = 1.75;
  const rock = through(
    Array.from({ length: 13 }, (_, i): Vec => {
      const a = (i / 13) * 2 * Math.PI;
      const r = 1 + 0.07 * hashed(i, 8);
      return [2.55 * r * libm.cos(a), 1.98 * r * libm.sin(a)];
    }),
    6,
    true,
  );
  const stone = tonesOf(ROCK);
  const under: Element[] = [
    group({ key: "rock" }, [
      filled(rock, stone.base),
      filledAll(
        Array.from({ length: 70 }, (_, i) => {
          const a = i * 2.399963;
          const r = Math.sqrt((i + 0.5) / 70) * 0.94;
          const s = 0.02 + 0.03 * hashed(i, 3);
          return oval(
            [2.5 * r * libm.cos(a), 1.95 * r * libm.sin(a)],
            s,
            s * 0.7,
            7,
          );
        }),
        stone.shade,
      ),
    ]),
  ];
  const size =
    lerp(0, 0.35, smoothstep(stage(st.grow, 1.2))) +
    0.65 * smoothstep(clamp((st.grow - 2) / 2));
  const cups = smoothstep(stage(st.grow, 3));
  const body: Element[] = [];
  const anchors: Record<string, Vec> = {};
  if (size > 0) {
    const skin = tonesOf(b.colors.cap);
    const rim = toned(skin.base, -0.1);
    const rings = [
      { r: 0.98, n: 19, w: 0.33 },
      { r: 0.78, n: 16, w: 0.31 },
      { r: 0.57, n: 12, w: 0.28 },
      { r: 0.36, n: 8, w: 0.24 },
    ];
    const lobes: Element[] = [];
    for (const [k, { r, n, w }] of rings.entries()) {
      const shapes: Vec[][] = [];
      const lit: Vec[][] = [];
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5 * (k % 2) + 0.25 * hashed(i, k)) / n) * 2 * Math.PI;
        const far = R * size * r * (0.93 + 0.13 * hashed(i, k + 3));
        const wide = R * size * w * (0.8 + 0.35 * hashed(i, k + 6));
        const [co, si] = [libm.cos(a), libm.sin(a)];
        const at = (d: number, s: number): Vec => [
          d * co - s * si,
          d * si + s * co,
        ];
        const lobe = (f: number): Vec[] =>
          through(
            [
              at(far * 0.35, -wide * 0.2 * f),
              at(far * 0.72, -wide * 0.4 * f),
              at(far * 0.93, -wide * 0.56 * f),
              at(far * (0.97 + 0.03 * f), -wide * 0.3 * f),
              at(far * 0.965, -wide * 0.06 * f),
              at(far * (0.98 + 0.03 * f), wide * 0.2 * f),
              at(far * 0.95, wide * 0.52 * f),
              at(far * 0.72, wide * 0.42 * f),
              at(far * 0.35, wide * 0.2 * f),
            ],
            4,
            true,
          );
        shapes.push(lobe(1));
        lit.push(lobe(0.78));
      }
      for (let i = 0; i < n; i++) {
        lobes.push(
          filled(shapes[i]!, rim),
          filled(lit[i]!, k % 2 === 0 ? skin.base : skin.lit),
        );
      }
    }
    body.push(
      group({ key: "thallus" }, [
        filled(oval([0, 0], R * size * 0.6, R * size * 0.6, 24), rim),
        group({ key: "lobes" }, lobes),
      ]),
    );
    anchors["lobes"] = [R * size * 0.86 * 0.94, R * size * 0.34];
    if (cups > 0) {
      const rims: Vec[][] = [];
      const discs: Vec[][] = [];
      let first: Vec | undefined;
      for (let i = 0; i < b.count; i++) {
        const a = i * 2.399963 + 0.4;
        const r = Math.sqrt((i + 0.4) / b.count) * 0.68 * R * size;
        const c: Vec = [r * libm.cos(a), r * libm.sin(a)];
        const q = (0.075 + 0.045 * hashed(i, 12)) * cups;
        rims.push(oval(c, q * 1.32, q * 1.25, 14));
        discs.push(oval(c, q, q * 0.94, 14));
        if (c[0] > 0.35 && c[1] > 0.3 && first === undefined) {
          first = c;
        }
      }
      body.push(
        group({ key: "apothecia" }, [
          filledAll(rims, toned(skin.base, 0.06)),
          filledAll(discs, tonesOf(b.colors.cups).base),
        ]),
      );
      anchors["apothecia"] = first ?? [0, 0];
    }
  }
  const side = 2.72;
  return {
    under,
    body,
    over: [],
    box: [-side, -2.12, lens ? side + 0.1 + 2 * LENS : side, 2.12],
    anchors,
    ring: lens ? [1.2, 0.55] : [0, 0],
    sky: [1.3, 0.85],
  };
}

// ----- The drawing --------------------------------------------------------------------------------

/** What the lens shows, if there is one, and how strongly. */
function lensOf(
  b: FungusBuild,
): { what: FungusOrgan | "spores"; shown: number } | undefined {
  const st = b.state;
  if (st.grow < 2) {
    return { what: "spores", shown: 1 - smoothstep(stage(st.grow, 1)) };
  }
  if (st.exchange !== undefined) {
    return { what: b.form === "lichen" ? "thallus" : "root", shown: 1 };
  }
  if (st.feed !== undefined) {
    return { what: "hypha", shown: 1 };
  }
  if (!st.section) {
    return undefined;
  }
  if (b.form === "puffball") {
    // Its basidia are gone by the time it is ripe, and the spores they
    // bore fill it. The lens fades between the two.
    const ripe = stage(st.grow, 3);
    return {
      what: ripe > 0.5 ? "gleba" : "basidia",
      shown: smoothstep(clamp(Math.abs(ripe - 0.5) * 2)),
    };
  }
  return { what: b.form === "mold" ? "sporangium" : "basidia", shown: 1 };
}

/** A close view, drawn with the state it shares with the whole. */
function closeOf(b: FungusBuild, what: FungusOrgan | "spores"): FungusDrawing {
  switch (what) {
    case "basidia":
      return drawBasidia(b);
    case "sporangium":
      return drawSporangium(b);
    case "gleba":
      return drawGleba(b);
    case "hypha":
      return drawHypha(b);
    case "root":
      return drawMycorrhiza(b);
    case "thallus":
      return drawThallus(b);
    case "spores":
      return drawSpores(b, b.state.grow);
  }
}

/** Whether the frame keeps room for a lens at its side. */
const sided = (b: FungusBuild): boolean =>
  b.state.grow >= 2 &&
  (b.state.section ||
    b.state.feed !== undefined ||
    b.state.exchange !== undefined);

function wholeOf(b: FungusBuild): Whole {
  const lens = sided(b);
  switch (b.form) {
    case "mushroom":
    case "puffball":
      return wholeGround(b, lens);
    case "bracket":
      return wholeBracket(b, lens);
    case "mold":
      return wholeMold(b, lens);
    case "lichen":
      return wholeLichen(b, lens);
  }
}

/** Whether the drawing is one close view and no more. */
function aloneOf(b: FungusBuild): FungusOrgan | undefined {
  return (
    b.state.organ ??
    (b.form === "lichen" && b.state.section ? "thallus" : undefined)
  );
}

function drawLens(
  b: FungusBuild,
  w: Whole,
  what: FungusOrgan | "spores",
  shown: number,
): { els: Element[]; anchors: Record<string, Vec> } {
  const close = closeOf(b, what);
  const at: Vec = sided(b)
    ? [w.box[2] - LENS - 0.04, w.box[3] - LENS - 0.04]
    : w.sky;
  const z = LENS / (CLOSE_H / 2 - 0.03);
  const r = 0.1;
  const d = Math.hypot(at[0] - w.ring[0], at[1] - w.ring[1]);
  const [ux, uy] = [(at[0] - w.ring[0]) / d, (at[1] - w.ring[1]) / d];
  // Two lines from the ring to the lens's sides.
  const lines = [1, -1].map((s): Vec[] => [
    [w.ring[0] - s * uy * r, w.ring[1] + s * ux * r],
    [
      at[0] - s * uy * LENS * 0.96 - ux * LENS * 0.28,
      at[1] + s * ux * LENS * 0.96 - uy * LENS * 0.28,
    ],
  ]);
  const disc = P.circle(at[0], at[1], LENS);
  const inside: Record<string, Vec> = {};
  for (const [name, p] of Object.entries(close.anchors)) {
    const q: Vec = [at[0] + p[0] * z, at[1] + p[1] * z];
    if (Math.hypot(q[0] - at[0], q[1] - at[1]) < LENS * 0.92) {
      inside[name] = q;
    }
  }
  return {
    els: [
      group({ key: "lens", ...(shown < 1 ? { opacity: shown } : {}) }, [
        path(
          lines.flatMap((l) => P.polyline(l)),
          { fill: null, stroke: LENS_RIM, width: 0.016 },
        ),
        circle(r, { at: w.ring, fill: null, stroke: LENS_RIM, width: 0.02 }),
        group({ clip: disc }, [group({ at, scale: z }, close.els)]),
        path(
          [1, -1].flatMap((s) =>
            lined(
              oval(at, s * (LENS + s * 0.0175), LENS + s * 0.0175, 48),
              true,
            ),
          ),
          { fill: LENS_RIM, stroke: null },
        ),
      ]),
    ],
    anchors: { lens: at, ...inside },
  };
}

/**
 * An outline's line inside the figure: every part drawn round, thin,
 * where it lies over another. What is strewn over a part, its spores,
 * pores and warts, is many shapes in one, and keeps no line; neither
 * does the shading within a part.
 */
function inked(els: readonly Element[], color: string): Element[] {
  return els.map((e): Element => {
    if (e.kind === "group") {
      return e.clip === undefined
        ? { ...e, children: inked(e.children, color) }
        : e;
    }
    return e.kind === "path" &&
      e.fill !== null &&
      e.fill !== undefined &&
      e.opacity === undefined &&
      e.d.length < STREWN
      ? { ...e, stroke: color, width: 0, pen: INTERIOR }
      : e;
  });
}

/** Shapes in one path from which they are strewn, and no part each. */
const STREWN = 10;

export function drawFungus(b: FungusBuild): Element[] {
  const alone = aloneOf(b);
  // A lichen's fungus is a part of it, and keeps that name.
  const rootKey = b.form === "lichen" ? "lichen" : "fungus";
  const root = (els: Element[]): Element[] => [
    group({ key: rootKey, trueColor: true, scaleWidth: true }, els),
  ];
  const line = b.outline;
  if (alone !== undefined) {
    const els = closeOf(b, alone).els;
    const [x0, y0, x1, y1] = fungusBounds(b);
    return root([
      ...(line === undefined
        ? []
        : [silhouette(b.form === "lichen" ? els : els.slice(0, 1), line)]),
      group(
        { clip: [x0, y0, x1, y1] },
        line === undefined ? els : inked(els, line),
      ),
    ]);
  }
  const w = wholeOf(b);
  const lens = lensOf(b);
  const els = [
    ...w.under,
    ...w.body,
    ...w.over,
    ...(lens === undefined || lens.shown <= 0
      ? []
      : drawLens(b, w, lens.what, lens.shown).els),
  ];
  return root(
    line === undefined
      ? els
      : [silhouette([...w.under, ...w.body], line), ...inked(els, line)],
  );
}

export function fungusAnchors(b: FungusBuild): Record<string, Vec> {
  const alone = aloneOf(b);
  if (alone !== undefined) {
    return closeOf(b, alone).anchors;
  }
  const w = wholeOf(b);
  const lens = lensOf(b);
  return lens === undefined || lens.shown < 0.5
    ? w.anchors
    : { ...w.anchors, ...drawLens(b, w, lens.what, lens.shown).anchors };
}

export function fungusBounds(b: FungusBuild): [number, number, number, number] {
  return aloneOf(b) === undefined
    ? [...wholeOf(b).box]
    : [-CLOSE_W / 2, -CLOSE_H / 2, CLOSE_W / 2, CLOSE_H / 2];
}

/** Every key drawn, at any depth. */
function keysIn(els: readonly Element[], out = new Set<string>()): Set<string> {
  for (const e of els) {
    const { key, children } = e as { key?: string; children?: Element[] };
    if (key !== undefined) {
      out.add(key);
    }
    keysIn(children ?? [], out);
  }
  return out;
}

function absentOf(b: FungusBuild): Record<string, string> {
  const st = b.state;
  const out: Record<string, string> = {};
  const drawn = keysIn(drawFungus(b));
  const say = (keys: readonly string[], why: string): void => {
    for (const k of keys) {
      if (!drawn.has(k) && !(k in out)) {
        out[k] = why;
      }
    }
  };
  if (b.form === "lichen") {
    say(
      ["algae", "fungus", "medulla", "upperCortex", "lowerCortex", "rhizines"],
      `it is inside: "section": true cuts the lichen across to show it`,
    );
  } else {
    say(
      ["spores"],
      `they show as "release" counts them out, or up close: "organ": "${b.form === "mold" ? "sporangium" : "basidia"}"`,
    );
    say(
      ["flesh", "tubes", "gleba", "columella", "basidia"],
      `it is inside: "section": true cuts it open`,
    );
    if (st.feed !== undefined) {
      say(
        ["food"],
        `it is cut up into sugars by now: name "sugars", or draw it earlier in "feed"`,
      );
    }
    say(
      ["enzymes", "sugars", "food"],
      `"feed" shows a thread's tip at work in a lens`,
    );
    if (!st.underground) {
      say(
        ["mycelium", "hyphae", "root"],
        `it is out of sight: "underground": true cuts the ground open`,
      );
    } else if (st.grow < 2) {
      say(["mycelium"], `it has not spread yet: it has by "grow" 2`);
    }
    say(
      ["mantle", "hartigNet"],
      b.partner
        ? `"exchange" shows a root's tip up close in a lens`
        : `this fungus is not joined with a tree's roots: "partner": true joins it`,
    );
  }
  if (b.form === "puffball") {
    say(["cap"], `a puffball has no cap: name "skin", the ball's own`);
  }
  say(
    ["wall"],
    `it has broken open to let its spores go: it is whole while "release" is a whole number`,
  );
  if (st.grow <= 2) {
    say(
      ["cap", "stipe", "gills", "pores", "ring", "volva", "warts", "skin"],
      `its fruiting body comes up after "grow" 2 and is ripe at 4`,
    );
  }
  return out;
}

// ----- Props ------------------------------------------------------------------------------------------

type Defaults = Omit<FungusBuild, "form" | "state" | "outline">;

const COLORS: FungusColors = {
  cap: "#a9784a",
  flesh: "#f1eadb",
  stipe: "#eee4d0",
  under: "#d9c3a5",
  ring: "#f3ecdd",
  wart: "#f3ecdd",
  mycelium: "#efe8d8",
  spore: "#6b4a34",
  sporangium: "#4a443f",
  cups: "#c9621f",
  algae: "#5f9a3c",
  zones: ["#6d5442", "#a5825f", "#7d6049", "#c7aa80", "#efe6d2"],
};

const MUSHROOM: Defaults = {
  cap: { width: 8, height: 2.8, flat: 0.5, warts: 0 },
  stipe: {
    height: 7,
    width: 1.4,
    bulb: 1.15,
    ring: false,
    volva: false,
    net: false,
  },
  under: { type: "gills", count: 72, depth: 0.7 },
  thickness: 0.3,
  count: 3,
  spore: { length: 8, width: 5 },
  septa: true,
  partner: false,
  colors: COLORS,
};

const DEFAULTS: Readonly<Record<FungusForm, Defaults>> = {
  mushroom: MUSHROOM,
  bracket: {
    ...MUSHROOM,
    cap: { width: 6, height: 3.4, flat: 0.5, warts: 0 },
    under: { type: "pores", count: 60, depth: 0.15 },
    thickness: 0.2,
    count: 5,
    spore: { length: 5, width: 2 },
    colors: { ...COLORS, spore: "#efe9da" },
  },
  puffball: {
    ...MUSHROOM,
    cap: { width: 4.5, height: 5.5, flat: 0.5, warts: 0 },
    spore: { length: 4, width: 4 },
    colors: { ...COLORS, cap: "#b3936a", spore: "#7d6b3c" },
  },
  mold: {
    ...MUSHROOM,
    count: 3,
    septa: false,
    spore: { length: 11, width: 8 },
    colors: { ...COLORS, mycelium: "#f2ecdf", spore: "#5a5048" },
  },
  lichen: {
    ...MUSHROOM,
    cap: { width: 8, height: 0.1, flat: 1, warts: 0 },
    count: 30,
    spore: { length: 14, width: 8 },
    colors: { ...COLORS, cap: "#d99a2b", mycelium: "#efe6d0" },
  },
};

const cm = (hi: number) => z.number().min(0.05).max(hi).optional();

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(FUNGUS_FORMS).default("mushroom"),
  cap: z
    .object({
      width: cm(60),
      height: cm(40),
      flat: z.number().min(0).max(1).optional(),
      warts: z.number().int().min(0).max(120).optional(),
    })
    .prefault({}),
  stipe: z
    .object({
      height: cm(60),
      width: cm(20),
      bulb: z.number().min(0.6).max(2.6).optional(),
      ring: z.boolean().optional(),
      volva: z.boolean().optional(),
      net: z.boolean().optional(),
    })
    .prefault({}),
  under: z
    .object({
      type: z.enum(["gills", "pores"]).optional(),
      count: z.number().int().min(12).max(160).optional(),
      depth: cm(6),
    })
    .prefault({}),
  thickness: cm(20),
  count: z.number().int().min(1).max(60).optional(),
  spore: z
    .object({
      length: z.number().min(1).max(100).optional(),
      width: z.number().min(1).max(100).optional(),
    })
    .prefault({}),
  septa: z.boolean().optional(),
  /** Joined with a tree's roots: a mycorrhiza. */
  partner: z.boolean().default(false),
  colors: z
    .object({
      cap: z.string().optional(),
      flesh: z.string().optional(),
      stipe: z.string().optional(),
      under: z.string().optional(),
      ring: z.string().optional(),
      wart: z.string().optional(),
      mycelium: z.string().optional(),
      spore: z.string().optional(),
      sporangium: z.string().optional(),
      cups: z.string().optional(),
      algae: z.string().optional(),
      zones: z.array(z.string()).min(2).max(8).optional(),
    })
    .prefault({}),
  outline: z.string().optional(),
  grow: z.number().min(0).max(RIPE).default(RIPE),
  section: z.boolean().default(false),
  organ: z.enum(FUNGUS_ORGANS).optional(),
  underground: z.boolean().default(true),
  release: z.number().min(0).optional(),
  feed: z.number().min(0).optional(),
  exchange: z.number().min(0).optional(),
});

type Props = z.infer<typeof props>;

/** What each form can be drawn up close as. */
const ORGANS_OF: Readonly<Record<FungusForm, readonly FungusOrgan[]>> = {
  mushroom: ["basidia", "hypha", "root"],
  bracket: ["basidia", "hypha"],
  puffball: ["basidia", "gleba", "hypha"],
  mold: ["sporangium", "hypha"],
  lichen: ["thallus"],
};

const MOST: Readonly<Record<FungusForm, number>> = {
  mushroom: 3,
  bracket: 7,
  puffball: 3,
  mold: 5,
  lichen: 60,
};

function refuse(p: Props): void {
  const organs = ORGANS_OF[p.form].filter((o) => o !== "root" || p.partner);
  if (p.organ !== undefined && !organs.includes(p.organ)) {
    throw new RenderError(
      p.organ === "root"
        ? `"organ": "root" is a tree's root joined with the fungus, and this one is not: give "partner": true, where it lives so`
        : `a ${p.form} has no "${p.organ}" to draw; up close it has ${organs.join(", ")}`,
      "organ",
    );
  }
  if (p.count !== undefined && p.count > MOST[p.form]) {
    throw new RenderError(
      `a ${p.form} is drawn with at most ${MOST[p.form]} of what "count" counts, not ${p.count}`,
      "count",
    );
  }
  if (p.partner && p.form !== "mushroom") {
    throw new RenderError(
      p.form === "lichen"
        ? `a lichen's partner is its alga, which it always has: leave "partner" out`
        : `"partner" joins a mushroom's mycelium with a tree's roots, and this is a ${p.form}`,
      "partner",
    );
  }
  if (p.exchange !== undefined && p.form !== "lichen" && !p.partner) {
    throw new RenderError(
      `"exchange" is between a fungus and its partner, and this one lives alone: it feeds by "feed"`,
      "exchange",
    );
  }
  if (p.feed !== undefined && p.form === "lichen") {
    throw new RenderError(
      `a lichen's fungus is fed by its alga: count "exchange" instead`,
      "feed",
    );
  }
  if (p.feed !== undefined && p.exchange !== undefined) {
    throw new RenderError(
      `the lens shows one thing at a time: give "feed" or "exchange", not both`,
      "feed",
    );
  }
  if (p.release !== undefined && p.form === "lichen") {
    throw new RenderError(
      `a lichen's spores are drawn in its cups: "section": true shows them`,
      "release",
    );
  }
  if (p.grow < 2 && p.organ === undefined) {
    for (const k of ["section", "feed", "exchange", "release"] as const) {
      const v = p[k];
      if (v !== undefined && v !== false && v !== 0) {
        throw new RenderError(
          `at "grow" ${p.grow} it is a spore or its first threads, shown in the lens: give "${k}" from "grow" 2`,
          k,
        );
      }
    }
  }
}

function buildOf(p: Props): FungusBuild {
  refuse(p);
  const d = DEFAULTS[p.form];
  const pick = <T extends object>(base: T, given: object): T =>
    Object.fromEntries(
      Object.entries(base).map(([k, v]) => [
        k,
        (given as Record<string, unknown>)[k] ?? v,
      ]),
    ) as T;
  const { zones, ...colors } = pick(d.colors, p.colors);
  return {
    form: p.form,
    cap: pick(d.cap, p.cap),
    stipe: pick(d.stipe, p.stipe),
    under: pick(d.under, p.under),
    thickness: p.thickness ?? d.thickness,
    count: p.count ?? d.count,
    spore: pick(d.spore, p.spore),
    septa: p.septa ?? d.septa,
    partner: p.partner,
    colors: {
      ...(Object.fromEntries(
        Object.entries(colors).map(([k, v]) => [k, named(v, {})]),
      ) as Omit<FungusColors, "zones">),
      zones: zones.map((z) => named(z, {})),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: {
      grow: p.grow,
      section: p.section,
      underground: p.underground,
      ...(p.organ === undefined ? {} : { organ: p.organ }),
      ...(p.release === undefined ? {} : { release: p.release }),
      ...(p.feed === undefined ? {} : { feed: p.feed }),
      ...(p.exchange === undefined ? {} : { exchange: p.exchange }),
    },
  };
}

/** The build a species' props make, for its tests. */
export function fungusBuild(given: Record<string, unknown>): FungusBuild {
  return buildOf(props.parse(given));
}

export const Fungus = component({
  describe:
    "A fungus, its fruiting body and the mycelium it grows from, in what it feeds on cut open. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. Never a guide to picking one: edible and deadly mushrooms look alike, so say that no drawing tells them apart. form: mushroom (a cap on a stalk, gills or pores under it, in soil), bracket (shelves on dead wood), puffball (a ball that puffs out its spores), mold (threads over bread, stalks tipped with sporangia) or lichen (a fungus joined with an alga, seen from above on rock). grow, 0 to 4, the same stages for each: 0 a spore and 1 its first threads, in a lens, 2 the mycelium spread, 3 a young fruiting body, 4 ripe. section: true cuts it open, with a lens on where its spores form; a lichen is cut across to its layers. organ draws one thing alone, up close: basidia (the cells that bear a mushroom's spores), gleba (a ripe puffball's spores among threads), sporangium (a mold's), hypha (a thread's tip), root (a tree's root sheathed by the fungus), thallus (a lichen's layers). Counts, the same at rest on whole numbers: release lets spores go (a puffball's at a raindrop); feed shows, in a lens on a thread's tip, enzymes going out and the sugars they free coming in; exchange shows sugars going from a partner, a tree's root or a lichen's alga, to the fungus, and water and minerals to the root. underground: false leaves the mycelium out of sight. cap: width, height (cm; a bracket's is how far it stands out), flat (0 a cone, 1 a flat top), warts. stipe: height, width, bulb (its foot over its width), ring, volva, net. under: type (gills or pores), count, depth. thickness, a bracket's. count: fruiting bodies, shelves, a mold's stalks at each node, a lichen's cups. spore: length and width in micrometers. septa: cross-walls in its threads. partner: true joins it with a tree's roots. colors: cap, flesh, stipe, under, ring, wart, mycelium, spore, sporangium, cups, algae, zones (a bracket's bands, from the wood out). Anchors: cap, top, stipe, gills, pores, mycelium, root, stolons, rhizoids, sporangia, sporangiophores, lobes, apothecia, lens, and what the lens shows. Keyed parts: cap, warts, gills, pores, tubes, flesh, stipe, net, ring, veil, volva, young, skin, gleba, base, ostiole, raindrop, mycelium, hyphae, soil, ground, root, mantle, hartigNet, cortex, stele, minerals, wood, rot, bark, bread, stolons, rhizoids, sporangiophores, sporangia, sporangium, sporangiophore, columella, basidia, sterigmata, trama, spores, wall, septa, nuclei, food, enzymes, sugars, rock, thallus, lobes, apothecia, asci, fungus, algae, upperCortex, medulla, lowerCortex, rhizines, capillitium, lens.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  render: (p: Props) => drawFungus(buildOf(p)),
  anchors: (p: Props) => fungusAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => fungusBounds(buildOf(p)),
});
