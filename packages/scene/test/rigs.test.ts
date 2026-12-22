import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import { ALIASES } from "../src/aliases.ts";
import { isDark } from "../src/anatomy.ts";
import { AVIAN_POSES } from "../src/avian.ts";
import { formatColor, parseColor, toOklab } from "../src/color.ts";
import { offered } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { QUADRUPED_POSES } from "../src/quadruped.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Scene["params"] = {}): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, node: string, part: string): Mark[] {
  return f.marks.filter(
    (m) => m.node === node && m.key.split("/").includes(part),
  );
}

function boxOf(marks: readonly Mark[]): Box {
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

const lightness = (m: Mark, which: "fill" | "stroke"): number =>
  toOklab(m[which] as [number, number, number, number])[0];

const animal = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "a",
  use: "Quadruped",
  props,
});

const bird = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "b",
  use: "Avian",
  props,
});

/** A few builds no species names, spanning every part choice. */
const BUILDS: Record<string, unknown>[] = [
  {},
  {
    ears: "pointy",
    whiskers: true,
    color: "black",
    markings: "stripes",
    proportions: { snout: 0.45, tailWidth: 0.5 },
  },
  {
    ears: "pointy",
    tail: "hair",
    feet: "hooves",
    mane: "crest",
    proportions: {
      height: 1.5,
      neck: 1.6,
      neckWidth: 1.6,
      snout: 2,
      jaw: 1.7,
      muzzle: 0.85,
      limbs: 0.75,
      hock: 0.8,
    },
  },
  {
    tail: "tuft",
    feet: "hooves",
    horns: "short",
    udder: true,
    color: "white",
    markings: "spots",
    muzzleColor: "#e9b8b0",
    belly: true,
    proportions: {
      girth: 1.35,
      boxy: 0.75,
      length: 1.3,
      jaw: 1.5,
      muzzle: 1.6,
      hock: 0.6,
    },
  },
  { ears: "round", tail: "stub", mane: "ruff", horns: "curved" },
  {
    legs: "short",
    head: "pointed",
    ears: "round",
    tail: "thin",
    whiskers: true,
  },
  { legs: "short", head: "round", ears: "pointy", tail: "brush" },
  { legs: "long", head: "pointed", ears: "floppy", tail: "thin" },
];

