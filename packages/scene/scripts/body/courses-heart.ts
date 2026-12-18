/**
 * The course of the heart's conduction system (scripts/body/laid.ts),
 * through landmarks found on the meshes (landmarks.ts): its two nodes,
 * and the bundle that carries each beat down the wall between the
 * ventricles and out to their muscle.
 */

import type { Course, CourseRun, Landmark, V } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { mark, mid } from "./landmarks.ts";

const far = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const AFTER = [
  "https://teachmeanatomy.info/thorax/organs/heart/conducting-system/",
  "https://my.clevelandclinic.org/health/body/21648-heart-conduction-system",
  "https://www.vhlab.umn.edu/atlas/conduction-system-tutorial/overview-of-cardiac-conduction.shtml",
];

const RIGHT = "cavity of right ventricle";
const LEFT = "cavity of left ventricle";

/** The heart's conduction system, each part by its key. */
export function conduction(heart: Body): Record<string, Course> {
  // The heart has no side: the body's left is what this one calls lateral.
  const left = "lateral";
  const right = "medial";
  /** In the wall between the ventricles, this share of the way to the left one. */
  const wall = (y: number, z: number, share: number): V =>
    mid(
      heart.face(RIGHT, [0, y, z], left),
      heart.face(LEFT, [0, y, z], right),
      share,
    );
  const of = (...runs: CourseRun[]): Course => ({ after: AFTER, runs });

  // Along the outer side of where the great vein opens into the atrium.
  const opening = heart.solid("superior vena cava").lo[2];
  const ridge = (down: number, is: string): Landmark => {
    const z = opening - down;
    return mark(
      heart,
      is,
      mid(
        heart.edge("wall of right atrium", "z", z, right),
        heart.edge("cavity of right atrium", "z", z, right),
      ),
    );
  };

  const sinus = heart.solid("coronary sinus").lo;
  const leaf = heart.solid("septal leaflet of tricuspid valve").lo;
  const floor = (by: number, is: string) =>
    mark(heart, is, [
      heart.face(
        "cavity of right atrium",
        [0, sinus[1] + by, leaf[2] + 2],
        left,
      )[0],
      sinus[1] + by,
      leaf[2] + 2 + by * -0.3,
    ]);
  const node = floor(
    -2,
    "in the floor of the right atrium, between the coronary sinus's opening and the tricuspid valve's septal leaflet",
  );
  const top = heart.solid("septal leaflet of tricuspid valve").hi[2];
  const crest = mark(
    heart,
    "on the crest of the wall between the ventricles, where it divides",
    wall(-129, top - 7, 0.5),
  );
  const leaves = mark(
    heart,
    "through the fibrous wall between the atria and the ventricles",
    mid(node.at, crest.at, 0.4),
  );

  const down = (y: number, z: number, share: number, is: string) =>
    mark(heart, is, wall(y, z, share));
  const rightSide = "down the right side of the wall between the ventricles";
  const leftSide = "down the left side of the wall between the ventricles";
  const muscle = heart.solid("anterior papillary muscle of right ventricle");
  const foot = mark(
    heart,
    "to the foot of the right ventricle's front papillary muscle",
    [
      (muscle.lo[0] + muscle.hi[0]) / 2,
      (muscle.lo[1] + muscle.hi[1]) / 2 - 4,
      muscle.lo[2] + 5,
    ],
  );
  const splits = down(-143, 1211, 0.85, `${leftSide}, where it divides`);
  const front = down(-155, 1196, 0.85, "its front branch, toward the tip");
  const back = down(-128, 1199, 0.85, "its back branch, toward the tip");

  const under = (
    chamber: string,
    way: typeof left | typeof right,
    y: number,
    z: number,
  ) =>
    mark(
      heart,
      `up the outer wall of the ${chamber === LEFT ? "left" : "right"} ventricle, under its lining`,
      heart.off(heart.face(chamber, [0, y, z], way), { [way]: 1 }),
    );
  /** A chamber's tip: what of it lies farthest from the crest. */
  const tip = (chamber: string) =>
    mark(
      heart,
      `round the tip of the ${chamber === LEFT ? "left" : "right"} ventricle, under its lining`,
      heart
        .solid(chamber)
        .tris.flat()
        .reduce((m, p) => (far(p, crest.at) > far(m, crest.at) ? p : m)),
    );
  const ends = { width: 1.6, end: 1 };
  return {
    sinoatrial_node: of({
      through: [
        ridge(
          1,
          "where the superior vena cava enters the right atrium, at its outer side",
        ),
        ridge(8, "down the ridge inside the right atrium's outer wall"),
        ridge(15, "its tail, on the same ridge"),
      ],
      width: 4.5,
      end: 2.5,
    }),
    atrioventricular_node: of({
      through: [
        floor(3, "beside the opening of the coronary sinus"),
        node,
        leaves,
      ],
      width: 4.5,
      end: 3,
    }),
    atrioventricular_bundle: of({ through: [leaves, crest], width: 3 }),
    right_bundle_branch: of({
      through: [
        crest,
        down(-137, 1215, 0.15, rightSide),
        down(-147, 1202, 0.15, rightSide),
        foot,
      ],
      width: 2,
      end: 1.6,
    }),
    left_bundle_branch: of(
      {
        through: [crest, down(-134, 1219, 0.85, leftSide), splits],
        width: 2.6,
      },
      { through: [splits, front], width: 1.8, end: 1.6 },
      { through: [splits, back], width: 1.8, end: 1.6 },
    ),
    purkinje_fibers: of(
      {
        through: [
          foot,
          under(RIGHT, right, -150, 1197),
          under(RIGHT, right, -145, 1209),
          under(RIGHT, right, -142, 1220),
        ],
        ...ends,
      },
      {
        through: [
          front,
          tip(LEFT),
          under(LEFT, left, -145, 1201),
          under(LEFT, left, -135, 1212),
          under(LEFT, left, -128, 1222),
        ],
        ...ends,
      },
      {
        through: [
          back,
          mark(
            heart,
            "across the floor of the left ventricle, under its lining",
            heart.off(heart.face(LEFT, [48, -122, 0], "below"), { below: 1 }),
          ),
          under(LEFT, left, -116, 1198),
          under(LEFT, left, -110, 1212),
        ],
        ...ends,
      },
    ),
  };
}
