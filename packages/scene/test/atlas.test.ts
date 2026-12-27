import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { FigureSpec } from "../scripts/anatomy.ts";
import { encode, sideOf, toTriangle } from "../scripts/anatomy.ts";
import { versionOf } from "../scripts/figure-asset.ts";
import type { Figure } from "../src/atlas.ts";
import { Anatomy, decodeLoop, figureOf } from "../src/atlas.ts";
import type { AssetTable } from "../src/catalog.ts";
import {
  LEGACY_PINS,
  assetCredits,
  assetProblems,
  encodeAsset,
  pinOf,
} from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import type { RenderContext } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { transformBox } from "../src/geometry.ts";
import { pathBounds } from "../src/path.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const DIR = new URL("../anatomy/figures/", import.meta.url);
const KEPT = new URL("../anatomy/kept/", import.meta.url);

/** A figure's file, as the repository holds its newest version. */
function file(name: string): Figure {
  return JSON.parse(
    fs.readFileSync(new URL(`${name}.json`, DIR), "utf8"),
  ) as Figure;
}

/** Versions a test made, by name and version. */
const made = new Map<string, Figure>();

/** An asset's version, from the repository or as a test made it. */
function read(name: string, version: string): Figure | undefined {
  const own = made.get(`${name}@${version}`);
  if (own !== undefined) {
    return own;
  }
  for (const url of [
    new URL(`${name}.json`, DIR),
    new URL(`${name}/${version}.json`, KEPT),
  ]) {
    if (fs.existsSync(url)) {
      const text = fs.readFileSync(url, "utf8");
      if (versionOf(text) === version) {
        return JSON.parse(text) as Figure;
      }
    }
  }
  return undefined;
}

/** The figure a story made before pins draws. */
function legacy(name: string): Figure {
  return read(name, LEGACY_PINS[name]!.version)!;
}

