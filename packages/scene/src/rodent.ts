/**
 * Rodent: a mouse or a rat in profile, standing, sitting up or
 * running, for food chains, pellets and the lab.
 *
 * It is drawn as Dog is: outlined fills in its own colors, a body set
 * between shoulder and hip, a pointed head with a round ear and a bead
 * of an eye, whiskers, small pink feet and a long tail that tapers to
 * a point. `sniff` counts twitches of the nose and whiskers, `eyes`
 * shuts them, and `tail` swings the tail up, so a param drives each.
 * Every part is keyed ("mouse.ear", "mouse.tail"), so a lesson can
 * point at it.
 *
 * It keeps its true colors in a light theme, as the figures do.
 */

import { component, z } from "./component.ts";
import type { Element, Opts } from "./draw.ts";
import {
  circle,
  curve,
  edgeOf,
  ellipse,
  group,
  line,
  mix,
  named,
  path,
  turn,
} from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, cycle } from "./kit.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

/** Coats by name; any color is taken as well. */
export const COATS: Readonly<Record<string, string>> = {
  gray: "#8f867c",
  brown: "#8a6a4e",
  tan: "#c49d72",
  white: "#efe9e0",
  black: "#3c3735",
};

const PINK = "#e9a8a4";
const DARK = "#1d1714";
const SCLERA = "#fbfaf7";
const EDGE = 0.028;

/** Where the feet stand: the bottom of the layout box. */
const GROUND = -0.5;

interface Kind {
  /** How long the head is, and its snout past the eye, as a share. */
  readonly head: number;
  readonly snout: number;
  readonly ear: number;
  readonly tail: number;
  readonly tailWidth: number;
  readonly coat: string;
}

const KINDS: Readonly<Record<string, Kind>> = {
  mouse: {
    head: 1,
    snout: 1,
    ear: 0.19,
    tail: 1.25,
    tailWidth: 0.06,
    coat: "gray",
  },
  rat: {
    head: 1.05,
    snout: 1.3,
    ear: 0.13,
    tail: 1.45,
    tailWidth: 0.085,
    coat: "brown",
  },
};

export const RODENT_KINDS = Object.keys(KINDS);

/** Each pose: where the shoulder and hip are, and the head and tail. */
interface Stance {
  readonly shoulder: Vec;
  readonly hip: Vec;
  /** The head's offset from the shoulder, and its tilt in degrees. */
  readonly head: Vec;
  readonly look: number;
  /** Where the front paws are, from the shoulder, and if they are up. */
  readonly paw: Vec;
  readonly reach: number;
  /**
   * How far the tail droops from the rump toward the ground (1 lies
   * along it, 0 held level), and how far its tip lifts.
   */
  readonly droop: number;
  readonly curl: number;
}

const STANCES: Readonly<Record<string, Stance>> = {
  stand: {
    shoulder: [0.2, 0.3],
    hip: [-0.36, 0.27],
    head: [0.3, 0.16],
    look: -6,
    paw: [0.06, 0],
    reach: 0,
    droop: 1,
    curl: 0.12,
  },
  sit: {
    shoulder: [0.08, 0.6],
    hip: [-0.2, 0.2],
    head: [0.2, 0.3],
    look: 12,
    paw: [0.2, 0.12],
    reach: 1,
    droop: 1,
    curl: 0.06,
  },
  run: {
    shoulder: [0.34, 0.32],
    hip: [-0.5, 0.3],
    head: [0.3, 0.12],
    look: -10,
    paw: [0.24, 0],
    reach: 0,
    droop: 0.3,
    curl: 0.08,
  },
};

export const RODENT_POSES = Object.keys(STANCES);

