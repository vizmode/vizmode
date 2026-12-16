/**
 * The check's warning of renders too costly to run every frame (#199),
 * on the two cases the reports met, rebuilt: a two-slit field of 9,600
 * cells computed in a component's render, and a truss solved in one.
 * The cost is counted, not timed, so the warning says the same on
 * every run, however busy the machine.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-frame-cost-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `f${++counter}`;
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

/** The warnings a check of the beat gives. */
async function warned(beat: object): Promise<readonly string[]> {
  const s = await session();
  const r = await s.draft({ ...beat, draft: true });
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r.warnings;
}

const slow = (lines: readonly string[]) =>
  lines.filter((l) => l.includes("renders again every frame"));

/** Two slits' waves, 120 by 80 cells, computed in render. */
const SLIT_FIELD = `import { component, z, raster } from "vizmode";
export default component({
  props: z.object({ d: z.number().default(1.2), phase: z.number().default(0) }),
  render(p) {
    const values = [];
    for (let j = 0; j < 80; j++) {
      const y = 2 - (j + 0.5) / 20;
      const row = [];
      for (let i = 0; i < 120; i++) {
        const x = (i + 0.5) / 20 + 0.3;
        const r1 = Math.hypot(x, y - p.d / 2);
        const r2 = Math.hypot(x, y + p.d / 2);
        row.push(Math.cos(18 * r1 - p.phase) + Math.cos(18 * r2 - p.phase));
      }
      values.push(row);
    }
    return raster(values, { key: "field", width: 6, colormap: "diverging", smooth: true });
  },
  bounds() { return [-3, -2, 3, 2]; },
});`;

/** A dot a clock carries across. */
const PHOTON = `import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ t: z.number() }),
  render(p) { return circle(0.1, { key: "dot", at: [-3 + ((p.t * 2) % 6), 0] }); },
  bounds() { return [-3.2, -0.2, 3.2, 0.2]; },
});`;

/** A Pratt truss solved in render, 26 by 26, its members colored by force. */
const TRUSS = `import { component, z, line, circle, group } from "vizmode";

type V = [number, number];
const NODES: V[] = [];
for (let i = 0; i < 7; i++) NODES.push([-6 + 2 * i, 0]);
for (let i = 0; i < 6; i++) NODES.push([-5 + 2 * i, 2]);
const MEMBERS: [number, number][] = [];
for (let i = 0; i < 6; i++) MEMBERS.push([i, i + 1]);
for (let i = 0; i < 5; i++) MEMBERS.push([7 + i, 8 + i]);
for (let i = 0; i < 6; i++) {
  MEMBERS.push([i, 7 + i]);
  MEMBERS.push([i + 1, 7 + i]);
}
const FIXED = [0, 1, 13];

function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) {
      if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    }
    const t = A[c]!;
    A[c] = A[piv]!;
    A[piv] = t;
    const tb = b[c]!;
    b[c] = b[piv]!;
    b[piv] = tb;
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / A[c]![c]!;
      for (let k = c; k < n; k++) A[r]![k] = A[r]![k]! - f * A[c]![k]!;
      b[r] = b[r]! - f * b[c]!;
    }
  }
  const x: number[] = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let k = r + 1; k < n; k++) s -= A[r]![k]! * x[k]!;
    x[r] = s / A[r]![r]!;
  }
  return x;
}

export default component({
  describe: "A Pratt truss whose members are colored by force, solved in render (26 by 26).",
  props: z.object({ load: z.number().default(0), mag: z.number().default(1) }),
  render(p) {
    const n = NODES.length * 2;
    const K: number[][] = [];
    for (let i = 0; i < n; i++) K.push(new Array(n).fill(0));
    for (const [a, b] of MEMBERS) {
      const [x1, y1] = NODES[a]!;
      const [x2, y2] = NODES[b]!;
      const L = Math.hypot(x2 - x1, y2 - y1);
      const c = (x2 - x1) / L;
      const s = (y2 - y1) / L;
      const k = [c * c, c * s, s * s];
      const dofs = [2 * a, 2 * a + 1, 2 * b, 2 * b + 1];
      const local = [
        [k[0]!, k[1]!, -k[0]!, -k[1]!],
        [k[1]!, k[2]!, -k[1]!, -k[2]!],
        [-k[0]!, -k[1]!, k[0]!, k[1]!],
        [-k[1]!, -k[2]!, k[1]!, k[2]!],
      ];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          K[dofs[i]!]![dofs[j]!] = K[dofs[i]!]![dofs[j]!]! + local[i]![j]! / L;
        }
      }
    }
    const f: number[] = new Array(n).fill(0);
    const xl = Math.max(-6, Math.min(6, p.load));
    const i0 = Math.min(5, Math.floor((xl + 6) / 2));
    const u = (xl + 6) / 2 - i0;
    f[2 * i0 + 1] = f[2 * i0 + 1]! - p.mag * (1 - u);
    f[2 * (i0 + 1) + 1] = f[2 * (i0 + 1) + 1]! - p.mag * u;
    for (const d of FIXED) {
      for (let j = 0; j < n; j++) {
        K[d]![j] = 0;
        K[j]![d] = 0;
      }
      K[d]![d] = 1;
      f[d] = 0;
    }
    const disp = solve(K, f);
    const out = MEMBERS.map(([a, b], m) => {
      const [x1, y1] = NODES[a]!;
      const [x2, y2] = NODES[b]!;
      const L = Math.hypot(x2 - x1, y2 - y1);
      const c = (x2 - x1) / L;
      const s = (y2 - y1) / L;
      const force =
        (c * (disp[2 * b]! - disp[2 * a]!) + s * (disp[2 * b + 1]! - disp[2 * a + 1]!)) / L;
      return line(NODES[a]!, NODES[b]!, {
        key: "m" + m,
        width: 0.05 + Math.min(0.15, Math.abs(force) * 0.03),
        color: force > 0 ? "red" : "blue",
      });
    });
    return [
      group({ key: "members" }, out),
      circle(0.15, { key: "load", at: [xl, -0.3], fill: "yellow", stroke: null }),
    ];
  },
  bounds() {
    return [-6.3, -0.6, 6.3, 2.3];
  },
});
`;