void suite("Quadruped", () => {
  void test("every build draws its keyed parts in every pose, its box fixed", () => {
    for (const build of BUILDS) {
      const box = run([animal(build)]).nodes.get("a")!.box;
      for (const pose of QUADRUPED_POSES) {
        const f = run([animal({ ...build, pose })]);
        const what = `${JSON.stringify(build)} ${pose}`;
        assert.deepEqual(errors(f), [], what);
        for (const part of ["head", "ear", "eye", "nose", "body", "tail"]) {
          assert.ok(marksOf(f, "a", part).length > 0, `${what} ${part}`);
        }
        assert.ok(
          f.marks.every((m) => m.trueColor === true),
          what,
        );
        assert.deepEqual(f.nodes.get("a")!.box, box, what);
      }
    }
  });

  void test("each part choice draws the part it names", () => {
    const has = (props: Record<string, unknown>, part: string) =>
      marksOf(run([animal(props)]), "a", part).length > 0;
    assert.ok(has({ whiskers: true }, "whiskers"));
    assert.ok(!has({}, "whiskers"));
    assert.ok(has({ mane: "crest" }, "mane"));
    assert.ok(has({ mane: "ruff" }, "mane"));
    assert.ok(has({ horns: "short" }, "horns"));
    assert.ok(has({ horns: "curved" }, "horns"));
    assert.ok(has({ markings: "spots" }, "spot0"));
    assert.ok(has({ markings: "stripes" }, "stripe0"));
    assert.ok(has({ belly: true }, "belly"));
    assert.ok(has({ feet: "hooves" }, "legFrontHoof"));
    assert.ok(!has({ feet: "hooves" }, "legFrontPaw"));
    assert.ok(has({ tail: "tuft" }, "tuft"));
    assert.ok(has({ legs: "short" }, "belly"));
    assert.ok(has({ udder: true }, "udder"));
    assert.ok(!has({}, "udder"));
    assert.ok(has({ proportions: { jaw: 1.5 } }, "jaw"));
    assert.ok(!has({}, "jaw"));
    // An elephant's trunk in place of the snout, tusks beside it, fan
    // ears and column feet; a cheetah's tear marks; a giraffe's
    // ossicones; and coats patterned all over, the legs and neck too.
    const elephant = {
      trunk: true,
      tusks: true,
      ears: "fan",
      feet: "columns",
    };
    assert.ok(has(elephant, "trunk") && has(elephant, "tusks"));
    assert.ok(!has(elephant, "snout") && !has(elephant, "nose"));
    assert.ok(has(elephant, "legFrontFoot") && !has(elephant, "legFrontPaw"));
    assert.ok(has({ tears: true }, "tears") && !has({}, "tears"));
    assert.ok(has({ horns: "ossicones" }, "column"));
    assert.ok(has({ markings: "dots" }, "dot0"));
    assert.ok(has({ markings: "dots" }, "legFrontMarks"));
    assert.ok(has({ markings: "patches" }, "patch0"));
    assert.ok(has({ markings: "patches" }, "neckMarkings"));
    assert.ok(has({ markings: "bands" }, "band0"));
    assert.ok(has({ markings: "bands" }, "headband0"));
  });

  void test("hind legs shorter than the fore slope the back; a zebra's mane stands up; a long snout's mouth stays at its end", () => {
    const top = (props: Record<string, unknown>, part: string) =>
      boxOf(marksOf(run([animal(props)]), "a", part)).y1;
    // Its hind legs at 0.8 of the fore's: the hind leg's top drops by
    // more than a tenth, the foreleg's stays.
    const level = { proportions: { height: 2 } };
    const sloped = { proportions: { height: 2, hind: 0.8 } };
    assert.ok(top(sloped, "legBack") < top(level, "legBack") - 0.1);
    assert.ok(
      Math.abs(top(sloped, "legFront") - top(level, "legFront")) < 1e-9,
    );
    const mane = marksOf(run([animal({ mane: "upright" })]), "a", "mane");
    assert.ok(mane.some((m) => m.key.endsWith("tuft0")));
    // The mouth line is no longer on a snout of 2 than on a snout of 1.
    const mouth = (snout: number) => {
      const b = boxOf(
        marksOf(run([animal({ proportions: { snout } })]), "a", "mouth"),
      );
      return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    };
    assert.ok(mouth(2) < mouth(1) * 1.15, `${mouth(1)} ${mouth(2)}`);
  });

  void test("a trunk asks for a round head, and tusks for a trunk", () => {
    assert.match(
      errors(run([animal({ head: "pointed", trunk: true })])).join("\n"),
      /"trunk" is drawn on a round head, and this one is pointed: give "head": "round" too/,
    );
    assert.match(
      errors(run([animal({ tusks: true })])).join("\n"),
      /"tusks" grow beside a trunk: give "trunk": true too/,
    );
  });

  void test("shape parameters make a horse's and a cow's silhouettes", () => {
    const box = (props: Record<string, unknown>, part: string) =>
      boxOf(marksOf(run([animal(props)]), "a", part));
    // A deep jaw makes the head deeper below the eye.
    const head = (jaw: number) =>
      box({ proportions: { jaw, snout: 2 } }, "jaw");
    assert.ok(head(2.2).y0 < head(1.2).y0 - 0.08);
    // A boxy body fills its corners: its box is the oval's, but it has
    // more ink, its back straight.
    const area = (boxy: number) => {
      const m = marksOf(
        run([animal({ proportions: { boxy } })]),
        "a",
        "body",
      )[0]!;
      return m.path.reduce((n, s) => n + s.pts.length, 0);
    };
    assert.ok(area(0.8) > area(0));
    // A hock adds a joint: the hind leg runs hip, stifle, hock, hoof.
    const leg = (hock: number) =>
      marksOf(
        run([animal({ feet: "hooves", proportions: { hock } })]),
        "a",
        "legBackFill",
      )[0]!.path.reduce((n, s) => n + s.pts.length, 0);
    assert.ok(leg(0.8) > leg(0));
    // And a thick neck is broader than a dog's.
    const neck = (neckWidth: number) => {
      const b = box({ proportions: { neckWidth } }, "neck");
      return b.x1 - b.x0;
    };
    assert.ok(neck(1.6) > neck(1) + 0.15);
  });

  void test("no build pants unless its mood or pant says so", () => {
    for (const build of BUILDS) {
      for (const pose of QUADRUPED_POSES) {
        const f = run([animal({ ...build, pose })]);
        assert.equal(
          marksOf(f, "a", "tongue").length +
            marksOf(f, "a", "mouthOpen").length,
          0,
          `${JSON.stringify(build)} ${pose}`,
        );
      }
    }
  });

  void test("relaxed and happy pant on paws, and close the eyes softly on hooves or whiskers", () => {
    const panting = (f: Frame): number =>
      marksOf(f, "a", "tongue").length + marksOf(f, "a", "mouthOpen").length;
    // The eye's height: an open eye is a round dot, a soft one lower, and
    // a happy one an arc bowed up, its stroke and no fill.
    const eye = (f: Frame): Mark => marksOf(f, "a", "eye")[0]!;
    for (const mood of ["relaxed", "happy"]) {
      assert.ok(panting(run([animal({ mood })])) > 0, mood);
      for (const build of [
        { feet: "hooves" },
        { whiskers: true },
        { feet: "hooves", ears: "pointy", proportions: { jaw: 1.7 } },
      ]) {
        const f = run([animal({ ...build, mood })]);
        assert.equal(panting(f), 0, `${JSON.stringify(build)} ${mood}`);
        const calm = eye(run([animal({ ...build })]));
        const box = (m: Mark): Box => markBox(m);
        if (mood === "relaxed") {
          assert.ok(
            box(eye(f)).y1 - box(eye(f)).y0 < box(calm).y1 - box(calm).y0,
            `${JSON.stringify(build)}: a relaxed eye is narrower`,
          );
        } else {
          assert.equal(eye(f).fill, null, `${JSON.stringify(build)}: an arc`);
        }
      }
    }
    // "pant" given pants on any build.
    assert.ok(
      panting(run([animal({ feet: "hooves", mood: "happy", pant: 1 })])) > 0,
    );
  });

  void test("a young one is smaller, its head larger and its legs longer for its body", () => {
    const measure = (props: Record<string, unknown>) => {
      const f = run([animal({ ...props })]);
      const info = f.nodes.get("a")!;
      const head = boxOf(marksOf(f, "a", "head"));
      const body = boxOf(marksOf(f, "a", "body"));
      const leg = boxOf(marksOf(f, "a", "legFront"));
      return {
        height: info.box.y1 - info.box.y0,
        head: (head.x1 - head.x0) / (body.x1 - body.x0),
        leg: (leg.y1 - leg.y0) / (body.x1 - body.x0),
      };
    };
    for (const build of BUILDS.filter((b) => b.legs !== "short")) {
      const adult = measure(build);
      const young = measure({ ...build, age: "young" });
      const what = JSON.stringify(build);
      assert.ok(young.height < 0.75 * adult.height, `${what}: smaller`);
      assert.ok(young.head > 1.2 * adult.head, `${what}: a larger head`);
      assert.ok(young.leg > 1.2 * adult.leg, `${what}: longer legs`);
    }
    // Its feet stand on the bottom of its box, as a grown one's do.
    const f = run([animal({ age: "young", feet: "hooves" })]);
    const hooves = boxOf(marksOf(f, "a", "legFrontHoof"));
    assert.ok(Math.abs(hooves.y0 - f.nodes.get("a")!.box.y0) < 0.02);
  });

  void test("scaled down, its strokes scale with it, so it is the same animal smaller", () => {
    const widths = (scale: number): Map<string, number> => {
      const f = run([
        {
          id: "a",
          use: "Quadruped",
          props: { feet: "hooves" },
          place: { scale },
        },
      ]);
      return new Map(
        f.marks.filter((m) => m.node === "a").map((m) => [m.key, m.width]),
      );
    };
    const full = widths(1);
    const small = widths(0.3);
    for (const [key, w] of full) {
      assert.ok(Math.abs(small.get(key)! - 0.3 * w) < 1e-9, key);
    }
    // The retired names keep the strokes they drew.
    const dog = (scale: number): number[] =>
      run([{ id: "d", use: "Dog", props: {}, place: { scale } }])
        .marks.filter((m) => m.node === "d")
        .map((m) => m.width);
    assert.deepEqual(dog(0.5), dog(1));
  });

  void test("its saddle sits on its back, facing either way, for a rider placed on it", () => {
    for (const facing of ["right", "left"]) {
      for (const build of BUILDS) {
        const f = run([animal({ ...build, facing })]);
        const saddle = f.nodes.get("a")!.anchors.saddle!;
        const body = boxOf(marksOf(f, "a", "body"));
        const what = `${JSON.stringify(build)} ${facing}`;
        assert.ok(
          saddle[0] > body.x0 && saddle[0] < body.x1,
          `${what}: over the body`,
        );
        assert.ok(Math.abs(saddle[1] - body.y1) < 0.08, `${what}: on its top`);
      }
    }
  });

  void test("hooves stand on the ground, hock or none", () => {
    for (const hock of [0, 0.8]) {
      for (const pose of ["stand", "sit", "run"]) {
        const f = run([
          animal({ pose, feet: "hooves", proportions: { hock, height: 1.4 } }),
        ]);
        const ground = f.nodes.get("a")!.box.y0;
        for (const leg of ["legFront", "legBack"]) {
          const hoof = boxOf(marksOf(f, "a", `${leg}Hoof`));
          assert.ok(
            Math.abs(hoof.y0 - ground) < 0.05,
            `${hock} ${pose} ${leg}: ${hoof.y0} vs ${ground}`,
          );
        }
      }
    }
  });

  void test("long legs stand on the ground in every pose, however long", () => {
    for (const height of [0.7, 1, 1.5]) {
      for (const pose of ["stand", "sit", "lie", "bow", "run"]) {
        const f = run([animal({ pose, proportions: { height } })]);
        const ground = f.nodes.get("a")!.box.y0;
        const paw = boxOf(marksOf(f, "a", "legFrontPaw"));
        assert.ok(
          Math.abs(paw.y0 - ground) < 0.05,
          `${height} ${pose}: ${paw.y0} vs ${ground}`,
        );
      }
    }
  });

  void test("proportions stretch the build: a long neck lifts and carries the head", () => {
    const head = (neck: number) =>
      run([animal({ proportions: { neck } })]).nodes.get("a")!.anchors.head!;
    assert.ok(head(1.6)[1] > head(1)[1] + 0.3);
    assert.ok(head(1.6)[0] > head(1)[0] + 0.2);
    const nose = (snout: number) =>
      run([animal({ proportions: { snout } })]).nodes.get("a")!.anchors.nose!;
    assert.ok(nose(2)[0] > nose(1)[0] + 0.4);
    assert.ok(nose(0.5)[0] < nose(1)[0] - 0.2);
  });

  void test("is calm by default, and its moods drive its body as a dog's did", () => {
    assert.equal(marksOf(run([animal()]), "a", "tongue").length, 0);
    assert.equal(
      marksOf(run([animal({ mood: "relaxed" })]), "a", "tongue").length,
      1,
    );
    for (const legs of ["long", "short"]) {
      const calm = run([animal({ legs, unease: 0 })]);
      const afraid = run([animal({ legs, unease: 1 })]);
      const a = (f: Frame) => f.nodes.get("a")!.anchors;
      assert.ok(a(afraid).tail![1] < a(calm).tail![1], legs);
      const ear = (f: Frame) => boxOf(marksOf(f, "a", "ear"));
      assert.notDeepEqual(ear(afraid), ear(calm), legs);
    }
    assert.match(
      errors(run([animal({ mood: "scared" })])).join("\n"),
      /there is no mood "scared"; a Quadruped's moods are calm, relaxed, happy, alert, anxious, afraid/,
    );
    assert.match(
      errors(run([animal({ pose: "gallop" })])).join("\n"),
      /there is no pose "gallop"; a Quadruped's poses are stand, sit, lie, bow, run/,
    );
  });

  void test("wag, lick and sniff each come back to rest at a whole count", () => {
    const at = (props: Record<string, unknown>) =>
      run([animal({ whiskers: true, ...props })]).nodes.get("a")!.anchors;
    assert.deepEqual(at({ wag: 2 }).tail, at({}).tail);
    assert.notDeepEqual(at({ wag: 0.25 }).tail, at({}).tail);
    const nose = (sniff: number) =>
      boxOf(marksOf(run([animal({ sniff })]), "a", "nose"));
    assert.notDeepEqual(nose(0.125), nose(0));
    assert.deepEqual(nose(1), nose(0));
  });

  void test("a dark coat is lifted and lit along its back, not rimmed, so it shows on the dark ground", () => {
    const f = run([animal({ color: "black" })]);
    const body = marksOf(f, "a", "body")[0]!;
    assert.equal(body.stroke, null);
    // Lifted from the coat given, but still dark: black on a light ground.
    assert.ok(lightness(body, "fill") > toOklab(parseColor("#3a3330"))[0]);
    assert.ok(isDark(formatColor(body.fill as never)));
    const band = f.marks.find((m) => m.key.endsWith("/bodyLight/body/light"))!;
    assert.ok(lightness(band, "fill") > lightness(body, "fill") + 0.05);
    // A tan coat is drawn as given, with no band.
    const tan = run([animal({ color: "tan" })]);
    assert.equal(
      formatColor(marksOf(tan, "a", "body")[0]!.fill as never),
      "#d9a066",
    );
    assert.ok(!tan.marks.some((m) => m.key.includes("bodyLight")));
    assert.ok(isDark("#3a3330") && !isDark("#8a5a36"));
  });

  void test("facing left mirrors its anchors and its box", () => {
    for (const legs of ["long", "short"]) {
      const r = run([animal({ legs })]).nodes.get("a")!;
      const l = run([animal({ legs, facing: "left" })]).nodes.get("a")!;
      for (const name of ["nose", "tail", "head", "paw"]) {
        assert.ok(
          Math.abs(l.anchors[name]![0] + r.anchors[name]![0]) < 1e-9,
          `${legs} ${name}`,
        );
      }
    }
  });
});

