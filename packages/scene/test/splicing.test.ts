/**
 * How mRNA splicing works (src/splicing.ts): one copy of a gene cut down
 * to its exons by the spliceosome, its first intron up close, and the same
 * gene spliced another way; each mRNA exactly the exons kept, in order,
 * as long as they are; each line from an exon to the next one kept; each
 * bead as wide as the letters it is read from; and no word on another.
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
  refusalsAstray,
  words,
} from "./drawn.ts";
import { BASE_COLORS, RNA_COLOR } from "../src/dna.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as F from "../src/splicing.ts";

const USE = "Splicing";
const WHOLE = counts(F.LAST);
const EIGHTHS = counts(F.LAST, 8);
const frameAt = (course: number): ReturnType<typeof draw> =>
  draw(USE, { course });
const wordsAt = (course: number): Map<string, string> =>
  words(F.drawSplicing({ course }));
const all = (course: number): string[] => [...wordsAt(course).values()];
const of = (course: number, ...within: readonly string[]): Mark[] =>
  frameAt(course).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (course: number, ...within: readonly string[]): Vec[][] =>
  of(course, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const dist = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const centerOf = (ls: readonly (readonly Vec[])[]): Vec => {
  const [x0, x1] = span(ls, 0);
  const [y0, y1] = span(ls, 1);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};
const disc = (course: number, key: string): Vec =>
  centerOf(loops(course, key, "disc"));
const last = (m: Mark): string => m.key.split("/").at(-1) ?? "";

/** The exons a row is drawn with, left to right, and how many letters long. */
const exonsOf = (
  course: number,
  row: string,
): { n: number; x0: number; x1: number; letters: number }[] =>
  [1, 2, 3, 4]
    .map((n) => ({ n, l: loops(course, row, `exon${n}`, "body") }))
    .filter(({ l }) => l.length > 0)
    .map(({ n, l }) => {
      const [x0, x1] = span(l, 0);
      return { n, x0, x1, letters: (x1 - x0) / F.PER };
    })
    .toSorted((a, b) => a.x0 - b.x0);
const sumOf = (kept: readonly number[]): number =>
  kept.reduce((s, i) => s + F.EXONS[i]!, 0);

/** Every line of words drawn, and the box it fills. */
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
  textKeys(F.drawSplicing({ course })).flatMap((k) => {
    const l = frameAt(course)
      .marks.filter((m) => `/${m.key}/`.includes(`${k}/`))
      .flatMap(outlines);
    return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
  });
/** The thin lines that lead somewhere: a name's, and the close-up's two. */
const leadsAt = (course: number): Mark[] =>
  frameAt(course).marks.filter((m) => /Lead$|^zoom$/.test(last(m)));