function slit(phase: object | number): object {
  return {
    params: {
      t: { value: 0, clock: true },
      d: { value: 1.2, min: 0.4, max: 2 },
    },
    library: { SlitField: SLIT_FIELD, Photon: PHOTON },
    script: [
      {
        add: {
          id: "field",
          use: "SlitField",
          props: { d: { $: "d" }, phase },
          place: { at: "center", offset: [0, 0.6] },
        },
      },
      {
        add: {
          id: "photon",
          use: "Photon",
          props: { t: { $: "t" } },
          place: { at: "center", offset: [0, -2.4] },
        },
      },
      {
        say: "Light from two slits lands on the screen in bright and dark bands.",
      },
    ],
  };
}

void suite("renders too costly for every frame", () => {
  void test("a field a clock moves is named, with what it reads and what it costs", async () => {
    const lines = slow(await warned(slit({ $: "t * 4" })));
    assert.equal(lines.length, 1, lines.join("\n"));
    const line = lines[0]!;
    assert.match(
      line,
      /^node "field": SlitField renders again every frame because it reads the clock "t"/,
    );
    assert.match(line, /9,600 raster cells/);
    assert.match(line, /steps of its code/);
    assert.match(line, /on a mid phone/);
    assert.match(line, /4\.0 ms a frame leaves for renders/);
    assert.match(line, /sample fewer cells/);
    assert.match(line, /give what changes every frame a node of its own/);
  });

  void test("the same field off the clock, beside a dot on it, is drawn once and not warned of", async () => {
    assert.deepEqual(slow(await warned(slit(0))), []);
  });

  void test("says the same on every run", async () => {
    const a = slow(await warned(slit({ $: "t * 4" })));
    const b = slow(await warned(slit({ $: "t * 4" })));
    assert.deepEqual(a, b);
  });

  void test("a standard Raster a clock moves is weighed by its cells", async () => {
    const ripple = (grid: [number, number]) => ({
      params: { t: { value: 0, clock: true } },
      script: [
        {
          add: {
            id: "ripple",
            use: "Raster",
            props: {
              f: "cos(6 * sqrt(x^2 + y^2) - 4 * t)",
              x: [-3, 3],
              y: [-2, 2],
              grid,
              width: 6,
              colormap: "diverging",
              range: [-1, 1],
            },
          },
        },
        { say: "A ripple spreads out from the middle, ring after ring." },
      ],
    });
    const fine = slow(await warned(ripple([120, 80])));
    assert.equal(fine.length, 1, fine.join("\n"));
    assert.match(
      fine[0]!,
      /^node "ripple": Raster renders again every frame because it reads the clock "t"/,
    );
    assert.doesNotMatch(fine[0]!, /steps of its code/);
    assert.deepEqual(slow(await warned(ripple([48, 32]))), []);
  });

  void test("a param an animate carries counts while it moves", async () => {
    const beat = slit(0);
    const lines = slow(
      await warned({
        ...beat,
        script: [
          ...(beat as { script: object[] }).script.slice(0, 2),
          { say: "Bring the slits closer, and the bands spread apart." },
          { animate: "d", to: 0.8 },
        ],
      }),
    );
    assert.equal(lines.length, 1, lines.join("\n"));
    assert.match(
      lines[0]!,
      /renders again every frame while an animate carries "d", which it reads/,
    );
  });

  void test("a truss solved afresh every frame, 26 by 26, costs less than the budget, and is not warned of", async () => {
    const lines = slow(
      await warned({
        params: { t: { value: 0, clock: true } },
        library: { Truss: TRUSS },
        script: [
          {
            add: {
              id: "truss",
              use: "Truss",
              props: { load: { $: "5 * sin(t)" } },
            },
          },
          { say: "The load swings back and forth, and the forces follow it." },
        ],
      }),
    );
    assert.deepEqual(lines, []);
  });
});

