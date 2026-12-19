/**
 * Gastropod: snails and slugs, a land snail, a sea snail, a slug and a
 * nudibranch, from one plan: a head and a muscular foot it glides on,
 * and over them a visceral mass in a mantle, which in a snail has grown
 * a coiled shell (shell.ts) the whole animal withdraws into.
 *
 * - a land snail breathes air through a hole in its mantle's collar,
 *   the pneumostome, on its right; it has two pairs of tentacles, its
 *   eyes at the tips of the upper, which roll in when touched; it
 *   glides on waves that run forward along its sole;
 * - a sea snail breathes water through a gill in its mantle cavity,
 *   drawn in by a siphon that runs out of the shell's canal; it has one
 *   pair of tentacles, its eyes at their bases, and a horny operculum
 *   on its foot that closes the aperture when it withdraws;
 * - a slug is a land snail whose shell is a small plate inside its
 *   mantle, the shield on its back, with the pneumostome at its right;
 * - a nudibranch has lost its shell and its mantle cavity: a dorid
 *   breathes through a ring of gills round its anus and smells with two
 *   rhinophores, each of which it can draw into a pocket.
 *
 * The animal is drawn in three dimensions and projected: x forward, y
 * to its left, z up. Facing right shows its right side, facing left its
 * left, the camera gone round to the other side, not the picture
 * mirrored, so a right-handed shell stays right-handed. The shell is a
 * solid that moves but never changes shape: withdrawing, the foot draws
 * into it and it settles to the ground.
 *
 * Distances are the drawing's: the animal is 4 long, gliding. Its
 * shell's own shape is a few numbers measured on shells (shell.ts);
 * notebooks/assets.md says where each comes from.
 */

