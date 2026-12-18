import fs from "node:fs";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox } from "../src/mark.ts";
import { HEAVY, ON_EDGE, ROUND } from "../src/outline.ts";
import { contains, markLines, regionOf, visible } from "../src/region.ts";
import { createShaper, FONT_FILES } from "../src/shape.ts";
import type { Shaper } from "../src/shape.ts";

const fontDir = new URL("../fonts/", import.meta.url);

let shared: Promise<Shaper> | undefined;

/** One shaper for every test in a process: fonts load once. */
export function testShaper(): Promise<Shaper> {
  shared ??= createShaper({
    loadMathEngine: () => import("../src/math-engine.ts"),
    fonts: Object.fromEntries(
      Object.entries(FONT_FILES).map(([face, file]) => [
        face,
        new Uint8Array(fs.readFileSync(new URL(file, fontDir))),
      ]),
    ),
  });
  return shared;
}

/** The key of the topmost fill drawn at a point, if any. */
export function topAt(f: Frame, [x, y]: Vec): string | undefined {
  return f.marks.findLast((m) => {
    const b = exactMarkBox(m);
    return (
      m.fill !== null &&
      x > b.x0 &&
      x < b.x1 &&
      y > b.y0 &&
      y < b.y1 &&
      markLines(m).reduce((odd, r) => {
        for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
          const [xi, yi, xj, yj] = [r[i]!, r[i + 1]!, r[j]!, r[j + 1]!];
          if (
            yi > y !== yj > y &&
            x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
          ) {
            odd = !odd;
          }
        }
        return odd;
      }, false)
    );
  })?.key;
}

/** How far a point is from a polyline. */
function away(r: Float64Array, [x, y]: Vec): number {
  let best = Infinity;
  for (let i = 2; i + 1 < r.length; i += 2) {
    const [x0, y0, x1, y1] = [r[i - 2]!, r[i - 1]!, r[i]!, r[i + 1]!];
    const d2 = (x1 - x0) ** 2 + (y1 - y0) ** 2;
    const t =
      d2 === 0
        ? 0
        : Math.min(
            1,
            Math.max(0, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / d2),
          );
    best = Math.min(
      best,
      Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)),
    );
  }
  return best;
}

/**
 * What a reader sees of a node at a point: the topmost of its marks whose
 * fill or line is drawn there, through its clips. A line too thin to read
 * as a part of its own (`HEAVY`), a thread across what lies under it, is
 * seen through, but for one of the marks `named`.
 */
export function drawnAt(
  f: Frame,
  node: string,
  p: Vec,
  named: (m: Mark) => boolean = () => true,
): Mark | undefined {
  return f.marks.findLast((m) => {
    if (m.node !== node || m.opacity < 0.4 || !visible(m, p[0], p[1])) {
      return false;
    }
    const b = exactMarkBox(m);
    const w = m.stroke === null ? 0 : m.width / 2;
    if (
      p[0] < b.x0 - w ||
      p[0] > b.x1 + w ||
      p[1] < b.y0 - w ||
      p[1] > b.y1 + w
    ) {
      return false;
    }
    const region = m.fill === null ? null : regionOf(m, b);
    return (
      (region !== null && contains(region, p[0], p[1])) ||
      (w > 0 &&
        (m.width >= HEAVY || named(m)) &&
        markLines(m).some((r) => away(r, p) <= w + 1e-6))
    );
  });
}

/**
 * The labels of a Callouts that end on something else: each label whose
 * leader's end, the dot, has another part of the node than the one it
 * names drawn on top of it there, and what that is. `parts` are the
 * labels' parts, by the labels' keys. `made` lists, for a part, the parts
 * it is made of that are keyed apart, as a cut cap is its flesh: to end on
 * one is to end on it. `thin` lists those narrower than a dot all along,
 * which lies on what is beside them wherever it ends.
 */
export function misnamed(
  f: Frame,
  callouts: string,
  node: string,
  parts: readonly string[],
  made: Readonly<Record<string, readonly string[]>> = {},
  thin: readonly string[] = [],
): string[] {
  return parts.flatMap((part) => {
    const line = f.marks.find(
      (m) =>
        m.node === callouts && m.key.startsWith(`${callouts}/${part}/leader`),
    );
    if (line === undefined) {
      return [`${part}: no leader`];
    }
    const [x, y] = markLines(line)[0]!;
    const on = [part, ...(made[part] ?? [])];
    const named = (m: Mark): boolean =>
      m.key.split("/").some((k) => on.includes(k));
    // A hair from the end too: on the part's own edge, the dot is on it.
    const hair = line.width * ON_EDGE;
    const tops = [[0, 0] as const, ...ROUND].map(([dx, dy]) =>
      drawnAt(f, node, [x! + hair * dx, y! + hair * dy], named),
    );
    const top = tops.find((m) => m !== undefined && named(m));
    if (top === undefined) {
      return [`${part}: on ${tops[0]?.key ?? "nothing"}`];
    }
    // Nor does half its dot lie on what is drawn over the part, where the
    // dot would lie clear of that, or only graze it, elsewhere on the part:
    // a sliver narrower than the dot has no such place.
    const dot = f.marks.find((m) => m.key === `${callouts}/${part}/dot`);
    const b = dot === undefined ? undefined : exactMarkBox(dot);
    const r = b === undefined ? 0 : (b.x1 - b.x0) / 2;
    const over = (p: Vec): Mark[] =>
      Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6;
        const at: Vec = [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)];
        return drawnAt(f, node, at, named);
      }).filter(
        (m): m is Mark =>
          m !== undefined &&
          !named(m) &&
          f.marks.indexOf(m) > f.marks.indexOf(top),
      );
    const there = over([x!, y!]);
    if (there.length < 6 || thin.includes(part)) {
      return [];
    }
    const room = f.marks
      .filter((m) => m.node === node && named(m))
      .some((m) => {
        const q = exactMarkBox(m);
        return Array.from({ length: 24 * 24 }, (_, i): Vec => [
          q.x0 + ((q.x1 - q.x0) * ((i % 24) + 0.5)) / 24,
          q.y0 + ((q.y1 - q.y0) * (Math.floor(i / 24) + 0.5)) / 24,
        ]).some((p) => {
          const at = drawnAt(f, node, p, named);
          return at !== undefined && named(at) && over(p).length <= 2;
        });
      });
    return room ? [`${part}: its dot on ${there[0]!.key}`] : [];
  });
}
