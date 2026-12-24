/**
 * How the sickle cell mutation changes hemoglobin (sickle-cell.ts): one
 * letter and one amino acid differ, both rows let go the same oxygen, only
 * empty sickle hemoglobin joins a fiber, and the fibers come apart again.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  outlines,
  refusalsAstray,
} from "./drawn.ts";
import { formatColor, parseColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { AMINO_ACIDS, readCodon } from "../src/genetics.ts";
import * as H from "../src/hemoglobin-oxygen.ts";
import type { Mark } from "../src/mark.ts";
import * as S from "../src/sickle-cell.ts";

const USE = "SickleCell";
const ALL = Array.from({ length: S.MANY }, (_, j) => j);
const EIGHTHS = counts(S.LAST, 8);
/** The marks whose keys hold every one of these. */
const of = (course: number, ...within: readonly string[]): Mark[] =>
  draw(USE, { course }).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (course: number, ...within: readonly string[]): Vec[][] =>
  of(course, ...within)
    .flatMap(outlines)
    .map((o) => [...o]);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const lines = (els: readonly Element[], under = ""): [string, string][] =>
  els.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (course: number, within = ""): string =>
  lines(S.drawSickleCell({ course }))
    .filter(([k]) => k.includes(within))
    .map(([, said]) => said)
    .join(" ");
const inside = (o: readonly Vec[], [x, y]: Vec): boolean => {
  let is = false;
  for (const [i, [ax, ay]] of o.entries()) {
    const [bx, by] = o.at(i - 1)!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      is = !is;
    }
  }
  return is;
};

