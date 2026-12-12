import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import {
  ICON_KINDS,
  ICON_NAMES,
  Icon,
  nearIcons,
  resolveIcon,
} from "../src/icons.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

const icon = (props: Record<string, unknown>): SceneNode => ({
  id: "i",
  use: "Icon",
  props,
});

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, part: string): Mark[] {
  return f.marks.filter((m) => m.key.split("/").includes(part));
}

function boxOf(marks: readonly Mark[]): Box {
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

void suite("Icon", () => {
  void test("every icon draws inside its square, at any size", () => {
    for (const name of ICON_NAMES) {
      for (const size of [1, 0.5, 2]) {
        const f = run([icon({ name, size })]);
        assert.deepEqual(errors(f), [], name);
        assert.ok(f.marks.length > 0, name);
        const b = boxOf(f.marks);
        const h = size / 2;
        // Its geometry stays inside the square; only half a stroke may
        // reach past it.
        const slack = (2.3 / 24) * size;
        assert.ok(
          b.x0 >= -h - slack &&
            b.x1 <= h + slack &&
            b.y0 >= -h - slack &&
            b.y1 <= h + slack,
          `${name} at ${size}: ${JSON.stringify(b)}`,
        );
        assert.deepEqual(f.nodes.get("i")!.box, {
          x0: -h,
          y0: -h,
          x1: h,
          y1: h,
        });
      }
    }
  });

  void test("its strokes grow with its size", () => {
    const width = (size: number) =>
      marksOf(run([icon({ name: "bowl", size })]), "body")[0]!.width;
    assert.ok(Math.abs(width(2) - 2 * width(1)) < 1e-9);
  });

  void test("an unknown name lists the near ones, and every name", () => {
    const message = errors(run([icon({ name: "pann" })])).join("\n");
    assert.match(
      message,
      /node "i": prop "name": there is no icon "pann"; the nearest are "pan", /,
    );
    assert.match(message, /The icons are bowl, pan, pot, burner/);
    assert.equal(nearIcons("flame")[0], "fire");
    assert.ok(nearIcons("flam").includes("fire"));
    assert.equal(nearIcons("hart")[0], "heart");
  });

  void test("other words for a thing draw the same thing", () => {
    const keys = (name: string) =>
      run([icon({ name })]).marks.map((m) => m.key);
    assert.deepEqual(keys("mug"), keys("cup"));
    assert.deepEqual(keys("castle"), keys("fort"));
    assert.deepEqual(keys("cavalry"), keys("horse"));
  });

  void test("level fills a vessel to its height, keeping its outline over it", () => {
    const surface = (level: number) => {
      const f = run([icon({ name: "cup", level })]);
      return marksOf(f, "liquid");
    };
    assert.equal(surface(0).length, 0);
    const half = surface(0.5);
    const full = surface(1);
    assert.equal(half.length, 1);
    // The fill is clipped to the cup and its top rises with the level.
    assert.ok(half[0]!.clip !== undefined);
    assert.ok(markBox(full[0]!).y1 > markBox(half[0]!).y1 + 0.2);
    const f = run([icon({ name: "cup", level: 1 })]);
    const order = f.marks.map((m) => m.key);
    assert.ok(
      order.indexOf("i/liquidEdge") > order.indexOf("i/liquid/surface"),
    );
  });

  void test("level sizes a burner's flames and turns a timer's hand", () => {
    assert.equal(
      marksOf(run([icon({ name: "burner", level: 0 })]), "flameM").length,
      0,
    );
    const tall = (level: number) =>
      boxOf(marksOf(run([icon({ name: "burner", level })]), "flameM"));
    assert.ok(tall(1).y1 > tall(0.4).y1 + 0.1);
    const hand = (level: number) =>
      boxOf(marksOf(run([icon({ name: "timer", level })]), "hand"));
    // A quarter gone points right, half gone points down.
    assert.ok(hand(0.25).x1 > hand(0).x1 + 0.2);
    assert.ok(hand(0.5).y0 < hand(0.25).y0 - 0.2);
  });

  void test("level is a thermometer's reading, its column rising from the bulb", () => {
    const column = (level: number) =>
      boxOf(marksOf(run([icon({ name: "thermometer", level })]), "column"));
    const low = column(0);
    const high = column(1);
    // The column always starts in the bulb, and its top rises.
    assert.ok(Math.abs(low.y0 - high.y0) < 1e-9);
    assert.ok(high.y1 > low.y1 + 0.35);
    assert.ok(column(0.5).y1 > low.y1 && column(0.5).y1 < high.y1);
    // The bulb stays full however cold it is.
    assert.equal(
      marksOf(run([icon({ name: "thermometer", level: 0 })]), "bulb").length,
      1,
    );
  });

  void test("level is how much a factory smokes and a reactor steams", () => {
    for (const [name, part] of [
      ["factory", "smoke"],
      ["reactor", "steam"],
    ] as const) {
      assert.equal(marksOf(run([icon({ name, level: 0 })]), part).length, 0);
      const big = boxOf(marksOf(run([icon({ name })]), part));
      const small = boxOf(marksOf(run([icon({ name, level: 0.4 })]), part));
      assert.ok(big.x1 - big.x0 > small.x1 - small.x0 + 0.05, name);
    }
  });

  void test("the science icons answer to the words a story uses", () => {
    const keys = (name: string) =>
      run([icon({ name })]).marks.map((m) => m.key);
    for (const [word, name] of [
      ["temperature", "thermometer"],
      ["snow", "snowflake"],
      ["wheat", "grain"],
      ["cattle", "cow"],
      ["nuclear", "reactor"],
      ["forest", "tree"],
    ] as const) {
      assert.deepEqual(keys(word), keys(name), word);
    }
    assert.equal(nearIcons("thermometr")[0], "thermometer");
    assert.equal(nearIcons("snowflakes")[0], "snowflake");
  });

  void test("a label sits under it, and its box makes room", () => {
    const f = run([icon({ name: "glove", label: "gloves on" })]);
    const label = boxOf(marksOf(f, "label"));
    const box = f.nodes.get("i")!.box;
    assert.ok(label.y1 < -0.5);
    assert.ok(box.y0 <= label.y0 + 0.05);
    assert.ok(box.x0 <= label.x0 && box.x1 >= label.x1);
  });

  void test("follows the theme, as a Box does: its colors are not true colors", () => {
    const f = run([icon({ name: "heart" })]);
    assert.ok(f.marks.every((m) => m.trueColor !== true));
  });

  void test("every icon draws inside its square at every level", () => {
    for (const name of ICON_NAMES) {
      for (const level of [0, 0.3, 0.5, 0.99, 1]) {
        const f = run([icon({ name, size: 2, level })]);
        assert.deepEqual(errors(f), [], name);
        if (f.marks.length === 0) {
          continue;
        }
        const b = boxOf(f.marks);
        const slack = (2.3 / 24) * 2;
        assert.ok(
          b.x0 >= -1 - slack &&
            b.x1 <= 1 + slack &&
            b.y0 >= -1 - slack &&
            b.y1 <= 1 + slack,
          `${name} at level ${level}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("every icon is listed under exactly one kind", () => {
    const listed = Object.values(ICON_KINDS).flat();
    assert.deepEqual([...listed].sort(), [...ICON_NAMES].sort());
    assert.equal(new Set(listed).size, listed.length);
  });

  void test("a name finds its icon in the plural, in capitals and with spaces", () => {
    for (const [word, name] of [
      ["spears", "spear"],
      ["axes", "ax"],
      ["babies", "baby"],
      ["Light bulb", "bulb"],
      ["foot-prints", "footprints"],
      ["Caves", "cave"],
      ["chains", "chain"],
      ["swords", "sword"],
    ] as const) {
      assert.equal(resolveIcon(word), name, word);
    }
    assert.equal(resolveIcon("toString"), undefined);
    assert.match(
      errors(run([icon({ name: "toString" })])).join("\n"),
      /there is no icon "toString"/,
    );
  });

  void test("the forms a story reaches for answer to its words", () => {
    for (const [word, name] of [
      ["beast", "animal"],
      ["creature", "animal"],
      ["lance", "spear"],
      ["tool", "hammer"],
      ["axe", "ax"],
      ["den", "cave"],
      ["shelter", "hut"],
      ["infant", "baby"],
      ["crib", "cradle"],
      ["tracks", "footprints"],
      ["ship", "boat"],
      ["wagon", "cart"],
      ["treaty", "scroll"],
      ["peace", "dove"],
      ["treasure", "chest"],
      ["tomb", "grave"],
      ["sea", "wave"],
      ["king", "crown"],
    ] as const) {
      assert.equal(resolveIcon(word), name, word);
    }
    // Every name is its own icon: no other word hides one.
    for (const name of ICON_NAMES) {
      assert.equal(resolveIcon(name), name);
    }
    assert.equal(nearIcons("footprnts")[0], "footprints");
    assert.equal(nearIcons("hourglas")[0], "hourglass");
  });

  void test("level is the sand run through an hourglass", () => {
    const sand = (level: number, part: string) =>
      marksOf(run([icon({ name: "hourglass", level })]), part);
    assert.equal(sand(0, "sandBottom").length, 0);
    assert.equal(sand(1, "sandTop").length, 0);
    assert.equal(sand(0, "stream").length, 0);
    assert.equal(sand(0.5, "stream").length, 1);
    // The sand below rises as the sand above sinks.
    const below = (level: number) => boxOf(sand(level, "sandBottom")).y1;
    assert.ok(below(0.8) > below(0.3) + 0.1);
    const above = (level: number) => boxOf(sand(level, "sandTop")).y1;
    assert.ok(above(0.3) > above(0.8) + 0.1);
  });

  void test("level is the hour on a clock, its minute hand twelve times as fast", () => {
    const tip = (level: number, hand: string) => {
      const b = boxOf(marksOf(run([icon({ name: "clock", level })]), hand));
      return [b.x0 + b.x1, b.y0 + b.y1];
    };
    // Three o'clock: the hour hand right, the minute hand up.
    const hour = tip(0.25, "hour");
    assert.ok(hour[0]! > 0.1 && Math.abs(hour[1]!) < 0.02);
    const minute = tip(0.25, "minute");
    assert.ok(minute[1]! > 0.2 && Math.abs(minute[0]!) < 0.02);
  });

  void test("level is the candle left, the footprints shown and the chest open", () => {
    const tall = (level: number) =>
      boxOf(marksOf(run([icon({ name: "candle", level })]), "wax"));
    assert.ok(tall(1).y1 > tall(0.4).y1 + 0.2);
    assert.equal(
      marksOf(run([icon({ name: "candle", level: 0 })]), "flame").length,
      0,
    );
    const prints = (level: number) =>
      run([icon({ name: "footprints", level })]).marks.filter((m) =>
        /print\d$/.test(m.key),
      ).length;
    assert.deepEqual([0, 0.25, 0.5, 1].map(prints), [0, 1, 2, 4]);
    const lid = (level: number) =>
      boxOf(marksOf(run([icon({ name: "chest", level })]), "lid"));
    assert.ok(lid(1).y1 > lid(0).y1 + 0.1);
    assert.equal(
      marksOf(run([icon({ name: "chest", level: 0 })]), "treasure").length,
      0,
    );
    assert.equal(
      marksOf(run([icon({ name: "chest", level: 1 })]), "treasure").length,
      1,
    );
  });

  void test("the earlier icons draw exactly as they did", () => {
    for (const [name, hashes] of GOLDEN) {
      const variants = [
        { name },
        {
          name,
          level: 0.5,
          size: 2,
          color: "teal",
          accent: "pink",
          label: "x",
        },
        { name, level: 0 },
        { name, level: 1 },
      ];
      assert.deepEqual(
        variants.map((p) =>
          drawingDigest(Icon.render(Icon.props.parse(p), {} as never)),
        ),
        hashes,
        name,
      );
    }
    // In their order, ahead of every icon added since.
    assert.deepEqual(
      ICON_NAMES.slice(0, GOLDEN.length),
      GOLDEN.map(([name]) => name),
    );
  });
});

/**
 * The first 59 icons as the code before the history and story forms
 * (#128) drew them: plain; at another level, size and colors with a
 * label; empty; and full. Names and keys are identity and never change.
 * Hashed through drawingDigest since #168: the same drawings, with the
 * same digest on arm64 and x86-64.
 */
const GOLDEN: [string, string[]][] = [
  [
    "bowl",
    [
      "75f803c756c6c124",
      "e26dd708892f7583",
      "75f803c756c6c124",
      "c07b97c9c0ef5198",
    ],
  ],
  [
    "pan",
    [
      "ce57c9d13312741b",
      "524e5b2059a0122c",
      "ce57c9d13312741b",
      "ce57c9d13312741b",
    ],
  ],
  [
    "pot",
    [
      "5708b24676a750c3",
      "a78febee50b70619",
      "5708b24676a750c3",
      "efd3c1c763cab0ac",
    ],
  ],
  [
    "burner",
    [
      "56ecbd3140cc6f8f",
      "54128c4a092dfa97",
      "2b67178bc3ee865e",
      "56ecbd3140cc6f8f",
    ],
  ],
  [
    "cup",
    [
      "1da5964f5c0c9a7a",
      "30420797bcefb0b5",
      "1da5964f5c0c9a7a",
      "45392fe89ef32812",
    ],
  ],
  [
    "bottle",
    [
      "2da863eb1eef2f84",
      "9a254d021c8a2e64",
      "2da863eb1eef2f84",
      "683c69f224195e88",
    ],
  ],
  [
    "board",
    [
      "c72835fde418070b",
      "5f8c63538bcbf576",
      "c72835fde418070b",
      "c72835fde418070b",
    ],
  ],
  [
    "knife",
    [
      "f0a54c9100aa1fbb",
      "0bf05ba170a95ea1",
      "f0a54c9100aa1fbb",
      "f0a54c9100aa1fbb",
    ],
  ],
  [
    "spoon",
    [
      "348e20d1c2acaa39",
      "ae03888c450e436d",
      "348e20d1c2acaa39",
      "348e20d1c2acaa39",
    ],
  ],
  [
    "whisk",
    [
      "5b26e1f7efb76377",
      "649f9c54ff77a74f",
      "5b26e1f7efb76377",
      "5b26e1f7efb76377",
    ],
  ],
  [
    "egg",
    [
      "3efcc36ee017f634",
      "f5550ec8b996d4e1",
      "3efcc36ee017f634",
      "3efcc36ee017f634",
    ],
  ],
  [
    "spray",
    [
      "ed811a6c69e82cbe",
      "bfcce6e63e2821c8",
      "f160a504dfebbbe6",
      "5916d648b2023b3f",
    ],
  ],
  [
    "glove",
    [
      "aee05933d212502c",
      "997635ff8a58afcf",
      "aee05933d212502c",
      "aee05933d212502c",
    ],
  ],
  [
    "brush",
    [
      "a5012bbab7833249",
      "801c4e98bfb082e4",
      "a5012bbab7833249",
      "a5012bbab7833249",
    ],
  ],
  [
    "sponge",
    [
      "3370710c0eab023f",
      "ac7161ae84b1d500",
      "3370710c0eab023f",
      "3370710c0eab023f",
    ],
  ],
  [
    "cloth",
    [
      "7a42e3e4fbd9e35c",
      "ff0eb1ad0887763b",
      "7a42e3e4fbd9e35c",
      "7a42e3e4fbd9e35c",
    ],
  ],
  [
    "bucket",
    [
      "8aee44a2f73d80bd",
      "fbb175acbb40c938",
      "3319630db1a40868",
      "949ff34a4be10580",
    ],
  ],
  [
    "hand",
    [
      "ebb86ac30dd4f37d",
      "c5a9005f3c10c246",
      "ebb86ac30dd4f37d",
      "ebb86ac30dd4f37d",
    ],
  ],
  [
    "heart",
    [
      "86925994006cf812",
      "27882f3f3b4deb43",
      "86925994006cf812",
      "86925994006cf812",
    ],
  ],
  [
    "paw",
    [
      "b85d081444b1330c",
      "e2f4a2bce9686c4e",
      "b85d081444b1330c",
      "b85d081444b1330c",
    ],
  ],
  [
    "person",
    [
      "353eb0ff90fe9f17",
      "61607eb5210c1617",
      "353eb0ff90fe9f17",
      "353eb0ff90fe9f17",
    ],
  ],
  [
    "people",
    [
      "b87ab4c399e8656a",
      "465518b408c365cd",
      "b87ab4c399e8656a",
      "b87ab4c399e8656a",
    ],
  ],
  [
    "check",
    [
      "977a6f86e4d34512",
      "e950948e7d26a78c",
      "977a6f86e4d34512",
      "977a6f86e4d34512",
    ],
  ],
  [
    "cross",
    [
      "f822d9d28f7f949b",
      "c2d6a8f943c59715",
      "f822d9d28f7f949b",
      "f822d9d28f7f949b",
    ],
  ],
  [
    "warning",
    [
      "1d5799674b49467e",
      "bb775cc3ccfc8c12",
      "1d5799674b49467e",
      "1d5799674b49467e",
    ],
  ],
  [
    "star",
    [
      "99a27e92c26b729d",
      "cb4da849b47ffca4",
      "99a27e92c26b729d",
      "99a27e92c26b729d",
    ],
  ],
  [
    "timer",
    [
      "77a62540fa15b444",
      "cfe1848a2006d6b7",
      "612ebf6cd90a20b2",
      "5fc8fd7ea110c613",
    ],
  ],
  [
    "bell",
    [
      "07cc58305c2dfc4f",
      "caf246a999757010",
      "07cc58305c2dfc4f",
      "07cc58305c2dfc4f",
    ],
  ],
  [
    "bulb",
    [
      "85a8b0349b2e1856",
      "e11025283255cef0",
      "85a8b0349b2e1856",
      "85a8b0349b2e1856",
    ],
  ],
  [
    "lock",
    [
      "931816d18394ea27",
      "6fbdc11404e809ba",
      "931816d18394ea27",
      "931816d18394ea27",
    ],
  ],
  [
    "key",
    [
      "80de66e36c327f01",
      "8910f9d38dc0838e",
      "80de66e36c327f01",
      "80de66e36c327f01",
    ],
  ],
  [
    "flag",
    [
      "700249fe2f98dc46",
      "4a706f0cd36a6248",
      "700249fe2f98dc46",
      "700249fe2f98dc46",
    ],
  ],
  [
    "house",
    [
      "217c3c67e154bd20",
      "328eef5d2947163a",
      "217c3c67e154bd20",
      "217c3c67e154bd20",
    ],
  ],
  [
    "phone",
    [
      "61c738422007678e",
      "f9c181ba3ad7ca4e",
      "61c738422007678e",
      "61c738422007678e",
    ],
  ],
  [
    "book",
    [
      "6dffe5e6cc466641",
      "fc60bd2e50cebcc6",
      "6dffe5e6cc466641",
      "6dffe5e6cc466641",
    ],
  ],
  [
    "camera",
    [
      "0678d6ab9cbd2520",
      "7ed0c56dcfcee6e7",
      "0678d6ab9cbd2520",
      "0678d6ab9cbd2520",
    ],
  ],
  [
    "leaf",
    [
      "2d6ea3e4bf24d78d",
      "1bfd08b5662ae7a7",
      "2d6ea3e4bf24d78d",
      "2d6ea3e4bf24d78d",
    ],
  ],
  [
    "sun",
    [
      "2f0c64644ca0ff01",
      "6bacfb8cc3b3f6b3",
      "2f0c64644ca0ff01",
      "2f0c64644ca0ff01",
    ],
  ],
  [
    "moon",
    [
      "b78a06c7158bd497",
      "f5be5c4a4c6fae3c",
      "b78a06c7158bd497",
      "b78a06c7158bd497",
    ],
  ],
  [
    "cloud",
    [
      "7b844168c6dcba03",
      "58de798c7b14adb8",
      "7b844168c6dcba03",
      "7b844168c6dcba03",
    ],
  ],
  [
    "drop",
    [
      "030fb65e6d3b0cff",
      "63dadd729adae9ae",
      "030fb65e6d3b0cff",
      "030fb65e6d3b0cff",
    ],
  ],
  [
    "bolt",
    [
      "1e5831cbf0eed199",
      "ccbd736911d823a8",
      "1e5831cbf0eed199",
      "1e5831cbf0eed199",
    ],
  ],
  [
    "coin",
    [
      "7b41e89c47d70b4b",
      "b3be39c51a1ef48d",
      "7b41e89c47d70b4b",
      "7b41e89c47d70b4b",
    ],
  ],
  [
    "fire",
    [
      "c4e80f8fc5d26a0d",
      "77161a307199fa1b",
      "c181e046a9281093",
      "c4e80f8fc5d26a0d",
    ],
  ],
  [
    "thermometer",
    [
      "109bdc4293c7e7f2",
      "af15c097eea733b8",
      "2e0b007167e2d285",
      "fb43dba044df9f09",
    ],
  ],
  [
    "snowflake",
    [
      "b4df214898b025fe",
      "5d266d1a0ba69520",
      "b4df214898b025fe",
      "b4df214898b025fe",
    ],
  ],
  [
    "tree",
    [
      "c1c59029e0bed6d1",
      "079d9bac5f669d09",
      "c1c59029e0bed6d1",
      "c1c59029e0bed6d1",
    ],
  ],
  [
    "grain",
    [
      "96dc320d4d6be1d4",
      "400fe26eaca59464",
      "96dc320d4d6be1d4",
      "96dc320d4d6be1d4",
    ],
  ],
  [
    "fish",
    [
      "4c7f4066557e1c7a",
      "420a5e578bd4a9af",
      "4c7f4066557e1c7a",
      "4c7f4066557e1c7a",
    ],
  ],
  [
    "cow",
    [
      "e5af15d6a70c4d8f",
      "424fa04e3602e822",
      "e5af15d6a70c4d8f",
      "e5af15d6a70c4d8f",
    ],
  ],
  [
    "factory",
    [
      "918b0d6d14e34261",
      "2dc8ad4742518e62",
      "c4468c83192136a5",
      "918b0d6d14e34261",
    ],
  ],
  [
    "reactor",
    [
      "a139575552ea6a74",
      "c66180add4b6fcdc",
      "0dd800b4e2dc6db3",
      "a139575552ea6a74",
    ],
  ],
  [
    "fort",
    [
      "dca38fc09b4c6951",
      "762d25bf71a038fd",
      "dca38fc09b4c6951",
      "dca38fc09b4c6951",
    ],
  ],
  [
    "tent",
    [
      "8a098ab2749ce217",
      "0aa30fa73f9b5165",
      "8a098ab2749ce217",
      "8a098ab2749ce217",
    ],
  ],
  [
    "army",
    [
      "239ff760860f07b7",
      "ec99e703f7ba827a",
      "239ff760860f07b7",
      "239ff760860f07b7",
    ],
  ],
  [
    "horse",
    [
      "2746b4546a8ea81d",
      "0ed5b71c0ac33584",
      "2746b4546a8ea81d",
      "2746b4546a8ea81d",
    ],
  ],
  [
    "crown",
    [
      "c2db0c9070497194",
      "3848e9385efd42d1",
      "c2db0c9070497194",
      "c2db0c9070497194",
    ],
  ],
  [
    "sword",
    [
      "094ec4ac82c0b9a5",
      "35f51ca0afa7e9cd",
      "094ec4ac82c0b9a5",
      "094ec4ac82c0b9a5",
    ],
  ],
  [
    "shield",
    [
      "a95519a435dc0ef6",
      "262858aaea5da977",
      "a95519a435dc0ef6",
      "a95519a435dc0ef6",
    ],
  ],
];
