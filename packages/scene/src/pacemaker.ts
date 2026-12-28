/**
 * How a pacemaker works (notebooks/assets.md, "How a pacemaker works"): the
 * heart's own signal, the two ways it fails to arrive in time, the device in
 * the body at its true size, and the device listening, waiting and sending a
 * pulse only when no beat has come.
 *
 * `beats` is the one clock. Nothing is scheduled by hand but the heart's own
 * beats: `beatsOf` adds the device's by the rule it works by, and the trace,
 * the wait, the pulse in the wire and the squeeze all read that one list.
 */

import { lined } from "./cell-draw.ts";
import {
  TAU,
  add,
  closedAll,
  dist,
  dots,
  facets,
  hoops,
  ribbon,
  rings,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const PACEMAKER_VIEWS = [
  "own signal",
  "slow",
  "held up",
  "device",
  "pacemaker",
] as const;
export type PacemakerView = (typeof PACEMAKER_VIEWS)[number];
/** How far the clock runs, in the usual time between this heart's beats. */
export const LAST = 7.5;

export interface PacemakerBuild {
  readonly shows: PacemakerView;
  readonly beats: number;
  readonly outline?: string | undefined;
}

// ----- When --------------------------------------------------------------------------------------

/** How long the device waits for a beat: a fifth longer than this heart usually takes. */
export const WAIT = 1.2;
/** How long the heart's own signal takes from where it starts to the lower chambers. */
export const CROSSING = 0.26;
/** How long of that it takes to where it slows, between the chambers. */
const TO_JUNCTION = 0.1;

export interface Beat {
  /** When the lower chambers' signal comes. */
  readonly at: number;
  readonly by: "heart" | "device";
}
/**
 * The beats, given when the heart's own would come and the beat before the
 * first: the device waits from each beat, and sends a pulse only if the
 * whole wait goes by without one.
 */
export function beatsOf(
  own: readonly number[],
  before: number,
  wait: number,
  last: number,
): Beat[] {
  const out: Beat[] = [];
  let since = before;
  for (;;) {
    const next = own.find((t) => t > since);
    const heart = next !== undefined && next <= since + wait;
    const at = heart ? next : since + wait;
    if (at > last) {
      return out;
    }
    out.push({ at, by: heart ? "heart" : "device" });
    since = at;
  }
}
/** The beat before the clock starts. */
const BEFORE = -0.6;
/** When the heart's own beats come beside a pacemaker: for a while, none do. */
export const OWN = [0.4, 1.4, 2.4, 5.8, 6.8] as const;
const byHeart = (all: readonly number[]): Beat[] =>
  all.map((at) => ({ at, by: "heart" }));

interface Course {
  /** When the heart's own signal starts, at the top. */
  readonly starts: readonly number[];
  readonly beats: readonly Beat[];
}
const paced = beatsOf(OWN, BEFORE, WAIT, LAST);
const course = (
  beats: readonly Beat[],
  held: readonly number[] = [],
): Course => ({
  starts: [
    ...beats.filter((b) => b.by === "heart").map((b) => b.at - CROSSING),
    ...held,
  ].toSorted((a, b) => a - b),
  beats,
});
/** The signals held up on their way down. */
export const HELD = [3.4 - CROSSING, 4.4 - CROSSING] as const;
export const COURSES: Readonly<Record<PacemakerView, Course>> = {
  "own signal": course(byHeart([0.4, 1.4, 2.4, 3.4, 4.4, 5.4, 6.4])),
  slow: course(byHeart([0.4, 1.4, 2.4, 4.5, 6.6])),
  "held up": course(byHeart([0.4, 1.4, 2.4, 5.4, 6.4]), HELD),
  device: course(paced),
  pacemaker: course(paced),
};

/** Up over one stretch of time and down over another. */
const swell = (
  t: number,
  [a, b]: readonly [number, number],
  [c, d]: readonly [number, number],
): number => eased(t, a, b) - eased(t, c, d);
/** How long a pulse takes along the wire: far slower than in life. */
export const ALONG = 0.1;
/** When a beat is in the lower chambers: a pulse has the wire to go down first. */
export const reaches = ({ at, by }: Beat): number =>
  by === "device" ? at + ALONG : at;
/** How far the lower chambers are squeezed. */
export const squeezeAt = (shows: PacemakerView, t: number): number =>
  Math.max(
    0,
    ...COURSES[shows].beats.map((b) =>
      swell(t - reaches(b), [0.05, 0.22], [0.34, 0.54]),
    ),
  );
/** How far the upper chambers are. */
export const upperAt = (shows: PacemakerView, t: number): number =>
  Math.max(
    0,
    ...COURSES[shows].starts.map((s) =>
      swell(t - s, [0.03, 0.14], [0.22, 0.36]),
    ),
  );
/** How much of the wait is left, from 1 at a beat to 0. */
export function waitAt(t: number): number {
  const since = COURSES.pacemaker.beats.findLast((b) => b.at <= t)?.at;
  return clamp(1 - (t - (since ?? BEFORE)) / WAIT);
}

// ----- How it looks ------------------------------------------------------------------------------

const HUE = {
  muscle: "#d58f8c",
  chamber: "#f8e6e2",
  artery: "#e6b6b1",
  arteryToo: "#c3cbe0",
  vein: "#8fa3c8",
  route: "#a9772a",
  signal: "#f0ad1f",
  own: "#c58512",
  device: "#23899a",
  metal: "#c6ced6",
  metalEdge: "#8996a3",
  head: "#e9eef2",
  window: "#f7fafb",
  wire: "#4d5b68",
  crease: "#d0a78e",
  skin: "#e4c3ad",
  bone: "#f7efe0",
  boneEdge: "#c3ac8c",
  battery: "#a9c3a6",
  board: "#7fae9f",
  chip: "#41525e",
  lead: "#5f666d",
  line: "#8a8f94",
  ink: "#2b2b33",
} as const;

// ----- The heart, cut through its four chambers -------------------------------------------------------

const TIP = -2.95;
const OUTER: readonly Vec[] = [
  [-2.08, 0.15],
  [-2.16, -0.5],
  [-1.88, -1.3],
  [-1.22, -2.02],
  [-0.25, -2.6],
  [0.8, TIP],
  [1.45, -2.75],
  [2.02, -2.0],
  [2.36, -1.1],
  [2.42, -0.35],
  [2.16, 0.2],
  [1.2, 0.32],
  [0, 0.34],
  [-1.2, 0.32],
];
const RIGHT_LOWER: readonly Vec[] = [
  [-1.88, 0.12],
  [-1.94, -0.5],
  [-1.68, -1.2],
  [-1.08, -1.8],
  [-0.4, -2.18],
  [-0.02, -2.2],
  [-0.03, -1.75],
  [-0.24, -1.05],
  [-0.38, -0.45],
  [-0.42, 0.12],
];
const LEFT_LOWER: readonly Vec[] = [
  [0.3, 0.12],
  [0.33, -0.5],
  [0.5, -1.2],
  [0.74, -1.88],
  [1.04, -2.28],
  [1.32, -2.12],
  [1.62, -1.5],
  [1.8, -0.8],
  [1.84, -0.3],
  [1.74, 0.12],
];
const RIGHT_UPPER: readonly Vec[] = [
  [-1.88, 0.12],
  [-2.12, 0.6],
  [-2.08, 1.25],
  [-1.62, 1.7],
  [-1.02, 1.66],
  [-0.58, 1.2],
  [-0.42, 0.6],
  [-0.42, 0.12],
];
const LEFT_UPPER: readonly Vec[] = [
  [0.3, 0.12],
  [0.3, 0.6],
  [0.46, 1.14],
  [0.95, 1.46],
  [1.54, 1.36],
  [1.94, 0.92],
  [1.96, 0.42],
  [1.74, 0.12],
];
/** What the signal goes along: from where it starts to between the chambers, and down to both sides. */
export const START: Vec = [-1.98, 1.42];
export const BETWEEN: Vec = [-0.06, 0.24];
export const ACROSS: readonly Vec[] = through([
  START,
  [-1.45, 1.2],
  [-0.72, 0.78],
  BETWEEN,
]);
const FORK: Vec = [0.05, -0.8];
export const DOWN: readonly (readonly Vec[])[] = [
  through([
    BETWEEN,
    [-0.04, -0.3],
    FORK,
    [0.12, -1.6],
    [0.12, -2.2],
    [-0.28, -2.4],
    [-1.13, -1.92],
    [-1.76, -1.25],
  ]),
  through([
    BETWEEN,
    [-0.04, -0.3],
    FORK,
    [0.36, -1.6],
    [0.72, -2.32],
    [1.12, -2.6],
    [1.6, -2.1],
    [2.05, -1.1],
  ]),
];
/** The wire's tip, at the bottom of the right lower chamber. */
const END: Vec = [-0.2, -2.2];
/** The muscle a pulse spreads through from the wire's tip, by no route of its own. */
const SPREAD: readonly (readonly Vec[])[] = [
  through([
    [-0.2, -2.4],
    [-1.13, -1.92],
    [-1.76, -1.25],
    [-2.04, -0.5],
  ]),
  through([
    [-0.2, -2.4],
    [0.2, -2.2],
    [0.2, -1.5],
    [0.05, -0.7],
    [-0.04, 0],
  ]),
  through([
    [-0.2, -2.4],
    [0.5, -2.6],
    [1.18, -2.6],
    [1.75, -1.9],
    [2.08, -1.1],
    [2.14, -0.4],
  ]),
];

/** How the heart is, squeezed below by `s` and above by `u`. */
export interface Pose {
  readonly s: number;
  readonly u: number;
}
/** Down with the floor between the chambers, while the tip and the top hold still. */
const lowered = ([x, y]: Vec, s: number): Vec => [
  x,
  y -
    0.42 *
      s *
      (y < 0.15 ? clamp((y - TIP) / (0.15 - TIP)) : 1 - eased(y, 0.15, 1.25)),
];
const toward = (x: number, about: number, by: number): number =>
  x + (about - x) * by;
/** The dividing wall is this far across at each height. */
const wallAt = (y: number): number => lerp(-0.05, 0.3, clamp((0.1 - y) / 2.4));
const lowerAt = (p: Vec, pose: Pose): Vec =>
  lowered(
    [
      toward(
        p[0],
        wallAt(p[1]) + (p[0] < wallAt(p[1]) ? -0.62 : 0.72),
        0.36 * pose.s * eased(-p[1], -0.12, 1.5),
      ),
      p[1],
    ],
    pose.s,
  );
export const outerAt = (p: Vec, pose: Pose): Vec =>
  lowered(
    [toward(p[0], 0.2, 0.09 * pose.s * eased(-p[1], -0.12, 1.5)), p[1]],
    pose.s,
  );
const upperOf =
  (c: Vec) =>
  (p: Vec, pose: Pose): Vec => {
    const by = 0.17 * pose.u * eased(p[1], 0.2, 0.9);
    return lowered([toward(p[0], c[0], by), toward(p[1], c[1], by)], pose.s);
  };
export const rightUpperAt = upperOf([-1.25, 0.85]);
export const leftUpperAt = upperOf([1.1, 0.75]);

/** Where the heart is drawn, and how large. */
export interface Place {
  readonly at: Vec;
  readonly size: number;
}
export const placed =
  ({ at, size }: Place) =>
  (l: readonly Vec[]): Vec[] =>
    l.map(([x, y]): Vec => [at[0] + x * size, at[1] + y * size]);

/** How thick an upper chamber's wall is. */
const WALL = 0.16;
/** A closed loop's points moved out by `by`; the loops here run clockwise. */
const grown = (l: readonly Vec[], by: number): Vec[] =>
  l.map((p, i) => {
    const a = l.at(i - 1)!;
    const b = l[(i + 1) % l.length]!;
    const d = dist(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / d) * by, p[1] + ((b[0] - a[0]) / d) * by];
  });
