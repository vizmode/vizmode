/**
 * HermitCrab: a hermit crab in a snail's shell, from the side
 * (notebooks/assets.md, "A hermit crab changes shells"). Its front is a
 * crab's: a carapace, eyes on stalks, four antennae, a pair of claws,
 * the right one larger, and two pairs of walking legs. Its abdomen is
 * soft, with no plates on it, and coils to the right into the shell. Its
 * last two pairs of legs are small and hold the shell from inside, so
 * they are not drawn.
 *
 * - `withdraw` draws it into its shell, 0 out to 1 in, its large claw
 *   across the opening.
 * - `change` moves it into a larger shell, 0 to 1: it feels the empty
 *   shell's opening with its claws, comes out of its own, its soft
 *   abdomen bare, turns, and backs into the new one.
 *
 * The shell is a snail's own, drawn by the rule it grew by (shell.ts),
 * so it coils the way a whelk's does whichever way the crab faces.
 *
 * x is along it, its claws to the right facing right; y is up, the
 * ground at 0.
 */

import { toned } from "./anatomy.ts";
import { lined, part, unnamed } from "./cell-draw.ts";
import {
  DEG,
  add,
  darker,
  dots,
  lighter,
  mid,
  ramp,
  ribbon,
  soft,
  strokes,
} from "./cell-geom.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Carried } from "./gastropod.ts";
import {
  apertureCenter,
  coilEls,
  coilLowest,
  coilSeen,
  toWorld,
} from "./gastropod.ts";
import type { Vec } from "./geometry.ts";
import { lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { turning } from "./posing.ts";
import type { CoilPaint, CoilShape, Look } from "./shell.ts";
import { coilOf } from "./shell.ts";
import { drawnKeys } from "./unseen.ts";

import type { V3 } from "./tube.ts";
import { cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";

const PALETTE = {
  body: "#a4583c",
  claws: "#b5643f",
  legs: "#bd7150",
  abdomen: "#e3b79a",
  eyes: "#1e1a18",
  shell: "#b09868",
} as const;
export type HermitColors = Readonly<Record<keyof typeof PALETTE, string>>;

export interface HermitBuild {
  readonly withdraw: number;
  readonly change?: number;
  readonly facing: "right" | "left";
  readonly colors: HermitColors;
  readonly outline?: string;
  readonly squash: number;
}

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Record<string, Vec>;
  readonly pts: Vec[];
}

// ----- What is judged --------------------------------------------------------------
//
// Its sources give its parts, which claw is larger, its color, its size,
// the shells it lives in, that it blocks the opening with its claws, and
// how it changes shells. Its limbs' shapes, how it carries the shell and
// the timings are judged, and the notebook says so.

/** The shell it lives in, the common whelk's as the library measures it (rigs/specs/common_whelk.json). */
const WHELK: CoilShape = {
  whorls: 7.5,
  shape: 1.74,
  aperture: 0.497,
  spire: 53,
  expansion: null,
  canal: 0.1,
  umbilicus: 0,
  oblique: 10,
  ribs: 12,
  cords: 30,
  coil: "right",
};
/** The shell's length: its own, one it has outgrown, and the larger one it moves into. */
export const SHELLS = { own: 1, old: 0.84, next: 1.14 } as const;
/** How the shell is carried: its apex raised, turned a little to the viewer, and its opening rolled toward them, degrees. */
const CARRY = { lift: 25, toward: 30, roll: 60 } as const;
/** How far its body moves back into the shell. */
const BACK = 0.34;
/** How far apart the two shells' openings are as it changes. */
const APART = 1.16;

const times = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k];
const rot = ([x, y]: Vec, deg: number): Vec => {
  const c = libm.cos(deg * DEG);
  const s = libm.sin(deg * DEG);
  return [x * c - y * s, x * s + y * c];
};

// ----- The shell --------------------------------------------------------------------

const LOOK: Look = { r: [1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] };

/** A whelk's shell in its color, its lip and its inside pale. */
const paintOf = (shell: string): CoilPaint => ({
  shell,
  shade: toned(shell, -0.1, 0.01),
  light: toned(shell, 0.07, -0.006),
  groove: toned(shell, -0.2),
  bands: [],
  band: shell,
  broken: false,
  line: toned(shell, -0.24),
  lip: "#f2eee6",
  rim: 0.012,
  inside: "#dccfb9",
  callus: "#e2d8c6",
});

