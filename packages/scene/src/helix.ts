/**
 * Helix: strands wound around one axis, with rungs between them, as a
 * twisted ladder, a twisted pair of cords, a rope of two strands, a
 * coil, a spring or a screw thread are drawn.
 *
 * It is drawn in 3D, through the camera the other 3D components share,
 * lying along x. Where one strand or rung passes in front of another,
 * the one behind is cut, as Strands cuts it, so turning the helix about
 * its axis (`spin`) or orbiting it keeps every crossing right, and the
 * far side fades (`fog`). Everything is placed by rung: a stretch can
 * be parted, the strands untwisting and each rung splitting into its
 * two halves; both strands can be cut and the pieces moved apart; and
 * stretches can be shaded. Every rung and half is always drawn, at
 * opacity 0 when missing, so each keeps its key and can be named,
 * labeled and focused at every moment.
 */

import { component, z } from "./component.ts";
import type { Element, PathElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import type { Recede, Stroke } from "./strands.ts";
import { crossings, cutRuns, fogged } from "./strands.ts";
import type { Vec3 } from "./three.ts";
import { camera3d, view, yawBox } from "./three.ts";
import * as libm from "./libm.ts";

const keyName = z
  .string()
  .regex(
    /^[A-Za-z_][A-Za-z0-9_]*$/,
    'a key is letters, digits and "_", starting with a letter, such as "site"',
  );

/** Rungs the stretch an unzip parts ramps over, either side of it. */
const RAMP = 4;

/** Points along each strand, per turn and at the least. */
const SAMPLES_PER_TURN = 90;
const MIN_SAMPLES = 120;

const helixProps = z.object({
  turns: z.number().min(0).default(2),
  rungs: z.number().int().min(0).max(400).default(20),
  length: z.number().positive().default(8),
  radius: z.number().positive().default(0.8),
  /** Degrees the helix is turned about its own axis. */
  spin: z.number().default(0),
  /** Degrees between the two strands around the axis. */
  offset: z.number().min(1).max(359).default(180),
  strands: z.union([z.literal(1), z.literal(2)]).default(2),
  color: z.string().default("blue"),
  color2: z.string().optional(),
  width: z.number().positive().default(0.1),
  rungColor: z.string().default("gray"),
  rungWidth: z.number().positive().default(0.07),
  colors: z
    .array(z.union([z.string(), z.tuple([z.string(), z.string()])]))
    .min(1)
    .optional(),
  missing: z
    .array(
      z.union([
        z.number().int().min(0),
        z
          .string()
          .regex(
            /^\d+[ab]$/,
            'a missing half is its rung and side, such as "5a" or "5b"',
          ),
      ]),
    )
    .default([]),
  unzip: z
    .object({
      from: z.number(),
      to: z.number(),
      open: z.number().min(0).max(1).default(1),
      spread: z.number().min(0).default(0.6),
    })
    .strict()
    .optional(),
  cut: z
    .object({
      at: z.number(),
      stagger: z.number().default(0),
      open: z.number().min(0).default(0),
    })
    .strict()
    .optional(),
  marks: z
    .array(
      z
        .object({
          from: z.number(),
          to: z.number(),
          color: z.string().default("yellow"),
          key: keyName.optional(),
        })
        .strict(),
    )
    .default([]),
  fog: z.number().min(0).max(1).default(0.5),
  yaw: z.number().default(0),
  pitch: z.number().default(0),
  dist: view.dist,
  scale: view.scale,
});

type HelixProps = z.infer<typeof helixProps>;

type Side = "a" | "b";

/** One half of a rung, from its strand inward, in the world. */
interface Half {
  readonly key: string;
  readonly from: Vec3;
  readonly to: Vec3;
  readonly color: string;
  readonly shown: boolean;
}

/** The helix laid out in the world, before the camera sees it. */
interface Built {
  /** Each strand's pieces: one, or two where it is cut. */
  readonly strands: readonly {
    readonly key: Side;
    readonly color: string;
    readonly pieces: readonly Vec3[][];
  }[];
  readonly rungs: readonly { readonly key: string; readonly halves: Half[] }[];
  readonly marks: readonly {
    readonly key: string;
    readonly from: Vec3;
    readonly to: Vec3;
    readonly radius: number;
    readonly color: string;
  }[];
  /** The middle of each step along the axis, between the strands. */
  readonly middles: readonly Vec3[];
  readonly cut?: Vec3;
}

const built = new WeakMap<object, Built>();

/**
 * How many steps positions count in: one per rung, or with none, ten
 * to a turn, so "from", "to" and "at" mean something either way.
 */
function stepsOf(p: HelixProps): number {
  if (p.rungs > 0) {
    return p.rungs;
  }
  return Math.max(1, Math.round(10 * p.turns) || 10);
}

function check(p: HelixProps): void {
  const steps = stepsOf(p);
  const last = steps - 1;
  const what = p.rungs > 0 ? `rungs 0 to ${last}` : `steps 0 to ${last}`;
  if (p.unzip !== undefined) {
    if (p.strands === 1) {
      throw new RenderError(
        "unzip parts two strands, and this helix has one; give it strands: 2",
        "unzip",
      );
    }
    if (p.unzip.from > p.unzip.to) {
      throw new RenderError(
        `unzip runs from a lower rung to a higher one, such as {"from": ${p.unzip.to}, "to": ${p.unzip.from}}`,
        "unzip",
      );
    }
  }
  if (p.cut !== undefined) {
    for (const [name, at] of [
      ["at", p.cut.at],
      ["stagger", p.cut.at + p.cut.stagger],
    ] as const) {
      if (!(at > -0.5 && at < last + 0.5)) {
        throw new RenderError(
          name === "at"
            ? `cut.at is ${at}, past the helix's ends: it has ${what}, so cut between two of them, such as ${Math.min(last, 7)}.5`
            : `cut.stagger takes the second strand's cut to ${at}, past the helix's ends (${what})`,
          `cut.${name}`,
        );
      }
    }
  }
  p.marks.forEach((m, i) => {
    if (m.from > m.to) {
      throw new RenderError(
        `a mark runs from a lower rung to a higher one, such as {"from": ${m.to}, "to": ${m.from}}`,
        `marks[${i}]`,
      );
    }
  });
  p.missing.forEach((m, i) => {
    const rung = typeof m === "number" ? m : Number.parseInt(m, 10);
    if (rung >= p.rungs) {
      throw new RenderError(
        p.rungs === 0
          ? "this helix has no rungs to leave out"
          : `there is no rung ${rung}: this helix has ${what}`,
        `missing[${i}]`,
      );
    }
  });
}

/** The helix in the world: x along its axis, y away, z up. */
function build(p: HelixProps): Built {
  const cached = built.get(p);
  if (cached !== undefined) {
    return cached;
  }
  check(p);
  const L = p.length;
  const R = p.radius;
  const steps = stepsOf(p);
  const step = L / steps;
  const sOf = (u: number) => (u + 0.5) * step;
  const uOf = (s: number) => s / step - 0.5;
  const twist = (2 * Math.PI * p.turns) / L;
  const spin = (p.spin * Math.PI) / 180;
  const offset = (p.offset * Math.PI) / 180;
  const base = (side: Side, s: number) =>
    spin + twist * s + (side === "b" ? offset : 0);
  const unzip = p.unzip;
  const weight = (u: number): number => {
    if (unzip === undefined || p.strands === 1) {
      return 0;
    }
    const d = u < unzip.from ? unzip.from - u : u > unzip.to ? u - unzip.to : 0;
    return d >= RAMP ? 0 : unzip.open * smoothstep(1 - d / RAMP);
  };
  // Where parted, the strands lie flat, one each side of the axis, in
  // the plane they face at the stretch's middle, turned toward the
  // viewer: within 45° of facing up or down, that plane is turned to
  // face exactly, and past it turns through edge on, so turning the
  // helix turns the parted stretch smoothly. A long stretch keeps some
  // of its twist, as a rope pulled apart does: it untwists by at most a
  // quarter turn either side of its middle, so where it rejoins the
  // helix it never winds back on itself.
  const middle = unzip === undefined ? 0 : (unzip.from + unzip.to) / 2;
  const facing = base("a", sOf(middle));
  const flat = facing - 0.5 * libm.asin(libm.sin(2 * facing));
  const perRung = twist * step;
  const reach = unzip === undefined ? 0 : (unzip.to - unzip.from) / 2;
  const untwist =
    perRung * reach <= Math.PI / 2 ? 1 : Math.PI / 2 / (perRung * reach);
  /**
   * A strand's angle and distance from the axis at s: turned from the
   * helix toward the parted stretch by how far it is parted there.
   * Every part of it moves continuously with s, the opening and spin.
   */
  const placeOf = (side: Side, s: number): { angle: number; r: number } => {
    const angle = base(side, s);
    const u = uOf(s);
    const w = weight(u);
    if (w === 0 || unzip === undefined) {
      return { angle, r: R };
    }
    const turn =
      flat -
      facing -
      untwist * perRung * (u - middle) +
      (side === "b" ? Math.PI - offset : 0);
    return { angle: angle + w * turn, r: R * (1 + w * unzip.spread) };
  };
  const cutOf = (side: Side): number | undefined =>
    p.cut === undefined
      ? undefined
      : side === "a"
        ? p.cut.at
        : p.cut.at + p.cut.stagger;
  const shift = (side: Side, u: number): number => {
    const at = cutOf(side);
    if (at === undefined || p.cut === undefined) {
      return 0;
    }
    return u > at ? p.cut.open / 2 : -p.cut.open / 2;
  };
  const point = (side: Side, s: number): Vec3 => {
    const { angle, r } = placeOf(side, s);
    return [
      s - L / 2 + shift(side, uOf(s)),
      r * libm.sin(angle),
      r * libm.cos(angle),
    ];
  };
  const sides: Side[] = p.strands === 2 ? ["a", "b"] : ["a"];
  const samples = Math.max(MIN_SAMPLES, Math.ceil(SAMPLES_PER_TURN * p.turns));
  // A cut leaves a nick as wide as the strand, so it shows before the
  // pieces move apart.
  const nick = (0.6 * p.width) / p.scale;
  const strands = sides.map((side) => {
    const at = cutOf(side);
    const spans: [number, number][] =
      at === undefined
        ? [[0, L]]
        : [
            [0, sOf(at) - nick],
            [sOf(at) + nick, L],
          ];
    const pieces = spans
      .filter(([a, b]) => b - a > 1e-9)
      .map(([a, b]) => {
        const count = Math.max(8, Math.ceil((samples * (b - a)) / L));
        return Array.from({ length: count + 1 }, (_, k) =>
          point(side, a + ((b - a) * k) / count),
        );
      });
    return {
      key: side,
      color: side === "b" ? (p.color2 ?? p.color) : p.color,
      pieces,
    };
  });
  const missing = new Set(p.missing.map(String));
  const rungs: { key: string; halves: Half[] }[] = [];
  for (let i = 0; i < p.rungs; i++) {
    const s = sOf(i);
    const tone = p.colors?.[i % p.colors.length] ?? p.rungColor;
    const [toneA, toneB] = typeof tone === "string" ? [tone, tone] : tone;
    const halves: Half[] = [];
    for (const side of sides) {
      const at = point(side, s);
      // Where the half points as the helix lies zipped: to the middle
      // of the rung, or with one strand, to the axis. It turns as its
      // strand turns away from there, so it keeps pointing inward.
      const own = base(side, s);
      const zipped: Vec = [R * libm.sin(own), R * libm.cos(own)];
      let inward: Vec;
      if (p.strands === 2) {
        const other = base(side === "a" ? "b" : "a", s);
        inward = [
          (R * libm.sin(other) - zipped[0]) / 2,
          (R * libm.cos(other) - zipped[1]) / 2,
        ];
      } else {
        inward = [-zipped[0], -zipped[1]];
      }
      const turn = placeOf(side, s).angle - own;
      const c = libm.cos(turn);
      const sn = libm.sin(turn);
      const v: Vec = [
        inward[0] * c + inward[1] * sn,
        -inward[0] * sn + inward[1] * c,
      ];
      const reach = Math.hypot(v[0], v[1]);
      const dir: Vec = reach > 1e-9 ? [v[0] / reach, v[1] / reach] : [0, 0];
      // From the strand's edge, so its round end does not lie over the
      // strand, to just short of the middle, where the two halves meet.
      const lead = Math.min(
        reach * 0.4,
        (p.width / 2 + p.rungWidth / 2) / p.scale,
      );
      const short =
        p.strands === 2
          ? Math.min(reach * 0.3, (0.5 * p.rungWidth) / p.scale)
          : 0;
      halves.push({
        key: `r${i}${side}`,
        from: [at[0], at[1] + dir[0] * lead, at[2] + dir[1] * lead],
        to: [
          at[0],
          at[1] + v[0] - dir[0] * short,
          at[2] + v[1] - dir[1] * short,
        ],
        color: side === "a" ? toneA : toneB,
        shown: !missing.has(String(i)) && !missing.has(`${i}${side}`),
      });
    }
    rungs.push({ key: `r${i}`, halves });
  }
  const spread = unzip === undefined ? 0 : unzip.spread;
  const axisAt = (u: number): Vec3 => [
    sOf(u) - L / 2 + (shift("a", u) + shift(sides.at(-1)!, u)) / 2,
    0,
    0,
  ];
  const marks = p.marks.map((m, i) => {
    let widest = 0;
    for (let u = m.from - 0.5; u <= m.to + 0.5; u += 0.25) {
      widest = Math.max(widest, weight(u));
    }
    return {
      key: m.key ?? `m${i}`,
      from: [sOf(m.from - 0.5) - L / 2 + shift("a", m.from), 0, 0] as Vec3,
      to: [sOf(m.to + 0.5) - L / 2 + shift("a", m.to), 0, 0] as Vec3,
      radius: R * (1 + widest * spread) * 1.3,
      color: m.color,
    };
  });
  const middles = Array.from({ length: steps }, (_, u) => {
    if (p.strands === 1) {
      return axisAt(u);
    }
    const a = point("a", sOf(u));
    const b = point("b", sOf(u));
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as Vec3;
  });
  const out: Built = {
    strands,
    rungs,
    marks,
    middles,
    ...(p.cut === undefined ? {} : { cut: axisAt(p.cut.at) }),
  };
  built.set(p, out);
  return out;
}

function cameraOf(p: HelixProps) {
  return camera3d({ yaw: p.yaw, pitch: p.pitch, dist: p.dist, scale: p.scale });
}

export const Helix = component({
  describe:
    'Strands wound round one axis, with rungs between them: a twisted ladder, a rope of two strands, or with one strand a coil, spring or screw thread. Drawn in 3D, lying along x ("rotate": 90 on the node stands it up); where one part passes in front of another, the one behind is cut, and fog (0.5) fades the far side. turns over its length (2); rungs, how many (20; 0 for none); length (8) and radius (0.8); spin, degrees turned about its own axis (animate it to turn the helix); offset, degrees between the strands (180; less makes one groove wider); strands: 2, or 1 with its rungs running to the axis. Positions count rungs, 0 the first; 7.5 lies between rungs 7 and 8. unzip: {"from": 4, "to": 9, "open": 0 to 1, "spread": 0.6} parts the strands over those rungs, each rung splitting into its halves, spread apart by that share of the radius. cut: {"at": 7.5, "stagger": 0, "open": 0} cuts both strands there, the second "stagger" rungs further on, and "open" moves the two pieces apart. marks: [{"from": 4, "to": 9, "color", "key"}] shade stretches. colors: a color per rung, or ["c1", "c2"] for its halves, repeating; missing: rungs drawn absent, 5, or one half, "5a". color, color2 (the second strand), width, rungColor, rungWidth; yaw, pitch, dist and scale as for Surface. Keys: strands a and b; rungs r0, r1, … with halves r0a and r0b; marks by key (m0, …). Anchors: u0, u1, … each rung\'s middle, read between them as @helix.at(7.5), and "cut".',
  props: helixProps,
  indexed: { at: "u" },
  render: (p) => {
    const b = build(p);
    const cam = cameraOf(p);
    const strokes: Stroke[] = [];
    const project = (points: readonly Vec3[]): Stroke => {
      const q = points.map((w) => cam.project(w));
      return {
        points: q.map((v): Vec => [v[0], v[1]]),
        heights: q.map((v) => -v[2]),
        width: p.width,
        closed: false,
      };
    };
    const strandStrokes = b.strands.map((s) => s.pieces.map(project));
    for (const pieces of strandStrokes) {
      strokes.push(...pieces);
    }
    const halfStrokes = b.rungs.map((r) =>
      r.halves.map((h) => ({
        ...project([h.from, h.to]),
        width: p.rungWidth,
      })),
    );
    // Only halves that show cut what they pass in front of.
    const cutters: number[] = [];
    b.rungs.forEach((r, i) =>
      r.halves.forEach((h, k) => {
        if (h.shown) {
          cutters.push(strokes.length);
          strokes.push(halfStrokes[i]![k]!);
        }
      }),
    );
    const { gaps } = crossings(strokes, 0.4 * p.rungWidth);
    let near = -Infinity;
    let far = Infinity;
    for (const s of strokes) {
      for (const h of s.heights) {
        near = Math.max(near, h);
        far = Math.min(far, h);
      }
    }
    const recede: Recede = { fog: p.fog, near, far };
    const depthOf = (s: Stroke) =>
      -s.heights.reduce((x, y) => x + y, 0) / s.heights.length;
    const out: Element[] = [];
    // Marks shade the stretch behind everything else.
    b.marks.forEach((m) => {
      const a = cam.project(m.from);
      const z = cam.project(m.to);
      out.push({
        kind: "path",
        key: m.key,
        d: band(
          [a[0], a[1]],
          [z[0], z[1]],
          m.radius * cam.scaleAt((a[2] + z[2]) / 2),
        ),
        fill: m.color,
        stroke: null,
        opacity: 0.22,
        depth: Math.max(-near, -far) + 1 + m.radius,
      });
    });
    let index = 0;
    b.strands.forEach((s, k) => {
      const pieces = strandStrokes[k]!;
      const runs = pieces.flatMap((piece) => {
        const g = gaps[index++]!;
        return cutRuns(piece, g);
      });
      const el: PathElement = {
        kind: "path",
        key: s.key,
        d: runs.flatMap((r) => P.polyline(r.points)),
        stroke: fogged(runs, s.color, recede) ?? s.color,
        fill: null,
        width: p.width,
        depth:
          pieces.reduce((sum, piece) => sum + depthOf(piece), 0) /
          Math.max(1, pieces.length),
      };
      out.push(el);
    });
    let cutter = 0;
    b.rungs.forEach((r, i) => {
      const children: Element[] = r.halves.map((h, k) => {
        const stroke = halfStrokes[i]![k]!;
        const g = h.shown ? gaps[cutters[cutter++]!]! : [];
        const runs = cutRuns(stroke, g);
        return {
          kind: "path",
          key: h.key,
          d: runs.flatMap((run) => P.polyline(run.points)),
          stroke: fogged(runs, h.color, recede) ?? h.color,
          fill: null,
          width: p.rungWidth,
          depth: depthOf(stroke),
          ...(h.shown ? {} : { opacity: 0 }),
        };
      });
      out.push({
        kind: "group",
        key: r.key,
        children,
        depth:
          r.halves.reduce(
            (sum, _, k) => sum + depthOf(halfStrokes[i]![k]!),
            0,
          ) / Math.max(1, r.halves.length),
      });
    });
    return out;
  },
  anchors: (p) => {
    const b = build(p);
    const cam = cameraOf(p);
    const out: Record<string, Vec> = {};
    b.middles.forEach((m, u) => {
      out[`u${u}`] = cam.point(m);
    });
    if (b.cut !== undefined) {
      out.cut = cam.point(b.cut);
    }
    return out;
  },
  bounds: (p) => {
    // Whatever the spin, the strands stay within a cylinder: the box
    // holds it at every turn, opened as far as the unzip and cut go,
    // so turning or parting the helix never moves its neighbors.
    const reach =
      p.radius *
      (1 + (p.unzip === undefined ? 0 : p.unzip.spread)) *
      (p.marks.length > 0 ? 1.3 : 1);
    const ends = p.length / 2 + (p.cut === undefined ? 0 : p.cut.open / 2);
    const box = yawBox({
      yaw: p.yaw,
      pitch: p.pitch,
      dist: p.dist,
      scale: p.scale,
    });
    for (const x of [-ends, ends]) {
      for (let k = 0; k < 24; k++) {
        const a = (2 * Math.PI * k) / 24;
        box.add(x, reach * libm.sin(a), reach * libm.cos(a));
      }
    }
    return box.box(Math.max(p.width, p.rungWidth) / 2);
  },
});

/**
 * A band along the axis from a to b, `half` either side of it, with
 * rounded ends, as a highlighter's stroke shades a stretch of a line.
 */
function band(a: Vec, b: Vec, half: number): P.Path {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const t: Vec = len > 1e-9 ? [dx / len, dy / len] : [1, 0];
  const n: Vec = [-t[1], t[0]];
  const r = half * 0.35;
  const at = (s: number, v: number): Vec => [
    a[0] + t[0] * s + n[0] * v,
    a[1] + t[1] * s + n[1] * v,
  ];
  const points: Vec[] = [];
  const corner = (cs: number, cv: number, from: number) => {
    for (let k = 0; k <= 6; k++) {
      const ang = from + (k / 6) * (Math.PI / 2);
      points.push(at(cs + r * libm.cos(ang), cv + r * libm.sin(ang)));
    }
  };
  corner(len - r, half - r, 0);
  corner(r, half - r, Math.PI / 2);
  corner(r, -half + r, Math.PI);
  corner(len - r, -half + r, (3 * Math.PI) / 2);
  return P.polyline(points, true);
}
