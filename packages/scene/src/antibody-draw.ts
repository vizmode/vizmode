/**
 * An antibody drawn from its chains (antibody.ts): two heavy and two
 * light, folded into domains, one pair at each tip the place it binds.
 *
 * Lengths are in nanometers until a mark is made. A unit's hinge is its
 * own (0, 0), its stem down and its arms up.
 */

import type { Element } from "./draw.ts";
import { group } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  DEG,
  TAU,
  facets,
  lighter,
  mid,
  put,
  putAll,
  ramp,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";

export const CLASSES = ["IgG", "IgM", "IgE"] as const;
export type AntibodyClass = (typeof CLASSES)[number];

export interface AntibodyColors {
  readonly heavyChains: string;
  readonly lightChains: string;
  readonly variableRegions: string;
  readonly bindingSites: string;
  readonly disulfideBonds: string;
  readonly sugars: string;
  readonly jChain: string;
  readonly antigen: string;
  readonly epitope: string;
}

export interface AntibodyBuild {
  readonly class: AntibodyClass;
  readonly bind?: number;
  readonly colors: AntibodyColors;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** Units of the drawing to a nanometer: an IgM is five of the other, drawn half as large. */
export const scaleOf = (b: Pick<AntibodyBuild, "class">): number =>
  b.class === "IgM" ? 1 / 14 : 1 / 7;

/** An arm's lean from upright, and how far its two chains lie from its middle. */
const LEAN = 45 * DEG;
const ASIDE = 0.92;
/** Where the middles of an arm's domains are along it, and its tip. */
const CONSTANT = 2.7;
const VARIABLE = 5.15;
const TIP = 6.35;
/** The stem's domains, down from the hinge: IgM has one more, in place of a hinge. */
/** IgE has one more too, as each of IgM's units does, and is one unit. */
const STEM = {
  IgG: [-2.2, -4.6],
  IgM: [-1.2, -3.5, -5.8],
  IgE: [-1.2, -3.5, -5.8],
} as const;
/** How far IgM's units stand from its middle. */
const HUB = 9.4;
/** An antigen's breadth, and how far off it is before it is held. */
const ANTIGEN = 1.75;
const OFF = 4.6;

/** A unit, where it is and how it is turned. */
export interface Unit {
  readonly at: Vec;
  readonly turn: number;
}

/**
 * An IgM's five units stand at five of a hexagon's six places, in order
 * round it from one side of the empty one, at the foot, to the other.
 */
export const unitsOf = (b: Pick<AntibodyBuild, "class">): Unit[] =>
  b.class !== "IgM"
    ? [{ at: [0, 0], turn: 0 }]
    : Array.from({ length: 5 }, (_, k): Unit => {
        const a = ((k - 2) * TAU) / 6;
        return { at: spoke([0, 0], HUB, Math.PI / 2 + a), turn: a };
      });

/** What ties two of an IgM's units, or its J chain to one. */
export interface Tie {
  /** The units it is between, or the one the J chain holds. */
  readonly units: readonly number[];
  readonly from: Vec;
  readonly to: Vec;
}

/** Where an IgM's J chain is: in the empty place, near the middle. */
export const J_CHAIN: Vec = [0, -4.5];

/**
 * An IgM's units are each bonded to the next, in the domains halfway up
 * their stems and again at their tails, but not across the empty place.
 */
export function neighborTies(b: Pick<AntibodyBuild, "class">): Tie[] {
  const units = unitsOf(b);
  return units.slice(1).flatMap((z, i) =>
    [
      [1.62, STEM.IgM[1]],
      [1.1, STEM.IgM[2] - 0.75],
    ].map(([x, y]): Tie => {
      const a = units[i]!;
      // The next is counterclockwise of it, on its left.
      return {
        units: [i, i + 1],
        from: put([-x!, y!], a.at, a.turn),
        to: put([x!, y!], z.at, z.turn),
      };
    }),
  );
}

/** The J chain holds the tails of the two units beside the empty place. */
export function jTies(b: Pick<AntibodyBuild, "class">): Tie[] {
  const units = unitsOf(b);
  return units.length === 1
    ? []
    : ([0, units.length - 1] as const).map((k): Tie => {
        const u = units[k]!;
        return {
          units: [k],
          from: J_CHAIN,
          to: put([k === 0 ? 1.2 : -1.2, STEM.IgM[2] - 0.4], u.at, u.turn),
        };
      });
}

/** An arm's own place `along` it and `out` from its middle, in its unit. */
const onArm = (side: 1 | -1, along: number, out: number): Vec => {
  const s = libm.sin(LEAN);
  const c = libm.cos(LEAN);
  return [side * (along * s + out * c), along * c - out * s];
};

/** Every place the antibody binds, and the way out from it, unit by unit. */
export function sitesOf(
  b: Pick<AntibodyBuild, "class">,
  units: readonly Unit[] = unitsOf(b),
): { readonly at: Vec; readonly out: number }[] {
  return units.flatMap((u) =>
    ([1, -1] as const).map((side) => ({
      at: put(onArm(side, TIP, 0), u.at, u.turn),
      out: Math.PI / 2 - side * LEAN + u.turn,
    })),
  );
}

/** How far each antigen is from its place, 1 off and 0 held, in turn. */
export function offsetOf(bind: number, k: number, count: number): number {
  const each = 0.6;
  const from = count === 1 ? 0 : (k / (count - 1)) * (1 - each);
  return 1 - ramp(bind, from, from + each);
}

/** A domain, a rounded bean `long` along its chain. */
const DOMAIN = roundOutline(0.88, 1.22, 0.06, 28);
const CORE = roundOutline(0.5, 0.78, 0.06, 24);

/**
 * Its units where `at` puts them, `scale` drawing units to a nanometer,
 * for a drawing with many of one class about it.
 */
export interface Placed {
  readonly units: readonly Unit[];
  readonly scale: number;
}

export function drawAntibody(b: AntibodyBuild, at?: Placed): Drawing {
  const c = b.colors;
  const K = at?.scale ?? scaleOf(b);
  const to = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]): Vec => [x * K, y * K]);
  const units = at?.units ?? unitsOf(b);
  const heavy: Vec[][] = [];
  const heavyLines: Vec[][] = [];
  const light: Vec[][] = [];
  const lightLines: Vec[][] = [];
  const variable: Vec[][] = [];
  const loops: Vec[][] = [];
  const bonds: Vec[][] = [];
  const sugars: Vec[][] = [];
  for (const u of units) {
    const at = (p: Vec): Vec => put(p, u.at, u.turn);
    const all = (pts: readonly Vec[]): Vec[] => putAll(pts, u.at, u.turn);
    const stem = STEM[b.class];
    for (const side of [1, -1] as const) {
      const turn = -side * LEAN;
      const down = stem.map((y): Vec => [side * 0.98, y]);
      const ch1 = onArm(side, CONSTANT, -ASIDE);
      const vh = onArm(side, VARIABLE, -ASIDE);
      const cl = onArm(side, CONSTANT, ASIDE);
      const vl = onArm(side, VARIABLE, ASIDE);
      for (const p of [vh, ch1]) {
        heavy.push(all(putAll(DOMAIN, p, turn)));
      }
      for (const p of down) {
        heavy.push(all(putAll(DOMAIN, p, 0)));
      }
      for (const p of [vl, cl]) {
        light.push(all(putAll(DOMAIN, p, turn)));
      }
      for (const p of [vh, vl]) {
        variable.push(all(putAll(CORE, p, turn)));
      }
      const hinge: Vec[] =
        b.class === "IgG"
          ? [
              [side * 0.34, 0.35],
              [side * 0.34, -0.75],
            ]
          : [];
      heavyLines.push([vh, ch1, ...hinge, ...down].map(at));
      lightLines.push([vl, cl].map(at));
      // Three loops on the tip of each of the two make the site between them.
      for (const out of [-1, 1]) {
        for (const k of [-1, 0, 1]) {
          const base = out * ASIDE + k * 0.46;
          // They reach out farther to either side, a hollow between.
          const high = 0.3 + 0.24 * Math.abs(base);
          loops.push(
            Array.from({ length: 9 }, (_, i): Vec => {
              const a = (i / 8) * Math.PI;
              return at(
                onArm(
                  side,
                  TIP - 0.3 + high * libm.sin(a),
                  base - 0.19 * libm.cos(a),
                ),
              );
            }),
          );
        }
      }
      bonds.push(
        [
          onArm(side, CONSTANT - 0.95, -0.42),
          onArm(side, CONSTANT - 0.95, 0.42),
        ].map(at),
      );
      // A chain of sugars on each side of the stem, in the gap between.
      const y = stem[stem.length - 2]!;
      for (const [dx, dy] of [
        [0.3, 0.1],
        [0.22, -0.4],
        [0.34, -0.86],
      ] as const) {
        sugars.push(
          all(
            Array.from({ length: 6 }, (_, i): Vec =>
              spoke([side * dx, y + dy - 0.75], 0.22, (i / 6) * TAU),
            ),
          ),
        );
      }
    }
    const across = b.class === "IgG" ? [0.2, -0.45] : [-2.36];
    const half = b.class === "IgG" ? 0.34 : 0.7;
    bonds.push(...across.map((y) => [at([-half, y]), at([half, y])]));
  }
  const ties = jTies(b);
  bonds.push(
    ...neighborTies(b).map((t) => [t.from, t.to]),
    // Where the J chain's arms meet the tails.
    ...ties.map((t) => [mid(t.from, t.to, 0.72), mid(t.from, t.to, 1.06)]),
  );
  const pen = { cap: "round", join: "round" } as const;

  // ----- What it holds.
  const sites = sitesOf(b, units);
  const antigens =
    b.bind === undefined
      ? []
      : sites.map((s, k) => {
          const away = offsetOf(b.bind!, k, sites.length);
          // An IgM's come in from farther round, clear of the next unit's.
          const u = units[Math.floor(k / 2)]!;
          const way =
            b.class === "IgM" ? lerp(s.out, Math.PI / 2 + u.turn, 0.5) : s.out;
          const at = spoke(s.at, OFF * away, way);
          const turn =
            s.out - Math.PI / 2 + 0.7 * away * (k % 2 === 0 ? 1 : -1);
          return { at, turn };
        });
  const knob: Vec[] = [
    [-0.62, 1],
    [-0.5, 0.42],
    [-0.2, 0.16],
    [0.2, 0.16],
    [0.5, 0.42],
    [0.62, 1],
    [0.4, 1.5],
    [-0.4, 1.5],
  ];
  const body = roundOutline(ANTIGEN, ANTIGEN * 0.92, 0.16, 32).map(
    ([x, y]): Vec => [x, y + ANTIGEN + 0.55],
  );

  const els: Element[] = [
    ...part(
      "jChain",
      b.class === "IgM"
        ? [
            soft(
              [to(putAll(roundOutline(1.5, 1.2, 0.12, 24), J_CHAIN, 0))],
              c.jChain,
            ),
            strokes(
              ties.map((t) => to([t.from, t.to])),
              c.jChain,
              0.55 * K,
              pen,
            ),
          ]
        : [],
    ),
    group({ key: "heavyChains" }, [
      strokes(heavyLines.map(to), c.heavyChains, 0.42 * K, pen),
      soft(heavy.map(to), c.heavyChains),
    ]),
    group({ key: "lightChains" }, [
      strokes(lightLines.map(to), c.lightChains, 0.42 * K, pen),
      soft(light.map(to), c.lightChains),
    ]),
    ...part("variableRegions", [soft(variable.map(to), c.variableRegions)]),
    ...part("disulfideBonds", [
      strokes(bonds.map(to), c.disulfideBonds, 0.2 * K, pen),
    ]),
    ...part("sugars", [facets(sugars.map(to), c.sugars)]),
    ...part(
      "antigen",
      antigens.length === 0
        ? []
        : [
            soft(
              antigens.map((a) => to(putAll(body, a.at, a.turn))),
              c.antigen,
            ),
            soft(
              antigens.map((a) =>
                to(
                  putAll(
                    roundOutline(ANTIGEN * 0.55, ANTIGEN * 0.5, 0.16, 24).map(
                      ([x, y]): Vec => [x - 0.2, y + ANTIGEN + 0.8],
                    ),
                    a.at,
                    a.turn,
                  ),
                ),
              ),
              lighter(c.antigen, 0.05),
            ),
          ],
    ),
    ...part(
      "epitope",
      antigens.length === 0
        ? []
        : [
            soft(
              antigens.map((a) => to(putAll(knob, a.at, a.turn))),
              c.epitope,
            ),
          ],
    ),
    ...part("bindingSites", [
      strokes(loops.map(to), c.bindingSites, 0.15 * K, pen),
    ]),
  ];
  // The unit that stands upright: the only one, or an IgM's third.
  const top = Math.floor(units.length / 2);
  const [right, left] = sites.slice(2 * top);
  return {
    els,
    anchors: {
      site: to([right!.at])[0]!,
      site2: to([left!.at])[0]!,
      hinge: to([units[top]!.at])[0]!,
      stem: to([
        put([0, STEM[b.class].at(-1)! - 1.2], units[top]!.at, units[top]!.turn),
      ])[0]!,
    },
  };
}

/** The room it takes, the same however near what it binds is. */
export function roomOf(
  b: AntibodyBuild,
): readonly [number, number, number, number] {
  const K = scaleOf(b);
  if (b.class === "IgM") {
    const r =
      HUB + (b.bind === undefined ? 5.4 : 5.4 + 0.75 * (OFF + 2 * ANTIGEN + 1));
    return [-r * K, -r * K, r * K, r * K];
  }
  const far = b.bind === undefined ? 0 : 0.71 * (OFF + 2 * ANTIGEN + 0.9);
  const x = 5.85 + far;
  return [-x * K, (b.class === "IgE" ? -7.1 : -6) * K, x * K, (5.75 + far) * K];
}

/** Where what it binds is at a moment, for its tests. */
export const heldAt = (b: AntibodyBuild): number[] =>
  sitesOf(b).map((_, k) =>
    b.bind === undefined ? 1 : offsetOf(clamp(b.bind), k, sitesOf(b).length),
  );