void suite("how mRNA splicing works", () => {
  void test("draws with no issues and every label on its part, at every eighth of a count", () => {
    for (const course of EIGHTHS) {
      assert.deepEqual(issues(frameAt(course)), [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), [], `${course}`);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, F.LAST), []);
  });

  void test("each mRNA is exactly the exons kept, in order, end to end, as long as they are", () => {
    const check = (
      course: number,
      row: string,
      name: string,
      kept: readonly number[],
    ): void => {
      const exons = exonsOf(course, row);
      assert.deepEqual(
        exons.map((e) => e.n),
        kept.map((i) => i + 1),
        `${course} ${row}: the exons, in order`,
      );
      for (const [k, e] of exons.entries()) {
        assert.ok(near(e.letters, F.EXONS[kept[k]!]!), `${row} exon ${e.n}`);
        assert.ok(k === 0 || near(e.x0, exons[k - 1]!.x1), "end to end");
      }
      const drawn = Math.round(exons.reduce((s, e) => s + e.letters, 0));
      assert.equal(drawn, sumOf(kept));
      const n = kept.map((i) => i + 1);
      assert.equal(
        wordsAt(course).get(`${name}Sum`),
        `exons ${n.slice(0, -1).join(", ")} and ${n.at(-1)}: ${drawn} letters`,
      );
      for (const i of kept) {
        assert.equal(
          wordsAt(course).get(`${name}Length${i + 1}`),
          String(F.EXONS[i]),
        );
      }
    };
    check(4, "copyOne", "mrnaOne", F.KEPT[0]);
    check(5, "copyOne", "mrnaOne", F.KEPT[0]);
    check(5, "mrnaTwo", "mrnaTwo", F.KEPT[1]);
  });

  void test("each bead is 10 amino acids, under the 30 letters it is read from", () => {
    assert.equal(F.LETTERS_A_BEAD, 3 * F.BEAD);
    assert.match(
      wordsAt(4).get("proteinOneSum")!,
      new RegExp(`; each bead is ${F.BEAD}, read from ${3 * F.BEAD} letters$`),
    );
    const check = (course: number, row: string, protein: string): void => {
      const exons = exonsOf(course, row);
      const [x0, x1] = [exons[0]!.x0, exons.at(-1)!.x1];
      const beads = loops(course, protein, "beads")
        .map((l) => centerOf([l])[0])
        .toSorted((a, b) => a - b);
      const letters = (x1 - x0) / F.PER;
      assert.equal(beads.length * F.BEAD * 3, Math.round(letters));
      for (const [k, x] of beads.entries()) {
        assert.ok(
          near((x - x0) / F.PER, (k + 0.5) * F.LETTERS_A_BEAD, 1e-3),
          `${protein} bead ${k + 1}`,
        );
      }
      assert.match(
        wordsAt(course).get(`${protein}Sum`)!,
        new RegExp(`^about ${beads.length * F.BEAD} amino acids`),
      );
    };
    check(4, "copyOne", "proteinOne");
    check(5, "copyOne", "proteinOne");
    check(5, "mrnaTwo", "proteinTwo");
  });

  void test("a line joins each exon to the next one kept: 1-2, 2-3, 3-4; and 1-2, 2-4 past a faint exon 3", () => {
    /** The exons each line drawn goes from and to, read from where it ends. */
    const joined = (course: number, row: string): string[] => {
      const exons = exonsOf(course, row);
      return of(course, row, "joins")
        .flatMap(outlines)
        .map((l) => {
          const [a, b] = [l[0]!, l.at(-1)!].toSorted((p, q) => p[0] - q[0]);
          const from = exons.find((e) => near(e.x1, a![0]));
          const to = exons.find((e) => near(e.x0, b![0]));
          return `${from?.n}-${to?.n}`;
        });
    };
    const faint = (course: number, row: string): number[] =>
      [1, 2, 3, 4].filter(
        (n) => of(course, row, `exon${n}`, "body")[0]!.opacity < 0.5,
      );
    for (const course of [4, 5]) {
      assert.deepEqual(joined(course, "wayOne"), ["1-2", "2-3", "3-4"]);
      assert.deepEqual(faint(course, "wayOne"), []);
    }
    assert.deepEqual(joined(5, "wayTwo"), ["1-2", "2-4"]);
    assert.deepEqual(faint(5, "wayTwo"), [3]);
    // Both copies are whole, as the first was at the start.
    for (const row of ["wayOne", "wayTwo"]) {
      assert.deepEqual(exonsOf(5, row), exonsOf(0, "copyOne"));
      assert.equal(of(5, row, "breaks").length, 3);
    }
    assert.equal(of(4, "wayTwo").length, 0);
  });

  void test("at first every exon is as long as it is, every intron short and broken, and one strip to scale", () => {
    const whole = exonsOf(0, "copyOne");
    assert.deepEqual(
      whole.map((e) => Math.round(e.letters)),
      [...F.EXONS],
    );
    for (const [k, e] of whole.slice(1).entries()) {
      assert.ok(near(e.x0 - whole[k]!.x1, F.INTRON_W));
    }
    assert.equal(of(0, "copyOne", "introns", "broken").length, 3);
    // On the strip a letter is as wide in an exon as in an intron.
    const width = (l: Vec[][]): number => {
      const [a, b] = span(l, 0);
      return Math.round((b - a) / F.EVEN);
    };
    assert.deepEqual(
      F.EXONS.map((_, i) => width(loops(0, "toScale", `even${i + 1}`))),
      [...F.EXONS],
    );
    assert.deepEqual(
      loops(0, "toScale", "intronsEven").map((l) => width([l])),
      [...F.INTRONS],
    );
    assert.equal(
      wordsAt(0).get("scaleSum"),
      "420 letters of exon in all, and 4,500 of intron",
    );
  });

  void test("exons are told from introns by width and color, and from each other by shade", () => {
    const exon = of(0, "copyOne", "exon1", "body")[0]!;
    const intron = of(0, "copyOne", "intron1", "body")[0]!;
    assert.equal(F.HUE.exon, RNA_COLOR);
    assert.notEqual(F.HUE.intron, F.HUE.exon);
    const [y0, y1] = span(outlines(exon), 1);
    assert.ok(intron.width < (y1 - y0) / 3);
    assert.ok(all(0).includes("exons, kept"));
    assert.ok(all(0).includes("introns, cut out"));
    // Each exon has one shade wherever it is drawn, and a pale line at
    // each end, which parts 2 from 4, two of a shade.
    const shade = (course: number, row: string, n: number): string =>
      JSON.stringify(of(course, row, `exon${n}`, "body")[0]!.fill);
    const shades = [1, 2, 3, 4].map((n) => shade(4, "copyOne", n));
    for (const [k, s] of shades.slice(1).entries()) {
      assert.notEqual(s, shades[k]);
    }
    for (const n of F.KEPT[1].map((i) => i + 1)) {
      assert.equal(shade(5, "mrnaTwo", n), shades[n - 1]);
      assert.equal(
        of(5, "mrnaTwo", `exon${n}`, "ends").flatMap(outlines).length,
        2,
      );
    }
    assert.equal(F.HUE.guanine, BASE_COLORS.guanine);
    assert.equal(F.HUE.uracil, BASE_COLORS.uracil);
    assert.equal(F.HUE.adenine, BASE_COLORS.adenine);
  });

  void test("the close-up is about three times larger, in the lower half, and its lines come from what it shows", () => {
    assert.ok(F.ZOOM >= 2.8 && F.ZOOM <= 3.4);
    for (const course of [1, 2, 3]) {
      const [y0, y1] = span(loops(course, "exonBefore", "body"), 1);
      assert.ok(near((y1 - y0) / F.EXON_H, F.ZOOM));
      // Below the middle of the whole drawing.
      assert.ok(y1 < (F.SPLICING_BOUNDS[1] + F.SPLICING_BOUNDS[3]) / 2);
      const [first, second] = exonsOf(course, "copyOne");
      const [left, right] = loops(course, "closeUp", "zoom");
      const [a, b] = [left![0]![0], right![0]![0]];
      assert.ok(a > first!.x0 && a < first!.x1, `${course}: from exon 1`);
      assert.ok(b > second!.x0 && b < second!.x1, `${course}: to exon 2`);
      assert.ok(
        near(left!.at(-1)![0], span(loops(course, "exonBefore", "body"), 0)[0]),
      );
      assert.ok(
        near(right!.at(-1)![0], span(loops(course, "exonAfter", "body"), 0)[1]),
      );
    }
    assert.equal(of(0, "closeUp").length, 0);
    assert.equal(of(4, "closeUp").length, 0);
  });

  void test("the spliceosome surrounds the intron, U1 on its start and U2 on its branch point, the strand on top", () => {
    const body = of(1, "rest", "body")[0]!;
    const strand = of(1, "closeUp", "intron", "body")[0]!;
    for (const p of outlines(strand).flat()) {
      assert.ok(covers(body, p), `the strand at ${p[0]}`);
    }
    // Above the strand as below it, not hung under.
    const [y0, y1] = span(outlines(body), 1);
    assert.ok(y1 - F.Y_CLOSE > 1 && F.Y_CLOSE - y0 > 1);
    const u1 = of(1, "u1", "body")[0]!;
    const u2 = of(1, "u2", "body")[0]!;
    assert.ok(
      covers(u1, disc(1, "startG")) &&
        covers(u1, disc(1, "startU")) &&
        !covers(u1, disc(1, "branchA")),
    );
    assert.ok(covers(u2, disc(1, "branchA")) && !covers(u2, disc(1, "startU")));
    const { marks } = frameAt(1);
    for (const under of [body, u1, u2]) {
      assert.ok(marks.indexOf(strand) > marks.indexOf(under));
    }
    // Each name on its own ball, with no strand over it.
    for (const [name, ball] of [
      ["u1", u1],
      ["u2", u2],
    ] as const) {
      const ink = loops(1, `${name}Name`).flat();
      assert.ok(ink.length > 0 && ink.every((p) => covers(ball, p)));
      assert.ok(ink.every((p) => p[1] > F.Y_CLOSE + F.LETTER_R));
    }
    // U1 has left before the first cut, and all of it by the end.
    assert.equal(of(2, "u1").length, 0);
    assert.equal(of(2, "u2", "body").length, 1);
    assert.equal(of(0, "spliceosome").length, 0);
    assert.equal(of(3, "spliceosome").length, 0);
  });

  void test("a clear stretch of strand lies between the branch point's A and the AG at the intron's end", () => {
    for (const course of [1, 2, 3]) {
      const [a, end] = [disc(course, "branchA"), disc(course, "endA")];
      const clear = end[0] - a[0] - 2 * F.LETTER_R;
      assert.ok(clear > 2 * F.LETTER_R, `${course}: ${clear}`);
      const strand = of(course, "closeUp", "intron", "body")[0]!;
      const [y0, y1] = span(outlines(strand), 1);
      assert.ok(a[1] >= y0 && a[1] <= y1);
      assert.ok(disc(course, "endG")[0] > end[0]);
    }
  });

  void test("the intron's start leaves the exon and joins the A: a loop with a tail, as long as it was", () => {
    const strand = (course: number): Vec[] =>
      outlines(of(course, "closeUp", "intron", "body")[0]!)[0]!;
    const long = (l: Vec[]): number =>
      l.slice(1).reduce((s, q, i) => s + dist(l[i]!, q), 0);
    const exonEnd = span(loops(1, "exonBefore", "body"), 0)[1];
    assert.ok(near(strand(1)[0]![0], exonEnd), "attached at 1");
    const a = disc(2, "branchA");
    assert.ok(dist(strand(2)[0]!, a) < 1e-6, "its start on the A at 2");
    assert.ok(
      near(strand(2).at(-1)![0], span(loops(2, "exonAfter", "body"), 0)[0]),
      "its tail still on exon 2",
    );
    assert.ok(near(long(strand(2)), long(strand(1)), 0.02));
    // The G at the start is beside the A, and at every moment no letter
    // lies on another.
    assert.ok(dist(disc(2, "startG"), a) < 2.3 * F.LETTER_R);
    for (const course of EIGHTHS.filter((c) => c >= 0.5 && c <= 3.125)) {
      const at = F.lettersAt(F.closeIntron(course)).map((l) => l.at);
      for (const [i, p] of at.entries()) {
        for (const q of at.slice(i + 1)) {
          assert.ok(dist(p, q) > 1.9 * F.LETTER_R, `${course}: two letters`);
        }
      }
    }
    assert.equal(wordsAt(2).get("joinSaid"), "its start joins the A");
    // At 3 it is let go, and the exons are joined, up close as on the copy.
    const joined = span(loops(3, "exonAfter", "body"), 0);
    assert.ok(near(span(loops(3, "exonBefore", "body"), 0)[1], joined[0]));
    assert.ok(span([strand(3)], 0)[0] > joined[1], "clear of the exons");
    const e = exonsOf(3, "copyOne");
    assert.ok(near(e[1]!.x0, e[0]!.x1));
  });

  void test("each step names only what is new", () => {
    const named = (course: number): string[] =>
      [...wordsAt(course).keys()]
        .filter((k) => of(course, `${k}Lead`).length > 0)
        .toSorted();
    assert.deepEqual(named(0), ["exonsSaid", "intronsSaid"]);
    assert.deepEqual(named(1), [
      "branchSaid",
      "endSaid",
      "restSaid",
      "startSaid",
    ]);
    assert.deepEqual(named(2), ["joinSaid"]);
    assert.deepEqual(named(3), ["joinedSaid", "letGoSaid"]);
    assert.deepEqual(named(4), []);
    assert.deepEqual(named(5), []);
  });

  void test("no word touches another, at every eighth of a count", () => {
    const LINES = ["title", "said", "saidToo"];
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
    }
  });

  void test("no lead line crosses a word or another lead, at every eighth of a count", () => {
    const segs = (m: Mark): [Vec, Vec][] =>
      outlines(m).flatMap((l) =>
        l.slice(1).map((q, i): [Vec, Vec] => [l[i]!, q]),
      );
    const cross = ([a, b]: [Vec, Vec], [c, d]: [Vec, Vec]): boolean => {
      const side = (p: Vec, q: Vec, r: Vec): number =>
        (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      return (
        side(a, b, c) * side(a, b, d) < -1e-12 &&
        side(c, d, a) * side(c, d, b) < -1e-12
      );
    };
    for (const course of EIGHTHS) {
      const leads = leadsAt(course);
      assert.ok(leads.length > 0 || ![0, 1, 2, 3].includes(course));
      for (const [i, lead] of leads.entries()) {
        const points = segs(lead).flatMap(([p, q]) =>
          counts(1, 20).map((t): Vec => [
            p[0] + (q[0] - p[0]) * t,
            p[1] + (q[1] - p[1]) * t,
          ]),
        );
        for (const b of boxes(course)) {
          assert.ok(
            !points.some(
              ([x, y]) =>
                x > b.x[0] - 0.02 &&
                x < b.x[1] + 0.02 &&
                y > b.y[0] - 0.02 &&
                y < b.y[1] + 0.02,
            ),
            `${course}: ${lead.key} crosses ${b.k}`,
          );
        }
        for (const other of leads.slice(i + 1)) {
          assert.ok(
            !segs(lead).some((s) => segs(other).some((t) => cross(s, t))),
            `${course}: ${lead.key} crosses ${other.key}`,
          );
        }
      }
    }
  });

  void test("every exon of a copy keeps its number while its mRNA comes out of it", () => {
    for (const course of EIGHTHS.filter((c) => c >= 4.25)) {
      const { marks } = frameAt(course);
      for (const n of [1, 2, 3, 4]) {
        const number = marks.findLastIndex((m) =>
          `/${m.key}/`.includes(`/wayTwoCopy/all/exon${n}/`),
        );
        const at = centerOf(loops(course, "wayTwo", `exon${n}`, "body"));
        assert.ok(
          !marks.some(
            (m, k) => k > number && m.opacity > 0.05 && covers(m, at),
          ),
          `${course}: exon ${n}`,
        );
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
    const [x0, y0, x1, y1] = F.SPLICING_BOUNDS;
    for (const course of WHOLE) {
      assert.ok(Math.min(...sizes(F.drawSplicing({ course }))) >= 0.24);
      const drawn = frameAt(course).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1);
    }
  });

  void test("the words: a step to each count, said to be simplified, and nothing on editing or making a sequence", () => {
    for (const course of WHOLE) {
      const title = wordsAt(course).get("title")!;
      assert.equal(title, F.SAID[course]![0], `${course}`);
      if (course > 0) {
        assert.ok(title.startsWith(`${course}. `), title);
      }
    }
    assert.match(
      F.SAID[0]!.join(" "),
      /Simplified: introns are often far longer than exons/,
    );
    assert.match(F.SAID[4]!.join(" "), /Simplified: here every letter is read/);
    assert.match(wordsAt(0).get("letters")!, /in this example/);
    const everything = counts(F.LAST, 4).flatMap(all).join(" ");
    assert.doesNotMatch(everything, /edit|CRISPR|design|synthesi|engineer/i);
  });
});