import { INTERIOR, silhouette, toned } from "./anatomy.ts";
import { hull } from "./chelonian.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import { turning } from "./posing.ts";
import type { CoilDrawing, CoilPaint, CoilShape, Coil, Look } from "./shell.ts";
import {
  coilOf,
  coilPoint,
  drawCoil,
  lipTurn,
  lookThrough,
  nearness,
} from "./shell.ts";
import { ccw } from "./strand.ts";
import { suggest } from "./suggest.ts";
import type { V3 } from "./tube.ts";
import {
  add3,
  cross3,
  dot3,
  insidePolygon,
  norm3,
  scale3,
  sub3,
} from "./tube.ts";
import { drawnKeys, unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

/** The animal's length, gliding. */
export const LENGTH = 4;

export const GASTROPOD_FORMS = [
  "snail",
  "seasnail",
  "slug",
  "nudibranch",
] as const;
export type GastropodForm = (typeof GASTROPOD_FORMS)[number];

export const GASTROPOD_VIEWS = ["side", "above", "aperture"] as const;
export type GastropodView = (typeof GASTROPOD_VIEWS)[number];

const CALLED: Readonly<Record<GastropodForm, string>> = {
  snail: "a land snail",
  seasnail: "a sea snail",
  slug: "a slug",
  nudibranch: "a nudibranch",
};

const shelled = (f: GastropodForm): boolean =>
  f === "snail" || f === "seasnail";

/** Degrees above the ground each view looks from. */
const ELEVATION: Readonly<Record<"side" | "above", number>> = {
  side: 24,
  above: 90,
};

// ----- Moods and counts -------------------------------------------------------------------

/** How the animal holds itself: each 0 to 1, each also a prop. */
export interface GastropodState {
  /** How far the body is out: 1 gliding, 0 drawn into the shell or contracted. */
  readonly extend: number;
  /** How far the tentacles (a nudibranch's rhinophores and gills) are out. */
  readonly tentacles: number;
  /** How high the head is lifted off the ground. */
  readonly raise: number;
}

export const GASTROPOD_MOODS: Readonly<
  Record<GastropodForm, Readonly<Record<string, GastropodState>>>
> = {
  snail: {
    calm: { extend: 1, tentacles: 1, raise: 0.15 },
    alert: { extend: 1, tentacles: 1, raise: 0.75 },
    withdrawn: { extend: 0, tentacles: 0, raise: 0 },
  },
  seasnail: {
    calm: { extend: 1, tentacles: 1, raise: 0.1 },
    alert: { extend: 1, tentacles: 1, raise: 0.6 },
    withdrawn: { extend: 0, tentacles: 0, raise: 0 },
  },
  slug: {
    calm: { extend: 1, tentacles: 1, raise: 0.15 },
    alert: { extend: 1, tentacles: 1, raise: 0.75 },
    contracted: { extend: 0, tentacles: 0, raise: 0 },
  },
  nudibranch: {
    calm: { extend: 1, tentacles: 1, raise: 0 },
    contracted: { extend: 0, tentacles: 0, raise: 0 },
  },
};

export type GastropodCount = "glide" | "withdraw" | "retract";

export const COUNTS: Readonly<
  Record<GastropodForm, readonly GastropodCount[]>
> = {
  snail: ["glide", "withdraw", "retract"],
  seasnail: ["glide", "withdraw"],
  slug: ["glide", "retract"],
  nudibranch: ["glide", "retract"],
};

/** How far a count of gliding carries the animal, over its length: judged. */
export const STRIDE = 0.1;
/** Waves on the sole at once, and how many pass a point in a count. */
const WAVES = 8;
const PASSING = 2;

/** How far in a withdrawal is, through one: fast in, held, slowly out. */
export function retreatAt(p: number): number {
  if (p <= 0) {
    return 0;
  }
  if (p < 0.15) {
    return smoothstep(p / 0.15);
  }
  if (p < 0.4) {
    return 1;
  }
  return 1 - smoothstep(clamp((p - 0.4) / 0.6));
}

// ----- The build --------------------------------------------------------------------------

export interface GastropodProportions {
  /** The shell's height along its axis, over the animal's length. */
  readonly shell: number;
  /** The foot's (or body's) width over its length. */
  readonly width: number;
  /** The body's height over its length. */
  readonly height: number;
  /** A slug's mantle's length over its own. */
  readonly mantle: number;
  /** The upper tentacles' (or rhinophores') length over the animal's. */
  readonly tentacles: number;
  /** A sea snail's siphon's length over the animal's. */
  readonly siphon: number;
  /** A nudibranch's gills' length over the animal's. */
  readonly gills: number;
}

export interface GastropodColors {
  readonly body: string;
  readonly sole: string;
  readonly shell: string;
  readonly band: string;
  readonly lip: string;
  readonly inside: string;
  readonly mantle: string;
  readonly mark: string;
  readonly gill: string;
  readonly tip: string;
  readonly operculum: string;
}

export type Section = "none" | "along";

export interface GastropodBuild {
  readonly form: GastropodForm;
  readonly shell: CoilShape | null;
  readonly q: GastropodProportions;
  /** Spiral bands on the shell, each across the body whorl from its base (0) to its suture (1). */
  readonly bands: readonly (readonly [number, number])[];
  readonly flecked: boolean;
  readonly spots: boolean;
  readonly stripes: number;
  readonly tubercles: boolean;
  readonly gills: number;
  readonly colors: GastropodColors;
  readonly outline?: string;
  readonly state: GastropodState;
  readonly glide: number;
  readonly withdraw: number;
  readonly retract: number;
  readonly view: GastropodView;
  readonly facing: "right" | "left";
  readonly section: Section;
  readonly turn?: {
    readonly squash: number;
    readonly about: number;
    readonly shift: number;
  };
}

/** The state a build is drawn in, its counts applied. */
function liveState(b: GastropodBuild): GastropodState {
  const out = retreatAt(cycle(b.withdraw).phase);
  const back = retreatAt(cycle(b.retract).phase);
  return {
    extend: b.state.extend * (1 - out),
    tentacles: b.state.tentacles * (1 - back) * (1 - out),
    raise: b.state.raise * (1 - out),
  };
}

// ----- The camera -------------------------------------------------------------------------

/** The world as the build's view sees it: page right, page up, toward the viewer. */
function worldLook(b: GastropodBuild): Look {
  const e = (ELEVATION[b.view === "above" ? "above" : "side"] * Math.PI) / 180;
  const [c, s] = [libm.cos(e), libm.sin(e)];
  return b.facing === "left"
    ? { r: [-1, 0, 0], u: [0, -s, c], v: [0, c, s] }
    : { r: [1, 0, 0], u: [0, s, c], v: [0, -c, s] };
}

const page = (k: Look, p: V3): Vec => [dot3(p, k.r), dot3(p, k.u)];

// ----- The shell --------------------------------------------------------------------------

/** How a shell's axis points: its apex `yaw` degrees back from the animal's right, raised `lift`. */
interface Carriage {
  readonly yaw: number;
  readonly lift: number;
}

/**
 * How each form carries its shell, judged from photographs: seen from
 * its right and from its left as it crawls, and drawn in. The aperture
 * faces down onto the foot, as near as the axis allows. No one carriage
 * of the drawn shell matches a snail photographed from both sides: one
 * that shows the dome from its left turns the aperture to a viewer on
 * its right, and one that sets the aperture down shows the base from
 * its left. So its right has its own. Where along the foot it rides is
 * `at` of the foot's length.
 */
const CARRIED: Readonly<
  Record<
    "snail" | "seasnail",
    { right: Carriage; raised: Carriage; shut: Carriage; at: number }
  >
> = {
  // From its right, a land snail's spiral faces out, its apex a little
  // back, and its lip lies along the shell's foot where the body leaves
  // it. From its left, its body whorl rises over the foot as a dome, its
  // bands arcs across it, and from above its spire shows: the axis is
  // raised. Drawn in, it sets the shell down on its aperture, the spiral
  // to its right.
  snail: {
    right: { yaw: 15, lift: 10 },
    raised: { yaw: 20, lift: 60 },
    shut: { yaw: 15, lift: 10 },
    at: 0.44,
  },
  // A whelk's tall spire trails behind it, barely raised, the canal
  // forward over the head where the siphon leaves it.
  seasnail: {
    right: { yaw: 90, lift: 12 },
    raised: { yaw: 90, lift: 12 },
    shut: { yaw: 90, lift: 12 },
    at: 0.4,
  },
};

/** The shell's frame in the world: its axes, its apex and its scale. */
export interface Carried {
  readonly co: Coil;
  readonly ax: V3;
  readonly ay: V3;
  readonly az: V3;
  readonly apex: V3;
  readonly scale: number;
}

export const toWorld = (c: Carried, p: V3): V3 =>
  add3(
    c.apex,
    scale3(
      add3(add3(scale3(c.ax, p[0]), scale3(c.ay, p[1])), scale3(c.az, p[2])),
      c.scale,
    ),
  );

/** The edge's center at the aperture, in the shell's frame. */
export const apertureCenter = (co: Coil): V3 => {
  const m = co.shape.coil === "left" ? -1 : 1;
  return [m * co.c, 0, -co.h];
};

/** The lowest the shell reaches along a world direction `d`, from its apex, in shell units. */
export function coilLowest(co: Coil, d: V3): number {
  let lo = Infinity;
  for (let i = 0; i <= 64; i++) {
    const th = lerp(-TAU * 1.2, 0, i / 64);
    for (let j = 0; j < 24; j++) {
      lo = Math.min(lo, dot3(coilPoint(co, th, (j / 24) * TAU, 0), d));
    }
  }
  return lo;
}

/**
 * The shell as the animal carries it: its axis by the form's yaw and
 * lift, its aperture down over the foot at `at` of the foot's length,
 * resting on the foot's back, or with the foot drawn in, on the ground.
 */
export function carried(
  b: GastropodBuild,
  extend: number,
  footTop: number,
  x: number,
): Carried {
  const co = coilOf(b.shell!);
  const how = CARRIED[b.form as "snail" | "seasnail"];
  const out =
    b.facing === "left" || b.view === "above" ? how.raised : how.right;
  const yaw = lerp(how.shut.yaw, out.yaw, extend);
  const lift = lerp(how.shut.lift, out.lift, extend);
  const az = norm3([
    -libm.sin(yaw * DEG) * libm.cos(lift * DEG),
    -libm.cos(yaw * DEG) * libm.cos(lift * DEG),
    libm.sin(lift * DEG),
  ]);
  const down: V3 = [0, 0, -1];
  const d = norm3(sub3(down, scale3(az, dot3(down, az))));
  const ay = scale3(d, -1);
  const ax = cross3(ay, az);
  const scale = (b.q.shell * LENGTH) / co.height;
  const frame = { co, ax, ay, az, apex: [0, 0, 0] as V3, scale };
  const c = toWorld(frame, apertureCenter(co));
  // Its lowest point on the foot's back, or on the ground.
  const zDir: V3 = [
    dot3(ax, [0, 0, 1]),
    dot3(ay, [0, 0, 1]),
    dot3(az, [0, 0, 1]),
  ];
  const low = coilLowest(co, zDir) * scale;
  const rest = lerp(0, footTop * 0.62, extend);
  return { ...frame, apex: [x - c[0], -c[1], rest - low] };
}

function paintOf(b: GastropodBuild): CoilPaint {
  const s = b.colors.shell;
  return {
    shell: s,
    shade: toned(s, -0.1, 0.01),
    light: toned(s, 0.07, -0.006),
    groove: toned(s, -0.2),
    bands: b.bands,
    band: b.colors.band,
    broken: b.flecked,
    line: toned(s, -0.24),
    lip: b.colors.lip,
    rim: b.form === "snail" ? 0.03 : 0.012,
    inside: b.colors.inside,
    callus: toned(b.colors.lip, -0.03),
  };
}

const round4 = (v: V3): V3 => [
  Math.round(v[0] * 1e4) / 1e4,
  Math.round(v[1] * 1e4) / 1e4,
  Math.round(v[2] * 1e4) / 1e4,
];

/** The shell as the camera sees it, in the shell's units, and how to place it. */
export function coilSeen(
  paint: CoilPaint,
  k: Look,
  c: Carried,
): { d: CoilDrawing; at: (p: Vec) => Vec } {
  const sk0 = lookThrough(k, c.ax, c.ay, c.az);
  const sk: Look = { r: round4(sk0.r), u: round4(sk0.u), v: round4(sk0.v) };
  const d = drawCoil(c.co, sk, paint);
  const o = page(k, c.apex);
  return { d, at: (p) => [o[0] + p[0] * c.scale, o[1] + p[1] * c.scale] };
}

const shellSeen = (
  b: GastropodBuild,
  k: Look,
  c: Carried,
): ReturnType<typeof coilSeen> => coilSeen(paintOf(b), k, c);

/** Points on the page as one path of outlines, each counterclockwise, so they fill as their union. */
const outlines = (ps: readonly Vec[][]): P.Path =>
  ps.flatMap((p) => P.polyline(ccw(p), true));

const lines = (ps: readonly Vec[][]): P.Path =>
  ps.flatMap((p) => P.polyline(p));

/**
 * The shell's elements: its pieces far to near, its aperture, its lip.
 * With the animal out, its body fills the opening, `occupied` its color;
 * empty, the opening is a tube going in, lit near the lip.
 */
export function coilEls(
  paint: CoilPaint,
  { d, at }: ReturnType<typeof coilSeen>,
  sink: Vec[],
  occupied?: string | ReturnType<typeof linear>,
): Element[] {
  const pen = 0.012;
  const map = (ps: readonly Vec[][]): Vec[][] => ps.map((p) => p.map(at));
  const out: Element[] = [];
  const rim = map(d.rim);
  for (const p of rim) {
    sink.push(...p);
  }
  const lip = (): Element[] =>
    rim.length === 0
      ? []
      : [path(outlines(rim), { key: "lip", fill: paint.lip, stroke: null })];
  const opening = (): Element[] => [
    path(outlines([d.opening.map(at)]), {
      key: "aperture",
      fill: occupied ?? toned(paint.inside, 0.1),
      stroke: null,
    }),
    ...(occupied === undefined
      ? [
          group(
            { clip: d.opening.map(at) },
            d.throat.map((p, i) =>
              path(outlines([p.map(at)]), {
                fill: toned(paint.inside, i === 0 ? 0 : -0.12),
                stroke: null,
              }),
            ),
          ),
        ]
      : []),
    path(outlines([d.callus.map(at)]), {
      key: "callus",
      fill: paint.callus,
      stroke: null,
      opacity: 0.85,
    }),
  ];
  let lipDrawn = false;
  for (const piece of d.pieces) {
    if (!d.open && !lipDrawn && piece.side === "front") {
      out.push(...lip());
      lipDrawn = true;
    }
    const L = piece.paths;
    const shell = map(L.shell);
    for (const p of shell) {
      sink.push(...p);
    }
    const parts: Element[] = [
      path(outlines(shell), {
        key: piece.part,
        fill: paint.shell,
        stroke: null,
      }),
      path(outlines(map(L.shade)), {
        fill: paint.shade,
        stroke: null,
        opacity: 0.85,
      }),
      path(outlines(map(L.light)), {
        fill: paint.light,
        stroke: null,
        opacity: 0.8,
      }),
    ];
    if (L.bands.length > 0) {
      parts.push(
        path(outlines(map(L.bands)), {
          key: "bands",
          fill: paint.band,
          stroke: null,
          opacity: 0.88,
        }),
      );
    }
    if (L.canal.length > 0) {
      parts.push(
        path(outlines(map(L.canal)), {
          key: "siphonalCanal",
          fill: toned(paint.shell, 0.02),
          stroke: null,
          opacity: 0.5,
        }),
      );
    }
    parts.push(
      path(outlines(map(L.groove)), {
        fill: paint.groove,
        stroke: null,
        opacity: 0.45,
      }),
      path(lines(map(L.growth)), {
        fill: null,
        stroke: paint.line,
        width: 0,
        pen: pen * 0.6,
        opacity: 0.45,
      }),
      path(lines(map(L.cords)), {
        fill: null,
        stroke: paint.line,
        width: 0,
        pen: pen * 0.5,
        opacity: 0.4,
      }),
      path(lines(map(L.suture)), {
        key: "suture",
        fill: null,
        stroke: paint.line,
        width: 0,
        pen: pen * 1.3,
      }),
    );
    out.push(
      group(
        {},
        parts.filter((e) => e.kind !== "path" || e.d.length > 0),
      ),
    );
  }
  if (d.open) {
    out.push(...opening(), ...lip());
  } else if (!lipDrawn) {
    out.push(...lip());
  }
  return out;
}

const shellEls = (
  b: GastropodBuild,
  k: Look,
  c: Carried,
  sink: Vec[],
  occupied?: string | ReturnType<typeof linear>,
): Element[] => [
  group(
    { key: "shell" },
    coilEls(paintOf(b), shellSeen(b, k, c), sink, occupied),
  ),
];

// ----- The body ---------------------------------------------------------------------------

/** A profile along the body, from the tail (0) to the head (1): values between keys eased. */
function along(
  keys: readonly (readonly [number, number])[],
  s: number,
): number {
  if (s <= keys[0]![0]) {
    return keys[0]![1];
  }
  for (let i = 0; i + 1 < keys.length; i++) {
    const [a, va] = keys[i]!;
    const [c, vc] = keys[i + 1]!;
    if (s <= c) {
      return lerp(va, vc, smoothstep((s - a) / (c - a)));
    }
  }
  return keys.at(-1)![1];
}

/** The body's half width and height along it, over its own, with rounded ends. */
const PROFILE: Readonly<
  Record<
    GastropodForm,
    {
      width: readonly (readonly [number, number])[];
      height: readonly (readonly [number, number])[];
    }
  >
> = {
  snail: {
    width: [
      [0, 0.25],
      [0.2, 0.7],
      [0.5, 1],
      [0.8, 0.92],
      [1, 0.8],
    ],
    height: [
      [0, 0.18],
      [0.3, 0.45],
      [0.6, 0.62],
      [0.82, 1],
      [0.92, 0.95],
      [1, 0.75],
    ],
  },
  seasnail: {
    width: [
      [0, 0.55],
      [0.3, 0.95],
      [0.6, 1],
      [0.85, 0.85],
      [1, 0.6],
    ],
    height: [
      [0, 0.3],
      [0.3, 0.55],
      [0.65, 0.7],
      [0.85, 0.75],
      [1, 0.55],
    ],
  },
  slug: {
    width: [
      [0, 0.2],
      [0.25, 0.75],
      [0.55, 1],
      [0.85, 0.95],
      [1, 0.85],
    ],
    height: [
      [0, 0.2],
      [0.3, 0.7],
      [0.55, 0.95],
      [0.8, 1],
      [0.92, 0.85],
      [1, 0.7],
    ],
  },
  nudibranch: {
    width: [
      [0, 0.55],
      [0.25, 0.9],
      [0.5, 1],
      [0.75, 0.92],
      [1, 0.6],
    ],
    height: [
      [0, 0.5],
      [0.3, 0.9],
      [0.5, 1],
      [0.75, 0.9],
      [1, 0.6],
    ],
  },
};

/** The body solved for a state: how long it is, where it lies, and its cross-section at each point. */
export interface Body {
  /** Its tail's x and its length now. */
  readonly x0: number;
  readonly length: number;
  readonly halfWidth: (s: number) => number;
  readonly height: (s: number) => number;
  /** How far the body is lifted off the ground at s, the head raised. */
  readonly lift: (s: number) => number;
  readonly state: GastropodState;
  /** How far the glide has carried it. */
  readonly carried: number;
}

/** The ends rounded: a half ellipse over the last `r` of the length at each end. */
const capped = (s: number, r0: number, r1: number): number =>
  Math.sqrt(clamp(1 - libm.pow((r0 - Math.min(s, r0)) / r0, 2))) *
  Math.sqrt(clamp(1 - libm.pow((r1 - Math.min(1 - s, r1)) / r1, 2)));

export function solveBody(b: GastropodBuild): Body {
  const st = liveState(b);
  const { form, q } = b;
  const prof = PROFILE[form];
  const p = cycle(b.glide).phase;
  const carriedBy = STRIDE * LENGTH * p;
  let length = LENGTH;
  let girth = 1;
  let x0 = 0;
  if (shelled(form)) {
    // Withdrawing, the foot draws in toward the aperture.
    const at = CARRIED[form as "snail" | "seasnail"].at;
    length = LENGTH * lerp(0.18, 1, st.extend);
    x0 = LENGTH * at - length * at;
    girth = lerp(0.7, 1, st.extend);
  } else {
    // A slug or a nudibranch contracts, keeping its volume.
    const k = lerp(form === "slug" ? 0.62 : 0.8, 1, st.extend);
    length = LENGTH * k;
    girth = 1 / Math.sqrt(k);
    x0 = (LENGTH - length) / 2;
  }
  const w = (q.width * LENGTH) / 2;
  const h = q.height * LENGTH;
  const r0 = form === "nudibranch" ? 0.2 : 0.08;
  const r1 = form === "nudibranch" ? 0.18 : 0.1;
  const lifted = st.raise * 0.09 * LENGTH;
  return {
    x0: x0 + carriedBy - LENGTH / 2,
    length,
    halfWidth: (s) => w * girth * along(prof.width, s) * capped(s, r0, r1),
    height: (s) => h * girth * along(prof.height, s) * capped(s, r0, r1 * 0.8),
    lift: (s) => lifted * smoothstep(clamp((s - 0.72) / 0.28)),
    state: st,
    carried: carriedBy,
  };
}

const xOf = (bd: Body, s: number): number => bd.x0 + s * bd.length;

/**
 * A point on the body's skin: `a` round its cross-section from the near
 * sole edge (0) over the back (pi/2) to the far one (pi), on the side
 * facing the viewer. The sole is flat.
 */
function skin(bd: Body, s: number, a: number, near: -1 | 1): V3 {
  return [
    xOf(bd, s),
    near * bd.halfWidth(s) * libm.cos(a),
    bd.lift(s) + bd.height(s) * libm.sin(a),
  ];
}

/** Which way is the near side: -1 is the animal's right. */
const nearOf = (b: GastropodBuild): -1 | 1 => (b.facing === "left" ? 1 : -1);

/** Where round the cross-section the outline lies: the angle at which the skin turns from the viewer. */
function rimAngle(bd: Body, k: Look, s: number, near: -1 | 1): number {
  // The page height of the skin at a is lift u_z + w cos a (near u_y) + h sin a u_z, greatest at:
  const w = bd.halfWidth(s) * near * k.u[1];
  const h = bd.height(s) * k.u[2];
  return libm.atan2(h, w);
}

/** The neck's upper section just ahead of the aperture, on the page. */
function neckAhead(bd: Body, k: Look, c: Carried, near: -1 | 1): Vec[] {
  const s0 = (toWorld(c, apertureCenter(c.co))[0] - bd.x0) / bd.length;
  const out: Vec[] = [];
  for (const s of [s0, s0 + 0.06]) {
    for (let i = 0; i <= 12; i++) {
      out.push(page(k, skin(bd, clamp(s, 0, 1), (i / 12) * Math.PI, near)));
    }
  }
  return out;
}

/** The body's outline on the page. */
function bodyOutline(bd: Body, k: Look, near: -1 | 1, n = 72): Vec[] {
  const top: Vec[] = [];
  const bottom: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const a = rimAngle(bd, k, s, near);
    top.push(page(k, skin(bd, s, a, near)));
    // Below: the sole's edge nearer the bottom of the page.
    const e0 = page(k, skin(bd, s, 0, near));
    const e1 = page(k, skin(bd, s, Math.PI, near));
    const a2 = a + Math.PI;
    const under = page(k, [
      xOf(bd, s),
      near * bd.halfWidth(s) * libm.cos(a2),
      bd.lift(s) + Math.max(0, bd.height(s) * libm.sin(a2)),
    ]);
    const lo = [e0, e1, under].reduce((m, p) => (p[1] < m[1] ? p : m));
    bottom.push(lo);
  }
  return [...bottom, ...top.toReversed()];
}

