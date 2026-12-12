/**
 * Duct: a tube that something travels down, in named sections, each of
 * its own width and color: an oviduct, a gut, a pipeline, a river with
 * its reaches, a packet's route through a network, a product's line
 * through a factory.
 *
 * The tube is one smooth curve through every section's points, so it
 * bends without a kink where one section gives way to the next. What
 * travels it is placed by `@duct.at(s)`, where s counts sections: 2.5
 * is halfway along the third, by length along the curve, whatever the
 * sections' lengths. So one param walks a thing down a duct whose
 * sections are as long as they need to be drawn, and the param's value
 * says which section it is in.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { RenderError } from "./flatten.ts";
import * as P from "./path.ts";

const point = z.tuple([z.number(), z.number()]);

const sectionSchema = z.object({
  /** The section's name, which keys it: "duct.magnum". */
  name: z.string().regex(/^[A-Za-z_][\w-]*$/, {
    message: "a name of letters, digits, _ and -, starting with a letter",
  }),
  /**
   * The points the tube passes through in this section, ending where
   * the section ends. The first section's first point is where the
   * tube begins; each later section begins where the one before ends.
   */
  points: z.array(point).min(1),
  width: z.number().positive().default(0.3),
  color: z.string().default("blue"),
});

const props = z.object({
  sections: z.array(sectionSchema).min(1),
  /**
   * The channel down the middle, as a share of each section's width,
   * drawn darker so the tube reads as hollow; 0 draws it solid.
   */
  lumen: z.number().min(0).max(1).default(0.45),
});

type Props = z.infer<typeof props>;

/** Anchors along each section for `@duct.at(s)`, equally spaced by length. */
const PER = 16;

/** Points sampled along each cubic of the curve, to measure its length. */
const STEPS = 24;

/** A section's run of the curve, sampled, with its length so far. */
interface Run {
  readonly points: readonly Vec[];
  /** The length along the run to each point. */
  readonly along: readonly number[];
}

/**
 * The curve through every section's points, cut into one run per
 * section. The curve is drawn through all the points at once, so the
 * tangent carries across each join.
 */
function runs(p: Props): Run[] {
  const all: Vec[] = [];
  const ends: number[] = [];
  for (const s of p.sections) {
    for (const q of s.points) {
      const last = all.at(-1);
      // A point repeated where one section ends and the next begins
      // would stall the curve there.
      if (last === undefined || last[0] !== q[0] || last[1] !== q[1]) {
        all.push(q);
      }
    }
    ends.push(all.length - 1);
  }
  const pts = P.smooth(all)[0]?.pts ?? [all[0]![0], all[0]![1]];
  // The point at t along cubic i, which runs from point i to i + 1.
  const at = (i: number, t: number): Vec => {
    const o = i * 6;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    return [
      a * pts[o]! + b * pts[o + 2]! + c * pts[o + 4]! + d * pts[o + 6]!,
      a * pts[o + 1]! + b * pts[o + 3]! + c * pts[o + 5]! + d * pts[o + 7]!,
    ];
  };
  const out: Run[] = [];
  let from = 0;
  for (const end of ends) {
    const points: Vec[] = [all[from]!];
    for (let i = from; i < end; i++) {
      for (let k = 1; k <= STEPS; k++) {
        points.push(at(i, k / STEPS));
      }
    }
    const along = [0];
    for (let k = 1; k < points.length; k++) {
      const [a, b] = [points[k - 1]!, points[k]!];
      along.push(along[k - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    out.push({ points, along });
    from = end;
  }
  return out;
}

/** The point a share f of the way along a run, by length. */
function walk(run: Run, f: number): Vec {
  const total = run.along.at(-1)!;
  if (total <= 0) {
    return run.points[0]!;
  }
  const want = Math.min(1, Math.max(0, f)) * total;
  let k = 1;
  while (k < run.along.length - 1 && run.along[k]! < want) {
    k++;
  }
  const [a, b] = [run.points[k - 1]!, run.points[k]!];
  const span = run.along[k]! - run.along[k - 1]!;
  const t = span > 0 ? (want - run.along[k - 1]!) / span : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export const Duct = component({
  describe:
    'A tube in named sections, each its own width and color, that something travels down. It draws any passage: an oviduct, a gut, a pipeline, a river\'s reaches, a route through a factory. sections: [{"name": "magnum", "points": [[x, y], …], "width": 0.36, "color": "blue"}, …]: one smooth curve through every section\'s points, the first section starting at its first point and each later one where the one before ends. @duct.at(s) is the point s sections along, by length: 2.5 is halfway along the third, held at the ends below 0 and past the last, so one param walks a node down it ({"origin": {"$": "@duct.at(s)"}}). Each section is a part by its name ("duct.magnum") for Callouts, focus and pulse; anchors start and end. lumen: the darker channel down the middle, as a share of the width (0 for solid). Drawn where its points are: give it no place, or place it whole.',
  props,
  indexed: { at: { prefix: "at", per: PER, hold: true } },
  render: (p) => {
    const seen = new Set<string>();
    p.sections.forEach((s, i) => {
      if (seen.has(s.name)) {
        throw new RenderError(
          `two sections are named "${s.name}"; each section's name keys it, so give each its own`,
          `sections[${i}].name`,
        );
      }
      seen.add(s.name);
    });
    const rs = runs(p);
    const out: Element[] = [];
    p.sections.forEach((s, i) => {
      const run = rs[i]!;
      const d = P.polyline(run.points);
      const children: Element[] = [
        path(d, { key: "wall", color: s.color, width: s.width, fill: null }),
      ];
      if (p.lumen > 0) {
        children.push(
          path(d, {
            key: "lumen",
            color: "background",
            width: s.width * p.lumen,
            fill: null,
            opacity: 0.55,
          }),
        );
      }
      out.push(group({ key: s.name }, children));
    });
    return out;
  },
  anchors: (p) => {
    const rs = runs(p);
    const out: Record<string, Vec> = {
      start: rs[0]!.points[0]!,
      end: rs.at(-1)!.points.at(-1)!,
    };
    rs.forEach((run, i) => {
      for (let k = i === 0 ? 0 : 1; k <= PER; k++) {
        out[`at${i * PER + k}`] = walk(run, k / PER);
      }
    });
    return out;
  },
});