const VEIN_X = -1.5;
/** A vein's walls, or its inside. */
const tube = (l: readonly Vec[], color: string, width: number): Element =>
  path(strokesOf(l), {
    key: "body",
    fill: null,
    stroke: color,
    width,
    cap: "butt",
    join: "round",
  });
/** The heart, its great arteries behind it. */
export function heart(
  place: Place,
  pose: Pose,
  top: number,
  vein?: readonly Vec[],
): Element[] {
  const on = placed(place);
  const k = place.size;
  const chambers = (
    [
      [RIGHT_UPPER, rightUpperAt],
      [LEFT_UPPER, leftUpperAt],
    ] as const
  ).map(([l, f]) => on(through(l, 12, true).map((p) => f(p, pose))));
  const lower = [RIGHT_LOWER, LEFT_LOWER].map((l) =>
    on(through(l, 12, true).map((p) => lowerAt(p, pose))),
  );
  const dividing = on(
    (
      [
        [-0.5, 0.05],
        [-0.5, 1],
        [0.4, 1],
        [0.4, 0.05],
      ] as const
    ).map((p) => lowered([p[0], p[1]], pose.s)),
  );
  return [
    group({ key: "arteries" }, [
      facets(
        [
          on([
            [0.62, 0.4],
            [0.62, top],
            [1.22, top],
            [1.22, 0.4],
          ]),
        ],
        HUE.arteryToo,
        { key: "toLungs" },
      ),
      facets(
        [
          on([
            [-0.42, 0.4],
            [-0.42, top + 0.12],
            [0.3, top + 0.12],
            [0.3, 0.4],
          ]),
        ],
        HUE.artery,
        { key: "toBody" },
      ),
    ]),
    ...(vein === undefined
      ? []
      : [group({ key: "vein" }, [tube(vein, HUE.vein, 0.42)])]),
    group({ key: "upperChambers" }, [
      facets([dividing], HUE.muscle, { key: "between" }),
      facets(
        chambers.map((l) => grown(l, WALL * k)),
        HUE.muscle,
        { key: "body" },
      ),
    ]),
    group({ key: "lowerChambers" }, [
      facets(
        [on(through(OUTER, 14, true).map((p) => outerAt(p, pose)))],
        HUE.muscle,
        { key: "body" },
      ),
    ]),
    // The upper chambers open into the lower ones here: the valves are left out.
    group({ key: "insides" }, [
      facets([...chambers, ...lower], HUE.chamber, { key: "chambers" }),
      facets(
        (
          [
            [-1.92, -0.41],
            [0.3, 1.79],
          ] as const
        ).map(([a, b]) =>
          on(
            (
              [
                [a, 0.34],
                [b, 0.34],
                [b, -0.16],
                [a, -0.16],
              ] as const
            ).map((p) => lowered([p[0], p[1]], pose.s)),
          ),
        ),
        HUE.chamber,
        { key: "ways" },
      ),
    ]),
    // Over the wall it opens through, so that the vein runs into the chamber.
    ...(vein === undefined
      ? []
      : [group({ key: "veinInside" }, [tube(vein, HUE.chamber, 0.42 * 0.66)])]),
  ];
}

