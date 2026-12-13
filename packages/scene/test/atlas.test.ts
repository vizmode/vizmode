import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { encode } from "../scripts/anatomy.ts";
import type { Figure } from "../src/atlas.ts";
import {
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
      part(f, key).find((m) => m.key.endsWith("/fill"))!.fill;
    const plain = draw({ figure: "heart" });
    const lit = draw({ figure: "heart", highlight: ["aorta"] });
    assert.deepEqual(fill(lit, "aorta"), fill(plain, "aorta"));
    assert.notDeepEqual(fill(lit, "ventricles"), fill(plain, "ventricles"));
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

  void test("a cutaway draws its cut faces, and its valves in their own colors in every theme", () => {
    setFigureLoader(read);
    const f = draw({ figure: "heart_inside" });
    assert.deepEqual(errors(f), []);
    assert.ok(
      part(f, "ventricles").some((m) => m.key.endsWith("/section")),
      "the cut wall shows its face",
    );
    const valve = part(f, "mitral_valve");
    assert.ok(valve.length > 0);
    assert.ok(valve.every((m) => m.trueColor === true));
    assert.ok(part(f, "ventricles").every((m) => m.trueColor !== true));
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
});
