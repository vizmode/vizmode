import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { FigureSpec } from "../scripts/anatomy.ts";
import { encode, sideOf, toTriangle } from "../scripts/anatomy.ts";
import type { Figure } from "../src/atlas.ts";
import {
  Anatomy,
  FIGURES,
  FIGURE_NAMES,
  decodeLoop,
  anatomyCredits,
  figureOf,
  setFigureLoader,
} from "../src/atlas.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { transformBox } from "../src/geometry.ts";
import { pathBounds } from "../src/path.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const DIR = new URL("../anatomy/figures/", import.meta.url);

function read(name: string): Figure {
  return JSON.parse(
    fs.readFileSync(new URL(`${name}.json`, DIR), "utf8"),
  ) as Figure;
}

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "h", use: "Anatomy", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** A part's marks, by the part's key. */
function part(f: Frame, key: string): Mark[] {
  return f.marks.filter((m) => m.key.startsWith(`h/${key}/`));
}

void suite("anatomy figures", () => {
  void test("the index names every figure on disk, with its parts", () => {
    const files = fs
      .readdirSync(DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""))
      .sort();
    assert.deepEqual([...FIGURE_NAMES].sort(), files);
    for (const name of files) {
      const fig = read(name);
      const entry = FIGURES[name]!;
      assert.equal(fig.name, name);
      assert.equal(entry.width, fig.width);
      assert.equal(entry.height, fig.height);
      assert.deepEqual(
        entry.parts.map((p) => p.key),
        fig.parts.map((p) => p.key),
      );
      for (const p of fig.parts) {
        assert.ok(p.d.length > 0, `${name}.${p.key} has an outline`);
      }
      // A figure drawn for each side has the same parts on both.
      assert.deepEqual(
        entry.left,
        fig.left && {
          width: fig.left.width,
          height: fig.left.height,
        },
      );
      if (fig.left !== undefined) {
        assert.deepEqual(
          fig.left.parts.map((p) => p.key),
          fig.parts.map((p) => p.key),
          name,
        );
      }
    }
  });

  void test("a loop decodes to the points it was encoded from, in half pixels", () => {
    const loop: [number, number][] = [
      [0, 0],
      [10.5, 3],
      [999.5, 938],
      [4, 0.5],
    ];
    assert.deepEqual(decodeLoop(encode(loop)), loop);
  });

  void test("a figure is drawn as keyed parts, each a fill and an outline", () => {
    setFigureLoader(read);
    const f = draw({ figure: "heart" });
    assert.deepEqual(errors(f), []);
    for (const p of FIGURES.heart!.parts) {
      const keys = part(f, p.key).map((m) => m.key.split("/").at(-1));
      assert.ok(keys.includes("fill"), `${p.key} has its fill`);
      assert.ok(keys.includes("outline"), `${p.key} has its outline`);
    }
  });

  void test("highlight fades the other parts, and hide leaves parts out", () => {
    setFigureLoader(read);
    const fill = (f: Frame, key: string) =>
      part(f, key).find((m) => m.key.endsWith("/fill"))!;
    const plain = draw({ figure: "heart" });
    const lit = draw({ figure: "heart", highlight: ["aorta"] });
    assert.deepEqual(fill(lit, "aorta"), fill(plain, "aorta"));
    // A faded part keeps its colors and lets what is beneath show
    // through, in either theme.
    assert.deepEqual(
      fill(lit, "ventricles").fill,
      fill(plain, "ventricles").fill,
    );
    assert.ok(
      fill(lit, "ventricles").opacity < fill(plain, "ventricles").opacity,
    );
    const hidden = draw({ figure: "heart", hide: ["cardiac_veins"] });
    assert.equal(part(hidden, "cardiac_veins").length, 0);
  });

  void test("a part the figure lacks is refused with the parts it has", () => {
    setFigureLoader(read);
    const [e] = errors(draw({ figure: "heart", highlight: ["aortta"] }));
    assert.match(e!, /heart has no part "aortta"/);
    assert.match(e!, /did you mean "aorta"/);
    assert.match(e!, /its parts are ventricles, /);
  });

  void test("a part a figure of many parts lacks is answered with the parts like it", () => {
    setFigureLoader(read);
    let [e] = errors(draw({ figure: "skeleton", hide: ["right_femr"] }));
    assert.match(e!, /skeleton has no part "right_femr"/);
    assert.match(e!, /did you mean "right_femur"/);
    assert.match(
      e!,
      /its 220 parts are too many to list here; the anatomy guide says how they are keyed$/,
    );
    [e] = errors(draw({ figure: "skeleton", hide: ["rib_13"] }));
    assert.match(
      e!,
      /those like it are left_rib_1, left_rib_2, .*, and 8 more$/,
    );
    assert.ok(e!.length < 600, `${e!.length}`);
  });

  void test("a figure there is none of is refused with the figures there are", () => {
    setFigureLoader(read);
    const [e] = errors(draw({ figure: "hart" }));
    assert.match(e!, /no figure is named "hart"/);
    assert.match(e!, /the figures are [a-z_, ]*\bheart\b/);
  });

  void test("the picture waits while a figure comes, then draws it", async () => {
    let arrive!: (f: Figure) => void;
    setFigureLoader(
      () =>
        new Promise<Figure>((done) => {
          arrive = done;
        }),
    );
    // Sizes no other test draws: a component's renders are kept by
    // their props, so the same props would give an earlier picture.
    const waiting = draw({ figure: "heart", size: 5.5 });
    assert.ok(waiting.pending !== undefined, "it waits");
    assert.throws(() => figureOf("heart"), /waiting for the figure "heart"/);
    arrive(read("heart"));
    await waiting.pending;
    const drawn = draw({ figure: "heart", size: 5.5 });
    assert.deepEqual(errors(drawn), []);
    assert.ok(part(drawn, "aorta").length > 0);
  });

  void test("a figure that fails to come is said, in words", async () => {
    setFigureLoader(() => Promise.reject(new Error("offline")));
    const waiting = draw({ figure: "heart", size: 4.5 });
    await waiting.pending;
    assert.throws(() => figureOf("heart"), /could not be loaded: offline/);
    const [e] = errors(draw({ figure: "heart", size: 4.5 }));
    assert.match(e!, /the figure "heart" could not be loaded: offline/);
  });

  void test("a figure that failed is asked for again at the next real need", async () => {
    let online = false;
    let asked = 0;
    setFigureLoader(async (name) => {
      asked += 1;
      if (!online) {
        throw new Error("offline");
      }
      return read(name);
    });
    await draw({ figure: "heart", size: 3.5 }).pending;
    online = true;
    // No clock tries it again: it stays failed until a real need.
    assert.equal(errors(draw({ figure: "heart", size: 3.5 })).length, 1);
    assert.equal(asked, 1);
    assert.equal(shaper.retryFailed(), true);
    await draw({ figure: "heart", size: 3.5 }).pending;
    assert.equal(asked, 2);
    assert.deepEqual(errors(draw({ figure: "heart", size: 3.5 })), []);
  });

  void test("a cutaway draws its cut faces, and every part in its own colors in every theme", () => {
    setFigureLoader(read);
    const f = draw({ figure: "heart_inside" });
    assert.deepEqual(errors(f), []);
    assert.ok(
      part(f, "ventricles").some((m) => m.key.endsWith("/section")),
      "the cut wall shows its face",
    );
    const valve = part(f, "mitral_valve");
    assert.ok(valve.length > 0);
    // A body's colors are its own in every theme, as skin's are.
    assert.ok(f.marks.every((m) => m.trueColor === true));
  });

  void test("a figure stands where at puts its middle", () => {
    setFigureLoader(read);
    const middle = (f: Frame) => {
      const info = f.marks.filter((m) => m.key.startsWith("h/"));
      let lo = Infinity;
      let hi = -Infinity;
      for (const m of info) {
        const b = transformBox(m.matrix, pathBounds(m.path));
        lo = Math.min(lo, b.x0);
        hi = Math.max(hi, b.x1);
      }
      return (lo + hi) / 2;
    };
    const here = middle(draw({ figure: "knee", size: 3 }));
    const there = middle(draw({ figure: "knee", size: 3, at: [4, 1] }));
    assert.ok(Math.abs(there - here - 4) < 1e-6, `${here} → ${there}`);
  });

  void test("a story owes a credit to each source its figures came from", () => {
    const uses = (...figures: string[]) => [
      {
        script: figures.map((figure, i) => ({
          add: { id: `a${i}`, use: "Anatomy", props: { figure } },
        })),
      },
    ];
    assert.deepEqual(
      anatomyCredits(uses("heart", "knee")).map(([id]) => id),
      ["bodyparts3d"],
    );
    assert.deepEqual(
      anatomyCredits(uses("heart", "lungs")).map(([id]) => id),
      ["bodyparts3d", "hra"],
    );
    assert.deepEqual(anatomyCredits(uses("nowhere")), []);
    assert.deepEqual(
      anatomyCredits([{ script: [{ add: { id: "b", use: "Box" } }] }]),
      [],
    );
  });

  /** A drawn part's middle across, in scene units. */
  const across = (f: Frame, key: string) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const m of part(f, key)) {
      const b = transformBox(m.matrix, pathBounds(m.path));
      lo = Math.min(lo, b.x0);
      hi = Math.max(hi, b.x1);
    }
    return (lo + hi) / 2;
  };

  void test("the knee and the hip come in both sides, each the body's own", () => {
    setFigureLoader(read);
    for (const name of ["knee", "knee_side", "hip", "hip_side"]) {
      assert.ok(FIGURES[name]!.left !== undefined, `${name} has a left`);
    }
    // From the front, the fibula is on the outer side: the viewer's left
    // for the right knee, the viewer's right for the left.
    const right = draw({ figure: "knee", size: 4 });
    const left = draw({ figure: "knee", side: "left", size: 4 });
    assert.deepEqual(errors(left), []);
    assert.ok(across(right, "fibula") < across(right, "tibia"));
    assert.ok(across(left, "fibula") > across(left, "tibia"));
    // From the outer side, the kneecap is in front: the viewer's right
    // for the right knee, seen from the right, and the left for the left.
    const rightSide = draw({ figure: "knee_side", size: 4 });
    const leftSide = draw({ figure: "knee_side", side: "left", size: 4 });
    assert.ok(across(rightSide, "patella") > across(rightSide, "tibia"));
    assert.ok(across(leftSide, "patella") < across(leftSide, "tibia"));
    // The hip: the joint lies toward the body's middle from the femur's
    // outer edge, so the femur stands outside it.
    const hip = draw({ figure: "hip", size: 4 });
    const hipLeft = draw({ figure: "hip", side: "left", size: 4 });
    assert.ok(across(hip, "femur") < across(hip, "joint"));
    assert.ok(across(hipLeft, "femur") > across(hipLeft, "joint"));
  });

  void test("the left is drawn from the left's own meshes, never the right's mirrored", () => {
    const fig = read("knee");
    const mirrored = (loops: readonly string[], width: number) =>
      loops.map((enc) =>
        encode(
          decodeLoop(enc).map(([x, y]) => [width - x, y] as [number, number]),
        ),
      );
    const right = fig.parts.find((p) => p.key === "femur")!;
    const left = fig.left!.parts.find((p) => p.key === "femur")!;
    assert.notDeepEqual(left.d, mirrored(right.d, fig.width));
    // The FMA concepts are each side's own.
    assert.notDeepEqual(left.fma, right.fma);
  });

  void test("a node's side sets its box, and a figure of one side refuses one", () => {
    setFigureLoader(read);
    const entry = FIGURES.hip_side!;
    const box = (side?: string) =>
      Anatomy.bounds!(
        {
          figure: "hip_side",
          size: 4,
          at: [0, 0],
          ...(side === undefined ? {} : { side }),
        } as never,
        {} as never,
      );
    const tall = (b: readonly number[]) => b[3]! - b[1]!;
    assert.ok(Math.abs(tall(box()) - (4 * entry.height) / entry.width) < 1e-9);
    assert.ok(
      Math.abs(
        tall(box("left")) - (4 * entry.left!.height) / entry.left!.width,
      ) < 1e-9,
    );
    const [e] = errors(draw({ figure: "heart", side: "left" }));
    assert.match(e!, /heart is drawn one way only, so it takes no side/);
    assert.match(e!, /drawn for each side are .*\bhip\b.*\bknee\b/);
  });

  void test("a spec drawn for each side names each side's meshes and its outer view", () => {
    const spec: FigureSpec = {
      title: "t",
      view: "lateral",
      sides: true,
      parts: [
        {
          key: "femur",
          name: "Thigh bone",
          system: "bone",
          concepts: ["{side} femur"],
        },
        {
          key: "joint",
          name: "Knee joint",
          system: "cartilage",
          fma: { right: ["FMA35176"], left: ["FMA35177"] },
          meet: { parts: ["femur"], within: 5 },
        },
      ],
    };
    const left = sideOf(spec, "left");
    assert.equal(left.view, "left");
    assert.deepEqual(left.parts[0]!.concepts, ["left femur"]);
    assert.deepEqual(left.parts[1]!.fma, ["FMA35177"]);
    assert.equal(sideOf(spec, "right").view, "right");
    assert.equal(sideOf({ ...spec, view: "front" }, "left").view, "front");
    // The inner side is seen from the other side of the body.
    assert.equal(sideOf({ ...spec, view: "medial" }, "right").view, "left");
    assert.equal(sideOf({ ...spec, view: "medial" }, "left").view, "right");
    // A frame by meshes names the side's own.
    const framed = sideOf(
      { ...spec, clip: { concepts: ["{side} talus"], margin: 5 } },
      "left",
    );
    assert.deepEqual(framed.clip, { concepts: ["left talus"], margin: 5 });
  });

  void test("a point's distance to a triangle is to its face, edge or corner", () => {
    const [a, b, c] = [
      [0, 0, 0],
      [4, 0, 0],
      [0, 4, 0],
    ];
    assert.equal(toTriangle([1, 1, 3], a, b, c), 3);
    assert.equal(toTriangle([-3, -4, 0], a, b, c), 5);
    assert.equal(toTriangle([2, -2, 0], a, b, c), 2);
    assert.ok(Math.abs(toTriangle([3, 3, 0], a, b, c) - Math.SQRT2) < 1e-12);
  });
});
