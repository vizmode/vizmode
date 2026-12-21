import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  ANNELID_MOODS,
  COUNTS,
  LEECH_ANNULI,
  LENGTH,
  annelidBounds,
  annelidBuild,
  bodyRings,
  cutState,
  fanwormCrown,
  loopAt,
  retreatAt,
  solveBody,
  tubeOf,
  waveAt,
} from "../src/annelid.ts";
import type { AnnelidBuild, AnnelidForm } from "../src/annelid.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import { transformPath } from "../src/path.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, PLAN_PARTS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { insidePolygon } from "../src/tube.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const EARTHWORMS = ["common_earthworm", "red_wiggler"];
const SPECIES = [
  ...EARTHWORMS,
  "medicinal_leech",
  "ragworm",
  "lugworm",
  "peacock_worm",
];
const FORM: Readonly<Record<string, AnnelidForm>> = {
  common_earthworm: "earthworm",
  red_wiggler: "earthworm",
  medicinal_leech: "leech",
  ragworm: "ragworm",
  lugworm: "lugworm",
  peacock_worm: "fanworm",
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
    nodes: [{ id: "n", use: "Annelid", props }],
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

/** A mark's outlines, its curves walked in short steps, where the frame draws them. */
function outlines(m: Mark): Vec[][] {
  return transformPath(m.path, m.matrix).map(({ pts }) => {
    const out: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        const on = (d: 0 | 1): number =>
          (1 - t) ** 3 * pts[i + d]! +
          3 * t * (1 - t) ** 2 * pts[i + 2 + d]! +
          3 * t * t * (1 - t) * pts[i + 4 + d]! +
          t ** 3 * pts[i + 6 + d]!;
        out.push([on(0), on(1)]);
      }
    }
    return out;
  });
}

/** Whether a point lies inside the filled shape of any of a part's marks. */
const onPart = (f: Frame, part: string, p: Vec): boolean =>
  marksOf(f, part)
    .filter((m) => m.fill !== null)
    .flatMap(outlines)
    .some((o) => insidePolygon(o, p));

const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

const box = (f: Frame): readonly [number, number, number, number] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

const body = (name: string): SpeciesBody =>
  (JSON.parse(text(name)) as Asset<SpeciesBody>).body;

const buildOf = (
  name: string,
  more: Record<string, unknown> = {},
): AnnelidBuild => annelidBuild({ ...body(name).build, ...more });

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

/** The spine's length, from the tip of the prostomium to the pygidium. */
const spine = (b: AnnelidBuild): number => {
  const { st } = solveBody(b);
  let d = 0;
  for (let i = 1; i < st.length; i++) {
    const [a, c] = [st[i - 1]!.p, st[i]!.p];
    d += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  }
  return d;
};

