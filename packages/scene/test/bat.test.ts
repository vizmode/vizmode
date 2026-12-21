import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { BAT_MOODS, BAT_VIEWS, batBuild, batMeasures } from "../src/bat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["little_brown_bat", "egyptian_fruit_bat"];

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

function draw(props: Record<string, unknown>): Frame {
  return evaluateScene(
    scene([{ id: "n", use: "Bat", props }]),
    STANDARD_COMPONENTS,
    shaper,
    { assets: PINS },
  );
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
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

void suite("bat", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Bat");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Bat!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "b", use: "Bat", props: { asset: "little_brown_bat" } }],
      }),
      ["little_brown_bat"],
    );
  });

  void test("the wing spans what was measured, in forearms", () => {
    // Little brown bat: a wingspan of 222 to 269 mm (ADW) over the
    // forearm's mean, 35.91 mm (Belinne and others 2024).
    const lb = batMeasures(batBuild(build("little_brown_bat"))).wingspan;
    assert.ok(lb >= 222 / 35.91 && lb <= 269 / 35.91, `little brown ${lb}`);
    // Egyptian fruit bat: about 60 cm (ADW, Wikipedia) over a forearm
    // of about 88 mm (Soliman and Taha 2023).
    const ef = batMeasures(batBuild(build("egyptian_fruit_bat"))).wingspan;
    assert.ok(Math.abs(ef - 600 / 88) < 0.35, `fruit bat ${ef}`);
  });

  void test("each species draws its hand, membranes and head in every view and mood", async () => {
    for (const asset of SPECIES) {
      for (const view of BAT_VIEWS) {
        for (const mood of BAT_MOODS) {
          if (mood === "roosting" && view !== "side" && view !== "front") {
            continue;
          }
          const f = await drawn({ asset, view, mood });
          assert.deepEqual(errors(f), [], `${asset} ${view} ${mood}`);
          const k = keys(f);
          for (const part of [
            "leftWing",
            "rightWing",
            "humerus",
            "forearm",
            "thumb",
            "metacarpals",
            "phalanges",
            "propatagium",
            "dactylopatagium",
            "plagiopatagium",
            "uropatagium",
            "calcar",
            "head",
            "ears",
            "body",
          ]) {
            assert.ok(k.has(part), `${asset} ${view} ${mood} ${part}`);
          }
          assert.equal(k.has("perch"), mood === "roosting", `${asset} ${mood}`);
        }
      }
    }
    // A vesper bat has a tragus and no claw on its second finger; a
    // fruit bat has no tragus, a claw on it, and a collar.
    const lb = await drawn({ asset: "little_brown_bat", view: "side" });
    const ef = await drawn({ asset: "egyptian_fruit_bat", view: "side" });
    assert.ok(keys(lb).has("tragus"));
    assert.ok(!keys(ef).has("tragus"));
    assert.ok(keys(ef).has("collar"));
    const claws = (f: Frame): number =>
      f.marks.filter((m) => m.key.split("/").at(-1) === "claws").length;
    assert.equal(claws(lb), 2);
    assert.equal(claws(ef), 2);
    assert.ok(
      batBuild(build("egyptian_fruit_bat")).indexClaw &&
        !batBuild(build("little_brown_bat")).indexClaw,
    );
  });

  void test("the box holds still through the stroke and between moods", async () => {
    for (const view of BAT_VIEWS) {
      const at = box(await drawn({ asset: "little_brown_bat", view }));
      for (const flap of [0.2, 0.5, 0.8]) {
        assert.deepEqual(
          box(await drawn({ asset: "little_brown_bat", view, flap })),
          at,
          `${view} flap ${flap}`,
        );
      }
      if (view === "side" || view === "front") {
        assert.deepEqual(
          box(
            await drawn({ asset: "little_brown_bat", view, mood: "roosting" }),
          ),
          at,
          `${view} roosting`,
        );
      }
    }
  });

  void test("a flight stroke swings the wings down, then up and folded a little", async () => {
    const tip = async (flap: number) => {
      const f = await drawn({ asset: "little_brown_bat", view: "front", flap });
      return f.nodes.get("n")!.anchors["wingtip"]!;
    };
    const rest = await tip(0);
    const down = await tip(0.25);
    const up = await tip(0.75);
    // The downstroke's bottom is below the wing at rest, the top above.
    assert.ok(
      down[1] < rest[1] && up[1] > rest[1],
      JSON.stringify([down, rest, up]),
    );
    // Folded a little on the way up, the wingtip comes in toward the body.
    assert.ok(Math.abs(up[0]) < Math.abs(down[0]), JSON.stringify([up, down]));
  });

  void test("a call spreads from the mouth and its echo comes back from the prey", async () => {
    const at = async (call: number, prey?: number) => {
      const f = await drawn({
        asset: "little_brown_bat",
        view: "side",
        call,
        ...(prey === undefined ? {} : { prey }),
      });
      assert.deepEqual(errors(f), []);
      return { k: keys(f), a: f.nodes.get("n")!.anchors };
    };
    const out = await at(0.25, 3);
    assert.ok(out.k.has("call") && !out.k.has("echo") && out.k.has("prey"));
    assert.ok(out.a["call"] !== undefined && out.a["echo"] === undefined);
    const back = await at(0.8, 3);
    assert.ok(back.k.has("echo") && !back.k.has("call"));
    assert.ok(back.a["echo"] !== undefined && back.a["call"] === undefined);
    const alone = await at(0.8);
    assert.ok(!alone.k.has("echo") && !alone.k.has("prey"));
    // A fruit bat's clicks find its way, and echo back from what lies
    // ahead, with no prey.
    const way = await drawn({
      asset: "egyptian_fruit_bat",
      view: "side",
      call: 0.8,
    });
    assert.deepEqual(errors(way), []);
    assert.ok(keys(way).has("echo") && !keys(way).has("prey"));
    assert.ok(way.nodes.get("n")!.anchors["echo"] !== undefined);
    const still = await at(2);
    assert.ok(!still.k.has("call") && still.a["call"] === undefined);
    // The fruit bat's tongue clicks come in pairs: two wavefronts a call.
    const fronts = (f: Frame): number =>
      f.marks
        .filter((m) => m.key.split("/").at(-1) === "call")
        .reduce((n, m) => n + m.path.length, 0);
    assert.equal(
      fronts(
        await drawn({ asset: "egyptian_fruit_bat", view: "side", call: 0.2 }),
      ),
      2,
    );
    assert.equal(
      fronts(
        await drawn({ asset: "little_brown_bat", view: "side", call: 0.2 }),
      ),
      3,
    );
  });

  void test("a part is named only while it is drawn", async () => {
    const label = (props: Record<string, unknown>, part: string) =>
      evaluateScene(
        scene([
          { id: "n", use: "Bat", props },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: `n.${part}`, text: part }] },
          },
        ]),
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const refused = async (
      props: Record<string, unknown>,
      part: string,
      says: RegExp,
    ) => {
      await label(props, part).pending;
      const e = errors(label(props, part));
      assert.equal(
        e.length,
        1,
        `${part} ${JSON.stringify(props)} ${e.join(" ")}`,
      );
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says);
    };
    const named = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      assert.deepEqual(errors(label(props, part)), [], part);
    };
    const lb = { asset: "little_brown_bat", view: "side" };
    await refused(lb, "call", /animate it from 0 to 1/);
    await refused({ ...lb, call: 0.8 }, "call", /first half of each count/);
    await refused({ ...lb, call: 0.3 }, "echo", /give "prey"/);
    await refused({ ...lb, call: 0.3, prey: 3 }, "echo", /second half/);
    await refused(lb, "prey", /forearms ahead/);
    await refused(lb, "perch", /"mood": "roosting"/);
    await named({ ...lb, call: 0.3 }, "call");
    await named({ ...lb, call: 0.8, prey: 3 }, "echo");
    await named({ ...lb, mood: "roosting" }, "perch");
    await named(lb, "forearm");
  });

  void test("what a bat cannot do is refused in words naming the prop", async () => {
    const refusal = async (props: Record<string, unknown>) =>
      errors(await drawn({ asset: "little_brown_bat", ...props })).join(" ");
    assert.match(
      await refusal({ mood: "roosting" }),
      /"view": "side" or "front"/,
    );
    assert.match(
      await refusal({ mood: "roosting", view: "side", flap: 0.5 }),
      /"flap".*folds its wings/,
    );
    assert.match(
      await refusal({ mood: "roosting", view: "front", prey: 3 }),
      /"prey"/,
    );
    assert.match(await refusal({ mood: "roost" }), /no mood "roost".*roosting/);
    // A fruit bat clicks its tongue to find its way, and hunts no insect.
    assert.match(
      errors(
        await drawn({ asset: "egyptian_fruit_bat", call: 0.3, prey: 3 }),
      ).join(" "),
      /fruit bat.*"prey"/,
    );
  });

  void test("facing left mirrors the bat", async () => {
    const r = await drawn({ asset: "egyptian_fruit_bat", view: "side" });
    const l = await drawn({
      asset: "egyptian_fruit_bat",
      view: "side",
      facing: "left",
    });
    const [x0, y0, x1, y1] = box(r);
    const [lx0, ly0, lx1, ly1] = box(l);
    assert.ok(Math.abs(lx0 + x1) < 1e-6 && Math.abs(lx1 + x0) < 1e-6);
    assert.ok(Math.abs(ly0 - y0) < 1e-6 && Math.abs(ly1 - y1) < 1e-6);
    const m = r.nodes.get("n")!.anchors["mouth"]!;
    const ml = l.nodes.get("n")!.anchors["mouth"]!;
    assert.ok(Math.abs(m[0] + ml[0]) < 1e-6 && Math.abs(m[1] - ml[1]) < 1e-6);
  });
});
