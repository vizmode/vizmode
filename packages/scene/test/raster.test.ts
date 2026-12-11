import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { testShaper } from "./fixtures.ts";
import type { RGBA } from "../src/color.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
  toOklab,
} from "../src/color.ts";
import {
  COLORMAP_STEPS,
  colormapColor,
  colormapIndex,
  colormapPosition,
  colormapTable,
  customColoring,
  mixPremultiplied,
} from "../src/colormaps.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { compileNumeric, evaluate, parse } from "../src/expr.ts";
import type { Frame, Issue, Mark } from "../src/mark.ts";
import { encodePng, pngDataUrl } from "../src/png.ts";
import { niceTicks } from "../src/raster.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE } from "../src/std.ts";
import { frameToSvg } from "../src/svg.ts";
import { MorphCache, morphMark } from "../src/tween.ts";

const shaper = await testShaper();

function run(
  nodes: SceneNode[],
  params: Record<string, ParamDef> = {},
  values: Record<string, number> = {},
  library = STANDARD_COMPONENTS,
): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, library, shaper, { params: values });
}

function errors(f: Frame): Issue[] {
  return f.issues.filter((i) => i.severity === "error");
}

function rasterOf(f: Frame, key: string): Mark {
  const m = f.marks.find((m) => m.key === key);
  assert.ok(m?.raster !== undefined, `no raster mark ${key}`);
  return m;
}

/** The RGBA bytes of cell (i, j) of a raster mark, j from the top. */
function cell(m: Mark, i: number, j: number): number[] {
  const r = m.raster!;
  const k = 4 * (j * r.cols + i);
  return [...r.pixels.subarray(k, k + 4)];
}

function hex(c: number[]): string {
  return `#${c
    .slice(0, 3)
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** A PNG decoded by drawing it 1:1 with resvg. */
function decode(png: Uint8Array, w: number, h: number): Uint8Array {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image width="${w}" height="${h}" image-rendering="optimizeSpeed" href="data:image/png;base64,${Buffer.from(png).toString("base64")}"/></svg>`;
  return new Resvg(svg).render().pixels;
}

void suite("PNG encoding", () => {
  void test("a few colors go through a palette and decode to the same pixels", () => {
    const rgba = new Uint8Array([
      255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 255, 0, 0, 255,
    ]);
    const png = encodePng({ width: 2, height: 2, rgba });
    // Color type 3: indexed.
    assert.equal(png[25], 3);
    assert.deepEqual([...decode(png, 2, 2)], [...rgba]);
  });

  void test("more than 256 colors are written as RGBA", () => {
    const w = 20;
    const h = 20;
    const rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba.set([i % 256, Math.floor(i / 256) * 40, 7, 255], 4 * i);
    }
    const png = encodePng({ width: w, height: h, rgba });
    assert.equal(png[25], 6);
    assert.deepEqual([...decode(png, w, h)], [...rgba]);
  });

  void test("clear pixels stay clear through the palette's transparency", () => {
    const rgba = new Uint8Array([10, 20, 30, 255, 0, 0, 0, 0]);
    const out = decode(encodePng({ width: 2, height: 1, rgba }), 2, 1);
    assert.deepEqual([...out.subarray(0, 4)], [10, 20, 30, 255]);
    assert.equal(out[7], 0);
  });

  void test("a data: URL", () => {
    const url = pngDataUrl({
      width: 1,
      height: 1,
      rgba: new Uint8Array([1, 2, 3, 255]),
    });
    assert.match(url, /^data:image\/png;base64,iVBORw0KGgo/);
  });
});