void suite("Avian", () => {
  const BIRDS: Record<string, unknown>[] = [
    {},
    { color: "#2f2b2c", tail: "square", proportions: { beak: 1.5 } },
    {
      face: "front",
      tufts: true,
      iris: "#f2b52a",
      beak: "hook",
      talons: true,
      markings: "bars",
      posture: 82,
    },
    { beak: "hook", brow: true, talons: true, posture: 58, tail: "square" },
    { beak: "flat", tail: "pointed", markings: "spots", posture: 10 },
    { beak: "long", tufts: true, proportions: { height: 2, beak: 2.5 } },
  ];

  void test("every build draws its keyed parts in every pose, its box fixed", () => {
    for (const build of BIRDS) {
      const box = run([bird(build)]).nodes.get("b")!.box;
      // Tobogganing and swimming under water are a penguin's, refused to a
      // bird without flippers, and running and lying ask for legs that show.
      for (const pose of AVIAN_POSES.filter(
        (p) => !["toboggan", "swim", "run", "lie"].includes(p),
      )) {
        const f = run([bird({ ...build, pose, perch: true })]);
        const what = `${JSON.stringify(build)} ${pose}`;
        assert.deepEqual(errors(f), [], what);
        for (const part of [
          "head",
          "beak",
          "eye",
          "wing",
          "tail",
          "body",
          "breast",
          "gullet",
        ]) {
          assert.ok(marksOf(f, "b", part).length > 0, `${what} ${part}`);
        }
        assert.deepEqual(f.nodes.get("b")!.box, box, what);
      }
    }
  });

  void test("the owl's parts are choices any bird may make", () => {
    const has = (props: Record<string, unknown>, part: string) =>
      marksOf(run([bird(props)]), "b", part).length > 0;
    // A face turned to the viewer, with or without tufts or an iris.
    assert.ok(has({ face: "front" }, "disc"));
    assert.ok(has({ face: "front" }, "eyeL"));
    assert.ok(!has({ face: "front" }, "tuftL"));
    assert.ok(has({ face: "front", tufts: true }, "tuftL"));
    assert.ok(has({ tufts: true }, "crest"));
    assert.ok(has({ iris: "#f2b52a" }, "iris"));
    assert.ok(!has({}, "iris"));
    assert.ok(has({ talons: true }, "claw0"));
    assert.ok(!has({}, "claw0"));
    assert.ok(has({ brow: true }, "brow"));
    assert.ok(has({ markings: "bars" }, "bar0"));
  });

  void test("a crow is lifted, its back and near wing lit, its eye ringed, so it shows on the dark ground", () => {
    const f = run([
      bird({
        color: "#2f2b2c",
        plumage: { legs: "#3a3536", beak: "#2a2627" },
      }),
    ]);
    const body = marksOf(f, "b", "body")[0]!;
    assert.equal(body.stroke, null);
    assert.ok(lightness(body, "fill") > toOklab(parseColor("#2f2b2c"))[0]);
    const band = f.marks.find((m) => m.key.endsWith("/bodyLight/body/light"))!;
    assert.ok(lightness(band, "fill") > lightness(body, "fill") + 0.05);
    const wing = marksOf(f, "b", "wing")[0]!;
    assert.ok(lightness(wing, "fill") > lightness(body, "fill") + 0.05);
    const ball = marksOf(f, "b", "ball")[0]!;
    assert.ok(ball.stroke !== null && lightness(ball, "stroke") > 0.5);
    // A brown bird's far wing is a step into shade, its near one a step
    // into light, and neither is outlined.
    const hawk = run([bird({ color: "#7b5434" })]);
    const fill = (part: string) => marksOf(hawk, "b", part)[0]!;
    assert.ok(
      lightness(fill("wingFar"), "fill") < lightness(fill("body"), "fill"),
    );
    assert.ok(
      lightness(fill("wing"), "fill") > lightness(fill("body"), "fill"),
    );
    assert.equal(fill("wingFar").stroke, null);
  });

  void test("prey riding any bird's gullet ends in its belly", () => {
    for (const build of [{}, { face: "front" }]) {
      const f = run(
        [
          bird(build),
          {
            id: "m",
            use: "Quadruped",
            props: { legs: "short", head: "pointed" },
            place: [
              { along: "b.gullet", param: "s", orient: true },
              { scale: 0.4 },
            ],
          },
        ],
        { s: { value: 1, min: 0, max: 1 } },
      );
      assert.deepEqual(errors(f), []);
      const m = f.nodes.get("m")!.box;
      const belly = f.nodes.get("b")!.anchors.belly!;
      const mid = [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2];
      assert.ok(Math.hypot(mid[0]! - belly[0], mid[1]! - belly[1]) < 0.3);
    }
  });

  void test("plumage colors follow the back unless given", () => {
    const f = run([bird({ color: "#336699", plumage: { breast: "#ffcc00" } })]);
    const fill = (part: string) =>
      formatColor(marksOf(f, "b", part)[0]!.fill as never);
    assert.equal(fill("body"), "#336699");
    assert.equal(fill("patch"), "#ffcc00");
    // A falcon's cheek, a hummingbird's throat and dark wings, a drake's
    // collar: each drawn only when given.
    const plain = run([bird({})]);
    for (const part of ["cheek", "malar", "throat", "collar"]) {
      assert.equal(marksOf(plain, "b", part).length, 0, part);
    }
    const dressed = run([
      bird({
        color: "#2f8a52",
        plumage: {
          cheek: "#ffffff",
          throat: "#c3203a",
          collar: "#ffffff",
          wing: "#3a3a3e",
        },
      }),
    ]);
    for (const part of ["cheek", "malar", "throat", "collar"]) {
      assert.ok(marksOf(dressed, "b", part).length > 0, part);
    }
    const dark = (f: typeof plain) =>
      lightness(marksOf(f, "b", "wing")[0]!, "fill");
    assert.ok(dark(dressed) < dark(plain) - 0.1);
  });
});