void suite("annelid", () => {
  void test("every species is an asset that keeps the contract, its body all build", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Annelid");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Annelid!.includes(key), `${name} ${key}`);
      }
      const [taxon] = s.terms?.ncbitaxon ?? [];
      assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
    }
    assert.deepEqual(
      assetNames({
        add: [{ id: "w", use: "Annelid", props: { asset: "lugworm" } }],
      }),
      ["lugworm"],
    );
  });

  void test("each form draws its own parts, whole and cut", async () => {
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
    const ends = ["body", "prostomium", "peristomium", "mouth"];
    for (const asset of EARTHWORMS) {
      await has(
        { asset },
        [...ends, "segments", "clitellum", "tubercles", "setae", "pygidium"],
        ["parapodia", "gills", "posteriorSucker", "radioles", "tube"],
      );
      await has(
        { asset, section: "across" },
        [
          "cuticle",
          "circularMuscle",
          "longitudinalMuscle",
          "coelom",
          "intestine",
          "typhlosole",
          "dorsalVessel",
          "ventralVessel",
          "nerveCord",
          "nephridia",
          "setae",
        ],
        ["segments", "parapodia"],
      );
      await has(
        { asset, section: "along" },
        ["septa", "pharynx", "crop", "gizzard", "hearts", "brain", "nerveCord"],
        ["setae"],
      );
    }
    await has({ asset: "red_wiggler" }, ["bands"], []);
    await has(
      { asset: "medicinal_leech" },
      [
        ...ends,
        "annuli",
        "eyes",
        "stripes",
        "anteriorSucker",
        "posteriorSucker",
      ],
      ["segments", "setae", "parapodia", "clitellum"],
    );
    await has(
      { asset: "medicinal_leech", section: "across" },
      ["botryoidal", "channels", "crop", "dorsoventralMuscle", "nerveCord"],
      ["coelom", "setae"],
    );
    await has(
      { asset: "ragworm" },
      [...ends, "parapodia", "chaetae", "palps", "antennae", "cirri", "eyes"],
      ["setae", "clitellum", "jaws"],
    );
    await has(
      { asset: "ragworm", mood: "feeding" },
      ["pharynx", "jaws"],
      ["proboscis"],
    );
    await has(
      { asset: "ragworm", section: "across" },
      ["parapodia", "aciculae", "chaetae", "obliqueMuscle", "nerveCord"],
      [],
    );
    await has(
      { asset: "lugworm" },
      [...ends, "gills", "chaetae", "annuli", "head", "tail"],
      ["parapodia", "setae", "proboscis"],
    );
    await has({ asset: "lugworm", mood: "feeding" }, ["proboscis"], []);
    await has(
      { asset: "peacock_worm" },
      ["tube", "radioles", "collar"],
      ["segments", "setae"],
    );
    await has(
      { asset: "peacock_worm", tube: false },
      ["radioles", "thorax", "abdomen", "segments"],
      ["tube"],
    );
  });

  void test("names a fan worm's head and crown only while they are out of its tube", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Annelid", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${part}`, text: part }] },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const named = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      return errors(label(props, part));
    };
    const refused = async (
      props: Record<string, unknown>,
      part: string,
      says: RegExp,
    ) => {
      const e = await named(props, part);
      assert.equal(
        e.length,
        1,
        `${part} ${JSON.stringify(props)} ${e.join(" ")}`,
      );
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says);
      // A part not drawn has no anchor for a label to end on.
      assert.equal(
        (await drawn(props)).nodes.get("n")!.anchors[part],
        undefined,
      );
    };
    const fan = { asset: "peacock_worm" };
    assert.deepEqual(await named(fan, "crown"), []);
    assert.deepEqual(await named(fan, "head"), []);
    await refused({ ...fan, mood: "withdrawn" }, "crown", /out of sight/);
    await refused({ ...fan, mood: "withdrawn" }, "head", /"withdraw" lower/);
    await refused({ ...fan, retract: 0.3 }, "crown", /counts of "retract"/);
    // From above, the crown drawn in still shows down the tube.
    assert.deepEqual(
      await named({ ...fan, mood: "withdrawn", view: "above" }, "crown"),
      [],
    );
  });

  void test("the species keep their cited proportions as drawn", () => {
    // Length over width at rest, the widest diameter's.
    const cited: [string, number, number][] = [
      ["common_earthworm", 24, 2],
      ["red_wiggler", 20, 2],
      ["medicinal_leech", 12, 1],
      ["ragworm", 20, 2],
      ["lugworm", 13, 1],
    ];
    for (const [name, want, by] of cited) {
      const b = buildOf(name);
      const { st } = solveBody(b);
      const wide = 2 * Math.max(...st.map((s) => s.rx));
      near(LENGTH / wide, want, by, name);
    }
    // A leech's 26 segments before its sucker hold 102 annuli.
    assert.equal(
      LEECH_ANNULI.reduce((a, x) => a + x, 0),
      102,
    );
    assert.equal(bodyRings(buildOf("medicinal_leech")), 26);
    // An earthworm's clitellum where its account puts it.
    assert.deepEqual(buildOf("common_earthworm").clitellum, [32, 37]);
    assert.deepEqual(buildOf("red_wiggler").clitellum, [26, 32]);
    // A lugworm's gills on the last 13 of its 19 bristled segments.
    const lug = buildOf("lugworm");
    assert.equal(lug.chaetigers, 19);
    assert.deepEqual(lug.gills, [7, 19]);
    // A peacock worm's tube stands a third of its length.
    const fan = buildOf("peacock_worm");
    near(tubeOf(fan).h / LENGTH, 10 / 30, 0.01, "tube");
  });

  void test("a body keeps its length and its count of segments through every count", () => {
    for (const name of SPECIES.filter((n) => n !== "peacock_worm")) {
      const rest = buildOf(name);
      const count = COUNTS[FORM[name]!];
      const segments = solveBody(rest).ring.length;
      for (const p of [0, 0.15, 0.3, 0.5, 0.7, 0.9]) {
        const b = buildOf(name, { [count]: p });
        assert.equal(solveBody(b).ring.length, segments, `${name} ${p}`);
        near(spine(b), LENGTH, 0.02, `${name} ${count} ${p}`);
      }
      for (const mood of Object.keys(ANNELID_MOODS[FORM[name]!])) {
        const b = buildOf(name, { mood });
        near(
          spine(b),
          LENGTH * (1 - 0.42 * b.state.shorten),
          0.02,
          `${name} ${mood}`,
        );
      }
    }
    // A peristaltic wave stretches as much as it squeezes.
    for (const p of [0.2, 0.5, 0.8]) {
      let sum = 0;
      for (let i = 0; i < 1400; i++) {
        sum += waveAt((i + 0.5) / 10, 140, p, true) / 10;
      }
      near(sum, 0, 1e-6, `wave ${p}`);
    }
  });

  void test("a crawling earthworm's squeezed rings are thick and its stretched thin, and it moves on", () => {
    const b = buildOf("common_earthworm", { crawl: 0.5 });
    const bd = solveBody(b);
    const short = bd.middle.find((i) => bd.stretch[i]! < 0.85)!;
    const long = bd.middle.find((i) => bd.stretch[i]! > 1.15)!;
    assert.ok(bd.st[short]!.rx > bd.st[long]!.rx * 1.2);
    // The squeeze runs back: near the head early, near the tail late.
    const at = (p: number): number => {
      const s = solveBody(buildOf("common_earthworm", { crawl: p }));
      const i = s.middle.reduce((m, j) =>
        s.stretch[j]! < s.stretch[m]! ? j : m,
      );
      return s.sigma[i]!;
    };
    assert.ok(at(0.25) < at(0.5) && at(0.5) < at(0.75));
    assert.ok(
      solveBody(buildOf("common_earthworm", { crawl: 0.99 })).carried > 0.1,
    );
  });

  void test("a looping leech holds one sucker still while it moves the other", () => {
    const world = (p: number, end: "front" | "hind"): number => {
      const bd = solveBody(buildOf("medicinal_leech", { loop: p }));
      const s = end === "front" ? bd.st[0]! : bd.st.at(-1)!;
      return s.p[0] + bd.carried;
    };
    for (const p of [0.1, 0.25, 0.45]) {
      near(world(p, "front"), world(0.05, "front"), 1e-6, `front ${p}`);
    }
    for (const p of [0.6, 0.75, 0.95]) {
      near(world(p, "hind"), world(0.55, "hind"), 1e-6, `hind ${p}`);
    }
    assert.ok(loopAt(0.45).arch > 0.99 && loopAt(0.45).front);
    // Both suckers stay on the ground: the lowest of the first and the
    // last ring touch it.
    for (const p of [0.2, 0.5, 0.8]) {
      const bd = solveBody(buildOf("medicinal_leech", { loop: p }));
      const low = (from: number, to: number): number =>
        Math.min(...bd.st.slice(from, to).map((s) => s.p[2] - s.ry));
      near(low(0, bd.ring[1]! + 1), 0, 0.01, `front ${p}`);
      near(low(bd.ring.at(-2)!, bd.st.length), 0, 0.01, `hind ${p}`);
    }
  });

  void test("a fan worm draws its crown into its tube fast and opens it slowly", () => {
    assert.equal(retreatAt(0.1), 1);
    assert.ok(retreatAt(0.05) > 0.4 && retreatAt(0.6) > 0.4);
    const b = buildOf("peacock_worm");
    const { h } = tubeOf(b);
    const tips = (more: Record<string, unknown>): number =>
      Math.max(
        ...fanwormCrown(buildOf("peacock_worm", more)).radioles.map(
          (r) => r.t.pts.at(-1)![2],
        ),
      );
    assert.ok(tips({}) > h + 0.2);
    assert.ok(tips({ mood: "withdrawn" }) < h);
    assert.ok(tips({ retract: 0.2 }) < h);
  });

  void test("it moves by counts, at rest on whole ones", async () => {
    const same = (a: Frame, b: Frame): boolean =>
      JSON.stringify(a.marks) === JSON.stringify(b.marks);
    for (const asset of SPECIES) {
      const count = COUNTS[FORM[asset]!];
      const rest = await drawn({ asset });
      for (const n of [1, 2, 3]) {
        assert.ok(same(draw({ asset, [count]: n }), rest), `${asset} ${n}`);
      }
      const moving = draw({ asset, [count]: 0.3 });
      assert.deepEqual(errors(moving), [], asset);
      assert.ok(!same(moving, rest), `${asset} ${count} moves`);
    }
  });

  void test("a cut through a moving body is as thick as the ring it cuts", () => {
    const at = { section: "across", cut: 70 };
    const rest = cutState(buildOf("common_earthworm", at));
    near(rest.scale, 1, 1e-9, "rest");
    const scales = [0.2, 0.35, 0.5, 0.65].map(
      (p) => cutState(buildOf("common_earthworm", { ...at, crawl: p })).scale,
    );
    assert.ok(Math.max(...scales) > 1.05 && Math.min(...scales) < 0.95);
    const short = cutState(
      buildOf("common_earthworm", { section: "across", mood: "contracted" }),
    );
    near(short.scale, 1 / Math.sqrt(0.58), 1e-6, "contracted");
  });

  void test("each mood changes how it holds itself, and a number given wins", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const rest = JSON.stringify((await drawn({ asset })).marks);
      for (const mood of Object.keys(ANNELID_MOODS[form])) {
        if (mood === "calm") {
          continue;
        }
        const f = draw({ asset, mood });
        assert.deepEqual(errors(f), [], `${asset} ${mood}`);
        assert.notEqual(JSON.stringify(f.marks), rest, `${asset} ${mood}`);
      }
    }
    const b = buildOf("common_earthworm", { mood: "contracted", shorten: 0.5 });
    assert.equal(b.state.shorten, 0.5);
  });

  void test("anchors lie on the parts they name, in both views and facing either way", async () => {
    const parts: Readonly<Record<string, string>> = {
      head: "prostomium",
      mouth: "peristomium",
      tail: "pygidium",
      clitellum: "clitellum",
      sucker: "posteriorSucker",
      gills: "gills",
      parapodium: "parapodia",
      crown: "radioles",
      tube: "tube",
      gut: "intestine",
      nerveCord: "nerveCord",
    };
    for (const asset of SPECIES) {
      for (const more of [{}, { view: "above" }]) {
        for (const facing of ["right", "left"]) {
          const f = await drawn({ asset, facing, ...more });
          assert.deepEqual(errors(f), [], asset);
          for (const [name, p] of Object.entries(f.nodes.get("n")!.anchors)) {
            const part = parts[name];
            if (part === undefined || !keys(f).has(part)) {
              continue;
            }
            const on = marksOf(f, part)
              .map(markBox)
              .some(
                (b) =>
                  p[0] > b.x0 - 0.06 &&
                  p[0] < b.x1 + 0.06 &&
                  p[1] > b.y0 - 0.06 &&
                  p[1] < b.y1 + 0.06,
              );
            assert.ok(on, `${asset} ${JSON.stringify(more)} ${facing} ${name}`);
          }
        }
      }
    }
  });

  void test("facing left mirrors it, and it never leaves its box in any mood, count, view or cut", async () => {
    for (const asset of SPECIES) {
      const form = FORM[asset]!;
      const count = COUNTS[form];
      const cuts: Record<string, unknown>[] =
        form === "earthworm" || form === "ragworm"
          ? [{}, { section: "across" }, { section: "along" }]
          : form === "leech"
            ? [{}, { section: "across" }]
            : [{}];
      for (const cut of cuts) {
        for (const view of cut.section === undefined
          ? ["side", "above"]
          : ["side"]) {
          const base = { asset, view, ...cut };
          const want = box(await drawn(base));
          const left = box(await drawn({ ...base, facing: "left" }));
          near(left[2] - left[0], want[2] - want[0], 1e-6, asset);
          for (const mood of Object.keys(ANNELID_MOODS[form])) {
            if (cut.section === "along" && mood === "swimming") {
              continue;
            }
            const counts =
              cut.section === "along" && form === "ragworm"
                ? [{}]
                : [
                    {},
                    { [count]: 0.13 },
                    { [count]: 0.37 },
                    { [count]: 0.66 },
                    { [count]: 0.9 },
                  ];
            for (const c of counts) {
              const f = draw({ ...base, mood, ...c });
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
      [
        { form: "leech", crawl: 0.5 },
        "crawl",
        /loops between its suckers: count that with "loop"/,
      ],
      [{ form: "earthworm", swim: 1 }, "swim", /give "form": "ragworm"/],
      [
        { form: "ragworm", clitellum: [3, 6] },
        "clitellum",
        /a ragworm's is not drawn/,
      ],
      [
        { form: "earthworm", gills: [1, 4] },
        "gills",
        /breathes through its skin/,
      ],
      [{ form: "lugworm", eyes: 2 }, "eyes", /a lugworm has none/],
      [{ form: "fanworm", raise: 1 }, "raise", /"withdraw"/],
      [{ form: "leech", segments: 40 }, "segments", /33 segments/],
      [
        { form: "earthworm", clitellum: [40, 30] },
        "clitellum",
        /no nearer the head/,
      ],
      [
        { form: "lugworm", section: "across" },
        "section",
        /inside of a lugworm is not drawn/,
      ],
      [{ form: "leech", section: "along" }, "section", /cut it across/],
      [
        { form: "earthworm", section: "across", view: "above" },
        "view",
        /never from above/,
      ],
      [
        { form: "ragworm", section: "along", swim: 0.4 },
        "swim",
        /bends out of that plane/,
      ],
      [
        { form: "ragworm", section: "along", mood: "swimming" },
        "mood",
        /bends out of that plane/,
      ],
      [{ form: "earthworm", cut: 20 }, "cut", /give "section"/],
      [
        { form: "earthworm", section: "across", cut: 400 },
        "cut",
        /past the last/,
      ],
      [
        { form: "leech", mood: "swimming" },
        "mood",
        /a ragworm's, not a leech's; a leech's moods are calm, questing, contracted/,
      ],
      [{ mood: "probng" }, "mood", /did you mean "probing"/],
      [
        { form: "fanworm", proportions: { tail: 0.5 } },
        "proportions.tail",
        /its are width, crown, tube/,
      ],
      [
        { form: "fanworm", tube: false, view: "above" },
        "view",
        /drawn from the side/,
      ],
    ];
    for (const [props, prop, words] of refused) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
      assert.doesNotMatch(e, /\{\w+\}|undefined/, e);
    }
    // At its resting value a prop another form owns is no request.
    assert.deepEqual(
      errors(draw({ form: "leech", crawl: 0, bands: false })),
      [],
    );
  });

  void test("its layout box is the same whichever pose was measured first", () => {
    // Two builds alike but for a color, so each is measured afresh: one
    // at rest first, the other waving with its parapodia still first.
    const still = (b: AnnelidBuild): AnnelidBuild => ({
      ...b,
      state: { ...b.state, wave: 0 },
    });
    const a = buildOf("ragworm", { color: "#8a4a30" });
    const b = buildOf("ragworm", { color: "#8a4a31" });
    const restFirst = [annelidBounds(a), annelidBounds(still(a))];
    const poseFirst = [annelidBounds(still(b)), annelidBounds(b)].toReversed();
    assert.deepEqual(restFirst, poseFirst);
    assert.deepEqual(restFirst[0], restFirst[1]);
  });

  void test("a feeding leech swells as its crop fills, at one length, both suckers down", () => {
    const at = (feed: number) => draw({ asset: "medicinal_leech", feed });
    const parts = (f: Frame) =>
      new Set(f.marks.flatMap((m) => m.key.split("/")));
    const boxOf = (f: Frame, part: string) => {
      const bs = f.marks
        .filter((m) => m.key.split("/").includes(part))
        .map((m) => exactMarkBox(m));
      return {
        x0: Math.min(...bs.map((b) => b.x0)),
        x1: Math.max(...bs.map((b) => b.x1)),
        y0: Math.min(...bs.map((b) => b.y0)),
        y1: Math.max(...bs.map((b) => b.y1)),
      };
    };
    // What it drinks is added to its own volume, ten times over at most.
    const volume = (feed: number): number => {
      const b = buildOf("medicinal_leech", { feed });
      const { st } = solveBody(b);
      let v = 0;
      for (let i = 1; i < st.length; i++) {
        const [p, q] = [st[i - 1]!, st[i]!];
        v +=
          Math.hypot(...q.p.map((x, k) => x - p.p[k]!)) *
          ((p.rx * p.ry + q.rx * q.ry) / 2);
      }
      return v;
    };
    let last = 0;
    let filled = -1;
    const box = annelidBounds(buildOf("medicinal_leech", { feed: 0 }));
    for (const feed of [0, 0.25, 0.5, 0.75, 1]) {
      const f = at(feed);
      assert.deepEqual(errors(f), [], `${feed}`);
      for (const k of ["host", "wound", "saliva", "crop", "anteriorSucker"]) {
        assert.ok(parts(f).has(k), `${feed} ${k}`);
      }
      const v = volume(feed);
      assert.ok(v > last, `${feed}`);
      last = v;
      const b = buildOf("medicinal_leech", { feed });
      assert.equal(solveBody(b).length, LENGTH);
      // One box for the whole meal, holding each part of it.
      assert.deepEqual(annelidBounds(b), box);
      for (const m of f.marks) {
        const e = exactMarkBox(m);
        assert.ok(e.x1 - e.x0 <= box[2] - box[0] + 0.05, m.key);
      }
      const crop = f.marks.filter((m) => /crop\/blood/.test(m.key));
      assert.equal(crop.length > 0, feed > 0, `${feed}`);
      if (feed > 0) {
        const c = boxOf(f, "crop");
        const area = (c.x1 - c.x0) * (c.y1 - c.y0);
        assert.ok(area > filled, `${feed}`);
        filled = area;
      }
      // Both suckers on the skin.
      const skin = boxOf(f, "epidermis").y1;
      for (const k of ["anteriorSucker", "posteriorSucker"]) {
        const s = boxOf(f, k);
        assert.ok(s.y0 <= skin + 0.02 && s.y1 >= skin - 0.02, `${feed} ${k}`);
      }
    }
    const times = volume(1) / volume(0) - 1;
    assert.ok(times > 5 && times <= 10, `${times}`);

    const mouth = draw({ asset: "medicinal_leech", close: "mouth" });
    assert.deepEqual(errors(mouth), []);
    const jaws = new Set(
      mouth.marks.flatMap((m) => m.key.match(/jaws\/jaw\d/) ?? []),
    );
    assert.equal(jaws.size, 3);
    assert.ok(!parts(mouth).has("body"));

    for (const [props, prop, words] of [
      [{ form: "earthworm", feed: 0.5 }, "feed", /give "form": "leech"/],
      [{ form: "ragworm", close: "mouth" }, "close", /give "form": "leech"/],
      [{ form: "leech", feed: 0.5, loop: 0.4 }, "loop", /both suckers/],
      [{ form: "leech", feed: 0.5, raise: 1 }, "raise", /both suckers/],
      [
        { form: "leech", feed: 0.5, section: "across" },
        "section",
        /leave "section" out/,
      ],
      [
        { form: "leech", close: "mouth", view: "above" },
        "view",
        /leave "view" out/,
      ],
    ] as const) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });

  void test("an earthworm draws a leaf down its burrow, its tail held in it", () => {
    const at = (burrow: number, more: Record<string, unknown> = {}) =>
      draw({ asset: "common_earthworm", burrow, ...more });
    const boxOf = (f: Frame, part: string) => {
      const bs = marksOf(f, part).map((m) => exactMarkBox(m));
      return {
        x0: Math.min(...bs.map((b) => b.x0)),
        x1: Math.max(...bs.map((b) => b.x1)),
        y0: Math.min(...bs.map((b) => b.y0)),
        y1: Math.max(...bs.map((b) => b.y1)),
      };
    };
    const box = annelidBounds(buildOf("common_earthworm", { burrow: 0 }));
    let last = 0;
    for (const burrow of [0, 0.25, 0.5, 0.75, 1]) {
      const f = at(burrow);
      assert.deepEqual(errors(f), [], `${burrow}`);
      for (const k of ["soil", "burrow", "castings", "leaf", "body"]) {
        assert.ok(keys(f).has(k), `${burrow} ${k}`);
      }
      const b = buildOf("common_earthworm", { burrow });
      assert.equal(solveBody(b).length, LENGTH);
      // One box for the whole of it, holding every part.
      assert.deepEqual(annelidBounds(b), box);
      const all = boxOf(f, "soil");
      const ground = boxOf(f, "topsoil");
      const tail = boxOf(f, "pygidium");
      const head = boxOf(f, "prostomium");
      const stalk = boxOf(f, "stalk");
      for (const k of ["body", "leaf", "castings"]) {
        const p = boxOf(f, k);
        assert.ok(
          p.x0 >= all.x0 - 0.01 && p.x1 <= all.x1 + 0.01,
          `${burrow} ${k}`,
        );
      }
      // The tail always held down the burrow, deeper as the worm draws in.
      assert.ok(Math.abs(tail.x0 + tail.x1) < 0.01, `${burrow}`);
      assert.ok(tail.y1 < last && tail.y1 < -2, `${burrow}`);
      last = tail.y1;
      if (burrow === 0) {
        // Out over the ground, holding the leaf, which lies on it.
        assert.ok(head.x0 > 1 && head.y0 > ground.y1, JSON.stringify(head));
        assert.ok(stalk.x0 > head.x1 && stalk.y0 > ground.y1);
      }
      if (burrow === 1) {
        // Drawn in, the leaf after it, its stalk standing from the mouth.
        assert.ok(
          Math.abs(head.x0 + head.x1) < 0.05 && head.y1 < ground.y1 - 0.85,
        );
        assert.ok(
          stalk.y0 >= ground.y1 &&
            stalk.y1 - stalk.y0 > 3 * (stalk.x1 - stalk.x0),
        );
      }
    }
    // Each label's end on what it names: the castings in their heap, the
    // burrow in its empty part, on neither the worm nor the leaf.
    for (const facing of ["right", "left"]) {
      for (let i = 0; i <= 20; i++) {
        const f = at(i / 20, { facing });
        const { castings, burrow, leaf } = f.nodes.get("n")!.anchors;
        const says = `${facing} ${i / 20}`;
        assert.ok(onPart(f, "heap", castings!), `${says} castings`);
        assert.ok(onPart(f, "inside", burrow!), `${says} burrow`);
        assert.ok(!onPart(f, "body", burrow!), `${says} burrow on the worm`);
        assert.ok(!onPart(f, "leaf", burrow!), `${says} burrow on the leaf`);
        assert.ok(onPart(f, "blade", leaf!), `${says} leaf`);
      }
    }
    const left = boxOf(at(0, { facing: "left" }), "prostomium");
    assert.ok(left.x1 < -1, JSON.stringify(left));

    for (const [props, prop, words] of [
      [
        { asset: "red_wiggler", burrow: 0.5 },
        "burrow",
        /leaf litter, compost and manure/,
      ],
      [
        { form: "leech", burrow: 0.5 },
        "burrow",
        /lives in water and digs no burrow/,
      ],
      [{ form: "lugworm", burrow: 0 }, "burrow", /U-shaped burrow/],
      [
        { form: "earthworm", burrow: 0.5, crawl: 1 },
        "crawl",
        /leave "crawl" out/,
      ],
      [
        { form: "earthworm", burrow: 0.5, section: "along" },
        "section",
        /leave "section" out/,
      ],
      [
        { form: "earthworm", burrow: 0.5, view: "above" },
        "view",
        /leave "view" out/,
      ],
      [
        { form: "earthworm", burrow: 0.5, mood: "probing" },
        "mood",
        /leave "mood" out/,
      ],
      [{ form: "leech", lives: "litter" }, "lives", /lives in water/],
    ] as const) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
      assert.doesNotMatch(e, /\{\w+\}|undefined/, e);
    }
  });

  void test("every part a species lists is one the plan names", () => {
    const named = new Map(PLAN_PARTS.Annelid!.map(([k, n]) => [k, n]));
    for (const name of SPECIES) {
      const { parts } = JSON.parse(text(name)) as Asset;
      assert.ok(parts.length >= 8, `${name} ${parts.length}`);
      assert.ok(
        parts.every((p) => named.has(p.key)),
        name,
      );
    }
  });
});