/** A patch of skin from s0 to s1 and from angle a0 to a1, clipped to what faces the viewer. */
function skinPatch(
  bd: Body,
  k: Look,
  near: -1 | 1,
  s0: number,
  s1: number,
  a0: number,
  a1: number,
  n = 28,
): Vec[] {
  const pts: Vec[] = [];
  const cap = (s: number, a: number): number =>
    Math.min(a, rimAngle(bd, k, s, near));
  for (let i = 0; i <= n; i++) {
    const s = lerp(s0, s1, i / n);
    pts.push(page(k, skin(bd, s, cap(s, a0), near)));
  }
  for (let i = 0; i <= n; i++) {
    const s = lerp(s1, s0, i / n);
    pts.push(page(k, skin(bd, s, cap(s, a1), near)));
  }
  return pts;
}

/** An oval patch of skin, centered at (s, a), as the camera sees it. */
function skinOval(
  bd: Body,
  k: Look,
  near: -1 | 1,
  s: number,
  a: number,
  ds: number,
  da: number,
  n = 18,
): Vec[] {
  const pts: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * TAU;
    const si = s + ds * libm.cos(t);
    const ai = Math.min(a + da * libm.sin(t), rimAngle(bd, k, si, near));
    pts.push(page(k, skin(bd, si, Math.max(0, ai), near)));
  }
  return pts;
}

/** Whether a point of skin faces the viewer. */
const facesViewer = (
  bd: Body,
  k: Look,
  near: -1 | 1,
  s: number,
  a: number,
): boolean => a <= rimAngle(bd, k, s, near) + 1e-9;

// ----- Tentacles and other strands -------------------------------------------------------

interface Tube {
  readonly pts: readonly V3[];
  readonly r: readonly number[];
}

function tubeFrom(
  root: V3,
  dir: V3,
  length: number,
  r0: number,
  r1: number,
  bend: V3 = [0, 0, 0],
  n = 14,
): Tube {
  const pts: V3[] = [];
  const r: number[] = [];
  let p = root;
  let d = norm3(dir);
  for (let i = 0; i <= n; i++) {
    pts.push(p);
    r.push(lerp(r0, r1, i / n));
    d = norm3(add3(d, scale3(bend, 1 / n)));
    p = add3(p, scale3(d, length / n));
  }
  return { pts, r };
}

/** A tube's outline on the page: its two sides joined by round ends, as one smooth shape. */
function tubeOutline(k: Look, t: Tube): Vec[] {
  const q = t.pts.map((p) => page(k, p));
  const n = q.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  let way: Vec = [1, 0];
  for (let i = 0; i <= n; i++) {
    const a = q[Math.max(0, i - 1)]!;
    const c = q[Math.min(n, i + 1)]!;
    const d: Vec = [c[0] - a[0], c[1] - a[1]];
    const l = Math.hypot(d[0], d[1]);
    way = l < 1e-6 ? way : [d[0] / l, d[1] / l];
    const r = t.r[i]!;
    left.push([q[i]![0] - way[1] * r, q[i]![1] + way[0] * r]);
    right.push([q[i]![0] + way[1] * r, q[i]![1] - way[0] * r]);
  }
  const end = q[n]!;
  const tip: Vec[] = Array.from({ length: 7 }, (_, j) => {
    const a =
      libm.atan2(way[1], way[0]) + Math.PI / 2 - (Math.PI * (j + 1)) / 8;
    return [end[0] + t.r[n]! * libm.cos(a), end[1] + t.r[n]! * libm.sin(a)];
  });
  return [...left, ...tip, ...right.toReversed()];
}

const smoothPath = (pts: readonly Vec[]): P.Path => P.smooth(ccw(pts), true);

const ovalPts = (c: Vec, rx: number, ry: number, n = 20, turn = 0): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const [x, y] = [rx * libm.cos(t), ry * libm.sin(t)];
    return [
      c[0] + x * libm.cos(turn) - y * libm.sin(turn),
      c[1] + x * libm.sin(turn) + y * libm.cos(turn),
    ];
  });

/** Golden-ratio points in the unit square: even, with no lattice. */
function scattered(n: number): Vec[] {
  const g = 1.324717957244746;
  return Array.from({ length: n }, (_, i) => [
    (0.5 + i / g) % 1,
    (0.5 + i / (g * g)) % 1,
  ]);
}

// ----- Drawing ---------------------------------------------------------------------------

