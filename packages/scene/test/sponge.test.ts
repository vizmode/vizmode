import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { madeEachFrame } from "../src/made.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { labyrinth, specksAlong } from "../src/sessile.ts";
import {
  CELLS,
  SPONGE_FORMS,
  spongeAnchors,
  spongeBounds,
  spongeBuild,
} from "../src/sponge.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Sponge", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

void suite("Sponge", () => {
  void test("every form draws from the side, from above, cut along and magnified, cleanly", () => {
    for (const form of SPONGE_FORMS) {
      for (const extra of [
        {},
        { view: "above" },
        { section: "along" },
        { section: "wall" },
        { mood: "resting" },
        { flow: 1.5 },
      ]) {
        const f = draw({ form, ...extra });
        assert.deepEqual(errors(f), [], `${form} ${JSON.stringify(extra)}`);
        assert.ok(f.marks.length > 0, form);
      }
    }
  });

  void test("the current runs in through the skin and out of the osculum while it pumps, and stops at rest", () => {
    const pumping = keys(draw({ form: "barrel" }));
    assert.ok(pumping.has("inflow") && pumping.has("outflow"));
    const resting = keys(draw({ form: "barrel", mood: "resting" }));
    assert.ok(!resting.has("inflow") && !resting.has("outflow"));
  });

  void test("a whole count of flow leaves the water where it began", () => {
    const pts: [number, number][] = [
      [0, 0],
      [0, 1],
      [1, 1],
    ];
    const at = (flow: number) =>
      specksAlong(pts, 0.3, flow, [1, 0.5, 2]).map((s) => s.p);
    const a = at(0.25);
    const b = at(1.25);
    assert.equal(a.length, b.length);
    a.forEach((p, i) => {
      assert.ok(Math.hypot(p[0] - b[i]![0], p[1] - b[i]![1]) < 1e-9);
    });
  });

  void test("each canal system draws the cells that make it", () => {
    const ascon = keys(
      draw({ form: "vase", canals: "asconoid", section: "wall" }),
    );
    assert.ok(ascon.has("porocytes") && ascon.has("choanocytes"));
    const sycon = keys(
      draw({ form: "vase", canals: "syconoid", section: "along" }),
    );
    assert.ok(sycon.has("radialCanals"));
    const leucon = keys(draw({ form: "barrel", section: "wall" }));
    for (const k of [
      "pinacocytes",
      "incurrentCanals",
      "chambers",
      "excurrentCanals",
      "choanocytes",
      "collars",
      "flagella",
      "amoebocytes",
      "spicules",
      "spongin",
    ]) {
      assert.ok(leucon.has(k), k);
    }
    // A sponge of spongin alone has no spicules; a calcareous one no spongin.
    const horny = keys(
      draw({ form: "tubes", spicules: "none", section: "wall" }),
    );
    assert.ok(horny.has("spongin") && !horny.has("spicules"));
  });

  void test("the wall is drawn at its cells' true sizes", () => {
    // A chamber of collar cells is some tens of micrometers across, and
    // its cells a few: the magnified wall keeps them to scale.
    assert.ok(CELLS.chamber >= 16 && CELLS.chamber <= 35);
    assert.ok(CELLS.choanocyte < CELLS.chamber / 3);
  });

  void test("what a form cannot be is refused in words naming the prop", () => {
    for (const [props, prop] of [
      [{ form: "barrel", canals: "syconoid" }, "canals"],
      [{ form: "encrusting", canals: "asconoid" }, "canals"],
      [{ form: "vase", tubes: 3 }, "tubes"],
      [{ form: "branching", surface: "ridged" }, "surface"],
      [{ form: "vase", view: "above", section: "along" }, "section"],
      [{ spicules: "calcareous", spongin: true }, "spongin"],
      [
        { form: "encrusting", proportions: { depth: 0.5 } },
        "proportions.depth",
      ],
      [{ mood: "sleeping" }, "mood"],
    ] as const) {
      const e = errors(draw(props));
      assert.equal(e.length, 1, JSON.stringify(props));
      assert.match(
        e[0]!,
        new RegExp(`prop "${prop.replace(".", "\\.")}"`),
        JSON.stringify(props),
      );
    }
  });

  void test("the layout box holds the plume and every mood, and anchors lie in it", () => {
    for (const form of SPONGE_FORMS) {
      const b = spongeBuild({ form });
      const [x0, y0, x1, y1] = spongeBounds(b);
      for (const [k, [x, y]] of Object.entries(spongeAnchors(b))) {
        assert.ok(x >= x0 && x <= x1 && y >= y0 && y <= y1, `${form}.${k}`);
      }
      assert.deepEqual(spongeBounds(spongeBuild({ form, mood: "resting" })), [
        x0,
        y0,
        x1,
        y1,
      ]);
    }
  });

  void test("a labyrinth is stripes of one width, as many ridge as valley", () => {
    const lab = labyrinth(3);
    let up = 0;
    let n = 0;
    for (let i = 0; i < 60; i++) {
      for (let j = 0; j < 60; j++) {
        n++;
        if (lab.at(i / 6, j / 6) > 0) {
          up++;
        }
      }
    }
    assert.ok(up / n > 0.4 && up / n < 0.6, String(up / n));
  });

  void test("a frame of the flow builds only the water, and a prop added later is drawn", () => {
    // The flow and the pump move only the water (and the flagella), so
    // the sponge is kept apart from them and a frame draws the water
    // alone, well under the 12,500 numbers a phone's frame leaves for
    // renders (core's frame-cost.ts).
    const at = (props: Record<string, unknown>, f: number): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Sponge", props: { ...props, flow: { $: "f" } } },
          ],
          params: { f: { value: f, min: 0, max: 3 } },
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
      );
    for (const props of [
      { form: "barrel" },
      { form: "vase", canals: "asconoid", view: "above" },
      { form: "tubes" },
      { form: "encrusting" },
      { form: "branching" },
      { form: "barrel", section: "along" },
      { form: "encrusting", section: "along" },
      { form: "branching", section: "along" },
      { form: "vase", canals: "syconoid", section: "wall" },
      { form: "barrel", section: "wall", outline: "#222222" },
    ]) {
      const a = at(props, 0.2);
      const b = at(props, 0.8);
      assert.deepEqual(errors(b), [], JSON.stringify(props));
      for (const [now, before] of [
        [b, a],
        [a, b],
      ] as const) {
        const own = madeEachFrame(
          now.renders!.get("n")!,
          before.renders!.get("n"),
        ).filter((c) => c.part === undefined);
        const made = own.reduce((n, c) => n + c.size + c.ticks + c.cells, 0);
        assert.ok(
          made > 0 && made < 12500,
          `${JSON.stringify(props)}: ${made}`,
        );
      }
    }
    // The part kept apart reads its props through, never a copy: a prop
    // the first frame lacked, given in a later one, draws it anew.
    const vase = at({ form: "vase" }, 0.2).marks.map((m) => m.key);
    const above = at({ form: "vase", view: "above" }, 0.2).marks.map(
      (m) => m.key,
    );
    assert.notDeepEqual(vase, above);
  });
});
