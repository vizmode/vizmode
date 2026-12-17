/**
 * Orbit: a circle or an ellipse round its own middle, whole or from
 * one angle to another, for a planet's year, a moon's month, an
 * electron's shell, or a ball swung on a string, and a path another
 * node rides with "along".
 *
 * Arc draws something else: a bracket or an arrow between two parts of
 * a ring another node draws, measured from that ring. An Orbit is a
 * path of its own, given by a radius and angles, which is what a body
 * going round needs to ride; so it has a name of its own rather than
 * a mode of Arc whose props would mean different things by kind.
 *
 * Placed with "origin" on another node, it centers on it, so a sun's
 * orbit follows the sun. The path is keyed "path" and drawn in the
 * direction of travel, starting at `from`, so a rider placed
 * {"along": "orbit.path", "param": "t"} sets off at `from` and goes
 * the way the orbit goes; round a whole orbit, t past 1 goes round
 * again.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, path, polygon } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

const props = z.object({
  /** The radius across; with squash under 1, the ellipse's wider radius. */
  r: z.number().positive().default(3),
  /** Its height over its width: 1 seen from above, 0.3 seen from the side. */
  squash: z.number().positive().max(1).default(1),
  /** Degrees where it starts: 0 to the right, 90 at the top. */
  from: z.number().default(0),
  /** Degrees where it ends; by default once round, back to "from". */
  to: z.number().optional(),
  direction: z
    .enum(["counterclockwise", "clockwise"])
    .default("counterclockwise"),
  color: z.string().default("gray"),
  width: z.number().positive().default(0.03),
  dash: z.array(z.number().positive()).optional(),
  /** Arrowheads along it showing the way round: spaced evenly, the last at its end. */
  arrows: z.number().int().min(0).max(12).default(0),
});

type Props = z.infer<typeof props>;

interface Ring {
  /** In radians: where it starts, and how far it turns, signed. */
  readonly a0: number;
  readonly sweep: number;
  readonly closed: boolean;
  readonly rx: number;
  readonly ry: number;
}

/** The orbit's angles, or why they cannot make one, for the author. */
function ringOf(p: Props): Ring {
  const dir = p.direction === "counterclockwise" ? 1 : -1;
  const rad = Math.PI / 180;
  let sweep = 2 * Math.PI * dir;
  if (p.to !== undefined) {
    // The turn from "from" to "to" in the orbit's own direction; a
    // whole turn or more is the whole orbit.
    const raw = (p.to - p.from) * dir;
    if (Math.abs(raw) < 1e-6) {
      throw new RenderError(
        `"from" and "to" are both ${p.from}°, so the orbit has no length; leave "to" out for a whole orbit`,
        "to",
      );
    }
    const part = ((raw % 360) + 360) % 360;
    const turn = raw >= 360 || part < 1e-6 ? 360 : part;
    sweep = turn * rad * dir;
  }
  return {
    a0: p.from * rad,
    sweep,
    closed: Math.abs(Math.abs(sweep) - 2 * Math.PI) < 1e-9,
    rx: p.r,
    ry: p.r * p.squash,
  };
}

/** The orbit's path, from its start in its direction of travel. */
export function orbitPath(raw: unknown): P.Path {
  return pathOf(ringOf(props.parse(raw)));
}

function pathOf(g: Ring): P.Path {
  const b = new P.PathBuilder();
  P.arcSegments(b, 0, 0, g.rx, g.ry, g.a0, g.a0 + g.sweep, true);
  if (g.closed) {
    b.close();
  }
  return b.build();
}

/** A point on the orbit at a share of the way round by angle. */
function pointOn(g: Ring, t: number): Vec {
  const a = g.a0 + g.sweep * t;
  return [g.rx * libm.cos(a), g.ry * libm.sin(a)];
}

/** The direction of travel there, as a unit vector. */
function headingOn(g: Ring, t: number): Vec {
  const a = g.a0 + g.sweep * t;
  const s = Math.sign(g.sweep);
  const d: Vec = [-g.rx * libm.sin(a) * s, g.ry * libm.cos(a) * s];
  const n = Math.hypot(d[0], d[1]) || 1;
  return [d[0] / n, d[1] / n];
}

function drawOrbit(p: Props): Element[] {
  const g = ringOf(p);
  const out: Element[] = [
    path(pathOf(g), {
      key: "path",
      stroke: p.color,
      fill: null,
      width: p.width,
      ...(p.dash === undefined ? {} : { dash: p.dash }),
    }),
  ];
  if (p.arrows > 0) {
    // Solid little heads, sized to read beside a hairline: spaced
    // evenly round a whole orbit, or ending at the end of a part of one.
    const size = 0.16 + 3 * p.width;
    const heads: Element[] = [];
    for (let k = 0; k < p.arrows; k++) {
      const t = g.closed ? (k + 0.5) / p.arrows : (k + 1) / p.arrows;
      const tip = pointOn(g, t);
      const [ux, uy] = headingOn(g, t);
      const back: Vec = [tip[0] - ux * size, tip[1] - uy * size];
      const half = size * 0.55;
      heads.push(
        polygon(
          [
            tip,
            [back[0] - uy * half, back[1] + ux * half],
            [back[0] + uy * half, back[1] - ux * half],
          ],
          { key: `a${k}`, fill: p.color, stroke: null },
        ),
      );
    }
    out.push(group({ key: "arrows" }, heads));
  }
  return out;
}

export const Orbit = component({
  describe:
    'A circle or ellipse round its own middle, whole or from one angle to another: a planet\'s path round its sun, a moon\'s round its planet, an electron\'s shell. r is its radius; squash (0 to 1) flattens it into an ellipse, as an orbit seen from the side; from and to are degrees (0 to the right, 90 at the top), whole by default; direction: counterclockwise (the default, as the planets go seen from the north) or clockwise. Place it with {"origin": "sun"} to center it on a node. Its path is keyed "path" and runs from "from" in its direction, so a node placed {"along": "orbit.path", "param": "t"} rides it, t from 0 to 1 once round (and on round past 1); add "orient": true to turn the rider along it. color, width, dash; arrows: how many arrowheads show the way round. Anchors: start, end, and at0, at90, at180 and at270, its points at those degrees (squashed, at90 is its far side and at270 its near).',
  props,
  render: (p: Props) => drawOrbit(p),
  anchors: (p: Props) => {
    const g = ringOf(p);
    // The points at 0, 90, 180 and 270 degrees, on the whole ellipse
    // whatever "from" and "to" draw: where a seasons diagram puts its
    // equinoxes and solstices, and how a Planet riding it reads its
    // depth (planet.ts).
    const at = (deg: number): Vec => [
      g.rx * libm.cos((deg * Math.PI) / 180),
      g.ry * libm.sin((deg * Math.PI) / 180),
    ];
    return {
      start: pointOn(g, 0),
      end: pointOn(g, 1),
      at0: at(0),
      at90: at(90),
      at180: at(180),
      at270: at(270),
    };
  },
});