interface Drawn {
  readonly els: Element[];
  /** Every point drawn, for the box. */
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

function bodyFill(
  b: GastropodBuild,
  bd: Body,
  k: Look,
): ReturnType<typeof linear> {
  const near = nearOf(b);
  const top = page(k, skin(bd, 0.6, Math.PI / 2, near));
  const bot = page(k, skin(bd, 0.6, 0, near));
  const c = b.colors.body;
  return linear(top, bot, [toned(c, 0.06), c, toned(c, -0.08)]);
}

/** Where on the head the tentacles grow, and which way they point. */
function tentacleRoots(
  b: GastropodBuild,
  bd: Body,
): { root: V3; dir: V3; len: number; r: number; key: string }[] {
  const st = bd.state;
  const L = LENGTH;
  const out: { root: V3; dir: V3; len: number; r: number; key: string }[] = [];
  const head = (s: number, side: number, up: number): V3 => {
    const a = Math.PI / 2 - up;
    return [
      xOf(bd, s),
      side * bd.halfWidth(s) * libm.cos(a) * 0.9,
      bd.lift(s) + bd.height(s) * libm.sin(a) * 0.92,
    ];
  };
  const out1 = st.tentacles * st.extend;
  if (out1 < 0.02) {
    return out;
  }
  const len = b.q.tentacles * L * out1;
  for (const side of [-1, 1]) {
    if (b.form === "snail" || b.form === "slug") {
      out.push({
        root: head(0.95, side, 0.5),
        dir: norm3([0.75, side * 0.42, 0.9 + 0.3 * st.raise]),
        len,
        r: 0.016 * L,
        key: "tentacles",
      });
      out.push({
        root: head(0.985, side, 0.9),
        dir: norm3([1, side * 0.6, -0.15]),
        len: len * 0.28,
        r: 0.012 * L,
        key: "lowerTentacles",
      });
    } else if (b.form === "seasnail") {
      out.push({
        root: head(0.95, side, 0.55),
        dir: norm3([1, side * 0.55, 0.25 + 0.4 * st.raise]),
        len,
        r: 0.018 * L,
        key: "tentacles",
      });
    } else {
      out.push({
        root: head(0.86, side, 0.32),
        dir: norm3([0.35, side * 0.22, 1]),
        len,
        r: 0.025 * L,
        key: "rhinophores",
      });
    }
  }
  return out;
}

function drawWhole(b: GastropodBuild): Drawn {
  const k = worldLook(b);
  const near = nearOf(b);
  const bd = solveBody(b);
  const st = bd.state;
  const L = LENGTH;
  const c = b.colors;
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const back: Element[] = [];
  const mid: Element[] = [];
  const front: Element[] = [];
  const keep = (ps: readonly Vec[]): readonly Vec[] => {
    pts.push(...ps);
    return ps;
  };
  const side = b.view === "side";
  // The body.
  const shown = st.extend > 0.02 || !shelled(b.form);
  const outline = shown ? keep(bodyOutline(bd, k, near)) : [];
  const fill = bodyFill(b, bd, k);
  const soleEls: Element[] = [];
  const onFoot = side && shown && shelled(b.form) && st.extend > 0.3;
  if (shown) {
    const bodyKey = shelled(b.form) ? "foot" : "body";
    mid.push(path(smoothPath(outline), { key: bodyKey, fill, stroke: null }));
    const headFrom = b.form === "nudibranch" ? 0.88 : 0.84;
    // The sole and its waves, drawn after the shell where the shell
    // rests on the foot.
    mid.push(
      path(smoothPath(skinPatch(bd, k, near, headFrom, 1, 0, Math.PI)), {
        key: "head",
        fill,
        stroke: null,
      }),
    );
    anchors["head"] = page(k, skin(bd, 0.99, Math.PI / 2, near));
    anchors["tail"] = page(k, skin(bd, 0.005, 0.3, near));
    anchors["mouth"] = page(k, skin(bd, 0.995, 0.15, near));
    if (side) {
      // The sole's edge, the foot's fringe, with its waves.
      soleEls.push(
        path(smoothPath(skinPatch(bd, k, near, 0.02, 0.97, 0, 0.32)), {
          key: "sole",
          fill: c.sole,
          stroke: null,
          opacity: 0.9,
        }),
      );
      if (b.form === "snail" || b.form === "slug") {
        const p = cycle(b.glide).phase;
        const waves: Vec[][] = [];
        for (let i = 0; i < WAVES; i++) {
          const s = ((i + PASSING * p) / WAVES) % 1;
          if (s > 0.06 && s < 0.9) {
            waves.push(skinOval(bd, k, near, s, 0.15, 0.016, 0.11, 16));
          }
        }
        soleEls.push(
          path(
            waves.flatMap((w) => P.smooth(ccw(w), true)),
            {
              key: "pedalWaves",
              fill: toned(c.sole, -0.12),
              stroke: null,
              opacity: 0.75,
            },
          ),
        );
      }
    }
    if (!onFoot) {
      mid.push(...soleEls);
    }
    // The mouth: a small slit under the head's front.
    mid.push(
      path(smoothPath(skinOval(bd, k, near, 0.985, 0.18, 0.008, 0.12)), {
        key: "mouth",
        fill: toned(c.body, -0.3),
        stroke: null,
      }),
    );
  }
  // Tentacles: far ones behind the body, near ones in front, each
  // side's in a group of its own.
  const farBy: Record<string, Element[]> = {};
  const nearBy: Record<string, Element[]> = {};
  for (const t of tentacleRoots(b, bd)) {
    const tube = tubeFrom(
      t.root,
      t.dir,
      t.len,
      t.r,
      t.r * (t.key === "rhinophores" ? 1.25 : 0.7),
      [0, 0, -0.3],
    );
    const shape = keep(tubeOutline(k, tube));
    const nearSide = Math.sign(t.root[1]) === near;
    const col = t.key === "rhinophores" ? c.tip : toned(c.body, -0.03);
    const els: Element[] = [
      path(smoothPath(shape), { key: t.key, fill: col, stroke: null }),
    ];
    if (t.key === "rhinophores") {
      // The rhinophore's lamellae: rings round its club.
      const rings: Vec[][] = [];
      for (let i = 5; i < tube.pts.length - 1; i++) {
        const a = page(k, tube.pts[i]!);
        const r = tube.r[i]!;
        rings.push([
          [a[0] - r, a[1] - r * 0.25],
          [a[0] + r, a[1] + r * 0.25],
        ]);
      }
      els.push(
        path(lines(rings), {
          fill: null,
          stroke: toned(c.tip, -0.25),
          width: 0,
          pen: 0.006,
        }),
      );
    }
    const tip = page(k, tube.pts.at(-1)!);
    if (t.key === "tentacles" && (b.form === "snail" || b.form === "slug")) {
      // The eye, a dark spot on the tip's bulb.
      els.push(
        path(P.polyline(ovalPts(tip, t.r * 1.05, t.r * 1.05), true), {
          key: "eyes",
          fill: "#1a1410",
          stroke: null,
        }),
      );
    }
    if (t.key === "tentacles" && b.form === "seasnail") {
      const base = page(k, tube.pts[2]!);
      els.push(
        path(
          P.polyline(
            ovalPts([base[0], base[1] + t.r * 0.4], t.r * 0.6, t.r * 0.6),
            true,
          ),
          {
            key: "eyes",
            fill: "#1a1410",
            stroke: null,
          },
        ),
      );
    }
    const sideKey = t.root[1] < 0 ? "right" : "left";
    if (nearSide || b.view === "above") {
      (nearBy[sideKey] ??= []).push(...els);
      if (t.key === "tentacles" || t.key === "rhinophores") {
        anchors[t.key] = tip;
        anchors["eye"] =
          t.key === "tentacles" && b.form !== "seasnail"
            ? tip
            : page(k, tube.pts[2]!);
      }
    } else {
      (farBy[sideKey] ??= []).push(...els);
    }
  }
  for (const [name, els] of Object.entries(farBy)) {
    back.push(group({ key: name }, els));
  }
  // What each form carries.
  if (shelled(b.form)) {
    const footTop =
      bd.height(CARRIED[b.form as "snail" | "seasnail"].at) + bd.lift(0.4);
    const cr = carried(
      b,
      st.extend,
      footTop,
      LENGTH * CARRIED[b.form as "snail" | "seasnail"].at -
        LENGTH / 2 +
        bd.carried,
    );
    const late: Element[] = [];
    // The lip's own edge, run ahead of the aperture where it leans.
    const edgeW = (s: number): V3 => {
      const co = cr.co;
      const phi = lerp(co.columella - TAU, co.sutureTop, s);
      return toWorld(cr, coilPoint(co, lipTurn(co, phi), phi, 0));
    };
    const lipW = (s: number): V3 => {
      const co = cr.co;
      const low = co.columella - TAU;
      const phi = lerp(low, co.sutureTop, s);
      return toWorld(cr, coilPoint(co, 0, phi, 0));
    };
    if (st.extend > 0.3) {
      // The body fills the aperture and runs on down into the neck,
      // behind the shell: no gap shows between the lip and the body.
      const mouth = Array.from({ length: 32 }, (_, i) =>
        page(k, toWorld(cr, coilPoint(cr.co, 0, (i / 32) * TAU, 0))),
      );
      mid.push(
        path(
          P.polyline(
            ccw(hull([...mouth, ...neckAhead(bd, k, cr, near)])),
            true,
          ),
          {
            fill,
            stroke: null,
          },
        ),
      );
    }
    if (shown && b.form === "snail") {
      // The mantle's collar: a thin rim just inside the lip, where the
      // body leaves the shell. Where it lies nearer than the aperture's
      // middle it shows in the opening, in front of the shell; the rest
      // is under the shell.
      const mouth = toWorld(cr, apertureCenter(cr.co));
      const ring: V3[] = Array.from({ length: 25 }, (_, i) => {
        const p = lipW(0.04 + 0.9 * (i / 24));
        return add3(p, scale3(sub3(mouth, p), 0.08));
      });
      const middle = nearness(k, mouth);
      const seen = ring.filter((p) => nearness(k, p) > middle);
      const grow = sub3(
        toWorld(cr, coilPoint(cr.co, 0.05, 0, 0)),
        toWorld(cr, coilPoint(cr.co, -0.05, 0, 0)),
      );
      const shows = dot3(grow, k.v) > 0 && seen.length >= 4;
      // Turned from the viewer, down on the foot, the opening hides the
      // collar but where it rims the body just under the lip's edge, the
      // shell's outline there: the longest run of the lip's near side
      // that, a little below the lip, lies outside the shell.
      const { d: drawn, at: onShell } = shellSeen(b, k, cr);
      const outlines = drawn.pieces.flatMap((piece) =>
        piece.paths.shell.map((o) => o.map(onShell)),
      );
      let edge: V3[] = [];
      let run: V3[] = [];
      for (let i = 0; i <= 48; i++) {
        const p = add3(edgeW(i / 48), [0, 0, -0.014 * L]);
        const q = page(k, p);
        if (
          nearness(k, p) > middle &&
          !outlines.some((o) => insidePolygon(o, q))
        ) {
          run.push(p);
          if (run.length > edge.length) {
            edge = run;
          }
        } else {
          run = [];
        }
      }
      const under = !shows && edge.length >= 4;
      const collar: Vec[] = (shows ? seen : under ? edge : ring).map((p) =>
        page(k, p),
      );
      const layer = shows ? front : under ? late : mid;
      layer.push(
        path(P.smooth(collar), {
          key: "mantle",
          fill: null,
          stroke: c.mantle,
          width: 0,
          pen: 0.028 * L * Math.max(0.4, st.extend),
          cap: "round",
          join: "round",
        }),
      );
      // The pneumostome, on the collar at the animal's right, toward the
      // lip's upper end; under the lip, where the collar shows.
      const hole = page(
        k,
        under
          ? add3(edge[Math.floor(edge.length * 0.7)]!, [0, 0, -0.014 * L])
          : add3(lipW(0.9), [0, 0, -0.02 * L]),
      );
      if (b.facing === "right" || b.view === "above") {
        layer.push(
          path(P.polyline(ovalPts(hole, 0.02 * L, 0.013 * L), true), {
            key: "pneumostome",
            fill: toned(c.mantle, -0.4),
            stroke: null,
          }),
        );
        anchors["pneumostome"] = hole;
      }
    }
    if (b.form === "seasnail" && st.extend > 0.12) {
      // The operculum, on the back of the foot behind the shell.
      const s = 0.12;
      const o = skin(bd, s, Math.PI / 2, near);
      const at = page(k, add3(o, [0, 0, 0.01 * L]));
      const rx = 0.09 * L;
      const ry = (b.view === "above" ? 0.06 : 0.035) * L;
      mid.push(
        group({ key: "operculum" }, [
          path(
            P.polyline(
              ovalPts(at, rx, ry, 24, b.view === "above" ? 0 : -0.15),
              true,
            ),
            {
              fill: c.operculum,
              stroke: null,
            },
          ),
          path(
            lines(
              [0.35, 0.6, 0.82].map((f) => {
                const o2 = ovalPts(
                  [at[0] - rx * (1 - f) * 0.6, at[1]],
                  rx * f,
                  ry * f,
                  24,
                  b.view === "above" ? 0 : -0.15,
                );
                return [...o2, o2[0]!];
              }),
            ),
            {
              fill: null,
              stroke: toned(c.operculum, -0.18),
              width: 0,
              pen: 0.006,
            },
          ),
        ]),
      );
      anchors["operculum"] = at;
    }
    const shellEl = shellEls(b, k, cr, pts, st.extend > 0.3 ? fill : undefined);
    front.unshift(...shellEl);
    if (onFoot) {
      // The shell rests on the foot's back: the near flank of the foot,
      // its sole and their waves are in front of its lowest whorl.
      const flank = skinPatch(
        bd,
        k,
        near,
        0.02,
        0.97,
        0,
        lerp(0.2, 0.75, st.extend),
      );
      front.splice(
        shellEl.length,
        0,
        path(smoothPath(flank), { fill, stroke: null }),
        ...soleEls,
        ...late,
      );
    } else {
      front.splice(shellEl.length, 0, ...late);
    }
    const co = cr.co;
    anchors["shell"] = page(k, toWorld(cr, [0, 0, -co.height * 0.55]));
    anchors["apex"] = page(k, cr.apex);
    anchors["aperture"] = page(k, toWorld(cr, apertureCenter(co)));
    if (b.form === "seasnail" && shown) {
      // The siphon, out of the canal and up ahead of the shell.
      const canal = toWorld(cr, coilPoint(co, -0.05, 1.5 * Math.PI - 0.32, 0));
      const dir = norm3([1, 0, 0.3 + 0.5 * st.raise]);
      const len = b.q.siphon * L * st.extend;
      const tube = tubeFrom(canal, dir, len, 0.03 * L, 0.026 * L, [0, 0, 0.35]);
      front.push(
        path(smoothPath(keep(tubeOutline(k, tube))), {
          key: "siphon",
          fill: toned(c.body, -0.04),
          stroke: null,
        }),
      );
      anchors["siphon"] = page(k, tube.pts.at(-1)!);
    }
  }
  if (b.form === "slug") {
    const m0 = 1 - b.q.mantle - 0.08;
    const m1 = 0.92;
    const mantle = keep(
      skinPatch(
        bd,
        k,
        near,
        m0,
        m1,
        side ? 0.32 : 0,
        Math.PI - (side ? 0.32 : 0),
      ),
    );
    const shield: Element[] = [
      path(P.smooth(ccw(mantle), true), { fill: c.mantle, stroke: null }),
    ];
    // Its fine concentric ridges, round a point near its back.
    const ridges: Vec[][] = [];
    for (const f of [0.35, 0.6, 0.85]) {
      const o = skinOval(
        bd,
        k,
        near,
        lerp(m0, m1, 0.42),
        Math.PI / 2,
        ((m1 - m0) / 2) * f,
        1.1 * f,
        24,
      );
      ridges.push([...o, o[0]!]);
    }
    shield.push(
      path(lines(ridges), {
        fill: null,
        stroke: toned(c.mantle, -0.1),
        width: 0,
        pen: 0.005,
        opacity: 0.6,
      }),
    );
    mid.push(group({ key: "mantle" }, shield));
    anchors["mantle"] = page(k, skin(bd, (m0 + m1) / 2, Math.PI / 2, near));
    if (b.spots) {
      const spots: Vec[][] = [];
      for (const [u, v] of scattered(26)) {
        const s = lerp(m0 + 0.02, m1 - 0.02, u);
        const a = lerp(0.5, Math.PI - 0.5, v);
        if (facesViewer(bd, k, near, s, a + 0.08)) {
          spots.push(skinOval(bd, k, near, s, a, 0.012, 0.09, 10));
        }
      }
      mid.push(
        path(
          spots.flatMap((s) => P.smooth(ccw(s), true)),
          { key: "spots", fill: c.mark, stroke: null, opacity: 0.9 },
        ),
      );
    }
    if (b.stripes > 0) {
      // Streaks along the body behind the mantle, broken into spots.
      const streaks: Vec[][] = [];
      for (let j = 0; j < b.stripes; j++) {
        const a = lerp(
          0.45,
          Math.PI / 2 - 0.15,
          j / Math.max(1, b.stripes - 1),
        );
        for (const sideA of [a, Math.PI - a]) {
          for (let i = 0; i < 3; i++) {
            const span = (m0 - 0.12) / 3;
            const s0 = 0.1 + i * span + 0.02 * ((i + j) % 2);
            const s1 = s0 + span * 0.82;
            if (facesViewer(bd, k, near, (s0 + s1) / 2, sideA + 0.06)) {
              streaks.push(
                skinOval(
                  bd,
                  k,
                  near,
                  (s0 + s1) / 2,
                  sideA,
                  (s1 - s0) / 2,
                  0.07,
                  24,
                ),
              );
            }
          }
        }
      }
      mid.push(
        path(
          streaks.flatMap((s) => P.smooth(ccw(s), true)),
          { key: "stripes", fill: c.mark, stroke: null, opacity: 0.85 },
        ),
      );
    }
    // The keel: a ridge along the back of the tail.
    const keel: Vec[] = Array.from({ length: 16 }, (_, i) =>
      page(k, skin(bd, lerp(0.02, m0 - 0.02, i / 15), Math.PI / 2, near)),
    );
    mid.push(
      path(P.smooth(keel), {
        key: "keel",
        fill: null,
        stroke: toned(c.body, 0.1),
        width: 0,
        pen: 0.012,
        cap: "round",
      }),
    );
    if (b.facing === "right" || b.view === "above") {
      // The pneumostome, on the mantle's right, behind its middle.
      const s = lerp(m0, m1, 0.32);
      const a = b.view === "above" ? 0.55 : 0.5;
      const hole = page(k, skin(bd, s, a, -1 === near ? near : -1));
      if (b.view === "side" || b.facing === "right") {
        mid.push(
          path(P.polyline(ovalPts(hole, 0.022 * L, 0.016 * L), true), {
            key: "pneumostome",
            fill: toned(c.mantle, -0.45),
            stroke: null,
          }),
        );
        anchors["pneumostome"] = hole;
      }
    }
  }
  if (b.form === "nudibranch") {
    if (b.tubercles) {
      const bumps: Vec[][] = [];
      const lights: Vec[][] = [];
      for (const [u, v] of scattered(90)) {
        const s = lerp(0.08, 0.92, u);
        const a = lerp(0.15, Math.PI - 0.15, v);
        if (facesViewer(bd, k, near, s, a + 0.12)) {
          bumps.push(skinOval(bd, k, near, s, a, 0.014, 0.1, 10));
          lights.push(
            skinOval(bd, k, near, s + 0.003, a + 0.03, 0.006, 0.04, 8),
          );
        }
      }
      mid.push(
        group({ key: "tubercles" }, [
          path(
            bumps.flatMap((s) => P.smooth(ccw(s), true)),
            { fill: toned(c.body, -0.05), stroke: null },
          ),
          path(
            lights.flatMap((s) => P.smooth(ccw(s), true)),
            { fill: toned(c.body, 0.1), stroke: null, opacity: 0.8 },
          ),
        ]),
      );
    }
    if (b.spots) {
      const blotches: Vec[][] = [];
      for (const [u, v] of scattered(14)) {
        const s = lerp(0.12, 0.88, u);
        const a = lerp(0.35, Math.PI - 0.35, v);
        if (facesViewer(bd, k, near, s, a + 0.2)) {
          blotches.push(skinOval(bd, k, near, s, a, 0.035, 0.22, 14));
        }
      }
      mid.push(
        path(
          blotches.flatMap((s) => P.smooth(ccw(s), true)),
          { key: "spots", fill: c.mark, stroke: null, opacity: 0.55 },
        ),
      );
    }
    anchors["mantle"] = page(k, skin(bd, 0.5, Math.PI / 2, near));
    // The gills: a ring of plumes round the anus, near the back.
    const out = st.tentacles * lerp(0.4, 1, st.extend);
    const centre = skin(bd, 0.2, Math.PI / 2, near);
    const g = b.gills;
    if (out > 0.04) {
      const plumes: { d: number; mid: Vec; els: Element[] }[] = [];
      for (let i = 0; i < g; i++) {
        const t = (i / g) * TAU;
        const dir = norm3([libm.cos(t) * 0.75, libm.sin(t) * 0.75, 1]);
        const root = add3(centre, [
          libm.cos(t) * 0.05 * L,
          libm.sin(t) * 0.05 * L,
          -0.01 * L,
        ]);
        const tube = tubeFrom(
          root,
          dir,
          b.q.gills * L * out,
          0.012 * L,
          0.006 * L,
          scale3(dir, 0.4),
        );
        const q = tube.pts.map((p) => page(k, p));
        // Each plume a stem with branches either side, longest at its
        // middle: a feather, filled where its branches lie.
        const barbs: Vec[][] = [];
        const vane: Vec[] = [];
        const other: Vec[] = [];
        for (let j = 1; j < q.length; j++) {
          const [p0, p1] = [q[j - 1]!, q[j]!];
          const w: Vec = [p1[0] - p0[0], p1[1] - p0[1]];
          const l = Math.hypot(w[0], w[1]) || 1;
          const f = libm.sin((Math.PI * j) / q.length);
          const reach = 0.045 * L * out * f;
          const [nx, ny] = [(-w[1] / l) * reach, (w[0] / l) * reach];
          vane.push([p1[0] + nx * 0.8, p1[1] + ny * 0.8]);
          other.push([p1[0] - nx * 0.8, p1[1] - ny * 0.8]);
          barbs.push([
            [p1[0] + nx + w[0] * 0.6, p1[1] + ny + w[1] * 0.6],
            p1,
            [p1[0] - nx + w[0] * 0.6, p1[1] - ny + w[1] * 0.6],
          ]);
        }
        keep(q);
        plumes.push({
          d: nearness(k, tube.pts.at(-1)!),
          mid: q[Math.floor(q.length / 2)]!,
          els: [
            path(smoothPath([q[0]!, ...vane, ...other.toReversed()]), {
              fill: c.gill,
              stroke: null,
              opacity: 0.55,
            }),
            path(lines(barbs), {
              fill: null,
              stroke: c.gill,
              width: 0,
              pen: 0.007,
              cap: "round",
            }),
            path(P.smooth(q), {
              fill: null,
              stroke: toned(c.gill, -0.08),
              width: 0,
              pen: 0.012,
              cap: "round",
            }),
          ],
        });
      }
      plumes.sort((p, q) => p.d - q.d);
      front.push(
        group(
          { key: "gills" },
          plumes.flatMap((p) => p.els),
        ),
      );
      // On the nearest plume, halfway along it.
      anchors["gills"] = plumes.at(-1)?.mid ?? page(k, centre);
    } else {
      front.push(
        path(P.polyline(ovalPts(page(k, centre), 0.04 * L, 0.02 * L), true), {
          key: "gills",
          fill: toned(c.body, -0.15),
          stroke: null,
        }),
      );
      anchors["gills"] = page(k, centre);
    }
  }
  for (const [name, els] of Object.entries(nearBy)) {
    front.push(group({ key: name }, els));
  }
  return { els: [...back, ...mid, ...front], pts, anchors };
}

// ----- The shell alone, held to its aperture, and cut along its axis ---------------------

/** How high the shell is drawn held to its aperture or cut. */
const HELD = 3.4;

/**
 * How far a shell held to its aperture is tipped back, degrees: the
 * camera a little below its periphery, looking up into the opening, as
 * a shell is photographed for its aperture, so the base sweeps round
 * under the opening into the outer lip and the columellar lip shows.
 */
const HELD_TIP = 25;

function drawHeld(b: GastropodBuild): Drawn {
  const co = coilOf(b.shell!);
  const scale = HELD / co.height;
  const k: Look =
    b.facing === "left"
      ? { r: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] }
      : { r: [1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] };
  const [tc, ts] = [libm.cos(HELD_TIP * DEG), libm.sin(HELD_TIP * DEG)];
  // Tipped back about the page's horizontal: up the axis leans away.
  const c: Carried = {
    co,
    ax: [1, 0, 0],
    ay: [0, tc, -ts],
    az: [0, ts, tc],
    apex: [0, 0, HELD / 2],
    scale,
  };
  const pts: Vec[] = [];
  const els = shellEls(b, k, c, pts);
  const anchors: Record<string, Vec> = {
    shell: page(k, toWorld(c, [0, 0, -co.height * 0.45])),
    apex: page(k, c.apex),
    aperture: page(k, toWorld(c, apertureCenter(co))),
  };
  const st = liveState(b);
  if (b.form === "seasnail" && st.extend < 0.5) {
    // The operculum, closing the aperture a little within the lip.
    const { d, at } = shellSeen(b, k, c);
    if (d.open) {
      const cen = anchors["aperture"]!;
      const o = d.opening
        .map(at)
        .map((p): Vec => [lerp(cen[0], p[0], 0.86), lerp(cen[1], p[1], 0.86)]);
      const rings = [0.3, 0.55, 0.78].map((f) =>
        o.map((p): Vec => [
          lerp(cen[0] - 0.25, p[0], f),
          lerp(cen[1] - 0.4, p[1], f),
        ]),
      );
      els.push(
        group({ key: "operculum" }, [
          path(P.smooth(ccw(o), true), {
            fill: b.colors.operculum,
            stroke: null,
          }),
          path(
            rings.flatMap((r) => P.smooth(r, true)),
            {
              fill: null,
              stroke: toned(b.colors.operculum, -0.2),
              width: 0,
              pen: 0.008,
            },
          ),
        ]),
      );
      anchors["operculum"] = cen;
    }
  }
  return { els, pts, anchors };
}

