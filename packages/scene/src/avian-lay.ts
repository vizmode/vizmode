/**
 * A hen forming an egg and laying it (avian.ts; notebooks/assets.md,
 * "How a bird lays an egg"), drawn through the body as an X-ray draws
 * its bones. The yolk leaves the one working ovary; the oviduct's
 * funnel, the infundibulum, takes it in; the magnum wraps it in white;
 * the isthmus adds the shell's membranes and gives the egg its shape;
 * the shell gland builds the shell over most of a day; and the vagina
 * carries it out through the vent. Its sections are as long, and the
 * egg spends as long in each, as an extension service measured in hens.
 */

import { tonesOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, mix, path } from "./draw.ts";
import { ribbon } from "./growth.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/**
 * The oviduct's sections, front to back: each one's length in a hen, in
 * inches, and the hours the egg spends in it. The vagina's are judged,
 * a few minutes, which the measure gives no time for.
 */
export const OVIDUCT = [
  { key: "infundibulum", inches: 2, hours: 0.25, width: 0.9 },
  { key: "magnum", inches: 13, hours: 3, width: 1 },
  { key: "isthmus", inches: 4, hours: 1.25, width: 0.75 },
  { key: "shellGland", inches: 4.2, hours: 20.75, width: 6 },
  { key: "vagina", inches: 4, hours: 0.1, width: 0.8 },
] as const;

/** The share of `lay` the egg spends in the duct; the rest it is laid. */
const INSIDE = 0.94;

/** How the body's frame places a point: along it, and across it. */
export type BodyAt = (along: number, across: number) => Vec;

/**
 * The oviduct's line through the body, in shares of its half length
 * and half depth: from the ovary high in front, looping back and down
 * through the magnum's coils to the vent under the tail.
 */
const COURSE: readonly Vec[] = [
  [0.22, 0.3],
  [0.12, 0.12],
  [0.26, -0.08],
  [0.14, -0.32],
  [-0.06, -0.2],
  [-0.02, 0.06],
  [-0.2, 0.2],
  [-0.36, 0.02],
  [-0.46, -0.2],
  [-0.6, -0.36],
  [-0.78, -0.42],
  [-0.9, -0.36],
];

/** Where the egg is, by the share of its time `t`, as a share of the duct's length. */
function placeOf(t: number): { s: number; section: number } {
  const hours = OVIDUCT.reduce((a, o) => a + o.hours, 0);
  const inches = OVIDUCT.reduce((a, o) => a + o.inches, 0);
  let h = clamp(t / INSIDE) * hours;
  let s = 0;
  for (const [i, o] of OVIDUCT.entries()) {
    if (h <= o.hours || i === OVIDUCT.length - 1) {
      return {
        s: (s + o.inches * clamp(h / o.hours)) / inches,
        section: i,
      };
    }
    h -= o.hours;
    s += o.inches;
  }
  return { s: 1, section: OVIDUCT.length - 1 };
}

/** How far through its section the egg is, 0 to 1. */
function within(t: number, section: number): number {
  const hours = OVIDUCT.reduce((a, o) => a + o.hours, 0);
  const before = OVIDUCT.slice(0, section).reduce((a, o) => a + o.hours, 0);
  return clamp((clamp(t / INSIDE) * hours - before) / OVIDUCT[section]!.hours);
}

export interface Laying {
  /** The share of the egg's way, from the ovary at 0 to laid at 1. */
  readonly t: number;
  /** The body's frame. */
  readonly at: BodyAt;
  /** The body's half length and half depth. */
  readonly along: number;
  readonly across: number;
  /** The shell's color. */
  readonly shell: string;
  /** The ground's height, where the laid egg comes to rest. */
  readonly ground: number;
}

/**
 * The ovary and the oviduct through the body, and the egg on its way:
 * a yolk, then white round it, then its membranes, then the shell built
 * up over it; out of the vent it falls to the ground under the tail.
 */
