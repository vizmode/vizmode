/**
 * How the neuromuscular junction works (neuromuscular.ts): one signal goes
 * from the nerve's end to the fiber's pull in order; the margin beside it is
 * counted, here again from the drawing, against what the fiber needs; and the
 * acetylcholine is gone at the end, so that it can happen again.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { draw, inside, issues, marksOf, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as J from "../src/neuromuscular.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "NeuromuscularJunction";
type Shown = Partial<J.JunctionBuild>;
const COURSE = Array.from({ length: J.COURSE_LAST * 20 + 1 }, (_, i) => i / 20);
const ALL: readonly Shown[] = [
  ...COURSE.map((course) => ({ course })),
  { shows: "margin" },
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): J.JunctionBuild => ({
  shows: "signal",
  course: 3,
  ...p,
});
const els = (p: Shown): Element[] => J.drawJunction(build(p));
const has = (p: Shown, part: string): boolean => drawnKeys(els(p)).has(part);
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
/** Each closed shape drawn there, as its points. */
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
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const toLine = (l: readonly Vec[], p: Vec): number =>
  Math.min(
    ...l.map((a, i) => {
      const b = l[(i + 1) % l.length]!;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t =
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
      const u = Math.min(1, Math.max(0, t));
      return far(p, [a[0] + u * dx, a[1] + u * dy]);
    }),
  );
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
    .join(" ");

/** Every receptor in the fiber's membrane, as drawn: its two lobes, and how far apart they are. */
function receptorsDrawn(p: Shown): { at: number; apart: number }[] {
  const xs = shapes(p, "receptors")
    .map((s) => center(s)[0])
    .toSorted((a, b) => a - b);
  assert.equal(xs.length % 2, 0);
  return Array.from({ length: xs.length / 2 }, (_, i) => ({
    at: (xs[2 * i]! + xs[2 * i + 1]!) / 2,
    apart: xs[2 * i + 1]! - xs[2 * i]!,
  }));
}
const SHUT = receptorsDrawn({ course: 0 })[0]!.apart;
const WIDE = receptorsDrawn({ course: 3 })[0]!.apart;
/** How many are open, counted from the lobes: nearer to as far apart as they go. */
const openDrawn = (course: number): number =>
  receptorsDrawn({ course }).filter((r) => r.apart >= (SHUT + WIDE) / 2 - 1e-6)
    .length;
/** How many molecules of acetylcholine are over the gap and whole. */
const crossingDrawn = (course: number): Vec[] =>
  shapes({ course }, "acetylcholine", "molecules")
    .map(center)
    .filter(([, y]) => y < 0.3);