/** The heart's own signal, on its way at `t`. */
function signal(
  place: Place,
  pose: Pose,
  shows: PacemakerView,
  t: number,
): Element[] {
  const on = placed(place);
  const k = place.size;
  const across = on(ACROSS.map((p) => rightUpperAt(p, pose)));
  const down = DOWN.map((l) => on(l.map((p) => outerAt(p, pose))));
  const started = COURSES[shows].starts.findLast((s) => s <= t);
  const since = started === undefined ? 9 : t - started;
  const stuck = shows === "held up" && HELD.some((h) => h === started);
  const over = clamp(since / TO_JUNCTION);
  // Slower between the chambers, then down both sides.
  const below = stuck ? 0 : clamp((since - 0.17) / 0.19);
  const left = 1 - eased(since, stuck ? 0.5 : 0.4, stuck ? 0.8 : 0.62);
  const lit = left > 0.02;
  const start = across[0]!;
  const between = across.at(-1)!;
  const glow = lit ? left : 0;
  return [
    group({ key: "route" }, [
      strokes([across, ...down], HUE.route, 0.05 * k, { key: "line" }),
      ...(lit
        ? [
            group({ key: "signal", opacity: Math.round(left * 1000) / 1000 }, [
              strokes(
                [
                  stretch(across, 0, Math.max(0.02, over)),
                  ...(below > 0 ? down.map((l) => stretch(l, 0, below)) : []),
                ],
                HUE.signal,
                0.13 * k,
                { key: "lit" },
              ),
            ]),
          ]
        : []),
    ]),
    group({ key: "junction" }, [
      dots(
        [[...between, 0.12 * k]],
        over >= 1 && glow > 0 ? HUE.signal : HUE.route,
        {
          key: "body",
        },
      ),
      hoops([[...between, 0.12 * k]], HUE.route, 0.04 * k, { key: "edge" }),
    ]),
    group({ key: "sinusNode" }, [
      dots([[...start, 0.16 * k]], glow > 0 ? HUE.signal : HUE.route, {
        key: "body",
      }),
      hoops([[...start, 0.16 * k]], HUE.route, 0.04 * k, { key: "edge" }),
    ]),
  ];
}