interface Shell {
  readonly els: Element[];
  /** Its opening, on the page, and the opening's middle. */
  readonly opening: Vec[];
  readonly mouth: Vec;
  /** Which way the opening runs, down from a crab looking ahead out of it, degrees. */
  readonly slope: number;
  readonly middle: Vec;
  readonly pts: Vec[];
}

/** A whelk's shell on the ground, `long` from its apex to its base, its opening's middle at `x`, its apex behind a crab facing `way`. */
function shellAt(c: HermitColors, x: number, long: number, way: 1 | -1): Shell {
  const co = coilOf(WHELK);
  const [lift, toward, roll] = [
    CARRY.lift * DEG,
    CARRY.toward * DEG,
    CARRY.roll * DEG,
  ];
  const az: V3 = norm3([
    -way * libm.cos(lift) * libm.cos(toward),
    -libm.sin(toward) * libm.cos(lift),
    libm.sin(lift),
  ]);
  const d0: V3 = [0, -libm.sin(roll), -libm.cos(roll)];
  const ay = scale3(norm3(sub3(d0, scale3(az, dot3(d0, az)))), -1);
  const ax = cross3(ay, az);
  const scale = long / co.height;
  const still: Carried = { co, ax, ay, az, apex: [0, 0, 0], scale };
  const at = toWorld(still, apertureCenter(co));
  const low = coilLowest(co, [ax[2], ay[2], az[2]]) * scale;
  const carried: Carried = { ...still, apex: [x - at[0], 0, -low] };
  const paint = paintOf(c.shell);
  const seen = coilSeen(paint, LOOK, carried);
  const pts: Vec[] = [];
  const els = coilEls(paint, seen, pts);
  const m = toWorld(carried, apertureCenter(co));
  const w = toWorld(carried, [0, 0, -co.height * 0.45]);
  const opening = seen.d.opening.map(seen.at);
  // From its middle to the end the canal is at, the farthest ahead.
  const end = opening.reduce((a, p) => (way * p[0] > way * a[0] ? p : a));
  return {
    els,
    opening,
    mouth: [m[0], m[2]],
    slope: libm.atan2(end[1] - m[2], way * (end[0] - m[0])) / DEG,
    middle: [w[0], w[2]],
    pts,
  };
}

/**
 * What shows of a crab in a shell: all that is ahead of the opening's
 * back edge, and drawn in by `shut`, only what is in the opening.
 */
function window(s: Shell, way: 1 | -1, shut: number): Vec[] {
  const [mx, my] = s.mouth;
  const far = 6 * (1 - shut);
  return s.opening.map(([x, y]): Vec => {
    const ahead = way * (x - mx) > 0 ? 1 : 0;
    return [x + way * ahead * far, y + (y > my ? far : -far) * ahead];
  });
}

// ----- The crab ---------------------------------------------------------------------

interface Pose {
  /** Where its shell's opening is, or would be, against its body. */
  readonly at: Vec;
  /** Which way it faces, squashed as it turns. */
  readonly way: number;
  readonly withdraw: number;
  /** Its claws held out ahead. */
  readonly reach: number;
  /** Which way its shell's opening runs, degrees. */
  readonly slope: number;
  /** How far its abdomen curls under, out of a shell. */
  readonly curl: number;
  /** What of it shows, where a shell hides the rest. */
  readonly window: Vec[] | null;
}

/** A claw along x from its wrist at 0 to its tips at 1: the hand with its fixed finger, and the finger that moves. */
const HAND: readonly Vec[] = [
  [-0.02, 0.06],
  [0.08, 0.2],
  [0.3, 0.27],
  [0.52, 0.23],
  [0.6, 0.06],
  [0.78, -0.04],
  [0.99, -0.07],
  [0.94, -0.15],
  [0.7, -0.24],
  [0.36, -0.28],
  [0.1, -0.21],
  [-0.02, -0.07],
];
const FINGER: readonly Vec[] = [
  [0.46, 0.14],
  [0.52, 0.26],
  [0.7, 0.25],
  [0.9, 0.12],
  [1.0, -0.03],
  [0.86, 0.05],
  [0.66, 0.08],
];
/** Bumps on a claw, as `[x, y]` along it. */
const BUMPS: readonly Vec[] = [
  [0.12, 0.08],
  [0.14, -0.08],
  [0.26, 0.16],
  [0.27, 0.0],
  [0.28, -0.16],
  [0.4, 0.09],
  [0.41, -0.08],
  [0.43, -0.2],
  [0.55, -0.02],
  [0.57, -0.15],
  [0.7, -0.14],
];

