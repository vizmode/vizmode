/**
 * Flatworm (flatworm.ts): that a planarian cut in three grows three whole
 * worms, eyes, pharynx and all, from new tissue at each cut; that a
 * tapeworm's segments grow back from its neck, from wider than long to
 * longer than wide, and break off one a count from its end, as its
 * sources describe them; and what is refused.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Element } from "../src/draw.ts";
import {
  chainOf,
  drawFlatworm,
  flatwormBounds,
  flatwormBuild,
} from "../src/flatworm.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import type { Asset } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
/** A species' build, as its asset gives it. */
const built = (name: string): Record<string, unknown> => ({
  ...(JSON.parse(text(name)) as Asset<SpeciesBody>).body.build,
});
const P = built("planarian");
const T = built("pork_tapeworm");

const draw = (props: Record<string, unknown>, labels: string[] = []): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "w", use: "Flatworm", props },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `w.${l}`, text: l })),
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

/** The drawn children of a part, anywhere in the drawing. */
function childrenOf(els: readonly Element[], key: string): number {
  for (const e of els) {
    const { key: k, children } = e as {
      key?: unknown;
      children?: readonly Element[];
    };
    if (k === key) {
      return children?.length ?? 0;
    }
    if (children !== undefined) {
      const n = childrenOf(children, key);
      if (n >= 0) {
        return n;
      }
    }
  }
  return -1;
}

const planarian = (regrow?: number) =>
  flatwormBuild({ ...P, ...(regrow === undefined ? {} : { regrow }) });
const tapeworm = (props: Record<string, unknown> = {}) =>
  flatwormBuild({ ...T, ...props });

void test("each species is an asset that keeps the contract, its body all build", () => {
  for (const name of ["planarian", "pork_tapeworm"]) {
    const t = text(name);
    const s = JSON.parse(t) as Asset<SpeciesBody>;
    assert.equal(s.body.plan, "Flatworm");
    assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
    assert.equal(encodeAsset(s), t);
    for (const key of Object.keys(s.body.build)) {
      assert.ok(BUILD_PROPS.Flatworm!.includes(key), `${name} ${key}`);
    }
    const [taxon] = s.terms?.ncbitaxon ?? [];
    assert.ok(TAXA[taxon!.slice("NCBITaxon:".length)] !== undefined, name);
  }
});

void suite("a planarian", () => {
  void test("whole, it has its eyes, auricles, brain, pharynx and three-branched gut", () => {
    const keys = drawnKeys(drawFlatworm(planarian()).els);
    for (const k of [
      "body",
      "eyespots",
      "auricles",
      "brain",
      "gut",
      "pharynx",
      "nerveCords",
      "neoblasts",
    ]) {
      assert.ok(keys.has(k), k);
    }
    assert.ok(!keys.has("blastema"));
  });

  void test("cut in three, each piece grows what it lacks and is a whole worm", () => {
    // Two eyespots in each piece that has a head.
    const eyes = (r: number): number =>
      childrenOf(drawFlatworm(planarian(r)).els, "eyespots") / 2;
    assert.equal(eyes(0), 1);
    assert.equal(eyes(1), 3);
    let last = 0;
    for (let i = 0; i <= 40; i++) {
      const n = eyes(i / 40);
      assert.ok(n >= last, `at ${i / 40}`);
      last = n;
    }
    // Only the middle piece has the pharynx when cut; all three at the end.
    const pharynx = (r: number): number =>
      childrenOf(drawFlatworm(planarian(r)).els, "pharynx") / 3;
    assert.equal(pharynx(0), 1);
    assert.equal(pharynx(1), 3);
    // The new tissue is pale while it is new, and like the rest at the end.
    assert.ok(drawnKeys(drawFlatworm(planarian(0.3)).els).has("blastema"));
    assert.ok(!drawnKeys(drawFlatworm(planarian(0)).els).has("blastema"));
    assert.ok(!drawnKeys(drawFlatworm(planarian(1)).els).has("blastema"));
  });

  void test("a piece does not feed as it regrows: its old tissue keeps its place", () => {
    const ends = (r: number): number[] => {
      const xs = drawFlatworm(planarian(r)).pts.map((p) => p[0]);
      return [Math.min(...xs), Math.max(...xs)];
    };
    // The tail piece's tail and the head piece's head stay where they were cut.
    for (const r of [0.3, 0.6, 1]) {
      assert.ok(Math.abs(ends(r)[0]! - ends(0)[0]!) < 1e-9, `at ${r}`);
      assert.ok(Math.abs(ends(r)[1]! - ends(0)[1]!) < 1e-9, `at ${r}`);
    }
  });
});