// ----- The device ----------------------------------------------------------------------------------

/** Its size, in centimeters. */
export const CASE_CM = { wide: 5, tall: 4 } as const;
/** The case's outline about its middle, its connector along the top, by its width. */
const CASE: readonly Vec[] = through(
  [
    [-0.42, 0.2],
    [-0.5, 0],
    [-0.46, -0.22],
    [-0.28, -0.38],
    [0, -0.4],
    [0.28, -0.38],
    [0.46, -0.22],
    [0.5, 0],
    [0.42, 0.2],
  ],
  14,
);
const HEADER: readonly Vec[] = [
  [-0.42, 0.18],
  [-0.4, 0.34],
  [-0.32, 0.4],
  [0.3, 0.4],
  [0.4, 0.33],
  [0.42, 0.18],
];
/** Where the wire goes in, by the case's width. */
const PORT: Vec = [-0.38, 0.29];

const device = (
  at: Vec,
  wide: number,
  inside: Element[],
  key = "case",
): Element => {
  const on = placed({ at, size: wide });
  return group({ key }, [
    facets([on(CASE)], HUE.metal, { key: "body" }),
    facets([on(HEADER)], HUE.head, { key: "connector" }),
    path(closedAll([on([...CASE, ...HEADER.toReversed().slice(1, -1)])]), {
      key: "edge",
      fill: null,
      stroke: HUE.metalEdge,
      width: 0.022 * wide,
      join: "round",
    }),
    ...inside,
  ]);
};
/** A ring that empties as the wait goes by. */
function timer(c: Vec, r: number, left: number): Element {
  const n = Math.max(2, Math.ceil(48 * left));
  const arc = Array.from({ length: n + 1 }, (_, i) =>
    spoke(c, r, Math.PI / 2 + (TAU * left * i) / n),
  );
  return group({ key: "timer" }, [
    dots([[...c, r * 1.32]], HUE.window, { key: "window" }),
    hoops([[...c, r]], "#cfdadd", r * 0.34, { key: "empty" }),
    ...(left > 0.004
      ? [
          path(strokesOf(arc), {
            key: "left",
            fill: null,
            stroke: HUE.device,
            width: r * 0.34,
            join: "round",
          }),
        ]
      : []),
  ]);
}
/** An open line, its corners kept. */
const strokesOf = (l: readonly Vec[]): P.Path => P.polyline(l);

/** The vein from under the collarbone to the heart, and the wire in it. */
const wireIn = (place: Place, pose: Pose, lead: readonly Vec[]): Vec[] => {
  const on = placed(place);
  return through(
    [
      ...lead,
      ...on([[VEIN_X, 2.05]]),
      ...on([rightUpperAt([-1.52, 1.35], pose)]),
      ...on([rightUpperAt([-1.4, 0.55], pose)]),
      ...on([lowerAt([-1.18, -0.35], pose)]),
      ...on([lowerAt([-0.82, -1.25], pose)]),
      ...on([lowerAt([-0.42, -1.85], pose)]),
      ...on([lowerAt(END, pose)]),
    ],
    8,
  );
};
function wire(line: readonly Vec[], k: number, t: number): Element[] {
  const beat = COURSES.pacemaker.beats.findLast((b) => b.at <= t);
  const u = beat === undefined ? 2 : (t - beat.at) / ALONG;
  const end = line.at(-1)!;
  const by = beat?.by;
  const spot =
    u <= 1 ? stretch(line, 0, by === "heart" ? 1 - u : u).at(-1)! : undefined;
  return [
    group({ key: "wire" }, [
      strokes([line], "#ffffff", 0.13 * k, { key: "halo", opacity: 0.55 }),
      strokes([line], HUE.wire, 0.075 * k, { key: "line" }),
      // The heart's own beat, heard, comes up the wire; a pulse goes down it.
      ...(spot === undefined
        ? []
        : [
            group({ key: by === "heart" ? "heard" : "sent" }, [
              dots(
                [[...spot, 0.2 * k]],
                by === "heart" ? HUE.signal : HUE.device,
                { key: "body" },
              ),
              hoops([[...spot, 0.2 * k]], "#ffffff", 0.05 * k, { key: "edge" }),
            ]),
          ]),
    ]),
    group({ key: "tip" }, [
      dots([[...end, 0.1 * k]], HUE.wire, { key: "body" }),
    ]),
  ];
}
/** A pulse spreading through the muscle from the wire's tip. */
function spread(place: Place, pose: Pose, t: number): Element[] {
  const beat = COURSES.pacemaker.beats.findLast((b) => b.at <= t);
  const u = beat?.by === "device" ? t - reaches(beat) : -1;
  const left = 1 - eased(u, 0.34, 0.56);
  if (u <= 0 || left <= 0.02) {
    return [];
  }
  const on = placed(place);
  return [
    group({ key: "spread", opacity: Math.round(left * 850) / 1000 }, [
      strokes(
        SPREAD.map((l) =>
          stretch(on(l.map((p) => outerAt(p, pose))), 0, clamp(u / 0.26)),
        ),
        HUE.signal,
        0.2 * place.size,
        { key: "body" },
      ),
    ]),
  ];
}

// ----- The trace and the wait ------------------------------------------------------------------------

interface Chart {
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  readonly tall: number;
}
const CHARTS = {
  alone: { x0: -0.55, x1: 7.3, y: -0.75, tall: 1.75 },
  paced: { x0: 0.45, x1: 7.35, y: 0.25, tall: 1.4 },
} as const satisfies Record<string, Chart>;
/** The wait's own chart: full at the top, run out at the bottom. */
const LEFT = { full: -0.8, out: -2.15 } as const;
const chartOf = (shows: PacemakerView): Chart =>
  shows === "pacemaker" ? CHARTS.paced : CHARTS.alone;