const CARAPACE: readonly Vec[] = [
  [-0.12, 0.03],
  [-0.02, 0.085],
  [0.12, 0.115],
  [0.25, 0.1],
  [0.31, 0.055],
  [0.29, 0.0],
  [0.22, -0.045],
  [0.08, -0.06],
  [-0.08, -0.05],
];

/** A limb's segment, wider at its joint with the body than at its end. */
const segment = (a: Vec, b: Vec, wa: number, wb: number): Vec[] =>
  ribbon([a, mid(a, b, 0.5), b], (u) => lerp(wa, wb, u) / 2);

function crab(c: HermitColors, p: Pose): Drawing {
  const w = smoothstep(p.withdraw);
  const out = 1 - w;
  const ground = -p.at[1];
  const at = ([x, y]: Vec): Vec => [p.at[0] + p.way * x, p.at[1] + y];
  const all = (loops: readonly (readonly Vec[])[]): Vec[][] =>
    loops.map((l) => l.map(at));
  // Drawn in, it lies along the opening.
  const along = p.slope * w;
  const back = rot([-BACK * w, 0], along);
  const body = (q: Vec): Vec => add(rot(q, along), back);

  // The eyes fold back as it draws in, and the antennae with them.
  const eyes = [
    [0.26, 0.085, 0.335, 0.205],
    [0.22, 0.09, 0.275, 0.215],
  ].map(([x0, y0, x1, y1]): [Vec, Vec] => [
    body([x0!, y0!]),
    body([lerp(x0! - 0.06, x1!, out), lerp(y0! - 0.075, y1!, out)]),
  ]);
  const antennae = [
    [
      [0.3, 0.06],
      [0.44, 0.13],
      [0.62, 0.25],
      [0.78, 0.28],
    ],
    [
      [0.3, 0.05],
      [0.46, 0.09],
      [0.66, 0.16],
      [0.84, 0.15],
    ],
    [
      [0.3, 0.07],
      [0.37, 0.13],
      [0.43, 0.2],
    ],
    [
      [0.3, 0.07],
      [0.38, 0.11],
      [0.46, 0.16],
    ],
  ].map((l) =>
    l.map((q): Vec => {
      const root: Vec = [l[0]![0]!, l[0]![1]!];
      return body(add(root, times([q[0]! - root[0], q[1]! - root[1]], out)));
    }),
  );

  // Two pairs of walking legs: standing, or folded behind its claws.
  const leg = (hip: Vec, foot: number, knee: Vec, lag: number): Vec[][] => {
    const h = body(hip);
    const tip = mid(rot([0.0 - lag, -0.06], along), [foot, ground], out);
    const k = mid(rot([0.04 - lag, 0.03], along), knee, out);
    const ankle: Vec = [
      lerp(k[0], tip[0], lerp(0.5, 0.62, out)),
      lerp(k[1], tip[1], 0.42) + 0.02 * out,
    ];
    return [
      segment(h, k, 0.055, 0.05),
      segment(k, ankle, 0.05, 0.036),
      segment(ankle, tip, 0.034, 0.006),
    ];
  };
  const near = [
    leg([0.2, -0.05], 0.44, [0.34, 0.035], 0),
    leg([0.08, -0.055], 0.2, [0.19, 0.005], 0.04),
  ];
  const far = [
    leg([0.2, 0.02], 0.88, [0.56, 0.13], 0.02),
    leg([0.12, 0.01], 0.54, [0.36, 0.11], 0.06),
  ];

  // Its large claw, the right, and its small one. Facing right, the right
  // one is nearer. Drawn in, it lies across the opening.
  const claw = (
    big: boolean,
  ): { arm: Vec[][]; hand: Vec[][]; bumps: Vec[]; mid: Vec; tip: Vec } => {
    const long = big ? 0.37 : 0.22;
    const deep = big ? 0.95 : 0.72;
    // The far side's arm leaves from under the front of its carapace.
    const shoulder = body([p.way > 0 === big ? 0.24 : 0.32, big ? -0.02 : 0]);
    const ready: Vec = big ? [0.43, -0.07] : [0.44, 0.045];
    const held = rot(big ? [-0.13, 0.005] : [0.0, 0.07], along);
    const reached = add(ready, times([0.14, 0.07], p.reach));
    const wrist: Vec = [
      lerp(held[0], reached[0], out),
      lerp(held[1], reached[1], out),
    ];
    const tilt = lerp(along, lerp(big ? -16 : -8, 4, p.reach), out);
    const elbow: Vec = [
      lerp(wrist[0], lerp(shoulder[0], wrist[0], 0.5), out),
      lerp(wrist[1], Math.max(shoulder[1], wrist[1]) - 0.01, out),
    ];
    const set = ([x, y]: Vec): Vec =>
      add(wrist, rot([x * long, y * long * deep], tilt));
    const wide = big ? 0.085 : 0.05;
    return {
      arm: [
        segment(shoulder, elbow, wide * 0.8, wide),
        segment(elbow, wrist, wide, wide * 0.9),
      ],
      hand: [HAND.map(set), FINGER.map(set)],
      bumps: BUMPS.map(set),
      mid: set([0.35, 0]),
      tip: set([1, 0]),
    };
  };
  const big = claw(true);
  const small = claw(false);

  // Its soft abdomen: behind its body, curling under to its tip.
  const straight = [0.06, 0.16, 0.27, 0.36, 0.43, 0.5, 0.56];
  const curled: Vec[] = [
    [-0.06, 0.0],
    [-0.16, 0.015],
    [-0.27, 0.0],
    [-0.35, -0.06],
    [-0.36, -0.13],
    [-0.3, -0.17],
    [-0.235, -0.15],
  ];
  const spine = curled.map((q, i) =>
    body(mid([-straight[i]!, 0.01], q, p.curl)),
  );
  const abdomen = ribbon(spine, (u) => lerp(0.075, 0.028, smoothstep(u)));
  const folds = [1, 2, 3, 4].map((i): Vec[] => {
    const [a, b] = [spine[i - 1]!, spine[i + 1]!];
    const d: Vec = [b[0] - a[0], b[1] - a[1]];
    const n = Math.sqrt(d[0] * d[0] + d[1] * d[1]);
    const h = lerp(0.06, 0.03, i / 5);
    const s = spine[i]!;
    return [
      [s[0] - (d[1] / n) * h, s[1] + (d[0] / n) * h],
      [s[0] + d[0] * 0.07, s[1] + d[1] * 0.07],
      [s[0] + (d[1] / n) * h, s[1] - (d[0] / n) * h],
    ];
  });

  // Only what may be in the shell is cut to what shows of it.
  const shown = (key: string, els: Element[], inside = w > 0): Element[] =>
    part(
      key,
      p.window === null || !inside ? els : [group({ clip: p.window }, els)],
    );
  const clawEls = (key: string, k: typeof big, color: string): Element[] =>
    shown(key, [
      ...[
        soft(all(k.arm), darker(color, 0.05), { key: "plate" }),
        soft(all(k.hand.slice(0, 1)), color, { key: "plate" }),
        soft(all(k.hand.slice(1)), lighter(color, 0.05), { key: "plate" }),
      ].map((e) => group({}, [e])),
      dots(
        k.bumps.map((q): [number, number, number] => {
          const [x, y] = at(q);
          return [x, y, key === "claw" ? 0.007 : 0.004];
        }),
        lighter(color, 0.14),
      ),
    ]);
  const rightNear = p.way > 0;
  const bigEls = clawEls(
    "claw",
    big,
    rightNear ? c.claws : darker(c.claws, 0.06),
  );
  const smallEls = clawEls(
    "smallClaw",
    small,
    rightNear ? darker(c.claws, 0.06) : c.claws,
  );
  const joint = (legs: Vec[][][]): Vec[][] => legs.flat();
  const els: Element[] = [
    ...shown("legsFar", [soft(all(joint(far)), darker(c.legs, 0.12))]),
    ...(rightNear ? smallEls : []),
    ...shown(
      "abdomen",
      [
        soft(all([abdomen]), c.abdomen),
        strokes(all(folds), darker(c.abdomen, 0.12), 0.007),
      ],
      true,
    ),
    ...shown("antennae", [
      strokes(all(antennae.slice(0, 2)), darker(c.body, 0.04), 0.011),
      strokes(all(antennae.slice(2)), lighter(c.body, 0.1), 0.009),
    ]),
    ...shown(
      "carapace",
      [
        soft(all([CARAPACE.map(body)]), c.body, { key: "plate" }),
        strokes(
          all([
            [
              [0.09, 0.1],
              [0.065, 0.04],
              [0.08, -0.04],
            ].map((q) => body([q[0]!, q[1]!])),
          ]),
          darker(c.body, 0.14),
          0.008,
        ),
      ],
      true,
    ),
    ...shown("eyes", [
      strokes(all(eyes), lighter(c.body, 0.1), 0.024),
      // A pale rim round each eye, so it is seen on the dark too.
      ...[0.021, 0.0145].map((r, i) =>
        dots(
          eyes.map(([, e]): [number, number, number] => [...at(e), r]),
          i === 0 ? lighter(c.body, 0.28) : c.eyes,
        ),
      ),
    ]),
    ...shown("legs", [soft(all(joint(near)), c.legs)]),
    // The large claw in front: drawn in, it is the one across the opening.
    ...(rightNear ? [] : smallEls),
    ...bigEls,
  ];
  return {
    els,
    anchors: {
      claw: at(big.mid),
      smallClaw: at(small.mid),
      carapace: at(body([0.12, 0.06])),
      eyes: at(eyes[0]![1]),
      antennae: at(antennae[0]![2]!),
      legs: at(near[0]![1]![4] ?? near[0]![1]![0]!),
      abdomen: at(spine[1]!),
    },
    pts: all([
      CARAPACE.map(body),
      ...big.hand,
      ...small.hand,
      ...near.flat(),
      ...far.flat(),
      ...antennae,
      ...eyes,
      ...(p.curl > 0 ? [abdomen] : []),
    ]).flat(),
  };
}

