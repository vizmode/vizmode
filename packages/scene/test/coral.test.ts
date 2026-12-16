import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import {
  CORAL_FORMS,
  coralAnchors,
  coralBounds,
  coralBuild,
} from "../src/coral.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { madeAnew, madeEachFrame } from "../src/made.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { RenderCost } from "../src/memo.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Coral", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

/**
 * Node "n"'s own render in frame `now`, as the check weighs it: what it
 * builds that neither a part kept apart nor `before` holds.
 */
function builtEachFrame(now: Frame, before: Frame): RenderCost[] {
  return madeEachFrame(now.renders!.get("n")!, before.renders!.get("n")).filter(
    (c) => c.part === undefined,
  );
}

/** The elements of a drawing keyed `key`, at any depth, each once. */
function keyed(
  drawing: unknown,
  key: string,
  seen = new Set<object>(),
): unknown[] {
  if (drawing === null || typeof drawing !== "object" || seen.has(drawing)) {
    return [];
  }
  seen.add(drawing);
  if (!Array.isArray(drawing) && (drawing as { key?: unknown }).key === key) {
    return [drawing];
  }
  return Object.values(drawing).flatMap((v) => keyed(v, key, seen));
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

/** Lightness of a mark's fill, 0 to 1. */
const light = (m: Mark): number =>
  (m.fill![0] + m.fill![1] + m.fill![2]) / 3 / (m.fill![0] > 1 ? 255 : 1);

void suite("Coral", () => {
  void test("every form draws from the side, from above, close and cut, by day, night and bleached, cleanly", () => {
    for (const form of CORAL_FORMS) {
      for (const extra of [
        {},
        { view: "above" },
        { view: "close" },
        { section: true },
        { mood: "night" },
        { mood: "bleached" },
        { view: "close", mood: "night" },
        { section: true, extend: 0.5 },
      ]) {
        const f = draw({ form, ...extra });
        assert.deepEqual(errors(f), [], `${form} ${JSON.stringify(extra)}`);
        assert.ok(f.marks.length > 0, form);
      }
    }
  });

  void test("each form draws the parts it is told by", () => {
    assert.ok(keys(draw({ form: "branching" })).has("axial"));
    const brain = keys(draw({ form: "brain" }));
    assert.ok(
      brain.has("valleys") && brain.has("ridges") && brain.has("grooves"),
    );
    const plate = keys(draw({ form: "plate" }));
    assert.ok(
      plate.has("stalk") && plate.has("margin") && plate.has("branchlets"),
    );
    assert.ok(keys(draw({ form: "massive" })).has("corallites"));
  });

  void test("polyps come out at night and draw in by day", () => {
    for (const form of CORAL_FORMS) {
      assert.ok(!keys(draw({ form })).has("polyps"), form);
      assert.ok(keys(draw({ form, mood: "night" })).has("polyps"), form);
    }
    // Close, the tentacles reach past their cups at night, and carry
    // their stinging cells.
    const day = keys(draw({ view: "close" }));
    const night = keys(draw({ view: "close", mood: "night" }));
    assert.ok(!day.has("tentacleTips") && night.has("tentacleTips"));
  });

  void test("a colony's polyps come out over a drawing kept apart from extend", () => {
    for (const form of CORAL_FORMS) {
      const scene: Scene = {
        name: "t",
        nodes: [{ id: "n", use: "Coral", props: { form, extend: { $: "e" } } }],
        params: { e: { value: 0, min: 0, max: 1 } },
        camera: {},
      };
      const at = (e: number) =>
        evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params: { e } });
      const quarter = at(0.25);
      const half = at(0.5);
      // The colony is the same drawing, polyps aside, at any extension.
      const still = (f: Frame) =>
        f.marks
          .filter((m) => !m.key.split("/").includes("polyps"))
          .map((m) => [m.key, m.path]);
      assert.deepEqual(still(quarter), still(half), form);
      const polyps = (f: Frame) => marksOf(f, "polyps")[0]!;
      assert.ok(polyps(half).opacity > polyps(quarter).opacity, form);
      // What the check weighs each frame extend moves: the colony, kept
      // apart, reads no extend, and what is drawn again is the polyps'
      // paint alone, less than the quarter of a phone's frame at which
      // the check names a node (3,125 of its 12,500 numbers).
      const costs = half.renders!.get("n")!;
      const colony = costs.find((c) => c.part === "colony")!;
      assert.ok(!colony.props!.includes("extend"), form);
      for (const [now, before] of [
        [half, quarter],
        [quarter, half],
      ] as const) {
        const own = builtEachFrame(now, before);
        const made = own.reduce((n, c) => n + c.size + c.ticks + c.cells, 0);
        assert.ok(made < 3125, `${form}: ${made} numbers`);
      }
    }
  });

  void test("a polyp close or cut comes out as kept shapes that extend moves", () => {
    for (const form of CORAL_FORMS) {
      for (const view of [{ view: "close" }, { section: true }]) {
        const scene: Scene = {
          name: "t",
          nodes: [
            {
              id: "n",
              use: "Coral",
              props: { form, ...view, extend: { $: "e" } },
            },
          ],
          params: { e: { value: 0, min: 0, max: 1 } },
          camera: {},
        };
        const at = (e: number) =>
          evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params: { e } });
        const quarter = at(0.25);
        const half = at(0.5);
        const what = `${form} ${JSON.stringify(view)}`;
        // The patch or the skeleton holds; the polyp moves.
        const still = (f: Frame) =>
          f.marks
            .filter((m) =>
              m.key
                .split("/")
                .some((k) => ["coenosteum", "septa", "skeleton"].includes(k)),
            )
            .map((m) => [m.key, m.path, m.matrix]);
        assert.ok(still(half).length > 0, what);
        assert.deepEqual(still(quarter), still(half), what);
        const tentacles = (f: Frame) =>
          marksOf(f, "tentacles").map((m) => [m.path, m.matrix]);
        assert.notDeepEqual(tentacles(quarter), tentacles(half), what);
        // The polyp is drawn apart from extend, and a frame of it builds
        // what a phone draws in time, as the check counts it: the numbers
        // neither the kept polyp nor the frame before holds, 12,500 to the
        // check's 4 ms (core's frame-cost.ts).
        const costs = half.renders!.get("n")!;
        const polyp = costs.find((c) => c.part === "polyp")!;
        assert.ok(!polyp.props!.includes("extend"), what);
        for (const [now, before] of [
          [half, quarter],
          [quarter, half],
        ] as const) {
          const own = builtEachFrame(now, before);
          const made = own.reduce((n, c) => n + c.size, 0);
          // At least the tentacles extend moved, which no frame keeps.
          const moved = madeAnew(
            own.flatMap((c) => keyed(c.drawing, "tentacles")),
          );
          assert.ok(moved > 0, what);
          assert.ok(
            made >= moved && made < 12_500,
            `${what}: ${made} numbers, ${moved} in the tentacles`,
          );
        }
      }
    }
  });

  void test("a polyp cut down its middle shows its layers, its gut and the skeleton under it", () => {
    const k = keys(draw({ section: true, mood: "night" }));
    for (const part of [
      "tentacles",
      "nematocysts",
      "mouth",
      "oralDisc",
      "pharynx",
      "mesenteries",
      "filaments",
      "cavity",
      "epidermis",
      "mesoglea",
      "gastrodermis",
      "zooxanthellae",
      "calicodermis",
      "coenosarc",
      "skeleton",
      "septa",
      "theca",
      "columella",
      "dissepiments",
    ]) {
      assert.ok(k.has(part), part);
    }
    // An acroporid's skeleton is porous, with no columella.
    const acro = keys(draw({ form: "branching", section: true }));
    assert.ok(
      acro.has("pores") && !acro.has("columella") && !acro.has("dissepiments"),
    );
  });

  void test("bleaching pales the tissue toward the skeleton and empties it of algae", () => {
    const well = draw({ form: "massive" });
    const pale = draw({ form: "massive", mood: "bleached" });
    const skin = (f: Frame) => light(marksOf(f, "skin")[0]!);
    assert.ok(skin(pale) > skin(well) + 0.2);
    const algae = (f: Frame) => marksOf(f, "zooxanthellae").length;
    assert.ok(algae(draw({ section: true })) > 0);
    const count = (props: Record<string, unknown>) =>
      marksOf(draw(props), "zooxanthellae").reduce(
        (s, m) => s + (m.path?.length ?? 1),
        0,
      );
    assert.ok(
      count({ section: true, mood: "bleached" }) < count({ section: true }) / 3,
    );
  });

  void test("what a form has not is refused in words naming the prop", () => {
    for (const [props, prop] of [
      [{ form: "brain", forks: 3 }, "forks"],
      [{ form: "branching", lobes: 3 }, "lobes"],
      [
        { form: "massive", proportions: { branch: 0.04 } },
        "proportions.branch",
      ],
      [{ form: "massive", polyps: { valley: 6 } }, "polyps.valley"],
      [{ section: true, view: "above" }, "section"],
      [{ mood: "asleep" }, "mood"],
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

  void test("the layout box holds night and day, and anchors lie in it", () => {
    for (const form of CORAL_FORMS) {
      for (const extra of [{}, { view: "close" }, { section: true }]) {
        const b = coralBuild({ form, ...extra });
        const [x0, y0, x1, y1] = coralBounds(b);
        for (const [k, [x, y]] of Object.entries(coralAnchors(b))) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${form} ${JSON.stringify(extra)}.${k}`,
          );
        }
        assert.deepEqual(
          coralBounds(coralBuild({ form, ...extra, mood: "night" })),
          [x0, y0, x1, y1],
        );
      }
    }
  });
});
