/**
 * The motions and looks species gained for what people ask to see
 * (core/test/species-questions.ts): each drawn on a species that has it,
 * a counted one back at rest on a whole count, and refused in words
 * where an animal has none.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const versionOf = (t: string): string =>
  createHash("sha256").update(t).digest("hex").slice(0, 16);

setAssetLoader((name) => JSON.parse(text(name)) as Asset);

async function drawn(
  use: string,
  props: Record<string, unknown>,
): Promise<Frame> {
  const pins: AssetTable =
    typeof props.asset === "string"
      ? {
          [props.asset]: {
            version: versionOf(text(props.asset)),
            sources: (JSON.parse(text(props.asset)) as Asset).sources.map(
              (s) => s.id,
            ),
          },
        }
      : {};
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use, props }],
    params: {},
    camera: {},
  };
  const draw = () =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: pins });
  await draw().pending;
  return draw();
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

/** The drawing a species makes, with no error in it. */
async function good(
  use: string,
  props: Record<string, unknown>,
): Promise<Frame> {
  const f = await drawn(use, props);
  assert.deepEqual(errors(f), [], JSON.stringify(props));
  return f;
}

async function refused(
  use: string,
  props: Record<string, unknown>,
  why: RegExp,
): Promise<void> {
  assert.match(errors(await drawn(use, props)).join("\n"), why);
}

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

/** The box of what a part draws. */
function part(f: Frame, key: string): { x1: number; y1: number; area: number } {
  const b = f.marks
    .filter((m) => m.key.split("/").includes(key))
    .map(exactMarkBox);
  assert.ok(b.length > 0, key);
  const x0 = Math.min(...b.map((v) => v.x0));
  const y0 = Math.min(...b.map((v) => v.y0));
  const x1 = Math.max(...b.map((v) => v.x1));
  const y1 = Math.max(...b.map((v) => v.y1));
  return { x1, y1, area: (x1 - x0) * (y1 - y0) };
}

