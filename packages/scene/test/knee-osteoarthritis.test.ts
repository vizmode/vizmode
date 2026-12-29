/**
 * Osteoarthritis of the knee (knee-osteoarthritis.ts, knee-change.ts),
 * read back from the drawing: the cartilage, the space, the spurs, the
 * lining and the fluid change together, and the amounts written are the
 * ones drawn. Counts and bars are the numbers given, and nothing drawn
 * reads as advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as C from "../src/knee-change.ts";
import * as M from "../src/knee-osteoarthritis.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "KneeOsteoarthritis";
type Shown = Partial<M.KneeBuild>;
const steps = (shows: M.KneeView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.KNEE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.KNEE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.KneeBuild => ({
  shows: "changes",
  step: 0,
  ...p,
});
const els = (p: Shown): Element[] => M.drawKneeOsteoarthritis(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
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
const wide = (ps: readonly Vec[]): number => {
  const [a, b] = span(ps, 0);
  return b - a;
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
const COURSE = steps("changes", 8);
const changeOf = (p: Shown): number => M.changeAt(p.step!);
/** A drawn shape, in the knee's millimeters. */
const O = M.put([0, 0]);
const inMm = (l: readonly Vec[]): Vec[] =>
  l.map(([x, y]) => [(x - O[0]) / M.K, (y - O[1]) / M.K]);
const area = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((n, [x, y], i) => {
      const [u, v] = l[(i + 1) % l.length]!;
      return n + x * v - u * y;
    }, 0),
  ) / 2;
/** Where a closed loop crosses a line up and down at `x`, lowest first. */
const crossings = (l: readonly Vec[], x: number): number[] =>
  l
    .flatMap((b, i): number[] => {
      const a = l.at(i - 1)!;
      return a[0] <= x !== b[0] <= x
        ? [a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])]
        : [];
    })
    .toSorted((p, q) => p - q);
const WORN = 24;

