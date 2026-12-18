import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  DIVISION,
  cellAnchors,
  cellBounds,
  cellBuild,
  drawCell,
} from "../src/cell.ts";
import {
  OSMOSIS,
  diskShape,
  drawnIn,
  halfThick,
  measured,
} from "../src/cell-osmosis.ts";
import { distanceTo, inset, inside, rodOutline } from "../src/cell-geom.ts";
import { layoutOf, restLoop } from "../src/cell-layout.ts";
import { filling } from "../src/cell-motile.ts";
import { ENGULF_STEPS } from "../src/cell-engulf.ts";
import { RELEASE_STEPS, signalSteps } from "../src/cell-nerve.ts";
import {
  CELL_FORMS,
  HELD,
  HOLDINGS,
  MOST,
  mayHold,
} from "../src/cell-types.ts";
import type { Element } from "../src/draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { GO_CLASSES } from "../src/go-classes.ts";
import { asInk } from "../src/lint.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { ON_EDGE, ROUND, hidesAt, inked } from "../src/outline.ts";
import { markLines } from "../src/region.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, formOf, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";
import { drawingDigest } from "./drawing-digest.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const CELLS = [
  "animal_cell",
  "plant_cell",
  "e_coli",
  "budding_yeast",
  "paramecium",
  "amoeba",
  "euglena_gracilis",
  "neuron",
  "synapse",
  "red_blood_cell",
  "neutrophil",
  "lymphocyte",
];

/** What the library draws of the body's cells by other forms than Cell. */
const OTHERS = ["muscle_fiber", "sarcomere", "intestinal_epithelium"];