/**
 * Each retired component's drawing, anchors and box, hashed: Pour and
 * Heap as the code before #106 drew them, Dog, Bird and Rodent as they
 * have drawn since figures went flat (2026-12-07), which changed their
 * paint on purpose and none of their geometry, and since whiskers and
 * wing bars took a pen's weight. The hooked birds, the owl and the
 * hawk, changed on purpose once more (2026-12-14, notebooks/assets.md):
 * a hook drawn deep, curved and hooked past the lower mandible, a
 * front-facing hook drawn from the front, and a brow that shades the
 * eye. The two caught between wingbeats changed on purpose as well
 * (2026-12-22): a beat goes down first, and folds the wing as it comes
 * up. The aliases must keep drawing every one exactly so. Hashed
 * through drawingDigest since #168: the same drawings, with the same
 * digest on arm64 and x86-64.
 */
const GOLDEN: [string, Record<string, unknown>, string][] = [
  ["Dog", {}, "bf4b2dd5b5f02a9d"],
  [
    "Dog",
    {
      pose: "sit",
      mood: "happy",
      ears: "pointy",
      color: "golden",
      wag: 1.3,
      facing: "left",
    },
    "cb2b0ebafc1479de",
  ],
  [
    "Dog",
    { pose: "lie", mood: "afraid", color: "cream", lick: 0.2 },
    "dd3fac790c0f2225",
  ],
  [
    "Dog",
    {
      pose: "bow",
      pant: 1,
      unease: 0.5,
      alert: 0.4,
      color: "brown",
      joints: { ears: 20, tail: -15, head: 10 },
    },
    "c0dd4658cc35474e",
  ],
  ["Bird", {}, "86d05f2a6d7ea0df"],
  [
    "Bird",
    { kind: "owl", perch: true, beak: 0.4, neck: 0.3, eyes: 0.5 },
    "095a9782820281b3",
  ],
  [
    "Bird",
    { kind: "hawk", pose: "fly", flap: 0.3, facing: "left" },
    "2b86ab31ad17b8d2",
  ],
  [
    "Bird",
    { pose: "peck", color: "sparrow", beak: 1, wings: 1, head: 20 },
    "9be041cd43c2c8fd",
  ],
  [
    "Bird",
    { kind: "owl", color: "barn", pose: "fly", flap: 1.6 },
    "475f5c944eecd65d",
  ],
  ["Rodent", {}, "e874c6914306815e"],
  ["Rodent", { kind: "rat", pose: "sit", eyes: 0.3 }, "d9bb1aa6874cfef5"],
  [
    "Rodent",
    { pose: "run", color: "white", facing: "left", tail: 30, sniff: 0.3 },
    "b9a245e29108082f",
  ],
  ["Pour", { from: [0, 2], to: [2, 0], t: 0.5 }, "0d13fc924257d275"],
  [
    "Pour",
    { from: [-1, 1], to: [1, -1], t: 0.9, width: 0.08, splash: false, seed: 4 },
    "b6e222489eedcced",
  ],
  ["Heap", { fill: 0.6, shape: "coin" }, "5be9182e5399cb0e"],
  ["Heap", { n: 80, size: 0.12, shape: "grain", seed: 3 }, "72c29d3a6a29e804"],
];