/** A Map an animate moves, by "a" from 0 to 60 over the line. */
function moved(props: object): object {
  return {
    params: { a: { value: 0, min: 0, max: 60 } },
    script: [
      { add: { id: "world", use: "Map", props } },
      { say: "Africa swings north and east across the map." },
      { animate: "a", to: 60, over: "line" },
    ],
  };
}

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

void suite("a map whose territories or lines move (#217)", () => {
  void test("a plate turning on a flat world map is drawn alone, and not warned of", async () => {
    const lines = slow(
      await warned(
        moved({
          width: 12,
          rivers: true,
          territories: {
            africa: {
              points: AFRICA,
              label: "Africa",
              rotate: { pole: [-20, 75], angle: { $: "a" } },
            },
          },
          lines: {
            route: {
              points: [
                [139.7, 35.7],
                [-122.4, 37.8],
              ],
              geodesic: true,
              drawn: { $: "a / 60" },
            },
          },
        }),
      ),
    );
    assert.deepEqual(lines, []);
  });

  void test("a globe turning with rivers and a grid is still weighed whole", async () => {
    const lines = slow(
      await warned(
        moved({
          projection: "globe",
          width: 7,
          center: [{ $: "a" }, 20],
          rivers: true,
          grid: 15,
        }),
      ),
    );
    assert.equal(lines.length, 1, lines.join("\n"));
    assert.match(
      lines[0]!,
      /^node "world": Map renders again every frame while an animate carries "a", which it reads/,
    );
  });
});

/** Polyps cut open, extending as "e" goes from 0 to 1 over the line. */
function polyps(n: number): object {
  return {
    params: { e: { value: 0, min: 0, max: 1 } },
    script: [
      ...Array.from({ length: n }, (_, i) => ({
        add: {
          id: `polyp${i}`,
          use: "Coral",
          props: {
            form: "brain",
            section: true,
            mood: "night",
            extend: { $: "e" },
          },
          place: { at: "center", offset: [-3 + 6 * i, 0] },
        },
      })),
      { say: "At night each polyp reaches its tentacles out of its cup." },
      { animate: "e", to: 1, over: "line" },
    ],
  };
}

void suite("a drawing posed each frame from kept shapes", () => {
  void test("is weighed by the shapes it builds anew, so one polyp passes and two do not", async () => {
    assert.deepEqual(slow(await warned(polyps(1))), []);
    const lines = slow(await warned(polyps(2)));
    assert.equal(lines.length, 2, lines.join("\n"));
    for (const line of lines) {
      assert.match(
        line,
        /^node "polyp[01]": Coral renders again every frame while an animate carries "e"/,
      );
      assert.match(line, /a drawing of [\d,]+ numbers/);
    }
  });
});
