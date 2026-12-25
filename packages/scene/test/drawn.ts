/**
 * What a component draws, measured: its frame at given props, the marks
 * of a part, whether a point is on one, and the words it writes. Shared
 * by the tests of the pictures of Earth and its life.
 */

import { testShaper } from "./fixtures.ts";
import type { Element } from "../src/draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { transformPath } from "../src/path.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

/** The counts from 0 to `last`, `per` steps to each. */
export const counts = (last: number, per = 1): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);

const frames = new Map<string, Frame>();
export function draw(use: string, props: Record<string, unknown>): Frame {
  const key = `${use} ${JSON.stringify(props)}`;
  const made =
    frames.get(key) ??
    evaluateScene(
      {
        name: "t",
        nodes: [{ id: "n", use, props, place: [{ origin: [0, 0] }] }],
        params: {},
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
    );
  frames.set(key, made);
  return made;
}
export const issues = (f: Frame): string[] => f.issues.map(formatIssue);
export const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

/** A mark's outlines, its curves walked in short steps, where the frame draws them. */
export function outlines(m: Mark): Vec[][] {
  return transformPath(m.path, m.matrix).map(({ pts }) => {
    const out: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        const on = (d: 0 | 1): number =>
          (1 - t) ** 3 * pts[i + d]! +
          3 * t * (1 - t) ** 2 * pts[i + 2 + d]! +
          3 * t * t * (1 - t) * pts[i + 4 + d]! +
          t ** 3 * pts[i + 6 + d]!;
        out.push([on(0), on(1)]);
      }
    }
    return out;
  });
}
/** Whether a point is on a mark: in its fill, or on its line. */
export const inside = (m: Mark, p: Vec): boolean =>
  outlines(m).some(
    (o) =>
      (m.fill !== null && insidePolygon(o, p)) ||
      (m.stroke !== null &&
        o.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < m.width / 2)),
  );

/**
 * Whether a mark's ink covers a point as it is drawn, by the nonzero rule
 * a fill is painted with: a hole wound the other way round is not ink.
 */
export const covers = (m: Mark, p: Vec): boolean => {
  const os = outlines(m);
  if (
    m.stroke !== null &&
    os.some((o) =>
      o.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < m.width / 2),
    )
  ) {
    return true;
  }
  if (m.fill === null) {
    return false;
  }
  let winding = 0;
  for (const o of os) {
    for (let i = 0; i < o.length; i++) {
      const [a, b] = [o[i]!, o[(i + 1) % o.length]!];
      const cross =
        (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
      if (a[1] <= p[1] && b[1] > p[1] && cross > 0) {
        winding += 1;
      } else if (a[1] > p[1] && b[1] <= p[1] && cross < 0) {
        winding -= 1;
      }
    }
  }
  return winding !== 0;
};

/** The words a drawing writes, by key. */
export function words(
  els: readonly Element[],
  out = new Map<string, string>(),
): Map<string, string> {
  for (const e of els) {
    if (e.kind === "text") {
      out.set(e.key ?? "", e.text);
    } else if (e.kind === "group") {
      words(e.children, out);
    }
  }
  return out;
}

/**
 * The labels of a component at a count that don't end on what they name:
 * the part's own ink must be there, and nothing as solid over it, since a
 * picture still to come is faint, and one going fades over the next.
 */
export function labelsAstray(
  use: string,
  course: number,
  also: Record<string, unknown> = {},
): string[] {
  const f = draw(use, { course, ...also });
  const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
  const component = STANDARD_COMPONENTS.get(use)!;
  const named = component.anchors!(
    component.props.parse({ course, ...also }),
    {} as never,
  );
  const all = Object.keys(named).filter((k) => keys.has(k));
  if (all.length < 2) {
    return [`${use} ${course} names only ${all.join(" ")}`];
  }
  return all.flatMap((part) => {
    const at = f.nodes.get("n")!.anchors[part]!;
    const own = marksOf(f, part);
    const i = f.marks.findLastIndex(
      (m) => own.includes(m) && m.opacity > 0.05 && inside(m, at),
    );
    const over = f.marks.find(
      (m, k) =>
        k > i &&
        !own.includes(m) &&
        m.opacity >= (f.marks[i]?.opacity ?? 0) &&
        covers(m, at),
    );
    return i < 0
      ? [`${use} ${course} ${part} has no ink there`]
      : over === undefined
        ? []
        : [`${use} ${course} ${part} is under ${over.key}`];
  });
}

/**
 * What is wrong with how a component refuses a count outside its course,
 * and with what it says of each part a count doesn't draw: the count it
 * sends its reader to must draw the part. A part drawn only with
 * another prop, 'is drawn with "enzymes": true', must be drawn with it
 * at some count.
 */
export function refusalsAstray(use: string, last: number): string[] {
  const component = STANDARD_COMPONENTS.get(use)!;
  const keysAt = (
    course: number,
    also: Record<string, unknown> = {},
  ): ReadonlySet<string> =>
    drawnKeys(
      component.render(component.props.parse({ ...also, course }), {} as never),
    );
  const out = [-0.1, last + 0.1].flatMap((course) => {
    const [said = ""] = issues(draw(use, { course }));
    return /prop "course"/.test(said) &&
      new RegExp(`from 0, .* to ${last}, .*not ${course}`).test(said)
      ? []
      : [`${course}: ${said}`];
  });
  const drawn = counts(last).map((k) => keysAt(k));
  for (const course of counts(last)) {
    const absent = component.absent!(
      component.props.parse({ course }),
      {} as never,
    );
    for (const [part, why] of Object.entries(absent)) {
      const other = /is drawn with "(\w+)": (true|false|\d+)/.exec(why);
      if (other !== null && other[1] !== "course") {
        const also = { [other[1]!]: JSON.parse(other[2]!) as unknown };
        if (!counts(last).some((k) => keysAt(k, also).has(part))) {
          out.push(`${use} ${course} ${part}: ${why}`);
        }
        continue;
      }
      const to = /"course" (\d)/.exec(why);
      if (
        !/[a-z]/.test(why) ||
        drawn[course]!.has(part) ||
        !drawn.some((k) => k.has(part)) ||
        (to !== null && !drawn[Number(to[1])]!.has(part))
      ) {
        out.push(`${use} ${course} ${part}: ${why}`);
      }
    }
  }
  return out;
}
