/**
 * HermitCrab (hermit.ts): that a hermit crab has a soft abdomen in a
 * snail's shell, a large right claw and a small left one; that drawn in
 * it is inside the opening, its large claw in front; that changing
 * shells it leaves the old one, its abdomen bare, and ends in the larger
 * one; that its shell is right-handed whichever way it faces; and what
 * is refused.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import type { Asset } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { drawHermit, hermitBounds, hermitBuild } from "../src/hermit.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { clipBox, exactMarkBox, formatIssue } from "../src/mark.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { drawnKeys } from "../src/unseen.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();
const text = fs.readFileSync(
  new URL("../rigs/species/common_hermit_crab.json", import.meta.url),
  "utf8",
);
const CRAB = JSON.parse(text) as Asset<SpeciesBody>;
const B = { ...CRAB.body.build };

const draw = (props: Record<string, unknown>, labels: string[] = []): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "h", use: "HermitCrab", props: { ...B, ...props } },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `h.${l}`, text: l })),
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
const wide = (b: readonly number[]): number => b[2]! - b[0]!;
const anchorsOf = (
  props: Record<string, unknown>,
): Record<string, readonly [number, number]> =>
  drawHermit(hermitBuild({ ...B, ...props })).anchors;

void test("the hermit crab is an asset that keeps the contract, its body all build", () => {
  assert.equal(CRAB.body.plan, "HermitCrab");
  assert.deepEqual(speciesProblems(CRAB, STANDARD_COMPONENTS), []);
  assert.equal(encodeAsset(CRAB), text);
  for (const key of Object.keys(B)) {
    assert.ok(BUILD_PROPS.HermitCrab!.includes(key), key);
  }
  const [taxon] = CRAB.terms?.ncbitaxon ?? [];
  assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined);
});

void test("its right claw is the larger, its abdomen runs back into the shell's opening", () => {
  for (const facing of ["right", "left"]) {
    const f = draw({ facing });
    assert.equal(errors(f), "");
    const palms = (key: string): number => {
      const own = f.marks.filter((m) => m.key.split("/").includes(key));
      return wide(boxOf(own.slice(1, 2)));
    };
    assert.ok(palms("claw") > 1.4 * palms("smallClaw"), facing);
    const a = anchorsOf({ facing });
    const way = facing === "left" ? -1 : 1;
    assert.ok(way * (a["claw"]![0] - a["opening"]![0]) > 0.3, facing);
    assert.ok(way * (a["abdomen"]![0] - a["opening"]![0]) < 0, facing);
    assert.ok(way * (a["shell"]![0] - a["opening"]![0]) < -0.05, facing);
  }
});

void test("drawn in, all of it is within the shell, its large claw in front across the opening", () => {
  for (const facing of ["right", "left"]) {
    const f = draw({ facing, withdraw: 1 });
    const shell = partBox(f, "shell");
    let cuts = 0;
    for (const key of ["claw", "smallClaw", "legs", "legsFar", "antennae"]) {
      for (const m of f.marks.filter((x) => x.key.split("/").includes(key))) {
        assert.ok(m.clip !== undefined, `${key} is cut to the opening`);
        const cut = clipBox(m.clip.at(-1)!);
        const why = JSON.stringify([facing, key, cut, shell]);
        assert.ok(cut.x0 > shell[0] - 0.01 && cut.x1 < shell[2] + 0.01, why);
        assert.ok(cut.y0 > shell[1] - 0.01 && cut.y1 < shell[3] + 0.01, why);
        cuts++;
      }
    }
    assert.ok(cuts > 10, facing);
    const keys = drawHermit(hermitBuild({ ...B, facing, withdraw: 1 })).els.map(
      (e) => e.key,
    );
    assert.equal(keys.at(-1), "claw", facing);
  }
});

void test("changing shells, it feels the larger one, comes out bare, turns, and ends in it facing the other way", () => {
  const at = (change: number): ReturnType<typeof anchorsOf> =>
    anchorsOf({ change });
  const gap = (a: ReturnType<typeof anchorsOf>): number =>
    a["claw"]![0] - a["carapace"]![0];
  // Its claws go out toward the new shell and come back.
  assert.ok(at(0.22)["claw"]![0] > at(0)["claw"]![0] + 0.1);
  // Out, between the two, its abdomen behind it and uncut.
  const free = draw({ change: 0.54 });
  for (const m of free.marks.filter((x) =>
    x.key.split("/").includes("abdomen"),
  )) {
    assert.equal(m.clip, undefined);
  }
  assert.ok(at(0.54)["carapace"]![0] > at(0)["carapace"]![0] + 0.4);
  // Turned, backing in, its abdomen first.
  assert.ok(gap(at(0.5)) > 0);
  assert.ok(gap(at(0.75)) < 0);
  assert.ok(at(0.75)["abdomen"]![0] > at(0.75)["carapace"]![0]);
  // In the larger shell, as it was in its own; the old one left behind.
  const before = draw({ change: 0 });
  const after = draw({ change: 1 });
  const size = (b: readonly number[]): number => wide(b) * (b[3]! - b[1]!);
  assert.ok(
    size(partBox(before, "largerShell")) > 1.5 * size(partBox(before, "shell")),
  );
  assert.deepEqual(partBox(after, "shell"), partBox(before, "shell"));
  const shell = partBox(after, "largerShell");
  const [x] = at(1)["abdomen"]!;
  assert.ok(x > shell[0] && x < shell[2]);
  assert.ok(at(1)["claw"]![0] < shell[0]);
  assert.equal(errors(after), "");
});

void test("each shell is right-handed, so facing left is no mirror image", () => {
  const right = partBox(draw({}), "shell");
  const left = partBox(draw({ facing: "left" }), "shell");
  assert.ok(
    Math.abs(right[3] - right[1] - (left[3] - left[1])) > 0.01 ||
      Math.abs(wide(right) - wide(left)) > 0.01,
  );
});

void test("a hermit crab stays within its room, either way round, whatever it does", () => {
  for (const facing of ["right", "left"]) {
    for (const props of [
      {},
      { withdraw: 0.35 },
      { withdraw: 1 },
      ...[0, 0.13, 0.31, 0.47, 0.61, 0.83, 1].map((change) => ({ change })),
    ]) {
      const f = draw({ ...props, facing });
      assert.equal(errors(f), "");
      const room = hermitBounds(hermitBuild({ ...B, ...props, facing }));
      const box = boxOf(f.marks);
      const why = JSON.stringify([props, facing, box, room]);
      assert.ok(box[0] >= room[0] - 0.01 && box[2] <= room[2] + 0.01, why);
      assert.ok(box[1] >= room[1] - 0.01 && box[3] <= room[3] + 0.01, why);
    }
  }
});

void test("what is refused is refused in words", () => {
  assert.match(errors(draw({ withdraw: 2 })), /"withdraw" goes from/);
  assert.match(errors(draw({ change: -1 })), /"change" goes from/);
  assert.match(errors(draw({ change: 0.5, withdraw: 0.5 })), /not both/);
  assert.match(errors(draw({}, ["largerShell"])), /give "change" from 0/);
  assert.ok(!drawnKeys(drawHermit(hermitBuild(B)).els).has("largerShell"));
});
