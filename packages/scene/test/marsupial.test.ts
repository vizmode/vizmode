import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  MARSUPIAL_MOODS,
  joeyLength,
  marsupialAnchors,
  marsupialBounds,
  marsupialBuild,
  marsupialMeasures,
} from "../src/marsupial.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["red_kangaroo", "koala"];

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

const scene = (nodes: Scene["nodes"]): Scene => ({
  name: "t",
  nodes,
  params: {},
  camera: {},
});

function draw(nodes: Scene["nodes"]): Frame {
  return evaluateScene(scene(nodes), STANDARD_COMPONENTS, shaper, {
    assets: PINS,
  });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  const nodes = [{ id: "n", use: "Marsupial", props }];
  await draw(nodes).pending;
  return draw(nodes);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const build = (name: string): Record<string, unknown> =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body.build;

/** The box round every mark keyed with `part` somewhere in its path. */
function partBox(f: Frame, part: string): [number, number, number, number] {
  const marks: Mark[] = f.marks.filter((m) => m.key.split("/").includes(part));
  assert.ok(marks.length > 0, part);
  const bs = marks.map(markBox);
  return [
    Math.min(...bs.map((b) => b.x0)),
    Math.min(...bs.map((b) => b.y0)),
    Math.max(...bs.map((b) => b.x1)),
    Math.max(...bs.map((b) => b.y1)),
  ];
}

async function labelErrors(
  props: Record<string, unknown>,
  part: string,
): Promise<string[]> {
  const nodes = [
    { id: "n", use: "Marsupial", props },
    {
      id: "c",
      use: "Callouts",
      props: { labels: [{ to: `n.${part}`, text: part }] },
    },
  ];
  await draw(nodes).pending;
  return errors(draw(nodes));
}

void suite("marsupial", () => {
  void test("each species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Marsupial");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Marsupial!.includes(key), `${name} ${key}`);
      }
    }
  });

  void test("its tail and its newborn are the species' as measured", () => {
    const roo = marsupialMeasures(marsupialBuild(build("red_kangaroo")));
    // Head and body 85 to 105 cm and tail 65 to 85 in females, 130 to
    // 160 and 100 to 120 in males: a tail about four fifths as long.
    const ratio = roo["tail"]! / roo["length"]!;
    assert.ok(ratio > 0.7 && ratio < 0.92, `${ratio}`);
    const koala = marsupialMeasures(marsupialBuild(build("koala")));
    assert.ok(koala["tail"]! < 0.06, `${koala["tail"]}`);
    // A newborn kangaroo about 2.5 cm on a mother about 95 cm long.
    const newborn = joeyLength("kangaroo", 1);
    assert.ok(newborn > 0.02 && newborn < 0.033, `${newborn}`);
    // Growing, through every stage.
    for (const form of ["kangaroo", "koala"] as const) {
      for (let s = 1; s < 4; s += 0.25) {
        assert.ok(joeyLength(form, s + 0.25) >= joeyLength(form, s), form);
      }
    }
  });

  void test("each species draws its own parts in every mood", async () => {
    for (const asset of SPECIES) {
      const form = asset === "koala" ? "koala" : "kangaroo";
      for (const mood of MARSUPIAL_MOODS[form]) {
        const f = await drawn({ asset, mood });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        const k = keys(f);
        for (const part of [
          "head",
          "body",
          "nose",
          "ear",
          "foreleg",
          "hindleg",
          "hand",
          "foot",
          "claws",
        ]) {
          assert.ok(k.has(part), `${asset} ${mood} ${part}`);
        }
        assert.equal(k.has("tail"), form === "kangaroo", `${asset} tail`);
        assert.equal(k.has("cheeks"), form === "kangaroo", `${asset} cheeks`);
        assert.equal(k.has("thumbs"), form === "koala", `${asset} thumbs`);
        assert.equal(
          k.has("tree"),
          form === "koala" && mood !== "walking",
          `${asset} ${mood} tree`,
        );
        assert.ok(!k.has("pouch") && !k.has("joey"), `${asset} ${mood}`);
      }
    }
  });

  void test("the box holds still through a hop and a step", async () => {
    const still = async (props: Record<string, unknown>, count: string) => {
      const first = box(await drawn({ ...props, [count]: 1 }));
      for (const x of [1.2, 1.45, 1.7, 1.9]) {
        assert.deepEqual(
          box(await drawn({ ...props, [count]: x })),
          first,
          `${JSON.stringify(props)} ${x}`,
        );
      }
    };
    await still({ asset: "red_kangaroo", mood: "hopping" }, "hop");
    await still({ asset: "red_kangaroo", mood: "grazing" }, "walk");
    await still({ asset: "koala", mood: "walking" }, "walk");
  });

  void test("the box is what it draws: the young at her foot only while it is out", async () => {
    const roo = build("red_kangaroo");
    const female = { ...roo, sex: "female" };
    const inside = marsupialBounds(marsupialBuild({ ...female, joey: 2 }));
    const out = marsupialBounds(marsupialBuild({ ...female, joey: 4 }));
    // Out of the pouch, it stands ahead of her, and the box grows to hold it.
    assert.ok(out[2] > inside[2] + 0.05, `${out[2]} ${inside[2]}`);
    // Every mark lies in the box.
    for (const props of [
      { asset: "red_kangaroo", sex: "female", joey: 4 },
      { asset: "red_kangaroo", mood: "hopping", hop: 0.3 },
      { asset: "koala", sex: "female", joey: 4 },
      { asset: "koala", mood: "clinging" },
    ]) {
      const f = await drawn(props);
      const b = box(f);
      for (const m of f.marks) {
        const e = markBox(m);
        assert.ok(
          e.x0 >= b[0] - 1e-6 &&
            e.x1 <= b[2] + 1e-6 &&
            e.y0 >= b[1] - 1e-6 &&
            e.y1 <= b[3] + 1e-6,
          `${JSON.stringify(props)} ${m.key}`,
        );
      }
    }
  });

  void test("every mark lies in the box at every twentieth of a hop and a step, its claws too", async () => {
    for (const [asset, mood, count] of [
      ["red_kangaroo", "hopping", "hop"],
      ["red_kangaroo", "grazing", "walk"],
      ["koala", "walking", "walk"],
    ] as const) {
      for (let i = 0; i <= 20; i++) {
        const f = await drawn({ asset, mood, [count]: i / 20 });
        const b = box(f);
        for (const m of f.marks) {
          const e = exactMarkBox(m);
          const w = m.stroke === null ? 0 : m.width / 2;
          assert.ok(
            e.x0 - w >= b[0] - 1e-6 &&
              e.x1 + w <= b[2] + 1e-6 &&
              e.y0 - w >= b[1] - 1e-6 &&
              e.y1 + w <= b[3] + 1e-6,
            `${asset} ${count} ${i / 20} ${m.key}`,
          );
        }
      }
    }
  });

  void test("the foot anchor is on the near hind foot, at its ball, in every mood", async () => {
    for (const asset of SPECIES) {
      const form = asset === "koala" ? "koala" : "kangaroo";
      for (const mood of MARSUPIAL_MOODS[form]) {
        const count =
          mood === "hopping"
            ? "hop"
            : mood === "grazing" || mood === "walking"
              ? "walk"
              : null;
        for (const x of count === null ? [0] : [0, 0.25, 0.5, 0.75]) {
          const f = await drawn({
            asset,
            mood,
            ...(count === null ? {} : { [count]: x }),
          });
          const [ax, ay] = f.nodes.get("n")!.anchors["foot"]!;
          const foot = f.marks.find((m) => m.key.endsWith("/hindleg/foot"))!;
          const e = exactMarkBox(foot);
          assert.ok(
            ax >= e.x0 && ax <= e.x1 && ay >= e.y0 && ay <= e.y1,
            `${asset} ${mood} ${x}`,
          );
        }
      }
    }
  });

  void test("a kangaroo's pouch opens toward her head, a koala's toward her rear", async () => {
    const roo = await drawn({ asset: "red_kangaroo", sex: "female" });
    const [, , , rooTop] = partBox(roo, "pouch");
    const rooMouth = partBox(roo, "opening");
    // Sitting up, her head is above: the opening is at the pouch's top.
    assert.ok(rooMouth[3] > rooTop - 0.02, `${rooMouth[3]} ${rooTop}`);
    const koala = await drawn({ asset: "koala", sex: "female" });
    const kp = partBox(koala, "pouch");
    const km = partBox(koala, "opening");
    // Sitting up in the tree, her rear is below: the opening at the bottom.
    assert.ok(km[1] < kp[1] + 0.02, `${km[1]} ${kp[1]}`);
    assert.ok((km[1] + km[3]) / 2 < (kp[1] + kp[3]) / 2);
    // The build's own, and either way on either form.
    assert.equal(marsupialBuild(build("koala")).opening, "backward");
    assert.equal(marsupialBuild(build("red_kangaroo")).opening, "forward");
  });

  void test("the joey grows from a newborn on a teat to out of the pouch", async () => {
    const at = async (joey: number, section = false) =>
      keys(
        await drawn({ asset: "red_kangaroo", sex: "female", joey, section }),
      );
    // In the pouch, out of sight but for its head from 2.6.
    assert.ok(!(await at(2)).has("joey"));
    assert.ok((await at(3)).has("joey"));
    // Cut open, it shows at every stage, with the lining and the teats.
    for (const s of [1, 2, 3]) {
      const k = await at(s, true);
      assert.ok(k.has("joey") && k.has("lining") && k.has("teats"), `${s}`);
    }
    // The joey's own parts are not hers: her one head stays one.
    const f = await drawn({ asset: "red_kangaroo", sex: "female", joey: 4 });
    const heads = f.marks.filter((m) => m.key.split("/").at(-1) === "head");
    assert.ok(heads.every((m) => !m.key.split("/").includes("joey")));
    // Its anchor moves out of the pouch with it.
    const roo = build("red_kangaroo");
    const a3 = marsupialAnchors(
      marsupialBuild({ ...roo, sex: "female", joey: 3 }),
    );
    const a4 = marsupialAnchors(
      marsupialBuild({ ...roo, sex: "female", joey: 4 }),
    );
    const [j3, j4] = [a3["joey"], a4["joey"]];
    assert.ok(j3 !== undefined && j4 !== undefined);
    assert.ok(j4[1] < j3[1], "down at her foot");
  });

  void test("a part not drawn is named nowhere, saying why and when it shows", async () => {
    const pouch = await labelErrors({ asset: "red_kangaroo" }, "pouch");
    assert.equal(pouch.length, 1, pouch.join(" "));
    assert.match(pouch[0]!, /"n\.pouch" is not drawn now/);
    assert.match(pouch[0]!, /a male has no pouch/);
    const lining = await labelErrors(
      { asset: "red_kangaroo", sex: "female", joey: 2 },
      "lining",
    );
    assert.match(lining[0]!, /give "section": true/);
    const hidden = await labelErrors(
      { asset: "red_kangaroo", sex: "female", joey: 2 },
      "joey",
    );
    assert.match(hidden[0]!, /inside the pouch, out of sight/);
    assert.deepEqual(
      await labelErrors(
        { asset: "red_kangaroo", sex: "female", joey: 2, section: true },
        "joey",
      ),
      [],
    );
    const tail = await labelErrors({ asset: "koala" }, "tail");
    assert.match(tail[0]!, /a koala's tail is a stub/);
    const thumbs = await labelErrors({ asset: "red_kangaroo" }, "thumbs");
    assert.match(thumbs[0]!, /no opposable digits/);
    const tree = await labelErrors({ asset: "koala", mood: "walking" }, "tree");
    assert.match(tree[0]!, /while she is in it/);
  });

  void test("what is not its form's is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(
      await refusal({ asset: "koala", mood: "hopping" }),
      /a koala has no mood "hopping", a kangaroo's/,
    );
    assert.match(
      await refusal({ asset: "koala", hop: 1 }),
      /"hop" counts a kangaroo's hops/,
    );
    assert.match(
      await refusal({ asset: "red_kangaroo", hop: 1 }),
      /"hop" counts hops: give "mood": "hopping"/,
    );
    assert.match(
      await refusal({ asset: "red_kangaroo", walk: 1 }),
      /"walk".*give "mood": "grazing"/,
    );
    assert.match(
      await refusal({ asset: "red_kangaroo", joey: 2 }),
      /"joey".*give "sex": "female"/,
    );
    assert.match(
      await refusal({ asset: "red_kangaroo", sex: "female", joey: 5 }),
      /"joey" runs from 0/,
    );
    assert.match(
      await refusal({
        asset: "red_kangaroo",
        sex: "female",
        joey: 4,
        mood: "hopping",
      }),
      /cannot keep up with her hops/,
    );
    assert.match(
      await refusal({ asset: "koala", cheeks: true }),
      /"cheeks".*give "form": "kangaroo"/,
    );
  });

  void test("the slow walk plants the tail; a hop lifts both feet together", () => {
    const roo = build("red_kangaroo");
    const tail = (walk: number) =>
      marsupialAnchors(marsupialBuild({ ...roo, mood: "grazing", walk }))[
        "tail"
      ]!;
    // The tail stays near the ground through the step.
    for (const w of [0, 0.25, 0.5, 0.75]) {
      assert.ok(tail(w)[1] < 0.4, `${w} ${tail(w)[1]}`);
    }
    const foot = (hop: number) =>
      marsupialAnchors(marsupialBuild({ ...roo, mood: "hopping", hop }))[
        "foot"
      ]!;
    assert.ok(foot(0.6)[1] > foot(0)[1] + 0.05, "in the air mid-hop");
  });

  void test("facing left mirrors it", async () => {
    for (const asset of SPECIES) {
      const r = box(await drawn({ asset }));
      const l = box(await drawn({ asset, facing: "left" }));
      assert.ok(Math.abs(r[2] - r[0] - (l[2] - l[0])) < 1e-6, asset);
      assert.ok(Math.abs(r[0] + l[2]) < 1e-6, asset);
    }
  });
});
