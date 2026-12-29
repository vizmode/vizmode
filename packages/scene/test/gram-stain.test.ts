/**
 * The two kinds of bacterial wall and the Gram stain (src/gram-stain.ts):
 * every layer as thick as it was measured, on one scale; the violet held
 * by the thick wall and lost by the thin one, and each cell's color what
 * its envelope holds; color and shape two separate things; what is hedged;
 * nothing on growing or handling bacteria; and no word on another.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as F from "../src/gram-stain.ts";
import type { Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "GramStain";
type At = readonly [F.GramView, number];
const STEPS: At[] = F.GRAM_VIEWS.flatMap((shows) =>
  counts(F.LAST[shows]).map((step): At => [shows, step]),
);
const EIGHTHS: At[] = F.GRAM_VIEWS.flatMap((shows) =>
  counts(F.LAST[shows], 8).map((step): At => [shows, step]),
);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] =>
  F.drawGramStain({ shows, step });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const tall = (ls: readonly (readonly Vec[])[]): number => {
  const [a, b] = span(ls, 1);
  return b - a;
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const WALLS: At = ["walls", 0];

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
const boxes = (at: At): Box[] =>
  textKeys(elsAt(at)).flatMap((k) => {
    const l = frameAt(at)
      .marks.filter((m) => `/${m.key}/`.includes(`${k}/`))
      .flatMap(outlines);
    return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
  });

void suite("the two kinds of bacterial wall, and the Gram stain", () => {
  void test("draws with no issues and every label on its part, at every eighth of a step", () => {
    for (const at of EIGHTHS) {
      const [shows, step] = at;
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
      if (Number.isInteger(step)) {
        const props = { shows, step };
        const c = STANDARD_COMPONENTS.get(USE)!;
        const anchors = c.anchors!(c.props.parse(props), {} as never);
        assert.ok(Object.keys(anchors).length > 0);
        for (const [part, p] of Object.entries(anchors)) {
          const { marks } = frameAt(at);
          const i = marks.findLastIndex(
            (m) => m.key.split("/").includes(part) && covers(m, p),
          );
          assert.ok(i >= 0, `${at.join(" ")}: ${part} has no ink there`);
          const over = marks
            .slice(i + 1)
            .find((m) => m.opacity > 0.5 && covers(m, p));
          assert.equal(over?.key, undefined, `${at.join(" ")}: ${part}`);
        }
      }
    }
  });

  void test("a step past a view's last is refused by name, and an absent part says where it is", () => {
    const c = STANDARD_COMPONENTS.get(USE)!;
    for (const shows of F.GRAM_VIEWS) {
      assert.match(
        issues(draw(USE, { shows, step: F.LAST[shows] + 1 }))[0]!,
        new RegExp(
          `"shows": "${shows}", "step" goes from 0 to ${F.LAST[shows]}`,
        ),
      );
    }
    const drawn = new Map<string, Set<string>>();
    for (const [shows, step] of STEPS) {
      const keys = frameAt([shows, step]).marks.flatMap((m) =>
        m.key.split("/"),
      );
      const set = drawn.get(shows) ?? new Set<string>();
      keys.forEach((k) => set.add(k));
      drawn.set(shows, set);
    }
    for (const [shows, step] of STEPS) {
      const absent = c.absent!(c.props.parse({ shows, step }), {} as never);
      for (const [part, why] of Object.entries(absent)) {
        const view = /"shows": "(\w+)"/.exec(why)![1]!;
        assert.ok(drawn.get(view)!.has(part), `${part}: ${why}`);
      }
    }
  });

  void test("each layer is as thick as it was measured, all on one scale", () => {
    const check = (at: At, key: string, e: F.Envelope): void => {
      const wall = loops(at, key, "peptidoglycan", "body");
      assert.ok(near(tall(wall) / F.NM, e.peptidoglycan), `${key}: its wall`);
      const membrane = loops(at, key, "membrane");
      assert.ok(near(tall(membrane) / F.NM, F.MEMBRANE, 0.35), key);
      const gap = (span(wall, 1)[0] - span(membrane, 1)[1]) / F.NM;
      assert.ok(near(gap, e.under, 0.35), `${key}: ${gap} under its wall`);
      const outer = loops(at, key, "outerMembrane");
      assert.equal(outer.length > 0, e.over !== undefined, key);
      if (e.over !== undefined) {
        assert.ok(near(tall(outer) / F.NM, F.MEMBRANE, 0.35));
        const between = (span(outer, 1)[0] - span(membrane, 1)[1]) / F.NM;
        assert.ok(near(between, 24, 0.5), `${between} between its membranes`);
      }
      assert.equal(
        of(at, key, "teichoicAcids").length > 0,
        e.over === undefined,
      );
      assert.equal(
        of(at, key, "lipopolysaccharide").length > 0,
        e.over !== undefined,
      );
    };
    const { subtilis, aureus, coli } = F.ENVELOPES;
    check(WALLS, "positive", subtilis);
    check(WALLS, "negative", coli);
    check(["walls", 1], "subtilis", subtilis);
    check(["walls", 1], "aureus", aureus);
    check(["walls", 1], "coli", coli);
    assert.deepEqual(
      [
        subtilis.under,
        subtilis.peptidoglycan,
        aureus.under,
        aureus.peptidoglycan,
      ],
      [22, 33, 16, 19],
    );
    assert.ok(coli.peptidoglycan >= 3 && coli.peptidoglycan <= 7);
    assert.ok(coli.under >= 14 && coli.under <= 16);
    // The bar is ten of the same nanometers, and the words the same numbers.
    assert.ok(near(tall(loops(WALLS, "scale")) / F.NM, 10));
    const said = [...wordsAt(WALLS).values()];
    assert.ok(said.includes("peptidoglycan, 33 nm"));
    assert.ok(said.includes("a space, 22 nm"));
    assert.ok(said.includes("peptidoglycan, 3 to 7 nm"));
    assert.ok(said.includes("periplasm, about 24 nm"));
    const three = [...wordsAt(["walls", 1]).values()];
    for (const s of ["33 nm", "19 nm", "3 to 7 nm"]) {
      assert.ok(three.includes(s), s);
    }
  });

  void test("violet goes into both, the thick wall holds it, the thin one loses it and shows the pink", () => {
    const violet = (step: number, part: string): number =>
      loops(["stain", step], part, "violet").length;
    const [body] = of(["stain", 4], "positive", "peptidoglycan", "body");
    // Held in the wall, as many at each step from the first.
    const held = [1, 2, 3, 4].map((s) => violet(s, "held"));
    assert.ok(held[0]! > 20 && held.every((n) => n === held[0]));
    for (const l of loops(["stain", 4], "held", "violet")) {
      const [x, y] = [span([l], 0), span([l], 1)];
      assert.ok(covers(body!, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]));
    }
    // In the other, there until the rinse, and gone after it.
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((s) => violet(s, "washedOut") > 0),
      [false, true, true, false, false],
    );
    // Iodine from the second step, pink in both at the last alone.
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((s) => of(["stain", s], "specks").length > 0),
      [false, false, true, true, true],
    );
    for (const part of ["pinkInThick", "pinkInThin"]) {
      assert.deepEqual(
        [0, 1, 2, 3, 4].map((s) => of(["stain", s], part).length > 0),
        [false, false, false, false, true],
        part,
      );
    }
    // The rinse breaks the outer membrane, not the inner nor the wall.
    const heads = (s: number): number =>
      loops(["stain", s], "negative", "outerMembrane", "headsOut").length;
    assert.ok(heads(3) < heads(2) / 3 && heads(3) > 0);
    for (const part of ["membrane", "peptidoglycan"]) {
      assert.equal(
        loops(["stain", 3], "negative", part).length,
        loops(["stain", 2], "negative", part).length,
        part,
      );
    }
  });

  void test("each whole cell has the color its envelope's dye gives it, and the word for it", () => {
    const { clear, violet, pink } = F.HUE;
    const want = {
      positive: [clear, violet, violet, violet, violet],
      negative: [clear, violet, violet, clear, pink],
    };
    const word = {
      positive: [
        "no color",
        "violet",
        "violet",
        "still violet",
        "still violet",
      ],
      negative: ["no color", "violet", "violet", "no color", "pink"],
    };
    for (const kind of ["positive", "negative"] as const) {
      for (const step of counts(4)) {
        assert.equal(
          F.colorOf(kind, step).toLowerCase(),
          want[kind][step],
          `${kind} ${step}`,
        );
        assert.equal(
          wordsAt(["stain", step]).get(`${kind}Look`),
          word[kind][step],
        );
      }
    }
  });

  void test("color and shape are two things: all four pairs are there, seen, named and sorted", () => {
    assert.equal(new Set(F.FOUR.map((f) => `${f.violet} ${f.round}`)).size, 4);
    const wide = (l: Vec[]): number => {
      const c: Vec = [
        l.reduce((s, p) => s + p[0], 0) / l.length,
        l.reduce((s, p) => s + p[1], 0) / l.length,
      ];
      const d = l.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]));
      return Math.max(...d) / Math.min(...d);
    };
    for (const f of F.FOUR) {
      for (const [at, key] of [
        [["seen", 0], f.key],
        [["seen", 1], `${f.key}Four`],
        [["use", 0], `${f.key}Few`],
      ] as const) {
        const cells = loops(at, key);
        assert.ok(cells.length > 1, key);
        for (const cell of cells) {
          assert.equal(wide(cell) < 1.2, f.round, `${key}: its shape`);
        }
      }
      assert.ok([...wordsAt(["seen", 1]).values()].includes(f.name));
    }
    // One fill to each color, wherever it is.
    const fill = (at: At, key: string): string =>
      JSON.stringify(of(at, key)[0]!.fill);
    assert.equal(
      fill(["seen", 0], "violetRound"),
      fill(["seen", 0], "violetRod"),
    );
    assert.equal(fill(["seen", 0], "pinkRound"), fill(["seen", 0], "pinkRod"));
    assert.notEqual(
      fill(["seen", 0], "violetRod"),
      fill(["seen", 0], "pinkRod"),
    );
  });

  void test("says what varies, what is still studied and which don't stain clearly, and nothing on handling them", () => {
    assert.match(F.SAID.walls[1]!.join(" "), /differs from kind to kind/);
    assert.match(
      F.SAID.stain[3]!.join(" "),
      /where in the cell the violet is held is still studied/,
    );
    // What matters for reading it is in the picture: what isn't to scale,
    // and that the dots are a sketch, at every step that has them.
    for (const step of [0, 1]) {
      assert.match(
        wordsAt(["walls", step]).get("toScale")!,
        /^Heights are to scale.*Widths aren't/,
      );
    }
    assert.equal(wordsAt(["stain", 0]).get("sketch"), undefined);
    for (const step of [1, 2, 3, 4]) {
      assert.match(
        wordsAt(["stain", step]).get("sketch")!,
        /How many there are, and just where they sit, is a sketch/,
      );
    }
    const unclear = [...wordsAt(["use", 1]).values()].join(" ");
    for (const s of ["mycoplasmas", "mycobacteria", "archaea", "as they age"]) {
      assert.ok(unclear.includes(s), s);
    }
    assert.match(F.SAID.use[1]!.join(" "), /10 to 30 of 100 cells/);
    const everything = STEPS.flatMap((at) => [...wordsAt(at).values()]).join(
      " ",
    );
    assert.doesNotMatch(
      everything,
      /\b(grow a|culture|agar|incubat|slide|flame|heat|minutes?|seconds?|ml|mL|percent|drops?|resistan|antibiotic|treat|dose|virulen)/i,
    );
  });

  void test("no word touches another, and no shape lies on one, at every eighth of a step", () => {
    const LINES = ["title", "said", "saidToo"];
    for (const at of EIGHTHS) {
      const all = boxes(at);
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
            `${at.join(" ")}: ${a.k} close to ${b.k}`,
          );
        }
      }
      const shapes = frameAt(at).marks.filter(
        (m) =>
          m.fill !== null &&
          m.opacity > 0.05 &&
          !textKeys(elsAt(at)).some((k) => `/${m.key}/`.includes(`${k}/`)),
      );
      for (const b of all) {
        for (const m of shapes) {
          for (const u of counts(1, 6)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
              ];
              assert.ok(!covers(m, p), `${at.join(" ")}: ${m.key} on ${b.k}`);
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
    const [x0, y0, x1, y1] = F.GRAM_BOUNDS;
    for (const at of EIGHTHS) {
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });
});
