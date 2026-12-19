/**
 * Tick (tick.ts): that a hard tick has its scutum, its capitulum of palps,
 * chelicerae and barbed hypostome, its eight legs and Haller's organ; that
 * it swells as it feeds round a scutum that does not; that it quests on a
 * blade of grass with its first legs held out; that in the skin its
 * hypostome is in it, and tweezers closing at the skin pull it straight
 * out, as its sources describe it; and what is refused.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import type { Asset } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { drawTick, tickBounds, tickBuild } from "../src/tick.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
const D = {
  ...(JSON.parse(text("deer_tick")) as Asset<SpeciesBody>).body.build,
};

const draw = (props: Record<string, unknown>, labels: string[] = []): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "k", use: "Tick", props: { ...D, ...props } },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `k.${l}`, text: l })),
                },
              },
            ]),
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const boxOf = (marks: readonly Mark[]): number[] => {
  const all = marks.map((m) => exactMarkBox(m));
  return [
    Math.min(...all.map((b) => b.x0)),
    Math.min(...all.map((b) => b.y0)),
    Math.max(...all.map((b) => b.x1)),
    Math.max(...all.map((b) => b.y1)),
  ];
};

/** The box of a part's marks. */
const partBox = (f: Frame, key: string): number[] =>
  boxOf(f.marks.filter((m) => m.key.split("/").includes(key)));

const anchor = (f: Frame, name: string): readonly [number, number] =>
  f.nodes.get("k")!.anchors[name]!;

void test("the deer tick is an asset that keeps the contract, its body all build", () => {
  const t = text("deer_tick");
  const s = JSON.parse(t) as Asset<SpeciesBody>;
  assert.equal(s.body.plan, "Tick");
  assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), []);
  assert.equal(encodeAsset(s), t);
  for (const key of Object.keys(s.body.build)) {
    assert.ok(BUILD_PROPS.Tick!.includes(key), key);
  }
  const [taxon] = s.terms?.ncbitaxon ?? [];
  assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined);
});

void test("from above it has its scutum, mouthparts, legs and Haller's organ", () => {
  const keys = drawnKeys(drawTick(tickBuild(D)).els);
  for (const k of [
    "body",
    "scutum",
    "capitulum",
    "palps",
    "chelicerae",
    "hypostome",
    "legs",
    "hallersOrgan",
  ]) {
    assert.ok(keys.has(k), k);
  }
  const f = draw({});
  // The capitulum stands out ahead of the body, the hypostome its point.
  assert.ok(partBox(f, "hypostome")[2]! > partBox(f, "body")[2]! + 0.2);
  // Haller's organ is at the tip of a first leg.
  const [hx, hy] = anchor(f, "hallersOrgan");
  const [lx, ly] = anchor(f, "leg1");
  assert.ok(Math.hypot(hx - lx, hy - ly) < 0.02);
});

void test("full of blood its body grows about as many times as its species says, round a scutum and legs that do not", () => {
  const unfed = draw({});
  const full = draw({ engorge: 1 });
  const long = (f: Frame): number => {
    const b = partBox(f, "body");
    return b[2]! - b[0]!;
  };
  const ratio = long(full) / long(unfed);
  assert.ok(Math.abs(ratio - (D["engorged"] as number)) < 0.15, `${ratio}`);
  assert.deepEqual(partBox(full, "scutum"), partBox(unfed, "scutum"));
  assert.deepEqual(partBox(full, "hypostome"), partBox(unfed, "hypostome"));
  // It swells steadily.
  let was = long(unfed);
  for (const e of [0.25, 0.5, 0.75, 1]) {
    const now = long(draw({ engorge: e }));
    assert.ok(now > was, `${e}`);
    was = now;
  }
});

void test("full, it goes gray, as a deer tick female may", () => {
  const spread = (f: Frame): number => {
    const m = f.marks.find((m) => m.key.split("/").includes("body"))!;
    const [r, g, b] = m.fill!;
    return Math.max(r, g, b) - Math.min(r, g, b);
  };
  assert.ok(spread(draw({})) > 0.3);
  assert.ok(spread(draw({ engorge: 1 })) < 0.05);
});

