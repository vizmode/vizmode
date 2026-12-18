/**
 * Gill (gill.ts): where `breathe` and `exchange` rest, what the count of
 * oxygen comes to with blood running each way, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import { drawingDigest } from "./drawing-digest.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  BREATHE_STEPS,
  EXCHANGE_STEPS,
  GILL_FLOWS,
  GILL_VIEWS,
  ROOM,
  drawGill,
  exchangeAt,
  gillBounds,
  gillBuild,
  mouthAt,
  overAt,
  waterHolds,
} from "../src/gill.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>, label?: string): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "n", use: "Gill", props, place: [{ center: [0, 0] }] },
        ...(label === undefined
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: { labels: [{ to: `n.${label}`, text: label }] },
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

const digest = (props: Record<string, unknown>): string =>
  drawingDigest(drawGill(gillBuild(props)));

/** The two marked parcels, and what they hold. */
function marked(
  flow: (typeof GILL_FLOWS)[number],
  t: number,
): { water: number; blood: number; waterX: number; bloodX: number } {
  const at = exchangeAt(flow, t);
  const water = at.water.find((p) => p.i === 0)!;
  const blood = at.blood.find((p) => p.i === 0)!;
  return {
    water: water.holds,
    blood: blood.holds,
    waterX: water.x,
    bloodX: blood.x,
  };
}

