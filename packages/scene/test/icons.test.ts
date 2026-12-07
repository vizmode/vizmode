import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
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
          createHash("sha256")
            .update(
              JSON.stringify(Icon.render(Icon.props.parse(p), {} as never)),
            )
            .digest("hex")
            .slice(0, 16),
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
 */
const GOLDEN: [string, string[]][] = [
  [
    "bowl",
    [
      "32403d4908c16ba3",
      "d58d613891ffda74",
      "32403d4908c16ba3",
      "685211fa63bb0af9",
    ],
  ],
  [
    "pan",
    [
      "8b77e44a516b0517",
      "9374dd1140cc6858",
      "8b77e44a516b0517",
      "8b77e44a516b0517",
    ],
  ],
  [
    "pot",
    [
      "ea68eed7ea60cf94",
      "d3c9c2c832fede2d",
      "ea68eed7ea60cf94",
      "42d90fd2828f0609",
    ],
  ],
  [
    "burner",
    [
      "ef920bcc946599f3",
      "d60ca4479a4a85a2",
      "a6cf7bf2c09cf7bd",
      "ef920bcc946599f3",
    ],
  ],
  [
    "cup",
    [
      "edec62e153b6a9f7",
      "3c7e85d0664fc6c7",
      "edec62e153b6a9f7",
      "03a4d02ff2f5e8ef",
    ],
  ],
  [
    "bottle",
    [
      "bdb33127fada0bc7",
      "e2f9511ba948ea12",
      "bdb33127fada0bc7",
      "fc2852e686c7d5c2",
    ],
  ],
  [
    "board",
    [
      "e46bce37e3d4d9e0",
      "eab4b2d6081178fa",
      "e46bce37e3d4d9e0",
      "e46bce37e3d4d9e0",
    ],
  ],
  [
    "knife",
    [
      "dd79ad5f806b43f4",
      "4d3563cf75160531",
      "dd79ad5f806b43f4",
      "dd79ad5f806b43f4",
    ],
  ],
  [
    "spoon",
    [
      "dcf3d530bed0c53d",
      "8beb15ffe7fce620",
      "dcf3d530bed0c53d",
      "dcf3d530bed0c53d",
    ],
  ],
  [
    "whisk",
    [
      "78facd5e89b97b64",
      "d5f4c845565fdc55",
      "78facd5e89b97b64",
      "78facd5e89b97b64",
    ],
  ],
  [
    "egg",
    [
      "c216384d6071d0b8",
      "95dc5210f4182655",
      "c216384d6071d0b8",
      "c216384d6071d0b8",
    ],
  ],
  [
    "spray",
    [
      "36e02504cbc863ed",
      "7af3dcdcaeef91d1",
      "f438ff670c61bf77",
      "ef724624b5ab887c",
    ],
  ],
  [
    "glove",
    [
      "1fe774f0d28bbece",
      "f1628c48c32b272a",
      "1fe774f0d28bbece",
      "1fe774f0d28bbece",
    ],
  ],
  [
    "brush",
    [
      "e1c799a5ae00dcd7",
      "38e40207d774ae74",
      "e1c799a5ae00dcd7",
      "e1c799a5ae00dcd7",
    ],
  ],
  [
    "sponge",
    [
      "408977f586d6d7ef",
      "59d62b5c8e7140da",
      "408977f586d6d7ef",
      "408977f586d6d7ef",
    ],
  ],
  [
    "cloth",
    [
      "f1698862d68f059f",
      "7891906938f59894",
      "f1698862d68f059f",
      "f1698862d68f059f",
    ],
  ],
  [
    "bucket",
    [
      "232b08814a415a8a",
      "4dc352efc4d1a5ec",
      "11c460491d534936",
      "f9585c428910fb28",
    ],
  ],
  [
    "hand",
    [
      "441307d5b73e73cb",
      "7d2322ddd11ef7c8",
      "441307d5b73e73cb",
      "441307d5b73e73cb",
    ],
  ],
  [
    "heart",
    [
      "ca81543e2cb3e2b5",
      "f3d71c820a0ebdfe",
      "ca81543e2cb3e2b5",
      "ca81543e2cb3e2b5",
    ],
  ],
  [
    "paw",
    [
      "efe708f68f8de61e",
      "410cacc91daacf8a",
      "efe708f68f8de61e",
      "efe708f68f8de61e",
    ],
  ],
  [
    "person",
    [
      "e3d63668022d62b3",
      "9e6c5fc4b2efb8db",
      "e3d63668022d62b3",
      "e3d63668022d62b3",
    ],
  ],
  [
    "people",
    [
      "4998c0c3e7eb69e4",
      "d713b174b2ae8256",
      "4998c0c3e7eb69e4",
      "4998c0c3e7eb69e4",
    ],
  ],
  [
    "check",
    [
      "cd4916092967e92e",
      "0f517fc3b55e6803",
      "cd4916092967e92e",
      "cd4916092967e92e",
    ],
  ],
  [
    "cross",
    [
      "f013f7d8acecd840",
      "31e073ac044f69c1",
      "f013f7d8acecd840",
      "f013f7d8acecd840",
    ],
  ],
  [
    "warning",
    [
      "32d7df644fefeb82",
      "69a3e8b6d5ffcc7b",
      "32d7df644fefeb82",
      "32d7df644fefeb82",
    ],
  ],
  [
    "star",
    [
      "54e5a85bc9166ff6",
      "f8a383325aa94856",
      "54e5a85bc9166ff6",
      "54e5a85bc9166ff6",
    ],
  ],
  [
    "timer",
    [
      "5ae2d39d8506b7d5",
      "999c4ff2e2337b9b",
      "3c4219d0be31e35b",
      "3c71db8e9e594316",
    ],
  ],
  [
    "bell",
    [
      "f2b30c9578a0c1f4",
      "257158916a4a3311",
      "f2b30c9578a0c1f4",
      "f2b30c9578a0c1f4",
    ],
  ],
  [
    "bulb",
    [
      "dca366e16d3d8a0d",
      "52c88bda893a3c97",
      "dca366e16d3d8a0d",
      "dca366e16d3d8a0d",
    ],
  ],
  [
    "lock",
    [
      "43ebef528584e541",
      "16f85f18b640c2a8",
      "43ebef528584e541",
      "43ebef528584e541",
    ],
  ],
  [
    "key",
    [
      "a3249880397311fa",
      "2a84e08d9168c484",
      "a3249880397311fa",
      "a3249880397311fa",
    ],
  ],
  [
    "flag",
    [
      "60959ec759412d35",
      "f853969b8e502310",
      "60959ec759412d35",
      "60959ec759412d35",
    ],
  ],
  [
    "house",
    [
      "c4d2b512e5a6dab0",
      "8e0b58edafc83dfc",
      "c4d2b512e5a6dab0",
      "c4d2b512e5a6dab0",
    ],
  ],
  [
    "phone",
    [
      "10b7a1465ecfedea",
      "b46f56fd94e35aa6",
      "10b7a1465ecfedea",
      "10b7a1465ecfedea",
    ],
  ],
  [
    "book",
    [
      "506e22ed1a0c3982",
      "d20047622bb17af0",
      "506e22ed1a0c3982",
      "506e22ed1a0c3982",
    ],
  ],
  [
    "camera",
    [
      "3794fc125724d7c7",
      "b198da39c649b51f",
      "3794fc125724d7c7",
      "3794fc125724d7c7",
    ],
  ],
  [
    "leaf",
    [
      "60050176b5eea2fa",
      "e85c2fc2ba361d15",
      "60050176b5eea2fa",
      "60050176b5eea2fa",
    ],
  ],
  [
    "sun",
    [
      "9823651266ecd21f",
      "f7097ec0173ac7fb",
      "9823651266ecd21f",
      "9823651266ecd21f",
    ],
  ],
  [
    "moon",
    [
      "50f8879bab9c34f3",
      "aa27e8badd5714e4",
      "50f8879bab9c34f3",
      "50f8879bab9c34f3",
    ],
  ],
  [
    "cloud",
    [
      "0e25611a526a23da",
      "5fd17fce68c025b6",
      "0e25611a526a23da",
      "0e25611a526a23da",
    ],
  ],
  [
    "drop",
    [
      "ed0d424a9b08d133",
      "ade59ef2e7045089",
      "ed0d424a9b08d133",
      "ed0d424a9b08d133",
    ],
  ],
  [
    "bolt",
    [
      "85a89a1b9a970ae4",
      "5d1c11b4028d8618",
      "85a89a1b9a970ae4",
      "85a89a1b9a970ae4",
    ],
  ],
  [
    "coin",
    [
      "45b081617f645204",
      "8d62b2a7465d5a71",
      "45b081617f645204",
      "45b081617f645204",
    ],
  ],
  [
    "fire",
    [
      "e990e59865d41285",
      "e1ee50d2900ee7c2",
      "bf9c2d374a8e6014",
      "e990e59865d41285",
    ],
  ],
  [
    "thermometer",
    [
      "27774cbddf4b9f4c",
      "27f1c995ea1ae7cb",
      "8f84903071d81a04",
      "2d6f39fb5c6fd772",
    ],
  ],
  [
    "snowflake",
    [
      "006f05d5270685c0",
      "ff9ef79ec598b015",
      "006f05d5270685c0",
      "006f05d5270685c0",
    ],
  ],
  [
    "tree",
    [
      "dac8ead43d9072dd",
      "cd3588c2f12b999f",
      "dac8ead43d9072dd",
      "dac8ead43d9072dd",
    ],
  ],
  [
    "grain",
    [
      "e426089d07fb7aba",
      "0978937aec85ca88",
      "e426089d07fb7aba",
      "e426089d07fb7aba",
    ],
  ],
  [
    "fish",
    [
      "d5589c66e9d70f18",
      "7b1a2b9454226362",
      "d5589c66e9d70f18",
      "d5589c66e9d70f18",
    ],
  ],
  [
    "cow",
    [
      "60410a281e3d3f7d",
      "b78c0699335d3673",
      "60410a281e3d3f7d",
      "60410a281e3d3f7d",
    ],
  ],
  [
    "factory",
    [
      "d0101cf48025bb9d",
      "4fa01c9e32fcebdf",
      "aadbad5d1c9dd8f8",
      "d0101cf48025bb9d",
    ],
  ],
  [
    "reactor",
    [
      "fe4cf97bbfa3450a",
      "a16c83900e8265cf",
      "cf7323d6562bce8c",
      "fe4cf97bbfa3450a",
    ],
  ],
  [
    "fort",
    [
      "cabc9fc1227f74c0",
      "d68dd9afa8c05865",
      "cabc9fc1227f74c0",
      "cabc9fc1227f74c0",
    ],
  ],
  [
    "tent",
    [
      "eb5586f498f97775",
      "4d95a037e733d6f6",
      "eb5586f498f97775",
      "eb5586f498f97775",
    ],
  ],
  [
    "army",
    [
      "df1e48f91833b844",
      "5bba15138e329f74",
      "df1e48f91833b844",
      "df1e48f91833b844",
    ],
  ],
  [
    "horse",
    [
      "0e9ce320d663eab5",
      "30f6e1571395dd4a",
      "0e9ce320d663eab5",
      "0e9ce320d663eab5",
    ],
  ],
  [
    "crown",
    [
      "c3b38322c42c8ac9",
      "d030c5959b705422",
      "c3b38322c42c8ac9",
      "c3b38322c42c8ac9",
    ],
  ],
  [
    "sword",
    [
      "14297508adbd651b",
      "f19cbfbcfbb92053",
      "14297508adbd651b",
      "14297508adbd651b",
    ],
  ],
  [
    "shield",
    [
      "504626c27d30bfcd",
      "ef2ae03b78fb17b0",
      "504626c27d30bfcd",
      "504626c27d30bfcd",
    ],
  ],
];