const xOf = (c: Chart, t: number): number => lerp(c.x0, c.x1, t / LAST);

/** The trace's height, from 0 to 1, at `t`. */
export function traceAt(shows: PacemakerView, t: number): number {
  const { starts, beats } = COURSES[shows];
  const bump = (d: number, w: number): number =>
    d <= 0 || d >= w ? 0 : eased(Math.min(d, w - d), 0, w / 2);
  const low = starts.map((s) => 0.17 * bump(t - s, 0.17));
  const tall = beats.map((b) => {
    const d = t - reaches(b);
    // A pulse's beat spreads through the muscle more slowly, so it is wider.
    return b.by === "heart"
      ? bump(d + 0.05, 0.1) - 0.14 * bump(d - 0.05, 0.08)
      : 0.8 * bump(d, 0.26);
  });
  return [...low, ...tall].reduce((a, b) => a + b, 0);
}
function trace(c: Chart, shows: PacemakerView, t: number): Element[] {
  const n = Math.max(1, Math.round(t / 0.0125));
  const line = Array.from({ length: n + 1 }, (_, i): Vec => {
    const at = (t * i) / n;
    return [xOf(c, at), c.y + c.tall * traceAt(shows, at)];
  });
  return [
    group({ key: "trace" }, [
      strokes(
        [
          [
            [c.x0, c.y],
            [c.x1, c.y],
          ],
        ],
        HUE.line,
        0.025,
        { key: "ground", opacity: 0.6 },
      ),
      path(strokesOf(line), {
        key: "line",
        fill: null,
        stroke: HUE.own,
        width: 0.07,
        cap: "round",
        join: "round",
      }),
      dots([[...line.at(-1)!, 0.12]], HUE.own, { key: "now" }),
    ]),
    word("time", "time", [c.x1, c.y - 0.58], 0.3, "right"),
  ];
}
function waits(c: Chart, t: number): Element[] {
  const at = (u: number): number => lerp(LEFT.out, LEFT.full, u);
  const marks = [
    { at: 0, left: waitAt(0) },
    ...paced.filter((b) => b.at <= t).map((b) => ({ at: b.at, left: 1 })),
  ];
  const teeth = marks.map(({ at: from, left }, i): Vec[] => {
    const to = marks[i + 1]?.at ?? t;
    const down = clamp(left - (to - from) / WAIT);
    return [
      [xOf(c, from), LEFT.out],
      [xOf(c, from), at(left)],
      [xOf(c, to), at(down)],
      [xOf(c, to), LEFT.out],
    ];
  });
  const sent = paced.filter((b) => b.by === "device" && b.at <= t);
  return [
    group({ key: "wait" }, [
      strokes(
        [
          [
            [c.x0, LEFT.out],
            [c.x1, LEFT.out],
          ],
        ],
        HUE.line,
        0.025,
        { key: "ground", opacity: 0.6 },
      ),
      facets(teeth, HUE.device, { key: "body", opacity: 0.3 }),
      path(
        teeth.flatMap((l) => strokesOf(l.slice(0, 3))),
        {
          key: "line",
          fill: null,
          stroke: HUE.device,
          width: 0.05,
          cap: "round",
          join: "round",
        },
      ),
      dots([[xOf(c, t), at(waitAt(t)), 0.12]], HUE.device, { key: "now" }),
    ]),
    ...(sent.length === 0
      ? []
      : [
          group({ key: "pulses" }, [
            strokes(
              sent.map((b): Vec[] => [
                [xOf(c, b.at), LEFT.out],
                [xOf(c, b.at), c.y - 0.3],
              ]),
              HUE.device,
              0.035,
              { key: "link", dash: [0.09, 0.1] },
            ),
            facets(
              sent.map((b) =>
                box(
                  xOf(c, b.at) - 0.04,
                  c.y - 0.2,
                  xOf(c, b.at) + 0.04,
                  c.y + c.tall,
                ),
              ),
              HUE.device,
              { key: "body" },
            ),
          ]),
        ]),
  ];
}

// ----- The body, to scale ------------------------------------------------------------------------------

/** Units to a centimeter beside the body, and close up. */
export const TO_SCALE = { body: 0.2, close: 0.8 } as const;
/** How long a collarbone is, in centimeters. */
export const COLLARBONE_CM = 14.6;
const cm = TO_SCALE.body;
/** The notch between the collarbones. */
export const NOTCH: Vec = [-3.65, 1.15];
const flip = ([x, y]: Vec): Vec => [-x, y];
const mirrored = (half: readonly Vec[]): Vec[] => [
  ...half,
  ...half.toReversed().map(flip),
];
const inBody = (l: readonly Vec[]): Vec[] => placed({ at: NOTCH, size: cm })(l);
/**
 * The chest, framed from the base of the neck down, in centimeters from
 * the notch between the collarbones: the shoulder's line, then the
 * frame's edge.
 */
const SHOULDER: readonly Vec[] = [
  [5.7, 6.6],
  [7, 5],
  [11.5, 3.3],
  [16.6, 2],
  [19.5, 0],
];
const FRAME: readonly Vec[] = [0, 0.25, 0.5, 0.75, 1].map((u) =>
  spoke([18.3, -16.8], 1.2, (-u * TAU) / 4),
);
/** Where the arm meets the chest. */
const ARMPIT: readonly Vec[] = [
  [15.6, -6.6],
  [16.5, -9],
  [16.7, -12.5],
  [16.45, -17.6],
];
/** The left collarbone, on the picture's right. */
const BONE: readonly Vec[] = [
  [2.5, 0.2],
  [5.4, 0.7],
  [9, 0.35],
  [12.5, 0.55],
  [15.5, 0.72],
];
const HEART_CM: Vec = [1.6, -10.8];
const HEART_SIZE = 2.05;
const CASE_AT: Vec = [9.6, -4.9];

