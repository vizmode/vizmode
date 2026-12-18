/**
 * A four-legged body hung from a branch by its claws, its back down
 * (quadruped.ts, `feet: "hooks"` and `hang`): a sloth's. It is the
 * standing one turned over, for that is how it walks: the same limbs in
 * the same order, under the branch and not over the ground. Only the
 * head is not, for its neck turns until it looks the right way up
 * (notebooks/assets.md, "Five mammals").
 *
 * Everything here is in the standing figure's frame, the branch where
 * the ground would be, and turned over at the end.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { bent } from "./quadruped-coat.ts";

/** How thick the branch is. */
export const BRANCH = 0.17;
const BARK = "#8a6a4c";
const LEAF = "#5f9a52";
const CLAW = "#cdbb95";

/** A point of the standing figure, hung. */
export const hung = (v: Vec): Vec => [v[0], -v[1]];

/** A point of the standing figure's head, hung: turned over twice. */
export const hungHead = (v: Vec, headY: number): Vec => [
  v[0],
  v[1] - 2 * headY,
];

/** The three claws of a foot, at `at`, over the near side of the branch. */
export function hooks(at: Vec, scale: number, shaded: boolean): Element {
  const color = shaded ? toned(CLAW, -0.1) : CLAW;
  return group(
    { key: "claws" },
    [-0.062, 0.008, 0.078].map((x, i) =>
      path(
        P.smooth(
          ribbon(
            bent(
              [at[0] + x * scale, at[1] + 0.02],
              [at[0] + (x + 0.035) * scale, at[1] - 0.12],
              [at[0] + (x + 0.012) * scale, at[1] - 0.065 - BRANCH],
              10,
            ),
            [0.052 * scale, 0.05 * scale, 0.036 * scale],
          ),
          true,
        ),
        { key: `claw${i}`, fill: color, stroke: null },
      ),
    ),
  );
}

/** The ends of a far foot's claws, come over the branch toward you. */
function hookEnds(key: string, at: Vec, scale: number, lift: number): Element {
  const top = at[1] - 0.065 - BRANCH;
  const held = 1 - lift;
  return group(
    { key, opacity: held },
    [-0.05, 0.02, 0.09].map((x, i) =>
      path(
        P.smooth(
          ribbon(
            bent(
              [at[0] + x * scale, top - 0.004],
              [at[0] + (x + 0.02) * scale, top + 0.03],
              [at[0] + (x - 0.005) * scale, top + 0.1],
              8,
            ),
            [0.044 * scale, 0.04 * scale, 0.008 * scale],
          ),
          true,
        ),
        { key: `end${i}`, fill: toned(CLAW, -0.04), stroke: null },
      ),
    ),
  );
}

/** The branch it hangs from, from `x0` to `x1`, its edge at `y`. */
function branch(x0: number, x1: number, y: number): Element {
  const bark = tonesOf(BARK);
  const n = 22;
  const edge = (side: 1 | -1): Vec[] =>
    Array.from({ length: n + 1 }, (_, i): Vec => {
      const t = i / n;
      const x = lerp(x0, x1, t);
      const thick = lerp(0.56, 0.46, t) * BRANCH;
      const knot = 0.007 * libm.sin(9 * t + side) + 0.005 * libm.sin(23 * t);
      return [x, y - BRANCH / 2 + side * (thick + knot)];
    });
  const twig = (key: string, x: number, dir: 1 | -1, long: number): Element => {
    const root: Vec = [x, y - BRANCH * 0.8];
    const end: Vec = [x + dir * 0.6 * long, y - BRANCH - 0.7 * long];
    const leaf = (k: string, at: Vec, turnBy: number, size: number): Element =>
      path(
        P.smooth(
          [
            [0, 0],
            [0.34 * size, 0.17 * size],
            [0.75 * size, 0.13 * size],
            [size, 0],
            [0.75 * size, -0.13 * size],
            [0.34 * size, -0.17 * size],
          ],
          true,
        ),
        { key: k, at, rotate: turnBy, fill: LEAF, stroke: null },
      );
    return group({ key }, [
      path(
        P.smooth(
          ribbon(
            bent(root, [x + dir * 0.1 * long, end[1] + 0.2 * long], end),
            [0.05, 0.035, 0.02],
          ),
          true,
        ),
        { key: "stalk", fill: bark.shade, stroke: null },
      ),
      leaf("leaf0", end, dir === 1 ? -35 : 215, 0.34),
      leaf("leaf1", end, dir === 1 ? -95 : 275, 0.3),
      leaf(
        "leaf2",
        [lerp(root[0], end[0], 0.6), lerp(root[1], end[1], 0.7)],
        dir === 1 ? 15 : 165,
        0.28,
      ),
    ]);
  };
  return group({ key: "branch" }, [
    twig("twig0", lerp(x0, x1, 0.06), -1, 0.3),
    twig("twig1", lerp(x0, x1, 0.95), 1, 0.34),
    path(P.smooth([...edge(1), ...edge(-1).reverse()], true), {
      key: "bark",
      fill: bark.base,
      stroke: null,
    }),
    path(
      P.smooth(
        [
          ...edge(1).map((v): Vec => [v[0], v[1] - 0.004]),
          ...edge(1)
            .map((v): Vec => [v[0], v[1] - 0.05])
            .reverse(),
        ],
        true,
      ),
      { key: "under", fill: bark.shade, stroke: null },
    ),
    ellipse(0.02, 0.5 * BRANCH, {
      key: "cut",
      at: [x0, y - BRANCH / 2],
      fill: toned(BARK, 0.14),
      stroke: null,
    }),
  ]);
}

export interface Hanging {
  /** What drawModeled drew, back to front, and what of it is the head. */
  readonly drawn: readonly Element[];
  readonly head: ReadonlySet<Element>;
  /** The edge of the branch its feet are on, and the head's middle. */
  readonly ground: number;
  readonly headY: number;
  /** Each far foot, and how far it is off the branch, 0 to 1. */
  readonly far: readonly {
    readonly key: string;
    readonly at: Vec;
    readonly lift: number;
  }[];
  /** How far its feet spread, at most. */
  readonly span: readonly [number, number];
  readonly foot: number;
}

const FAR = new Set(["legFrontFar", "legBackFar", "legsFar"]);

/** The animal hung from its branch. */
export function drawHung(h: Hanging): Element[] {
  const keyOf = (e: Element): string => ("key" in e ? (e.key ?? "") : "");
  const far = h.drawn.filter((e) => FAR.has(keyOf(e)));
  const near = h.drawn.filter((e) =>
    ["legBack", "legFront"].includes(keyOf(e)),
  );
  const headed = h.drawn.filter((e) => h.head.has(e));
  const rest = h.drawn.filter(
    (e) => !far.includes(e) && !near.includes(e) && !headed.includes(e),
  );
  return [
    group({ key: "hung", scale: [1, -1] as Vec }, [
      ...far,
      branch(h.span[0], h.span[1], h.ground),
      ...h.far.map((f) =>
        hookEnds(`${f.key}Ends`, f.at, h.foot, clamp(f.lift * 4)),
      ),
      ...rest,
      ...near,
      group(
        { key: "level", at: [0, 2 * h.headY] as Vec, scale: [1, -1] as Vec },
        headed,
      ),
    ]),
  ];
}
