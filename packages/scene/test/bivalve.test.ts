import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  BIVALVE_MOODS,
  COUNTS,
  bivalveBuild,
  clapAt,
  digAt,
  snapAt,
} from "../src/bivalve.ts";
import type { BivalveForm } from "../src/bivalve.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { ValveShape } from "../src/shell.ts";
import { valveOf, valvePoint } from "../src/shell.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, PLAN_PARTS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["hard_clam", "blue_mussel", "bay_scallop", "pearl_oyster"];
const FORM: Readonly<Record<string, BivalveForm>> = {
  hard_clam: "clam",
  blue_mussel: "mussel",
  bay_scallop: "scallop",
  pearl_oyster: "pearloyster",
};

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

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Bivalve", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const body = (name: string): SpeciesBody =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body;

const extent = (marks: readonly Mark[]): [number, number, number, number] => {
  const boxes = marks.map(exactMarkBox);
  return [
    Math.min(...boxes.map((b) => b.x0)),
    Math.min(...boxes.map((b) => b.y0)),
    Math.max(...boxes.map((b) => b.x1)),
    Math.max(...boxes.map((b) => b.y1)),
  ];
};

const near = (a: number, b: number, by: number, what: string): void => {
  assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
};

/**
 * A valve as measured: its length the longest caliper across it, its
 * height across that, and its depth out of the plane between the valves.
 */
function measured(
  s: ValveShape,
  side: -1 | 1,
): { length: number; height: number; depth: number } {
  const v = valveOf(s);
  const pts: [number, number][] = [];
  let depth = 0;
  for (let i = 0; i <= 160; i++) {
    for (let j = 0; j <= 40; j++) {
      const p = valvePoint(v, i / 160, 0.004 ** (j / 40), side);
      pts.push([p[0], p[2]]);
      depth = Math.max(depth, Math.abs(p[1]));
    }
  }
  let best = { length: 0, height: 0 };
  for (let a = 0; a < 180; a += 0.5) {
    const [c, n] = [
      Math.cos((a * Math.PI) / 180),
      Math.sin((a * Math.PI) / 180),
    ];
    const xs = pts.map(([x, z]) => x * c + z * n);
    const zs = pts.map(([x, z]) => -x * n + z * c);
    const length = Math.max(...xs) - Math.min(...xs);
    if (length > best.length) {
      best = { length, height: Math.max(...zs) - Math.min(...zs) };
    }
  }
  return { ...best, depth };
}