const CLOSE: Place = {
  at: [3.3, -0.75],
  size: CASE_CM.wide * TO_SCALE.close,
};

function body(t: number): Element[] {
  const place: Place = {
    at: inBody([HEART_CM])[0]!,
    size: HEART_SIZE * cm,
  };
  const pose = poseAt("device", t);
  const wide = CASE_CM.wide * cm;
  const at = inBody([CASE_AT])[0]!;
  const port = portOf(at, wide);
  const vein = through(
    inBody([
      [15.4, -1.3],
      [10.5, -0.7],
      [5.5, -0.9],
      [1.5, -2.2],
      [-1, -3.5],
      [HEART_CM[0] + VEIN_X * HEART_SIZE, -5.6],
      [HEART_CM[0] + VEIN_X * HEART_SIZE, HEART_CM[1] + 1.4 * HEART_SIZE],
    ]),
    6,
  );
  const line = wireIn(place, pose, [
    port,
    ...inBody([
      [6.3, -2.2],
      [6.2, -0.95],
      [3.6, -1.25],
      [1.3, -2.25],
      [-0.9, -3.45],
    ]),
  ]);
  const { at: close, size: big } = CLOSE;
  const on = placed(CLOSE);
  const bone = [BONE, BONE.map(flip)].map((l) =>
    inBody(ribbon(through(l, 6), (u) => 0.55 + 0.25 * Math.abs(2 * u - 1))),
  );
  const farPort = on([PORT])[0]!;
  return [
    group({ key: "person" }, [
      facets(
        [inBody(mirrored([...through(SHOULDER, 14), ...FRAME]))],
        HUE.skin,
        { key: "body" },
      ),
      strokes(
        [ARMPIT, ARMPIT.map(flip)].map((l) => through(inBody(l), 8)),
        HUE.crease,
        0.06,
        { key: "arms" },
      ),
    ]),
    group({ key: "vein" }, [tube(vein, HUE.vein, 0.27)]),
    group({ key: "heart" }, heart(place, pose, 2)),
    group({ key: "veinInside" }, [tube(vein, HUE.chamber, 0.18)]),
    group({ key: "wire" }, [strokes([line], HUE.wire, 0.06, { key: "line" })]),
    // The vein goes behind it.
    group({ key: "collarbone" }, [
      facets(bone, HUE.bone, { key: "body" }),
      rings(bone, HUE.boneEdge, 0.025, { key: "edge" }),
    ]),
    group({ key: "tip" }, [
      dots([[...line.at(-1)!, 0.07]], HUE.wire, { key: "body" }),
    ]),
    device(at, wide, []),
    group({ key: "closer" }, [
      strokes(
        [
          [
            add(at, [0.46 * wide, 0.36 * wide]),
            add(close, [-0.5 * big, 0.06 * big]),
          ],
          [
            add(at, [0.3 * wide, -0.4 * wide]),
            add(close, [-0.4 * big, -0.33 * big]),
          ],
        ],
        HUE.line,
        0.03,
        { key: "lines", opacity: 0.7 },
      ),
    ]),
    group({ key: "wireOut" }, [
      strokes(
        [
          through([
            farPort,
            add(farPort, [-0.42, 0.06]),
            add(farPort, [-0.72, 0.5]),
            add(farPort, [-0.3, 1.0]),
          ]),
        ],
        HUE.wire,
        0.15,
        { key: "line" },
      ),
    ]),
    group({ key: "closeUp" }, [
      device(
        close,
        big,
        [
          group({ key: "battery" }, [
            facets(
              [
                on([
                  [-0.4, 0.12],
                  [-0.43, -0.02],
                  [-0.38, -0.2],
                  [-0.24, -0.31],
                  [-0.02, -0.34],
                  [-0.02, 0.12],
                ]),
              ],
              HUE.battery,
              { key: "body" },
            ),
            word(
              "said",
              "battery",
              on([[-0.21, -0.12]])[0]!,
              0.36,
              "center",
              HUE.ink,
            ),
          ]),
          group({ key: "circuit" }, [
            facets(
              [
                on([
                  [0.04, 0.12],
                  [0.04, -0.34],
                  [0.24, -0.31],
                  [0.38, -0.2],
                  [0.43, -0.02],
                  [0.4, 0.12],
                ]),
              ],
              HUE.board,
              { key: "body" },
            ),
            facets(
              [
                [0.09, 0.0, 0.08],
                [0.21, 0.02, 0.06],
                [0.31, 0.01, 0.06],
                [0.1, -0.27, 0.06],
                [0.2, -0.26, 0.07],
              ].map(([x, y, w]) =>
                on([
                  [x!, y!],
                  [x! + w!, y!],
                  [x! + w!, y! + 0.06],
                  [x!, y! + 0.06],
                ]),
              ),
              HUE.chip,
              { key: "chips" },
            ),
            word(
              "said",
              "circuit",
              on([[0.225, -0.12]])[0]!,
              0.36,
              "center",
              HUE.ink,
            ),
          ]),
        ],
        "enlarged",
      ),
    ]),
    group({ key: "size" }, [
      strokes(
        [
          on([
            [-0.5, -0.47],
            [0.5, -0.47],
          ]),
          on([
            [-0.5, -0.45],
            [-0.5, -0.49],
          ]),
          on([
            [0.5, -0.45],
            [0.5, -0.49],
          ]),
          on([
            [0.57, 0.4],
            [0.57, -0.4],
          ]),
          on([
            [0.55, 0.4],
            [0.59, 0.4],
          ]),
          on([
            [0.55, -0.4],
            [0.59, -0.4],
          ]),
        ],
        HUE.line,
        0.03,
        { key: "lines" },
      ),
      word("wide", "about 5 cm (2 inches)", on([[0, -0.56]])[0]!, 0.32),
      word("tall", "about 4 cm", on([[0.6, 0.03]])[0]!, 0.32, "left"),
      word("tallToo", "(1.5 inches)", on([[0.6, -0.07]])[0]!, 0.32, "left"),
    ]),
    word(
      "wireSaid",
      "the wire, to the heart",
      add(farPort, [-0.12, 0.96]),
      0.32,
      "left",
    ),
  ];
}

