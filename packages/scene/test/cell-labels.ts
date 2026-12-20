/**
 * Every label of a cell ends on its own part where it shows, at rest and
 * at each step of a division or a signal: the cases cell.test.ts once ran
 * as one test, shared out among cell-labels-1.test.ts to
 * cell-labels-5.test.ts so that they run side by side. Each lays out a
 * label for every part the cell draws, all at once, and that layout is
 * nearly all of the time they take (notebooks/ci.md, "the cells' labels
 * in five files"). cell.test.ts checks that every case is run, once.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { DIVISION, cellBuild } from "../src/cell.ts";
import { asInk } from "../src/lint.ts";
import { markBox } from "../src/mark.ts";
import { ON_EDGE, ROUND, hidesAt, inked } from "../src/outline.ts";
import { markLines } from "../src/region.ts";
import { CELLS, OTHERS, asset, keys, settled } from "./cell-scene.ts";

export type Prop =
  | "divide"
  | "signal"
  | "release"
  | "engulf"
  | "osmosis"
  | "contract";

/** One drawing whose labels are checked: a cell, and a step of one of its props, or its rest. */
export interface Case {
  readonly name: string;
  readonly prop: Prop;
  readonly step: number | undefined;
}
const caseOf = (name: string, prop: Prop, step: number | undefined): Case => ({
  name,
  prop,
  step,
});

/** How many files the cases are shared out to. */
export const SHARES = 5;

export async function ends(
  name: string,
  prop: Prop,
  step: number | undefined,
): Promise<void> {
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
    const own = (i: number): boolean => marks[i]!.key.split("/").includes(key);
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
}

/** Every case, in the order they were first run in. */
export function labelCases(): Case[] {
  const out: Case[] = [];
  for (const name of OTHERS) {
    out.push(caseOf(name, "contract", undefined));
  }
  // A form divides as its first cell here does.
  const divided = new Set<string>();
  for (const name of CELLS) {
    const { form } = cellBuild(asset(name).body.build);
    const way = divided.has(form) ? undefined : DIVISION[form];
    divided.add(form);
    const steps = way === undefined ? [undefined] : way.steps.keys();
    for (const d of steps) {
      out.push(caseOf(name, "divide", d));
    }
  }
  for (const osmosis of [-1, 1, 2]) {
    out.push(caseOf("red_blood_cell", "osmosis", osmosis));
  }
  for (const osmosis of [-2, -1]) {
    out.push(caseOf("plant_cell", "osmosis", osmosis));
  }
  for (const signal of [1, 3, 6]) {
    out.push(caseOf("neuron", "signal", signal));
  }
  for (const release of [1, 2, 3]) {
    out.push(caseOf("synapse", "release", release));
  }
  for (const name of ["amoeba", "neutrophil"]) {
    for (const engulf of [1, 2, 3, 4]) {
      out.push(caseOf(name, "engulf", engulf));
    }
  }
  for (const name of ["muscle_fiber", "sarcomere"]) {
    for (const contract of [0.3, 1, 2]) {
      out.push(caseOf(name, "contract", contract));
    }
  }
  return out;
}

/** The cases the `k`th file runs, 1 to SHARES: every SHARES-th, so the long divisions are spread. */
export const shareOf = (k: number): Case[] =>
  labelCases().filter((_, i) => i % SHARES === k - 1);

/** The test of the `k`th file. */
export function labelSuite(k: number): void {
  void suite("cell", () => {
    void test(`every label ends on its own part where it shows, at rest and at each step of a division or a signal (share ${k} of ${SHARES})`, async () => {
      for (const { name, prop, step } of shareOf(k)) {
        await ends(name, prop, step);
      }
    });
  });
}
