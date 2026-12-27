/**
 * How the gut talks to the brain (gut-brain.ts): what is counted is
 * counted from the dots drawn; a signal goes the whole way and never
 * back; serotonin stays out of the brain; and what was found in animals
 * says so.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as G from "../src/gut-brain.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "GutBrain";
type Shown = Partial<G.GutBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => G.LAST[p.shows ?? "ways"];
const steps = (shows: G.GutView, each: number): Shown[] =>
  along(0, G.LAST[shows], G.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const WHOLE = G.GUT_VIEWS.flatMap((v) => steps(v, 1));
const ALL = G.GUT_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.GutBuild => ({
  shows: "ways",
  step: G.LAST[p.shows ?? "ways"],
  ...p,
});
const els = (p: Shown): Element[] => G.drawGut(build(p));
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
const middles = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).map(middle);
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
const wide = (p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), 0);
  return b - a;
};

const high = (p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), 1);
  return b - a;
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const toLine = (line: readonly Vec[], q: Vec): number =>
  Math.min(...along(0, 1, 400).map((s) => apart(G.along(line, s), q)));

void suite("how the gut talks to the brain", { concurrency: false }, () => {
  void test("a hundred fibers and a hundred parts of serotonin are what the words say", () => {
    for (const p of steps("down", 1)) {
      const n = (k: string): number => middles(p, "fibers", k).length;
      assert.deepEqual([n("up"), n("down"), n("other")], [73, 13, 14], name(p));
      assert.match(written(p), /73 carry signals up.*13 carry them down.*14 /);
    }
    assert.equal(G.FIBERS.up + G.FIBERS.down + G.FIBERS.other, 100);
    for (const p of steps("serotonin", 1)) {
      const inGut = middles(p, "gutShare");
      assert.equal(inGut.length, G.SEROTONIN.gut, name(p));
      assert.equal(middles(p, "rest").length, G.SEROTONIN.elsewhere);
      const gut = shapes(p, "gut");
      for (const q of inGut) {
        assert.ok(
          gut.some(
            (g) => insidePolygon(g, q) || g.some((v) => apart(v, q) < 0.12),
          ),
          `${name(p)}: a dot at ${q.join()} lies outside the gut`,
        );
      }
    }
    assert.equal(G.SEROTONIN.gut + G.SEROTONIN.elsewhere, 100);
  });

  void test("each bar is as long as its number", () => {
    const count = { shows: "wall", step: 1 } as const;
    const all = wide(count, "givenBar");
    assert.ok(near(wide(count, "countedBar") / all, G.COUNTED / G.GIVEN[1]));
    assert.ok(near(wide(count, "below") / all, G.GIVEN[0] / G.GIVEN[1]));
    assert.match(written(count, "/count/"), /168 million.*200 to 600 million/);
    const blood = { shows: "hormone" } as const;
    assert.ok(near(wide(blood, "beforeBar") * 6, wide(blood, "afterBar")));
    assert.match(written(blood), /before a meal: 1.*of one: 6/);
    const [fast, fed] = [0, 1].map(
      (step) => ({ shows: "meals", step }) as const,
    );
    assert.ok(near(wide(fast!, "cckBar") * 6, wide(fed!, "cckBar")));
    const less = wide(fed!, "ghrelinBar") / wide(fast!, "ghrelinBar");
    assert.ok(less > 0.5 && less < 0.6, "nearly twofold");
    const acid = { shows: "down" } as const;
    assert.ok(near(wide(acid, "beforeBar") / wide(acid, "afterBar"), 4 / 13));
    assert.ok(near(wide(acid, "cutBar") / wide(acid, "wholeBar"), 0.02));
    assert.match(written(acid), /before: 4 after: 13.*down by 98%/);
  });

  void test("numbed nerves end the traveling squeezes and leave the ripples", () => {
    let before = 0;
    for (const step of along(0, 3, 300)) {
      const now = G.squeezing(step);
      assert.ok(now >= 0 && now <= 1);
      assert.ok(step > 2.15 ? now <= before + 1e-9 : now >= before - 1e-9);
      before = now;
      const says = written({ shows: "wall", step }, "/pieceWord");
      if (step > 1.5) {
        assert.equal(/numbed/.test(says), step > 2.15, `${step}`);
      }
    }
    const at = (step: number): Shown => ({ shows: "wall", step });
    assert.equal(G.squeezing(3), 0);
    assert.ok(high(at(2), "trace") > 5 * high(at(3), "trace"));
    assert.ok(high(at(3), "trace") > 0.1, "the ripples go on");
  });

  void test("a stretched stomach sends more, and the news goes up and never back", () => {
    let [n, up, wideNow] = [0, 0, 0];
    for (const step of along(0, 5, 100)) {
      const p = { shows: "stretch", step } as const;
      const ticks = of(p, "pulses", "ticks").flatMap((m) => outlines(m)).length;
      assert.equal(ticks, G.firing(step), name(p));
      assert.ok(ticks >= n && G.upTo(step) >= up, name(p));
      const w = wide(p, "gut", "stomach");
      assert.ok(w >= wideNow - 1e-9, name(p));
      [n, up, wideNow] = [ticks, G.upTo(step), w];
      const on = middles(p, "signal", "dots");
      assert.equal(on.length > 0, up > 0, name(p));
      for (const q of on) {
        assert.ok(toLine(G.VAGUS, q) < 0.02, name(p));
      }
      // The brain has no news before the signals are at the brainstem.
      assert.ok(of(p, "glow").length === 0 || up > 1 - 1e-9, name(p));
    }
    assert.ok(G.firing(0) > 0, "an unstretched ending is quiet, not silent");
    assert.ok(G.firing(2) > 3 * G.firing(1) - 1);
  });

  void test("each grain of the hormone goes from the cell to the blood or the nerve", () => {
    const { blood, nerve } = G.GRAINS;
    for (const step of along(0, 4, 40)) {
      const p = { shows: "hormone", step } as const;
      const grains = middles(p, "grains");
      assert.equal(grains.length, blood + nerve, name(p));
      const [cell] = shapes(p, "sensor", "shape");
      if (step <= 1.2) {
        assert.ok(
          grains.every((q) => insidePolygon(cell!, q)),
          name(p),
        );
      }
      if (Number.isInteger(step)) {
        const [core] = middles(p, "sensor", "nucleus");
        for (const [i, q] of grains.entries()) {
          assert.ok(apart(q, core!) > 0.17, `${name(p)}: one on the nucleus`);
          assert.ok(
            grains.slice(i + 1).every((o) => apart(o, q) > 0.12),
            `${name(p)}: two on one another`,
          );
        }
      }
      if (step >= 3) {
        const vessel = shapes(p, "capillary", "blood")[0]!;
        const into = grains.filter((q) => insidePolygon(vessel, q));
        assert.equal(into.length, blood, name(p));
        const [low, top] = span(shapes(p, "nerveEnding").flat(), 1);
        const by = grains.filter((q) => q[1] > low && q[1] < top + 0.25);
        assert.equal(by.length, nerve, name(p));
      }
      for (const [key, line] of [
        ["inBlood", G.BLOOD],
        ["signal", G.VAGUS],
      ] as const) {
        const going = middles(p, key, "dots");
        assert.equal(going.length > 0, step > 3.1, `${name(p)} ${key}`);
        if (key === "inBlood") {
          assert.ok(
            going.every((q) => toLine(line, q) < 0.02),
            name(p),
          );
        }
      }
    }
  });

  void test("with the nerve cut, what was eaten is drawn the same for either hormone", () => {
    const p = { shows: "meals" } as const;
    const eaten = (k: string): number => wide(p, k, "eaten");
    assert.ok(near(eaten("glpCut"), eaten("ghrelinCut")));
    assert.ok(eaten("glpWhole") < eaten("glpCut"));
    assert.ok(eaten("ghrelinWhole") > eaten("ghrelinCut"));
    assert.match(
      written(p, "/cutNerve/"),
      /GLP-1.* less no change ghrelin.* more no change/,
    );
    assert.ok(of(p, "cutHere").length > 0);
    assert.equal(of({ ...p, step: 1 }, "cutHere").length, 0);
  });

  void test("the gut's serotonin stays in the blood, and the brain's own comes after tryptophan", () => {
    for (const step of along(1, 3, 40)) {
      const p = { shows: "serotonin", step } as const;
      const wall = span(shapes(p, "wallCells").flat(), 1);
      for (const q of middles(p, "gutMade")) {
        assert.ok(q[1] < wall[0], `${name(p)}: one is over the wall`);
      }
      const across = middles(p, "tryptophan").every((q) => q[1] > wall[1]);
      assert.equal(middles(p, "tryptophan").length > 0, step > 1.2, name(p));
      const [cell] = shapes(p, "nerveCell");
      const own = middles(p, "brainMade");
      if (own.length > 0) {
        assert.ok(across, name(p));
        assert.ok(
          own.every((q) => insidePolygon(cell!, q)),
          name(p),
        );
      }
    }
    assert.equal(
      middles({ shows: "serotonin", step: 2 }, "brainMade").length,
      6,
    );
  });

  void test("nothing jumps from one hundredth of a step to the next", () => {
    const watched = [
      ["hormone", "grains", 0.15],
      ["down", "order", 0.15],
      ["serotonin", "tryptophan", 0.2],
      ["hormone", "food", 0.2],
    ] as const;
    for (const [shows, key, most] of watched) {
      let before: Vec[] = [];
      for (const step of along(0, G.LAST[shows], G.LAST[shows] * 100)) {
        const now = middles({ shows, step }, key);
        if (now.length === before.length) {
          for (const [i, q] of now.entries()) {
            assert.ok(apart(q, before[i]!) < most, `${shows} ${key} ${step}`);
          }
        }
        before = now;
      }
    }
  });

  void test("what was found in animals says so, and nothing advises or promises", () => {
    for (const p of WHOLE) {
      assert.doesNotMatch(
        written(p),
        /should|you\b|your\b|medicine|\bdrug|diet\b|doctor|supplement|probiotic|treat|cure|improve|500 million|second brain/i,
        name(p),
      );
    }
    assert.match(written({ shows: "stretch" }), /In mice.*Not known here/);
    assert.match(written({ shows: "hormone" }), /In mice, a faster way/);
    assert.match(written({ shows: "hormone", step: 3 }), /In rats/);
    assert.match(written({ shows: "serotonin" }), /In animals/);
    const open = (step: number): string => written({ shows: "microbes", step });
    assert.match(open(0), /In mice/);
    assert.doesNotMatch(open(0), /1,054|Still open/);
    assert.match(open(1), /can't be told.*Reported moods didn't change/);
    assert.match(open(2), /Still open/);
    for (const step of [0, 1, 2]) {
      assert.match(open(step), /None of this says that a food/);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = G.GUT_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(G.gutAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = shapes(p, part)
          .flat()
          .reduce((a, q) => Math.min(a, apart(q, at)), Infinity);
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches or runs on into another, or into what it is beside, at any whole step", () => {
    for (const p of WHOLE) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = [
        "fibers",
        "grains",
        "gutShare",
        "rest",
        "gutMade",
        "tryptophan",
        "brainMade",
        "nerveCell",
        "ticks",
        "trace",
        "eaten",
        "mouse",
        "shoulders",
        "rods",
        "balls",
        "bits",
        "nuclei",
      ].flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      // Beside the neck and waist there is room within the body's own box.
      const body = shapes(p, "person", "body");
      for (const { key, x, y } of boxes) {
        for (const q of body.flat()) {
          assert.ok(
            q[0] < x[0] || q[0] > x[1] || q[1] < y[0] || q[1] > y[1],
            `${name(p)}: ${key} lies over the body's edge`,
          );
        }
      }
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
          // Two labels side by side are read as one if they are close.
          const gap = b.key.startsWith("/") ? 0.13 : 0;
          assert.ok(
            a.x[1] + gap < b.x[0] ||
              b.x[1] + gap < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("no line crosses the face, and no two microbes touch", () => {
    for (const p of steps("serotonin", 1)) {
      const [eye] = middles(p, "person", "eye");
      for (const side of shapes(p, "barrier", "sides")) {
        const [low] = span(side, 1);
        assert.ok(low > eye![1] + 0.15, `${name(p)}: ${low} by the eye`);
      }
    }
    const all = shapes({ shows: "microbes" }, "residents");
    assert.equal(all.length, 15);
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(0, i)) {
        const gap = Math.min(...a.flatMap((q) => b.map((v) => apart(q, v))));
        assert.ok(gap > 0.04, `two microbes are ${gap} apart`);
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of G.GUT_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of WHOLE) {
      const here = drawnKeys(els(p));
      const absent = G.GutBrain.absent!(G.GutBrain.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(ways|wall|stretch|hormone|meals|down|serotonin|microbes)"/.exec(
            how,
          )![1] as G.GutView;
        const n = /"[^"]*" (?:at|from) step (\d)/.exec(how)?.[1];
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