/** The organs in the whorls, from the apex down: what fills each turn's lumen. */
function organAt(theta: number, start: number): string {
  if (theta < start + TAU * 1.1) {
    return "gonad";
  }
  if (theta < -TAU * 1.25) {
    return "digestiveGland";
  }
  if (theta < -TAU * 0.75) {
    return "stomach";
  }
  return theta < -TAU * 0.25 ? "mantleCavity" : "foot";
}

function drawCut(b: GastropodBuild): Drawn {
  const co = coilOf(b.shell!);
  const scale = HELD / co.height;
  const flip = b.facing === "left" ? -1 : 1;
  const top = HELD / 2;
  const pt = (x: number, zz: number): Vec => [
    flip * x * scale,
    top + zz * scale,
  ];
  const c = b.colors;
  const wall = toned(c.shell, 0.12);
  const fills: Readonly<Record<string, string>> = {
    gonad: "#e0b468",
    digestiveGland: "#6e4428",
    stomach: "#b9806a",
    mantleCavity: b.form === "snail" ? "#5a4440" : "#3c464a",
    foot: c.body,
  };
  const pts: Vec[] = [];
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const m = co.shape.coil === "left" ? -1 : 1;
  // Each half turn's section through the axis, from the aperture in.
  const sections: { theta: number; side: number }[] = [];
  for (let th = 0; th > co.start; th -= Math.PI) {
    sections.push({
      theta: th,
      side: Math.round(-th / Math.PI) % 2 === 0 ? 1 : -1,
    });
  }
  const thick = 0.06;
  const colW = thick * co.a * 0.9;
  // A whorl's section, as the plate shows it: its ellipse, less the
  // turn before it on the same side, on which it is pressed, the two
  // sharing that one's wall, and its inner side pressed flat on the
  // columella, which the inner walls make. Traced round from its
  // middle, which the turn before never covers.
  const ring = (theta: number, side: number, inset: number): Vec[] => {
    const g = libm.exp(co.k * theta);
    const cx = g * co.c;
    const cz = -g * co.h;
    const A = g * (co.a - inset);
    const B = g * (co.b - inset);
    const g0 = libm.exp(co.k * (theta - TAU));
    const before = theta - TAU > co.start;
    const wallX = 0.5 * colW + inset * g;
    return Array.from({ length: 72 }, (_, i) => {
      const phi = (i / 72) * TAU;
      const dx = libm.cos(phi);
      const dz = libm.sin(phi);
      let r = 1 / Math.hypot(dx / A, dz / B);
      if (dx < 0) {
        r = Math.min(r, (wallX - cx) / dx);
      }
      if (before) {
        // Where the ray from the middle first meets the turn before.
        const ex = (cx - g0 * co.c) / (g0 * co.a);
        const ez = (cz + g0 * co.h) / (g0 * co.b);
        const ux = dx / (g0 * co.a);
        const uz = dz / (g0 * co.b);
        const qa = ux * ux + uz * uz;
        const qb = 2 * (ex * ux + ez * uz);
        const qc = ex * ex + ez * ez - 1;
        const disc = qb * qb - 4 * qa * qc;
        if (qc > 0 && disc > 0) {
          const t = (-qb - Math.sqrt(disc)) / (2 * qa);
          if (t > 0) {
            r = Math.min(r, t);
          }
        }
      }
      return pt(m * side * (cx + r * dx), cz + r * dz);
    });
  };
  for (const { theta, side } of sections) {
    pts.push(...ring(theta, side, 0));
  }
  // Behind the cut, the far half's inside: every turn's edge seen from
  // the cut, swept from each to the next, their union the shell's
  // outline, dark where it is hollow.
  const edges: Vec[][] = [];
  for (let th = 0; th > co.start + 0.2; th -= Math.PI / 12) {
    const out: Vec[] = [];
    for (let i = 0; i < 36; i++) {
      const p = coilPoint(co, th, (i / 36) * TAU, 0);
      out.push(pt(p[0], p[2]));
    }
    edges.push(out);
    pts.push(...out);
  }
  const behind = edges.map((e, i) => ccw(hull([...e, ...(edges[i + 1] ?? e)])));
  els.push(
    path(
      behind.flatMap((o) => P.polyline(o, true)),
      { key: "shell", fill: toned(c.inside, -0.12), stroke: null },
    ),
  );
  // Larger first, so each smaller whorl's wall lies over the shared one.
  const order = sections
    .map((s, i) => ({ s, i }))
    .toSorted((p, q) => q.s.theta - p.s.theta);
  for (const { s } of order) {
    const g = libm.exp(co.k * s.theta);
    const outer = ring(s.theta, s.side, 0);
    const inner = ring(s.theta, s.side, thick * co.a);
    const core = ring(s.theta, s.side, 2.2 * thick * co.a);
    const organ = organAt(s.theta, co.start);
    const parts: Element[] = [
      path(P.smooth(ccw(outer), true), {
        key: "shellWall",
        fill: wall,
        stroke: null,
      }),
    ];
    if (organ === "mantleCavity") {
      // The lung or gill chamber under the mantle's roof, over the
      // head-foot drawn in below it.
      const roof = ring(s.theta, s.side, thick * co.a).map((p, i, all): Vec => {
        const q = all[(i + 36) % 72]!;
        return [lerp(p[0], q[0], 0.06), lerp(p[1], q[1], 0.06)];
      });
      const cy = Math.max(...roof.map((p) => p[1]));
      const lo = Math.min(...roof.map((p) => p[1]));
      const floor = lerp(lo, cy, 0.42);
      parts.push(
        path(P.smooth(ccw(inner), true), {
          key: "foot",
          fill: c.body,
          stroke: null,
        }),
        path(
          P.smooth(
            ccw(roof.map((p): Vec => [p[0], Math.max(p[1], floor)])),
            true,
          ),
          { key: organ, fill: fills[organ]!, stroke: null },
        ),
      );
    } else {
      parts.push(
        path(P.smooth(ccw(inner), true), {
          fill: toned(organ === "foot" ? c.body : c.mantle, 0.08),
          stroke: null,
        }),
        path(P.smooth(ccw(core), true), {
          key: organ,
          fill: fills[organ]!,
          stroke: null,
        }),
      );
    }
    els.push(group({}, parts));
    anchors[organ] ??= pt(m * s.side * g * co.c, g * -co.h);
  }
  // The columella: the shell's axis, where the whorls' inner walls meet.
  const base = co.height - (co.canalLength > 0 ? co.canalLength : 0);
  const col: Vec[] = [
    pt(-colW * 0.3, -0.02),
    pt(colW * 0.3, -0.02),
    pt(colW * 1.6, -base * 0.9),
    pt(-colW * 0.6, -base * 0.9),
  ];
  // Over the hollow behind the cut, under the sections.
  els.splice(
    1,
    0,
    path(P.polyline(col, true), { key: "columella", fill: wall, stroke: null }),
  );
  anchors["columella"] = pt(0, -base * 0.6);
  anchors["apex"] = pt(0, 0);
  // In the body whorl, a turn back from the aperture: the heart beside
  // the kidney at the top of the mantle cavity, and a sea snail's gill
  // hanging from its roof.
  const g1 = libm.exp(co.k * -Math.PI);
  const at = (rho: number, zz: number, g: number): Vec =>
    pt(-m * g * rho, g * zz);
  const kidney = ovalPts(
    at(co.c - co.a * 0.15, -co.h + co.b * 0.55, g1),
    co.a * 0.38 * g1 * scale,
    co.b * 0.22 * g1 * scale,
    24,
    0.3,
  );
  const heart = ovalPts(
    at(co.c + co.a * 0.32, -co.h + co.b * 0.48, g1),
    co.a * 0.17 * g1 * scale,
    co.b * 0.13 * g1 * scale,
    20,
  );
  els.push(
    path(P.smooth(ccw(kidney), true), {
      key: "kidney",
      fill: "#9a5a4a",
      stroke: null,
    }),
  );
  els.push(
    path(P.smooth(ccw(heart), true), {
      key: "heart",
      fill: "#c0303a",
      stroke: null,
    }),
  );
  anchors["kidney"] = at(co.c - co.a * 0.15, -co.h + co.b * 0.55, g1);
  anchors["heart"] = at(co.c + co.a * 0.32, -co.h + co.b * 0.48, g1);
  if (b.form === "seasnail") {
    const gill: Vec[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      gill.push(
        at(
          co.c + co.a * lerp(0.55, -0.1, t),
          -co.h + co.b * (0.15 + 0.06 * libm.sin(t * 20)),
          g1,
        ),
      );
    }
    els.push(
      path(P.smooth(gill), {
        key: "gill",
        fill: null,
        stroke: "#b0404a",
        width: 0,
        pen: 0.05 * g1 * scale,
        cap: "round",
      }),
    );
    anchors["gill"] = gill[5]!;
  }
  // The head-foot drawn in, behind the aperture, its columellar muscle
  // running up the axis, and in the head the buccal mass with its radula.
  const muscle: Vec[] = [
    pt(colW * 1.2, -co.h * 0.45),
    pt(colW * 3, -co.h * 0.9),
    pt(m * co.c * 0.7, -co.h - co.b * 0.2),
  ];
  els.push(
    path(P.smooth(muscle), {
      key: "columellarMuscle",
      fill: null,
      stroke: toned(c.body, -0.12),
      width: 0,
      pen: 0.06,
      cap: "round",
    }),
  );
  anchors["columellarMuscle"] = muscle[1]!;
  const head: Vec = pt(m * (co.c + co.a * 0.35), -co.h - co.b * 0.25);
  const radula: Vec[] = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return [
      head[0] + flip * m * (0.1 - 0.25 * libm.cos(t * 2.4)) * co.a * scale,
      head[1] - 0.22 * libm.sin(t * 2.4) * co.b * scale,
    ];
  });
  els.push(
    path(P.smooth(radula), {
      key: "radula",
      fill: null,
      stroke: "#6a3a2a",
      width: 0,
      pen: 0.03,
      cap: "round",
    }),
  );
  anchors["radula"] = radula[4]!;
  anchors["foot"] = pt(m * co.c, -co.h);
  anchors["shellWall"] = pt(m * (co.c + co.a), -co.h);
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