void suite("osteoarthritis of the knee", { concurrency: false }, () => {
  void test("one number changes the whole joint, and the amounts written are the ones drawn", () => {
    const seen: M.Amounts[] = [];
    const first = area(shapes(COURSE[0]!, "lining", "body").flat());
    assert.ok(first > 0);
    for (const p of COURSE) {
      const a = M.amountsOf(changeOf(p));
      seen.push(a);
      // The cartilage, measured on what is drawn: two layers where the bones meet.
      const layers = shapes(p, "cartilage", "body")
        .map((l) => crossings(inMm(l), WORN))
        .filter((c) => c.length >= 2)
        .map((c) => c.at(-1)! - c[0]!);
      assert.equal(layers.length, 2, name(p));
      const thick = layers.reduce((n, v) => n + v, 0);
      assert.ok(near(thick, a.cartilage, 0.12), `${name(p)}: ${thick}`);
      // The space between the bones there.
      const shin = crossings(inMm(shapes(p, "tibia", "body")[0]!), WORN).at(
        -1,
      )!;
      const thigh = crossings(inMm(shapes(p, "femur", "body")[0]!), WORN)[0]!;
      assert.ok(
        near(thigh - shin, a.space, 0.25),
        `${name(p)}: ${thigh - shin}`,
      );
      assert.ok(a.space > a.cartilage, `${name(p)}: the cartilage fits in it`);
      for (const r of M.ROWS) {
        const bar = shapes(p, "amounts", `${r.key}Row`, "bar");
        const v = a[r.key];
        assert.equal(bar.length, v < 0.05 ? 0 : 1, `${name(p)}: ${r.key}`);
        if (bar.length > 0) {
          assert.ok(near(wide(bar[0]!), v * M.BAR.per, 1e-6), r.key);
        }
        const [, says] = texts(els(p)).find(([k]) =>
          k.endsWith(`/${r.key}Row/n`),
        )!;
        assert.equal(says, r.says(v), r.key);
      }
    }
    for (let i = 1; i < seen.length; i++) {
      const [was, now] = [seen[i - 1]!, seen[i]!];
      assert.ok(now.cartilage < was.cartilage, "less cartilage");
      assert.ok(now.space < was.space, "less space");
      assert.ok(now.spur >= was.spur, "larger spurs");
      // The sides draw in a hair as the thigh bone settles, before they swell.
      assert.ok(now.lining > was.lining - 0.003, "a thicker lining");
      assert.ok(now.fluid > was.fluid - 0.003, "more fluid");
    }
    const [healthy, late] = [seen[0]!, seen.at(-1)!];
    assert.ok(near(healthy.cartilage, C.THICK.inner, 0.08), "as measured");
    assert.equal(healthy.spur, 0);
    // A quarter or more was left, on average, in the most changed knees.
    assert.ok(late.cartilage / healthy.cartilage >= 0.25);
    assert.ok(late.spur > 3 && late.lining > 2 && late.fluid > 1.4);
  });

  void test("the bones never pass through each other, nor one cartilage through the other", () => {
    for (const c of [0, 0.2, 0.4, 0.6, 0.8, 1]) {
      const k = C.kneeAt(c);
      for (let x = -38; x <= 34; x += 1) {
        const [low, high] = [
          crossings(k.tibia, x).at(-1)!,
          crossings(k.femur, x)[0]!,
        ];
        assert.ok(high === undefined || high > low, `${c}: bone at ${x}`);
      }
      for (const side of ["inner", "outer"] as const) {
        const of = (bone: "femur" | "tibia") =>
          k.layers.find((l) => l.bone === bone && l.side === side)!;
        for (const [x, y] of of("femur").face) {
          const under = C.heightAt(of("tibia").face, x);
          assert.ok(
            Number.isNaN(under) || y > under - 0.05,
            `${c}: ${side} at ${x}: ${y - under}`,
          );
        }
      }
    }
  });

  void test("a meniscus lies between the two cartilages, and the inner one is pushed out", () => {
    for (const c of [0, 0.5, 1]) {
      const k = C.kneeAt(c);
      const femur = k.layers.find(
        (l) => l.bone === "femur" && l.side === "outer",
      )!.face;
      for (const [x, y] of k.menisci.outer) {
        const over = C.heightAt(femur, x);
        assert.ok(Number.isNaN(over) || y <= over + 0.01, `${c}: ${x}`);
      }
    }
    const far = (c: number): number =>
      Math.max(...C.kneeAt(c).menisci.inner.map((q) => q[0]));
    assert.ok(far(1) > far(0) + 2);
  });

  void test("no nerve ends in cartilage, and each ends in the part it is drawn to", () => {
    const p = { shows: "pain", step: 0 } as const;
    const k = C.kneeAt(M.SORE);
    const layers = k.layers.map((l) => [...l.on, ...l.face.toReversed()]);
    const holds = (loop: readonly Vec[], [x, y]: Vec): boolean => {
      const c = crossings(loop, x);
      return c.filter((v) => v < y).length % 2 === 1;
    };
    const parts: Record<string, readonly (readonly Vec[])[]> = {
      lining: (["inner", "outer"] as const).map((s) => [
        ...k.capsule[s],
        ...k.lining[s].toReversed(),
      ]),
      menisci: [k.menisci.inner, k.menisci.outer],
      femur: [k.femur],
      tibia: [k.tibia],
    };
    const all = M.nervesTo(k);
    assert.deepEqual([...new Set(all.map((n) => n.to))].sort(), [
      "femur",
      "lining",
      "menisci",
      "tibia",
    ]);
    for (const { to, way } of all) {
      const end = way.at(-1)!;
      assert.ok(!layers.some((l) => holds(l, end)), `${to}: in cartilage`);
      assert.ok(
        parts[to]!.some((l) => holds(l, end)),
        `${to}: ${end.join()}`,
      );
    }
    assert.equal(shapes(p, "nerves", "ends").length, all.length);
    assert.match(written(p, "/subtitle"), /Cartilage has no nerves/);
  });

  void test("dots and bars are the numbers each study found, and each study is introduced", () => {
    const xray = { shows: "pain", step: 2 } as const;
    for (const x of M.XRAY) {
      assert.equal(shapes(xray, x.key, "yes").length, x.n);
      assert.equal(shapes(xray, x.key, "no").length, 100 - x.n);
      assert.match(written(xray, `/${x.key}/yesSaid`), new RegExp(`^${x.n} `));
      assert.match(
        written(xray, `/${x.key}/noSaid`),
        new RegExp(`^${100 - x.n} `),
      );
    }
    assert.match(written(xray), /6,880 people.*Hannan 2000/);
    assert.match(written(xray), /isn't unrelated.*Neogi 2009/);
    const charts = [
      [0, M.AGES, M.PER.ages, /Guillemin 2011/],
      [1, M.RISKS, M.PER.risks, /Silverwood 2015/],
      [2, M.LOADS, M.PER.loads, /five people \(Kutzner 2010\)/],
    ] as const;
    for (const [step, rows, per, study] of charts) {
      const p = { shows: "who", step } as const;
      for (const r of rows) {
        assert.ok(near(wide(shapes(p, r.key, "bar")[0]!), r.n * per, 1e-6));
      }
      assert.match(written(p, "/subtitle"), study);
    }
    const eased = { shows: "helps", step: 0 } as const;
    for (const e of M.EASED) {
      const [bar] = shapes(eased, e.key, "bar");
      const [scale] = shapes(eased, e.key, "scale");
      assert.ok(near(wide(bar!) / wide(scale!), e.n / 100, 1e-6));
      assert.match(
        written(eased, `/${e.key}/n`),
        new RegExp(`^${Math.round(e.n)} points less`),
      );
    }
    assert.match(written(eased), /139 trials with 12,468 people/);
    const lasts = { shows: "helps", step: 2 } as const;
    for (const l of M.LASTS) {
      assert.equal(shapes(lasts, l.key, "yes").length, Math.round(l.n));
      assert.equal(shapes(lasts, l.key, "no").length, 100 - Math.round(l.n));
    }
    assert.match(written(lasts), /after 25 years \(Evans 2019\)/);
  });

  void test("nothing drawn is advice, blame, a medicine or a dose, and the cautions are in the pictures", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\bavoid|\bdose|\bpill|\bmust\b|too heavy|lose weight/i,
    );
    const says = (shows: M.KneeView, step: number): string =>
      written({ shows, step });
    for (const step of [0, 1, 2, 3]) {
      assert.match(says("changes", step), /one example.*always get worse/);
      assert.match(says("changes", step), /isn't simply wear/);
      assert.match(says("changes", step), /Rheumatoid arthritis is another/);
    }
    for (const step of [0, 1, 2]) {
      assert.match(says("pain", step), /hot and swollen.*urgent help/);
    }
    assert.match(says("who", 0), /Never one person's own chance/);
    assert.match(says("who", 1), /never one person's own, and no one's fault/);
    assert.match(says("helps", 0), /low for pain, moderate for moving/);
    assert.match(says("helps", 1), /any operation has risks/);
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
    }
    for (const shows of M.KNEE_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.KNEE_BOUNDS;
    for (const p of ALL) {
      const all = marks(p)
        .filter((m) => !m.key.includes("/pane/"))
        .flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.kneeAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => Math.hypot(q[0] - at[0], q[1] - at[1])),
        );
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or a line or shape it isn't written on, at any whole step", () => {
    for (const p of STATES) {
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter(
          (m) =>
            !m.key.includes("/pane/") &&
            !words.some((w) => `${m.key}/`.includes(`${w.key}/`)),
        )
        .flatMap((m) =>
          outlines(m).map((points) => ({ key: m.key, points: [...points] })),
        );
      for (const [i, a] of words.entries()) {
        for (const b of words.slice(i + 1)) {
          assert.ok(
            a.x[1] + 0.13 < b.x[0] ||
              b.x[1] + 0.13 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, points } of loose) {
          const crosses = points.some(
            (q, k) =>
              k > 0 &&
              Array.from({ length: 9 }, (_, j) => j / 8).some((u) => {
                const o = points[k - 1]!;
                const x = o[0] + (q[0] - o[0]) * u;
                const y = o[1] + (q[1] - o[1]) * u;
                return (
                  x > a.x[0] - 0.02 &&
                  x < a.x[1] + 0.02 &&
                  y > a.y[0] - 0.02 &&
                  y < a.y[1] + 0.02
                );
              }),
          );
          assert.ok(!crosses, `${name(p)}: ${a.key} lies over ${key}`);
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.KNEE_VIEWS) {
      for (const n of [-0.1, M.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${M.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.KneeOsteoarthritis.absent!(
        M.KneeOsteoarthritis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(changes|pain|who|helps)"/.exec(how)![1] as M.KneeView;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(els({ shows, step: Number(n ?? 0) })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
