/**
 * GasExchange (gas-exchange.ts): that each gas is counted, crosses the
 * wall the way it does and is drawn, that sizes across the wall are to
 * one scale, and what is refused. Read off what is drawn where it can be.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  AIR,
  BORE,
  CELL,
  DIOXIDE,
  DOT,
  EXCHANGE_STEPS,
  OXYGEN,
  UM,
  WALL,
  cellX,
  crossesAt,
  dioxideBehind,
  gasExchangeBounds,
  holds,
  redAt,
} from "../src/gas-exchange.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { markLines } from "../src/region.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>, labels: string[] = []): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "g", use: "GasExchange", props, place: [{ center: [0, 0] }] },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `g.${l}`, text: l })),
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

const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.includes(`/${part}/`));

/** The middle of each dot a part draws, of one of its marks. */
const middles = (m: Mark): [number, number][] =>
  markLines(m).map((line) => {
    const xs = line.filter((_, i) => i % 2 === 0);
    const ys = line.filter((_, i) => i % 2 === 1);
    return [
      (Math.min(...xs) + Math.max(...xs)) / 2,
      (Math.min(...ys) + Math.max(...ys)) / 2,
    ];
  });

void suite("gas exchange", () => {
  void test("every dot is the same amount of gas, in air and in blood", () => {
    // 15 and 20 mL of oxygen in 100 of blood, 52 and 48 of carbon dioxide.
    assert.deepEqual(OXYGEN, { comes: 6, goes: 8 });
    assert.deepEqual(DIOXIDE, { comes: 21, goes: 19 });
    // Three quarters full as it comes, as blood from the body is.
    assert.equal(OXYGEN.comes / OXYGEN.goes, 0.75);
    assert.ok(Math.abs(AIR.oxygen * DOT - 13.7) < 0.1);
    assert.ok(Math.abs(AIR.dioxide * DOT - 5.3) < 0.1);
  });

  void test("a red cell takes up two oxygens and its blood gives off two", () => {
    assert.equal(EXCHANGE_STEPS.length, 3);
    assert.deepEqual(
      [0, 1, 2].map((t) => holds(0, t)),
      [6, 7, 8],
    );
    assert.equal(dioxideBehind(0, 0), 21);
    assert.equal(dioxideBehind(0, 2), 19);
    let last = [holds(0, 0), dioxideBehind(0, 0)] as const;
    for (let t = 0; t <= 2.0001; t += 0.01) {
      const now = [holds(0, t), dioxideBehind(0, t)] as const;
      assert.ok(now[0] >= last[0] && now[1] <= last[1], `at ${t}`);
      last = now;
    }
  });

  void test("more crosses where there is more to cross", () => {
    // The first half of it goes over a shorter way than the second.
    const places = Array.from({ length: 8 }, (_, k) => crossesAt(k, 8));
    places.slice(2).forEach((x, i) => {
      const [a, b] = [places[i]!, places[i + 1]!];
      assert.ok(x - b > b - a, `${i}`);
    });
    for (let x = -3.5; x < 3.5; x += 0.1) {
      assert.ok(redAt(x + 0.1) > redAt(x));
    }
  });

  void test("as many dots are drawn as are counted, at every moment", () => {
    for (let k = 0; k <= 20; k++) {
      const t = k / 10;
      const f = draw({ exchange: t });
      assert.equal(errors(f), "");
      const [cell] = marksOf(f, "markedCell").map((m) => markBox(m));
      const inIt = marksOf(f, "oxygen")
        .filter((m) => m.key.endsWith("/fills"))
        .flatMap(middles)
        .filter(
          ([x, y]) =>
            x > cell!.x0 && x < cell!.x1 && y > cell!.y0 && y < cell!.y1,
        );
      // One still on its way to its place may be in the cell already.
      const n = holds(0, t);
      assert.ok(
        inIt.length >= n && inIt.length <= n + 1,
        `${inIt.length} drawn of ${n} at ${t}`,
      );
    }
  });

  void test("sizes across the wall are to one scale", () => {
    const box = (f: Frame, part: string, name = "") => {
      const all = marksOf(f, part).filter((m) => m.key.includes(name));
      return all.map((m) => markBox(m));
    };
    const f = draw({ exchange: 1 });
    const [bar] = box(f, "scaleBar").filter((b) => b.y1 - b.y0 < 0.1);
    const um = (bar!.x1 - bar!.x0) / 10;
    assert.ok(Math.abs(um - UM) < 0.002, `${um}`);
    // The ringed cell, at the middle, inside a bore it nearly fills.
    const [ring] = box(f, "markedCell");
    const tall = (ring!.y1 - ring!.y0) / um;
    assert.ok(tall > CELL.tall && tall < BORE, `${tall}`);
    assert.ok(WALL < 1 && WALL * 100 < 70, "far thinner than a hair");
  });

  void test("at a whole count it is at rest, and nothing jumps between", () => {
    assert.equal(cellX(0, 1), 0);
    assert.equal(cellX(0, 0), -cellX(0, 2));
    const at = (t: number): number => {
      const [m] = marksOf(draw({ exchange: t }), "markedCell");
      return markBox(m!).x0;
    };
    for (let t = 0; t < 2; t += 0.25) {
      assert.ok(Math.abs(at(t + 0.01) - at(t)) < 0.05);
    }
  });

  void test("every part is named, labeled and within the layout box", () => {
    const parts = [
      "redCells",
      "oxygen",
      "carbonDioxide",
      "typeOneCells",
      "basementMembrane",
      "capillaryWall",
      "plasma",
      "thickSide",
      "markedCell",
      "scaleBar",
    ];
    for (const t of [0, 1, 2]) {
      const f = draw({ exchange: t }, parts);
      assert.equal(errors(f), "");
      assert.deepEqual(
        misnamed(f, "c", "g", parts, { markedCell: ["redCells"] }),
        [],
        `at ${t}`,
      );
    }
    const [x0, y0, x1, y1] = gasExchangeBounds();
    for (const t of [0, 0.4, 1, 1.7, 2]) {
      for (const m of draw({ exchange: t }).marks) {
        const b = markBox(m);
        assert.ok(b.x1 - b.x0 < x1 - x0 + 1, m.key);
        assert.ok(b.y1 - b.y0 < y1 - y0 + 0.2, m.key);
      }
    }
  });

  void test("what can't be drawn is said plainly", () => {
    assert.match(
      errors(draw({ exchange: 3 })),
      /"exchange" takes one red cell past the air, from 0 to 2, not 3/,
    );
    assert.match(
      errors(draw({ scaleBar: false }, ["scaleBar"])),
      /it is left out: give "scaleBar": true/,
    );
  });
});