function drawn(b: GastropodBuild): Drawn {
  if (b.section === "along") {
    return drawCut(b);
  }
  if (b.view === "aperture") {
    return drawHeld(b);
  }
  return drawWhole(b);
}

const DRAWN = new Map<string, Drawn>();

function drawnOf(b: GastropodBuild): Drawn {
  const { turn: _turn, ...rest } = b;
  const key = JSON.stringify(rest);
  let d = DRAWN.get(key);
  if (d === undefined) {
    d = drawn(rest);
    if (DRAWN.size > 48) {
      DRAWN.clear();
    }
    DRAWN.set(key, d);
  }
  return d;
}

/** The parts with a skin of their own: the outline goes round them, and inside the figure, thin, over what they lie on. */
function inked(els: readonly Element[], color: string): Element[] {
  return els.map((e): Element => {
    if (e.kind === "group") {
      return { ...e, children: inked(e.children, color) };
    }
    if (
      e.kind === "path" &&
      e.fill !== null &&
      e.fill !== undefined &&
      e.opacity === undefined &&
      e.key !== undefined
    ) {
      return { ...e, stroke: color, width: 0, pen: INTERIOR };
    }
    return e;
  });
}

export function drawGastropod(
  b: GastropodBuild,
  rootKey = "gastropod",
): Element[] {
  const { els } = drawnOf(b);
  const all =
    b.outline === undefined
      ? els
      : [
          silhouette(
            els.filter((e) => e.kind !== "path" || e.fill !== null),
            b.outline,
          ),
          ...inked(els, b.outline),
        ];
  const squash = b.turn?.squash ?? 1;
  return [
    group(
      {
        key: rootKey,
        trueColor: true,
        scaleWidth: true,
        ...(squash === 1 ? {} : { scale: [squash, 1] as Vec }),
        ...(b.turn === undefined
          ? {}
          : {
              at: [
                b.turn.about * (1 - squash) + b.turn.shift * squash,
                0,
              ] as Vec,
            }),
      },
      all,
    ),
  ];
}

