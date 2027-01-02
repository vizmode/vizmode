/**
 * Camouflage and mimicry (mimicry.ts): what hides is painted as what it
 * hides on is; the two models keep their rules and run the same each
 * time; what the words say of dots and bars is counted from what is
 * drawn; each snake's rings touch as its words say; and the animals are
 * the library's own.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import * as E from "../src/mimicry.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { parseColor, toOklab } from "../src/color.ts";
import type { Mark } from "../src/mark.ts";
import { KIN } from "../src/mimicry-kin.ts";
import type { Kin } from "../src/mimicry-kin.ts";
import * as P from "../src/path.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Mimicry";
type Shown = Partial<E.MimicryBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "hide"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.MimicryView, each: number): Shown[] =>
  along(0, E.LAST[shows], Math.max(1, E.LAST[shows] * each)).map((step) => ({
    shows,
    step,
  }));
const STATES = E.MIMICRY_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.MIMICRY_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.MimicryBuild => ({
  shows: "hide",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawMimicry(build(p));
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

void suite("camouflage and mimicry", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  const numbers = (said: string): number[] =>
    [...said.replace(/(\d),(\d{3})/g, "$1$2").matchAll(/\d+(?:\.\d+)?/g)].map(
      ([n]) => Number(n),
    );
  const wide = (o: readonly Vec[]): number => span(o, 0)[1] - span(o, 0)[0];
  /** What each shape inside a part is painted with. */
  const paints = (p: Shown, part: string): [string, string][] => {
    const walk = (
      all: readonly Element[],
      at: string,
      within: boolean,
    ): [string, string][] =>
      all.flatMap((e): [string, string][] => {
        const key = `${at}/${e.key ?? ""}`;
        const on = within || e.key === part;
        if (e.kind === "group") {
          return walk(e.children, key, on);
        }
        const { fill, stroke, color } = e as unknown as Record<string, unknown>;
        return on
          ? [fill, stroke, color]
              .filter((c): c is string => typeof c === "string")
              .map((c) => [key, c])
          : [];
      });
    return walk(els(p), "", false);
  };
  const rgb = (c: string): number[] =>
    [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const unlike = (a: string, b: string): number => {
    const [x, y] = [toOklab(parseColor(a)), toOklab(parseColor(b))];
    return Math.hypot(...x.map((v, i) => v - y[i]!));
  };

  void test("the moth takes the bark's own colors, and then marks that run off its edge", () => {
    const at = (step: number): Shown => ({ shows: "hide", step });
    const wings = (step: number): string => paints(at(step), "wings")[0]![1];
    const ground = paints(at(0), "barkGround")[0]![1];
    assert.ok(unlike(wings(0), ground) > 0.2);
    assert.equal(wings(1).slice(0, 7).toLowerCase(), ground.toLowerCase());
    const bark = new Set(paints(at(2), "trunk").map(([, c]) => c));
    const marks = paints(at(2), "patches").map(([, c]) => c);
    assert.ok(marks.length >= 3 && marks.every((c) => bark.has(c)));
    assert.equal(count(at(2), "plainMarks"), 0);
    // Marks reach its edge on every side, so that no side of it is plain.
    const edge = shapes(at(2), "wings")[0]!;
    const near = shapes(at(2), "patches")
      .flat()
      .filter((q) => edge.some((e) => apart(e, q) < 0.05));
    const [cx, cy] = middle(edge);
    for (const side of [
      (q: Vec) => q[0] < cx - 0.5,
      (q: Vec) => q[0] > cx + 0.5,
      (q: Vec) => q[1] > cy + 0.3,
      (q: Vec) => q[1] < cy - 0.3,
    ]) {
      assert.ok(near.some(side));
    }
    // A furrow of the bark that goes under its edge meets one of its own there.
    const own = shapes(at(2), "ownMarks");
    assert.ok(E.MEETINGS.length >= 8);
    for (const { at: q, down } of E.MEETINGS) {
      const just: Vec = [q[0], q[1] + (down ? -0.05 : 0.05)];
      assert.ok(
        own.some((o) => insidePolygon(o, just)) ||
          own.flat().some((v) => apart(v, just) < 0.06),
        q.join(" "),
      );
    }
    assert.deepEqual(
      [0, 1, 2, 3].map((k) => count(at(k), "found") > 0),
      [false, false, false, true],
    );
    // Found again, nothing but the line has changed.
    assert.deepEqual(paints(at(3), "patches"), paints(at(2), "patches"));
  });

  void test("paint times light is one shade all over when it is shaded, and that of the leaf behind", () => {
    const hs = along(-1, 1, 20);
    const seen = (step: number): number[] =>
      hs.map((h) => E.paintAt(step, h) * E.lightAt(h));
    assert.ok(seen(1).every((v) => near(v, 0.25, 1e-12)));
    const spread = (step: number): number =>
      Math.max(...seen(step)) / Math.min(...seen(step));
    assert.ok(spread(0) > 3 && spread(2) > 3 * spread(0));
    assert.ok(hs.every((h) => E.paintAt(1, h) <= 1 && E.paintAt(1, h) > 0));
    const p: Shown = { shows: "shade", step: 1 };
    const body = new Set(paints(p, "grubBody").map(([, c]) => c));
    assert.deepEqual([...body], [paints(p, "leafGround")[0]![1]]);
    assert.equal(paints(p, "grubBody").length, E.BANDS);
  });

  void test("the caterpillar is painted as the twigs are, and stays when they pale", () => {
    const p: Shown = { shows: "stick", step: 0 };
    const twig = paints(p, "realTwigs")[0]![1];
    assert.equal(paints(p, "looperBody")[0]![1], twig);
    assert.equal(paints(p, "looperHead")[0]![1], twig);
    const pale = (all: readonly Element[], key: string): number | undefined =>
      all
        .flatMap((e) =>
          e.kind !== "group"
            ? []
            : e.key === key
              ? [e.opacity ?? 1]
              : [pale(e.children, key)],
        )
        .find((k) => k !== undefined);
    assert.equal(pale(els({ shows: "stick", step: 1 }), "looper"), 1);
    assert.ok(pale(els({ shows: "stick", step: 1 }), "twigs")! < 0.3);
  });

  void test("to two kinds of cone the tiger and the grass are alike, and to three they aren't", () => {
    for (const green of E.MEADOW) {
      const [people, deer] = [
        unlike(E.ORANGE, green),
        unlike(E.twoConed(E.ORANGE), E.twoConed(green)),
      ];
      assert.ok(people > 0.1 && deer < 0.07, `${green} ${people} ${deer}`);
    }
    // A gray stays as it is, and red and green light can't be told apart.
    for (const gray of ["#000000", "#7f7f7f", "#ffffff"]) {
      assert.ok(unlike(E.twoConed(gray), gray) < 0.01);
    }
    const drawn = paints({ shows: "eyes", step: 1 }, "asDeer");
    assert.ok(drawn.length > 40);
    for (const [key, c] of drawn) {
      const [r, g] = rgb(c);
      assert.equal(r, g, `${key} ${c}`);
    }
    assert.equal(count({ shows: "eyes", step: 2 }, "asDeer"), 0);
    const cones = (step: number): number =>
      E.EYES[step]!.has.filter(
        (k) => count({ shows: "eyes", step }, `${k}Cone`) === 1,
      ).length;
    assert.deepEqual([0, 1, 2].map(cones), [3, 2, 4]);
  });

  void test("a shared warning costs each kind half as many", () => {
    const p: Shown = { shows: "copies" };
    const lost = ["waspLost", "beeLost", "waspShare", "beeShare"].map((k) =>
      count(p, k),
    );
    assert.deepEqual(lost, [10, 10, 5, 5]);
    assert.equal(E.LESSONS, 10);
  });

  void test("the model keeps its rule, and copies are eaten more the more of them there are", () => {
    for (const [i, copies] of E.MIXES.entries()) {
      const run = E.meetings(copies);
      assert.deepEqual(run, E.meetings(copies));
      assert.equal(run.length, E.MET);
      const kinds = (
        ["eaten", "copySpared", "stung", "waspSpared"] as const
      ).map((k) => run.filter((m) => m === k).length);
      assert.equal(kinds[0]! + kinds[1]!, copies);
      let wary = 0;
      for (const m of run) {
        assert.equal(m === "copySpared" || m === "waspSpared", wary > 0);
        wary = m === "stung" ? E.WARY : Math.max(0, wary - 1);
      }
      const p: Shown = { shows: "few", step: i };
      for (const m of ["eaten", "copySpared", "stung", "waspSpared"] as const) {
        assert.equal(
          count(p, `run${i}`, `${m}Dots`),
          run.filter((k) => k === m).length,
        );
      }
      // On the average: as many tries as it takes to be stung, then the wary ones.
      const tries = 1 / (1 - copies / E.MET);
      const due = (100 * tries) / (tries + E.WARY);
      assert.ok(Math.abs(E.eatenShare(i) - due) < 3, `${copies} ${due}`);
      const [all, some] = ["mixAll", "mixEaten"].map((k) =>
        wide(shapes(p, `mix${i}`, k)[0]!),
      );
      assert.ok(near((100 * some!) / all!, E.eatenShare(i), 1e-3));
      assert.equal(numbers(written(p, `mix${i}/mixShare`))[0], E.eatenShare(i));
    }
    const shares = [0, 1, 2].map(E.eatenShare);
    assert.ok(shares[0]! < shares[1]! && shares[1]! < shares[2]!);
    // Of the clay snakes only which way is known, and that is what is drawn.
    const p: Shown = { shows: "few" };
    const bitten = (where: string): number =>
      Array.from({ length: E.CLAY }, (_, i) =>
        count(p, `${where}Clay${i}`, "bites") > 0 ? 1 : 0,
      ).reduce<number>((a, b) => a + b, 0);
    assert.deepEqual(
      [bitten("near"), bitten("far")],
      [E.BITTEN.near.length, E.BITTEN.far.length],
    );
    assert.ok(bitten("near") < bitten("far"));
    assert.match(written(p), /no counts/);
  });

  void test("each snake's red touches what the words say it does", () => {
    const [red, black, yellow] = ["#c93a2c", "#26221f", "#e9c545"];
    const beside = (who: E.SnakeKey): Set<string> => {
      const fills = E.SNAKES[who].rings.map(([fill]) => fill as string);
      return new Set(
        fills.flatMap((f, i) =>
          f === red
            ? [
                fills[(i + 1) % fills.length]!,
                fills[(i + fills.length - 1) % fills.length]!,
              ]
            : [],
        ),
      );
    };
    assert.deepEqual([...beside("coral")], [yellow]);
    assert.deepEqual([...beside("kingsnake")], [black]);
    assert.deepEqual([...beside("shovelnose")], [yellow]);
    assert.deepEqual([...beside("oddCoral")], [black]);
    for (const s of Object.values(E.SNAKES)) {
      assert.ok(
        near(
          s.rings.reduce((a, [, n]) => a + n, 0),
          1,
          1e-9,
        ),
      );
    }
    const p: Shown = { shows: "rhyme" };
    assert.match(written(p, "coralSaid"), /venomous.*red touches yellow/);
    assert.match(written(p, "kingSaid"), /harmless.*red touches black/);
    assert.match(written(p, "shovelSaid"), /harmless.*red can touch yellow/);
    assert.match(written(p, "oddSaid"), /venomous.*red can touch black/);
    assert.match(written(p), /leave any ringed snake alone/);
  });

  void test("only the viceroy has the line, and each bar is as long as its number", () => {
    const p: Shown = { shows: "viceroy", step: 0 };
    assert.equal(count(p, "viceroyHere", "crossLine"), 1);
    assert.equal(count(p, "monarchHere", "crossLine"), 0);
    assert.equal(count(p, "viceroyWing", "wingCross"), 1);
    assert.equal(count(p, "monarchWing", "wingCross"), 0);
    for (const e of E.EATEN_WHOLE) {
      const q: Shown = { shows: "viceroy" };
      const [all, some] = ["All", "Bar"].map((k) =>
        wide(shapes(q, `${e.key}${k}`)[0]!),
      );
      assert.ok(near((100 * some!) / all!, e.n, 1e-3), e.key);
      assert.deepEqual(numbers(written(q, `${e.key}Said`)), [e.n]);
    }
  });

  void test("birds take the moths that stand out, and the rest come to match; at random they don't", () => {
    const all = E.broods(true);
    assert.deepEqual(all, E.broods(true));
    assert.equal(all.length, E.GENERATIONS + 1);
    const gap = (s: number): number => Math.abs(s - E.BARK_SHADE);
    for (const { shades, taken } of all) {
      assert.equal(shades.length, E.BROOD);
      assert.equal(taken.length, E.TAKEN);
      const least = Math.min(...taken.map((i) => gap(shades[i]!)));
      assert.ok(
        shades.every((s, i) => taken.includes(i) || gap(s) <= least + 1e-12),
      );
    }
    for (const [g, { shades }] of all.entries()) {
      const from = all[g - 1];
      assert.ok(
        from === undefined ||
          shades.every((s) =>
            from.shades.some(
              (q, i) =>
                !from.taken.includes(i) && Math.abs(q - s) <= E.DIFFER + 1e-12,
            ),
          ),
      );
    }
    const [first, last] = [E.apartFrom(all[0]!), E.apartFrom(all.at(-1)!)];
    assert.ok(last < first / 8);
    const luck = E.broods(false);
    assert.deepEqual(luck[0]!.shades, all[0]!.shades);
    assert.ok(E.apartFrom(luck.at(-1)!) > first / 2);
    assert.equal(count({ shows: "steps", step: 0 }, "brood0"), 24 + 8);
  });

  void test("the peppered moth's numbers are counted from the study's table", () => {
    const sum = (ns: readonly number[]): number =>
      ns.reduce((a, b) => a + b, 0);
    assert.equal(sum(E.RELEASED.pale.out) + sum(E.RELEASED.black.out), 4864);
    const p: Shown = { shows: "moth" };
    assert.ok(numbers(written(p, "outSaid")).includes(4864));
    for (const form of ["pale", "black"] as const) {
      const n = count(p, `${form}Eaten`);
      assert.equal(n, E.eatenOf(form));
      assert.equal(n + count(p, `${form}Left`), 100);
      assert.deepEqual(numbers(written(p, `${form}Name`)), [n]);
    }
    assert.ok(E.eatenOf("black") > E.eatenOf("pale"));
    const tall = E.BLACK_SHARE.map((n, i) => {
      const [y0, y1] = span(shapes(p, `fall${i}`)[0]!, 1);
      assert.deepEqual(numbers(written(p, `fall${i}Said`)), [n]);
      return (y1 - y0) / n;
    });
    assert.ok(tall.every((u) => near(u, tall[0]!, 1e-4)));
    // On the bark it suits, a moth is painted more like it than the other is.
    const q: Shown = { shows: "moth", step: 0 };
    const off = (moth: string, tree: string): number =>
      unlike(paints(q, moth)[0]![1], paints(q, tree)[0]![1]);
    assert.ok(
      off("paleOnClean", "cleanTree") < off("blackOnClean", "cleanTree") / 5,
    );
    assert.ok(
      off("blackOnSooty", "sootyTree") < off("paleOnSooty", "sootyTree") / 5,
    );
  });

  void test("matched, the cuttlefish is the color of the sand", () => {
    const sand = paints({ shows: "change", step: 0 }, "sandGround")[0]![1];
    const far = (step: number, part: string): number => {
      const all = paints({ shows: "change", step }, part);
      return all.reduce((n, [, c]) => n + unlike(c, sand), 0) / all.length;
    };
    assert.ok(far(1, "matched") < far(0, "calm") / 1.5);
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
    for (const shows of E.MIMICRY_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.MIMICRY_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => shownOf(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.mimicryAnchors(build(p)))) {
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
    /** What a word may lie over: a card, and the sky behind the twigs, which have paled. */
    const GROUND = ["paper", "paperRim", "sky", "sea", "branch", "realTwigs"];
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
    for (const shows of E.MIMICRY_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.Mimicry.absent!(E.Mimicry.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(hide|shade|stick|eyes|warn|copies|few|rhyme|viceroy|steps|moth|change|hunt)"/.exec(
            how,
          )![1] as E.MimicryView;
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