// ----- The whole --------------------------------------------------------------------

function drawIn(b: HermitBuild, way: 1 | -1): Drawing {
  const c = b.colors;
  const s = shellAt(c, 0, SHELLS.own, way);
  const a = crab(c, {
    at: s.mouth,
    way,
    withdraw: b.withdraw,
    reach: 0,
    slope: s.slope,
    curl: 0,
    window: window(s, way, smoothstep(ramp(b.withdraw, 0.7, 1))),
  });
  return {
    els: [...part("shell", unnamed(s.els)), ...a.els],
    anchors: { ...a.anchors, shell: s.middle, opening: s.mouth },
    pts: [...s.pts, ...a.pts],
  };
}

/** When each step of a change of shells is, over the whole. */
const STEP = {
  feel: [0.02, 0.2],
  done: [0.28, 0.38],
  out: [0.32, 0.54],
  turn: [0.54, 0.68],
  back: [0.68, 0.96],
} as const;
const during = (t: number, [a, b]: readonly [number, number]): number =>
  smoothstep(ramp(t, a, b));

function drawChange(b: HermitBuild, t: number, way: 1 | -1): Drawing {
  const c = b.colors;
  const old = shellAt(c, 0, SHELLS.old, way);
  const next = shellAt(c, way * APART, SHELLS.next, way === 1 ? -1 : 1);
  const reach = during(t, STEP.feel) * (1 - during(t, STEP.done));
  const out = during(t, STEP.out);
  const turn = during(t, STEP.turn);
  const into = during(t, STEP.back);
  const free = 0.46;
  // Out of the old shell, round on the spot, and back into the new one.
  const turned = turn >= 0.5;
  const squash = libm.cos(Math.PI * turn);
  const middle = way * free;
  const x = turned
    ? lerp(middle + way * 0.16, way * APART, into)
    : lerp(0, middle, out);
  const y = lerp(
    old.mouth[1],
    next.mouth[1],
    during(t, [STEP.out[0], STEP.back[1]]),
  );
  const face =
    way * (Math.abs(squash) < 0.06 ? 0.06 * (squash < 0 ? -1 : 1) : squash);
  const curl =
    smoothstep(ramp(out, 0.55, 1)) * (1 - smoothstep(ramp(into, 0, 0.45)));
  const shows =
    t <= STEP.out[0] || (out < 1 && !turned)
      ? window(old, way, 0)
      : into > 0
        ? window(next, way === 1 ? -1 : 1, 0)
        : null;
  const a = crab(c, {
    at: [x, y],
    way: face,
    withdraw: 0,
    reach,
    slope: 0,
    curl,
    window: shows,
  });
  return {
    els: [
      ...part("shell", unnamed(old.els)),
      ...part("largerShell", unnamed(next.els)),
      ...a.els,
    ],
    anchors: {
      ...a.anchors,
      shell: old.middle,
      opening: old.mouth,
      largerShell: next.middle,
    },
    pts: [...old.pts, ...next.pts, ...a.pts],
  };
}