// ----- The words -------------------------------------------------------------------------------------

const SAID: Readonly<Record<PacemakerView, readonly [string, string]>> = {
  "own signal": [
    "The heart's own signal",
    "It starts at the top, and a beat follows each one.",
  ],
  slow: ["The signal comes too slowly", "Between two signals, no beat."],
  "held up": [
    "The signal is held up on its way",
    "It starts on time, but some never reach the lower chambers.",
  ],
  device: ["A pacemaker", "Under the skin, one wire to the heart"],
  pacemaker: [
    "A pacemaker listens first",
    "A beat in time: it does nothing. None: it sends a small pulse.",
  ],
};
const said = (shows: PacemakerView): Element[] => {
  const [one, two] = SAID[shows];
  const x = shows === "device" ? 0.75 : -7.45;
  return [
    word("title", one, [x, 3.85], 0.44, "left"),
    word("titleToo", two, [x, 3.35], 0.34, "left"),
  ];
};
/** What is written on a chart, once it has happened. */
function noted(c: Chart, shows: PacemakerView, t: number): Element[] {
  const y = c.y + c.tall + 0.3;
  const at = (
    key: string,
    words: string,
    when: number,
    from: number,
    fill: string,
    up = y,
  ) =>
    t < from
      ? []
      : [word(key, words, [xOf(c, when), up], 0.32, "center", fill)];
  if (shows === "own signal") {
    return [
      ...at("top", "signal starts", 1.4, 1.2, HUE.own, c.y - 0.66),
      ...at("low", "lower chambers beat", 3.4, 3.45, HUE.own),
    ];
  }
  if (shows === "slow") {
    return at("late", "the next one is late", 3.45, 3.3, HUE.line, c.y - 0.66);
  }
  if (shows === "held up") {
    return at(
      "missed",
      "signals, but no beat",
      3.75,
      // Once the first of them has brought none.
      HELD[0] + CROSSING + 0.1,
      HUE.line,
      c.y - 0.66,
    );
  }
  return [
    ...at("ownBeats", "own beats", 1.4, 0.4, HUE.own),
    ...at("sent", "pulses", 4.2, 3.6, HUE.device),
    ...at("ownAgain", "own beats", 6.4, 5.8, HUE.own),
    word(
      "waitSaid",
      "the wait runs down, and starts again at each beat",
      [(c.x0 + c.x1) / 2, LEFT.out - 0.45],
      0.32,
    ),
  ];
}

// ----- The drawing -------------------------------------------------------------------------------------

const PLACE: Place = { at: [-4.75, -0.35], size: 0.94 };
const DEVICE: { readonly at: Vec; readonly wide: number } = {
  at: [-0.95, 1.95],
  wide: 1.75,
};
const LEAD: readonly Vec[] = [
  [-2.45, 2.62],
  [-3.6, 2.5],
  [-5.0, 2.45],
  [-5.85, 2.2],
];

/** Where something on the heart is said to be, on a line from it. */
const pointed = (
  key: string,
  from: Vec,
  to: Vec,
  rows: readonly string[],
  at: Vec,
): Element =>
  group({ key }, [
    strokes([[from, to]], "#ffffff", 0.09, { key: "halo", opacity: 0.55 }),
    strokes([[from, to]], HUE.lead, 0.04, { key: "line" }),
    ...rows.map((w, i) =>
      word(`row${i}`, w, [at[0], at[1] - 0.36 * i], 0.32, "left"),
    ),
  ]);

const poseAt = (shows: PacemakerView, t: number): Pose => ({
  s: squeezeAt(shows, t),
  u: upperAt(shows, t),
});
const portOf = (at: Vec, wide: number): Vec =>
  add(at, [PORT[0] * wide, PORT[1] * wide]);

function heartView(shows: PacemakerView, t: number): Element[] {
  const pose = poseAt(shows, t);
  const on = placed(PLACE);
  const wired = shows === "pacemaker";
  const x = on([[VEIN_X, 0]])[0]![0];
  const vein = wired
    ? through([[-2.2, 2.6], ...LEAD, [x, 1.8], ...on([[VEIN_X, 1.35]])], 6)
    : [[x, 2.25] as Vec, ...on([[VEIN_X, 1.35]])];
  const c = chartOf(shows);
  const port = portOf(DEVICE.at, DEVICE.wide);
  const line = wireIn(PLACE, pose, [port, ...LEAD]);
  return [
    ...heart(PLACE, pose, 2.2, vein),
    ...(wired ? spread(PLACE, pose, t) : []),
    ...signal(PLACE, pose, shows, t),
    ...(wired
      ? [
          ...wire(line, PLACE.size, t),
          device(DEVICE.at, DEVICE.wide, [
            timer(add(DEVICE.at, [0, -0.1 * DEVICE.wide]), 0.31, waitAt(t)),
          ]),
          word("caseSaid", "pacemaker", add(DEVICE.at, [0, -1.12]), 0.32),
        ]
      : []),
    ...(shows === "held up"
      ? // From when the first signal stops there.
        t < HELD[0] + TO_JUNCTION
        ? []
        : [
            pointed(
              "heldHere",
              add(on([rightUpperAt(BETWEEN, pose)])[0]!, [0.17, 0]),
              [-2.3, -0.13],
              ["held up", "here"],
              [-2.2, -0.08],
            ),
          ]
      : wired
        ? []
        : [
            pointed(
              "startsHere",
              add(on([rightUpperAt(START, pose)])[0]!, [-0.12, 0.17]),
              [-7.05, 1.62],
              ["starts", "here"],
              [-7.5, 2.12],
            ),
          ]),
    ...(wired ? waits(c, t) : []),
    ...trace(c, shows, t),
    ...noted(c, shows, t),
  ];
}