function placed(b: GastropodBuild, p: Vec): Vec {
  if (b.turn === undefined) {
    return p;
  }
  const t = b.turn;
  return [
    t.about * (1 - t.squash) + t.shift * t.squash + t.squash * p[0],
    p[1],
  ];
}

export function gastropodAnchors(b: GastropodBuild): Record<string, Vec> {
  const { anchors } = drawnOf(b);
  return Object.fromEntries(
    Object.entries(anchors).map(([k, v]) => [k, placed(b, v)]),
  );
}

/**
 * The parts of the build the view may hide: a sea snail's operculum, on
 * its foot out of the shell and closing the aperture withdrawn.
 */
function viewedOf(b: GastropodBuild): string[] {
  return b.section === "none" && b.form === "seasnail" ? ["operculum"] : [];
}

/** Which of the parts the view may hide the drawing draws: those it keys. */
function drawnIn(b: GastropodBuild): Set<string> {
  const keys = drawnKeys(drawnOf(b).els);
  return new Set(viewedOf(b).filter((p) => keys.has(p)));
}

/** The parts the view hides now, each with the views that draw it. */
function absentOf(b: GastropodBuild): Record<string, string> {
  return unseenIn(viewedOf(b), b.view, GASTROPOD_VIEWS, (view) =>
    drawnIn({ ...b, view }),
  );
}

const BOUNDS = new Map<string, readonly [number, number, number, number]>();

/**
 * The layout box: every mood the build can take, through every count it
 * can make, so it holds the animal whatever it does and never moves.
 */