function draw(props: Record<string, unknown>, assets?: AssetTable): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "h", use: "Anatomy", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(
    scene,
    STANDARD_COMPONENTS,
    shaper,
    assets === undefined ? {} : { assets },
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** A part's marks, by the part's key. */
function part(f: Frame, key: string): Mark[] {
  return f.marks.filter((m) => m.key.startsWith(`h/${key}/`));
}

/** A context that knows the story's pins, as a frame's does. */
function context(assets?: AssetTable): RenderContext {
  return {
    asset: (n: string) => pinOf(assets, n),
    assetNames: () => Object.keys(LEGACY_PINS),
  } as unknown as RenderContext;
}

void suite("anatomy figures", () => {
  void test("every figure is an asset that keeps the contract, its sides with the same parts", () => {
    const files = fs
      .readdirSync(DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""))
      .sort();
    assert.ok(files.length >= 15);
    for (const name of files) {
      const text = fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
      const fig = JSON.parse(text) as Figure;
      assert.deepEqual(assetProblems(fig), [], name);
      assert.equal(fig.name, name);
      assert.equal(fig.family, "anatomy");
      // Its bytes are as hosts store them, so its version is theirs.
      assert.equal(encodeAsset(fig), text, `${name} is stored as encoded`);
      const keys = fig.parts.map((p) => p.key);
      for (const side of [fig.body, fig.body.left]) {
        if (side === undefined) {
          continue;
        }
        for (const p of side.parts) {
          assert.ok(keys.includes(p.key), `${name}.${p.key} is in the head`);
          assert.ok(p.d.length > 0, `${name}.${p.key} has an outline`);
        }
      }
      if (fig.body.left !== undefined) {
        assert.deepEqual(fig.sides, ["right", "left"]);
        assert.deepEqual(
          fig.body.left.parts.map((p) => p.key),
          fig.body.parts.map((p) => p.key),
          name,
        );
      }
    }
  });

  void test("a part's terms are FMA concepts and Cell Ontology types, by their ids", () => {
    const fig = JSON.parse(
      fs.readFileSync(new URL("liver_lobule.json", DIR), "utf8"),
    ) as Figure;
    assert.deepEqual(fig.parts.find((p) => p.key === "hepatocytes")?.terms, {
      cl: ["CL:0000182"],
    });
    const withTerms = (terms: unknown) => ({
      ...fig,
      parts: [{ key: "hepatocytes", name: "Hepatocytes", terms }],
    });
    assert.deepEqual(
      assetProblems(withTerms({ fma: ["FMA14515"], cl: ["CL:0000182"] })),
      [],
    );
    assert.deepEqual(assetProblems(withTerms({ cl: ["CL_0000182"] })), [
      `the part "hepatocytes" lists its "cl" terms as ids of the form ^CL:\\d{7}$`,
    ]);
    assert.deepEqual(assetProblems(withTerms({ uberon: ["UBERON:0002107"] })), [
      `the part "hepatocytes" names terms of "uberon", not one of fma, cl, go`,
    ]);
    assert.deepEqual(assetProblems(withTerms(["CL:0000182"])), [
      `the part "hepatocytes" gives its "terms" by vocabulary`,
    ]);
  });

  void test("a figure's subject names its own parts", () => {
    const fig = JSON.parse(
      fs.readFileSync(new URL("thyroid_gland.json", DIR), "utf8"),
    ) as Figure;
    assert.deepEqual(fig.subject, ["thyroid_gland"]);
    assert.deepEqual(assetProblems({ ...fig, subject: ["thyroid"] }), [
      `"subject" names "thyroid", which is no part's key`,
    ]);
    assert.deepEqual(assetProblems({ ...fig, subject: "thyroid_gland" }), [
      `"subject" is a list of words`,
    ]);
  });

  void test("an asset says it is of a person by true, or says nothing", () => {
    const fig = JSON.parse(
      fs.readFileSync(new URL("thyroid_gland.json", DIR), "utf8"),
    ) as Figure;
    assert.deepEqual(assetProblems({ ...fig, person: true }), []);
    assert.deepEqual(assetProblems({ ...fig, person: false }), [
      `"person" is true, or left out`,
    ]);
  });

  void test("a current version credits its sources as they are known now, and a replaced one as it did", () => {
    const fig = JSON.parse(
      fs.readFileSync(new URL("liver_lobule.json", DIR), "utf8"),
    ) as Figure;
    const [source, ...rest] = fig.sources;
    const credited = (as: object) => ({
      ...fig,
      sources: [{ ...source!, ...as }, ...rest],
    });
    const reworded = credited({ note: "as it was worded then" });
    assert.deepEqual(assetProblems(reworded), [
      `the source "${source!.id}" must be credited as SOURCES credits it`,
    ]);
    assert.deepEqual(assetProblems(reworded, { pinned: true }), []);
    // Its page may have moved since: the link shown is the one known now.
    const moved = credited({ url: "https://example.org/where-it-was" });
    assert.deepEqual(assetProblems(moved), []);
    // A source no one knows can't be credited, whichever version names it.
    const [unknown] = assetProblems(credited({ id: "nowhere" }), {
      pinned: true,
    });
    assert.match(unknown!, /^the source "nowhere" is not one of /);
  });

  void test("every pin a story made before pins draws with is a version the repository holds", () => {
    for (const [name, pin] of Object.entries(LEGACY_PINS)) {
      const fig = read(name, pin.version);
      assert.ok(fig !== undefined, `${name} at ${pin.version}`);
      assert.deepEqual(
        pin.sources,
        fig.sources.map((x) => x.id),
      );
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
    setAssetLoader(read);
    const f = draw({ figure: "heart" });
    assert.deepEqual(errors(f), []);
    for (const p of file("heart").parts) {
      const keys = part(f, p.key).map((m) => m.key.split("/").at(-1));
      assert.ok(keys.includes("fill"), `${p.key} has its fill`);
      assert.ok(keys.includes("outline"), `${p.key} has its outline`);
    }
  });

  void test("highlight fades the other parts, and hide leaves parts out", () => {
    setAssetLoader(read);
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

  void test("a space shows the page through it, until it is highlighted", () => {
    setAssetLoader(read);
    const figure = "lumbar_vertebra";
    const version = versionOf(
      fs.readFileSync(new URL(`${figure}.json`, DIR), "utf8"),
    );
    const of = (props: Record<string, unknown>) =>
      part(
        draw({ figure, ...props }, { [figure]: { version, sources: [] } }),
        "spinal_canal",
      ).find((m) => m.key.endsWith("/fill"))!.opacity;
    const plain = of({});
    assert.ok(plain > 0 && plain < 0.5);
    assert.equal(of({ highlight: ["l5"] }), plain);
    assert.equal(of({ highlight: ["spinal_canal"] }), 1);
  });

  void test("a part the figure lacks is refused with the parts it has", () => {
    setAssetLoader(read);
    const [e] = errors(draw({ figure: "heart", highlight: ["aortta"] }));
    assert.match(e!, /heart has no part "aortta"/);
    assert.match(e!, /did you mean "aorta"/);
    assert.match(e!, /its parts are ventricles, /);
  });

  void test("a part a figure of many parts lacks is answered with the parts like it", () => {
    setAssetLoader(read);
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

  void test("a figure there is none of is refused, with a near name and the search", () => {
    setAssetLoader(read);
    const [e] = errors(draw({ figure: "hart" }));
    assert.match(e!, /no figure is named "hart"/);
    assert.match(e!, /did you mean "heart"/);
    assert.match(e!, /scene_library \{"assets": "hart"\} finds figures/);
  });

  void test("a story draws the version it pinned, and one made before pins the migration's", () => {
    setAssetLoader(read);
    // A later version of the knee, without its fibula.
    const knee = file("knee");
    const later: Figure = {
      ...knee,
      body: {
        ...knee.body,
        parts: knee.body.parts.filter((p) => p.key !== "fibula"),
      },
    };
    const version = versionOf(encodeAsset(later));
    made.set(`knee@${version}`, later);
    const pinned = { knee: { version, sources: ["bodyparts3d"] } };
    const before = draw({ figure: "knee", size: 3.3 });
    assert.ok(part(before, "fibula").length > 0, "the migration's knee");
    const after = draw({ figure: "knee", size: 3.3 }, pinned);
    assert.deepEqual(errors(after), []);
    assert.equal(part(after, "fibula").length, 0, "the pinned knee");
    assert.ok(part(after, "tibia").length > 0);
    // A version no host has is said, never drawn as another.
    const [e] = errors(
      draw(
        { figure: "knee", size: 3.3 },
        { knee: { version: "0123456789abcdef", sources: [] } },
      ),
    );
    assert.match(e!, /the figure "knee" could not be found/);
  });

  void test("a story draws every version kept for it, whatever has been drawn since", () => {
    setAssetLoader(read);
    for (const name of fs.readdirSync(KEPT)) {
      for (const f of fs.readdirSync(new URL(`${name}/`, KEPT))) {
        const version = f.replace(/\.json$/, "");
        const was = read(name, version);
        assert.ok(was !== undefined, `${name}/${f} is the version it says`);
        const pins = {
          [name]: { version, sources: was.sources.map((s) => s.id) },
        };
        const frame = draw({ figure: name }, pins);
        assert.deepEqual(errors(frame), [], name);
        for (const p of was.body.parts) {
          assert.ok(part(frame, p.key).length > 0, `${name}.${p.key}`);
        }
      }
    }
  });

  void test("the picture waits while a figure comes, then draws it", async () => {
    let arrive!: (f: Figure) => void;
    setAssetLoader(
      () =>
        new Promise<Figure>((done) => {
          arrive = done;
        }),
    );
    // Sizes no other test draws: a component's renders are kept by
    // their props, so the same props would give an earlier picture.
    const waiting = draw({ figure: "heart", size: 5.5 });
    assert.ok(waiting.pending !== undefined, "it waits");
    assert.throws(
      () => figureOf("heart", context()),
      /waiting for the figure "heart"/,
    );
    arrive(legacy("heart"));
    await waiting.pending;
    const drawn = draw({ figure: "heart", size: 5.5 });
    assert.deepEqual(errors(drawn), []);
    assert.ok(part(drawn, "aorta").length > 0);
  });

  void test("a figure that fails to come is said, in words", async () => {
    setAssetLoader(() => Promise.reject(new Error("offline")));
    const waiting = draw({ figure: "heart", size: 4.5 });
    await waiting.pending;
    assert.throws(
      () => figureOf("heart", context()),
      /could not be loaded: offline/,
    );
    const [e] = errors(draw({ figure: "heart", size: 4.5 }));
    assert.match(e!, /the figure "heart" could not be loaded: offline/);
  });

  void test("a figure that failed is asked for again at the next real need", async () => {
    let online = false;
    let asked = 0;
    setAssetLoader(async (name, version) => {
      asked += 1;
      if (!online) {
        throw new Error("offline");
      }
      return read(name, version);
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
    setAssetLoader(read);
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
    setAssetLoader(read);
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

  void test("a story owes a credit to each source its figures came from, by their pins", () => {
    const uses = (assets: AssetTable | undefined, ...figures: string[]) => [
      {
        beat: {
          script: figures.map((figure, i) => ({
            add: { id: `a${i}`, use: "Anatomy", props: { figure } },
          })),
        },
        ...(assets === undefined ? {} : { assets }),
      },
    ];
    const ids = (e: Parameters<typeof assetCredits>[0]) =>
      assetCredits(e).map(([id]) => id);
    assert.deepEqual(ids(uses(undefined, "heart", "knee")), ["bodyparts3d"]);
    assert.deepEqual(ids(uses(undefined, "heart", "lungs")), [
      "bodyparts3d",
      "hra",
    ]);
    assert.deepEqual(ids(uses(undefined, "nowhere")), []);
    assert.deepEqual(
      ids([{ beat: { script: [{ add: { id: "b", use: "Box" } }] } }]),
      [],
    );
    // A pin says what its version owes.
    assert.deepEqual(
      ids(
        uses(
          { femur: { version: "0123456789abcdef", sources: ["hra"] } },
          "femur",
        ),
      ),
      ["hra"],
    );
    // A prop of that name on a story's own component owes nothing.
    assert.deepEqual(
      ids([
        {
          beat: {
            script: [
              { add: { id: "m", use: "Mine", props: { figure: "heart" } } },
            ],
          },
        },
      ]),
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
    setAssetLoader(read);
    for (const name of ["knee", "knee_side", "hip", "hip_side"]) {
      assert.ok(file(name).body.left !== undefined, `${name} has a left`);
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
    const fig = file("knee").body;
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
    setAssetLoader(read);
    const entry = legacy("hip_side").body;
    // The box is the figure's, once it has come.
    assert.deepEqual(errors(draw({ figure: "hip_side", size: 4 })), []);
    const box = (side?: string) =>
      Anatomy.bounds!(
        {
          figure: "hip_side",
          size: 4,
          at: [0, 0],
          ...(side === undefined ? {} : { side }),
        } as never,
        context(),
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
    assert.match(e!, /scene_library \{"assets": "heart left"\}/);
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
