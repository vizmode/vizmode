/**
 * How to read a tree of life (tree-of-life.ts): turning branches about
 * their forks changes the page and no pair's shared fork, read off the
 * lines alone; each fork is at its date; the letters marked are those
 * that differ, and give the tree drawn; a group holds an ancestor and
 * all that came from it; and the animals are the library's own.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import * as E from "../src/tree-of-life.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { KIN } from "../src/tree-of-life-kin.ts";
import type { Kin } from "../src/tree-of-life-kin.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "TreeOfLife";
type Shown = Partial<E.TreeBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "build"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.TreeView, each: number): Shown[] =>
  along(0, E.LAST[shows], E.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = E.TREE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.TREE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.TreeBuild => ({
  shows: "build",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawTreeOfLife(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, p).marks;
  drawn.set(name(p), had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How near two outlines come, or none where their boxes are well apart. */
const closest = (a: readonly Vec[], b: readonly Vec[]): number => {
  const gap = ([0, 1] as const).map((d) => {
    const [p, q] = [span(a, d), span(b, d)];
    return Math.max(p[0] - q[1], q[0] - p[1], 0);
  });
  return Math.hypot(...gap) > 0.3
    ? Infinity
    : Math.min(...a.map((q) => Math.min(...b.map((v) => apart(q, v)))));
};
const texts = (all: readonly Element[], at = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    if (e.kind === "group") {
      return texts(e.children, key);
    }
    return e.kind === "text" ? [[key, String(e.text)]] : [];
  });
