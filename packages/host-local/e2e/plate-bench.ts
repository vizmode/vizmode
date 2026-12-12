/**
 * #217's measurement, run on a branch and on its base: a plate turned by
 * an animate on a flat world map, the same with the moving plate on a
 * second Map overlaid (the old workaround), a line drawn on over a world
 * map, and a turning globe. For each: the check's frame-cost warning
 * and, timed, what evaluating one frame takes as the param moves.
 *
 *   node packages/host-local/e2e/plate-bench.ts
 */

import { Session } from "@vizmode/core";
import type { SceneNode } from "@vizmode/scene";
import {
  STANDARD_COMPONENTS,
  evaluateScene,
  paramsReadBy,
  paramsReadByProps,
} from "@vizmode/scene";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "../test/temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-plate-bench-");

const AFRICA = [
  [-17, 15],
  [-5, 36],
  [10, 37],
  [32, 31],
  [43, 12],
  [51, 11],
  [40, -15],
  [20, -35],
  [12, -5],
  [9, 4],
];

const plate = (angle: unknown) => ({
  africa: {
    points: AFRICA,
    label: "Africa",
    rotate: { pole: [-20, 75], angle },
  },
});

interface Case {
  readonly nodes: (a: unknown) => SceneNode[];
}

const CASES: Record<string, Case> = {
  plate: {
    nodes: (a) => [
      {
        id: "world",
        use: "Map",
        props: { width: 12, rivers: true, territories: plate(a) },
      },
    ],
  },
  overlay: {
    nodes: (a) => [
      { id: "world", use: "Map", props: { width: 12, rivers: true } },
      {
        id: "plates",
        use: "Map",
        props: {
          width: 12,
          land: false,
          coast: false,
          sea: false,
          lakes: false,
          territories: plate(a),
        },
        place: { origin: "world" },
      },
    ],
  },
  line: {
    nodes: (a) => [
      {
        id: "world",
        use: "Map",
        props: {
          width: 12,
          rivers: true,
          lines: {
            route: {
              points: [
                [139.7, 35.7],
                [-122.4, 37.8],
              ],
              geodesic: true,
              drawn: typeof a === "number" ? a / 60 : { $: "a / 60" },
            },
          },
        },
      },
    ],
  },
  globe: {
    nodes: (a) => [
      {
        id: "world",
        use: "Map",
        props: {
          projection: "globe",
          width: 7,
          center: [typeof a === "number" ? a : { $: "a" }, 20],
        },
      },
    ],
  },
};

let counter = 0;

async function warnings(c: Case): Promise<readonly string[]> {
  const id = `b${++counter}`;
  const s = await Session.open(
    id,
    localHost({ session: id, shaper, tts: null, root }),
  );
  const r = await s.draft({
    draft: true,
    params: { a: { value: 0, min: 0, max: 60 } },
    script: [
      ...c.nodes({ $: "a" }).map((n) => ({ add: n })),
      { say: "Africa swings north and east across the map." },
      { animate: "a", to: 60, over: "line" },
    ],
  });
  if (!r.ok) {
    throw new Error(r.errors.join("\n"));
  }
  return r.warnings.filter((w) => w.includes("renders again every frame"));
}

/** Milliseconds a frame, the median of `n` frames as the param moves. */
function timed(c: Case, n: number): number {
  const times: number[] = [];
  for (let i = 0; i < n + 20; i++) {
    const a = (i * 60) / (n + 20);
    const t0 = performance.now();
    evaluateScene(
      {
        name: "bench",
        nodes: c.nodes({ $: "a" }),
        params: { a: { value: a } },
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
      { lint: false },
    );
    if (i >= 20) {
      times.push(performance.now() - t0);
    }
  }
  times.sort((x, y) => x - y);
  return times[Math.floor(times.length / 2)]!;
}

/**
 * What the check counts of the renders that run again as "a" moves, and
 * the phone time it models (frame-cost.ts's rates: 100 ns a step, 180 a
 * cell, 80 a number, times 4).
 */
function modeled(c: Case): string {
  const nodes = c.nodes({ $: "a" });
  const f = evaluateScene(
    { name: "bench", nodes, params: { a: { value: 30 } }, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
  let size = 0;
  let ms = 0;
  const each: string[] = [];
  for (const [id, costs] of f.renders ?? []) {
    const node = nodes.find((n) => n.id === id)!;
    for (const k of costs) {
      const reads =
        k.part === undefined
          ? paramsReadBy(node, new Map())
          : paramsReadByProps(node, k.props ?? []);
      const again = reads.has("a") || k.params.includes("a");
      const t = (4 * (k.ticks * 100 + k.cells * 180 + k.size * 80)) / 1e6;
      const what = k.part === undefined ? id : `${id}/${k.part}`;
      each.push(`${what} ${k.size}${again ? " again" : ""}`);
      if (again) {
        size += k.size;
        ms += t;
      }
    }
  }
  const total = size.toLocaleString("en-US");
  return `${total} numbers drawn again, ${ms.toFixed(1)} ms on a mid phone (${each.join("; ")})`;
}

for (const [name, c] of Object.entries(CASES)) {
  const w = await warnings(c);
  const ms = timed(c, 120);
  console.log(`${name}: ${ms.toFixed(2)} ms a frame (median of 120, M1 Max)`);
  console.log(`  ${modeled(c)}`);
  for (const line of w) {
    console.log(`  ${line}`);
  }
  if (w.length === 0) {
    console.log("  no frame-cost warning");
  }
}