void suite("colormaps", () => {
  void test("viridis and magma run between matplotlib's ends", () => {
    assert.equal(hex([...colormapTable("viridis").subarray(0, 4)]), "#440154");
    assert.equal(
      hex([...colormapTable("viridis").subarray(255 * 4, 256 * 4)]),
      "#fde725",
    );
    assert.equal(hex([...colormapTable("magma").subarray(0, 4)]), "#000004");
    assert.equal(
      hex([...colormapTable("magma").subarray(255 * 4, 256 * 4)]),
      "#fcfdbf",
    );
  });

  void test("the diverging map is clear at zero, whole at its ends, blue below and orange above", () => {
    const at = colormapPosition("diverging", -2, 1);
    // Centered on zero, stretched by the larger end.
    assert.equal(at(0), 0.5);
    assert.equal(at(-2), 0);
    assert.equal(at(2), 1);
    const table = colormapTable("diverging");
    assert.equal(table[4 * colormapIndex(at(0)) + 3], 0, "zero is clear");
    assert.equal(table[3], 255);
    assert.equal(table[255 * 4 + 3], 255);
    const low = colormapColor("diverging", 0);
    const high = colormapColor("diverging", 1);
    assert.ok(low[2] > low[0], "blue below zero");
    assert.ok(high[0] > high[2], "orange above");
  });

  void test("the diverging map's contrast with the page grows evenly with the value, on both themes' pages", () => {
    // As browsers and resvg composite, in sRGB; measured in Oklab. The
    // fitted curve is within 2% of even; 8-bit opacity adds under 0.5%.
    const TOLERANCE = 0.03;
    const table = colormapTable("diverging");
    const over = (k: number, page: RGBA): RGBA => {
      const a = table[4 * k + 3]! / 255;
      return [0, 1, 2].map(
        (j) => a * (table[4 * k + j]! / 255) + (1 - a) * page[j]!,
      ) as unknown as RGBA;
    };
    const distance = (x: RGBA, y: RGBA) => {
      const p = toOklab(x);
      const q = toOklab(y);
      return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    };
    const half = (COLORMAP_STEPS - 1) / 2;
    for (const page of [parseColor(BACKGROUND), parseColor(LIGHT_BACKGROUND)]) {
      for (const end of [0, COLORMAP_STEPS - 1]) {
        const full = distance(over(end, page), page);
        for (let k = 0; k < COLORMAP_STEPS; k++) {
          if (k < half !== end < half) {
            continue;
          }
          const size = Math.abs(k - half) / half;
          const share = distance(over(k, page), page) / full;
          assert.ok(
            Math.abs(share - size) <= TOLERANCE,
            `${share.toFixed(3)} at ${size.toFixed(3)}`,
          );
        }
      }
    }
    // Both ends contrast alike with both pages.
    for (const end of [0, COLORMAP_STEPS - 1]) {
      const c = colormapColor("diverging", end / (COLORMAP_STEPS - 1));
      for (const page of [BACKGROUND, LIGHT_BACKGROUND]) {
        const ratio = contrast(c, parseColor(page));
        assert.ok(ratio > 4 && ratio < 4.4, `${ratio} on ${page}`);
      }
    }
  });

  void test("a stop fading to clear keeps its neighbor's color, premultiplied", () => {
    const blue = parseColor("#3b6fd1");
    const half = mixPremultiplied(blue, [0, 0, 0, 0], 0.5);
    assert.ok(Math.abs(half[3] - 0.5) < 1e-9);
    for (let j = 0; j < 3; j++) {
      assert.ok(Math.abs(half[j]! - blue[j]!) < 1e-6, "no black mixed in");
    }
    const made = customColoring(
      [
        [-1, "#3b6fd1"],
        [0, "transparent"],
        [1, "#ffb347"],
      ],
      -1,
      1,
      parseColor,
    );
    assert.ok(typeof made !== "string");
    const k = 4 * colormapIndex(made.at(-0.5));
    assert.equal(hex([...made.table.subarray(k, k + 4)]), "#3b6fd1");
    assert.ok(Math.abs(made.table[k + 3]! - 128) <= 2);
    assert.equal(made.table[4 * colormapIndex(made.at(0)) + 3], 0);
  });

  void test("custom stops put each color at its value, or spread plain colors over the range", () => {
    const pairs = customColoring(
      [
        [-1, "#3b6fd1"],
        [0, "#000000"],
        [1, "#ffb347"],
      ],
      -5,
      5,
      parseColor,
    );
    assert.ok(typeof pairs !== "string");
    // At values: the range given does not move them.
    assert.equal(pairs.at(-1), 0);
    assert.equal(pairs.at(0), 0.5);
    assert.equal(pairs.at(3), 1);
    assert.deepEqual(pairs.span, [-1, 1]);
    assert.equal(hex([...pairs.table.subarray(0, 4)]), "#3b6fd1");
    assert.equal(hex([...pairs.table.subarray(255 * 4, 256 * 4)]), "#ffb347");
    const plain = customColoring(["#000000", "#ffffff"], 10, 20, parseColor);
    assert.ok(typeof plain !== "string");
    assert.equal(plain.at(15), 0.5);
    assert.equal(plain.span, undefined);
    for (const [stops, said] of [
      [["#000"], /at least two/],
      [["#000", [1, "#fff"]], /not some of each/],
      [
        [
          [1, "#000"],
          [0, "#fff"],
        ],
        /must rise/,
      ],
      [["#000", "nocolor"], /nocolor/],
    ] as const) {
      const made = customColoring(stops, 0, 1, parseColor);
      assert.ok(
        typeof made === "string" && said.test(made),
        JSON.stringify(made),
      );
    }
  });

  void test("positions hold at the ends, and values that are not finite have none", () => {
    const at = colormapPosition("viridis", 0, 10);
    assert.equal(at(-5), 0);
    assert.equal(at(15), 1);
    assert.ok(Number.isNaN(at(Number.NaN)));
  });
});