/** The whole, facing as it does: a shell is never mirrored, so each way is drawn for itself. */
export function drawHermit(b: HermitBuild): Drawing {
  const way = b.facing === "left" ? -1 : 1;
  return b.change === undefined ? drawIn(b, way) : drawChange(b, b.change, way);
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/** Its room: the same through all it does. */
export function hermitBounds(
  b: HermitBuild,
): readonly [number, number, number, number] {
  const key = `${b.facing} ${b.change === undefined ? "in" : "change"}`;
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const steps = Array.from({ length: 21 }, (_, i) => i / 20);
    const pts = steps.flatMap(
      (t) =>
        drawHermit(
          b.change === undefined ? { ...b, withdraw: t } : { ...b, change: t },
        ).pts,
    );
    const pad = 0.05;
    box = [
      Math.min(...pts.map((p) => p[0])) - pad,
      Math.min(...pts.map((p) => p[1])) - pad,
      Math.max(...pts.map((p) => p[0])) + pad,
      Math.max(...pts.map((p) => p[1])) + pad,
    ];
    BOUNDS.set(key, box);
  }
  return box;
}

/** A place in the drawing, drawn together about its middle as it turns. */
function turned(b: HermitBuild, [x, y]: Vec): Vec {
  const [x0, , x1] = hermitBounds(b);
  const about = (x0 + x1) / 2;
  return [about + b.squash * (x - about), y];
}