const props = z.object({
  kind: z.string().default("mouse"),
  pose: z.string().default("stand"),
  /** Counts sniffs: each whole number twitches the nose and whiskers. */
  sniff: z.number().default(0),
  /** 1 open to 0 shut. */
  eyes: z.number().default(1),
  /** Degrees the tail swings up from its pose. */
  tail: z.number().default(0),
  /** gray, brown, tan, white, black, or any color. */
  color: z.string().optional(),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

function kindOf(p: Props): Kind {
  const k = KINDS[p.kind];
  if (k === undefined) {
    throw new RenderError(
      `there is no rodent "${p.kind}"${suggest(p.kind, RODENT_KINDS)}; a Rodent's kinds are ${RODENT_KINDS.join(", ")}`,
      "kind",
    );
  }
  return k;
}

function stanceOf(p: Props): Stance {
  const s = STANCES[p.pose];
  if (s === undefined) {
    throw new RenderError(
      `there is no pose "${p.pose}"${suggest(p.pose, RODENT_POSES)}; a Rodent's poses are ${RODENT_POSES.join(", ")}`,
      "pose",
    );
  }
  return s;
}

function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

function filled(fill: string, extra: Opts = {}): Opts {
  return { fill, stroke: edgeOf(fill), width: EDGE, ...extra };
}

/** The rodent's skeleton for its props, facing right. */
function solve(p: Props) {
  const k = kindOf(p);
  const st = stanceOf(p);
  const shoulder = add(st.shoulder, [0, GROUND]);
  const hip = add(st.hip, [0, GROUND]);
  const head = add(shoulder, st.head);
  const { phase } = cycle(p.sniff);
  const twitch = p.sniff === 0 ? 0 : Math.sin(2 * Math.PI * phase * 2);
  const look = st.look + 4 * twitch;
  const snout = 0.36 * k.head * k.snout;
  const nose = add(head, turn([snout + 0.04, -0.02], look));
  const tailRoot = add(hip, turn([-0.34, 0.02], 0));
  return { k, st, shoulder, hip, head, look, snout, nose, twitch, tailRoot };
}

type Rig = ReturnType<typeof solve>;

/** The tail's centerline, from the rump, curling as the pose has it. */
function tailLine(r: Rig, raise: number): Vec[] {
  // A cubic from the rump that droops toward the ground, runs back
  // along it and lifts at the tip, swung up about its root by `raise`.
  const L = r.k.tail;
  const root = r.tailRoot;
  const drop = (root[1] - (GROUND + 0.03)) * r.st.droop;
  const c1: Vec = [root[0] - L * 0.25, root[1] - drop * 0.9];
  const c2: Vec = [root[0] - L * 0.55, root[1] - drop];
  const end: Vec = [root[0] - L * 0.92, root[1] - drop + r.st.curl];
  const pts: Vec[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = 1 - t;
    const q: Vec = [
      s * s * s * root[0] +
        3 * s * s * t * c1[0] +
        3 * s * t * t * c2[0] +
        t * t * t * end[0],
      s * s * s * root[1] +
        3 * s * s * t * c1[1] +
        3 * s * t * t * c2[1] +
        t * t * t * end[1],
    ];
    pts.push(add(root, turn([q[0] - root[0], q[1] - root[1]], -raise)));
  }
  return pts;
}

function drawRodent(p: Props): Element[] {
  const r = solve(p);
  const { k, st, shoulder, hip, head, look } = r;
  const coat = named(p.color ?? k.coat, COATS);
  const far = mix(coat, DARK, 0.25);
  const belly = mix(coat, "#fbf6ee", 0.55);
  const out: Element[] = [];

  // The tail, tapering from the rump to a point.
  const tail = tailLine(r, p.tail);
  out.push(
    path(
      P.smooth(ribbon(tail, [k.tailWidth, k.tailWidth * 0.7, 0.008]), true),
      {
        key: "tail",
        ...filled(mix(PINK, coat, 0.35)),
      },
    ),
  );

  // Far legs, darker, behind the body.
  const foot = (key: string, at: Vec, len: number, color: string) =>
    ellipse(len, 0.045, {
      key,
      at,
      ...filled(color),
    });
  out.push(
    group({ key: "legsFar" }, [
      foot(
        "hindFar",
        [hip[0] + 0.02, GROUND + 0.045],
        0.13,
        mix(PINK, DARK, 0.15),
      ),
      ...(st.reach > 0.5
        ? []
        : [
            line(
              add(shoulder, [0.1, -0.05]),
              [shoulder[0] + st.paw[0] + 0.08, GROUND + 0.06],
              {
                key: "armFar",
                color: far,
                width: 0.07,
              },
            ),
            foot(
              "pawFar",
              [shoulder[0] + st.paw[0] + 0.12, GROUND + 0.04],
              0.06,
              mix(PINK, DARK, 0.15),
            ),
          ]),
    ]),
  );

  // The body: an egg between hip and shoulder, its belly paler.
  const mid: Vec = [
    (shoulder[0] + hip[0]) / 2,
    (shoulder[1] + hip[1]) / 2 + 0.04,
  ];
  const span = Math.hypot(shoulder[0] - hip[0], shoulder[1] - hip[1]);
  const tilt =
    (Math.atan2(shoulder[1] - hip[1], shoulder[0] - hip[0]) * 180) / Math.PI;
  const rx = span / 2 + 0.3;
  const ry = 0.27;
  // Rounder at the rump than at the chest.
  const egg = P.smooth(
    [
      [rx, 0.02],
      [rx * 0.55, ry * 0.92],
      [-rx * 0.25, ry * 1.04],
      [-rx * 0.85, ry * 0.72],
      [-rx, -0.02],
      [-rx * 0.8, -ry * 0.85],
      [-rx * 0.1, -ry],
      [rx * 0.6, -ry * 0.82],
    ],
    true,
  );
  out.push(
    group({ key: "torso", at: mid, rotate: tilt }, [
      path(egg, { key: "body", ...filled(coat) }),
      group({ key: "underside", clip: egg }, [
        ellipse(rx * 0.85, ry * 0.5, {
          key: "belly",
          at: [rx * 0.1, -ry * 0.82],
          fill: belly,
          stroke: null,
        }),
      ]),
    ]),
  );

  // Near legs: a haunch with a long hind foot, a foreleg with a paw.
  out.push(
    group({ key: "legBack" }, [
      ellipse(0.2, 0.17, {
        key: "haunch",
        at: add(hip, [0.02, 0.04]),
        rotate: tilt,
        ...filled(coat),
      }),
      foot("hindFoot", [hip[0] + 0.08, GROUND + 0.04], 0.15, PINK),
    ]),
  );
  const pawAt: Vec =
    st.reach > 0.5
      ? add(shoulder, st.paw)
      : [shoulder[0] + st.paw[0], GROUND + 0.04];
  out.push(
    group({ key: "legFront" }, [
      line(add(shoulder, [0.02, -0.06]), pawAt, {
        key: "arm",
        color: coat,
        width: 0.08,
      }),
      foot("paw", add(pawAt, [0.035, 0]), 0.065, PINK),
    ]),
  );

  // The head: a rounded wedge to a pointed snout, an ear, an eye.
  const R = 0.2 * k.head;
  const s = r.snout;
  const headPath = P.smooth(
    [
      [-R * 1.05, 0.02],
      [-R * 0.55, R * 0.92],
      [R * 0.45, R * 0.78],
      [s * 0.8, R * 0.28],
      [s, 0],
      [s * 0.82, -R * 0.32],
      [R * 0.2, -R * 0.78],
      [-R * 0.7, -R * 0.75],
    ],
    true,
  );
  const ear = k.ear;
  const parts: Element[] = [
    group({ key: "earFar", at: [-R * 0.05, R * 0.85], rotate: 10 }, [
      circle(ear * 0.92, { key: "outer", ...filled(far) }),
    ]),
    path(headPath, { key: "skull", ...filled(coat) }),
    group({ key: "ear", at: [-R * 0.45, R * 0.82], rotate: -8 }, [
      ellipse(ear, ear * 1.05, { key: "outer", ...filled(coat) }),
      ellipse(ear * 0.62, ear * 0.68, {
        key: "inner",
        at: [ear * 0.08, -ear * 0.05],
        fill: PINK,
        stroke: null,
      }),
    ]),
  ];
  const open = Math.max(0.1, clamp(p.eyes));
  parts.push(
    group({ key: "eye", at: [s * 0.32, R * 0.28] }, [
      ellipse(0.042 * k.head, 0.046 * k.head * open, {
        key: "ball",
        fill: DARK,
        stroke: null,
      }),
      ...(open > 0.4
        ? [
            circle(0.013, {
              key: "glint",
              at: [0.014, 0.016 * open],
              fill: SCLERA,
              stroke: null,
            }),
          ]
        : []),
    ]),
  );
  // The nose and whiskers twitch with each sniff.
  const tw = r.twitch;
  parts.push(
    circle(0.04 * k.head, {
      key: "nose",
      at: [s + 0.005, 0.005 + 0.012 * tw],
      fill: PINK,
      stroke: edgeOf(PINK),
      width: EDGE * 0.8,
    }),
  );
  const whiskers: Element[] = [];
  for (const [i, a] of [14, 0, -14].entries()) {
    const root: Vec = [s * 0.82, -0.01];
    whiskers.push(
      curve(
        [
          root,
          add(root, turn([0.16, 0], a + 6 * tw)),
          add(root, turn([0.3, 0.01], a + 10 * tw)),
        ],
        {
          key: `w${i}`,
          color: mix(coat, "#7d7672", 0.6),
          width: 0.012,
        },
      ),
    );
  }
  parts.push(group({ key: "whiskers" }, whiskers));
  out.push(group({ key: "head", at: head, rotate: look }, parts));

  return [
    group(
      {
        key: "rodent",
        trueColor: true,
        ...(p.facing === "left" ? { scale: [-1, 1] as Vec } : {}),
      },
      out,
    ),
  ];
}

/** The layout box: the standing mouse and its tail, in every pose. */
const BOUNDS = [-1.55, GROUND, 0.85, 0.35] as const;

export const Rodent = component({
  describe:
    'A mouse or a rat in profile, in the cartoon style of Person and Dog. kind: mouse (the default) or rat. pose: stand, sit (up on its haunches, forepaws raised), run. sniff counts twitches of the nose and whiskers: animate a param from 0 to 3 for three. eyes (1 open, 0 shut); tail swings the tail up by degrees. color: gray, brown, tan, white, black, or any color. facing: right or left. Its head points along +x, so riding a path with "orient": true it goes head first. Anchors: nose, mouth, eye, ear, head (its top), tail (its tip), rump, paw. Keyed parts include head, ear, eye, nose, whiskers, body, belly, tail, legFront, legBack.',
  props,
  render: (p: Props) => drawRodent(p),
  anchors: (p: Props) => {
    const r = solve(p);
    const flip = (v: Vec): Vec => (p.facing === "left" ? [-v[0], v[1]] : v);
    const R = 0.2 * r.k.head;
    const h = (v: Vec): Vec => add(r.head, turn(v, r.look));
    const tail = tailLine(r, p.tail);
    const out: Record<string, Vec> = {
      nose: r.nose,
      mouth: h([r.snout * 0.75, -R * 0.3]),
      eye: h([r.snout * 0.32, R * 0.28]),
      ear: h([-R * 0.45, R * 0.82]),
      head: h([0, R * 0.9]),
      tail: tail[tail.length - 1]!,
      rump: r.tailRoot,
      paw:
        r.st.reach > 0.5
          ? add(r.shoulder, r.st.paw)
          : [r.shoulder[0] + r.st.paw[0], GROUND + 0.04],
    };
    return Object.fromEntries(
      Object.entries(out).map(([k, v]) => [k, flip(v)]),
    );
  },
  bounds: (p: Props) =>
    p.facing === "left"
      ? [-BOUNDS[2], BOUNDS[1], -BOUNDS[0], BOUNDS[3]]
      : BOUNDS,
});