void suite("a gill", () => {
  void test("breathe rests with the mouth open, then the covers", () => {
    assert.equal(BREATHE_STEPS.length, 2);
    assert.equal(mouthAt(0), 1);
    assert.ok(Math.abs(mouthAt(1)) < 1e-12);
    const gape = (breathe: number): number => {
      const jaws = draw({ breathe }).marks.filter((m) =>
        m.key.includes("/gillCover/"),
      );
      return Math.max(...jaws.map((m) => markBox(m).y1));
    };
    assert.ok(gape(1) > gape(0) + 0.2);
    // It comes round: each breath is as the first.
    assert.equal(digest({ breathe: 2 }), digest({ breathe: 0 }));
    assert.equal(digest({ breathe: 3 }), digest({ breathe: 1 }));
    // Water is ahead of the gills at 0, and past them at 1.
    const drops = (breathe: number): [number, number] => {
      const all = draw({ breathe }).marks.filter((m) =>
        /\/(fresh|spent)$/.test(m.key),
      );
      return [
        Math.min(...all.map((m) => markBox(m).x0)),
        Math.max(...all.map((m) => markBox(m).x1)),
      ];
    };
    assert.ok(drops(0)[1] < drops(1)[0] + 0.1, `${drops(0)} ${drops(1)}`);
  });

  void test("opposite ways the blood takes 8 of 10, the same way 5", () => {
    assert.equal(EXCHANGE_STEPS.length, 3);
    for (const flow of GILL_FLOWS) {
      const before = marked(flow, 0);
      assert.deepEqual([before.water, before.blood], [ROOM, 0], flow);
      assert.ok(before.waterX < 0, flow);
      // What it counts is what the two flows come to, to the nearest one.
      assert.equal(
        overAt(flow).length,
        Math.round(ROOM * (1 - waterHolds(flow, 1))),
      );
    }
    const after = marked("opposite", 2);
    assert.deepEqual([after.water, after.blood], [2, 8]);
    assert.ok(after.waterX > 1 && after.bloodX < 0);
    for (const t of [1, 2]) {
      const same = marked("same", t);
      assert.deepEqual([same.water, same.blood], [5, 5], `${t}`);
    }
    // Halfway they are across the wall from each other.
    for (const flow of GILL_FLOWS) {
      const half = marked(flow, 1);
      assert.ok(Math.abs(half.waterX - half.bloodX) < 1e-9, flow);
    }
  });

  void test("an oxygen goes over only from more to less, as two parcels meet", () => {
    for (const flow of GILL_FLOWS) {
      for (let t = 0; t <= 2.0001; t += 0.01) {
        const { water, blood, oxygens } = exchangeAt(flow, t);
        for (const o of oxygens) {
          if (o.over <= 0 || o.over >= 1) {
            continue;
          }
          const w = water.find((p) => p.i === o.water);
          const c = blood.find((p) => p.i === o.blood);
          if (w === undefined || c === undefined) {
            continue;
          }
          const what = `${flow} ${t.toFixed(2)}`;
          assert.ok(Math.abs(w.x - c.x) < 0.08, what);
          assert.ok(w.x > -0.05 && w.x < 1.05, what);
          // Even after it has gone, the blood has no more than the water.
          assert.ok(c.holds <= w.holds, `${what}: ${w.holds} ${c.holds}`);
        }
      }
    }
  });

  void test("none is lost or made as it crosses", () => {
    for (const flow of GILL_FLOWS) {
      const places = overAt(flow).length;
      const { oxygens } = exchangeAt(flow, 1);
      // Each place in a blood parcel is filled once.
      const filled = new Map<number, Set<number>>();
      for (const o of oxygens) {
        const all = filled.get(o.blood) ?? new Set();
        assert.ok(!all.has(o.nth), `${flow} ${o.blood} ${o.nth}`);
        filled.set(o.blood, all.add(o.nth));
      }
      assert.equal(filled.get(0)!.size, places);
    }
  });

  void test("each view keeps its box at every count, and what it draws inside", () => {
    const looks: Record<string, unknown>[] = [
      { view: "arch" },
      { view: "filament" },
      ...Array.from({ length: 21 }, (_, i) => ({ breathe: i / 10 })),
      ...GILL_FLOWS.flatMap((flow) =>
        Array.from({ length: 21 }, (_, i) => ({
          view: "lamella",
          flow,
          exchange: i / 10,
        })),
      ),
    ];
    for (const props of looks) {
      const b = gillBuild(props);
      const box = gillBounds(b);
      assert.deepEqual(box, gillBounds(gillBuild({ view: b.view })));
      const [cx, cy] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
      const f = draw(props);
      assert.equal(errors(f), "");
      for (const m of f.marks) {
        const at = markBox(m);
        assert.ok(
          at.x0 + cx > box[0] - 0.06 &&
            at.x1 + cx < box[2] + 0.06 &&
            at.y0 + cy > box[1] - 0.06 &&
            at.y1 + cy < box[3] + 0.06,
          `${JSON.stringify(props)} ${m.key} ${JSON.stringify(at)}`,
        );
      }
    }
  });

  void test("refuses, in words, what a view does not show", () => {
    for (const [props, says] of [
      [
        { view: "arch", breathe: 1 },
        /"breathe" is seen only in "view": "head"/,
      ],
      [
        { view: "head", exchange: 1 },
        /"exchange" is seen only in "view": "lamella"/,
      ],
      [{ view: "filament", flow: "same" }, /"flow" is seen only in/],
      [{ breathe: -1 }, /"breathe" counts from 0, not -1/],
      [{ view: "lamella", exchange: 2.5 }, /"exchange" runs from 0 to 2/],
    ] as const) {
      assert.match(errors(draw(props)), says);
    }
    assert.match(errors(draw({}, "lamellae")), /"view" "filament" draws it/);
  });

  void test("a label to any part of it ends on that part", () => {
    const looks: [Record<string, unknown>, string[]][] = [
      [
        { breathe: 0 },
        ["gillCover", "gillArches", "gillRakers", "gillFilaments"],
      ],
      [{ breathe: 1 }, ["mouth", "gillCover", "gillFilaments"]],
      [
        { view: "arch" },
        [
          "gillArches",
          "gillRakers",
          "gillFilaments",
          "bloodToGill",
          "bloodFromGill",
        ],
      ],
      [
        { view: "filament" },
        [
          "lamellae",
          "water",
          "blood",
          "bloodToGill",
          "bloodFromGill",
          "gillFilaments",
        ],
      ],
      [
        { view: "lamella" },
        ["water", "blood", "lamellaWall", "oxygen", "markedWater"],
      ],
    ];
    const wrong = looks.flatMap(([props, parts]) =>
      parts.flatMap((part) =>
        misnamed(draw(props, part), "c", "n", [part], {
          lamellae: ["blood", "pillarCells"],
          blood: ["oxygen", "markedBlood"],
          water: ["oxygen", "markedWater"],
          lamellaWall: ["oxygen"],
          markedWater: ["water", "oxygen"],
        }).map((m) => `${JSON.stringify(props)} ${m}`),
      ),
    );
    assert.deepEqual(wrong, []);
  });

  void test("four views, each with parts the others lack", () => {
    assert.deepEqual([...GILL_VIEWS], ["head", "arch", "filament", "lamella"]);
    assert.equal(new Set(GILL_VIEWS.map((view) => digest({ view }))).size, 4);
  });
});
