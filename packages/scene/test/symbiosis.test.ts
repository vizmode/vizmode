/**
 * Living together, and pollination (symbiosis.ts): each bar goes the way
 * its words say; what is counted in the words is counted from what is
 * drawn; the pollen goes from one flower to the next and its tubes reach
 * the eggs; the long tongue reaches the nectar; and the living things
 * are the library's own.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import * as E from "../src/symbiosis.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { KIN } from "../src/symbiosis-kin.ts";
import type { Kin } from "../src/symbiosis-kin.ts";
import * as P from "../src/path.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Symbiosis";
type Shown = Partial<E.SymbiosisBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "ways"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.SymbiosisView, each: number): Shown[] =>
  along(0, E.LAST[shows], Math.max(1, E.LAST[shows] * each)).map((step) => ({
    shows,
    step,
  }));
const STATES = E.SYMBIOSIS_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.SYMBIOSIS_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.SymbiosisBuild => ({
  shows: "ways",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawSymbiosis(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, p).marks;
  drawn.set(name(p), had);
  return had;
};
/** A mark's outlines, kept to the box of the window it is seen through. */
const shownOf = (m: Mark): Vec[][] => {
  const all = outlines(m).map((o) => [...o]);
  return (m.clip ?? []).reduce((was, c) => {
    const { x0, y0, x1, y1 } = P.pathBounds(P.transformPath(c.path, c.matrix));
    return was.map((o) =>
      o.map(([x, y]): Vec => [
        Math.min(x1, Math.max(x0, x)),
        Math.min(y1, Math.max(y0, y)),
      ]),
    );
  }, all);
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

void suite("living together, and pollination", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  const numbers = (said: string): number[] =>
    [...said.replace(/(\d),(\d{3})/g, "$1$2").matchAll(/\d+(?:\.\d+)?/g)].map(
      ([n]) => Number(n),
    );
  const wide = (o: readonly Vec[]): number => span(o, 0)[1] - span(o, 0)[0];
  const shut = (p: Shown, part: string): Vec[] => shapes(p, part).flat();

  void test("each bar goes the way the words say: up to gain, down to pay, and nowhere for neither", () => {
    for (const [step, { guest, host }] of E.WAYS.entries()) {
      const said = written({ shows: "ways", step });
      assert.ok(guest > 0);
      assert.equal(
        Math.sign(host),
        /mutualism/.test(said) ? 1 : /commensalism/.test(said) ? 0 : -1,
      );
      assert.equal(/parasitism/.test(said), host < 0);
    }
    assert.match(written({ shows: "ways" }), /which way, not how much/);
  });

  void test("there are as many aphids as the words count, and fewer once there are young to feed", () => {
    const p: Shown = { shows: "slide", step: 1 };
    for (const [part, n, said] of [
      ["aloneDots", E.APHIDS.alone, "aloneSaid"],
      ["calmDots", E.APHIDS.calm, "calmSaid"],
      ["hungryDots", E.APHIDS.hungry, "hungrySaid"],
    ] as const) {
      assert.equal(count(p, part), n);
      assert.deepEqual(numbers(written(p, said)), [n]);
    }
    assert.ok(
      E.APHIDS.hungry < E.APHIDS.calm && E.APHIDS.calm <= E.APHIDS.alone,
    );
    assert.equal(count({ shows: "slide", step: 0 }, "hungryDots"), 0);
  });

  void test("each pair says what each gives, one way and the other", () => {
    assert.equal(E.PAIRS.length, E.LAST.pairs + 1);
    for (const [step, pair] of E.PAIRS.entries()) {
      const p: Shown = { shows: "pairs", step };
      const ends = (part: string): number => {
        const line = shapes(p, part).reduce((a, b) =>
          wide(a) > wide(b) ? a : b,
        );
        return line.at(-1)![0] - line[0]![0];
      };
      assert.ok(ends("givesArrow") > 0 && ends("getsArrow") < 0, pair.key);
      assert.ok(pair.gives.length > 0 && pair.gets.length > 0);
      for (const other of E.PAIRS) {
        assert.equal(count(p, other.key) > 0, other === pair, other.key);
      }
    }
  });

  void test("the bee takes pollen from the first flower to the next one's stigma, and each egg gets a tube", () => {
    const at = (step: number): Shown => ({ shows: "flower", step });
    const where = (step: number, part: string): Vec =>
      middle(shut(at(step), part));
    // At the first flower, and then at the second.
    const [first, next] = [where(0, "firstBloom"), where(0, "nextBloom")];
    assert.ok(apart(E.beeAt(1), first) < apart(E.beeAt(1), next));
    assert.ok(apart(E.beeAt(2), next) < apart(E.beeAt(2), first));
    assert.equal(count(at(0), "beeHere"), 0);
    // It has no pollen until it has been there.
    const grains = (step: number): number => count(at(step), "beeHere", "dust");
    assert.ok(grains(1) > grains(0));
    // One tube to each egg, and its end lies on it.
    const tubes = shapes(at(3), "nextBloom", "tube");
    const eggs = shapes(at(3), "nextBloom", "ovules").map(middle);
    assert.equal(tubes.length, eggs.length);
    assert.ok(eggs.length >= 4);
    for (const egg of eggs) {
      assert.ok(tubes.some((t) => t.some((q) => apart(q, egg) < 0.05)));
    }
    assert.equal(count(at(2), "nextBloom", "tube"), 0);
    // The petals go, and the first flower, which got no pollen, sets nothing.
    assert.equal(count(at(4), "nextBloom", "petals"), 0);
    assert.deepEqual(shut(at(4), "firstBloom"), shut(at(0), "firstBloom"));
  });

  void test("the crops and the tons are counted as the words say, and the loss is among those that gain", () => {
    const p: Shown = { shows: "crops", step: 1 };
    assert.equal(count(p, "cropsGain"), E.CROPS.gain);
    assert.equal(count(p, "cropsNone"), E.CROPS.none);
    assert.equal(
      numbers(written(p, "kindsName"))[0],
      E.CROPS.gain + E.CROPS.none,
    );
    assert.equal(
      Math.round((4 * E.CROPS.gain) / (E.CROPS.gain + E.CROPS.none)),
      3,
    );
    const { gain, none, unknown } = E.BY_WEIGHT;
    assert.equal(gain + none + unknown, 100);
    assert.deepEqual(numbers(written(p, "weightSays")), [gain, none, unknown]);
    assert.deepEqual(
      ["tonsGain", "tonsNone", "tonsUnknown"].map((k) => count(p, k)),
      [gain, none, unknown],
    );
    // The same hundred are there from the start, empty.
    const empty: Shown = { shows: "crops", step: 0 };
    assert.equal(count(empty, "tonsEmpty"), 100);
    assert.equal(count(empty, "tonsGain"), 0);
    const lost: Shown = { shows: "crops", step: 2 };
    const [few, many] = E.WOULD_LOSE;
    assert.equal(count(lost, "lostSure"), few);
    assert.equal(count(lost, "lostSure") + count(lost, "lostMaybe"), many);
    assert.deepEqual(numbers(written(lost, "lostSaid")), [few, many]);
    const tons = shapes(lost, "tonsGain").map(middle);
    for (const dot of [
      ...shapes(lost, "lostSure"),
      ...shapes(lost, "lostMaybe"),
    ]) {
      assert.ok(tons.some((t) => apart(t, middle(dot)) < 1e-6));
    }
  });

  void test("the bees' bars are as long as their numbers, and the world's has none", () => {
    const p: Shown = { shows: "bees", step: 3 };
    const long = (part: string, bar: string): number =>
      wide(shut(p, part).length === 0 ? [] : shapes(p, part, bar).flat());
    assert.ok(
      near(
        long("hives", "now") / long("hives", "was"),
        E.BEES.hives / 100,
        1e-6,
      ),
    );
    assert.ok(
      near(
        long("britishBees", "now") / long("britishBees", "was"),
        E.BEES.britain / 100,
        1e-6,
      ),
    );
    assert.equal(count(p, "bumblebees", "kindDot"), E.BEES.bumble[1]);
    assert.ok(numbers(written(p, "hives")).includes(E.BEES.hives));
    assert.ok(numbers(written(p, "britishBees")).includes(E.BEES.britain));
    // Each of the four is named at every step, before its count comes.
    for (const step of [0, 1, 2, 3]) {
      assert.deepEqual(
        [0, 1, 2, 3].map(
          (i) => count({ shows: "bees", step }, `named${i}`) > 0,
        ),
        [true, true, true, true],
      );
    }
    // Its authors ask that no number be made of it: only years are written.
    assert.ok(numbers(written(p, "worldBees")).every((n) => n > 1900));
  });

  void test("the moth's tongue reaches down the tube to the nectar, and not before it drinks", () => {
    const at = (step: number): Shown => ({ shows: "darwin", step });
    const tip = (step: number): Vec => {
      const line = shapes(at(step), "longMoth", "tongue")[0]!;
      return line.reduce((low, q) => (q[1] < low[1] ? q : low));
    };
    const nectar = shut(at(2), "starOrchid");
    const foot = nectar.reduce((low, q) => (q[1] < low[1] ? q : low));
    assert.ok(apart(tip(2), foot) < 1);
    assert.ok(apart(tip(1), foot) > 1.5);
    assert.equal(count(at(0), "longMoth"), 0);
    assert.deepEqual(
      [0, 1, 2].map((k) => numbers(written(at(k), "yearName"))),
      [[1862], [1862, 1903], [1862, 1903, 1997]],
    );
  });

  void test("the reefs start alike, and each then has as many young fish as its words count", () => {
    const at = (step: number): Shown => ({ shows: "gone", step });
    const fish = (step: number, part: string): number => {
      const tails = count(at(step), part);
      // Each is two shapes, a body and a tail.
      assert.equal(tails % 2, 0);
      return tails / 2;
    };
    assert.equal(fish(0, "keptFry"), fish(0, "takenFry"));
    assert.equal(fish(1, "keptYoung"), E.YOUNG.kept);
    assert.equal(fish(1, "takenYoung"), E.YOUNG.gone);
    for (const [part, n, kinds] of [
      ["keptSaid", E.YOUNG.kept, E.KINDS.kept],
      ["takenSaid", E.YOUNG.gone, E.KINDS.gone],
    ] as const) {
      assert.deepEqual(numbers(written(at(1), part)), [n, kinds]);
    }
    assert.equal(count(at(1), "takenCleaner"), 0);
    assert.ok(count(at(1), "keptCleaner") > 0);
  });

  void test("the living things are the library's own", async () => {
    for (const [key, kin] of Object.entries(KIN) as [string, Kin][]) {
      const file = new URL(
        `../rigs/species/${kin.species}.json`,
        import.meta.url,
      );
      const { body } = JSON.parse(await fs.readFile(file, "utf8")) as {
        body: { build: Record<string, unknown> };
      };
      assert.deepEqual(kin.build, body.build, key);
    }
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of E.SYMBIOSIS_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.SYMBIOSIS_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => shownOf(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.symbiosisAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        // A part can have thousands of points, too many to pass at once.
        const close = shapes(p, part)
          .flat()
          .reduce((n, q) => Math.min(n, apart(at, q)), Infinity);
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
    /** What a word may lie over: a card, and the plain ground of a picture. */
    const GROUND = ["paper", "paperRim", "openSea", "rug", "leafShade"];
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
          shownOf(m).map((points) => ({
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
    for (const shows of E.SYMBIOSIS_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.Symbiosis.absent!(
        E.Symbiosis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(ways|slide|pairs|flower|pay|who|crops|bees|darwin|gone)"/.exec(
            how,
          )![1] as E.SymbiosisView;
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
