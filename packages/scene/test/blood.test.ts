/**
 * Blood types, a transfusion and Rh in a second pregnancy (blood-group.ts,
 * blood-types.ts, transfusion.ts, rh-pregnancy.ts): the type is the sugars
 * on the red cell, the plasma's antibodies are against the ones it lacks,
 * and anti-D is made only after RhD has been met.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  TYPES,
  bloodOf,
  igms,
  plasmaOf,
  sugarsAt,
  tipTurns,
} from "../src/blood-group.ts";

import {
  BloodTypes,
  GROUPS,
  LAYERS,
  antibodiesIn,
  bloodTypesAnchors,
  bloodTypesBuild,
  drawBloodTypes,
} from "../src/blood-types.ts";
import type { Element } from "../src/draw.ts";
import {
  COURSE_STEPS,
  RhPregnancy,
  antiDAt,
  antiDs,
  brokenAt,
  crossed,
  drawRh,
  injected,
  rhAnchors,
  rhBuild,
} from "../src/rh-pregnancy.ts";
import {
  IGM,
  TRANSFUSE_STEPS,
  Transfusion,
  burst,
  clumpOf,
  drawTransfusion,
  holding,
  middle,
  plasmaIn,
  transfusionAnchors,
  transfusionBuild,
} from "../src/transfusion.ts";
import { drawnKeys } from "../src/unseen.ts";

const keysOf = (els: readonly Element[]) => drawnKeys(els);
const moments = (last: number) =>
  Array.from({ length: 20 * last + 1 }, (_, i) => i / 20);
/** Whether a donor's blood can be given, as no antibody holds to a cell. */
const safe = (donor: string, receiver: string, give: "redCells" | "plasma") =>
  holding(transfusionBuild({ donor, receiver, give })).length === 0;

function within(
  anchors: Readonly<Record<string, readonly [number, number]>>,
  box: readonly number[],
  at: string,
): void {
  for (const [k, p] of Object.entries(anchors)) {
    assert.ok(
      p[0] > box[0]! && p[0] < box[2]! && p[1] > box[1]! && p[1] < box[3]!,
      `${k} at ${at}: ${p.join(" ")}`,
    );
  }
}

void suite("blood types", () => {
  void test("a type is the sugars on the cell, and its plasma is against the ones it lacks", () => {
    assert.deepEqual(
      GROUPS.map((g) => [g, bloodOf(g).sugars, plasmaOf(bloodOf(g))]),
      [
        ["A", ["A"], ["B"]],
        ["B", ["B"], ["A"]],
        ["AB", ["A", "B"], []],
        ["O", [], ["A", "B"]],
      ],
    );
    for (const g of GROUPS) {
      const drawn = keysOf(drawBloodTypes(bloodTypesBuild({ types: [g] })));
      const { sugars } = bloodOf(g);
      for (const s of ["A", "B"] as const) {
        const sugar = `${s.toLowerCase()}Sugars`;
        assert.equal(drawn.has(sugar), sugars.includes(s), `${g} ${sugar}`);
        // Never an antibody in the plasma against a sugar on its own cells.
        assert.equal(
          drawn.has(`anti${s}`),
          !sugars.includes(s),
          `${g} anti${s}`,
        );
      }
      assert.deepEqual(
        [...new Set(antibodiesIn(g).map((a) => a.against))].sort(),
        plasmaOf(bloodOf(g)),
      );
    }
  });

  void test("all four are the same until the last sugar, and RhD comes with no antibody", () => {
    const at = (layers: number) =>
      keysOf(drawBloodTypes(bloodTypesBuild({ layers })));
    assert.ok(at(0).has("sharedSugars") && !at(0).has("aSugars"));
    assert.ok(at(1).has("aSugars") && !at(1).has("antiB"));
    assert.ok(at(2).has("antiB") && !at(2).has("rhD"));
    assert.ok(at(3).has("rhD") && !at(3).has("antiD"));
    const box = BloodTypes.bounds!(BloodTypes.props.parse({}), {} as never);
    for (const layers of moments(LAYERS.length - 1)) {
      within(bloodTypesAnchors(bloodTypesBuild({ layers })), box, `${layers}`);
    }
    assert.throws(() => bloodTypesBuild({ layers: 4 }), /"layers" counts/);
    assert.throws(() => bloodTypesBuild({ types: ["A", "A"] }), /each once/);
  });
});

