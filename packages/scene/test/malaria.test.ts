import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { inside, parted } from "../src/cell-geom.ts";
import type { Vec } from "../src/geometry.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  LAST,
  MANY,
  OTHERS,
  ROOM,
  STEPS,
  UM,
  drawMalaria,
  enteringAt,
  grownAt,
  madeAt,
  openAt,
} from "../src/malaria-draw.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import { Plasmodium, malariaBuild } from "../src/plasmodium.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const through = (from: number, to: number, per: number): number[] =>
  Array.from(
    { length: Math.round((to - from) * per) + 1 },
    (_, i) => from + i / per,
  );

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "d", use: "Plasmodium", props, place: [{ center: [0, 0] }] },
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

const els = (infect: number) => drawMalaria(malariaBuild({ infect })).els;
const keys = (infect: number) => drawnKeys(els(infect));
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** The boxes of the shapes in one mark of a part: its first, or its `nth`. */
function boxes(
  infect: number,
  part: string,
  nth = 0,
): readonly [number, number, number, number][] {
  const found = els(infect).find((e) => e.key === part) as
    | { readonly children: readonly { readonly d: Path }[] }
    | undefined;
  return (found?.children[nth]?.d ?? []).map(({ pts }) => {
    const xs = pts.filter((_, i) => i % 2 === 0);
    const ys = pts.filter((_, i) => i % 2 === 1);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
}
const middles = (infect: number, part: string): Vec[] =>
  boxes(infect, part).map(([a, b, c, d]): Vec => [(a + c) / 2, (b + d) / 2]);

void suite("a malaria parasite in the blood", () => {
  void test("is at rest on whole numbers, and says what each is", () => {
    assert.equal(STEPS.length, LAST + 1);
    for (let k = 0; k <= LAST; k++) {
      const [a, b] = [Math.max(0, k - 0.01), Math.min(LAST, k + 0.01)];
      for (const at of [
        (t: number) => enteringAt(t).at,
        (t: number) => grownAt(t).at,
        (t: number) => madeAt(t)[3]!.at,
      ]) {
        assert.ok(far(at(a), at(b)) < 0.01, `infect ${k}`);
      }
    }
  });

  void test("one becomes sixteen, each with a nucleus of its own, and none is lost", () => {
    assert.equal(middles(0, "nuclei").length, 1);
    assert.equal(middles(3, "nuclei").length, 1);
    for (const t of [4, 4.5, 5]) {
      assert.equal(middles(t, "merozoites").length, MANY, `infect ${t}`);
      assert.equal(middles(t, "nuclei").length, MANY, `infect ${t}`);
    }
    // Its nucleus divides before the rest of it does: two, four, eight.
    const apart = (t: number): number => {
      const all = middles(t, "nuclei");
      return all.filter((p, i) =>
        all.slice(0, i).every((q) => far(p, q) > 0.03),
      ).length;
    };
    assert.equal(apart(3.06), 1);
    assert.ok(apart(3.25) >= 2 && apart(3.25) <= 4);
    assert.equal(apart(3.72), MANY);
    assert.ok(!keys(3.5).has("merozoites") && keys(3.5).has("parasite"));
    // What is shared with the immune response's clone still halves.
    assert.deepEqual(
      parted(
        1,
        [0, 0],
        [
          [1, 0],
          [3, 0],
        ],
        1,
      ),
      [3, 0],
    );
  });

  void test("is the size it is said to be beside the red cell", () => {
    // On its way in it lies along one slant, so it is measured end to end.
    const found = els(0).find((e) => e.key === "merozoites") as unknown as {
      readonly children: readonly { readonly d: Path }[];
    };
    const { pts } = found.children[0]!.d[0]!;
    const on = Array.from({ length: pts.length / 6 }, (_, i): Vec => [
      pts[6 * i]!,
      pts[6 * i + 1]!,
    ]);
    const long = Math.max(...on.flatMap((p) => on.map((r) => far(p, r)))) / UM;
    assert.ok(Math.abs(long - 1.5) < 0.05, `${long}`);
    assert.ok(Math.abs((2 * grownAt(4).r) / UM - 6) < 0.05);
    assert.ok(Math.abs((2 * grownAt(2).r) / UM - 2) < 0.05);
  });

  void test("stays inside the cell from going in until it bursts", () => {
    for (const t of through(2, 4.1, 40)) {
      const g = grownAt(t);
      assert.ok(Math.hypot(...g.at) + g.r < 0.95, `infect ${t}`);
      for (const p of middles(t, "nuclei")) {
        assert.ok(far(p, g.at) < g.r, `infect ${t}: a nucleus outside it`);
      }
    }
    assert.equal(openAt(4), 0);
    assert.ok(openAt(5) > 1);
  });

  void test("the hemoglobin goes as the pigment comes", () => {
    const heme = (t: number): number =>
      middles(t, "hemoglobin").filter((p) => Math.hypot(...p) < 1).length;
    let last = Infinity;
    for (const t of through(2, 4, 10)) {
      assert.ok(heme(t) <= last, `infect ${t}`);
      last = heme(t);
    }
    assert.ok(heme(4) < 0.25 * heme(0));
    assert.equal(heme(5), 0);
    assert.ok(!keys(2).has("hemozoin") && keys(3).has("hemozoin"));
    // The other cells keep theirs.
    assert.equal(middles(5, "hemoglobin").length, 2 * heme(0));
  });

  void test("six hold the next cells by their narrow ends, and no two overlap", () => {
    const all = madeAt(5);
    const held = all.filter((m) =>
      OTHERS.some((o) => {
        const tip: Vec = [
          m.at[0] + 0.2 * Math.cos(m.turn),
          m.at[1] + 0.2 * Math.sin(m.turn),
        ];
        return Math.abs(far(tip, o) - 1) < 0.03;
      }),
    );
    assert.equal(held.length, 6);
    for (const [i, m] of all.entries()) {
      for (const n of all.slice(i + 1)) {
        assert.ok(far(m.at, n.at) > 0.3);
      }
      for (const o of OTHERS) {
        assert.ok(far(m.at, o) > 1.15);
      }
    }
  });

  void test("nothing jumps, and every moment draws in one frame", () => {
    for (const t of through(0, LAST, 10)) {
      const f = draw({ infect: t });
      assert.equal(errors(f), "", `infect ${t}`);
      for (const m of f.marks) {
        assert.ok(
          (m.fill?.[3] ?? 0) === 0 ||
            (m.stroke?.[3] ?? 0) === 0 ||
            m.width === 0,
          m.key,
        );
      }
      for (const part of ["merozoites", "nuclei", "redCell", "otherCells"]) {
        for (const [a, b, c, d] of boxes(t, part)) {
          assert.ok(
            a >= ROOM[0] && b >= ROOM[1] && c <= ROOM[2] && d <= ROOM[3],
            `infect ${t}: ${part} out of the frame`,
          );
        }
      }
    }
    const step = 1 / 200;
    for (const t of through(0, LAST - step, 200)) {
      const [a, b] = [middles(t, "nuclei"), middles(t + step, "nuclei")];
      for (const p of b) {
        const near = Math.min(...a.map((q) => far(p, q)));
        assert.ok(near < 0.06, `infect ${t}: ${near}`);
      }
    }
  });

  void test("goes in through the membrane, which closes behind it", () => {
    const [on, part] = [enteringAt(1), enteringAt(1.3)];
    assert.ok(Math.hypot(...on.at) > 1.1 && Math.hypot(...part.at) < 1.1);
    // Its pit is part of the cell's edge, and then a vacuole of its own.
    assert.ok(!keys(1.3).has("vacuole") && keys(1.8).has("vacuole"));
    const cell = (t: number): Vec[] => {
      const found = els(t).find((e) => e.key === "redCell") as unknown as {
        readonly children: readonly { readonly d: Path }[];
      };
      const { pts } = found.children[0]!.d[0]!;
      return Array.from({ length: pts.length / 6 }, (_, i): Vec => [
        pts[6 * i]!,
        pts[6 * i + 1]!,
      ]);
    };
    assert.ok(!inside(cell(1.3), part.at));
    assert.ok(inside(cell(1.8), grownAt(1.8).at));
  });

  void test("refuses what it can't show, in words", () => {
    assert.match(errors(draw({ infect: 6 })), /from 0 to 5, not 6/);
    const absent = Plasmodium.absent!(Plasmodium.props.parse({}), {
      part: () => undefined,
    } as never) as Record<string, string>;
    assert.match(absent["hemozoin"]!, /from 3/);
    assert.match(absent["parasite"]!, /"merozoites"/);
  });
});
