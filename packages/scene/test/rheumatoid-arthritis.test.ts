/**
 * What happens in rheumatoid arthritis (rheumatoid-arthritis.ts): the hand
 * is the library's own; what is said of lining, fluid and cartilage is the
 * area of what is drawn; the lining grows in from the edge, and the bone is
 * worn only where the lining alone covers it; the same joints are marked on
 * both sides; and osteoarthritis has no attack in it.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { draw, inside, issues, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import { decodeLoop } from "../src/figure.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as G from "../src/rheumatoid-arthritis.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "RheumatoidArthritis";
type Shown = Partial<G.ArthritisBuild>;
const upTo = (last: number, per: number): number[] =>
  Array.from({ length: Math.round(last * per) + 1 }, (_, i) => i / per);
const ATTACK = upTo(1, 20);
const COURSE = upTo(G.COURSE_LAST, 20);
const FELT = upTo(G.FELT_LAST, 10);
const WEARS = upTo(1, 40);
const ALL: readonly Shown[] = [
  ...ATTACK.map((attack): Shown => ({ shows: "place", attack })),
  ...COURSE.map((course): Shown => ({ shows: "joint", course })),
  ...FELT.map((felt): Shown => ({ shows: "body", felt })),
  ...WEARS.map((wears): Shown => ({ shows: "kinds", wears })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.ArthritisBuild => ({
  shows: "place",
  attack: 1,
  course: G.COURSE_LAST,
  felt: G.FELT_LAST,
  wears: 1,
  outline: undefined,
  ...p,
});
const els = (p: Shown): Element[] => G.drawArthritis(build(p));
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
  readonly body: { readonly parts: readonly (typeof G.HAND)[number][] };
}
const areaOf = (loop: readonly Vec[]): number =>
  Math.abs(
    loop.reduce((n, [x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length]!;
      return n + x * v - u * y;
    }, 0),
  ) / 2;
const areas = (loops: readonly (readonly Vec[])[]): number =>
  loops.reduce((n, l) => n + areaOf(l), 0);
const crosses = (loop: readonly Vec[]): boolean => {
  const side = (a: Vec, b: Vec, p: Vec): number =>
    (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const n = loop.length;
  return loop.some((a, i) => {
    const b = loop[(i + 1) % n]!;
    return loop.some((c, k) => {
      const d = loop[(k + 1) % n]!;
      return (
        k > i + 1 &&
        !(i === 0 && k === n - 1) &&
        side(a, b, c) * side(a, b, d) < -1e-12 &&
        side(c, d, a) * side(c, d, b) < -1e-12
      );
    });
  });
};

void suite("what happens in rheumatoid arthritis", () => {
  void test("the hand is the library's own, and what is marked is its joints, the same on both sides", () => {
    const { parts } = (
      JSON.parse(
        fs.readFileSync(
          new URL("../anatomy/figures/hand.json", import.meta.url),
          "utf8",
        ),
      ) as FigureFile
    ).body;
    assert.deepEqual(
      G.HAND,
      parts.map(({ key, d, shadow, light }) => ({ key, d, shadow, light })),
    );
    const near = (key: string, p: Vec): number =>
      Math.min(
        ...decodeLoop(parts.find((x) => x.key === key)!.d[0]!).map((q) =>
          far(q, p),
        ),
      );
    for (const { between, at } of G.HAND_JOINTS) {
      for (const key of between) {
        assert.ok(near(key, at) < 45, `${key} ${near(key, at)}`);
      }
      // Never the joint by the fingertip, which it mostly spares.
      assert.ok(!between.some((k) => k.startsWith("distal")));
    }
    for (const felt of FELT) {
      for (const key of ["handJoints", "footJoints", "otherJoints"]) {
        const all = shapes({ shows: "body", felt }, key).map(center);
        for (const [x, y] of all) {
          assert.ok(
            all.some((q) => far(q, [-x, y]) < 1e-6),
            `${felt} ${key}`,
          );
        }
      }
    }
  });

  void test("the amounts said are the areas drawn, and the bars are as long", () => {
    const much = (
      p: Shown,
      key: string,
    ): { lining: number; fluid: number; cartilage: number } => {
      const area = (what: string): number =>
        areas(shapes(p, key, what, "body"));
      return {
        lining: area("lining"),
        fluid: area("fluid"),
        cartilage: area("cartilage"),
      };
    };
    let last = { lining: 1, fluid: 1, cartilage: 1 };
    for (const course of COURSE) {
      const p: Shown = { shows: "joint", course };
      const [was, now] = [much(p, "healthy"), much(p, "changed")];
      const words = written(p);
      const bars = of(p, "amounts")
        .filter((m) => m.fill !== null)
        .map((m) => span(outlines(m).flat(), 0));
      (["lining", "fluid", "cartilage"] as const).forEach((key, i) => {
        const n = now[key] / was[key];
        assert.ok(
          words.includes(`${key}: ${G.saidOf(n)}`),
          `${course}: ${key} ${n}`,
        );
        const [x0, x1] = bars[i]!;
        assert.ok(
          Math.abs((x1 - x0) / G.BARS.k - n) < 1e-6,
          `${course}: ${key}`,
        );
      });
      const n = {
        lining: now.lining / was.lining,
        fluid: now.fluid / was.fluid,
        cartilage: now.cartilage / was.cartilage,
      };
      assert.ok(
        n.lining >= last.lining - 1e-9,
        `${course}: the lining only thickens`,
      );
      assert.ok(
        n.cartilage <= last.cartilage + 1e-9,
        `${course}: cartilage only thins`,
      );
      assert.ok(
        n.fluid >= 1 - 1e-9 && (course < 2 || n.fluid > 2),
        `${course}: ${n.fluid}`,
      );
      // Cartilage is as it was until the lining has grown over it.
      assert.ok(course > 3 || Math.abs(n.cartilage - 1) < 1e-9);
      last = n;
      assert.match(words, /amounts are an example/);
    }
    assert.ok(last.cartilage < 0.6 && last.lining > 5);
  });

  void test("fluid, lining and bone never cross, and the immune cells end in the lining", () => {
    const changes = [
      ...COURSE.map((n) => G.courseAt(n)),
      ...WEARS.map((rough) => ({ ...G.HEALTHY, rough })),
    ];
    for (const c of changes) {
      const j = G.jointOf(c);
      for (const [name, loop] of Object.entries({
        fluid: j.fluid,
        lining: j.lining,
        upper: j.upper,
        lower: j.lower,
        upperCartilage: j.upperCartilage,
        lowerCartilage: j.lowerCartilage,
      })) {
        assert.ok(!crosses(loop), `${JSON.stringify(c)} ${name}`);
      }
      for (const q of j.cells) {
        assert.ok(insidePolygon(j.lining, q));
      }
      // The two bones are parted by their cartilage and the fluid.
      const gap =
        Math.min(...j.upper.filter((p) => p[1] < 0).map((p) => p[1])) -
        Math.max(
          ...j.lower.filter((p) => Math.abs(p[0]) < 0.05).map((p) => p[1]),
        );
      assert.ok(gap > 0.05, `${JSON.stringify(c)} ${gap}`);
    }
  });

  void test("the lining grows in from the edge, and bone is worn only where the lining alone covers it", () => {
    const angle = ([x, y]: Vec): number =>
      (Math.atan2(Math.abs(x), -y) * 180) / Math.PI;
    const inner = (course: number): number =>
      Math.min(...G.jointOf(G.courseAt(course)).over.map(angle));
    assert.ok(inner(2) >= G.EDGE - 0.1);
    assert.ok(inner(2.5) < G.EDGE && inner(3) < inner(2.5));
    const healthy = G.jointOf(G.HEALTHY).upper;
    const worn = G.jointOf(G.courseAt(4)).upper;
    const lost = worn
      .filter((p, i) => far([0, 0], healthy[i]!) - far([0, 0], p) > 0.02)
      .map(angle);
    assert.ok(lost.length > 6);
    assert.ok(
      lost.every((a) => a > G.EDGE - 1 && a < G.BARE),
      `${Math.min(...lost)} to ${Math.max(...lost)}`,
    );
    for (const course of [0, 1, 2, 3]) {
      assert.deepEqual(
        G.jointOf(G.courseAt(course)).upper,
        healthy,
        `${course}`,
      );
    }
  });

  void test("of the two kinds, each line is said once what it says is drawn", () => {
    for (const wears of WEARS) {
      const words = written({ shows: "kinds", wears });
      const [ra, oa] = [
        G.courseAt(G.COURSE_LAST * wears),
        { ...G.HEALTHY, rough: wears },
      ].map((c) => G.jointOf(c));
      if (words.includes("grows over the cartilage.")) {
        assert.ok(G.courseAt(G.COURSE_LAST * wears).over > 0.5, `${wears}`);
      }
      if (words.includes("worn from the edges.")) {
        assert.ok(G.amountsOf(ra!).cartilage < 0.95, `${wears}`);
      }
      if (words.includes("down and gets rough.")) {
        assert.ok(G.amountsOf(oa!).cartilage < 0.95, `${wears}`);
      }
    }
    // "A healthy joint" is said only while no immune cell is there, and
    // "attacks the lining" only once they are in it.
    for (const wears of [...upTo(0.3, 500), ...WEARS]) {
      const p: Shown = { shows: "kinds", wears };
      const words = written(p);
      const cells = shapes(p, "rheumatoid", "immuneCells").map(center);
      assert.equal(words.includes("A healthy joint"), cells.length === 0);
      if (words.includes("on their way in.")) {
        assert.ok(cells.length > 0, `${wears}`);
      }
      if (words.includes("attacks the lining.")) {
        const lining = shapes(p, "rheumatoid", "lining");
        const out = cells.filter(
          (c) => !lining.some((l) => insidePolygon(l, c)),
        );
        assert.deepEqual(out, [], `${wears}`);
      }
    }
    assert.match(written({ shows: "kinds", wears: 0 }), /A healthy joint/);
    const all = written({ shows: "kinds" });
    for (const s of [
      "grows over",
      "worn from",
      "gets rough",
      "at the edges.",
    ]) {
      assert.ok(all.includes(s), s);
    }
  });

  void test("osteoarthritis has no immune cells in it, and grows bone where the other wears it", () => {
    for (const wears of WEARS) {
      const p: Shown = { shows: "kinds", wears };
      assert.equal(of(p, "osteoarthritis", "immuneCells").length, 0);
      assert.equal(
        of(p, "rheumatoid", "immuneCells").length > 0 || wears < 0.04,
        true,
        `${wears}`,
      );
    }
    const reach = (c: G.Change): number => {
      const [a, b] = span(
        G.jointOf(c).upper.filter((p) => p[1] < 0.3),
        0,
      );
      return b - a;
    };
    assert.ok(reach({ ...G.HEALTHY, rough: 1 }) > reach(G.HEALTHY) + 0.1);
    assert.ok(
      G.amountsOf(G.jointOf({ ...G.HEALTHY, rough: 1 })).cartilage < 0.6,
    );
    assert.match(
      written({ shows: "kinds" }),
      /isn't an attack by.*the immune system/s,
    );
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const [x0, y0, x1, y1] = G.ARTHRITIS_BOUNDS;
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, [x, y]] of Object.entries(
        G.arthritisAnchors(build(p)),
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
      ["attack", 1],
      ["course", G.COURSE_LAST],
      ["felt", G.FELT_LAST],
      ["wears", 1],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${last}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = G.RheumatoidArthritis.props.parse(p);
      const absent = G.RheumatoidArthritis.absent!(props, {} as never);
      const here = drawnKeys(els(p));
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"shows": "([a-z]+)"/.exec(why)![1] as G.ArthritisView;
        const [, felt] = /"felt" (\d)/.exec(why) ?? [];
        assert.ok(
          drawnKeys(
            els({
              shows,
              ...(felt === undefined ? {} : { felt: Number(felt) }),
            }),
          ).has(part),
          `${part} ${why}`,
        );
      }
    }
  });

  void test("it is calm: no odds, no blame and no treatment on it", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\d+ ?%|\d+ in \d+|cripp|deform|destroy|medicine|drug|surgery|should see|must|smok|women|weight|wear and tear/i,
      );
    }
    assert.match(written({ shows: "place" }), /isn't fully known/);
    assert.match(
      written({ shows: "body", felt: 1 }),
      /usually the same ones on both sides/,
    );
  });
});