void suite("a transfusion", () => {
  void test("O red cells can go to anyone, and for plasma it is AB that can", () => {
    const anyone = (give: "redCells" | "plasma") =>
      TYPES.filter((d) => TYPES.every((r) => safe(d, r, give)));
    assert.deepEqual(anyone("redCells"), ["O-", "O+"]);
    assert.deepEqual(anyone("plasma"), ["AB-", "AB+"]);
    // For every pair the rule for plasma is the rule for red cells reversed.
    for (const d of TYPES) {
      for (const r of TYPES) {
        assert.equal(safe(d, r, "plasma"), safe(r, d, "redCells"), `${d} ${r}`);
      }
    }
    // Of the two, only O negative has no RhD for an Rh negative person to meet.
    const why = Transfusion.absent!(
      {
        transfuse: 4,
        donor: "O+",
        receiver: "O-",
        give: "redCells",
      } as never,
      {} as never,
    );
    assert.match(why["burstCells"] ?? "", /but for its RhD/);
    assert.ok(!bloodOf("O-").rhD && bloodOf("O+").rhD);
  });

  void test("the receiver's antibodies hold the donor's cells, and those are the ones that burst", () => {
    const t4 = keysOf(drawTransfusion(transfusionBuild({ transfuse: 4 })));
    assert.ok(t4.has("burstCells") && t4.has("hemoglobin"));
    assert.ok(t4.has("ownCells") && !t4.has("donorCells"));
    const t2 = transfusionBuild({ transfuse: 2 });
    const held = plasmaIn(t2, "receiver").filter((a) => a.held);
    assert.equal(held.length, 8);
    assert.ok(held.every((a) => a.against === "B"));
    assert.deepEqual(plasmaIn(t2, "donor"), []);
    // Held before they are clumped, and clumped before any has burst.
    const across = (t: number) => {
      const p = middle(transfusionBuild({ transfuse: t })).map((c) => c.at);
      return Math.hypot(p[1]![0] - p[3]![0], p[1]![1] - p[3]![1]);
    };
    assert.ok(across(3) < 0.8 * across(2));
    assert.equal(burst(transfusionBuild({ transfuse: 3 }), 0), 0);
  });

  void test("an IgM is five Ys, and clumps two cells by holding each with one of them", () => {
    const one = { at: [0, 0], turn: 0 } as const;
    const caps = igms([one], "A", { reach: 1, stem: "#000000" }).at(-1);
    assert.ok(caps?.kind === "path" && typeof caps.d !== "string");
    assert.equal(caps.d.length, 10);
    assert.equal(tipTurns(0).length, 10);
    let pairs = 0;
    for (const donor of TYPES) {
      for (const receiver of TYPES) {
        const b = transfusionBuild({ transfuse: 3, donor, receiver });
        const cells = middle(b);
        const all = plasmaIn(b, "receiver");
        const before = pairs;
        for (const [k, a] of all.entries()) {
          if (!a.held) {
            continue;
          }
          // The Y whose tip is nearest a sugar it is against, and how near.
          const nearest = (cell: number): { y: number; far: number } =>
            tipTurns(a.turn)
              .flatMap((way, t) =>
                sugarsAt(cells[cell]!, bloodOf(donor), a.against).map((s) => ({
                  y: Math.floor(t / 2),
                  far: Math.hypot(
                    s.at[0] - a.at[0] - IGM * Math.cos(way),
                    s.at[1] - a.at[1] - IGM * Math.sin(way),
                  ),
                })),
              )
              .toSorted((p, q) => p.far - q.far)[0]!;
          const { cell, and } = clumpOf(b).holds[k]!;
          const first = nearest(cell);
          assert.ok(first.far < 0.04, `${donor} to ${receiver}, ${k}`);
          if (and !== undefined) {
            const second = nearest(and);
            assert.ok(second.far < 0.04, `${donor} to ${receiver}, ${k}`);
            assert.notEqual(first.y, second.y);
            pairs++;
          }
        }
        assert.equal(pairs > before, holding(b).length > 0);
      }
    }
  });

  void test("a match stays as it came in, at every count", () => {
    for (const donor of ["O-", "A+", "A-"]) {
      for (const transfuse of moments(TRANSFUSE_STEPS.length - 1)) {
        const b = transfusionBuild({ transfuse, donor });
        const drawn = keysOf(drawTransfusion(b));
        assert.ok(!drawn.has("burstCells"), `${donor} at ${transfuse}`);
        assert.ok(plasmaIn(b, "receiver").every((a) => !a.held));
      }
    }
  });

  void test("with plasma given the antibodies are the donor's and the cells the receiver's", () => {
    const b = transfusionBuild({
      transfuse: 4,
      donor: "O+",
      receiver: "A+",
      give: "plasma",
    });
    const drawn = keysOf(drawTransfusion(b));
    assert.ok(drawn.has("burstCells") && !drawn.has("donorCells"));
    // It is diluted, so some of the receiver's cells are never reached.
    assert.ok(drawn.has("ownCells"));
    assert.ok(plasmaIn(b, "donor").some((a) => a.held && a.against === "A"));
    assert.ok(plasmaIn(b, "receiver").every((a) => !a.held));
  });

  void test("its anchors are within its box, and it refuses in words", () => {
    const box = Transfusion.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const give of ["redCells", "plasma"]) {
      for (const transfuse of moments(TRANSFUSE_STEPS.length - 1)) {
        within(
          transfusionAnchors(
            transfusionBuild({ transfuse, give, donor: "O+" }),
          ),
          box,
          `${give} ${transfuse}`,
        );
      }
    }
    assert.throws(
      () => transfusionBuild({ transfuse: 5 }),
      /"transfuse" counts/,
    );
  });
});

