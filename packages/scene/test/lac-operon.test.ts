/**
 * How bacteria switch on the lactose genes (src/lac-operon.ts): in each of
 * the four cases the sugars, the repressor, CAP, the polymerase and the
 * mRNA drawn are what the table's row says, read back from the drawing;
 * the trace made when off, the way the first lactose gets in, what is
 * hedged and what is said to be a sketch; and no word on another.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  covers,
  draw,
  issues,
  labelsAstray,
  outlines,
  words,
} from "./drawn.ts";
import { RNA_COLOR } from "../src/dna.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as F from "../src/lac-operon.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "LacOperon";
const EIGHTHS = counts(F.LAST, 8);
/** Where each case is at rest, in the table's order. */
const AT = [0, 1, 3, 4] as const;
const frameAt = (course: number): ReturnType<typeof draw> =>
  draw(USE, { course });
const wordsAt = (course: number): Map<string, string> =>
  words(F.drawLacOperon({ course }));
const of = (course: number, ...within: readonly string[]): Mark[] =>
  frameAt(course).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (course: number, ...within: readonly string[]): Vec[][] =>
  of(course, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const last = (m: Mark): string => m.key.split("/").at(-1) ?? "";
/** Whether what a mark fills reaches the DNA, over a stretch of it. */
const onSite = (m: Mark, [a, b]: readonly [number, number]): boolean =>
  covers(m, [(a + b) / 2, F.Y_DNA + 0.1]);

interface Box {
  readonly k: string;
  readonly x: [number, number];
  readonly y: [number, number];
}
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );
const boxes = (course: number): Box[] =>
  textKeys(F.drawLacOperon({ course })).flatMap((k) => {
    const l = frameAt(course)
      .marks.filter((m) => `/${m.key}/`.includes(`${k}/`))
      .flatMap(outlines);
    return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
  });