void suite("how the neuromuscular junction works", () => {
  void test("one signal goes in order, from the nerve's end to the fiber's pull", () => {
    const first = (part: string): number =>
      COURSE.find((course) => has({ course }, part)) ?? Infinity;
    const steps = [
      "nerveSignal",
      "calcium",
      "sodium",
      "fiberSignal",
      "fiberCalcium",
      "pull",
    ].map(first);
    assert.ok(steps.every((at) => at < Infinity));
    assert.deepEqual(
      steps,
      steps.toSorted((a, b) => a - b),
    );
    const crosses = COURSE.find((course) => crossingDrawn(course).length > 0)!;
    assert.ok(first("calcium") < crosses && crosses < first("sodium"));
    // None is let go before calcium is in, nor any sodium before a receptor opens.
    assert.ok(openDrawn(first("sodium")) > 0);
    // At rest and at the end nothing of it is left but what it made happen.
    for (const course of [0, J.COURSE_LAST]) {
      for (const part of ["nerveSignal", "calcium", "sodium", "fiberSignal"]) {
        assert.ok(!has({ course }, part), `${part} at ${course}`);
      }
      assert.equal(crossingDrawn(course).length, 0);
      assert.equal(openDrawn(course), 0);
    }
  });

  void test("each open receptor has two molecules, and they come from the vesicles let go", () => {
    const at = (course: number): number =>
      shapes({ course }, "vesicles", "rims").length;
    const gone = at(0) - at(3);
    assert.equal(gone, J.FOLDS.length);
    const held = crossingDrawn(3);
    assert.equal(held.length, gone * J.HOLDS);
    const open = receptorsDrawn({ course: 3 });
    assert.equal(held.length, 2 * open.length);
    for (const r of open) {
      const on = held.filter(([x]) => Math.abs(x - r.at) < 0.09);
      assert.equal(on.length, 2, `at ${r.at}`);
    }
    // As many vesicles again once it is over.
    assert.equal(at(J.COURSE_LAST), at(0));
  });

  void test("the margin is as many marks as receptors are open, and the line stands at what the fiber needs", () => {
    for (const course of COURSE) {
      const open = openDrawn(course);
      assert.equal(open, J.openReceptors(course), `${course}`);
      const marks = shapes({ course }, "margin", "open");
      assert.equal(marks.length, 2 * open, `at ${course}`);
      assert.equal(
        shapes({ course }, "margin", "shut").length,
        2 * (J.RECEPTORS.length - open),
      );
      assert.match(
        written({ course }),
        new RegExp(`\\b${open} receptors open`),
      );
      assert.equal(
        /(\d+) to spare/.exec(written({ course }))?.[1],
        open > J.NEEDS ? String(open - J.NEEDS) : undefined,
      );
    }
    // The line has as many marks under it as the fiber needs, in both views.
    for (const p of [{ course: 3 }, { shows: "margin" as const }]) {
      const [y] = span(points(p, "needs"), 1);
      const under = shapes(p, "margin", "open").filter((s) => center(s)[1] < y);
      assert.equal(under.length, 2 * J.NEEDS, said(p));
      assert.match(
        written(p),
        new RegExp(`${J.NEEDS} (receptors )?are enough`),
      );
      assert.match(written(p), /example/);
    }
    // About twice what is needed, as in people (Slater 2017).
    assert.equal(openDrawn(3), 2 * J.NEEDS);
  });

  void test("the fiber's own signal starts only once as many are open as it needs", () => {
    for (let course = 0; course <= J.COURSE_LAST; course += 0.01) {
      if (course < 4 && has({ course }, "fiberSignal")) {
        assert.ok(J.openReceptors(course) >= J.NEEDS, `${course}`);
      }
    }
    // It starts in the folds, then is out at both ends and down both tubules.
    const start = points({ course: 3 }, "fiberSignal");
    assert.ok(span(start, 1)[1] < 0);
    for (const k of J.FOLDS) {
      assert.ok(start.some(([x]) => Math.abs(x - J.foldX(k)) < 0.2));
    }
    const out = points({ course: 4 }, "fiberSignal");
    const fiber = span(points({ course: 4 }, "fiber", "body"), 0);
    const reach = span(out, 0);
    assert.ok(Math.abs(reach[0] - fiber[0]) < 0.12);
    assert.ok(Math.abs(reach[1] - fiber[1]) < 0.12);
    assert.ok(span(out, 1)[0] < -1.7);
  });

  void test("the receptors close as the acetylcholine is broken, and what is left goes", () => {
    let open = J.RECEPTORS.length;
    let halves = false;
    for (const course of COURSE.filter((c) => c >= 3)) {
      const now = openDrawn(course);
      assert.ok(now <= open, `${course}`);
      open = now;
      const broken = shapes({ course }, "acetylcholine", "broken").length;
      halves ||= broken > 0;
      // Whole or in two, and never both.
      const whole = crossingDrawn(course).length;
      if (whole + broken > 0 && course < 5) {
        assert.equal(whole + broken / 2, J.FOLDS.length * J.HOLDS);
      }
    }
    assert.ok(halves);
    assert.equal(open, 0);
    // The enzyme that does it is in the gap: down the folds, outside the fiber.
    const [fiber] = of({ course: 5 }, "fiber", "body");
    const enzymes = shapes({ course: 5 }, "enzyme").map(center);
    assert.ok(enzymes.length >= J.FOLDS.length);
    for (const at of enzymes) {
      assert.ok(!inside(fiber!, at), at.join(", "));
    }
  });

  void test("what is in the nerve's end, the gap and the fiber stays there", () => {
    for (const course of COURSE) {
      const p = { course };
      const [end] = of(p, "nerveEnd", "body");
      const [fiber] = of(p, "fiber", "body");
      const name = said(p);
      for (const s of shapes(p, "vesicles", "rims")) {
        assert.ok(
          s.every((q) => inside(end!, q)),
          `${name}: a vesicle`,
        );
      }
      for (const s of shapes(p, "fiberCalcium")) {
        const at = center(s);
        assert.ok(inside(fiber!, at), `${name}: calcium at ${at.join(", ")}`);
      }
      if (course >= 3) {
        for (const s of shapes(p, "sodium")) {
          assert.ok(inside(fiber!, center(s)), `${name}: sodium`);
        }
      }
      for (const at of crossingDrawn(course)) {
        assert.ok(!inside(fiber!, at), `${name}: ${at.join(", ")}`);
      }
    }
    for (const s of shapes({ course: 1 }, "calcium")) {
      const [end] = of({ course: 1 }, "nerveEnd", "body");
      assert.ok(inside(end!, center(s)));
    }
    // And the two never touch.
    const end = points({ course: 0 }, "nerveEnd", "body");
    const [fiber] = shapes({ course: 0 }, "fiber", "body");
    assert.ok(Math.min(...end.map((q) => toLine(fiber!, q))) > 0.15);
  });

  void test("the gap between the nerve's end and the fiber is filled, side to side", () => {
    const covers = [
      ...of({ course: 0 }, "cleft"),
      ...of({ course: 0 }, "fiber", "body"),
      ...of({ course: 0 }, "nerveEnd", "body"),
    ];
    const [left, right] = span(points({ course: 0 }, "nerveEnd", "body"), 0);
    for (let x = left; x <= right; x += 0.02) {
      for (const y of [0.05, 0.15, 0.25, 0.32]) {
        assert.ok(
          covers.some((m) => inside(m, [x, y])),
          `nothing at ${x.toFixed(2)}, ${y}`,
        );
      }
    }
  });

  void test("beside a nerve cell, one of all the ends it needs at once is lit", () => {
    const p = { shows: "margin" as const };
    assert.equal(shapes(p, "nerveEnds", "active").length, 1);
    assert.equal(shapes(p, "nerveEnds").length, J.TOGETHER);
    assert.match(written(p), new RegExp(`1 of about ${J.TOGETHER} needed`));
    assert.match(written(p), /from a model/);
    assert.equal(shapes(p, "margin", "open").length, 2 * J.RECEPTORS.length);
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
      const named = Object.keys(J.junctionAnchors(build(p)));
      assert.ok(named.length >= 2, said(p));
      for (const part of named) {
        assert.ok(keys.has(part), `${said(p)}: ${part} isn't drawn`);
        const at = f.nodes.get("n")!.anchors[part]!;
        assert.ok(
          marksOf(f, part).some(
            (m) =>
              m.opacity > 0.01 &&
              (inside(m, at) || outlines(m).some((o) => toLine(o, at) < 0.08)),
          ),
          `${said(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, and no line from a part to its word crosses one", () => {
    let looked = 0;
    for (const p of ALL) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = points(p, key.split("/").at(-1)!);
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
      for (const lead of drawnKeys(els(p))) {
        if (!lead.endsWith("Line")) {
          continue;
        }
        const line = points(p, lead);
        const [a, b] = [line[0]!, line.at(-1)!];
        for (let i = 0; i <= 100; i++) {
          const x = a[0] + ((b[0] - a[0]) * i) / 100;
          const y = a[1] + ((b[1] - a[1]) * i) / 100;
          for (const w of boxes) {
            assert.ok(
              x < w.x[0] || x > w.x[1] || y < w.y[0] || y > w.y[1],
              `${said(p)}: ${lead} crosses ${w.key}`,
            );
          }
        }
        looked += 1;
      }
    }
    assert.ok(looked > 50, `${looked}`);
  });

  void test("a count outside its range is refused by name, and an absent part says what draws it", () => {
    for (const n of [-0.1, J.COURSE_LAST + 0.1]) {
      const [why = ""] = issues(draw(USE, { course: n }));
      assert.match(why, /prop "course"/);
      assert.match(why, new RegExp(`to ${J.COURSE_LAST}, .*not ${n}`));
    }
    for (const p of ALL) {
      const props = J.NeuromuscularJunction.props.parse(p);
      const absent = J.NeuromuscularJunction.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!has(p, part), `${said(p)} ${part}`);
        const shows = J.JUNCTION_VIEWS.find((v) => why.includes(`"${v}"`))!;
        const course = /"course" ([\d.]+)/.exec(why)?.[1];
        const as =
          course === undefined ? { shows } : { shows, course: +course };
        assert.ok(has(as, part), `${part} ${why}`);
      }
    }
  });

  void test("it is about a healthy junction, and names nothing that harms one", () => {
    const spec = fs.readFileSync(
      new URL("../rigs/specs/neuromuscular_junction.json", import.meta.url),
      "utf8",
    );
    const all = [spec, ...ALL.map(written)].join(" ");
    assert.doesNotMatch(
      all,
      /toxin|venom|poison|nerve agent|inhibitor|paraly/i,
    );
    assert.doesNotMatch(
      ALL.map(written).join(" "),
      /myasthenia|disease|doctor|treat|should|must/i,
    );
  });
});