void suite("Rh and a second pregnancy", () => {
  const LAST = COURSE_STEPS.length - 1;
  const keys = (given: Record<string, unknown>) =>
    keysOf(drawRh(rhBuild(given)));

  void test("she makes no anti-D until the baby's cells have got into her blood", () => {
    const met = moments(LAST).find(
      (course) => crossed(rhBuild({ course })).length > 0,
    )!;
    const made = moments(LAST).find(
      (course) => antiDAt(rhBuild({ course })) > 0,
    )!;
    assert.ok(met < made, `met at ${met}, made at ${made}`);
    // By then the first baby is born, so it comes to no harm.
    assert.ok(made > 1);
    for (const course of moments(1)) {
      assert.deepEqual(antiDs(rhBuild({ course })), { loose: [], held: [] });
    }
  });

  void test("the second time there is more, it crosses, and the second baby's cells are broken", () => {
    assert.ok(
      antiDAt(rhBuild({ course: 3 })) > 2 * antiDAt(rhBuild({ course: 2 })),
    );
    const k = keys({ course: 2 });
    assert.ok(k.has("memoryCells") && !k.has("babysCells"));
    assert.equal(antiDs(rhBuild({ course: 3 })).held.length, 0);
    assert.ok(antiDs(rhBuild({ course: 4 })).held.length > 0);
    assert.ok(!keys({ course: 4 }).has("brokenCells"));
    const five = keys({ course: 5 });
    assert.ok(five.has("brokenCells") && five.has("mothersCells"));
    // Her own cells have no RhD, so nothing of hers is held or broken.
    for (const a of antiDs(rhBuild({ course: 5 })).held) {
      assert.ok(a.at[1] < 0);
    }
  });

  void test("with the injection she never makes her own, and the second baby is safe", () => {
    assert.ok(injected(rhBuild({ course: 1, injection: true })).length > 0);
    for (const course of moments(LAST)) {
      const b = rhBuild({ course, injection: true });
      assert.equal(antiDAt(b), 0);
      assert.equal(brokenAt(b, 0), 0);
      const k = keysOf(drawRh(b));
      assert.ok(!k.has("memoryCells") && !k.has("antibodies"), `${course}`);
    }
  });

  void test("its anchors are within its box, and it refuses in words", () => {
    const box = RhPregnancy.bounds!(
      {} as never,
      {} as never,
    ) as readonly number[];
    for (const injection of [false, true]) {
      for (const course of moments(LAST)) {
        within(rhAnchors(rhBuild({ course, injection })), box, `${course}`);
      }
    }
    assert.throws(() => rhBuild({ course: 6 }), /"course" counts/);
  });
});
