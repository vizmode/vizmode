import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import {
  CONTRACT_STEPS,
  RELAXED,
  SHORTENED,
  THICK,
  THIN,
  drawMuscle,
  lattice,
  muscleAnchors,
  muscleBounds,
  muscleBuild,
  pullAt,
} from "../src/muscle.ts";
import { markLines } from "../src/region.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawingDigest } from "./drawing-digest.ts";

const shaper = await testShaper();

const FORMS = ["fiber", "sarcomere"] as const;

function draw(props: Record<string, unknown>, labels: string[] = []): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "m", use: "MuscleFiber", props, place: [{ center: [0, 0] }] },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((k) => ({ to: `m.${k}`, text: k })),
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
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

/** The steps between two whole relaxations, each to a twentieth. */
const THROUGH = Array.from({ length: 61 }, (_, i) => i / 20);

/** How far along each of a part's lines runs, in the drawing's order. */
const spans = (f: Frame, key: string): [number, number][] =>
  f.marks
    .filter((m: Mark) => m.key.split("/").includes(key))
    .flatMap(markLines)
    .map((l) => {
      const xs = Array.from(l).filter((_, i) => i % 2 === 0);
      return [Math.min(...xs), Math.max(...xs)];
    });

void suite("a muscle fiber", () => {
  void test("it shortens about its middle, both ends drawn in alike", () => {
    for (const form of FORMS) {
      const ends = (contract: number): [number, number] => {
        const xs = draw({ form, contract })
          .marks.flatMap(markLines)
          .flatMap((l) => Array.from(l).filter((_, i) => i % 2 === 0));
        return [Math.min(...xs), Math.max(...xs)];
      };
      const [left, right] = ends(0);
      for (const contract of THROUGH) {
        const [l, r] = ends(contract);
        assert.ok(
          Math.abs((l + r - left - right) / 2) < 0.01,
          `${form} at ${contract}: ${l} to ${r}`,
        );
      }
      const [l, r] = ends(2);
      assert.ok(l - left > 0.1 && right - r > 0.1, `${form}: ${l} to ${r}`);
    }
  });

  void test("its filaments slide and never shorten, through the whole of contract", () => {
    const at = (contract: number): Frame =>
      draw({ form: "sarcomere", contract });
    const rest = at(0);
    const thick = spans(rest, "myosin").map(([a, b]) => b - a);
    const thin = spans(rest, "tropomyosin").map(([a, b]) => b - a);
    assert.ok(thick.length >= 3 && thin.length === 8, `${thin.length}`);
    for (const contract of THROUGH) {
      const f = at(contract);
      spans(f, "myosin").forEach(([a, b], i) =>
        assert.ok(Math.abs(b - a - thick[i]!) < 1e-9, `thick at ${contract}`),
      );
      spans(f, "tropomyosin").forEach(([a, b], i) =>
        assert.ok(Math.abs(b - a - thin[i]!) < 1e-9, `thin at ${contract}`),
      );
      // Each thin filament stays fixed to its Z disc.
      const b = muscleBuild({ form: "sarcomere", contract });
      const { zDisc, tip } = muscleAnchors(b);
      const long = ((zDisc![0] - tip![0]) * RELAXED) / 2;
      assert.ok(Math.abs(long - THIN) < 1e-9, `${long} at ${contract}`);
    }
    // They do slide: the Z discs come nearer.
    const half = (contract: number): number =>
      muscleAnchors(muscleBuild({ form: "sarcomere", contract }))["zDisc"]![0];
    assert.ok(Math.abs(half(2) / half(0) - SHORTENED / RELAXED) < 1e-9);
  });

  void test("the A band keeps its width, and the I band and the H zone narrow by what it shortens", () => {
    const long = lattice(RELAXED);
    const short = lattice(SHORTENED);
    const width = ([a, b]: readonly [number, number]): number => b - a;
    for (const contract of THROUGH) {
      const l = lattice(pullAt(contract).long);
      assert.ok(Math.abs(width(l.aBand) - THICK) < 1e-9);
      assert.ok(Math.abs(width(l.thick) - THICK) < 1e-9);
      for (const t of l.thin) {
        assert.ok(Math.abs(width(t) - THIN) < 1e-9);
      }
    }
    const by = RELAXED - SHORTENED;
    assert.ok(Math.abs(2 * (long.iBand - short.iBand) - by) < 1e-9);
    assert.ok(Math.abs(width(long.hZone) - width(short.hZone) - by) < 1e-9);
    // Within the lengths a human muscle works over.
    assert.ok(SHORTENED > 2.44 && RELAXED < 3.33);
  });

  void test("contract comes round to where it began without a jump, its box held still", () => {
    const n = CONTRACT_STEPS.length;
    for (const form of FORMS) {
      const digest = (contract: number): string =>
        drawingDigest(drawMuscle(muscleBuild({ form, contract })));
      assert.equal(digest(n), digest(0));
      assert.equal(digest(2 * n + 1), digest(1));
      assert.notEqual(digest(1), digest(0));
      assert.notEqual(digest(2), digest(1));
      const box = muscleBounds(muscleBuild({ form }));
      for (const contract of THROUGH) {
        const b = muscleBuild({ form, contract });
        assert.deepEqual(muscleBounds(b), box);
      }
    }
    for (let c = 0; c < n; c += 0.01) {
      const d = Math.abs(pullAt(c).long - pullAt(c + 0.01).long);
      assert.ok(d < 0.02, `${c}`);
    }
  });

  void test("a fiber thickens as it shortens, so it keeps its volume", () => {
    const { long } = pullAt(2);
    const at = (contract: number): readonly number[] =>
      muscleAnchors(muscleBuild({ contract }))["nucleus"]!;
    const k = long / RELAXED;
    // A nucleus under the membrane rides out with it.
    assert.ok(Math.abs(at(2)[1]! / at(0)[1]! - 1 / Math.sqrt(k)) < 1e-9);
  });

  void test("the signal comes first, then the calcium, then the pull", () => {
    const at = (form: string, contract: number): Set<string> =>
      keys(draw({ form, contract }));
    assert.ok(!at("fiber", 0).has("signal") && !at("fiber", 0).has("calcium"));
    assert.ok(
      at("fiber", 0.3).has("signal") && !at("fiber", 0.3).has("calcium"),
    );
    assert.ok(at("fiber", 1).has("signal") && at("fiber", 1).has("calcium"));
    assert.ok(!at("fiber", 2).has("signal"));
    assert.equal(pullAt(1).long, RELAXED);
    assert.equal(pullAt(2).long, SHORTENED);
    assert.ok(!at("sarcomere", 0).has("calcium"));
    assert.ok(at("sarcomere", 1).has("calcium"));
    assert.ok(!at("sarcomere", 1).has("signal"));
  });

  void test("a part not drawn says why, and where it is", () => {
    assert.match(
      errors(draw({ form: "sarcomere" }, ["calcium"])),
      /it is drawn at "contract" [\d., ]+, and "contract" is 0 here/,
    );
    assert.match(
      errors(draw({}, ["titin"])),
      /a fiber is not drawn with titin: "form": "sarcomere" draws them/,
    );
    assert.match(
      errors(draw({ form: "sarcomere" }, ["nuclei"])),
      /"form": "fiber" draws them/,
    );
    assert.match(errors(draw({ contract: -1 })), /"contract" counts from 0/);
  });
});
