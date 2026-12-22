import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { apply } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = [
  "common_sunflower",
  "tomato",
  "garden_tulip",
  "venus_flytrap",
  "english_oak",
  "maize",
];
const PINS: AssetTable = Object.fromEntries(
  SPECIES.map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

setAssetLoader((name, version) => {
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  const scene = {
    name: "t",
    nodes: [{ id: "n", use: "Plant", props }],
    params: {},
    camera: {},
  };
  const draw = () =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
  await draw().pending;
  return draw();
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const TIP = { asset: "common_sunflower", organ: "apex" };

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

/** Each shape a mark keyed `key` draws, as its points in the scene. */
function shapes(f: Frame, key: string): [number, number][][] {
  const out: [number, number][][] = [];
  for (const m of f.marks.filter((x: Mark) => x.key.split("/").includes(key))) {
    for (const sub of m.path) {
      const pts: [number, number][] = [];
      for (let i = 0; i + 1 < sub.pts.length; i += 2) {
        pts.push(
          apply(m.matrix, sub.pts[i]!, sub.pts[i + 1]!) as [number, number],
        );
      }
      out.push(pts);
    }
  }
  return out;
}

const middle = (pts: readonly [number, number][]): [number, number] => [
  pts.reduce((s, p) => s + p[0], 0) / pts.length,
  pts.reduce((s, p) => s + p[1], 0) / pts.length,
];

const around = (pts: readonly [number, number][]): number =>
  pts.reduce((s, p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    return s + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }, 0);

/**
 * The shoot's two flanks at a height: its cells lie in files across it
 * alike on either side, so the middle of those nearest a height is the
 * shoot's there.
 */
function sides(f: Frame) {
  const cells = ["epidermis", "cortex", "procambium", "pith", "meristem"]
    .flatMap((k) => shapes(f, k))
    .map(middle);
  const axis = (y: number): number => {
    const near = [...cells]
      .sort((a, b) => Math.abs(a[1] - y) - Math.abs(b[1] - y))
      .slice(0, 24);
    return near.reduce((s, p) => s + p[0], 0) / near.length;
  };
  return (p: [number, number]): -1 | 1 => (p[0] < axis(p[1]) ? -1 : 1);
}

void suite(
  "a herb's shoot tip, which bends toward a light from one side and, pruned, lets its side bud grow",
  () => {
    void test("lit from above, its auxin runs down both flanks alike and it grows straight", async () => {
      const f = await drawn(TIP);
      assert.deepEqual(errors(f), []);
      const side = sides(f);
      const dots = shapes(f, "auxin").map(middle);
      const left = dots.filter((p) => side(p) < 0).length;
      assert.ok(dots.length > 40);
      assert.ok(
        Math.abs(left - (dots.length - left)) <= 2,
        `${left} of ${dots.length}`,
      );
      const top = middle(shapes(f, "meristem").flat());
      const foot = middle(shapes(f, "pith").flat());
      assert.ok(Math.abs(top[0] - foot[0]) < 0.02, `${top[0]} over ${foot[0]}`);
    });

    for (const light of [1, -1]) {
      void test(`lit from the ${light > 0 ? "right" : "left"}, its auxin gathers on the shaded flank, whose cells grow longer, and it bends to the light`, async () => {
        const f = await drawn({ ...TIP, light });
        assert.deepEqual(errors(f), []);
        const side = sides(f);
        const shaded = -light;
        const dots = shapes(f, "auxin").map(middle);
        const dark = dots.filter((p) => side(p) === shaded).length;
        assert.ok(
          dark >= 1.5 * (dots.length - dark),
          `${dark} of ${dots.length}`,
        );
        // The shaded flank's cells, longer than the lit flank's.
        const length = (s: number) =>
          shapes(f, "epidermis")
            .filter((c) => side(middle(c)) === s)
            .reduce((n, c) => n + around(c), 0);
        assert.ok(length(shaded) > length(-shaded) * 1.04);
        // Its tip leans to the light.
        const top = middle(shapes(f, "meristem").flat());
        const foot = middle(shapes(f, "pith").flat());
        assert.ok(
          (top[0] - foot[0]) * light > 0.1,
          `${top[0]} over ${foot[0]}`,
        );
        const rays = middle(shapes(f, "lightRays").flat());
        assert.ok(
          (rays[0] - top[0]) * light > 0,
          "the light shines from its side",
        );
      });
    }

    void test("draws its auxin's move as the light turns, the same marks between", async () => {
      const a = await drawn({ ...TIP, light: 0 });
      const b = await drawn({ ...TIP, light: 0.5 });
      const c = await drawn({ ...TIP, light: 1 });
      const n = (f: Frame) => shapes(f, "auxin").length;
      assert.equal(n(a), n(b));
      assert.equal(n(b), n(c));
      const lean = (f: Frame) =>
        middle(shapes(f, "meristem").flat())[0] -
        middle(shapes(f, "pith").flat())[0];
      assert.ok(lean(a) < lean(b) && lean(b) < lean(c));
    });

    void test("pruned, its side bud takes the sugar and starts while the stem still holds auxin, then grows out as the auxin drains", async () => {
      const at = (prune: number) => drawn({ ...TIP, prune });
      const [whole, cut, grown] = [await at(0), await at(1), await at(2)];
      for (const f of [whole, cut, grown]) {
        assert.deepEqual(errors(f), []);
      }
      const box = (f: Frame, key: string) => {
        const pts = shapes(f, key).flat();
        return {
          x0: Math.min(...pts.map((p) => p[0])),
          x1: Math.max(...pts.map((p) => p[0])),
          y0: Math.min(...pts.map((p) => p[1])),
          y1: Math.max(...pts.map((p) => p[1])),
        };
      };
      const inBud = (f: Frame) => {
        const b = box(f, "sideBud");
        return shapes(f, "sugar")
          .map(middle)
          .filter(([x, y]) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)
          .length;
      };
      // The growing tip draws the sugar past the bud; cut, it goes in.
      assert.equal(inBud(whole), 0);
      assert.ok(inBud(cut) >= 3, String(inBud(cut)));
      // The tip is gone, and the stem by the bud still holds its auxin as
      // the bud starts; then it drains, and the bud grows out.
      assert.ok(!keys(cut).has("meristem") && !keys(cut).has("youngLeaves"));
      assert.ok(shapes(cut, "auxin").length >= 12);
      assert.equal(shapes(grown, "auxin").length, 0);
      const tall = (f: Frame) => {
        const b = box(f, "sideBud");
        return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
      };
      assert.ok(tall(whole) < tall(cut) && tall(cut) * 2.5 < tall(grown));
    });

    void test("names what a pruning draws only while it is drawn", async () => {
      const said = async (props: Record<string, unknown>, to: string) => {
        const sc = {
          name: "t",
          nodes: [
            { id: "n", use: "Plant", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${to}`, text: to }] },
            },
          ],
          params: {},
          camera: {},
        };
        const o = { assets: PINS };
        await evaluateScene(sc, STANDARD_COMPONENTS, shaper, o).pending;
        return errors(evaluateScene(sc, STANDARD_COMPONENTS, shaper, o)).join(
          " ",
        );
      };
      assert.match(await said(TIP, "sugar"), /give "prune"/);
      assert.equal(await said({ ...TIP, prune: 0 }, "sugar"), "");
      assert.match(await said({ ...TIP, prune: 1 }, "meristem"), /below 1/);
      assert.equal(await said({ ...TIP, prune: 0.5 }, "meristem"), "");
      assert.match(await said({ ...TIP, prune: 0 }, "pruningCut"), /above 0/);
      assert.match(
        await said({ ...TIP, prune: 0 }, "lightRays"),
        /leave "prune" out/,
      );
      assert.equal(await said({ ...TIP, prune: 2 }, "sideBud"), "");
    });

    void test("refuses it where it isn't drawn, naming the prop", async () => {
      for (const [props, prop, says] of [
        [{ asset: "garden_tulip", organ: "apex" }, "organ", /one/],
        [{ asset: "venus_flytrap", organ: "apex" }, "organ", /rosette/],
        [
          { asset: "english_oak", organ: "apex" },
          "organ",
          /a herb's shoot tip/,
        ],
        [{ asset: "maize", organ: "apex" }, "organ", /a herb's shoot tip/],
        [{ ...TIP, section: true }, "section", /already cut along/],
        [{ asset: "common_sunflower", prune: 1 }, "prune", /"organ": "apex"/],
        [{ ...TIP, prune: 1, light: 1 }, "prune", /not both/],
        [{ ...TIP, prune: 3 }, "prune", /outside it/],
        [
          { asset: "common_sunflower", organ: "leaf", light: 1 },
          "light",
          /"organ": "apex"/,
        ],
      ] as const) {
        const e = errors(await drawn(props));
        assert.equal(e.length, 1, JSON.stringify(props));
        assert.match(e[0]!, new RegExp(`"${prop}"`));
        assert.match(e[0]!, says);
      }
    });
  },
);