void suite("how the sickle cell mutation changes hemoglobin", () => {
  void test("it draws at every count and between, in its bounds, each label on its part", () => {
    for (const course of EIGHTHS) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, S.LAST), []);
  });

  void test("one letter differs, and it changes one amino acid, the sixth without the one cut off", () => {
    const [usual, sickle] = S.ROWS.map((r) => S.GENE[r].join(""));
    assert.equal(usual!.length, sickle!.length);
    const differ = usual!
      .split("")
      .flatMap((l, i) =>
        l === sickle!.charAt(i) ? [] : [`${l}${sickle!.charAt(i)} ${i}`],
      );
    // The second letter of the seventh three.
    assert.deepEqual(differ, ["AT 19"]);
    assert.equal(S.GENE.usual[S.SIXTH], "GAG");
    assert.equal(S.GENE.sickle[S.SIXTH], "GTG");
    for (const row of S.ROWS) {
      for (const [i, codon] of S.GENE[row].entries()) {
        const read = AMINO_ACIDS[readCodon(codon)]![0];
        assert.equal(read, S.ACIDS[row][i], `${row} ${codon}`);
      }
    }
    assert.match(written(0), /cut off 1 2 3 4 5 6 7 8/);
  });

  void test("the chain has 146 amino acids, one of them the changed one, in two of the four chains", () => {
    for (const row of ["usualHemoglobin", "sickleHemoglobin"]) {
      const own = row === "usualHemoglobin" ? "glutamicAcid" : "valine";
      const beads = loops(1, row, "betaChain", "beads").length;
      const one = loops(1, row, "betaChain", own, "dot").length;
      assert.deepEqual([beads, one], [S.LONG - 1, 1], row);
      const on = new Set(
        of(1, row, own, "dot").flatMap((m) =>
          m.key.split("/").filter((k) => /^on\d$/.test(k)),
        ),
      );
      assert.equal(on.size, 2, row);
    }
  });

  void test("the empty share is the model's of the oxygen curve, and both rows hold what the curve says", () => {
    const tense = H.tenseAt(H.HALF.rest);
    for (let p = 1; p <= 100; p++) {
      // None on: the chance of it falls as the pressure rises.
      assert.ok(S.emptyAt(p) < S.emptyAt(p - 1), `${p}`);
      const share = ALL.reduce((a, j) => a + S.holds(j, p), 0) / S.MANY / 4;
      assert.ok(
        Math.abs(share - H.fullAt(p, tense)) < 0.01,
        `${p}: ${share}, not ${H.fullAt(p, tense)}`,
      );
    }
    assert.ok(S.emptyAt(0) > 0.999 && S.emptyAt(100) < 0.005);
    // One pressure for both rows, and as many empty in each.
    for (const course of EIGHTHS.filter((c) => c >= 1.75 && c <= 6)) {
      const [a, b] = S.ROWS.map(
        (r) =>
          /^(all 66 hold oxygen|\d+ of 66 empty)/.exec(
            written(course, `${r}Hemoglobin/following`),
          )?.[1],
      );
      assert.ok(a !== undefined, `${course}`);
      assert.equal(a, b, `${course}`);
    }
  });

  void test("who counts the molecules with no full lobe gets the caption's number, in both rows", () => {
    const [none, one] = [H.HUE.empty, H.HUE.full].map((c) =>
      formatColor(parseColor(c)),
    );
    for (const course of [2, 3, 4, 5, 6]) {
      for (const row of S.ROWS) {
        const lobes = new Map<string, number[]>();
        const drawn = new Map<string, Vec[][]>();
        const joined = new Set<string>();
        for (const m of of(course, `${row}Hemoglobin`, "many")) {
          const keys = m.key.split("/");
          const j = keys.find((k) => /^m\d+$/.test(k))!;
          const full = keys.includes("fullLobes");
          assert.equal(formatColor(m.fill!), full ? one : none, m.key);
          const dots = outlines(m).map((o) => [...o]);
          const n = dots.length;
          drawn.set(j, [...(drawn.get(j) ?? []), ...dots]);
          const [f, e] = lobes.get(j) ?? [0, 0];
          lobes.set(j, full ? [f! + n, e!] : [f!, e! + n]);
          if (keys.includes("fiber")) {
            joined.add(j);
          }
        }
        assert.equal(lobes.size, S.MANY);
        assert.ok([...lobes.values()].every(([f, e]) => f! + e! === 4));
        const empty = [...lobes].filter(([, [f]]) => f === 0);
        const stuck = [...joined];
        const said = written(course, `${row}Hemoglobin/following`);
        const counted =
          empty.length === 0
            ? "all 66 hold oxygen"
            : `${empty.length} of 66 empty, ${stuck.length || "none"} joined`;
        assert.ok(said.includes(counted), `${course} ${row}: not ${counted}`);
        assert.ok(stuck.every((j) => lobes.get(j)![0] === 0));
        // Each is apart from the next, but for those in the fiber.
        const all = [...drawn].map(([j, dots]) => ({
          j,
          dots: dots.map((o) => {
            const [x, y] = [span([o], 0), span([o], 1)];
            return { at: [x[0] + x[1], y[0] + y[1]], r: (x[1] - x[0]) / 2 };
          }),
        }));
        for (const [i, a] of all.entries()) {
          for (const b of all.slice(i + 1)) {
            const apart = a.dots.every((d) =>
              b.dots.every(
                (e) =>
                  Math.hypot(d.at[0]! - e.at[0]!, d.at[1]! - e.at[1]!) / 2 >
                  d.r + e.r,
              ),
            );
            const both = joined.has(a.j) && joined.has(b.j);
            assert.ok(apart || both, `${course} ${row}: ${a.j} on ${b.j}`);
          }
        }
      }
    }
  });

  void test("at 1 only the changed three are left, over the sixth bead and tied to it", () => {
    assert.doesNotMatch(written(1), /Met|His|Lys|cut off/);
    for (const [row, own, acid] of [
      ["usualHemoglobin", "glutamicAcid", "Glu"],
      ["sickleHemoglobin", "valine", "Val"],
    ] as const) {
      assert.ok(written(1, `${row}/letters/gene`).endsWith(acid));
      const middle = (...keys: string[]): number => {
        const [a, b] = span(loops(1, row, ...keys), 0);
        return (a + b) / 2;
      };
      const bead = middle("betaChain", own, "dot");
      assert.ok(Math.abs(middle("changedLetter", "frame") - bead) < 0.01);
      assert.ok(Math.abs(middle("betaChain", "lead") - bead) < 0.01);
      // Five beads before it in its line, the first one's.
      const [top] = span(loops(1, row, "betaChain", own, "dot"), 1);
      const before = loops(1, row, "betaChain", "beads").filter(
        (o) => span([o], 1)[1] > top && span([o], 0)[1] < bead,
      );
      assert.equal(before.length, S.SIXTH - 1);
    }
  });

  void test("no molecule with oxygen on is in a fiber, and ordinary hemoglobin never joins one", () => {
    for (let p = 0; p <= 100; p += 0.25) {
      for (const j of ALL) {
        assert.equal(S.joined("usual", j, p), 0);
        if (S.joined("sickle", j, p) > 0) {
          assert.equal(S.holds(j, p), 0, `${j} at ${p}`);
          assert.equal(S.emptied(j, p), 1, `${j} at ${p}`);
        }
      }
    }
    for (const course of EIGHTHS) {
      assert.equal(of(course, "usualHemoglobin", "fiber").length, 0);
      assert.equal(of(course, "usualHemoglobin", "cellFibers").length, 0);
    }
  });

  void test("fibers grow as oxygen leaves and come apart as it returns, by the pressure alone", () => {
    const fibers = (c: number): number => S.inFibers("sickle", S.pressureAt(c));
    assert.deepEqual([fibers(2), fibers(5), fibers(6)], [0, 0, 0]);
    assert.ok(fibers(3) > 0 && fibers(3) < 0.12);
    assert.ok(fibers(4) > 0.35);
    for (const [a, b, up] of [
      [2, 4, 1],
      [4, 5, -1],
    ] as const) {
      for (let c = a; c < b; c += 1 / 16) {
        assert.ok(up * (fibers(c + 1 / 16) - fibers(c)) >= 0, `${c}`);
      }
    }
    // The drawn fiber is there with it, and gone with it.
    assert.deepEqual(
      [2, 3, 4, 5, 6].map((c) => of(c, "sickleHemoglobin", "fiber").length > 0),
      [false, true, true, false, false],
    );
    // From 5 to 6 it goes down and up more than once.
    const way = Array.from({ length: 65 }, (_, i) => fibers(5 + i / 64));
    const peaks = way.filter(
      (f, i) => i > 0 && f > way[i - 1]! && f >= (way[i + 1] ?? 0),
    );
    assert.equal(peaks.length, 2);
  });

  void test("valine is in its neighbor's pocket when that is open, and the charged one stays out", () => {
    const gap = (row: S.Row, c: number): number => {
      const [one, two] = S.pairAt(row, S.pressureAt(c));
      const right = H.chainAt(2, one)[0][0] + H.CHAIN * one.size;
      return H.chainAt(3, two)[0][0] - H.CHAIN * two.size - right;
    };
    for (const c of [3, 4]) {
      assert.ok(gap("sickle", c) < 0.05, `${gap("sickle", c)}`);
      assert.ok(gap("usual", c) > 0.3);
      assert.equal(of(c, "usualHemoglobin", "valinePocket", "hole").length, 1);
    }
    for (const c of [2, 5, 6]) {
      assert.ok(Math.abs(gap("sickle", c) - gap("usual", c)) < 1e-9);
      assert.ok(gap("sickle", c) > 0.3);
      assert.equal(of(c, "valinePocket").length, 0, `${c}`);
    }
  });

  void test("the cell bends with the fibers and goes round again, and after many rounds it doesn't", () => {
    const bent = [2, 3, 4, 5, 6].map((c) => S.bentAt("sickle", c));
    assert.equal(bent[0], 0);
    assert.ok(bent[1]! < 0.1);
    assert.equal(bent[2], 1);
    assert.equal(bent[3], 0);
    assert.ok(bent[4]! > 0.6 && bent[4]! < 1);
    // Bent then with no fiber in it.
    assert.equal(of(6, "sickleHemoglobin", "cellFibers").length, 0);
    assert.ok(EIGHTHS.every((c) => S.bentAt("usual", c) === 0));
    assert.match(written(5, "sickleHemoglobin"), /round/);
    assert.match(written(6, "sickleHemoglobin"), /bent$/);
  });

  void test("in the small vessel ordinary cells pass and stiff ones stop, all within its walls", () => {
    const vessel = (row: string, c: number): Vec[][] =>
      loops(c, row, "vessel", "body");
    // The narrow part is narrower than a round cell.
    assert.ok(S.halfHeight(2) < S.CELL);
    assert.ok(span(vessel("usualHemoglobin", 7), 0)[1] > 5);
    assert.ok(span(vessel("sickleHemoglobin", 7), 0)[1] < 0);
    for (const c of [6.5, 6.625, 6.75, 6.875, 7]) {
      const cells = S.lodging(c).map((q) =>
        S.cellOutline(q.at, S.CELL, q.bent, q.turn),
      );
      const round = S.passing(1).map((q) => S.folded(q.at));
      for (const all of [cells, round]) {
        for (const [i, o] of all.entries()) {
          for (const [x, y] of o) {
            // It may press the wall's inner edge, half the wall's width in.
            assert.ok(Math.abs(y) < S.halfHeight(x) + 0.04, `${c} ${i}`);
          }
          for (const q of all.slice(i + 1)) {
            assert.ok(!q.some((p) => inside(o, p)), `${c}: ${i} on another`);
          }
        }
      }
    }
    assert.match(written(7), /10 to 20 days, not 120/);
  });

  void test("no line of words touches another or a shape", () => {
    for (const course of EIGHTHS) {
      const { marks } = draw(USE, { course });
      const boxes = lines(S.drawSickleCell({ course }))
        // The gene's letters are on their blocks.
        .filter(([key]) => !key.includes("/letter"))
        .map(([key]) => {
          const o = marks
            .filter((m) => m.key.startsWith(`n${key}/`))
            .flatMap(outlines);
          assert.ok(o.length > 0, `${course}: ${key} isn't drawn`);
          return { key, x: span(o, 0), y: span(o, 1) };
        });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[0] > b.x[1] ||
              b.x[0] > a.x[1] ||
              a.y[0] > b.y[1] ||
              b.y[0] > a.y[1],
            `${course}: ${a.key} on ${b.key}`,
          );
        }
      }
      const shapes = [
        ["body"],
        ["emptyLobes"],
        ["fullLobes"],
        ["beads"],
        ["dot"],
        ["valinePocket"],
        ["frame"],
        ["wall"],
        ["pressure", "rim"],
        ...["A", "T", "G", "C"].map((l) => [`cells${l}`]),
      ].flatMap((k) => loops(course, ...k).flat());
      for (const a of boxes) {
        for (const p of shapes) {
          assert.ok(
            p[0] < a.x[0] || p[0] > a.x[1] || p[1] < a.y[0] || p[1] > a.y[1],
            `${course}: ${a.key} on a shape at ${p.join(" ")}`,
          );
        }
      }
    }
  });

  void test("its words are plain about the cells, and name no treatment", () => {
    const said = EIGHTHS.map((c) => written(c)).join(" ");
    assert.doesNotMatch(
      said,
      /abnormal|normal|bad|faulty|defect|broken|sick\b|suffer|victim|attack|danger/i,
    );
    assert.doesNotMatch(said, /treat|cure|drug|transplant|therapy|medicine/i);
  });
});