void suite("bivalve", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Bivalve");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Bivalve!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "c", use: "Bivalve", props: { asset: "hard_clam" } }],
      }),
      ["hard_clam"],
    );
  });

  void test("each form draws its own parts, whole and opened", async () => {
    const has = async (
      props: Record<string, unknown>,
      want: readonly string[],
      not: readonly string[],
    ): Promise<void> => {
      const f = await drawn(props);
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      const k = keys(f);
      for (const key of want) {
        assert.ok(k.has(key), `${JSON.stringify(props)} ${key}`);
      }
      for (const key of not) {
        assert.ok(!k.has(key), `${JSON.stringify(props)} no ${key}`);
      }
    };
    const valves = [
      "rightValve",
      "leftValve",
      "umbo",
      "hinge",
      "ligament",
      "growthLines",
    ];
    await has(
      { asset: "hard_clam" },
      [...valves, "mantle", "incurrentSiphon", "excurrentSiphon"],
      ["byssus", "eyes", "ears", "tentacles"],
    );
    await has({ asset: "hard_clam", mood: "digging" }, ["foot"], []);
    await has(
      { asset: "hard_clam", section: "open" },
      [
        "inside",
        "stain",
        "pallialLine",
        "anteriorAdductor",
        "posteriorAdductor",
        "gills",
        "labialPalps",
        "visceralMass",
        "foot",
        "heart",
        "teeth",
        "ligament",
      ],
      ["rightValve", "adductor", "catchMuscle", "eyes"],
    );
    await has(
      { asset: "blue_mussel" },
      [...valves, "byssus", "mantle"],
      ["eyes", "ears", "foot"],
    );
    await has(
      { asset: "blue_mussel", section: "open" },
      [
        "inside",
        "pallialLine",
        "anteriorAdductor",
        "posteriorAdductor",
        "gills",
        "labialPalps",
        "byssus",
        "heart",
      ],
      ["stain", "adductor", "teeth"],
    );
    await has(
      { asset: "bay_scallop" },
      [...valves, "ribs", "ears", "mantle", "tentacles", "eyes"],
      ["byssus", "incurrentSiphon", "foot"],
    );
    await has(
      { asset: "bay_scallop", section: "open" },
      [
        "inside",
        "adductor",
        "catchMuscle",
        "gills",
        "gonad",
        "digestiveGland",
        "labialPalps",
        "eyes",
        "heart",
      ],
      ["anteriorAdductor", "posteriorAdductor", "incurrentSiphon"],
    );
    await has(
      { asset: "pearl_oyster" },
      [...valves, "ribs", "spines", "byssus", "mantle"],
      ["eyes", "ears", "tentacles", "foot", "incurrentSiphon"],
    );
    await has(
      { asset: "pearl_oyster", section: "open" },
      [
        "inside",
        "lip",
        "mantle",
        "tentacles",
        "adductor",
        "gills",
        "gonad",
        "digestiveGland",
        "labialPalps",
        "foot",
        "byssus",
        "heart",
        "ligament",
      ],
      [
        "anteriorAdductor",
        "posteriorAdductor",
        "catchMuscle",
        "pallialLine",
        "teeth",
        "pearl",
        "nucleus",
      ],
    );
    // A cultured pearl: the bead and its graft, the sac closing round
    // them, then nacre laid over the bead.
    await has(
      { asset: "pearl_oyster", section: "open", pearl: 0.15 },
      ["nucleus", "graft", "pearlSac"],
      ["pearl"],
    );
    await has(
      { asset: "pearl_oyster", section: "open", pearl: 1 },
      ["nucleus", "pearlSac", "pearl"],
      ["graft"],
    );
  });

  void test("a pearl oyster's shell is as its sources describe it", () => {
    const b = bivalveBuild(body("pearl_oyster").build);
    const r = measured(b.right, -1);
    const l = measured(b.left, 1);
    const v = valveOf(b.right);
    const xs = v.margin.map((p) => p[0]);
    const zs = v.margin.map((p) => p[1]);
    // SeaLifeBase: subcircular in outline, as high from the hinge as it
    // is long along it, the measures pearl oysters are given by.
    const round =
      (Math.max(...zs) - Math.min(...zs)) / (Math.max(...xs) - Math.min(...xs));
    assert.ok(round > 0.9 && round < 1.05, `${round}`);
    // Wikipedia: the left valve slightly deeper than the right.
    assert.ok(l.depth > r.depth && l.depth < 1.2 * r.depth, "left deeper");
    // SeaLifeBase: the front margin bulges well beyond the front ear's
    // tip; Wikipedia: the hinge straight, the back end at about a right
    // angle to it.
    const hinge = v.margin.filter((p) => p[1] > -0.012).map((p) => p[0]);
    const [front, back] = [Math.max(...xs), Math.min(...xs)];
    assert.ok(front - Math.max(...hinge) > 0.2, "front beyond the ear");
    assert.ok(Math.min(...hinge) - back < 0.08, "back end square to the hinge");
    assert.ok(b.right.notch && b.left.notch, "a byssal notch");
  });

  void test("the species keep their cited proportions as drawn", () => {
    // Height and width (both valves) over length; within 2.5 percent of
    // the length, the drawn margin a smooth curve through the cited ratios.
    const cited: [string, number, number][] = [
      // Heekenda and others 2020, wild clams of Harpswell: 89.65 by 75.76 by 47.40 mm.
      ["hard_clam", 75.76 / 89.65, 47.4 / 89.65],
      // Alunno-Bruscia and others 2001: length about 1.8 times the height, 2.3 times the width.
      ["blue_mussel", 1 / 1.8, 1 / 2.3],
      // Marelli and others 1997, after Clarke 1965: length over height 1.06, width over height 0.21 and 0.24.
      ["bay_scallop", 1 / 1.06, 0.45 / 1.06],
    ];
    for (const [name, h, w] of cited) {
      const b = bivalveBuild(body(name).build);
      const r = measured(b.right, -1);
      const l = measured(b.left, 1);
      near(r.height / r.length, h, 0.025, `${name} height`);
      near((r.depth + l.depth) / r.length, w, 0.025, `${name} width`);
    }
    // A bay scallop's right valve the deeper, 0.24 to the left's 0.21.
    const b = bivalveBuild(body("bay_scallop").build);
    near(
      measured(b.right, -1).depth /
        (measured(b.right, -1).depth + measured(b.left, 1).depth),
      0.24 / 0.45,
      0.01,
      "cup",
    );
    assert.ok(b.right.ribs >= 16 && b.right.ribs <= 20, `${b.right.ribs} ribs`);
    assert.ok(b.eyes >= 30 && b.eyes <= 40, `${b.eyes} eyes`);
  });

  void test("the valves never change shape: they turn about the hinge as one", () => {
    for (const asset of SPECIES) {
      const rest = bivalveBuild(body(asset).build);
      for (const count of COUNTS[FORM[asset]!]) {
        for (const at of [0.1, 0.5, 0.9]) {
          const b = bivalveBuild({ ...body(asset).build, [count]: at });
          assert.deepEqual(
            [b.right, b.left],
            [rest.right, rest.left],
            `${asset} ${count} ${at}`,
          );
        }
      }
    }
  });

  void test("a valve snaps shut and opens slowly; a clap is faster; a dig probes, anchors and pulls", () => {
    near(snapAt(0), 0, 1e-9, "rest");
    near(snapAt(0.2), 1, 1e-9, "shut");
    assert.ok(snapAt(0.6) > 0.2 && snapAt(0.6) < 0.8);
    near(clapAt(0.2), 1, 1e-9, "clapped");
    assert.ok(clapAt(0.1) > 0 && clapAt(0.5) < 1);
    const [early, mid, late] = [0.25, 0.55, 0.95].map(digAt);
    assert.ok(early!.reach > 0.5 && early!.pull === 0);
    assert.ok(mid!.swell > 0.5 && mid!.pull > 0);
    assert.ok(late!.pull > 0.99 && late!.reach < 0.5);
  });

  void test("it moves by counts, at rest on whole ones", async () => {
    const same = (a: Frame, b: Frame): boolean =>
      JSON.stringify(a.marks) === JSON.stringify(b.marks);
    for (const asset of SPECIES) {
      const rest = await drawn({ asset });
      for (const count of COUNTS[FORM[asset]!]) {
        for (const n of [1, 2, 3]) {
          assert.ok(
            same(draw({ asset, [count]: n }), rest),
            `${asset} ${count} ${n}`,
          );
        }
        const moving = draw({ asset, [count]: 0.3 });
        assert.deepEqual(errors(moving), [], asset);
        assert.ok(!same(moving, rest), `${asset} ${count} moves`);
      }
    }
  });

  void test("each mood changes how it holds itself, and a number given wins", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const rest = JSON.stringify((await drawn({ asset })).marks);
      for (const mood of Object.keys(BIVALVE_MOODS[form])) {
        if (mood === "calm") {
          continue;
        }
        const f = draw({ asset, mood });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        assert.notEqual(JSON.stringify(f.marks), rest, `${asset} ${mood}`);
      }
    }
    const b = bivalveBuild({ form: "clam", mood: "closed", gape: 0.5 });
    assert.equal(b.state.gape, 0.5);
  });

  void test("anchors lie on the parts they name, in every view and facing either way", async () => {
    const parts: Readonly<Record<string, string[]>> = {
      rightValve: ["rightValve"],
      leftValve: ["leftValve"],
      umbo: ["umbo", "rightValve", "leftValve"],
      hinge: ["hinge"],
      ligament: ["ligament"],
      mantle: ["mantle"],
      eyes: ["eyes"],
      foot: ["foot"],
      incurrentSiphon: ["incurrentSiphon"],
      excurrentSiphon: ["excurrentSiphon"],
      byssus: ["byssus"],
    };
    for (const asset of SPECIES) {
      for (const view of ["side", "above", "end"]) {
        for (const facing of ["right", "left"]) {
          const f = await drawn({ asset, facing, view });
          assert.deepEqual(errors(f), [], asset);
          for (const [name, p] of Object.entries(f.nodes.get("n")!.anchors)) {
            const want = (parts[name] ?? []).filter((k) => keys(f).has(k));
            if (want.length === 0) {
              continue;
            }
            const on = want
              .flatMap((k) => marksOf(f, k))
              .map(markBox)
              .some(
                (b) =>
                  p[0] > b.x0 - 0.08 &&
                  p[0] < b.x1 + 0.08 &&
                  p[1] > b.y0 - 0.08 &&
                  p[1] < b.y1 + 0.08,
              );
            assert.ok(on, `${asset} ${view} ${facing} ${name}`);
          }
        }
      }
    }
  });

  void test("facing left shows its other side the same size, and it never leaves its box in any mood, count, view or cut", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      for (const cut of [{}, { section: "open" }] as Record<
        string,
        unknown
      >[]) {
        for (const view of cut.section === undefined
          ? ["side", "above", "end"]
          : ["side"]) {
          const base = { asset, view, ...cut };
          const want = box(await drawn(base));
          const left = box(await drawn({ ...base, facing: "left" }));
          near(left[2] - left[0], want[2] - want[0], 2e-3, asset);
          const still = cut.section !== undefined;
          const moods = still ? [undefined] : Object.keys(BIVALVE_MOODS[form]);
          for (const mood of moods) {
            const counts = still
              ? [{}]
              : [
                  {},
                  ...COUNTS[form].flatMap((c) =>
                    [0.1, 0.45, 0.8].map((at) => ({ [c]: at })),
                  ),
                ];
            for (const c of counts) {
              const f = draw({
                ...base,
                ...(mood === undefined ? {} : { mood }),
                ...c,
              });
              const what = `${asset} ${view} ${JSON.stringify(cut)} ${mood} ${JSON.stringify(c)}`;
              assert.deepEqual(errors(f), [], what);
              box(f).forEach((v, i) => near(v, want[i]!, 1e-9, what));
              const [x0, y0, x1, y1] = extent(f.marks);
              const slack = 0.03;
              assert.ok(
                x0 > want[0] - slack &&
                  y0 > want[1] - slack &&
                  x1 < want[2] + slack &&
                  y1 < want[3] + slack,
                `${what}: ${[x0, y0, x1, y1].join(" ")} in ${want.join(" ")}`,
              );
            }
          }
        }
      }
    }
  });

  void test("what a form lacks is refused in words that name the prop", () => {
    const refused: [Record<string, unknown>, string, RegExp][] = [
      [{ form: "mussel", dig: 0.5 }, "dig", /lives fixed by its byssus/],
      [{ form: "clam", swim: 0.5 }, "swim", /stays buried/],
      [{ form: "clam", eyes: 30 }, "eyes", /give "form": "scallop"/],
      [{ form: "scallop", byssus: 6 }, "byssus", /give "form": "mussel"/],
      [{ form: "mussel", rays: true }, "rays", /one color/],
      [
        { form: "scallop", siphons: 1 },
        "siphons",
        /its mantle is open all round/,
      ],
      [{ form: "scallop", foot: 1 }, "foot", /too small to see/],
      [
        { form: "mussel", proportions: { siphons: 0.3 } },
        "proportions.siphons",
        /only a clam's/,
      ],
      [
        { form: "clam", shell: { ears: [0.2, 0.2] } },
        "shell.ears",
        /are a scallop's/,
      ],
      [
        { form: "mussel", shell: { umbo: 0.3 } },
        "shell.umbo",
        /at its front tip/,
      ],
      [{ form: "clam", shell: { cup: 0.6 } }, "shell.cup", /are alike/],
      [
        { form: "clam", section: "open", view: "above" },
        "view",
        /leave "view" out/,
      ],
      [
        { form: "clam", section: "open", close: 0.3 },
        "close",
        /takes no mood or count/,
      ],
      [
        { form: "scallop", mood: "digging" },
        "mood",
        /a clam's, not a scallop's; a scallop's moods are calm, closed/,
      ],
      [{ mood: "feedng" }, "mood", /did you mean "feeding"/],
      [{ form: "clam", pearl: 0.5 }, "pearl", /give "form": "pearloyster"/],
      [{ form: "pearloyster", pearl: 0.5 }, "pearl", /give "section": "open"/],
      [{ form: "pearloyster", foot: 1 }, "foot", /stays within its valves/],
      [{ form: "pearloyster", dig: 1 }, "dig", /lives fixed by its byssus/],
      [
        { form: "mussel", shell: { ears: [0.2, 0.2] } },
        "shell.ears",
        /a scallop's or a pearl oyster's/,
      ],
    ];
    for (const [props, prop, words] of refused) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
      assert.doesNotMatch(e, /\{\w+\}|undefined|NaN/, e);
    }
    // At its resting value a prop another form owns is no request.
    assert.deepEqual(errors(draw({ form: "mussel", dig: 0, rays: false })), []);
  });

  void test("every part a species lists is one the plan names", () => {
    const named = new Map(PLAN_PARTS.Bivalve!.map(([k, n]) => [k, n]));
    for (const name of SPECIES) {
      const { parts } = JSON.parse(text(name)) as Asset;
      assert.ok(parts.length >= 8, `${name} ${parts.length}`);
      for (const p of parts) {
        assert.ok(named.has(p.key), `${name} ${p.key}`);
      }
    }
  });
});
