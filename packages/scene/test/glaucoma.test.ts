/**
 * What glaucoma does to an eye (glaucoma.ts): the eye and its angle are the
 * library's own; the pressure follows from what is made and what leaves; the
 * iris shuts the way to the drain or leaves it open; the cup is as wide as
 * the fibers lost leave it; and what isn't seen is missing, never black.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { draw, inside, issues, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import { decodeLoop } from "../src/figure.ts";
import type { Vec } from "../src/geometry.ts";
import * as G from "../src/glaucoma.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "Glaucoma";
type Shown = Partial<G.GlaucomaBuild>;
const upTo = (last: number, per: number): number[] =>
  Array.from({ length: Math.round(last * per) + 1 }, (_, i) => i / per);
const FOLLOW = upTo(G.FOLLOW_LAST, 10);
const DRAIN = upTo(G.DRAIN_LAST, 20);
const CLOSES = upTo(1, 20);
const LOST = upTo(G.LOST_LAST, 100);
const GAPS = upTo(G.GAPS_LAST, 20);
const ALL: readonly Shown[] = [
  ...FOLLOW.map((follow): Shown => ({ shows: "place", follow })),
  ...DRAIN.map((drain): Shown => ({ shows: "pressure", drain })),
  ...CLOSES.map((closes): Shown => ({ shows: "angle", closes })),
  ...LOST.map((lost): Shown => ({ shows: "nerve", lost })),
  ...GAPS.map((gaps): Shown => ({ shows: "sight", gaps })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.GlaucomaBuild => ({
  shows: "place",
  follow: G.FOLLOW_LAST,
  drain: G.DRAIN_LAST,
  closes: 1,
  lost: 0.5,
  gaps: 1,
  ...p,
});
const els = (p: Shown): Element[] => G.drawGlaucoma(build(p));
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const points = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).flat();
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const center = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const lines = (all: readonly Element[], under = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" | ");
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

interface FigureFile {
  readonly body: { readonly parts: readonly (typeof G.EYE)[number][] };
}
const file = (name: string): FigureFile =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../anatomy/figures/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as FigureFile;

void suite("what glaucoma does to an eye", () => {
  void test("the eye and its angle are the library's own", () => {
    for (const [mine, name] of [
      [G.EYE, "eye_inside"],
      [G.ANGLE, "eye_angle"],
    ] as const) {
      assert.deepEqual(
        mine,
        file(name).body.parts.map(({ key, d, shadow, light }) => ({
          key,
          d,
          shadow,
          light,
        })),
      );
    }
  });

  void test("fluid goes from behind the iris, by the pupil, to the angle, and never through the cornea", () => {
    const loop = (key: string): Vec[] =>
      decodeLoop(G.EYE.find((p) => p.key === key)!.d[0]!);
    const [iris, cornea, lens] = [loop("iris"), loop("cornea"), loop("lens")];
    for (const route of G.ROUTES) {
      const way = route.slice(1).flatMap(([x, y], i): Vec[] => {
        const [a, b] = route[i]!;
        return Array.from({ length: 20 }, (_, k): Vec => [
          a + ((x - a) * k) / 20,
          b + ((y - b) * k) / 20,
        ]);
      });
      // It passes from the iris's back to its front once, in the pupil.
      const middle = (y: number): number => {
        const at = iris.filter((p) => Math.abs(p[1] - y) < 40).map((p) => p[0]);
        return (Math.min(...at) + Math.max(...at)) / 2;
      };
      const across = way
        .slice(1)
        .filter(
          (p, i) => p[0] < middle(p[1]) !== way[i]![0] < middle(way[i]![1]),
        );
      assert.equal(across.length, 1);
      assert.ok(across[0]![1] > G.PUPIL.y0 && across[0]![1] < G.PUPIL.y1);
      for (const p of way) {
        assert.ok(!insidePolygon(cornea, p), p.join(", "));
      }
      // It starts by the lens's edge, behind the iris, and ends where iris and cornea meet.
      const near = (l: readonly Vec[], p: Vec): number =>
        Math.min(...l.map((q) => far(q, p)));
      assert.ok(near(lens, route[0]!) < 35 && near(iris, route[0]!) < 12);
      assert.ok(
        near(cornea, route.at(-1)!) < 15 && near(iris, route.at(-1)!) < 15,
      );
    }
  });

  void test("the pressure drawn follows from what is made and what leaves", () => {
    const drops = (p: Shown, part: string): number =>
      shapes(p, part, "drops").length;
    let last = G.flowAt(0).pressure;
    for (const drain of DRAIN) {
      const p: Shown = { shows: "pressure", drain };
      const { ease, pressure, leaves } = G.flowAt(drain);
      // What leaves goes by the drain's ease and the pressure over what is behind it.
      const usual = G.MADE / (G.USUAL - G.BEHIND);
      assert.ok(Math.abs(leaves - usual * ease * (pressure - G.BEHIND)) < 1e-9);
      // The gauge, the drops and the words are those numbers.
      const [foot, level] = span(points(p, "gauge", "level"), 1);
      assert.ok(Math.abs(foot - G.onGauge(0)) < 1e-6);
      assert.ok(Math.abs(level - G.onGauge(pressure)) < 1e-6, `${drain}`);
      assert.equal(drops(p, "made"), G.MADE);
      assert.equal(drops(p, "leaves"), Math.round(leaves), `${drain}`);
      const words = written(p);
      assert.ok(words.includes(`pressure ${Math.round(pressure)} mmHg`), words);
      assert.ok(
        words.includes(`made: ${G.MADE} drops`) &&
          words.includes(`leaves: ${Math.round(leaves)} drops`),
      );
      assert.match(words, /numbers are an example/);
      // It never falls while more is made than leaves, and rises only then.
      assert.ok(pressure >= last);
      if (pressure > last) {
        assert.ok(G.flowAt(drain - 0.05).leaves < G.MADE, `${drain}`);
      }
      last = pressure;
    }
    // At both ends as much leaves as is made; the second is at a higher pressure.
    const [was, now] = [G.flowAt(0), G.flowAt(G.DRAIN_LAST)];
    assert.ok(
      Math.abs(was.leaves - G.MADE) < 1e-9 &&
        Math.abs(now.leaves - G.MADE) < 1e-9,
    );
    assert.ok(was.pressure < G.HIGH && now.pressure > G.HIGH);
    assert.equal(G.flowAt(1).leaves, G.MADE * G.EASE_LEFT);
  });

  void test("shut, the iris lies against the drain; open, it stands clear of it", () => {
    const loop = (key: string): Vec[] =>
      decodeLoop(G.ANGLE.find((p) => p.key === key)!.d[0]!);
    const [mesh, cornea] = [loop("trabecular_meshwork"), loop("cornea")];
    assert.deepEqual(G.irisAt(0), loop("iris"));
    // The way along the mesh's face to the drain: where the drops go in.
    const door: Vec = [604, 466];
    assert.ok(!insidePolygon(G.irisAt(0), door));
    assert.ok(insidePolygon(G.irisAt(1), door));
    const gap = (closes: number): number => {
      const iris = G.irisAt(closes);
      const wall = [...mesh, ...cornea].filter(
        ([x, y]) => x > 480 && y > 440 && y < 600,
      );
      return Math.min(
        ...wall.map((q) =>
          insidePolygon(iris, q) ? 0 : Math.min(...iris.map((p) => far(p, q))),
        ),
      );
    };
    assert.ok(gap(1) < 4);
    // Fluid reaches the open one's drain and not the shut one's.
    const p: Shown = { shows: "angle", closes: 1 };
    const reaches = (key: string): boolean => {
      const [x, y] = center(points(p, key, "drainMesh", "body"));
      return shapes(p, key, "fluid")
        .map(center)
        .some((q) => far(q, [x, y]) < 0.25);
    };
    assert.ok(reaches("openAngle"));
    assert.ok(!reaches("closedAngle"));
    assert.match(written(p), /emergency/);
  });

  void test("the cup is as wide as the fibers lost leave it", () => {
    const width = (loop: readonly Vec[]): number => {
      const [a, b] = span(loop, 0);
      return b - a;
    };
    const areaOf = (loop: readonly Vec[]): number =>
      Math.abs(
        loop.reduce((n, [x, y], i) => {
          const [u, v] = loop[(i + 1) % loop.length]!;
          return n + x * v - u * y;
        }, 0),
      ) / 2;
    const rim = (p: Shown): number =>
      areaOf(shapes(p, "nerveHead", "body")[0]!) -
      areaOf(shapes(p, "cup", "body")[0]!);
    const whole = rim({ shows: "nerve", lost: 0 });
    let last = 0;
    for (const lost of LOST) {
      const p: Shown = { shows: "nerve", lost };
      const [disc] = shapes(p, "nerveHead", "body");
      const [cup] = shapes(p, "cup", "body");
      const at = shapes(p, "fibers", "dots").map(center);
      assert.equal(at.length, Math.round(G.FIBERS * (1 - lost)));
      // As much rim for each fiber as at the start, and every fiber in it.
      assert.ok(
        Math.abs(rim(p) / whole - at.length / G.FIBERS) < 0.01,
        `${lost}`,
      );
      for (const q of at) {
        assert.ok(
          insidePolygon(disc!, q) && !insidePolygon(cup!, q),
          `${lost}: ${q.join(", ")}`,
        );
      }
      const wide = width(cup!) / width(disc!);
      assert.ok(wide >= last);
      last = wide;
      const words = written(p);
      assert.ok(words.includes(`${at.length} of ${G.FIBERS} dots left`));
      assert.ok(
        words.includes(`cup: ${wide.toFixed(1)} of the width`),
        `${lost}: ${wide}`,
      );
      assert.match(words, /numbers are an example/);
    }
    // Cut through, a line for each ten dots.
    for (const lost of [0, 0.2, 0.5, 0.8]) {
      const [m] = of({ shows: "nerve", lost }, "bundles", "lines");
      assert.equal(m!.path.length, Math.round(10 * (1 - lost)), `${lost}`);
    }
  });

  void test("what is missing is missing, off to the side first, and nothing is black", () => {
    for (const gaps of GAPS) {
      const p: Shown = { shows: "sight", gaps };
      for (const thing of G.THINGS) {
        assert.ok(
          of(p, "there", thing.key).length > 0,
          `${gaps}: ${thing.key}`,
        );
        const { how } = G.noticed(thing.at, gaps);
        assert.equal(
          of(p, "seen", thing.key).length === 0,
          how === "missing",
          `${gaps}: ${thing.key}`,
        );
      }
      for (const m of of(p, "seen")) {
        if (m.fill !== null) {
          const [r, g, b] = m.fill;
          assert.ok(Math.max(r, g, b) > 0.2, `${gaps}: ${m.key}`);
        }
      }
    }
    const missing = (gaps: number): string[] =>
      G.THINGS.filter((t) => G.noticed(t.at, gaps).how === "missing").map(
        (t) => t.key,
      );
    assert.deepEqual(missing(0), []);
    assert.deepEqual(missing(1), ["child"]);
    assert.deepEqual(missing(2), ["bird", "child", "ball"]);
    // What is blurred is in a dashed line too, toward its edge.
    assert.equal(
      G.noticed(G.THINGS.find((t) => t.key === "tree")!.at, 1).how,
      "blurred",
    );
    // The first is far off to one side; the middle is seen all along.
    assert.ok(Math.abs(G.PATCHES[0]!.at[0]) > 0.6);
    assert.equal(G.noticed([0, 0], 2).how, "seen");
    // The dashed line is round what is lost, and only on what is there.
    const [x0, x1] = span(points({ shows: "sight", gaps: 2 }, "gaps"), 0);
    assert.ok(x0 >= G.inScene(-3.95, [-1, 0])[0] - 0.05 && x1 < 0);
    assert.match(written({ shows: "sight" }), /blurred or missing/);
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const [x0, y0, x1, y1] = G.GLAUCOMA_BOUNDS;
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, [x, y]] of Object.entries(
        G.glaucomaAnchors(build(p)),
      )) {
        const near = Math.min(...points(p, part).map((q) => far(q, [x, y])));
        const on = of(p, part).some((m) => inside(m, [x, y]));
        assert.ok(on || near < 0.12, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another", () => {
    for (const p of ALL) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = points(p, ...key.split("/").filter((k) => k !== ""));
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [key, last] of [
      ["follow", G.FOLLOW_LAST],
      ["drain", G.DRAIN_LAST],
      ["closes", 1],
      ["lost", G.LOST_LAST],
      ["gaps", G.GAPS_LAST],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${last}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = G.Glaucoma.props.parse(p);
      const absent = G.Glaucoma.absent!(props, {} as never);
      const here = drawnKeys(els(p));
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"shows": "([a-z]+)"/.exec(why)![1] as G.GlaucomaView;
        const [, key, at] = /"(follow|gaps)" (\d)/.exec(why) ?? [];
        const says: Shown = {
          shows,
          ...(key === undefined || why.includes("and with")
            ? {}
            : { [key]: Number(at) }),
        };
        assert.ok(drawnKeys(els(says)).has(part), `${part} ${why}`);
      }
    }
  });

  void test("it is calm: no odds, no blame and no treatment on it", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\d+ ?%|\d+ in \d+|blind\b|blindness|medicine|drops? a day|laser|surgery|should|must|tunnel/i,
      );
    }
    assert.match(
      written({ shows: "pressure" }),
      /at a usual pressure.*never have it/s,
    );
  });
});