void suite("Raster", () => {
  void test("samples a formula at each cell's center, rows from the top, through the colormap", () => {
    const f = run([
      {
        id: "heat",
        use: "Raster",
        props: {
          f: "x",
          x: [0, 4],
          y: [0, 2],
          grid: [4, 2],
          range: [0, 4],
          colormap: "viridis",
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const m = rasterOf(f, "heat/field");
    assert.equal(m.raster!.cols, 4);
    assert.equal(m.raster!.rows, 2);
    // Cell 0 is centered at x = 0.5, an eighth of the range.
    const want = colormapColor("viridis", 0.125);
    assert.deepEqual(
      cell(m, 0, 1).slice(0, 3),
      want.slice(0, 3).map((v) => Math.round(v * 255)),
    );
    // Its proportions are the data's: 4 wide, 2 tall.
    const b = f.nodes.get("heat")!.box;
    assert.equal(b.x1 - b.x0, 4);
    assert.equal(b.y1 - b.y0, 2);
    assert.equal(m.trueColor, true);
  });

  void test("the top row is the top of the y range", () => {
    const f = run([
      {
        id: "r",
        use: "Raster",
        props: { f: "y", grid: [1, 2], range: [-1, 1] },
      },
    ]);
    const m = rasterOf(f, "r/field");
    assert.deepEqual(cell(m, 0, 0), [
      ...colormapColor("viridis", 0.75)
        .slice(0, 3)
        .map((v) => Math.round(v * 255)),
      255,
    ]);
  });

  void test("an image of values shows cells; a value that is not finite is clear", () => {
    const f = run([
      {
        id: "img",
        use: "Raster",
        props: {
          values: [
            [0, 1],
            [2, 3],
          ],
          colormap: "magma",
        },
      },
    ]);
    const m = rasterOf(f, "img/field");
    assert.equal(m.raster!.smooth, false);
    assert.equal(hex(cell(m, 0, 0)), "#000004");
    assert.equal(hex(cell(m, 1, 1)), "#fcfdbf");
    const holes = run([
      {
        id: "img",
        use: "Raster",
        props: { f: "sqrt(x)", x: [-1, 1], grid: [2, 1] },
      },
    ]);
    assert.equal(cell(rasterOf(holes, "img/field"), 0, 0)[3], 0);
  });

  void test("says what is wrong with values and formulas, naming the prop", () => {
    const issue = (props: Record<string, unknown>): Issue => {
      const f = run([{ id: "r", use: "Raster", props }]);
      const e = errors(f)[0];
      assert.ok(e !== undefined, JSON.stringify(props));
      return e;
    };
    const ragged = issue({ values: [[1, 2], [3]] });
    assert.equal(ragged.prop, "values");
    assert.match(ragged.message, /row 1 has 1 numbers and row 0 has 2/);
    assert.match(issue({}).message, /give "f", a formula in x and y/);
    assert.match(
      issue({ f: "x", values: [[1]] }).message,
      /"f" or "values", not both/,
    );
    const unknown = issue({ f: "x * k" });
    assert.equal(unknown.prop, "f");
    assert.match(
      unknown.message,
      /reads "k", which is not x or y, nor a param declared/,
    );
    assert.match(
      issue({ f: "sqrt(-1 - x * x)" }).message,
      /not a finite number anywhere/,
    );
    assert.match(issue({ f: "x", grid: 500 }).message, /200/);
  });

  void test("an animated param moves the field, and the node reads it even when the field is cached", () => {
    const params = { t: { value: 0, min: 0, max: 1 } };
    const nodes: SceneNode[] = [
      {
        id: "heat",
        use: "Raster",
        props: { f: "exp(-(x^2 + y^2) / (0.1 + t))", range: [0, 1], grid: 8 },
      },
    ];
    const a = run(nodes, params, { t: 0 });
    const b = run(nodes, params, { t: 0.5 });
    const again = run(nodes, params, { t: 0.5 });
    assert.notDeepEqual(
      rasterOf(a, "heat/field").raster!.pixels,
      rasterOf(b, "heat/field").raster!.pixels,
    );
    assert.deepEqual(
      rasterOf(b, "heat/field").raster!.pixels,
      rasterOf(again, "heat/field").raster!.pixels,
    );
    assert.ok(again.paramsRead.has("t"));
  });

  void test("named points are anchors in data coordinates", () => {
    const f = run([
      {
        id: "heat",
        use: "Raster",
        props: {
          f: "x",
          x: [0, 4],
          y: [0, 2],
          width: 8,
          points: { probe: { x: 1, y: 2 } },
        },
      },
    ]);
    assert.deepEqual(f.nodes.get("heat")!.anchors.probe, [-2, 2]);
  });

  void test("is drawn as one picture, its cells kept square when not smooth", () => {
    const f = run([
      { id: "a", use: "Raster", props: { f: "x * y", grid: 10 } },
      {
        id: "b",
        use: "Raster",
        props: { values: [[1, 2]] },
        place: { beside: "a" },
      },
    ]);
    const svg = frameToSvg(f);
    assert.equal(svg.match(/<image /g)?.length, 2);
    assert.equal(svg.match(/image-rendering="optimizeSpeed"/g)?.length, 1);
  });

  void test("morphs cell by cell between two of the same grid, and switches halfway between two that differ", () => {
    const one = rasterOf(
      run([
        { id: "r", use: "Raster", props: { values: [[0, 1]], range: [0, 1] } },
      ]),
      "r/field",
    );
    const two = rasterOf(
      run([
        { id: "r", use: "Raster", props: { values: [[1, 0]], range: [0, 1] } },
      ]),
      "r/field",
    );
    const mid = morphMark(one, two, 0.5, new MorphCache());
    for (let k = 0; k < 8; k++) {
      assert.equal(
        mid.raster!.pixels[k],
        Math.round(
          one.raster!.pixels[k]! +
            (two.raster!.pixels[k]! - one.raster!.pixels[k]!) * 0.5,
        ),
      );
    }
    const wide = rasterOf(
      run([{ id: "r", use: "Raster", props: { values: [[0, 1, 2]] } }]),
      "r/field",
    );
    assert.equal(
      morphMark(one, wide, 0.4, new MorphCache()).raster,
      one.raster,
    );
    assert.equal(
      morphMark(one, wide, 0.6, new MorphCache()).raster,
      wide.raster,
    );
  });

  void test("raster() draws values in a component's own drawing", () => {
    const Heat = component({
      props: z.object({}),
      render: () =>
        VIZMODE_MODULE.raster(
          [
            [0, 1],
            [1, 0],
          ],
          { key: "map", width: 2, colormap: "magma" },
        ),
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Heat", Heat]]);
    const f = run([{ id: "h", use: "Heat" }], {}, {}, library);
    assert.deepEqual(errors(f), []);
    const m = rasterOf(f, "h/map");
    assert.equal(hex(cell(m, 1, 0)), "#fcfdbf");
  });

  void test("colors a signed field by the author's stops, zero dark, troughs and crests both shown", () => {
    const f = run([
      {
        id: "wave",
        use: "Raster",
        props: {
          f: "x",
          x: [-1, 1],
          grid: [3, 1],
          colors: [
            [-1, "#3b6fd1"],
            [0, "#000000"],
            [1, "#ffb347"],
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const m = rasterOf(f, "wave/field");
    // Cells at x = -2/3, 0 and 2/3: two thirds of the way to each end.
    const [trough, still, crest] = [0, 1, 2].map((i) => cell(m, i, 0));
    assert.ok(Math.max(...still!.slice(0, 3)) <= 3, still!.join(", "));
    assert.ok(
      trough![2]! > trough![0]! && trough![2]! > 80,
      trough!.join(", "),
    );
    assert.ok(crest![0]! > crest![2]! && crest![0]! > 120, crest!.join(", "));
  });

  void test("says what is wrong with colors, naming the prop", () => {
    const f = run([
      {
        id: "wave",
        use: "Raster",
        props: { f: "x", colors: ["#000", [1, "#fff"]] },
      },
    ]);
    const e = errors(f)[0];
    assert.equal(e?.prop, "colors");
    assert.match(e?.message ?? "", /not some of each/);
  });

  void test("raster() takes colors too", () => {
    const Heat = component({
      props: z.object({}),
      render: () =>
        VIZMODE_MODULE.raster([[-1, 0, 1]], {
          key: "map",
          width: 3,
          colors: ["#0000ff", "#000000", "#ff0000"],
        }),
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Heat", Heat]]);
    const f = run([{ id: "h", use: "Heat" }], {}, {}, library);
    const m = rasterOf(f, "h/map");
    assert.equal(hex(cell(m, 0, 0)), "#0000ff");
    assert.equal(hex(cell(m, 2, 0)), "#ff0000");
  });
});

void suite("Colorbar", () => {
  void test("ticks fall on round values within the range", () => {
    assert.deepEqual(niceTicks(0, 1, 5), [0, 0.2, 0.4, 0.6, 0.8, 1]);
    assert.deepEqual(niceTicks(0, 1, 3), [0, 0.5, 1]);
    assert.deepEqual(niceTicks(-3, 7, 4), [-2, 0, 2, 4, 6]);
    assert.deepEqual(niceTicks(0, 350, 5), [0, 100, 200, 300]);
    assert.deepEqual(niceTicks(0, 1, 0), []);
  });

  void test("draws its colormap high at the top, with ticks, a label and a marker that follows its value", () => {
    const params = { u: { value: 0.25, min: 0, max: 1 } };
    const nodes: SceneNode[] = [
      {
        id: "key",
        use: "Colorbar",
        props: {
          colormap: "magma",
          range: [0, 1],
          label: "temperature",
          marker: { $: "u" },
        },
      },
    ];
    const f = run(nodes, params);
    assert.deepEqual(errors(f), []);
    const bar = rasterOf(f, "key/bar");
    assert.equal(bar.raster!.cols, 1);
    assert.equal(hex(cell(bar, 0, 0)), "#fcfdbf");
    assert.equal(hex(cell(bar, 0, 255)), "#000004");
    const keys = new Set(f.marks.map((m) => m.key.split("/")[1]));
    for (const k of ["bar", "frame", "ticks", "label", "marker"]) {
      assert.ok(keys.has(k), k);
    }
    const low = f.nodes.get("key")!.anchors.marker![1];
    const high = run(nodes, params, { u: 0.75 }).nodes.get("key")!.anchors
      .marker![1];
    // A length of 3: half the range is half of it.
    assert.ok(Math.abs(high - low - 1.5) < 1e-9);
  });

  void test("a diverging bar over a range that is not symmetric shows only the part it reaches", () => {
    const f = run([
      {
        id: "key",
        use: "Colorbar",
        props: { colormap: "diverging", range: [0, 2], orient: "horizontal" },
      },
    ]);
    const bar = rasterOf(f, "key/bar");
    // Its low end is zero, the clear middle of the map, and its high
    // end the whole orange.
    assert.ok(cell(bar, 0, 0)[3]! <= 2, String(cell(bar, 0, 0)));
    assert.equal(cell(bar, 255, 0)[3], 255);
    assert.ok(
      f.marks.some((m) => m.key === "key/frame"),
      "framed, so its clear end shows where it ends",
    );
  });

  void test("follows the Raster's own colors, spanning the values they stand at", () => {
    const colors = [
      [-1, "#3b6fd1"],
      [0, "#000000"],
      [1, "#ffb347"],
    ];
    const f = run([
      {
        id: "key",
        use: "Colorbar",
        props: { colors, orient: "horizontal" },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const bar = rasterOf(f, "key/bar");
    assert.equal(hex(cell(bar, 0, 0)), "#3b6fd1");
    assert.equal(hex(cell(bar, 255, 0)), "#ffb347");
    assert.ok(Math.max(...cell(bar, 128, 0).slice(0, 3)) <= 3);
    // Ticks run over the stops' values, -1 to 1.
    const ticks = f.marks.filter((m) => /key\/ticks\/n\d/.test(m.key));
    assert.ok(ticks.length >= 3);
    // A range shows only the part of the colors it reaches.
    const half = rasterOf(
      run([
        {
          id: "key",
          use: "Colorbar",
          props: { colors, range: [0, 1], orient: "horizontal" },
        },
      ]),
      "key/bar",
    );
    assert.ok(Math.max(...cell(half, 0, 0).slice(0, 3)) <= 3);
    // Plain colors need a range to spread over.
    const bare = run([
      { id: "key", use: "Colorbar", props: { colors: ["#000", "#fff"] } },
    ]);
    assert.equal(errors(bare)[0]?.prop, "range");
  });
});

void suite("compiled numeric expressions", () => {
  void test("give what the interpreter gives", () => {
    const sources = [
      "(0.18 / (0.18 + t)) * exp(-((x + 1.2)^2 + y^2) / (0.18 + t))",
      "-x % 3 + pow(y, 2) - atan2(y, x)",
      "x > 0 && y < 1 ? sin(x) : cos(y)",
      "!(x == y) ? max(x, y, 2) : min(x)",
      "x != 1 || y ? clamp(x, -0.5, 0.5) : 3",
      "sqrt(x) == sqrt(y) ? 1 : 0",
      "deg(PI) + rad(180) + floor(x) + abs(y) + sign(-x)",
    ];
    const points = [
      [0.3, -0.7],
      [-2, 1],
      [1, 0],
      [-1, -1],
      [0, 0],
    ];
    for (const src of sources) {
      const e = parse(src);
      const vars: Record<string, number> = { t: 0.4, x: 0, y: 0 };
      const compiled = compileNumeric(e, (n) =>
        n in vars ? () => vars[n]! : undefined,
      );
      assert.ok(compiled !== undefined, src);
      for (const [x, y] of points) {
        vars.x = x!;
        vars.y = y!;
        const want = evaluate(e, {
          param: (n) => vars[n],
          ref: () => {
            throw new Error("no refs");
          },
        });
        assert.equal(compiled(), want, `${src} at ${x}, ${y}`);
      }
    }
  });

  void test("leave to the interpreter what is not numbers alone", () => {
    for (const src of [
      "[x, y]",
      "'a' + x",
      "@n.x + x",
      "len([x, y])",
      "(x > 0) * 2",
      "clamp(x, 1)",
      "x + flag",
    ]) {
      assert.equal(
        compileNumeric(parse(src), (n) => (n === "x" ? () => 1 : undefined)),
        undefined,
        src,
      );
    }
  });
});