export function gastropodBounds(
  b: GastropodBuild,
): readonly [number, number, number, number] {
  const { turn: _turn, ...rest } = b;
  const base: GastropodBuild = { ...rest, glide: 0, withdraw: 0, retract: 0 };
  const key = JSON.stringify({ ...base, state: null });
  let box = BOUNDS.get(key);
  if (box === undefined) {
    const pts: Vec[] = [];
    const moods =
      b.section === "none" && b.view !== "aperture"
        ? Object.values(GASTROPOD_MOODS[b.form])
        : [b.state];
    for (const state of [...moods, b.state]) {
      pts.push(...drawn({ ...base, state }).pts);
      if (b.section === "none" && b.view !== "aperture") {
        for (const count of COUNTS[b.form]) {
          for (let i = 1; i < 12; i++) {
            pts.push(...drawn({ ...base, state, [count]: i / 12 }).pts);
          }
        }
      }
    }
    const pad = 0.05;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    box = [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
    if (BOUNDS.size > 64) {
      BOUNDS.clear();
    }
    BOUNDS.set(key, box);
  }
  return box;
}

// ----- Props ------------------------------------------------------------------------------

const DEFAULT_Q: Readonly<Record<GastropodForm, GastropodProportions>> = {
  snail: {
    shell: 0.42,
    width: 0.17,
    height: 0.15,
    mantle: 0,
    tentacles: 0.2,
    siphon: 0,
    gills: 0,
  },
  seasnail: {
    shell: 0.8,
    width: 0.3,
    height: 0.14,
    mantle: 0,
    tentacles: 0.16,
    siphon: 0.22,
    gills: 0,
  },
  slug: {
    shell: 0,
    width: 0.12,
    height: 0.13,
    mantle: 0.33,
    tentacles: 0.16,
    siphon: 0,
    gills: 0,
  },
  nudibranch: {
    shell: 0,
    width: 0.5,
    height: 0.2,
    mantle: 0,
    tentacles: 0.09,
    siphon: 0,
    gills: 0.12,
  },
};

/** The proportions each form has. */
const HAS: Readonly<
  Record<GastropodForm, readonly (keyof GastropodProportions)[]>
> = {
  snail: ["shell", "width", "height", "tentacles"],
  seasnail: ["shell", "width", "height", "tentacles", "siphon"],
  slug: ["width", "height", "mantle", "tentacles"],
  nudibranch: ["width", "height", "tentacles", "gills"],
};

const DEFAULT_SHELL: Readonly<Record<"snail" | "seasnail", CoilShape>> = {
  snail: {
    whorls: 4.5,
    shape: 0.92,
    aperture: 0.72,
    spire: null,
    expansion: 2.1,
    canal: 0,
    umbilicus: 0,
    oblique: 25,
    ribs: 0,
    cords: 0,
    coil: "right",
  },
  seasnail: {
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
  },
};

const shellProp = z
  .object({
    whorls: z.number().min(1.5).max(14).optional(),
    shape: z.number().min(0.4).max(4).optional(),
    aperture: z.number().min(0.2).max(0.95).optional(),
    spire: z.number().min(20).max(150).optional(),
    expansion: z.number().min(1.1).max(12).optional(),
    canal: z.number().min(0).max(0.4).optional(),
    oblique: z.number().min(0).max(40).optional(),
    ribs: z.number().int().min(0).max(40).optional(),
    cords: z.number().int().min(0).max(60).optional(),
    coil: z.enum(["right", "left"]).optional(),
  })
  .optional();

const proportions = z
  .object({
    shell: z.number().min(0.1).max(1.5).optional(),
    width: z.number().min(0.04).max(0.8).optional(),
    height: z.number().min(0.03).max(0.4).optional(),
    mantle: z.number().min(0.1).max(0.6).optional(),
    tentacles: z.number().min(0.03).max(0.4).optional(),
    siphon: z.number().min(0.05).max(0.5).optional(),
    gills: z.number().min(0.03).max(0.3).optional(),
  })
  .prefault({});

const props = z.object({
  /** A species by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  form: z.enum(GASTROPOD_FORMS).default("snail"),
  shell: shellProp,
  proportions,
  bands: z
    .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
    .optional(),
  flecked: z.boolean().default(false),
  spots: z.boolean().default(false),
  stripes: z.number().int().min(0).max(4).optional(),
  tubercles: z.boolean().optional(),
  gills: z.number().int().min(3).max(16).optional(),
  section: z.enum(["none", "along"]).default("none"),
  color: z.string().default("#8a7a6a"),
  soleColor: z.string().optional(),
  shellColor: z.string().optional(),
  bandColor: z.string().optional(),
  lipColor: z.string().optional(),
  insideColor: z.string().optional(),
  mantleColor: z.string().optional(),
  markColor: z.string().optional(),
  gillColor: z.string().optional(),
  tipColor: z.string().optional(),
  operculumColor: z.string().optional(),
  outline: z.string().optional(),
  mood: z.string().optional(),
  extend: z.number().optional(),
  tentacles: z.number().optional(),
  raise: z.number().optional(),
  glide: z.number().default(0),
  withdraw: z.number().default(0),
  retract: z.number().default(0),
  view: z.enum(GASTROPOD_VIEWS).default("side"),
  facing: z.enum(["right", "left"]).default("right"),
});

type Props = z.infer<typeof props>;

/** What each prop belongs to, and what a gastropod without it has instead. */
const OWNED: readonly (readonly [
  keyof Props,
  readonly GastropodForm[],
  string,
])[] = [
  [
    "shell",
    ["snail", "seasnail"],
    "is a snail's coiled shell, and {a} {shell}",
  ],
  ["bands", ["snail", "seasnail"], "bands a snail's shell, and {a} {shell}"],
  [
    "flecked",
    ["snail", "seasnail"],
    "breaks a snail shell's bands into flecks, and {a} {shell}",
  ],
  [
    "withdraw",
    ["snail", "seasnail"],
    "counts a snail drawing into its shell and out, and {a} {withdraw}",
  ],
  [
    "retract",
    ["snail", "slug", "nudibranch"],
    "counts a land snail's or a slug's tentacles rolling in and out, or a nudibranch's rhinophores and gills drawn in, and {a} {retract}",
  ],
  [
    "spots",
    ["slug", "nudibranch"],
    "spots a slug's mantle or blotches a nudibranch, and {a} {marks}",
  ],
  [
    "stripes",
    ["slug"],
    "counts the streaks along each side of a slug, and {a} {marks}",
  ],
  [
    "tubercles",
    ["nudibranch"],
    "covers a nudibranch's back in tubercles, and {a} {marks}",
  ],
  [
    "gills",
    ["nudibranch"],
    "counts the plumes in a nudibranch's ring of gills, and {a} {gills}",
  ],
];

const WORDS: Readonly<Record<GastropodForm, Readonly<Record<string, string>>>> =
  {
    snail: {
      shell: "",
      withdraw: "",
      retract: "",
      marks: 'has a banded shell: give it "bands"',
      gills: "breathes air through its pneumostome",
    },
    seasnail: {
      shell: "",
      withdraw: "",
      retract: 'draws its whole head into its shell instead: count "withdraw"',
      marks: 'has a sculptured shell: give its "shell" ribs and cords',
      gills: "has one gill, inside its mantle cavity",
    },
    slug: {
      shell: "has only a small plate inside its mantle, not drawn",
      withdraw:
        'has no shell to withdraw into: count its tentacles with "retract"',
      retract: "",
      marks: "",
      gills: "breathes air through its pneumostome",
    },
    nudibranch: {
      shell: "loses its shell as a larva",
      withdraw:
        'has no shell to withdraw into: count its rhinophores and gills drawn in with "retract"',
      retract: "",
      marks: "",
      gills: "",
    },
  };

function refuse(p: Props): void {
  const { form } = p;
  const words = WORDS[form];
  for (const [key, forms, why] of OWNED) {
    const v = p[key];
    if (forms.includes(form) || v === undefined || v === 0 || v === false) {
      continue;
    }
    throw new RenderError(
      `"${key}" ${why.replace("{a}", CALLED[form]).replace(/\{(\w+)\}/g, (_m, w: string) => words[w] ?? "")}; leave "${key}" out${forms.length === 1 ? `, or give "form": "${forms[0]}"` : ""}`,
      key,
    );
  }
  for (const key of Object.keys(
    p.proportions,
  ) as (keyof GastropodProportions)[]) {
    if (p.proportions[key] !== undefined && !HAS[form].includes(key)) {
      throw new RenderError(
        `${CALLED[form]} has no "${key}" proportion: its are ${HAS[form].join(", ")}`,
        `proportions.${key}`,
      );
    }
  }
  const s = p.shell;
  if (s?.spire !== undefined && s.expansion !== undefined) {
    throw new RenderError(
      `a shell's spire angle follows from its growth in a whorl, and its growth from its angle: give "spire" or "expansion", not both`,
      "shell.expansion",
    );
  }
  if (p.bands !== undefined) {
    for (const [a, c] of p.bands) {
      if (a >= c) {
        throw new RenderError(
          `each of "bands" runs from where it starts to where it ends, up the whorl from 0 to 1, and [${a}, ${c}] does not`,
          "bands",
        );
      }
    }
  }
  if (p.view === "aperture" && !shelled(form)) {
    throw new RenderError(
      `"view": "aperture" holds a snail's shell up to its aperture, and ${CALLED[form]} ${form === "slug" ? "has no shell to hold" : "has lost its shell"}: give "side" or "above"`,
      "view",
    );
  }
  const counts = (["glide", "withdraw", "retract"] as const).filter(
    (c) => p[c] !== 0,
  );
  if (p.section === "along") {
    if (!shelled(form)) {
      throw new RenderError(
        `"section": "along" cuts a snail's shell down its axis to show the body coiled in its whorls, and ${CALLED[form]} has none: its inside is not drawn`,
        "section",
      );
    }
    if (p.view !== "side") {
      throw new RenderError(
        `"section" is seen face on, the cut shell held apex up: leave "view" out`,
        "view",
      );
    }
    const moving = counts[0] ?? (p.mood !== undefined ? "mood" : undefined);
    if (moving !== undefined) {
      throw new RenderError(
        `"section": "along" draws the animal withdrawn into its cut shell, and it neither moves nor takes a mood: leave "${moving}" out`,
        moving,
      );
    }
  }
  if (p.view === "aperture") {
    const moving = counts[0];
    if (moving !== undefined) {
      throw new RenderError(
        `"view": "aperture" holds the shell apex up, its aperture toward you, the animal withdrawn, and it does not move so: give "view": "side" for "${moving}"`,
        moving,
      );
    }
    if (p.mood !== undefined && p.mood !== "withdrawn") {
      throw new RenderError(
        `"view": "aperture" holds the shell apex up, its aperture toward you, so the animal is withdrawn: leave "mood" out, or give "view": "side" for "${p.mood}"`,
        "mood",
      );
    }
  }
}

function stateOf(p: Props): GastropodState {
  const table = GASTROPOD_MOODS[p.form];
  const mood =
    p.mood ??
    (p.view === "aperture" || p.section === "along" ? "withdrawn" : "calm");
  const m = Object.hasOwn(table, mood) ? table[mood] : undefined;
  if (m === undefined) {
    const names = Object.keys(table);
    const owner = GASTROPOD_FORMS.find(
      (f) => f !== p.form && Object.hasOwn(GASTROPOD_MOODS[f], mood),
    );
    const why =
      owner !== undefined
        ? `"${mood}" is ${CALLED[owner]}'s, not ${CALLED[p.form]}'s`
        : `there is no mood "${mood}"${suggest(mood, names)}`;
    throw new RenderError(
      `${why}; ${CALLED[p.form]}'s moods are ${names.join(", ")}`,
      "mood",
    );
  }
  return {
    extend: clamp(p.extend ?? m.extend),
    tentacles: clamp(p.tentacles ?? m.tentacles),
    raise: clamp(p.raise ?? m.raise),
  };
}

function buildOf(p: Props): GastropodBuild {
  refuse(p);
  const { form } = p;
  const given = Object.fromEntries(
    Object.entries(p.proportions).filter(([, v]) => v !== undefined),
  );
  const q: GastropodProportions = { ...DEFAULT_Q[form], ...given };
  const pick = (v: string | undefined, or: string): string =>
    v === undefined ? or : named(v, {});
  const body = named(p.color, {});
  let shell: CoilShape | null = null;
  if (shelled(form)) {
    const d = DEFAULT_SHELL[form as "snail" | "seasnail"];
    const g = p.shell ?? {};
    const spire = g.spire ?? (g.expansion !== undefined ? null : d.spire);
    const expansion = g.expansion ?? (spire !== null ? null : d.expansion);
    shell = {
      ...d,
      ...Object.fromEntries(
        Object.entries(g).filter(([, v]) => v !== undefined),
      ),
      spire,
      expansion,
    };
    try {
      coilOf(shell);
    } catch {
      throw new RenderError(
        `no shell grows to a height ${shell.shape} times its width with an aperture ${shell.aperture} of its height${spire !== null ? ` and a spire of ${spire}°` : ` and a whorl ${expansion} times the last`}: a taller shell has a narrower spire and a smaller aperture`,
        "shell",
      );
    }
  }
  const shellColor = pick(p.shellColor, "#a87a4a");
  const mantle = pick(
    p.mantleColor,
    toned(body, form === "snail" ? 0.08 : -0.04),
  );
  return {
    form,
    shell,
    q,
    bands: shelled(form) ? (p.bands ?? []) : [],
    flecked: p.flecked,
    spots: p.spots,
    stripes: form === "slug" ? (p.stripes ?? 0) : 0,
    tubercles: form === "nudibranch" && (p.tubercles ?? true),
    gills: form === "nudibranch" ? (p.gills ?? 9) : 0,
    colors: {
      body,
      sole: pick(p.soleColor, toned(body, 0.08)),
      shell: shellColor,
      band: pick(p.bandColor, toned(shellColor, -0.25)),
      lip: pick(p.lipColor, toned(shellColor, 0.3)),
      inside: pick(p.insideColor, toned(shellColor, -0.2)),
      mantle,
      mark: pick(p.markColor, "#1e1a18"),
      gill: pick(p.gillColor, toned(body, 0.05)),
      tip: pick(p.tipColor, toned(body, -0.08)),
      operculum: pick(p.operculumColor, "#7a5a32"),
    },
    ...(p.outline === undefined ? {} : { outline: named(p.outline, {}) }),
    state: stateOf(p),
    glide: p.glide,
    withdraw: p.withdraw,
    retract: p.retract,
    view: p.view,
    facing: p.facing,
    section: p.section,
  };
}

/** A Gastropod node's props, parsed, as its build. */
export function gastropodBuild(given: Record<string, unknown>): GastropodBuild {
  return buildOf(props.parse(given));
}

function buildIn(p: Props, ctx: RenderContext | undefined): GastropodBuild {
  const was = ctx?.between;
  if (was === undefined) {
    return buildOf(p);
  }
  const from = was.from as Props;
  const { facing, squash } = turning(from.facing, p.facing, was.t);
  if (squash === 1) {
    return buildOf(p);
  }
  const b = buildOf({ ...p, facing });
  const middle = (box: readonly number[]): number => (box[0]! + box[2]!) / 2;
  const about = middle(gastropodBounds(buildOf(p)));
  return {
    ...b,
    turn: { squash, about, shift: about - middle(gastropodBounds(b)) },
  };
}

export const Gastropod = component({
  describe:
    "A snail or a slug: a land snail, a sea snail, a slug or a nudibranch, a head and a muscular foot it glides on, under a visceral mass in a mantle that in a snail has grown a coiled shell. Built from its parts, from the side, from above (\"view\": \"above\"), or a snail's shell held apex up, its aperture toward you (\"view\": \"aperture\"); facing left shows its left side, so a right-handed shell stays right-handed. asset names a species, as scene_library {\"assets\": \"…\"} finds them; props beside it change its build. form: snail (a land snail: two pairs of tentacles, eyes at the tips of the upper, a pneumostome in the mantle's collar on its right), seasnail (one pair of tentacles with eyes at their bases, a siphon out of the shell's canal, an operculum on its foot), slug (a mantle shield on its back, the pneumostome on the shield's right, a keel on its tail) or nudibranch (a dorid: no shell, two rhinophores and a ring of gills on its back). shell, a snail's, is drawn from the rule it grows by, from measures: whorls, shape (height over width), aperture (its height over the shell's), spire (its angle, degrees) or expansion (the growth in a whorl), canal (a siphonal canal's length over the height), oblique (degrees the lip leans ahead), ribs and cords (sculpture across and along the whorls), coil (right or left). bands ([from, to] up the body whorl, each 0 to 1) and flecked; a slug's spots and stripes; a nudibranch's tubercles, spots and gills (its plumes). section: \"along\" cuts a snail's shell down its axis: the shell wall and columella, the gonad in the apex, the digestive gland in the whorls, the stomach, the mantle cavity with the heart, kidney and a sea snail's gill, the head-foot drawn in with its columellar muscle and radula. proportions: shell (its height over the animal's length), width, height, mantle (a slug's, over its length), tentacles, siphon and gills (over its length). color, soleColor, shellColor, bandColor, lipColor, insideColor, mantleColor, markColor, gillColor, tipColor, operculumColor. mood: a snail's or sea snail's calm, alert or withdrawn (into its shell, a sea snail closing its operculum); a slug's calm, alert or contracted; a nudibranch's calm or contracted; or drive extend, tentacles and raise (0 to 1), each winning over the mood. Counts, each at rest on whole numbers, animated from 0 to 3 for three: glide (waves pass forward along a land snail's or slug's sole and it moves on), withdraw (a snail draws into its shell fast and comes out slowly), retract (a land snail's or slug's tentacles roll in and out; a nudibranch draws in its rhinophores and gills). The shell never changes shape. Anchors: head, mouth, tail, shell, apex, aperture, tentacles, eye, pneumostome, siphon, operculum, mantle, gills, rhinophores; cut, apex, columella, gonad, digestiveGland, stomach, mantleCavity, heart, kidney, gill, columellarMuscle, radula, foot, shellWall. Keyed parts: shell, spire, bodyWhorl, suture, aperture, lip, callus, siphonalCanal, bands, operculum, foot, sole, pedalWaves, head, mouth, tentacles, lowerTentacles, eyes, siphon, mantle, pneumostome, body, keel, spots, stripes, tubercles, rhinophores, gills; cut, section, shellWall, columella, gonad, digestiveGland, stomach, mantleCavity, kidney, heart, gill, columellarMuscle, radula.",
  props,
  presets: "asset",
  fixes: { outline: "outline" },
  blends: ["facing"],
  render: (p: Props, ctx) => drawGastropod(buildIn(p, ctx)),
  anchors: (p: Props, ctx) => gastropodAnchors(buildIn(p, ctx)),
  absent: (p: Props, ctx) => absentOf(buildIn(p, ctx)),
  bounds: (p: Props) => gastropodBounds(buildOf(p)),
});
