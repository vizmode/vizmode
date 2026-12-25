/**
 * What happens to a biopsy sample (biopsy.ts): a slice and a hair are to
 * one scale, and as thick as is said; the closer field is the same place
 * enlarged; staining changes colors and never the cells; and it is calm.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as G from "../src/biopsy.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Biopsy";
type Shown = Partial<G.BiopsyBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const STACK = along(1, G.STACK_LAST, G.STACK_LAST - 1);
const ALL: readonly Shown[] = [
  ...along(0, G.STEP_LAST, 40).map((step): Shown => ({ shows: "way", step })),
  ...along(0, 1, 20).map((stain): Shown => ({ shows: "slice", stain })),
  ...along(0, 1, 20).map((closer): Shown => ({ shows: "compare", closer })),
  ...STACK.map((stack): Shown => ({ shows: "thin", stack })),
  ...along(0, 1, 20).map((more): Shown => ({ shows: "wait", more })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.BiopsyBuild => ({
  shows: "way",
  step: G.STEP_LAST,
  stain: 1,
  closer: 0,
  stack: G.STACK_LAST,
  more: 1,
  outline: undefined,
  ...p,
});
const els = (p: Shown): Element[] => G.drawBiopsy(build(p));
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

void suite("what happens to a biopsy sample", () => {
  void test("a slice is as thin beside the hair as it is said to be", () => {
    const { slice, hair, k } = G.THIN;
    assert.equal(Number.isInteger(hair / slice), true);
    for (const stack of STACK) {
      const p: Shown = { shows: "thin", stack };
      const across = span(points(p, "hair", "body"), 0);
      assert.ok(Math.abs((across[1] - across[0]) / k - hair) < 0.5);
      const all = shapes(p, "slices");
      assert.equal(all.length, stack);
      // Each lies on the one below, with a hairline of light between them.
      const [low, high] = span(all.flat(), 1);
      const per = (high - low) / stack / k;
      assert.ok(Math.abs(per - slice) < 0.4, `${stack}: ${per}`);
      const words = written(p);
      assert.ok(
        words.includes(
          stack === 1 ? "one slice |" : `${stack} slices, one on another`,
        ),
      );
      assert.ok(words.includes(`about ${slice} thousandths | of a millimeter`));
      assert.ok(words.includes("drawn to one scale"));
    }
    const full: Shown = { shows: "thin" };
    const [a, b] = [
      span(points(full, "slices"), 1),
      span(points(full, "hair"), 1),
    ];
    assert.ok(Math.abs(a[1] - b[1]) < 0.03 && Math.abs(a[0] - b[0]) < 0.03);
    assert.ok(written(full).includes(`It takes ${hair / slice} of them`));
  });

  void test("the closer field is the same place, as many times closer as it says", () => {
    const p: Shown = { shows: "slice" };
    const times = G.FIELD.wide / G.FIELD.close;
    assert.ok(written(p).includes(`the same place, ${times} times closer`));
    const round = (key: string): { at: Vec; r: number } => {
      const ps = points(p, key, "body");
      const [x0, x1] = span(ps, 0);
      return { at: center(ps), r: (x1 - x0) / 2 };
    };
    const [wide, close] = [round("seen"), round("closer")];
    const nuclei = shapes(p, "seen", "nuclei").map(center);
    const shown = shapes(p, "closer", "nuclei").map(center);
    const inIt = shown.filter((q) => far(q, close.at) < close.r * 0.95);
    assert.ok(inIt.length > 20, `${inIt.length}`);
    for (const q of inIt) {
      const from: Vec = [
        wide.at[0] + (q[0] - close.at[0]) / times,
        wide.at[1] + (q[1] - close.at[1]) / times,
      ];
      assert.ok(nuclei.some((n) => far(n, from) < 0.01));
    }
    // The ring on the wide field is as wide as what the closer one shows.
    const rings = shapes(p, "whereCloser").filter(
      (l) => far(center(l), wide.at) < 0.01,
    );
    assert.ok(
      rings.some((l) => {
        const [x0, x1] = span(l, 0);
        return Math.abs((x1 - x0) / 2 - close.r / times) < 0.03;
      }),
    );
    // And both are one tissue where usual tissue is compared, all the way.
    for (const closer of along(0, 1, 10)) {
      assert.ok(
        Math.abs(
          G.acrossAt(closer) * (1 + (times - 1) * closer) - G.FIELD.wide,
        ) < 1e-9,
      );
    }
  });

  void test("staining changes the colors, and never the cells", () => {
    const at = (stain: number) =>
      of({ shows: "slice", stain }, "closer", "nuclei");
    const shape = (all: readonly Mark[]): string =>
      JSON.stringify(all.map((m) => outlines(m)));
    const first = at(0);
    const colors = new Set<string>();
    for (const stain of along(0, 1, 10)) {
      assert.equal(shape(at(stain)), shape(first), `${stain}`);
      colors.add(JSON.stringify(at(stain).map((m) => m.fill)));
      const words = written({ shows: "slice", stain });
      assert.equal(words.includes("Before it is stained"), stain === 0);
      assert.equal(words.includes("Stained, its cells"), stain === 1);
      assert.equal(words.includes("blue-purple"), stain > 0);
    }
    assert.equal(colors.size, 11);
  });

  void test("what is said to differ does, and what isn't is the same kind of tissue", () => {
    const [usual, different] = [G.tissueOf(false), G.tissueOf(true)];
    const uneven = (t: G.Tissue): number => {
      const all = t.glands.map((g) => {
        const r = g.rim.map((q) => far(q, g.at));
        return Math.max(...r) / Math.min(...r);
      });
      return all.reduce((n, x) => n + x, 0) / all.length;
    };
    assert.ok(uneven(different) > uneven(usual) + 0.2);
    assert.ok(different.between.length > 2 * usual.between.length);
    assert.equal(different.glands.length, usual.glands.length);
    // No small cell lies in a gland.
    for (const t of [usual, different]) {
      for (const [x, y] of t.between) {
        for (const g of t.glands) {
          assert.ok(
            far([x, y], g.at) > Math.min(...g.rim.map((q) => far(q, g.at))),
          );
        }
      }
    }
  });

  void test("each step comes in its turn, and every slice has the sample's outline", () => {
    for (let step = 0; step <= G.STEP_LAST; step++) {
      const words = written({ shows: "way", step });
      G.WAY.forEach(([name, too], i) => {
        assert.equal(words.includes(name), i <= step, `${step}: ${name}`);
        assert.equal(words.includes(too), i <= step, `${step}: ${too}`);
      });
    }
    const form = (loop: readonly Vec[]): number => {
      const [x, y] = [span(loop, 0), span(loop, 1)];
      return (x[1] - x[0]) / (y[1] - y[0]);
    };
    const own = form(shapes({}, "piece", "body")[0]!);
    for (const key of ["unstained", "stained"]) {
      assert.ok(
        Math.abs(form(shapes({}, key, "onIt", "body")[0]!) - own) < 0.01,
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const [x0, y0, x1, y1] = G.BIOPSY_BOUNDS;
      // What is cut off by a field's edge isn't seen past it.
      for (const m of f.marks.filter((q) => (q.clip ?? []).length === 0)) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, [x, y]] of Object.entries(G.biopsyAnchors(build(p)))) {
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
    for (const [key, first, last] of [
      ["step", 0, G.STEP_LAST],
      ["stain", 0, 1],
      ["closer", 0, 1],
      ["stack", 1, G.STACK_LAST],
      ["more", 0, 1],
    ] as const) {
      for (const n of [first - 0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${last}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = G.Biopsy.props.parse(p);
      const absent = G.Biopsy.absent!(props, {} as never);
      const here = drawnKeys(els(p));
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"shows": "([a-z]+)"/.exec(why)![1] as G.BiopsyView;
        const [, step] = /"step" (\d)/.exec(why) ?? [];
        assert.ok(
          drawnKeys(
            els({
              shows,
              ...(step === undefined ? {} : { step: Number(step) }),
            }),
          ).has(part),
          `${part} ${why}`,
        );
      }
    }
  });

  void test("it is calm: no odds, no disease named, and no one's own result", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\d+ ?%|\d+ in \d+|cancer|tumou?r|malignan|benign|abnormal|danger|risk|must|worr/i,
      );
    }
    assert.match(
      written({ shows: "compare" }),
      /can't tell anyone their own result.*usual tissue.*looks different|usual tissue.*looks different.*can't tell anyone their own result/s,
    );
    const wait = written({ shows: "wait" });
    assert.match(wait, /The NHS says results can \| take a few weeks or more/);
    assert.match(wait, /longer wait doesn't mean bad news/);
  });
});