void suite("a tapeworm", () => {
  void test("its scolex has four suckers and a rostellum with two rows of hooks", () => {
    const b = tapeworm({ view: "scolex" });
    assert.ok(b.hooks >= 22 && b.hooks <= 32, "22 to 32 hooks");
    const keys = drawnKeys(drawFlatworm(b).els);
    for (const k of ["scolex", "suckers", "rostellum", "hooks", "villi"]) {
      assert.ok(keys.has(k), k);
    }
    const whole = drawFlatworm(tapeworm()).els;
    assert.equal(childrenOf(whole, "suckers"), 2);
  });

  void test("its segments grow from its neck, wider than long, to longer than wide at its end", () => {
    const b = tapeworm();
    const { segs } = chainOf(b);
    const held = segs.filter((s) => s.off === 0);
    assert.ok(held[1]!.l < held[1]!.w, "young: wider than long");
    assert.ok(held.at(-1)!.l > held.at(-1)!.w, "full: longer than wide");
    for (let i = 2; i < held.length; i++) {
      assert.ok(held[i]!.w >= held[i - 1]!.w - 1e-9);
      assert.ok(held[i]!.x < held[i - 1]!.x, "each behind the one before");
    }
    assert.ok(b.branches >= 7 && b.branches <= 13, "7 to 13 branches");
  });

  void test("one full segment breaks off its end each count, and the chain goes on", () => {
    for (const shed of [0.25, 0.5, 2.75]) {
      const off = chainOf(tapeworm({ shed })).segs.filter((s) => s.off > 0);
      assert.equal(off.length, 1, `at ${shed}`);
      assert.ok(off[0]!.t >= 1);
    }
    // Just before a count ends, the chain is as it is when the next begins.
    const near = (shed: number) =>
      chainOf(tapeworm({ shed }))
        .segs.filter((s) => s.off === 0 && s.l > 1e-4)
        .map((s) => [s.x, s.l, s.w]);
    const a = near(3 - 1e-7);
    const z = near(3);
    assert.equal(a.length, z.length);
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < 3; j++) {
        assert.ok(Math.abs(a[i]![j]! - z[i]![j]!) < 1e-4, `segment ${i}`);
      }
    }
    assert.ok(
      drawnKeys(drawFlatworm(tapeworm({ shed: 0.5 })).els).has(
        "shedProglottid",
      ),
    );
    assert.ok(
      !drawnKeys(drawFlatworm(tapeworm({ shed: 0 })).els).has("shedProglottid"),
    );
  });
});

void test("a flatworm stays within its room, either way round, whatever it does", () => {
  for (const facing of ["right", "left"]) {
    for (const props of [
      P,
      { ...P, regrow: 0 },
      { ...P, regrow: 0.4 },
      { ...P, regrow: 1 },
      T,
      { ...T, shed: 0.3 },
      { ...T, shed: 0.8 },
      { ...T, view: "scolex" },
    ]) {
      const f = draw({ ...props, facing });
      assert.equal(errors(f), "");
      const room = flatwormBounds(flatwormBuild({ ...props, facing }));
      const box = boxOf(f.marks);
      assert.ok(
        box[0]! >= room[0] - 0.01 && box[2]! <= room[2] + 0.01,
        JSON.stringify(props),
      );
      assert.ok(box[1]! >= room[1] - 0.01 && box[3]! <= room[3] + 0.01);
    }
  }
});

void test("what is refused is refused in words", () => {
  const p = P;
  const t = T;
  assert.match(
    errors(draw({ ...t, regrow: 0.5 })),
    /"regrow" cuts a planarian/,
  );
  assert.match(errors(draw({ ...p, shed: 1 })), /"shed" counts a tapeworm's/);
  assert.match(errors(draw({ ...p, view: "scolex" })), /a planarian has none/);
  assert.match(errors(draw({ ...p, regrow: 1.5 })), /"regrow" goes from/);
  assert.match(errors(draw({ ...t, view: "scolex", shed: 1 })), /far end/);
  assert.match(errors(draw(p, ["blastema"])), /give "regrow" from 0/);
  assert.match(errors(draw(t, ["shedProglottid"])), /give "shed"/);
  assert.equal(errors(draw({ ...p, regrow: 0.3 }, ["blastema"])), "");
});