void suite("how bacteria switch on the lactose genes", () => {
  void test("draws with no issues and every label on its part, at every eighth of a count", () => {
    for (const course of EIGHTHS) {
      assert.deepEqual(issues(frameAt(course)), [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), [], `${course}`);
    }
  });

  void test("a count outside its range is refused by name", () => {
    assert.equal(STANDARD_COMPONENTS.get(USE)!.absent, undefined);
    for (const course of [-0.1, F.LAST + 0.1]) {
      assert.match(
        issues(frameAt(course))[0]!,
        /prop "course".*counts from 0, .* to 4, .*not/,
      );
    }
  });

  void test("the four cases are all there, once each, and are the ones known", () => {
    assert.deepEqual(
      F.CASES.map((c) => [
        c.glucose,
        c.lactose,
        F.REPRESSOR_SAID[c.repressor],
        F.CAP_SAID[c.cap],
        F.amountSaid(c.mrna),
      ]),
      [
        [true, false, "on the operator", "on less often", "a trace"],
        [false, false, "on the operator", "on", "a trace"],
        [false, true, "off", "on", "a lot"],
        [true, true, "off now and then", "on less often", "a little"],
      ],
    );
  });

  for (const [row, course] of AT.entries()) {
    const c = F.CASES[row]!;
    const name = `glucose ${c.glucose ? "yes" : "no"}, lactose ${c.lactose ? "yes" : "no"}`;
    void test(`${name}: the picture is what its row of the table says`, () => {
      // The table's row, written, bright, and pointed at.
      const said = [1, 2, 3, 4, 5].map((i) => {
        const [m] = of(course, "table", `row${row + 1}`, `cell${i}`);
        assert.ok(m !== undefined && m.opacity > 0.99);
        return m.key;
      });
      assert.equal(said.length, 5);
      const pointer = span(loops(course, "table", "pointer"), 1);
      const cells = span(loops(course, "table", `row${row + 1}`), 1);
      assert.ok(pointer[0] < cells[1] && pointer[1] > cells[0]);
      for (const other of [1, 2, 3, 4].filter((k) => k !== row + 1)) {
        assert.ok(of(course, "table", `row${other}`)[0]!.opacity < 0.8);
        const y = span(loops(course, "table", `row${other}`), 1);
        assert.ok(pointer[0] > y[1] || pointer[1] < y[0]);
      }
      // The sugars outside.
      assert.equal(of(course, "glucoseOut").length > 0, c.glucose);
      assert.equal(of(course, "lactoseOut").length > 0, c.lactose);
      // The repressor, on the operator or off it; dashed where it comes
      // and goes; and allolactose on it only where it is off.
      const body = of(course, "repressor", "body")[0]!;
      assert.equal(onSite(body, F.SITES.operator), c.repressor !== "off");
      assert.equal(
        of(course, "repressor", "outline").length,
        c.repressor === "mostly on" ? 1 : 0,
      );
      const held = of(course, "repressor", "allolactose", "glucoseHalf");
      assert.equal(held.length > 0, c.lactose);
      assert.equal(
        held.some((m) =>
          outlines(m)
            .flat()
            .some((p) => covers(body, p)),
        ),
        c.repressor === "off",
      );
      // CAP, with cAMP on it, or over its place with the place dashed.
      const cap = of(course, "cap", "body")[0]!;
      assert.equal(onSite(cap, F.SITES.capSite), c.cap === "on");
      assert.equal(of(course, "cap", "outline").length, c.cap === "on" ? 0 : 1);
      const camp = loops(course, "camp");
      assert.equal(
        camp.filter((l) => l.every((p) => covers(cap, p))).length,
        c.cap === "on" ? 2 : 0,
      );
      assert.ok(c.cap === "on" ? camp.length > 3 : camp.length === 1);
      // The polymerase on the promoter only where nothing is in its way.
      const waiting = of(course, "polymerase", "body").filter(
        (m) => !m.key.includes("/along/"),
      );
      assert.equal(waiting.length, 1);
      assert.equal(
        onSite(waiting[0]!, F.SITES.promoter),
        c.repressor === "off",
      );
      // As many whole strands of mRNA as the row, or one dashed, a trace.
      const strands = of(course, "mrna", "strand");
      assert.equal(strands.filter((m) => m.dash === null).length, c.mrna);
      assert.equal(
        strands.filter((m) => m.dash !== null).length,
        c.mrna === 0 ? 1 : 0,
      );
      assert.equal(
        of(course, "polymerase", "along", "body").length > 0,
        c.mrna > 0,
      );
      assert.equal(
        wordsAt(course).get("amount"),
        `lac mRNA: ${F.amountSaid(c.mrna)}`,
      );
      assert.equal(F.rowSaid(c)[4], F.amountSaid(c.mrna));
    });
  }

  void test("most is made with lactose alone, a little with both, and a trace even when off", () => {
    const [off, neither, on, both] = F.CASES.map((c) => c.mrna);
    assert.ok(on! > both! && both! > off! && off === 0 && neither === 0);
    // What the genes make goes with it, and is never none.
    const made = (part: string) =>
      AT.map(
        (course) =>
          new Set(of(course, part).map((m) => m.key.split("/").at(-2))).size,
      );
    for (const part of ["enzyme", "permease"]) {
      const [a, b, most, few] = made(part);
      assert.ok(a === 1 && b === 1, `${part}: a trace`);
      assert.ok(most! > few! && most! >= 4, part);
    }
    assert.match(F.SAID[0]!.join(" "), /Now and then it lets go, so a trace/);
    assert.match(F.SAID[4]![0], /On a little/);
  });

  void test("the first lactose comes in by a way made while off, and only allolactose takes the repressor off", () => {
    // Between 1 and 2 it goes through the membrane at that way in.
    const x = F.PERMEASES[0];
    const through = [1.35, 1.38, 1.4].some((c) => {
      const l = loops(c, "firstLactose");
      return l.length > 0 && near((span(l, 0)[0] + span(l, 0)[1]) / 2, x, 0.05);
    });
    assert.ok(through);
    // On the operator until it holds allolactose, and only then off it.
    let letGo = false;
    for (const c of counts(1, 40).map((t) => 1 + t)) {
      if (!onSite(of(c, "repressor", "body")[0]!, F.SITES.operator)) {
        letGo = true;
        const [held] = of(c, "repressor", "bound", "glucoseHalf");
        assert.ok(held !== undefined && held.opacity > 0.9, `${c}`);
      }
    }
    assert.ok(letGo);
    // At 2 it is off, held by allolactose, and nothing more is made yet.
    assert.ok(!onSite(of(2, "repressor", "body")[0]!, F.SITES.operator));
    assert.ok(of(2, "repressor", "allolactose").length > 0);
    assert.equal(wordsAt(2).get("amount"), "lac mRNA: a trace");
    const pointer = span(loops(2, "table", "pointer"), 1);
    const rows = [2, 3].map((k) => span(loops(2, "table", `row${k}`), 1));
    const y = (pointer[0] + pointer[1]) / 2;
    assert.ok(y < rows[0]![1] && y > rows[1]![0], "between two rows");
    assert.match(F.SAID[2]!.join(" "), /changes some of it to allolactose/);
  });

  void test("lactose's way in is shut only where glucose is there too", () => {
    for (const [row, course] of AT.entries()) {
      const { glucose, lactose } = F.CASES[row]!;
      assert.equal(of(course, "shut").length > 0, glucose && lactose);
    }
    const drawn = (course: number): number =>
      loops(course, "lactoseHalf").length +
      loops(course, "plenty", "lactose", "glucoseHalf").length +
      loops(course, "few", "lactose", "glucoseHalf").length;
    assert.ok(drawn(3) > drawn(4) && drawn(4) > 0, "less gets in");
  });

  void test("the words between two steps say as much mRNA as is drawn", () => {
    for (const course of counts(F.LAST, 40)) {
      const n = of(course, "mrna", "strand").filter(
        (m) => m.dash === null,
      ).length;
      const said = wordsAt(course).get("amount")!.replace("lac mRNA: ", "");
      const may =
        n === 0
          ? ["a trace"]
          : n === 1
            ? ["a trace", "a little"]
            : n <= 3
              ? ["a little", "a lot"]
              : ["a lot"];
      assert.ok(may.includes(said), `${course}: ${n} strands, "${said}"`);
    }
  });

  void test("the genes are in order, as long as their proteins are, and one mRNA carries all three", () => {
    const widths = F.GENES.map(({ key }) => {
      const [a, b] = span(loops(0, "genes", key), 0);
      return { a, b, per: (b - a + 0.06) / 1 };
    });
    for (const [i, g] of F.GENES.entries()) {
      assert.ok(
        near(widths[i]!.per / widths[0]!.per, g.aminos / F.GENES[0].aminos),
        g.key,
      );
      assert.ok(i === 0 || widths[i]!.a > widths[i - 1]!.b);
    }
    assert.deepEqual(
      F.GENES.map((g) => g.aminos),
      [1024, 417, 203],
    );
    const [x0, x1] = span(loops(3, "mrna", "mrna1"), 0);
    assert.ok(x0 <= widths[0]!.a && x1 >= widths[2]!.b);
    assert.equal(F.HUE.mrna, RNA_COLOR);
    // Read from left to right: CAP's place, promoter, operator, genes.
    const { capSite, promoter, operator } = F.SITES;
    assert.ok(capSite[1] <= promoter[0] && promoter[1] <= operator[0]);
    assert.ok(operator[1] < widths[0]!.a);
  });

  void test("what is hedged is hedged, and what is a sketch is said to be", () => {
    const both = F.SAID[4]!.join(" ");
    assert.match(both, /Glucose keeps most of the lactose out/);
    assert.match(both, /the other reason often given; one study found cAMP/);
    assert.equal(wordsAt(0).get("sketch"), "mRNA amounts: a sketch");
    assert.match(wordsAt(0).get("traceIn")!, /0 to 10 in a cell, in one study/);
    assert.match(F.SAID[0]!.join(" "), /E\. coli.*simplified/);
    assert.match(wordsAt(1).get("unclear")!, /lacA.*isn't clear/);
    const everything = EIGHTHS.flatMap((c) => [...wordsAt(c).values()]).join(
      " ",
    );
    assert.doesNotMatch(
      everything,
      /IPTG|plasmid|clon|engineer|vector|protocol|intoleran/i,
    );
  });

  void test("no word touches another, and no lead line crosses a word, at every eighth of a count", () => {
    const LINES = ["title", "said", "saidToo", "rnaName", "polymeraseName"];
    for (const course of EIGHTHS) {
      const all = boxes(course);
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.includes(k.split("/").at(-1)!),
          );
          const gap = both ? 0 : 0.05;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${course}: ${a.k} close to ${b.k}`,
          );
        }
      }
      const leads = frameAt(course).marks.filter((m) => /Lead$/.test(last(m)));
      for (const lead of leads) {
        const [[p, q]] = outlines(lead).map((l) => [l[0]!, l.at(-1)!]) as [
          [Vec, Vec],
        ];
        for (const t of counts(1, 40)) {
          const [x, y] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          for (const b of all) {
            assert.ok(
              x < b.x[0] - 0.02 ||
                x > b.x[1] + 0.02 ||
                y < b.y[0] - 0.02 ||
                y > b.y[1] + 0.02,
              `${course}: ${lead.key} crosses ${b.k}`,
            );
          }
        }
      }
    }
  });

  void test("no shape lies on a word it isn't the ground of", () => {
    const GROUND = ["repressor", "cap", "polymerase"];
    for (const course of EIGHTHS) {
      const shapes = frameAt(course).marks.filter(
        (m) =>
          m.fill !== null &&
          m.opacity > 0.05 &&
          /^(body|walls|glucoseHalf|galactoseHalf|glucose|galactose|dots|loose|bars)$/.test(
            last(m),
          ),
      );
      for (const b of boxes(course)) {
        const own = b.k.split("/").find((k) => GROUND.includes(k));
        for (const m of shapes) {
          if (own !== undefined && m.key.split("/").includes(own)) {
            continue;
          }
          for (const u of counts(1, 6)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
              ];
              assert.ok(!covers(m, p), `${course}: ${m.key} is on ${b.k}`);
            }
          }
        }
      }
    }
  });

  void test("no word is drawn smaller than 0.24, and all of it is inside its bounds", () => {
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = F.LAC_BOUNDS;
    for (const course of EIGHTHS) {
      assert.ok(Math.min(...sizes(F.drawLacOperon({ course }))) >= 0.24);
      const drawn = frameAt(course).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${course}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });
});
