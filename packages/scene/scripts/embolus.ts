/**
 * A clot from a deep vein of the leg to the lung (motion.ts;
 * notebooks/anatomy.md, "A clot from the leg to the lung"), six counts:
 * 1 a clot has grown in the thigh's deep vein; 2 part of it has broken
 * off and been carried up to the great vein; 3 it is in the heart's right
 * side; 4 it has lodged in the right lung's artery; 5 blood goes to the
 * left lung, and to the right as far as the clot; 6 a drug has dissolved
 * the clot, and blood goes to both.
 *
 * The vessels' ways are the middles of their own outlines. In the heart,
 * whose inside isn't drawn, it is drawn straight from the atrium's middle
 * to the ventricles' and out.
 */

import type { FigureMotion } from "../src/figure.ts";
import { courseOf, dots, middleOf, sends, straight } from "./dots.ts";
import { evenly, lengths, middle, smoothed } from "./midline.ts";
import type { Pt, Still } from "./motion.ts";
import { dist, ease, loopsOf } from "./motion.ts";

const COUNTS = 6;

// What notebooks/anatomy.md judges, in millimeters.
/** A piece of the clot, as wide as the vein, and how far apart they are. */
const CLOT = 6;
const LINK = 8;
/** How many pieces grow in the leg, and how many of them break off. */
const GROWN = 9;
const LOOSE = 4;
/** How far to the body's right of the ventricles' middle the right one is. */
const ASIDE = 15;
/** A dot of blood, how many go to each lung, and how far apart. */
const BLOOD = 3;
const PASSING = 9;

export function lungClot(still: Still): FigureMotion {
  const mm = 1 / still.fig.unit!;
  const loops = (key: string) =>
    loopsOf(still.draw({ parts: [key] }), key, "d");
  const outline = (key: string) =>
    loops(key).reduce((a, b) => (b.length > a.length ? b : a));
  const end = (loop: readonly Pt[], [x, y]: Pt): Pt =>
    loop.reduce((a, b) => (b[0] * x + b[1] * y > a[0] * x + a[1] * y ? b : a));
  const step = 3 * mm;
  /** Up a vein, from its foot to its top. */
  const upA = (key: string): Pt[] => {
    const loop = outline(key);
    return middle(loop, end(loop, [0, 1]), end(loop, [0, -1]));
  };
  const even = (pts: readonly Pt[]) => smoothed(evenly(pts, step), 6);
  const veins = [
    ...upA("popliteal_vein"),
    ...upA("femoral_vein"),
    ...upA("iliac_veins"),
    ...upA("inferior_vena_cava"),
  ];
  const atrium = middleOf(loops("right_atrium"));
  // The right ventricle is the front one, on the body's right.
  const [x, y] = middleOf(loops("ventricles"));
  const ventricle: Pt = [x - ASIDE * mm, y];
  const trunk = outline("pulmonary_trunk");
  const root = end(trunk, [0, 1]);
  const leaves = [...middle(trunk, root, end(trunk, [0, -1]))];
  /** Along a lung's artery, from the trunk down into the lung's foot. */
  const into = (key: string, side: 1 | -1): Pt[] => {
    const loop = outline(key);
    return middle(loop, end(loop, [-side, 0]), end(loop, [side, 1.4]));
  };
  const toRight = into("right_pulmonary_artery", -1);
  const heart = [
    ...straight(veins.at(-1)!, atrium, step),
    ...straight(atrium, ventricle, step),
    ...straight(ventricle, root, step),
  ];
  const line = even([...veins, ...heart, ...leaves, ...toRight]);
  const left = even([
    ventricle,
    ...leaves,
    ...into("left_pulmonary_artery", 1),
  ]);
  const right = even([ventricle, ...leaves, ...toRight]);

  /** How far along a line it comes nearest a place. */
  const beside = (pts: readonly Pt[], p: Pt): number => {
    const s = lengths(pts);
    return s[
      pts.reduce((k, q, i) => (dist(q, p) < dist(pts[k]!, p) ? i : k), 0)
    ]!;
  };
  const thigh = middle(
    outline("femoral_vein"),
    end(outline("femoral_vein"), [0, 1]),
    end(outline("femoral_vein"), [0, -1]),
  );
  const grew = beside(line, thigh[Math.floor(thigh.length * 0.35)]!);
  const cava = upA("inferior_vena_cava");
  const caught = lengths(line).at(-1)! - lengths(right).at(-1)! * 0.45;
  const stops = [
    beside(line, cava[Math.floor(cava.length * 0.45)]!),
    beside(line, ventricle),
    caught,
  ];
  const way = courseOf(line, CLOT * mm);
  const clot = Array.from({ length: GROWN }, (_, k) => {
    // The first piece is the highest; the highest break off.
    const seat = grew + ((GROWN - 1) / 2 - k) * LINK * mm;
    const loose = k < LOOSE;
    const back = k * LINK * mm;
    const place = line[Math.min(line.length - 1, Math.round(seat / step))]!;
    return {
      seat: place,
      lane: 0.5,
      used: loose ? caught - back : seat,
      where: (t: number): number => {
        if (t < 1) {
          // It grows from its middle up and down.
          const at = (0.7 * Math.abs(k - (GROWN - 1) / 2)) / GROWN;
          return t < at + 0.25 ? 21 * (ease(t, at, at + 0.25) - 1) : seat;
        }
        const last = loose ? caught - back : seat;
        const on = !loose
          ? seat
          : stops.reduce(
              (s, to, i) => s + (to - back - s) * ease(t, i + 1.1, i + 1.95),
              seat,
            );
        return on + (last + 21 - on) * ease(t, 5.05, 5.55);
      },
    };
  });
  const runs = (pts: readonly Pt[], key: string, held: boolean) => {
    const course = courseOf(pts, CLOT * mm);
    const stopped = lengths(pts).at(-1)! * 0.55 - (CLOT + LINK * LOOSE) * mm;
    const far = course.length - BLOOD * mm;
    return dots(
      { key, course, r: BLOOD * mm, counts: COUNTS },
      Array.from({ length: PASSING }, (_, k) => {
        const to = (all: number) => all - (all * k) / PASSING;
        const at = 4 + 0.02 * k;
        return {
          seat: ventricle,
          lane: k % 2 === 0 ? 0.2 : 0.8,
          where: (t: number): number =>
            t < at + 0.2
              ? 21 * (ease(t, at, at + 0.2) - 1)
              : to(held ? stopped : far) * ease(t, at + 0.2, 4.95) +
                (held ? (to(far) - to(stopped)) * ease(t, 5.4, 5.95) : 0),
        };
      }),
    );
  };
  return sends(still, "embolism", COUNTS, [
    runs(left, "blood_to_left_lung", false),
    runs(right, "blood_to_right_lung", true),
    dots(
      { key: "clot", course: way, r: CLOT * mm, counts: COUNTS, from: 0 },
      clot,
    ),
  ]);
}