const PINS: AssetTable = Object.fromEntries(
  [...CELLS, ...OTHERS, "red_fox"].map((n) => [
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

function draw(nodes: Scene["nodes"]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
    { assets: PINS },
  );
}

async function settled(nodes: Scene["nodes"]): Promise<Frame> {
  await draw(nodes).pending;
  return draw(nodes);
}

const drawn = (props: Record<string, unknown>): Promise<Frame> =>
  settled([{ id: "n", use: "Cell", props }]);

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const refusal = async (props: Record<string, unknown>): Promise<string> =>
  errors(await drawn(props)).join(" ");

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

/** Every key a tree draws. */
const keysOf = (tree: readonly Element[]): Set<string> => drawnKeys(tree);

const asset = (name: string): Asset<SpeciesBody> =>
  JSON.parse(text(name)) as Asset<SpeciesBody>;

const labelErrors = async (
  props: Record<string, unknown>,
  part: string,
): Promise<string> =>
  errors(
    await settled([
      { id: "n", use: "Cell", props },
      {
        id: "c",
        use: "Callouts",
        props: { labels: [{ to: `n.${part}`, text: part }] },
      },
    ]),
  ).join(" ");

void suite("cell", () => {
  void test("each cell is a cell asset that keeps the contract, its body all build", () => {
    for (const name of CELLS) {
      const s = asset(name);
      assert.equal(s.kind, "cell", name);
      assert.deepEqual(formOf(s), { use: "Cell", prop: "asset" });
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), text(name));
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Cell!.includes(key), `${name} ${key}`);
      }
    }
    // A cell filed as a species is refused, in words.
    assert.deepEqual(
      speciesProblems(
        { ...asset("amoeba"), kind: "species" },
        STANDARD_COMPONENTS,
      ),
      ['a cell is family "rig", kind "cell"'],
    );
  });

  void test("every cell is drawn without an error, and its parts carry the Gene Ontology's terms", async () => {
    for (const name of CELLS) {
      const f = await drawn({ asset: name });
      assert.deepEqual(errors(f), [], name);
      for (const p of asset(name).parts) {
        for (const id of p.terms?.["go"] ?? []) {
          assert.match(id, /^GO:\d{7}$/, p.key);
        }
      }
      const organelles = asset(name).parts.filter((p) =>
        (p.terms?.["go"] ?? []).some((id) => GO_CLASSES[id] !== undefined),
      );
      // A red blood cell has lost all of its own but the net that holds
      // its shape.
      if (name === "red_blood_cell") {
        assert.deepEqual(
          organelles.map((p) => p.key),
          ["cytoskeleton"],
        );
      } else {
        assert.ok(organelles.length >= 2, name);
      }
    }
    // One part's term follows the matter it is made of.
    const go = (name: string, key: string): string | undefined =>
      asset(name).parts.find((p) => p.key === key)?.terms?.["go"]?.[0];
    assert.equal(go("plant_cell", "wall"), "GO:0009505");
    assert.equal(go("e_coli", "wall"), "GO:0009274");
    assert.equal(go("budding_yeast", "wall"), "GO:0009277");
    assert.equal(go("plant_cell", "vacuole"), "GO:0042807");
    assert.equal(go("budding_yeast", "vacuole"), "GO:0000324");
  });

  void test("what tells the kinds apart is drawn", async () => {
    const has = async (form: string, at = {}): Promise<Set<string>> =>
      keys(await drawn({ form, ...at }));
    const round = await has("round");
    const walled = await has("walled");
    const rod = await has("rod");
    for (const k of ["centrioles", "lysosomes"]) {
      assert.ok(round.has(k) && !walled.has(k), k);
    }
    for (const k of ["wall", "chloroplasts", "vacuole", "plasmodesmata"]) {
      assert.ok(walled.has(k) && !round.has(k), k);
    }
    // A bacterium has no organelle with a membrane.
    for (const k of ["nucleus", "mitochondria", "golgi", "roughER"]) {
      assert.ok(round.has(k) && walled.has(k) && !rod.has(k), k);
    }
    for (const k of ["nucleoid", "capsule", "outerMembrane", "flagella"]) {
      assert.ok(rod.has(k) && !round.has(k), k);
    }
  });

  void test("each count of an organelle draws that many, clear of each other and inside the cell", () => {
    for (const form of ["round", "walled", "budding"] as const) {
      for (const seed of [1, 2, 3]) {
        const b = cellBuild({ form, seed });
        const L = layoutOf(b);
        const loop = restLoop(b);
        for (const k of [
          "mitochondria",
          "chloroplasts",
          "lysosomes",
          "peroxisomes",
          "vesicles",
        ] as const) {
          assert.equal(L[k].length, b.has[k], `${form} ${seed} ${k}`);
        }
        const round = [
          ...L.lysosomes,
          ...L.peroxisomes,
          ...L.vesicles,
          ...L.droplets,
        ];
        round.forEach((p, i) => {
          assert.ok(inside(loop, p.at), `${form} ${seed}`);
          assert.ok(distanceTo(loop, p.at) > p.size / 2);
          for (const q of round.slice(i + 1)) {
            const d = Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]);
            assert.ok(d > (p.size + q.size) / 2, `${form} ${seed}`);
          }
        });
      }
    }
    // More than fit at their size are drawn smaller, never fewer.
    const many = cellBuild({
      organelles: { mitochondria: MOST.mitochondria },
    });
    const few = cellBuild({ organelles: { mitochondria: 2 } });
    assert.equal(layoutOf(many).mitochondria.length, MOST.mitochondria);
    assert.ok(
      layoutOf(many).mitochondria[0]!.size <
        layoutOf(few).mitochondria[0]!.size,
    );
  });

  void test("a walled cell's vacuole fills it, the rest pressed round it against the wall", () => {
    const area = (l: readonly (readonly [number, number])[]): number =>
      Math.abs(
        l.reduce((n, p, i) => {
          const q = l[(i + 1) % l.length]!;
          return n + p[0] * q[1] - q[0] * p[1];
        }, 0) / 2,
      );
    for (const seed of [1, 2, 3]) {
      const b = cellBuild({ form: "walled", seed });
      const L = layoutOf(b);
      const within = inset(restLoop(b), b.envelope.wall * 2);
      const share = area(L.vacuole!) / area(within);
      // About half, as the guide says.
      assert.ok(share > 0.45, `${seed}: ${share}`);
      for (const k of [
        "chloroplasts",
        "mitochondria",
        "peroxisomes",
        "vesicles",
        "golgi",
      ] as const) {
        for (const p of L[k]) {
          assert.ok(!inside(L.vacuole!, p.at), `${seed} ${k}`);
          assert.ok(distanceTo(within, p.at) < 0.3, `${seed} ${k}`);
        }
      }
      assert.ok(!inside(L.vacuole!, L.nucleus.at), `${seed}`);
      assert.ok(L.smoothER.length > 6, `${seed}: its smooth ER is a net`);
    }
  });

  void test("the rough ER opens into the nuclear envelope, and the smooth into the rough", () => {
    for (const form of ["round", "walled"] as const) {
      const L = layoutOf(cellBuild({ form }));
      const [first] = L.roughER[0]!;
      const d = Math.hypot(
        first![0] - L.nucleus.at[0],
        first![1] - L.nucleus.at[1],
      );
      assert.ok(Math.abs(d - (L.nucleus.r - 0.021)) < 1e-6, `${d}`);
      const join = L.smoothER.at(-1)![0]!;
      assert.ok(L.roughER[0]!.some((p) => p === join));
    }
  });

  void test("mitosis: each rest shows its phase, and the parts are named only while drawn", async () => {
    const at = async (divide: number): Promise<Set<string>> =>
      keys(await drawn({ divide }));
    const [inter, pro, , meta, ana, telo, two] = await Promise.all(
      [0, 1, 2, 3, 4, 5, 6].map(at),
    );
    assert.ok(inter!.has("nucleolus") && !inter!.has("chromosomes"));
    assert.ok(pro!.has("chromosomes") && pro!.has("nuclearEnvelope"));
    assert.ok(!pro!.has("nucleolus"), "the nucleolus gone in prophase");
    for (const k of [meta!, ana!]) {
      assert.ok(k.has("spindle") && k.has("kinetochores"));
      assert.ok(!k.has("nuclearEnvelope") && !k.has("golgi"));
    }
    assert.ok(telo!.has("nuclearEnvelope") && telo!.has("contractileRing"));
    assert.ok(two!.has("golgi") && !two!.has("spindle"));
    assert.equal(DIVISION.round!.steps.length, 7);

    const b = cellBuild({ divide: 6 });
    const { left, right } = cellAnchors(b);
    assert.ok(Math.abs(left![0] + right![0]) < 1e-9);
    // Two cells clear of each other, together the mother's volume.
    const box = cellBounds(b);
    assert.ok(box[2] - box[0] > 3.1 && box[2] - box[0] < 3.4);
  });

  void test("a division moves without a jump, the box with it", () => {
    for (const [form, last] of [
      ["round", 6],
      ["rod", 4],
      ["budding", 4],
    ] as const) {
      let was = cellBounds(cellBuild({ form, divide: 0 }));
      for (let d = 0.02; d <= last + 1e-9; d += 0.02) {
        const now = cellBounds(cellBuild({ form, divide: Math.min(last, d) }));
        now.forEach((v, i) => {
          assert.ok(
            Math.abs(v - was[i]!) < 0.09,
            `${form} at ${d.toFixed(2)}: ${was[i]} to ${v}`,
          );
        });
        was = now;
      }
    }
  });

  void test("a cycle comes back to where it began, and the box holds still through it", () => {
    const digest = (props: Record<string, unknown>): string =>
      drawingDigest(drawCell(cellBuild(props)));
    const cycles: [string, string][] = [
      ["amoeboid", "crawl"],
      ["amoeboid", "pump"],
      ["ciliate", "swim"],
      ["ciliate", "pump"],
      ["ciliate", "feed"],
      ["neuron", "signal"],
      ["synapse", "release"],
      ["amoeboid", "engulf"],
    ];
    const rounds: Readonly<Record<string, number>> = {
      signal: signalSteps(HELD.neuron.myelin).length,
      release: RELEASE_STEPS.length,
      engulf: ENGULF_STEPS.length,
    };
    for (const [form, k] of cycles) {
      const round = 2 * (rounds[k] ?? 1);
      assert.equal(
        digest({ form, [k]: round }),
        digest({ form }),
        `${form} ${k}`,
      );
      assert.notEqual(digest({ form, [k]: 0.4 }), digest({ form }));
      const still = cellBounds(cellBuild({ form }));
      // An amoeba's grows to hold its prey, below.
      if (k !== "crawl" && k !== "engulf") {
        assert.deepEqual(cellBounds(cellBuild({ form, [k]: 0.4 })), still);
      }
    }
    // It fills slowly and empties at once.
    assert.ok(filling(0.4) < filling(0.6) && filling(0.6) < filling(0.82));
    assert.ok(filling(0.95) < 0.3);
  });

  void test("a part not drawn says why, and when it is", async () => {
    assert.match(
      await labelErrors({ asset: "animal_cell" }, "chromosomes"),
      /"n\.chromosomes" is not drawn now: this cell draws it from "divide" 0\.5 to 5\.5 \(interphase\), and "divide" is 0 here/,
    );
    assert.match(
      await labelErrors({ asset: "animal_cell" }, "lipidDroplets"),
      /drawn with none: give "organelles": \{"lipidDroplets": 1\}/,
    );
    assert.match(
      await labelErrors({ asset: "e_coli" }, "nucleus"),
      /a rod-shaped bacterium has no part drawn as a nucleus/,
    );
    assert.equal(
      await labelErrors({ asset: "animal_cell", divide: 3 }, "spindle"),
      "",
    );
    assert.match(
      await labelErrors({ asset: "neuron" }, "signal"),
      /this cell draws it from "signal" 0\.5 to 6\.5 \(at rest\), and "signal" is 0 here/,
    );
    assert.match(
      await labelErrors({ asset: "synapse" }, "sodium"),
      /this cell draws it from "release" 2\.5 to 3\.5/,
    );
    assert.match(
      await labelErrors({ asset: "plant_cell" }, "gap"),
      /this cell draws it from "osmosis" -2 to -0\.5 \(in salt water, drawn in from its wall\), and "osmosis" is 0 here/,
    );
    assert.match(
      await labelErrors({ asset: "red_blood_cell" }, "spikes"),
      /this cell draws it from "osmosis" -1 to -0\.5/,
    );
  });

  void test("a neuron's signal stops at each node in turn, however many sheaths it has", () => {
    for (const myelin of [0, 1, 3, 5, 7]) {
      const steps = signalSteps(myelin);
      // Its start, the nodes between its sheaths, its terminals.
      assert.equal(steps.length, 3 + Math.max(0, myelin - 1), `${myelin}`);
      const at = (signal: number): Record<string, readonly number[]> =>
        cellAnchors(
          cellBuild({ form: "neuron", organelles: { myelin }, signal }),
        );
      const a = at(0);
      const nodes = Object.keys(a).filter((k) => /^node\d$/.test(k));
      assert.equal(nodes.length, Math.max(0, myelin - 1));
      nodes.forEach((k, i) => {
        assert.deepEqual(at(i + 2)["signal"], a[k], `${myelin} ${k}`);
        const was = i === 0 ? a["start"]! : a[`node${i}`]!;
        assert.ok(a[k]![0]! > was[0]!, `${k} is on along the axon`);
      });
      assert.deepEqual(at(steps.length - 1)["signal"], a["end"]);
    }
  });

  void test("under a sheath only the current runs, and a bare axon's membrane fires all along", () => {
    const lit = (myelin: number, signal: number): number => {
      const tree = drawCell(
        cellBuild({ form: "neuron", organelles: { myelin }, signal }),
      );
      const root = tree[0]!;
      assert.ok(root.kind === "group");
      const s = root.children.find((e) => e.key === "signal");
      assert.ok(s?.kind === "group", `${myelin} ${signal}`);
      // The membrane's light is the widest of its strokes that is no glow.
      return Math.max(
        ...s.children.map((e) =>
          e.kind === "path" && e.spill !== true ? (e.width ?? 0) : 0,
        ),
      );
    };
    // At a node the membrane, past it the current within the axon.
    assert.ok(lit(5, 3) > 0.04);
    assert.ok(lit(5, 3.97) > 0.04);
    assert.ok(lit(0, 1.5) > 0.04);
    assert.ok(lit(5, 0.2) < 0.03, "the dendrites' current");
  });

  void test("a synapse hands its signal on in order, and keeps its vesicles", async () => {
    const at = async (release: number): Promise<Set<string>> =>
      keys(await drawn({ form: "synapse", release }));
    const [rest, calls, empties, opens] = await Promise.all(
      [0, 1, 2, 3].map(at),
    );
    for (const k of ["calcium", "sodium", "signal"]) {
      assert.ok(!rest!.has(k), k);
    }
    assert.ok(calls!.has("calcium") && calls!.has("signal"));
    assert.ok(!calls!.has("sodium"));
    assert.ok(empties!.has("calcium") && !empties!.has("signal"));
    assert.ok(opens!.has("sodium") && opens!.has("signal"));
    assert.ok(!opens!.has("calcium"));
  });

  void test("an amoeboid cell takes its prey in by the same steps, whatever it is", () => {
    for (const given of [
      { form: "amoeboid" },
      { ...asset("neutrophil").body.build },
    ]) {
      const at = (engulf: number): Set<string> =>
        keysOf(drawCell(cellBuild({ ...given, engulf })));
      assert.ok(!at(0).has("prey"));
      assert.ok(at(1).has("prey") && !at(1).has("phagocyticCup"));
      assert.ok(at(2).has("phagocyticCup") && !at(2).has("phagosome"));
      for (const e of [3, 4]) {
        assert.ok(at(e).has("phagosome") && !at(e).has("phagocyticCup"));
      }
      // Nothing jumps: not the frame it needs, nor what it has within.
      let was = cellBounds(cellBuild(given));
      for (let e = 0.02; e <= 5 + 1e-9; e += 0.02) {
        const now = cellBounds(cellBuild({ ...given, engulf: e }));
        now.forEach((v, i) =>
          assert.ok(
            Math.abs(v - was[i]!) < 0.09,
            `${given.form} at ${e.toFixed(2)}: ${was[i]} to ${v}`,
          ),
        );
        was = now;
      }
    }
  });

  void test("a cell that takes its prey in stays where it was placed", async () => {
    for (const [asset, facing] of [
      ["neutrophil", "right"],
      ["amoeba", "left"],
    ] as const) {
      const at = (engulf: number): Scene["nodes"] => [
        {
          id: "n",
          use: "Cell",
          props: { asset, engulf, facing },
          place: [{ center: [0, 0] }, { scale: 3 }],
        },
      ];
      await settled(at(0));
      const nucleus = (engulf: number): number[] =>
        draw(at(engulf))
          .marks.filter((m) => m.key.split("/").includes("nucleus"))
          .flatMap(markLines)
          .flatMap((l) => Array.from(l));
      const was = nucleus(0);
      assert.ok(was.length > 20, asset);
      for (let i = 1; i <= ENGULF_STEPS.length * 2; i++) {
        const now = nucleus(i / 2);
        assert.equal(now.length, was.length);
        const off = Math.max(...now.map((v, k) => Math.abs(v - was[k]!)));
        assert.ok(off < 1e-6, `${asset} at ${i / 2}: moved by ${off}`);
      }
    }
  });

  void test("the blood's cells are told apart by their nuclei, and stand at one scale by their sizes", async () => {
    const size = (name: string): number =>
      cellBuild(asset(name).body.build).size;
    assert.ok(size("red_blood_cell") < size("lymphocyte"));
    assert.ok(size("lymphocyte") < size("neutrophil"));
    const has = (name: string): Set<string> =>
      keysOf(drawCell(cellBuild(asset(name).body.build)));
    assert.ok(!has("red_blood_cell").has("nucleus"));
    assert.ok(!has("lymphocyte").has("nuclearLobes"));
    for (const lobes of [1, 2, 3, 4, 5]) {
      const f = await drawn({
        asset: "neutrophil",
        organelles: { nuclearLobes: lobes },
      });
      const all = f.marks.filter((m) => m.key.includes("/nuclearLobes/"));
      assert.equal(markLines(all.at(-1)!).length, lobes);
    }
    // To scale in its section: the cited middle over the cited rim.
    const b = cellBuild({ form: "disk" });
    assert.ok(Math.abs(b.width - 2.4 / 7.5) < 1e-9);
    assert.ok(halfThick(0, b.width) / b.width > 0.8 / 2.5);
    assert.ok(halfThick(0, b.width) / b.width < 1 / 2);
  });

  void test("a red blood cell is cut open, or whole with only its outside to name", async () => {
    const cut = keys(await drawn({ form: "disk" }));
    const whole = keys(await drawn({ form: "disk", whole: true }));
    for (const k of ["cytoplasm", "hemoglobin", "cytoskeleton"]) {
      assert.ok(cut.has(k) && !whole.has(k), k);
    }
    assert.ok(whole.has("dimple") && whole.has("membrane"));
    assert.match(
      await labelErrors({ asset: "red_blood_cell", whole: true }, "hemoglobin"),
      /it is inside, and this cell is drawn "whole"/,
    );
  });

  void test("a red blood cell swells with the membrane it has, then bursts; in salt water it shrinks", async () => {
    const { width } = cellBuild({ form: "disk" });
    const of = (o: number) => {
      const { R, half } = diskShape(o, width);
      const m = measured((r) => half(r) / R);
      return { R, area: m.area * R * R, volume: m.volume * R * R * R };
    };
    const rest = of(0);
    assert.equal(rest.R, 1);
    let was = rest;
    for (const o of [0.2, 0.4, 0.6, 0.8, 1]) {
      const now = of(o);
      assert.ok(Math.abs(now.area / rest.area - 1) < 1e-6, `area at ${o}`);
      assert.ok(now.volume > was.volume && now.R < was.R, `at ${o}`);
      was = now;
    }
    // A ball, narrower than the disk, with about half as much again in it.
    assert.ok(
      was.volume / rest.volume > 1.45 && was.volume / rest.volume < 1.7,
    );
    assert.ok(Math.abs(of(-1).volume / rest.volume - 0.6) < 1e-6);

    /** Its molecules of hemoglobin: each a dot, in the cell or let out of it. */
    const dotted = async (osmosis: number, whole = false) => {
      const f = await drawn({ form: "disk", osmosis, whole });
      return f.marks
        .filter((m) => m.key.includes("/hemoglobin/"))
        .flatMap((m) => markLines(m)).length;
    };
    const all = await dotted(0);
    assert.ok(all >= 100);
    for (const o of [-1, -0.5, 0.5, 1, 1.5, 2]) {
      assert.equal(await dotted(o), all, `at ${o}`);
    }
    assert.equal(await dotted(1, true), 0);
    assert.ok((await dotted(2, true)) > all / 2);
  });

  void test("a plant cell draws in from its wall, all it holds within its membrane, the wall as it was", async () => {
    const b = cellBuild({ form: "walled" });
    const wall = inset(restLoop(b), b.envelope.wall * 2);
    const still = cellBounds(b);
    const area = (loop: readonly (readonly [number, number])[]): number =>
      Math.abs(
        loop.reduce((sum, [x, y], i) => {
          const [u, v] = loop[(i + 1) % loop.length]!;
          return sum + (x * v - u * y) / 2;
        }, 0),
      );
    let was = area(wall);
    let sap = area(layoutOf(b).vacuole!);
    for (const o of [-0.5, -1, -1.5, -2]) {
      const { loop, layout: L } = drawnIn(o, wall, b.width, layoutOf(b));
      assert.ok(
        loop.every((p) => inside(wall, p) || distanceTo(wall, p) < 0.01),
      );
      assert.ok(area(loop) < was, `its membrane at ${o}`);
      assert.ok(area(L.vacuole!) < sap, `its vacuole at ${o}`);
      [was, sap] = [area(loop), area(L.vacuole!)];
      for (const p of [
        L.nucleus.at,
        ...L.vacuole!,
        ...[...L.roughER, ...L.smoothER].flat(),
        ...[L.chloroplasts, L.mitochondria, L.golgi, L.peroxisomes, L.vesicles]
          .flat()
          .map((x) => x.at),
      ]) {
        assert.ok(inside(loop, p), `outside its membrane at ${o}`);
      }
      assert.deepEqual(
        cellBounds(cellBuild({ form: "walled", osmosis: o })),
        still,
      );
    }
    const at = async (osmosis: number) =>
      keys(await drawn({ form: "walled", osmosis }));
    const [full, shrunk] = [await at(0), await at(-2)];
    for (const k of ["gap", "threads"]) {
      assert.ok(!full.has(k) && shrunk.has(k), k);
    }
  });

  void test("water lost and taken in moves without a jump, either way through the normal cell", () => {
    for (const form of ["disk", "walled"] as const) {
      const { from, steps } = OSMOSIS[form]!;
      const to = from + steps.length - 1;
      let was = cellBounds(cellBuild({ form, osmosis: from }));
      for (let i = 1; i <= 40; i++) {
        const osmosis = from + ((to - from) * i) / 40;
        const now = cellBounds(cellBuild({ form, osmosis }));
        assert.ok(
          now.every((v, k) => Math.abs(v - was[k]!) < 0.12),
          `${form} at ${osmosis}`,
        );
        was = now;
      }
    }
  });

  void test("a synapse's cleft is drawn to its vesicles' scale", () => {
    const b = cellBuild({ form: "synapse" });
    const { cleft } = cellAnchors(b);
    // 20 to 40 nanometers, to vesicles of 39.5.
    const share = (-2 * cleft![1]) / (2 * b.sizes.vesicles);
    assert.ok(share > 20 / 39.5 && share < 40 / 39.5, `${share}`);
  });

  void test("what is not its form's is refused in words naming the prop", async () => {
    assert.match(
      await refusal({ form: "rod", organelles: { mitochondria: 3 } }),
      /holds no mitochondria: they are drawn in "form": "round", "walled", "budding"/,
    );
    assert.match(
      await refusal({ asset: "plant_cell", divide: 2 }),
      /"divide".*a cell plate across its middle, which is not drawn/,
    );
    assert.match(
      await refusal({ asset: "animal_cell", divide: 7 }),
      /"divide" runs from 0 to 6 through mitosis \(0 interphase, 1 prophase/,
    );
    assert.match(
      await refusal({ asset: "plant_cell", osmosis: 1 }),
      /"osmosis" runs from -2 to 0 in .* not 1; in fresh water its wall holds it/,
    );
    assert.match(
      await refusal({ asset: "red_blood_cell", osmosis: -2 }),
      /"osmosis" runs from -1 to 2 in .*\(-1 in salt water, shrunk and spiky, 0 as it is in blood, 1 in fresh water/,
    );
    assert.match(
      await refusal({ asset: "animal_cell", osmosis: 1 }),
      /"osmosis" .* is not drawn: give "form": "disk" or "walled"/,
    );
    assert.match(
      await refusal({ asset: "animal_cell", crawl: 1 }),
      /"crawl" moves an amoeboid cell/,
    );
    assert.match(await refusal({ asset: "amoeba", swim: 1 }), /"swim" beats/);
    assert.match(await refusal({ asset: "e_coli", pump: 1 }), /"pump"/);
    assert.match(await refusal({ asset: "amoeba", feed: 1 }), /"feed"/);
    assert.match(
      await refusal({ asset: "animal_cell", signal: 1 }),
      /"signal" runs along a neuron's axon, and a round cell has none/,
    );
    assert.match(
      await refusal({ asset: "neuron", release: 1 }),
      /its synapse up close is "form": "synapse"/,
    );
    assert.match(
      await refusal({ asset: "synapse", signal: 1 }),
      /a synapse hands its signal on by "release"/,
    );
    assert.match(
      await refusal({ asset: "neuron", divide: 1 }),
      /"divide".*a neuron's division is not drawn/,
    );
    for (const form of ["round", "ciliate", "disk"]) {
      assert.match(await refusal({ form, engulf: 1 }), /"engulf"/, form);
      assert.match(await refusal({ form, prey: "ciliate" }), /"prey"/, form);
    }
    assert.match(
      await refusal({ asset: "neutrophil", prey: "ciliate", engulf: 1 }),
      /a ciliate 50 micrometers long is too large for a cell of 13/,
    );
    assert.match(
      await refusal({ asset: "lymphocyte", whole: true }),
      /"whole" draws a disk-shaped blood cell uncut/,
    );
    assert.match(
      await refusal({ asset: "muscle_fiber" }),
      /"muscle_fiber" is drawn by MuscleFiber, not Cell/,
    );
    assert.match(await refusal({ wall: 0.03 }), /has no cell wall/);
    assert.match(await refusal({ capsule: 0.03 }), /"capsule" is a layer/);
    assert.match(
      await refusal({ organelles: { mitochondria: 99 } }),
      /"mitochondria" counts up to 16, not 99/,
    );
    // A name no cell has, and an asset that is not one.
    assert.match(
      await refusal({ asset: "animal_cel" }),
      /Cell has no cell "animal_cel" \(did you mean "animal_cell"\?\)/,
    );
    assert.match(
      await refusal({ asset: "red_fox" }),
      /"red_fox" is drawn by Quadruped, not Cell/,
    );
  });

  void test("every form holds what it says it may, up to the most", async () => {
    for (const form of CELL_FORMS) {
      for (const k of HOLDINGS) {
        assert.ok(HELD[form][k] <= MOST[k], `${form} ${k}`);
        if (mayHold(form, k)) {
          for (const n of [0, MOST[k]]) {
            assert.deepEqual(
              errors(await drawn({ form, organelles: { [k]: n } })),
              [],
              `${form} ${k} ${n}`,
            );
          }
        }
      }
    }
  });

  void test("every layer of a rod pinched in two parts with it", () => {
    for (const deep of [-0.06, 0, 0.05]) {
      const loops = rodOutline(2, 0.42, 1, 0.24, deep);
      assert.equal(loops.length, 2, `a layer ${deep} in`);
      const near = Math.min(...loops.flat().map(([x]) => Math.abs(x)));
      assert.ok(Math.abs(near - (0.12 + deep)) < 1e-9, `${deep}: ${near}`);
    }
    // Its neck closes as the gap opens, never all at once.
    const neck = (gap: number): number =>
      Math.max(
        0,
        ...rodOutline(2, 0.42, 1, gap, -0.06)
          .filter((_, __, all) => all.length === 1)
          .flat()
          .filter(([x]) => Math.abs(x) < 1e-9)
          .map(([, y]) => y),
      );
    const necks = [0, 0.03, 0.06, 0.09, 0.12].map(neck);
    assert.ok(
      necks.every((n, i) => i === 0 || n < necks[i - 1]!),
      necks.join(" "),
    );
    assert.equal(necks.at(-1), 0);
  });

  void test("facing left mirrors it", () => {
    const r = cellBounds(cellBuild({ form: "ciliate" }));
    const l = cellBounds(cellBuild({ form: "ciliate", facing: "left" }));
    assert.ok(Math.abs(r[0] + l[2]) < 1e-9 && Math.abs(r[2] + l[0]) < 1e-9);
  });

  void test("every label ends on its own part where it shows, at rest and at each step of a division or a signal", async () => {
    const ends = async (
      name: string,
      prop: "divide" | "signal" | "release" | "engulf" | "osmosis" | "contract",
      step: number | undefined,
    ): Promise<void> => {
      const cell = {
        id: "n",
        use: asset(name).body.plan,
        props: {
          asset: name,
          ...(step === undefined ? {} : { [prop]: step }),
        },
        place: [{ center: [0, 0] as [number, number] }, { width: 6 }],
      };
      const drawnNow = keys(await settled([cell]));
      const parts = asset(name)
        .parts.map((p) => p.key)
        .filter((k) => drawnNow.has(k));
      const f = await settled([
        cell,
        {
          id: "labels",
          use: "Callouts",
          props: { labels: parts.map((k) => ({ to: `n.${k}`, text: k })) },
        },
      ]);
      const marks = f.marks.filter((m) => m.node === "n");
      const inks = marks.map((m) => asInk(m, markBox(m)));
      const leaders = f.marks.filter(
        (m) => m.node === "labels" && m.key.endsWith("/leader"),
      );
      assert.equal(leaders.length, parts.length, name);
      for (const leader of leaders) {
        const key = leader.key.split("/")[1]!;
        const own = (i: number): boolean =>
          marks[i]!.key.split("/").includes(key);
        // The last mark that puts its ink at a point: of the part, with
        // what is inside it, or one that hides it, a fine line too.
        const topAt = (x: number, y: number): number =>
          inks.findLastIndex((m, i) =>
            own(i) ? inked(m, x, y) : hidesAt(m, x, y),
          );
        const [line] = markLines(leader);
        const [x, y] = [line![0]!, line![1]!];
        // On its edge is on it, to an eighth of the leader's width.
        const e = leader.width * ON_EDGE;
        const tops = [
          topAt(x, y),
          ...ROUND.map(([dx, dy]) => topAt(x + e * dx, y + e * dy)),
        ];
        assert.ok(
          tops.some((i) => i >= 0 && own(i)),
          `${name} at "${prop}" ${step ?? "rest"}: the label of "${key}" ends on ${marks[tops[0]!]?.key ?? "nothing"}`,
        );
      }
    };
    for (const name of OTHERS) {
      await ends(name, "contract", undefined);
    }
    // A form divides as its first cell here does.
    const divided = new Set<string>();
    for (const name of CELLS) {
      const { form } = cellBuild(asset(name).body.build);
      const way = divided.has(form) ? undefined : DIVISION[form];
      divided.add(form);
      const steps = way === undefined ? [undefined] : way.steps.keys();
      for (const d of steps) {
        await ends(name, "divide", d);
      }
    }
    for (const osmosis of [-1, 1, 2]) {
      await ends("red_blood_cell", "osmosis", osmosis);
    }
    for (const osmosis of [-2, -1]) {
      await ends("plant_cell", "osmosis", osmosis);
    }
    for (const signal of [1, 3, 6]) {
      await ends("neuron", "signal", signal);
    }
    for (const release of [1, 2, 3]) {
      await ends("synapse", "release", release);
    }
    for (const name of ["amoeba", "neutrophil"]) {
      for (const engulf of [1, 2, 3, 4]) {
        await ends(name, "engulf", engulf);
      }
    }
    for (const name of ["muscle_fiber", "sarcomere"]) {
      for (const contract of [0.3, 1, 2]) {
        await ends(name, "contract", contract);
      }
    }
  });
});