export function drawLaying(l: Laying): Element[] {
  const { along, across } = l;
  const course = P.smooth(COURSE.map(([x, y]) => l.at(x * along, y * across)));
  const N = 96;
  const pts = Array.from({ length: N + 1 }, (_, i) =>
    P.pointAt(course, i / N)!,
  );
  const inches = OVIDUCT.reduce((a, o) => a + o.inches, 0);
  const wall = 0.1 * across;
  const tissue = "#e6a3a0";
  const edge = mix(tissue, "#5a1f24", 0.45);
  const sections: Element[] = [];
  let from = 0;
  for (const o of OVIDUCT) {
    const to = from + o.inches / inches;
    const run = pts.slice(Math.round(from * N), Math.round(to * N) + 1);
    const w = wall * o.width;
    // Drawn as its outline, filled, so what lies in it, the egg, never
    // hides it. The funnel opens toward the ovary; the shell gland is a
    // pouch round the egg it holds.
    const tube = (more: number): P.Path => {
      if (o.key === "shellGland") {
        const [a, c] = [run[0]!, run[run.length - 1]!];
        const d: Vec = [c[0] - a[0], c[1] - a[1]];
        const long = Math.max(Math.hypot(...d) / 2, 0.36 * across) + more;
        return P.smooth(
          pouch(
            [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2],
            libm.atan2(d[1], d[0]),
            long,
            w / 2 + more,
          ),
          true,
        );
      }
      const open = o.key === "infundibulum" ? 2.6 : 1;
      return P.polyline(
        ribbon(run, (u) => w * lerp(open, 1, smoothstep(u)) + 2 * more),
        true,
      );
    };
    sections.push(
      group({ key: o.key }, [
        path(tube(0.008), { key: "edge", fill: edge, stroke: null }),
        path(tube(0), { key: "wall", fill: tissue, stroke: null }),
      ]),
    );
    from = to;
  }
  const yolk = "#f2b632";
  const ovaryAt = l.at(0.32 * along, 0.38 * across);
  const ovary = group({ key: "ovary" }, [
    ellipse(0.13 * across, 0.1 * across, {
      key: "edge",
      at: ovaryAt,
      fill: edge,
      stroke: null,
    }),
    ellipse(0.11 * across, 0.08 * across, {
      key: "tissue",
      at: ovaryAt,
      fill: tissue,
      stroke: null,
    }),
    ...[
      [-0.05, 0.02, 0.045],
      [0.04, -0.01, 0.035],
      [0.0, 0.05, 0.025],
    ].map(([x, y, r], i) =>
      ellipse(r! * across, r! * across, {
        key: `follicle${i}`,
        at: [ovaryAt[0] + x! * across, ovaryAt[1] + y! * across],
        fill: yolk,
        stroke: null,
      }),
    ),
  ]);
  // The shell gland, a pouch the egg fills, under the narrow sections
  // that run into it.
  return [
    group({ key: "oviduct" }, [
      ovary,
      ...sections.slice(3, 4),
      ...sections.slice(0, 3),
      ...sections.slice(4),
      egg(l, pts, yolk),
    ]),
  ];
}

/** An oval round `at`, its long axis turned by `turned` radians. */
function pouch(at: Vec, turned: number, rx: number, ry: number): Vec[] {
  const [c, s] = [libm.cos(turned), libm.sin(turned)];
  return Array.from({ length: 16 }, (_, i) => {
    const a = (i / 8) * Math.PI;
    const [x, y] = [rx * libm.cos(a), ry * libm.sin(a)];
    return [at[0] + x * c - y * s, at[1] + x * s + y * c];
  });
}

/** The egg: on its way down the duct, then out of the vent and down. */
function egg(l: Laying, pts: readonly Vec[], yolk: string): Element {
  const { t, across } = l;
  const { s, section } = placeOf(t);
  const N = pts.length - 1;
  const at = (u: number): Vec => {
    const i = clamp(u) * N;
    const a = pts[Math.floor(i)]!;
    const b = pts[Math.min(N, Math.floor(i) + 1)]!;
    return [lerp(a[0], b[0], i % 1), lerp(a[1], b[1], i % 1)];
  };
  const here = at(s);
  const ahead = at(Math.min(1, s + 0.02));
  const behind = at(Math.max(0, s - 0.02));
  let angle =
    (libm.atan2(ahead[1] - behind[1], ahead[0] - behind[0]) * 180) / Math.PI;
  // Grown to its size by the shell gland: the yolk alone, then wrapped.
  const white = section === 0 ? 0 : section === 1 ? within(l.t, 1) : 1;
  const shelled = section < 3 ? 0 : section === 3 ? within(l.t, 3) : 1;
  const membrane = section < 2 ? 0 : section === 2 ? within(l.t, 2) : 1;
  const size = 0.27 * across;
  const out = clamp((t - INSIDE) / (1 - INSIDE));
  let place = here;
  if (out > 0) {
    // Out of the vent, it drops and comes to rest on its side.
    const vent = pts[N]!;
    const rest: Vec = [vent[0] - 0.1 * across, l.ground + 0.74 * size];
    const k = smoothstep(out);
    place = [lerp(vent[0], rest[0], k), lerp(vent[1], rest[1], k * k)];
    angle = lerp(angle, 180, k);
  }
  const tones = tonesOf(l.shell);
  const len = lerp(0.55, 1, white) * size;
  const wide = lerp(0.55, 0.74, white) * size;
  return group({ key: "egg", at: place, rotate: angle }, [
    ...(white > 0
      ? [
          ellipse(len, wide, {
            key: "white",
            fill: mix("#f7f1e3", "#ffffff", 0.3),
            stroke: null,
            opacity: 0.9,
          }),
        ]
      : []),
    ...(membrane > 0
      ? [
          ellipse(len, wide, {
            key: "membrane",
            fill: "#efe6d4",
            stroke: null,
            opacity: 0.6 * membrane,
          }),
        ]
      : []),
    ellipse(0.42 * size, 0.42 * size, {
      key: "yolk",
      at: [-0.08 * size * white, 0],
      fill: yolk,
      stroke: null,
    }),
    ...(shelled > 0
      ? [
          ellipse(len, wide, {
            key: "shell",
            fill: tones.base,
            stroke: null,
            opacity: shelled,
          }),
        ]
      : []),
  ]);
}
