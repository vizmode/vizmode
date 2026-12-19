/**
 * SeaOtter (sea-otter.ts): that a sea otter lies on its back at the
 * surface, its head out, its hind feet up, and a stone on its chest;
 * that the mussel comes down on the stone at each blow and nowhere
 * lower, cracks more at each, opens at the last and ends at the mouth;
 * and what is refused.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import type { Asset } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import { BLOWS, drawOtter, otterBounds, otterBuild } from "../src/sea-otter.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();
const text = fs.readFileSync(
  new URL("../rigs/species/sea_otter.json", import.meta.url),
  "utf8",
);
const OTTER = JSON.parse(text) as Asset<SpeciesBody>;
const B = { ...OTTER.body.build };

const draw = (props: Record<string, unknown>, labels: string[] = []): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "o", use: "SeaOtter", props: { ...B, ...props } },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `o.${l}`, text: l })),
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
const boxOf = (marks: readonly Mark[]): [number, number, number, number] => {
  const all = marks.map((m) => exactMarkBox(m));
  return [
    Math.min(...all.map((b) => b.x0)),
    Math.min(...all.map((b) => b.y0)),
    Math.max(...all.map((b) => b.x1)),
    Math.max(...all.map((b) => b.y1)),
  ];
};
const partBox = (f: Frame, key: string): [number, number, number, number] =>
  boxOf(f.marks.filter((m) => m.key.split("/").includes(key)));
const musselAt = (crack: number): readonly [number, number] =>
  drawOtter(otterBuild({ crack })).anchors["mussel"]!;

void test("the sea otter is an asset that keeps the contract, its body all build", () => {
  assert.equal(OTTER.body.plan, "SeaOtter");
  assert.deepEqual(speciesProblems(OTTER, STANDARD_COMPONENTS), []);
  assert.equal(encodeAsset(OTTER), text);
  for (const key of Object.keys(B)) {
    assert.ok(BUILD_PROPS.SeaOtter!.includes(key), key);
  }
  const [taxon] = OTTER.terms?.ncbitaxon ?? [];
  assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined);
});

void test("afloat on its back: its back under the water, its belly, head and hind feet out of it, the stone on its chest", () => {
  const f = draw({});
  assert.equal(errors(f), "");
  const body = partBox(f, "body");
  const stone = partBox(f, "stone");
  assert.ok(body[1] < -0.15 && body[3] > 0.1);
  assert.ok(partBox(f, "head")[3] > 0.3);
  assert.ok(drawOtter(otterBuild({})).anchors["hindFoot"]![1] > 0.05);
  // The stone rests on it, nearer the head than the tail.
  assert.ok(stone[1] < body[3] && stone[3] > body[3]);
  assert.ok((stone[0] + stone[2]) / 2 > (body[0] + body[2]) / 2);
  // A tail under a third of its length, as its sources give it.
  const tail = partBox(f, "tail");
  const whole = partBox(f, "head")[2] - tail[0];
  assert.ok((body[0] - tail[0]) / whole < 1 / 3);
});

void test("each blow brings the mussel down on the stone, and the last breaks it open and it goes to the mouth", () => {
  const steps = Array.from({ length: 721 }, (_, i) => i / 1000);
  const heights = steps.map((c) => musselAt(c)[1]);
  const floor = Math.min(...heights);
  let blows = 0;
  for (let i = 1; i < heights.length; i++) {
    const before = heights[i - 1]! - floor;
    const now = heights[i]! - floor;
    const after = (heights[i + 1] ?? Infinity) - floor;
    if (now < 0.004 && now <= before && now < after) {
      blows++;
    }
  }
  assert.equal(blows, BLOWS);
  // It lands on the stone's top, its seam to the stone.
  const struck = draw({ crack: 0.72 });
  const gap = partBox(struck, "stone")[3] - partBox(struck, "mussel")[3];
  assert.ok(gap < 0);
  const stone = drawOtter(otterBuild({})).anchors["stone"]!;
  assert.ok(Math.abs(musselAt(0.72)[0] - stone[0]) < 0.01);
  // Its meat shows once it is broken, and not before.
  const fills = (crack: number): number =>
    draw({ crack }).marks.filter((m) => m.key.split("/").includes("mussel"))
      .length;
  assert.ok(fills(0.72) > fills(0.7));
  const mouth = drawOtter(otterBuild({})).anchors["mouth"]!;
  const at = musselAt(1);
  assert.ok(Math.hypot(at[0] - mouth[0], at[1] - mouth[1]) < 0.09);
});

void test("a sea otter stays within its room, either way round, whatever it does", () => {
  for (const facing of ["right", "left"]) {
    for (const props of [
      {},
      { water: false },
      ...[0.07, 0.4, 0.72, 0.85, 1].map((crack) => ({ crack })),
    ]) {
      const f = draw({ ...props, facing });
      assert.equal(errors(f), "");
      const room = otterBounds(otterBuild({ ...B, ...props, facing }));
      const box = boxOf(f.marks);
      const why = JSON.stringify([props, facing, box, room]);
      assert.ok(box[0] >= room[0] - 0.01 && box[2] <= room[2] + 0.01, why);
      assert.ok(box[1] >= room[1] - 0.01 && box[3] <= room[3] + 0.01, why);
    }
  }
});

void test("what is refused is refused in words", () => {
  assert.match(errors(draw({ crack: 2 })), /"crack" goes from/);
  assert.match(
    errors(draw({ water: false }, ["surface"])),
    /give "water": true/,
  );
  assert.equal(errors(draw({ crack: 0.3 }, ["stone", "mussel", "paw"])), "");
});
