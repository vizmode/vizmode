/**
 * A lung's outline where a plane cuts the chest from side to side
 * (laid.ts). BodyParts3D has the airways and the vessels in a lung and no
 * lung, but a lung is the shape of what bounds it: it lies on the ribs,
 * the diaphragm and the heart, with only its two thin linings between.
 */

import type { PartSpec } from "../anatomy.ts";
import type { V } from "../course.ts";
import type { Body } from "./landmarks.ts";

/** The ribs, from the top. */
export const RIBS = [
  ...["first", "second", "third", "fourth", "fifth", "sixth"],
  ...["seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"],
];
/** Those the plane that cuts the chest crosses. */
const CUT = RIBS.slice(0, 10);

/** The linings, and the film between them, drawn as wide as a line shows (mm). */
const LINED = 1.5;
/** Where the diaphragm comes this near the ribs, a lung at rest stops (mm). */
const RECESS = 14;

/**
 * One side's lung at the plane y = `at`: up its ribs from where the
 * diaphragm leaves them, over the top under the first rib, down beside
 * the windpipe and the heart, and back along the diaphragm.
 */
export function lung(body: Body, at: number): NonNullable<PartSpec["sleeve"]> {
  const out = body.way("lateral")[0];
  // How far out from the middle, and how high.
  type P = readonly [number, number];
  const ribs = CUT.map((n): P => {
    const [x, , z] = body.edge(`{side} ${n} rib`, "y", at, "medial");
    return [x * out - LINED, z];
  });
  const wallAt = (z: number) => {
    const i = Math.max(
      1,
      ribs.findIndex(([, h]) => h < z),
    );
    const [a, b] = [ribs[i - 1]!, ribs[i]!];
    return a[0] + ((b[0] - a[0]) * (a[1] - z)) / (a[1] - b[1]);
  };
  // The diaphragm's upper face, as the plane cuts it.
  const cut = body
    .section("diaphragm", "y", at)
    .map(([a, b]) =>
      [a, b]
        .map((p): P => [p[0] * out, p[2] + LINED])
        .sort((p, q) => p[0] - q[0]),
    );
  const domeAt = (x: number) =>
    Math.max(
      ...cut
        .filter(([a, b]) => a![0] <= x && b![0] > x)
        .map(([a, b]) => {
          const t = (x - a![0]) / (b![0] - a![0]);
          return a![1] + (b![1] - a![1]) * t;
        }),
    );
  const widest = body.edge("diaphragm", "y", at, "lateral")[0] * out;
  const base: P[] = [];
  for (let x = 6; x < widest - 1; x += 4) {
    const z = domeAt(x);
    // The great vein and the gullet pass through it near the middle.
    if (!Number.isFinite(z)) {
      continue;
    }
    if (wallAt(z) - x < RECESS) {
      break;
    }
    base.push([x, z]);
  }
  const foot = base.at(-1)![1];
  const side = ribs.filter(([, z]) => z > foot + 12).toReversed();
  const top = ribs[0]!;
  const outline: P[] = [
    ...base,
    [wallAt(foot - 4) - 1, foot - 4],
    ...side,
    // The top, which rises a little past the first rib, in the neck.
    [top[0] - 9, top[1] + 9],
    [top[0] - 22, top[1] + 8],
    [19, top[1] - 12],
    [15, top[1] - 45],
    [15, (top[1] + base[0]![1]) / 2],
  ];
  const round = rounded(outline, 3);
  const mid: P = [
    (Math.min(...round.map(([x]) => x)) + Math.max(...round.map(([x]) => x))) /
      2,
    base[Math.floor(base.length / 2)]![1] * 0.55 + top[1] * 0.45,
  ];
  const ring = (share: number) =>
    round.map(([x, z]): V => [
      (mid[0] + (x - mid[0]) * share) * out,
      at,
      mid[1] + (z - mid[1]) * share,
    ]);
  return {
    rings: [ring(1), ring(0.5), ring(0.01)],
    after: [
      "https://teachmeanatomy.info/thorax/organs/pleurae/",
      "https://www.kenhub.com/en/library/anatomy/the-pleural-cavity",
    ],
  };
}

/** A closed outline with its corners cut, `times` over (Chaikin). */
function rounded<P extends readonly [number, number]>(
  loop: readonly P[],
  times: number,
): readonly (readonly [number, number])[] {
  let pts: readonly (readonly [number, number])[] = loop;
  for (let k = 0; k < times; k++) {
    pts = pts.flatMap((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      const on = (t: number) =>
        [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] as const;
      return [on(0.25), on(0.75)];
    });
  }
  return pts;
}
