import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  MONOTREME_MOODS,
  monotremeAnchors,
  monotremeBounds,
  monotremeBuild,
  monotremeForefoot,
  monotremeMeasures,
} from "../src/monotreme.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["platypus", "short_beaked_echidna"];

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
  const nodes = [{ id: "n", use: "Monotreme", props }];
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

async function labelErrors(
  props: Record<string, unknown>,
  part: string,
): Promise<string[]> {
  const nodes = [
    { id: "n", use: "Monotreme", props },
    {
      id: "c",
      use: "Callouts",
      props: { labels: [{ to: `n.${part}`, text: part }] },
    },
  ];
  await draw(nodes).pending;
  return errors(draw(nodes));
}

void suite("monotreme", () => {
  void test("each species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Monotreme");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Monotreme!.includes(key), `${name} ${key}`);
      }
    }
  });

  void test("its bill, tail and spines are the species' as measured", () => {
    const platypus = monotremeMeasures(monotremeBuild(build("platypus")));
    // A bill about a seventh of the length and a tail about a quarter.
    assert.ok(platypus["snout"]! > 0.12 && platypus["snout"]! < 0.16);
    assert.ok(platypus["tail"]! > 0.2 && platypus["tail"]! < 0.3);
    const echidna = monotremeBuild(build("short_beaked_echidna"));
    // Spines up to 50 mm on an animal 300 to 450 mm long.
    assert.ok(echidna.q.spines * 300 <= 50 && echidna.q.spines * 450 >= 50);
    assert.ok(monotremeMeasures(echidna)["tail"]! < 0.08);
  });

  void test("each species draws its own parts in every mood", async () => {
    for (const asset of SPECIES) {
      const platypus = asset === "platypus";
      for (const mood of Object.keys(
        MONOTREME_MOODS[platypus ? "platypus" : "echidna"],
      )) {
        const sex = mood === "incubating" ? "female" : "male";
        const f = await drawn({ asset, mood, sex });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        const k = keys(f);
        for (const part of ["electroreceptors", "head", "body", "tail"]) {
          assert.ok(k.has(part), `${asset} ${mood} ${part}`);
        }
        const curled = mood === "incubating" || mood === "defensive";
        for (const part of ["legs", "legsFar", "claws"]) {
          assert.equal(k.has(part), !curled, `${asset} ${mood} ${part}`);
        }
        assert.equal(k.has("spur"), !curled, `${asset} ${mood} spur`);
        assert.equal(k.has("bill"), platypus, `${asset} bill`);
        assert.equal(k.has("snout"), !platypus, `${asset} snout`);
        assert.equal(k.has("spines"), !platypus, `${asset} spines`);
        assert.equal(k.has("web"), platypus && !curled, `${asset} web`);
        assert.equal(k.has("eggs"), mood === "incubating", `${asset} eggs`);
        assert.ok(!k.has("tongue") && !k.has("pouch"));
      }
    }
  });

  void test("the box holds still through a step, a stroke, a sweep and a lick", async () => {
    const still = async (
      props: Record<string, unknown>,
      counts: readonly string[],
    ) => {
      const at = (x: number) =>
        Object.fromEntries(counts.map((c, i) => [c, x + 0.1 * i]));
      const first = box(await drawn({ ...props, ...at(1) }));
      for (const x of [1.2, 1.45, 1.7]) {
        assert.deepEqual(
          box(await drawn({ ...props, ...at(x) })),
          first,
          `${JSON.stringify(props)} ${x}`,
        );
      }
    };
    await still({ asset: "platypus" }, ["stride"]);
    await still({ asset: "platypus", mood: "swimming" }, ["swim", "sweep"]);
    await still({ asset: "short_beaked_echidna" }, ["stride"]);
    await still({ asset: "short_beaked_echidna" }, ["feed"]);
  });

  void test("the box is what it draws: the curl, the eggs and the tongue only while drawn", () => {
    const platypus = build("platypus");
    const rest = monotremeBounds(monotremeBuild(platypus));
    const female = { ...platypus, sex: "female", mood: "incubating" };
    const curled = monotremeBounds(monotremeBuild(female));
    // Curled sideways round her eggs, she lies low and is shorter than
    // standing; from above she is a ring, about as deep as it is long.
    assert.ok(curled[3] < rest[3], `${curled[3]} ${rest[3]}`);
    assert.ok(curled[2] - curled[0] < 0.6 * (rest[2] - rest[0]));
    const ring = monotremeBounds(monotremeBuild({ ...female, view: "above" }));
    const deep = (ring[3] - ring[1]) / (ring[2] - ring[0]);
    assert.ok(deep > 0.85 && deep < 1.15, `${deep}`);
    const echidna = build("short_beaked_echidna");
    const calm = monotremeBounds(monotremeBuild(echidna));
    const feeding = monotremeBounds(monotremeBuild({ ...echidna, feed: 0.4 }));
    assert.ok(feeding[2] > calm[2] + 0.3, "the tongue in the box");
    // Standing, the box reaches below the ground only as far as the
    // near claws, spread out toward the viewer, seen from a little above.
    assert.ok(calm[1] > -0.2, `${calm[1]}`);
  });

  void test("she lays eggs: a platypus her two, curled round them; an echidna one, into her pouch", async () => {
    const none = keys(await drawn({ asset: "platypus", sex: "female" }));
    assert.ok(!none.has("eggs"));
    const laid = await drawn({ asset: "platypus", sex: "female", lay: 1 });
    assert.equal(
      laid.marks.filter((m) => /\/eggs\/e\d$/.test(m.key)).length,
      2,
    );
    // Curled round them, they show from the side, at her foot, and from
    // above, in the hollow of the ring: inside the body's box, clear of it.
    for (const view of ["side", "above"]) {
      const f = await drawn({
        asset: "platypus",
        sex: "female",
        mood: "incubating",
        view,
      });
      const eggs = f.marks.filter((m) => /\/eggs\/e\d$/.test(m.key));
      assert.equal(eggs.length, 2, view);
      const b = box(f);
      for (const m of eggs) {
        const e = markBox(m);
        assert.ok(
          e.x0 > b[0] && e.x1 < b[2] && e.y0 > b[1] && e.y1 < b[3],
          view,
        );
      }
      // Low, at the foot from the side: in the lower half of the box.
      if (view === "side") {
        assert.ok(
          eggs.every((m) => markBox(m).y1 < (b[1] + b[3]) / 2),
          "at her foot",
        );
      }
    }
    const going = keys(
      await drawn({ asset: "short_beaked_echidna", sex: "female", lay: 0.5 }),
    );
    assert.ok(going.has("eggs") && going.has("pouch"));
    const pouched = keys(
      await drawn({ asset: "short_beaked_echidna", sex: "female", lay: 1 }),
    );
    // In her pouch, out of sight.
    assert.ok(!pouched.has("eggs") && pouched.has("pouch"));
  });

  void test("a swimming platypus's web reaches past its claws, and folds back on land", () => {
    const platypus = build("platypus");
    const water = monotremeForefoot(
      monotremeBuild({ ...platypus, mood: "swimming" }),
    );
    assert.ok(water.web > water.claws, `${water.web} ${water.claws}`);
    const land = monotremeForefoot(monotremeBuild(platypus));
    // Folded, no web spread; walking on its knuckles, the claws out.
    assert.equal(land.web, 0);
    assert.ok(land.claws < water.claws);
  });

  void test("a part not drawn is named nowhere, saying why and when it shows", async () => {
    const spur = await labelErrors(
      { asset: "platypus", sex: "female" },
      "spur",
    );
    assert.equal(spur.length, 1, spur.join(" "));
    assert.match(spur[0]!, /"n\.spur" is not drawn now/);
    assert.match(spur[0]!, /a female platypus has no spur/);
    const spines = await labelErrors({ asset: "platypus" }, "spines");
    assert.match(spines[0]!, /a platypus has no spines/);
    const web = await labelErrors({ asset: "short_beaked_echidna" }, "web");
    assert.match(web[0]!, /an echidna's feet are not webbed/);
    const egg = await labelErrors(
      { asset: "short_beaked_echidna", sex: "female", lay: 1 },
      "eggs",
    );
    assert.match(egg[0]!, /in her pouch, out of sight/);
    const tongue = await labelErrors(
      { asset: "short_beaked_echidna" },
      "tongue",
    );
    assert.match(tongue[0]!, /"feed" counts licks/);
    assert.deepEqual(
      await labelErrors({ asset: "short_beaked_echidna", feed: 0.3 }, "tongue"),
      [],
    );
  });

  void test("what is not its form's is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn(props)).join(" ");
    assert.match(
      await refusal({ asset: "short_beaked_echidna", mood: "swimming" }),
      /an echidna has no mood "swimming", a platypus's/,
    );
    assert.match(
      await refusal({ asset: "short_beaked_echidna", swim: 1 }),
      /"swim".*an echidna's are not webbed/,
    );
    assert.match(
      await refusal({ asset: "platypus", feed: 1 }),
      /"feed".*a platypus's stays in its bill/,
    );
    assert.match(
      await refusal({ asset: "platypus", mood: "incubating" }),
      /"incubating".*give "sex": "female"/,
    );
    assert.match(
      await refusal({ asset: "platypus", lay: 0.5 }),
      /"lay".*a male lays none/,
    );
    assert.match(
      await refusal({ asset: "platypus", sweep: 1 }),
      /"sweep".*give "mood": "swimming"/,
    );
    assert.match(
      await refusal({ asset: "platypus", mood: "swimming", stride: 1 }),
      /"stride" counts steps on land/,
    );
  });

  void test("alert raises the head; a sweep swings the bill from side to side", () => {
    const platypus = build("platypus");
    const nose = (props: Record<string, unknown>) =>
      monotremeAnchors(monotremeBuild({ ...platypus, ...props }))["nose"]!;
    assert.ok(nose({ mood: "alert" })[1] > nose({})[1] + 0.05);
    const above = { mood: "swimming", view: "above" };
    const left = nose({ ...above, sweep: 1.25 });
    const right = nose({ ...above, sweep: 1.75 });
    assert.ok(
      Math.abs(left[1] - right[1]) > 0.1,
      JSON.stringify([left, right]),
    );
  });

  void test("facing left mirrors it", async () => {
    const r = box(await drawn({ asset: "platypus" }));
    const l = box(await drawn({ asset: "platypus", facing: "left" }));
    assert.ok(Math.abs(r[2] - r[0] - (l[2] - l[0])) < 1e-6);
    assert.ok(Math.abs(r[0] + l[2]) < 1e-6);
  });
});