void suite("what people ask species to show", () => {
  void test("each motion is at rest on whole counts, and draws its parts between them", async () => {
    const counted: [string, string, string, number, string[], object?][] = [
      ["Anuran", "american_bullfrog", "shoot", 0.42, ["tongue", "fly"]],
      ["Avian", "great_spotted_woodpecker", "peck", 0.66, ["beak"]],
      [
        "Cetacean",
        "bottlenose_dolphin",
        "call",
        0.3,
        ["call", "melon"],
        { melon: true, prey: 1 },
      ],
    ];
    for (const [use, asset, count, mid, parts, beside] of counted) {
      const rest = await good(use, { asset, ...beside });
      const whole = await good(use, { asset, ...beside, [count]: 2 });
      const between = await good(use, { asset, ...beside, [count]: mid });
      assert.deepEqual(whole.marks, rest.marks, `${asset} ${count}`);
      assert.notDeepEqual(between.marks, rest.marks, `${asset} ${count}`);
      for (const p of parts) {
        assert.ok(keys(between).has(p), `${asset}.${p}`);
      }
    }
  });

  void test("a bird hatches, its chick grows, and the egg is left behind", async () => {
    const has = async (stage: number | string, ...parts: string[]) => {
      const k = keys(await good("Avian", { asset: "chicken", stage }));
      return parts.map((p) => k.has(p));
    };
    assert.deepEqual(await has("egg", "egg", "chick"), [true, false]);
    assert.deepEqual(await has(1.3, "shell", "eggTooth", "chick"), [
      true,
      true,
      true,
    ]);
    assert.deepEqual(await has("chick", "egg", "chick"), [false, true]);
    // Grown, it is the bird as it is drawn with no stage.
    assert.deepEqual(
      (await good("Avian", { asset: "chicken", stage: "adult" })).marks,
      (await good("Avian", { asset: "chicken" })).marks,
    );
    await refused("Avian", { asset: "bald_eagle", stage: "egg" }, /stage/);
  });

  void test("a tail opens in a wheel as fan rises, and only one that does", async () => {
    for (const asset of ["wild_turkey", "indian_peafowl"]) {
      const area = async (fan: number) =>
        part(await good("Avian", { asset, fan }), "tail").area;
      assert.ok((await area(1)) > 1.5 * (await area(0)), asset);
      // Its name ends on the wheel, above the back.
      const open = (await good("Avian", { asset, fan: 1 })).nodes.get("n")!;
      assert.ok(open.anchors.tail![1] > open.anchors.belly![1] + 0.5, asset);
    }
    await refused("Avian", { asset: "mallard", fan: 1 }, /"fan" raises a tail/);
  });

  void test("a howl lifts the nose above the ears, on a modeled body", async () => {
    const at = (f: Frame, a: string) => f.nodes.get("n")!.anchors[a]!;
    const calm = await good("Quadruped", { asset: "gray_wolf" });
    const howl = await good("Quadruped", { asset: "gray_wolf", howl: 1 });
    assert.ok(at(howl, "nose")[1] > at(calm, "nose")[1] + 0.5);
    assert.ok(part(howl, "nose").y1 > part(calm, "ear").y1);
    await refused("Quadruped", { howl: 1 }, /howl/);
  });

  void test("cheek pouches fill, and only where there are some", async () => {
    const asset = "golden_hamster";
    const full = await good("Quadruped", { asset, cheeks: 1 });
    const half = await good("Quadruped", { asset, cheeks: 0.5 });
    assert.ok(part(full, "cheekPouch").area > part(half, "cheekPouch").area);
    assert.ok(
      !keys(await good("Quadruped", { asset })).has("cheekPouch"),
      "an empty pouch is not drawn",
    );
    await refused("Quadruped", { asset: "cat", cheeks: 1 }, /no|none/);
  });

  void test("a web is spun frame first, then its radii, then its sticky spiral", async () => {
    const asset = "european_garden_spider";
    const spun = async (spin: number) => {
      const f = await good("Arachnid", { asset, web: true, spin });
      const k = keys(f);
      return ["frame", "radii", "stickySpiral"].map((p) => k.has(p));
    };
    assert.deepEqual(await spun(0.1), [true, false, false]);
    assert.deepEqual((await spun(0.45)).slice(0, 2), [true, true]);
    assert.deepEqual(await spun(1), [true, true, true]);
    await refused(
      "Arachnid",
      { asset: "bold_jumping_spider", web: true },
      /this one spins none/,
    );
    await refused("Arachnid", { asset, spin: 0.5 }, /give "web": true/);
  });

  void test("only a toothed whale has a melon and calls", async () => {
    for (const prop of [{ melon: true }, { call: 0.3 }]) {
      await refused(
        "Cetacean",
        { asset: "blue_whale", ...prop },
        /a baleen whale has neither/,
      );
    }
  });

  void test("a snake's meal goes down whole, and only a venomous one has glands", async () => {
    const asset = "ball_python";
    const rest = await good("Serpent", { asset });
    for (const swallow of [0.1, 0.4, 0.7, 1]) {
      const f = await good("Serpent", { asset, swallow });
      assert.notDeepEqual(f.marks, rest.marks, `${swallow}`);
    }
    const k = keys(
      await good("Serpent", {
        asset: "western_diamondback_rattlesnake",
        glands: true,
      }),
    );
    assert.ok(k.has("venomGland") && k.has("venomDuct"));
    await refused("Serpent", { asset, glands: true }, /glands/);
  });

  void test("an insect's bands keep to the rings they are given", async () => {
    const bands = async (props: object) =>
      [...keys(await good("Insect", { markings: "bands", ...props }))].filter(
        (k) => /^band\d/.test(k),
      ).length;
    assert.equal(await bands({ bandRings: [2] }), 1);
    assert.ok((await bands({})) > 2);
    await refused("Insect", { bandRings: [2] }, /give "markings": "bands"/);
  });

  void test("a pile covers the body, frays its outline and wraps its collar round it", async () => {
    const bare = {
      abdomen: "plump",
      collar: "#e0a020",
      markings: "bands",
      bandRings: [2],
    };
    for (const view of ["side", "above"]) {
      const coats = async (pile: string) =>
        (await good("Insect", { ...bare, view, pile })).marks.filter((m) =>
          m.key.endsWith("/coat"),
        );
      assert.equal((await coats("none")).length, 0);
      const [thorax, body] = [await coats("thorax"), await coats("body")];
      assert.ok(thorax.length === 2 && body.length > 4, view);
      const f = await good("Insect", { ...bare, view, pile: "body" });
      const high = (k: string) => {
        const b = exactMarkBox(f.marks.find((m) => m.key.endsWith(k))!);
        return b.y1 - b.y0;
      };
      // As deep as the rest of the thorax, its hair and all.
      assert.ok(
        high("collar/pattern/coat") > 0.8 * high("pileThorax/coat"),
        view,
      );
    }
    await refused(
      "Insect",
      { pile: "body", markings: "spots" },
      /covers its markings "spots"/,
    );
    // A coat grows on any insect's body.
    await good("Insect", {
      wings: "scaled",
      antennae: "clubbed",
      pile: "body",
    });
  });

  void test("a tail in a plume stands as long as the body, and streams behind a run", async () => {
    const asset = "eastern_gray_squirrel";
    const box = (f: Frame, key: string) => {
      const b = f.marks
        .filter((m) => m.key.split("/").includes(key))
        .map(exactMarkBox);
      return {
        wide: Math.max(...b.map((v) => v.x1)) - Math.min(...b.map((v) => v.x0)),
        high: Math.max(...b.map((v) => v.y1)) - Math.min(...b.map((v) => v.y0)),
      };
    };
    const still = await good("Quadruped", { asset });
    const [tail, body] = [box(still, "tail"), box(still, "body")];
    assert.ok(tail.high > 0.75 * body.wide, "long");
    assert.ok(box(still, "fringe").wide > 0.75 * body.high, "full");
    const run = box(
      await good("Quadruped", { asset, pose: "run", stride: 0.3 }),
      "tail",
    );
    assert.ok(run.wide > run.high && tail.high > tail.wide);
    await refused("Quadruped", { tail: "plume" }, /"tail": "plume" is drawn/);
  });

  void test("a pawed body sits upright with its forepaws at its mouth", async () => {
    for (const asset of ["eastern_gray_squirrel", "giant_panda", "cat"]) {
      const at = async (pose: string) => {
        const f = await good("Quadruped", { asset, pose });
        return (k: string): readonly [number, number] =>
          f.nodes.get("n")!.anchors[k] as [number, number];
      };
      const [up, stand] = [await at("upright"), await at("stand")];
      const gap = (a: typeof up) =>
        Math.hypot(a("held")[0] - a("mouth")[0], a("held")[1] - a("mouth")[1]);
      assert.ok(gap(up) < 0.5 * gap(stand), `${asset} ${gap(up)}`);
      assert.ok(up("eye")[1] > stand("eye")[1], asset);
    }
    // Hooves hold nothing.
    await refused(
      "Quadruped",
      { asset: "cow", pose: "upright" },
      /eat from its forepaws, and this one's feet are cloven/,
    );
  });

  void test("a pale underside narrows to nothing behind the legs", async () => {
    const asset = "leopard";
    const wide = async (underside: string) => {
      const f = await good("Quadruped", { asset, underside });
      const b = exactMarkBox(
        f.marks.find((m) => m.key.endsWith("/underside"))!,
      );
      return b.x1 - b.x0;
    };
    assert.ok((await wide("tapered")) < 0.75 * (await wide("band")));
    await refused("Quadruped", { underside: "tapered" }, /modeled body/);
  });

  void test("a trunk is pointed at partway down", async () => {
    for (const asset of ["african_bush_elephant", "woolly_mammoth"]) {
      const a = (await good("Quadruped", { asset })).nodes.get("n")!.anchors;
      const [nose, trunk, mouth] = [a.nose!, a.trunk!, a.mouth!];
      assert.ok(trunk[1] > nose[1] + 0.1 && trunk[1] < mouth[1], asset);
    }
  });
});