void suite("retired names", () => {
  void test("each draws exactly as its form draws it", () => {
    const ctx = { shapeOf: () => undefined } as never;
    const differ: string[] = [];
    for (const [name, props, hash] of GOLDEN) {
      const c = STANDARD_COMPONENTS.get(name)!;
      const p = c.props.parse(props);
      const now = drawingDigest([
        c.render(p, ctx),
        c.anchors?.(p, ctx) ?? null,
        c.bounds?.(p, ctx) ?? null,
      ]);
      if (now !== hash) {
        differ.push(`${name} ${JSON.stringify(props)}: ${now}, not ${hash}`);
      }
    }
    assert.deepEqual(differ, []);
  });

  void test("resolve, check clean, and are offered nowhere", () => {
    const names = [...ALIASES.keys()];
    assert.deepEqual(names, ["Dog", "Rodent", "Bird", "Pour", "Heap"]);
    for (const name of names) {
      assert.equal(STANDARD_COMPONENTS.get(name), ALIASES.get(name));
      assert.ok(!offered(STANDARD_COMPONENTS).includes(name), name);
    }
    for (const form of ["Quadruped", "Avian", "Liquid", "Particles"]) {
      assert.ok(offered(STANDARD_COMPONENTS).includes(form), form);
    }
    const f = run([
      { id: "d", use: "Dog", props: {}, place: { at: "left", margin: 1 } },
      { id: "o", use: "Bird", props: { kind: "owl" } },
      {
        id: "m",
        use: "Rodent",
        props: {},
        place: { at: "right", margin: 1 },
      },
    ]);
    assert.deepEqual(
      f.issues.map(formatIssue),
      [],
      "old names check without a word",
    );
    // A misspelled name is never pointed at a retired one.
    const typo = run([{ id: "x", use: "Dogg", props: {} }]);
    assert.doesNotMatch(errors(typo).join("\n"), /Dog"/);
  });
});