function figure(b: HermitBuild): Element[] {
  return [
    group(
      {
        key: "scene",
        trueColor: true,
        scaleWidth: true,
        ...(b.squash === 1
          ? {}
          : {
              at: [turned(b, [0, 0])[0], 0] as Vec,
              scale: [b.squash, 1] as Vec,
            }),
      },
      lined(
        drawHermit(b).els,
        b.outline,
        [
          "shell",
          "largerShell",
          "carapace",
          "claw",
          "smallClaw",
          "legs",
          "legsFar",
          "abdomen",
        ],
        ["plate"],
      ),
    ),
  ];
}

// ----- Props -------------------------------------------------------------------------

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  withdraw: z.number().default(0),
  change: z.number().optional(),
  facing: z.enum(["right", "left"]).default("right"),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof typeof PALETTE, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function refuse(p: Props): void {
  if (p.withdraw < 0 || p.withdraw > 1) {
    throw new RenderError(
      `"withdraw" goes from out of its shell, 0, to drawn in with its large claw across the opening, 1, not ${p.withdraw}`,
      "withdraw",
    );
  }
  if (p.change !== undefined && (p.change < 0 || p.change > 1)) {
    throw new RenderError(
      `"change" goes from feeling the larger shell, 0, to backed into it, 1, not ${p.change}`,
      "change",
    );
  }
  if (p.change !== undefined && p.withdraw > 0) {
    throw new RenderError(
      `a crab changing shells is out, not drawn in: give "withdraw" or "change", not both`,
      "withdraw",
    );
  }
}

function buildOf(p: Props): HermitBuild {
  refuse(p);
  return {
    withdraw: p.withdraw,
    ...(p.change === undefined ? {} : { change: p.change }),
    facing: p.facing,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    squash: 1,
  };
}

/** The build a hermit crab's props make, for its tests. */
export const hermitBuild = (given: Record<string, unknown>): HermitBuild =>
  buildOf(props.parse(given));

function buildIn(p: Props, ctx: RenderContext | undefined): HermitBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const { facing, squash } = turning(
    (was.from as Props).facing,
    p.facing,
    was.t,
  );
  return { ...buildOf({ ...p, facing }), squash };
}

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: HermitBuild): Record<string, string> {
  const here = drawnKeys(drawHermit(b).els);
  const out: Record<string, string> = {};
  if (!here.has("largerShell")) {
    out["largerShell"] =
      `the larger shell is drawn as it changes shells: give "change" from 0`;
  }
  return out;
}

export const HermitCrab = component({
  describe:
    "A hermit crab in a snail's shell, from the side: drawing in with its large claw across the opening, or changing into a larger shell, its soft abdomen bare.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx): Element[] => figure(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => {
    const b = buildIn(p, ctx);
    return Object.fromEntries(
      Object.entries(drawHermit(b).anchors).map(([k, v]) => [k, turned(b, v)]),
    );
  },
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => hermitBounds(buildOf(p)),
});