const written = (p: Shown, part = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(part))
    .map(([, s]) => s)
    .join(" ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

void suite("how to read a tree of life", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  const pairs = <T>(all: readonly T[]): [T, T][] =>
    all.flatMap((a, i) => all.slice(i + 1).map((b): [T, T] => [a, b]));

  void test("a branch turned around its fork changes who is beside whom, and no pair's shared fork", () => {
    const tips = E.tipsOf(E.WHOLE);
    /** The latest fork two tips share, read off the lines alone: walked back from each until the two walks meet. */
    const met = (l: E.Laid, a: string, b: string): Vec => {
      const back = (tip: string): Vec[] => {
        const out: Vec[] = [];
        let at = l.tips.find((t) => t.tip === tip)!.at;
        for (;;) {
          const line = l.branches.find((x) => apart(x.line.at(-1)!, at) < 1e-9);
          if (line === undefined) {
            return out;
          }
          at = line.line[0]!;
          out.push(at);
        }
      };
      const other = back(b);
      return back(a).find((p) => other.some((q) => apart(p, q) < 1e-9))!;
    };
    for (const step of [0, 0.3, 0.7, 1, 1.6, 2, 2.4, 3]) {
      const l = E.turnedTree(step);
      for (const [a, b] of pairs(tips)) {
        const f = E.shared(E.WHOLE, a, b);
        assert.ok(
          near(met(l, a, b)[0], E.agoAt(f.at)),
          `${step}: ${a} and ${b}`,
        );
      }
    }
    // The page changes all the same.
    const order = (step: number): string =>
      [...E.turnedTree(step).tips]
        .sort((a, b) => b.at[1] - a.at[1])
        .map((t) => t.tip)
        .join(" ");
    assert.equal(new Set([0, 1, 2, 3].map(order)).size, 4);
    assert.deepEqual(E.besideSalmon(0), ["frog", "shark"]);
    assert.deepEqual(E.besideSalmon(2), ["frog"]);
    // And the tips keep to their rows.
    for (const step of [0, 1, 2, 3]) {
      const ys = E.turnedTree(step)
        .tips.map((t) => t.at[1])
        .toSorted((a, b) => b - a);
      assert.ok(ys.slice(1).every((y, i) => near(ys[i]! - y, 0.745, 1e-6)));
    }
    const [near1, far] = [
      E.shared(E.WHOLE, "salmon", "human"),
      E.shared(E.WHOLE, "salmon", "shark"),
    ];
    assert.ok(near1.at < far.at);
    for (const step of [0, 1, 2, 3]) {
      const said = written({ shows: "turn", step });
      assert.match(said, /salmon and you: one line until 435 million/);
      assert.match(said, /salmon and shark: one line until 463 million/);
    }
  });

  void test("each fork is at its date, inside its range, and everything alive ends now", () => {
    const p: Shown = { shows: "build" };
    for (const [fork, { at, from, to }] of Object.entries(E.DATES)) {
      assert.ok(from < at && at < to, fork);
      const [bead] = shapes(p, fork, "forks");
      assert.ok(near(middle(bead!)[0], E.agoAt(at), 0.002), fork);
      const [x0, x1] = span(shapes(p, fork, "range")[0]!, 0);
      assert.ok(near(x0, E.agoAt(to), 0.002) && near(x1, E.agoAt(from), 0.002));
      assert.ok(written(p, fork).includes(`${at}`), fork);
    }
    const l = E.laid(E.WHOLE, { x: E.agoAt, top: 0, apart: 1 });
    assert.ok(l.tips.every((t) => near(t.at[0], E.agoAt(0))));
    // One more fork, and one more tip, at each step.
    for (const step of [0, 1, 2, 3, 4, 5]) {
      const drawn = Object.keys(E.DATES).filter(
        (f) => count({ shows: "build", step }, f, "forks") > 0,
      );
      assert.equal(drawn.length, step + 1);
      assert.equal(E.tipsOf(E.grownTo(step + 1)).length, step + 2);
    }
  });

  void test("the students' question has one answer, and as many beads as students", () => {
    const closest = (of: string): string[] => {
      const others = E.tipsOf(E.LETTERED).filter((t) => t !== of);
      const at = others.map((t) => E.shared(E.LETTERED, of, t).at);
      return others.filter((_, i) => at[i] === Math.min(...at));
    };
    assert.deepEqual(closest("B"), ["C", "D", "E", "F"]);
    const p: Shown = { shows: "asked" };
    assert.equal(count(p, "saidA"), E.ASKED.namedA);
    assert.equal(count(p, "saidOther"), E.ASKED.answered - E.ASKED.namedA);
    assert.match(
      written(p),
      /25 named A.* 4 gave another.* 2 gave none.*Nobody was right/,
    );
  });

  void test("the letters are counted as they are marked, and give the tree that is drawn", () => {
    const who = Object.keys(E.LETTERS) as E.Lettered[];
    assert.ok(who.every((w) => /^[ACGT]{27}$/.test(E.LETTERS[w].says)));
    for (const [w, n] of [
      ["chimpanzee", 2],
      ["gorilla", 3],
      ["mouse", 6],
    ] as const) {
      assert.equal(E.differing("human", w).length, n);
      const p: Shown = { shows: "letters", step: 1 };
      assert.equal(count(p, `${w}Spots`), n);
      assert.match(written(p, `${w}Count`), new RegExp(`^${n} differ$`));
    }
    // Every pair differs by the number on the fork it shares.
    for (const [a, b] of pairs(who)) {
      assert.equal(
        E.differing(a, b).length,
        E.shared(E.LETTER_TREE, a, b).at,
        `${a} ${b}`,
      );
    }
    const p: Shown = { shows: "letters" };
    const long = (w: string): number => {
      const [a, b] = span(shapes(p, `${w}Bar`)[0]!, 0);
      return b - a;
    };
    for (const w of ["chimpanzee", "gorilla"] as const) {
      assert.ok(
        near(
          long(w) / long("mouse"),
          E.WHOLE_GENE[w] / E.WHOLE_GENE.mouse,
          1e-3,
        ),
      );
      assert.ok(written(p, `${w}Number`).includes(`${E.WHOLE_GENE[w]}`));
    }
    assert.match(written(p), /504 stretches.*only 105 give the same tree/);
    assert.match(written(p), /by our own count/);
  });

  void test("each trait came once, on the branch that leads to all who have it", () => {
    for (const { key, has, to } of E.TRAITS) {
      const under = (E.forksOf(E.TRAIT_TREE).find((f) => f.fork === to) ?? {
        tip: to,
      }) as E.Tree;
      assert.deepEqual(E.tipsOf(under).toSorted(), [...has].toSorted(), key);
      assert.equal(count({ shows: "traits" }, `${key}Has`), has.length);
    }
  });

  void test("a true group is an ancestor and all that came from it", () => {
    const birds = E.forksOf(E.REPTILES).find((f) => f.fork === "scaly")!;
    assert.deepEqual(E.tipsOf(birds), [
      "lizard",
      "crocodile",
      "tyrannosaur",
      "chicken",
    ]);
    // Birds are nearer to a tyrannosaur than to a crocodile, and a salmon to you than to a shark.
    const ago = (t: E.Tree, a: string, b: string): number =>
      E.shared(t, a, b).at;
    assert.ok(
      ago(E.REPTILES, "chicken", "tyrannosaur") <
        ago(E.REPTILES, "chicken", "crocodile"),
    );
    assert.ok(ago(E.FISH, "salmon", "human") < ago(E.FISH, "salmon", "shark"));
    // The shading holds everything from that ancestor, and nothing else.
    const p: Shown = { shows: "groups", step: 1 };
    const [group] = shapes(p, "birdsToo", "group");
    const inside1 = (who: string): boolean =>
      insidePolygon(group!, middle(shapes(p, "branches", who).flat()));
    for (const t of E.tipsOf(E.REPTILES)) {
      assert.equal(inside1(t), E.tipsOf(birds).includes(t), t);
    }
  });

  void test("the living things are the library's own", async () => {
    for (const [key, kin] of Object.entries(KIN) as [string, Kin][]) {
      if (kin.species === undefined) {
        continue;
      }
      const file = JSON.parse(
        await fs.readFile(
          new URL(`../rigs/species/${kin.species}.json`, import.meta.url),
          "utf8",
        ),
      ) as { body: { build: Record<string, unknown> } };
      for (const [k, v] of Object.entries(kin.build)) {
        if (key === "mushroom" && k === "count") {
          continue;
        }
        assert.deepEqual(v, file.body.build[k], `${key}: ${k}`);
      }
    }
  });

  void test("the mistakes are each beside the right reading, and what is debated is shown both ways", () => {
    for (const step of [0, 1, 2, 3]) {
      const p: Shown = { shows: "mistakes", step };
      assert.ok(count(p, "mistake", "no") > 0, name(p));
      assert.ok(count(p, "reading", "forks") > 0, name(p));
      assert.match(written(p), /The mistake.*How it is/);
    }
    const debate = written({ shows: "surprises" });
    assert.match(debate, /still debated/);
    assert.match(
      debate,
      /Comb jellies branched off first.*Sponges branched off first/,
    );
    assert.match(debate, /\(2023\).*\(2021\)/);
    assert.match(written({ shows: "asked", step: 1 }), /31 students/);
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of E.TREE_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.TREE_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.treeAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = closest([at], shapes(p, part).flat());
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or what it is beside, at any whole step", () => {
    type Box = Readonly<Record<"x" | "y", readonly [number, number]>>;
    const within = ({ x, y }: Box, q: Vec): boolean =>
      q[0] > x[0] && q[0] < x[1] && q[1] > y[0] && q[1] < y[1];
    /** A line's points, no two further apart than a word is high. */
    const walked = (line: readonly Vec[]): Vec[] =>
      line.slice(1).flatMap((q, i) => {
        const from = line[i]!;
        const n = Math.max(1, Math.ceil(apart(from, q) / 0.05));
        return along(0, 1, n).map((u): Vec => [
          from[0] + (q[0] - from[0]) * u,
          from[1] + (q[1] - from[1]) * u,
        ]);
      });
    /** What a word may lie over: a card, and a group's shading. */
    const GROUND = ["paper", "paperRim", "group", "dinosaurs", "Spots"];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => m.glyph === undefined)
        .map((m) => ({ m, keys: m.key.split("/") }))
        .filter(({ keys }) => !GROUND.some((g) => keys.at(-1)!.endsWith(g)))
        .flatMap(({ m, keys }) =>
          outlines(m).map((points) => ({
            key: keys.at(-1)!,
            line: m.fill === null,
            points,
          })),
        );
      for (const [i, a] of boxes.entries()) {
        // On a card, a word keeps clear of its sides.
        for (const card of shapes(p, "paper")) {
          const [x, y] = [span(card, 0), span(card, 1)];
          if (
            a.x[0] > x[0] &&
            a.x[0] < x[1] &&
            a.y[0] > y[0] &&
            a.y[1] < y[1]
          ) {
            assert.ok(
              a.x[1] < x[1] - 0.12,
              `${name(p)}: ${a.key} reaches the edge of its card`,
            );
          }
        }
        for (const b of boxes.slice(i + 1)) {
          // Two labels side by side are read as one if they are close.
          assert.ok(
            a.x[1] + 0.13 < b.x[0] ||
              b.x[1] + 0.13 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, line, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A line is on a word where it runs through it, and a shape also where it holds it.
          assert.ok(
            !over ||
              !(line
                ? walked(points).some((q) => within(a, q))
                : points.some((q) => within(a, q)) ||
                  insidePolygon(points, [
                    (a.x[0] + a.x[1]) / 2,
                    (a.y[0] + a.y[1]) / 2,
                  ])),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of E.TREE_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.TreeOfLife.absent!(
        E.TreeOfLife.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(build|turn|asked|mistakes|traits|letters|groups|surprises)"/.exec(
            how,
          )![1] as E.TreeView;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(
            els({ shows, ...(n === undefined ? {} : { step: Number(n) }) }),
          ).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