export const drawPacemaker = (b: PacemakerBuild): Element[] => [
  group(
    { key: "pacemaker", trueColor: true, scaleWidth: true },
    lined(
      [
        ...(b.shows === "device" ? body(b.beats) : heartView(b.shows, b.beats)),
        ...said(b.shows),
      ],
      b.outline,
      [
        "person",
        "vein",
        "heart",
        "arteries",
        "upperChambers",
        "lowerChambers",
        "case",
        "closeUp",
      ],
      ["body"],
    ),
  ),
];
export const PACEMAKER_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.38, 7.6, 4.25,
];
/** Where a label for each part ends. */
export function pacemakerAnchors({
  shows,
  beats,
}: PacemakerBuild): Record<string, Vec> {
  if (shows === "device") {
    const at = inBody([CASE_AT])[0]!;
    const on = placed(CLOSE);
    const mini: Place = { at: inBody([HEART_CM])[0]!, size: HEART_SIZE * cm };
    const pose = poseAt(shows, beats);
    return {
      person: inBody([[-15, -14]])[0]!,
      collarbone: inBody([[13, 0.6]])[0]!,
      vein: add(inBody([[13, -0.95]])[0]!, [0, 0.112]),
      heart: placed(mini)([outerAt([2.12, -0.5], pose)])[0]!,
      case: add(at, [0, -0.2]),
      tip: placed(mini)([lowerAt(END, pose)])[0]!,
      closeUp: on([[0, 0.3]])[0]!,
      battery: on([[-0.21, 0.05]])[0]!,
      circuit: on([[0.225, -0.18]])[0]!,
      wireOut: add(on([PORT])[0]!, [-0.42, 0.06]),
    };
  }
  const on = placed(PLACE);
  const pose = poseAt(shows, beats);
  const wired = shows === "pacemaker";
  const c = chartOf(shows);
  return {
    sinusNode: on([rightUpperAt(START, pose)])[0]!,
    junction: on([rightUpperAt(BETWEEN, pose)])[0]!,
    route: on([rightUpperAt(ACROSS[8]!, pose)])[0]!,
    upperChambers: on([leftUpperAt([2.03, 0.85], pose)])[0]!,
    lowerChambers: on([outerAt([2.12, -0.5], pose)])[0]!,
    arteries: on([[-0.06, 1.95]])[0]!,
    vein: wired
      ? [LEAD[1]![0], LEAD[1]![1] + 0.175]
      : on([[VEIN_X - 0.19, 2.1]])[0]!,
    trace: [c.x0 + 0.05, c.y],
    ...(wired
      ? {
          case: add(DEVICE.at, [0, 0.29 * DEVICE.wide]),
          wire: [-1.95, 2.545] as Vec,
          tip: on([lowerAt(END, pose)])[0]!,
          wait: [c.x0, lerp(LEFT.out, LEFT.full, 0.25)] as Vec,
          ...(beats >= FIRST_PULSE
            ? {
                pulses: [xOf(c, FIRST_PULSE), c.y + c.tall - 0.05] as Vec,
              }
            : {}),
        }
      : {}),
  };
}
const FIRST_PULSE = paced.find((b) => b.by === "device")!.at;
const DEVICE_ONLY = [
  "person",
  "collarbone",
  "heart",
  "closeUp",
  "battery",
  "circuit",
  "wireOut",
];
const HEART_ONLY = [
  "sinusNode",
  "junction",
  "route",
  "upperChambers",
  "lowerChambers",
  "arteries",
  "trace",
];
/** Each part that isn't in every picture, and what it is drawn with. */
const DRAWN: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    DEVICE_ONLY.map((k) => [k, 'is drawn with "shows": "device"']),
  ),
  ...Object.fromEntries(
    HEART_ONLY.map((k) => [
      k,
      'is drawn with "shows": "own signal", "slow", "held up" or "pacemaker"',
    ]),
  ),
  case: 'is drawn with "shows": "device" or "pacemaker"',
  wire: 'is drawn with "shows": "device" or "pacemaker"',
  tip: 'is drawn with "shows": "device" or "pacemaker"',
  wait: 'is drawn with "shows": "pacemaker"',
  pulses: `is drawn with "shows": "pacemaker" from "beats" ${FIRST_PULSE}`,
};
const props = z.object({
  asset: z.string().optional(),
  shows: z.enum(PACEMAKER_VIEWS).default("pacemaker"),
  beats: z.number().default(5),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): PacemakerBuild {
  if (p.beats < 0 || p.beats > LAST) {
    throw new RenderError(
      `"beats" goes from 0 to ${LAST}, not ${p.beats}`,
      "beats",
    );
  }
  return {
    shows: p.shows,
    beats: p.beats,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Pacemaker = component({
  describe:
    "How a pacemaker works: the heart's own signal, the signal slow or held up, the device in the body to scale, and it listening, waiting, and sending a pulse only when no beat has come.",
  props,
  presets: "asset",
  render: (p: Props) => drawPacemaker(buildOf(p)),
  anchors: (p: Props) => pacemakerAnchors(buildOf(p)),
  bounds: () => PACEMAKER_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawPacemaker({ ...p, outline: undefined }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