void test("questing, it holds a blade of grass and holds its first legs out above it", () => {
  const f = draw({ view: "side", mood: "questing" });
  assert.equal(errors(f), "");
  assert.ok(
    drawnKeys(
      drawTick(tickBuild({ ...D, view: "side", mood: "questing" })).els,
    ).has("blade"),
  );
  const [, leg1] = anchor(f, "leg1");
  const [, back] = anchor(f, "back");
  assert.ok(leg1 > back + 0.3);
  assert.ok(
    !drawnKeys(drawTick(tickBuild({ ...D, view: "side" })).els).has("blade"),
  );
});

void test("feeding, its hypostome is in the skin; the tweezers close at the skin and pull it straight out", () => {
  const at = (remove?: number): Frame =>
    draw({ view: "bite", ...(remove === undefined ? {} : { remove }) });
  const feeding = at();
  assert.equal(errors(feeding), "");
  // The barbed hypostome goes into the skin, through the epidermis.
  assert.ok(partBox(feeding, "hypostome")[1]! < -0.035);
  assert.ok(partBox(feeding, "body")[1]! > -0.01);
  // Only the hypostome and chelicerae go in: the palps lie on the skin,
  // the capitulum's base on it.
  for (const p of ["palps", "palpsFar", "capitulum"]) {
    assert.ok(partBox(feeding, p)[1]! > -0.005, p);
  }
  assert.ok(partBox(feeding, "chelicerae")[1]! < -0.035);
  const keys = (r?: number) =>
    drawnKeys(
      drawTick(
        tickBuild({
          ...D,
          view: "bite",
          ...(r === undefined ? {} : { remove: r }),
        }),
      ).els,
    );
  assert.ok(!keys().has("tweezers"));
  assert.ok(!keys(0).has("tweezers"));
  assert.ok(keys(0.3).has("tweezers"));
  // Closed, the tweezers hold it at the skin's surface.
  const [, ty] = anchor(at(0.35), "tweezers");
  assert.ok(Math.abs(ty) < 0.1, `${ty}`);
  // Pulled, it goes straight up, away from the skin.
  const [x0, y0] = anchor(at(0.4), "capitulum");
  const [x1, y1] = anchor(at(1), "capitulum");
  assert.ok(y1 - y0 > 0.5 && Math.abs(x1 - x0) < 0.1, `${x1 - x0} ${y1 - y0}`);
  // Out, the whole hypostome is clear of the skin, and the bite is left.
  const out = at(1);
  assert.ok(partBox(out, "hypostome")[1]! > 0);
  assert.ok(keys(1).has("biteMark"));
  assert.ok(!keys(0.5).has("biteMark"));
});

void test("a tick stays within its room, either way round, whatever it does", () => {
  for (const facing of ["right", "left"]) {
    for (const props of [
      {},
      { engorge: 0.6 },
      { view: "side" },
      { view: "side", engorge: 1 },
      { view: "side", mood: "questing" },
      { view: "bite" },
      { view: "bite", engorge: 1 },
      { view: "bite", remove: 0.3 },
      { view: "bite", remove: 0.7 },
      { view: "bite", remove: 1 },
    ]) {
      const f = draw({ ...props, facing });
      assert.equal(errors(f), "");
      const room = tickBounds(tickBuild({ ...D, ...props, facing }));
      const box = boxOf(f.marks);
      assert.ok(
        box[0]! >= room[0] - 0.01 && box[2]! <= room[2] + 0.01,
        JSON.stringify(props),
      );
      assert.ok(
        box[1]! >= room[1] - 0.01 && box[3]! <= room[3] + 0.01,
        JSON.stringify(props),
      );
    }
  }
});

void test("what is refused is refused in words", () => {
  assert.match(errors(draw({ remove: 0.5 })), /"view": "bite"/);
  assert.match(errors(draw({ view: "bite", remove: 2 })), /"remove" goes from/);
  assert.match(errors(draw({ engorge: 1.5 })), /"engorge" goes from/);
  assert.match(
    errors(draw({ mood: "questing", view: "above" })),
    /give "view": "side"/,
  );
  assert.equal(errors(draw({ mood: "questing" })), "");
  assert.match(
    errors(draw({ view: "side", mood: "questing", engorge: 0.5 })),
    /quests for a host before it feeds/,
  );
  assert.match(
    errors(draw({}, ["tweezers"])),
    /give "view": "bite" and "remove"/,
  );
  assert.match(errors(draw({}, ["blade"])), /"mood": "questing"/);
  assert.equal(errors(draw({ view: "bite", remove: 0.4 }, ["tweezers"])), "");
});
