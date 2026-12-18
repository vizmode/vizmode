import fs from "node:fs";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { exactMarkBox } from "../src/mark.ts";
import { markLines } from "../src/region.ts";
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
