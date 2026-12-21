/**
 * A whale's skeleton, drawn inside its outline from the side: what
 * Cetacean's `bones` shows (notebooks/assets.md, "A whale's skeleton").
 *
 * The vertebrae are counted from a species' own count, each region's in
 * turn, and lie along the body's spine, so they bend as it swims. What
 * has no bone in it, the dorsal hump and the flukes, is outline alone.
 */

import type { Element } from "./draw.ts";
import { group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

const BONE = "#e6dcc6";
const SHADE = mix(BONE, "#3a2f26", 0.2);
const HOLLOW = mix(BONE, "#1d1714", 0.62);

/** A whale's count of its bones, where its form is drawn. */
export interface WhaleSkeleton {
  readonly thoracic: number;
  readonly lumbar: number;
  readonly caudal: number;
  /** Pairs of ribs. */
  readonly ribs: number;
  /** The bones hanging under the tail's vertebrae. */
  readonly chevrons: number;
}

/** A mammal's neck, a whale's among them. */
export const CERVICAL = 7;

/** Where each region of the backbone ends, along the body. */
const REGION = { neck: 0.305, chest: 0.338, loin: 0.55, tail: 0.7, end: 0.985 };

export interface BoneFrame {
  /** The page at `s` along the body, `h` half depths above its spine. */
  readonly at: (s: number, h: number) => Vec;
  /** The page at a place on the near flipper: along it, and across from its leading edge. */
  readonly flipper: (along: number, across: number) => Vec;
  /** The body's half depth on the page. */
  readonly R: number;
}

interface Vertebra {
  readonly key: string;
  readonly s: number;
  readonly half: number;
}

/** Every vertebra, by region, from the skull back. */
export function vertebraeOf(k: WhaleSkeleton): {
  readonly cervical: readonly Vertebra[];
  readonly thoracic: readonly Vertebra[];
  readonly lumbar: readonly Vertebra[];
  readonly caudal: readonly Vertebra[];
} {
  const run = (
    key: string,
    n: number,
    from: number,
    to: number,
    taper: number,
  ): Vertebra[] => {
    // Each shorter than the last by as much, to `taper` of the first.
    const w = Array.from({ length: n }, (_, i) =>
      lerp(1, taper, n === 1 ? 0 : i / (n - 1)),
    );
    const sum = w.reduce((a, x) => a + x, 0);
    let s = from;
    return w.map((x, i) => {
      const len = ((to - from) * x) / sum;
      s += len;
      return { key: `${key}${i + 1}`, s: s - len / 2, half: len / 2 };
    });
  };
  return {
    cervical: run("c", CERVICAL, REGION.neck, REGION.chest, 1),
    thoracic: run("t", k.thoracic, REGION.chest, REGION.loin, 1.25),
    lumbar: run("l", k.lumbar, REGION.loin, REGION.tail, 1.05),
    caudal: run("ca", k.caudal, REGION.tail, REGION.end, 0.3),
  };
}

/** How high the backbone runs in the body: nearer the back, coming to its middle at the tail. */
const heightAt = (s: number): number =>
  lerp(0.3, 0.02, smoothstep((s - 0.45) / 0.45));

/** Half a vertebra's depth, in the body's half depths. */
const thickAt = (s: number): number =>
  lerp(0.115, 0.035, smoothstep((s - 0.62) / 0.36));

const shape = (key: string, pts: Vec[], fill: string, round = true): Element =>
  round
    ? path(P.smooth(pts, true), { key, fill, stroke: null })
    : polygon(pts, { key, fill, stroke: null });

export function drawBones(k: WhaleSkeleton, f: BoneFrame): Element {
  const { at, R } = f;
  const v = vertebraeOf(k);
  const block = (x: Vertebra, spine: number, gap = 0.86): Element => {
    const c = heightAt(x.s);
    const t = thickAt(x.s);
    const h = x.half * gap;
    return group({ key: x.key }, [
      // The spine on its back, leaning toward the tail.
      ...(spine > 0
        ? [
            polygon(
              [
                at(x.s - 0.45 * h, c + 0.8 * t),
                at(x.s + 0.35 * h, c + t + spine),
                at(x.s + 1.1 * h, c + t + 0.94 * spine),
                at(x.s + 0.75 * h, c + 0.8 * t),
              ],
              { key: "spine", fill: SHADE, stroke: null },
            ),
          ]
        : []),
      polygon(
        [
          at(x.s - h, c + t),
          at(x.s - 0.4 * h, c + 0.86 * t),
          at(x.s + 0.4 * h, c + 0.86 * t),
          at(x.s + h, c + t),
          at(x.s + h, c - t),
          at(x.s + 0.4 * h, c - 0.86 * t),
          at(x.s - 0.4 * h, c - 0.86 * t),
          at(x.s - h, c - t),
        ],
        { key: "body", fill: BONE, stroke: null },
      ),
    ]);
  };
  const spineAt = (s: number): number =>
    0.36 * smoothstep((s - 0.31) / 0.12) * (1 - smoothstep((s - 0.68) / 0.2));
  // The first vertebra free, the other six joined into one block.
  const [atlas, ...fused] = v.cervical;
  const cervical = [
    block(atlas!, 0),
    group(
      { key: "fused" },
      fused.map((x) => block(x, 0, 1.02)),
    ),
  ];
  const ribs = v.thoracic.slice(0, k.ribs).map((x, i) => {
    const u = i / (k.ribs - 1);
    const c = heightAt(x.s);
    // The middle ones longest, each leaning back.
    const long = lerp(0.82, 0.6, u) + 0.34 * libm.sin(Math.PI * u);
    const back = 0.05 + 0.02 * u;
    return path(
      P.smooth([
        at(x.s, c - 0.02),
        at(x.s + 0.45 * back, c - 0.22 * long),
        at(x.s + 0.95 * back, c - 0.62 * long),
        at(x.s + 0.8 * back, c - long),
      ]),
      {
        key: `rib${i + 1}`,
        color: i % 2 === 0 ? BONE : SHADE,
        width: 0.085 * R,
        cap: "round",
        fill: null,
      },
    );
  });
  // Hanging between the tail's vertebrae, the first past the third.
  const chevrons = Array.from({ length: k.chevrons }, (_, i) => {
    const a = v.caudal[i + 2]!;
    const z = v.caudal[i + 3]!;
    const s = (a.s + z.s) / 2;
    const c = heightAt(s) - thickAt(s);
    const d = lerp(0.2, 0.06, i / k.chevrons);
    return polygon(
      [
        at(s - 0.4 * a.half, c - 0.01),
        at(s + 0.4 * a.half, c - 0.01),
        at(s + 0.5 * a.half, c - d),
        at(s - 0.1 * a.half, c - d),
      ],
      { key: `chevron${i + 1}`, fill: SHADE, stroke: null },
    );
  });
  return group({ key: "bones" }, [
    group({ key: "ribs" }, ribs),
    group({ key: "chevrons" }, chevrons),
    group({ key: "vertebrae" }, [
      group({ key: "cervical" }, cervical),
      group(
        { key: "thoracic" },
        v.thoracic.map((x) => block(x, spineAt(x.s))),
      ),
      group(
        { key: "lumbar" },
        v.lumbar.map((x) => block(x, spineAt(x.s))),
      ),
      group(
        { key: "caudal" },
        v.caudal.map((x) => block(x, spineAt(x.s))),
      ),
    ]),
    // Small, and joined to nothing.
    shape(
      "pelvis",
      [
        at(0.685, -0.36),
        at(0.705, -0.32),
        at(0.728, -0.33),
        at(0.73, -0.37),
        at(0.706, -0.38),
      ],
      BONE,
    ),
    drawSkull(f),
    drawArm(f),
  ]);
}

/** A sperm whale's skull: a long low snout, hollowed like a trough under its spermaceti organ, to a tall wall behind. */
function drawSkull({ at }: BoneFrame): Element {
  return group({ key: "skull" }, [
    shape(
      "cranium",
      [
        at(0.03, -0.34),
        at(0.09, -0.26),
        at(0.16, -0.18),
        at(0.21, -0.02),
        at(0.245, 0.34),
        at(0.265, 0.72),
        at(0.283, 0.78),
        at(0.298, 0.6),
        at(0.306, 0.32),
        at(0.303, 0.1),
        at(0.29, -0.14),
        at(0.27, -0.32),
        at(0.22, -0.38),
        at(0.12, -0.42),
        at(0.045, -0.42),
      ],
      BONE,
    ),
    shape(
      "orbit",
      [at(0.246, -0.18), at(0.262, -0.12), at(0.277, -0.18), at(0.262, -0.26)],
      HOLLOW,
    ),
  ]);
}

/** The arm in the flipper: a short upper arm, two forearm bones, the wrist and five fingers. */
function drawArm({ at, flipper: on, R }: BoneFrame): Element {
  const long = (
    key: string,
    a: readonly [number, number],
    z: readonly [number, number],
    w: number,
    fill: string,
  ): Element => {
    const [p, q] = [on(a[0], a[1]), on(z[0], z[1])];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const n: Vec = [(-(q[1] - p[1]) / d) * w, ((q[0] - p[0]) / d) * w];
    const mid = (t: number, k: number): Vec => [
      lerp(p[0], q[0], t) + n[0] * k,
      lerp(p[1], q[1], t) + n[1] * k,
    ];
    return shape(
      key,
      [
        mid(0, 1),
        mid(0.5, 0.72),
        mid(1, 1),
        mid(1, -1),
        mid(0.5, -0.72),
        mid(0, -1),
      ],
      fill,
      false,
    );
  };
  // Five fingers, the second and third with the most bones.
  const FINGERS = [
    { from: 0.12, to: 0.07, end: 0.66, n: 2 },
    { from: 0.21, to: 0.2, end: 0.92, n: 5 },
    { from: 0.31, to: 0.34, end: 0.9, n: 5 },
    { from: 0.41, to: 0.46, end: 0.82, n: 4 },
    { from: 0.5, to: 0.55, end: 0.7, n: 3 },
  ];
  const W = 0.05 * R;
  // The shoulder blade, a fan over the ribs, narrow where the arm joins.
  const scapula = shape(
    "scapula",
    [
      at(0.372, -0.5),
      at(0.347, -0.02),
      at(0.375, 0.1),
      at(0.41, 0.08),
      at(0.432, -0.06),
      at(0.392, -0.48),
    ],
    mix(BONE, SHADE, 0.5),
  );
  return group({ key: "arm" }, [
    scapula,
    long("humerus", [-0.14, 0.3], [0.14, 0.3], 1.7 * W, BONE),
    long("radius", [0.17, 0.2], [0.4, 0.19], 1.15 * W, BONE),
    long("ulna", [0.17, 0.41], [0.39, 0.43], 0.95 * W, SHADE),
    group(
      { key: "fingers" },
      FINGERS.map((g, j) =>
        group(
          { key: `finger${j + 1}` },
          Array.from({ length: g.n }, (_, i) => {
            const along = (t: number): readonly [number, number] => [
              lerp(0.46, g.end, t),
              lerp(g.from, g.to, t),
            ];
            return long(
              `bone${i + 1}`,
              along(i / g.n),
              along((i + 0.8) / g.n),
              lerp(0.62, 0.4, i / g.n) * W,
              BONE,
            );
          }),
        ),
      ),
    ),
  ]);
}
