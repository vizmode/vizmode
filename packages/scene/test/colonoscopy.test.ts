/**
 * What a colonoscopy looks at (colonoscopy.ts): the tube never leaves the
 * bowel; the camera's view is of the place where its tip is on the map; the
 * polyp shows only once the folds are open; the loop is round it in both
 * pictures at once; and its words alarm nobody and advise nothing.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, inside, issues, marksOf, outlines } from "./drawn.ts";
import * as M from "../src/colonoscopy.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "Colonoscopy";
type Shown = Partial<M.ColonoscopyBuild>;
const upTo = (last: number, per: number): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);
const WAY = upTo(M.COURSE_LAST, 10);
const FINE = upTo(M.COURSE_LAST, 100);
const LOOPS = upTo(M.LOOP_LAST, 10);
const ALL: readonly Shown[] = [
  ...WAY.map((course) => ({ course })),
  ...LOOPS.map((loop) => ({ shows: "polyp" as const, loop })),
  ...upTo(M.COURSE_LAST, 2).map((course) => ({
    shows: "not empty" as const,
    course,
  })),
  ...[7.9, 8, 8.2, 9].map((course) => ({ course, loop: 4 })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.ColonoscopyBuild => ({
  shows: "looking",
  course: 8,
  loop: 0,
  ...p,
});
const els = (p: Shown): Element[] => M.drawColonoscopy(build(p));
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const points = (p: Shown, ...within: readonly string[]): Vec[] =>
  of(p, ...within).flatMap((m) => outlines(m).flatMap((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const size = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const middle = (ps: readonly Vec[]): Vec => {
  const [x0, x1] = span(ps, 0);
  const [y0, y1] = span(ps, 1);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (got: number, want: number, by: number, what = ""): void =>
  assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);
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
const has = (p: Shown, part: string): boolean => drawnKeys(els(p)).has(part);

void suite("what a colonoscopy looks at", () => {
  void test("the tube and its tip never leave the bowel, all the way in and out", () => {
    const half = ((M.TUBE_MM / 10) * M.CM) / 2;
    const round = Array.from({ length: 16 }, (_, i): Vec => {
      const a = (i / 16) * 2 * Math.PI;
      return [half * Math.cos(a), half * Math.sin(a)];
    });
    let last = -1;
    for (const course of FINE) {
      const s = M.tipAt(course);
      const at = M.middleAt(s);
      for (const [x, y] of round) {
        assert.ok(
          insidePolygon([...M.INSIDE], [at[0] + x, at[1] + y]),
          `the tip at ${course}`,
        );
      }
      // On, then back: never a jump, and never the wrong way.
      assert.ok(course <= M.TURN ? s > last : s < last, `${course}`);
      assert.ok(last < 0 || Math.abs(s - last) < 0.06, `${course}`);
      last = s;
    }
    // As far as it goes is where the small intestine joins, and no farther.
    near(M.tipAt(M.TURN), M.FARTHEST, 1e-9);
    assert.ok(M.FARTHEST < M.JOINS && M.JOINS - M.FARTHEST < 4 * M.CM);
    // The tube as drawn, from the way in to the tip.
    const [way] = [span(M.INSIDE, 1)[0]];
    for (const course of WAY) {
      const tube = points({ course }, "tube", "body").filter(
        ([, y]) => y > way + 0.02,
      );
      for (const p of tube) {
        assert.ok(insidePolygon([...M.INSIDE], p), `${course}: ${p.join()}`);
      }
      const tip = middle(points({ course }, "tip", "body"));
      near(far(tip, M.middleAt(M.tipAt(course))), 0, 0.01, `tip at ${course}`);
      near(Math.min(...tube.map((p) => far(p, tip))), 0, 0.01, "to its tip");
    }
  });

  void test("the camera's view is of the place where the tip is on the map", () => {
    let read = 0;
    for (const course of FINE.filter((_, i) => i % 2 === 0)) {
      // From the two pictures alone: how large a round of the wall is drawn
      // says how far off it is, and that is how far it is from the tip.
      const tip = middle(points({ course }, "tip", "body"));
      const lining = of({ course }, "view", "lining");
      const fold = lining.findIndex((m) => m.key.includes("/fold"));
      for (const m of lining.slice(0, fold < 0 ? undefined : fold)) {
        const i = /\/wall(\d+)$/.exec(m.key)?.[1];
        const ps = outlines(m).flatMap((o) => [...o]);
        if (
          i === undefined ||
          ps.some((p) => far(p, M.EYE.at) > M.EYE.r - 0.03)
        ) {
          continue;
        }
        const s = Number(i) * M.ROUND;
        const wide = M.halfAt(s) * (0.94 + 0.12 * M.openAt(course));
        const on = (2 * wide * M.FOCUS) / size(ps, 1);
        const right = ((middle(ps)[0] - M.EYE.at[0]) * on) / M.FOCUS;
        near(Math.hypot(on, right), far(tip, M.middleAt(s)), 0.02, `${course}`);
        read++;
      }
      // Every fold in it is one ahead of the tip, and near enough to see.
      for (const m of lining) {
        const i = /\/fold(\d+)$/.exec(m.key)?.[1];
        if (i !== undefined) {
          const ahead = M.FOLDS[Number(i)]!.s - M.tipAt(course);
          assert.ok(ahead > 0 && ahead < 2.7, `${course}: fold ${i}`);
        }
      }
      // It is named as the place the tip is, and as the map names it.
      const place = M.placeAt(M.tipAt(course));
      assert.match(
        written({ course }),
        new RegExp(`what the camera sees: the ${place}`),
      );
    }
    assert.ok(read > 150, `${read} rounds read`);
    // The same place on the way in and out is the same folds.
    const folds = (course: number): string[] =>
      of({ course }, "view", "lining").flatMap(
        (m) => /\/(fold\d+)$/.exec(m.key)?.[1] ?? [],
      );
    for (const course of [1, 1.4, 2.8, 4.3]) {
      const first = folds(course)[0];
      assert.equal(first, folds(M.COURSE_LAST - course)[0], `${course}`);
    }
  });

  void test("each part is named as the tip reaches it, in the order it is reached", () => {
    const names = (course: number): string[] =>
      els({ course }).flatMap((e) =>
        e.kind === "group"
          ? e.children.flatMap((c) =>
              c.key === "names" && c.kind === "group"
                ? c.children.map((n) => n.key ?? "")
                : [],
            )
          : [],
      );
    const order = [
      "rectum",
      "sigmoid",
      "descending",
      "transverse",
      "ascending",
      "cecum",
    ];
    for (const course of upTo(M.TURN, 1)) {
      assert.deepEqual(names(course), order.slice(0, course + 1));
      assert.ok(
        M.COLONOSCOPY_COURSE[course]!.includes(M.PLACES[course]!),
        `${course}`,
      );
      const back = M.COURSE_LAST - course;
      assert.deepEqual(names(back), order);
      assert.ok(M.COLONOSCOPY_COURSE[back]!.includes(M.PLACES[course]!));
    }
  });

  void test("what has been looked at grows on the way out, from the far end to the tip", () => {
    const low = (course: number): number =>
      points({ course }, "lookedAt", "body").length;
    let last = 0;
    for (const course of WAY) {
      assert.equal(has({ course }, "lookedAt"), course > M.TURN, `${course}`);
      if (course > M.TURN) {
        assert.ok(low(course) >= last, `${course}`);
        last = low(course);
        const tip = M.middleAt(M.tipAt(course));
        const edge = points({ course }, "lookedAt", "body");
        near(
          Math.min(...edge.map((p) => far(p, tip))),
          0,
          M.halfAt(M.tipAt(course)),
          "it ends at the tip",
        );
      }
    }
    // Nothing hidden is said to have been looked at.
    assert.equal(has({ shows: "not empty", course: 7 }, "lookedAt"), false);
    // The gas opens each fold.
    const area = (l: readonly Vec[]): number =>
      Math.abs(
        l.reduce((n, p, i) => {
          const q = l[(i + 1) % l.length]!;
          return n + p[0] * q[1] - q[0] * p[1];
        }, 0) / 2,
      );
    for (const f of M.FOLDS) {
      const [shut, open] = [0, 1].map((o) => area(M.openingOf(f, 1, o)));
      assert.ok(open! > 1.15 * shut!, `${f.s}`);
    }
    assert.equal(M.openAt(M.TURN), 0);
    assert.equal(M.openAt(6), 1);
  });

  void test("a fold hides the polyp on the way in, and it is seen on the way out where it is", () => {
    for (const course of FINE) {
      const polyp = has({ course }, "polyp");
      if (course < M.POLYP_SEEN || course > 8.6) {
        assert.equal(polyp, false, `${course}`);
      } else if (course > M.POLYP_SEEN + 0.02 && course < 8.2) {
        assert.equal(polyp, true, `${course}`);
      }
      assert.equal(
        has({ course }, "polypPlace"),
        course >= M.POLYP_SEEN,
        `on the map at ${course}`,
      );
    }
    // On the camera's right, going up the descending colon, is on the page's.
    const [x] = middle(points({}, "view", "polyp", "body"));
    assert.ok(x > M.EYE.at[0]);
    const [onMap] = middle(points({}, "polypPlace", "body"));
    assert.ok(onMap > M.middleAt(M.POLYP.s)[0]);
    // Once it is off it is gone from both, and its place is marked.
    for (const loop of [3, 4]) {
      assert.ok(!has({ loop }, "polyp") && !has({ loop }, "polypPlace"));
      assert.ok(has({ loop }, "afterwards"));
    }
  });

  void test("the loop comes out, goes round the polyp and takes it off, in both pictures at once", () => {
    const shows = "polyp";
    for (const loop of LOOPS) {
      const p = { shows, loop } as const;
      const both = [
        ["loop", "seenLoop"],
        ["polyp", "seenPolyp"],
        ["afterwards", "seenAfter"],
      ] as const;
      for (const [side, front] of both) {
        assert.equal(has(p, side), has(p, front), `${side} at ${loop}`);
      }
      assert.equal(has(p, "afterwards"), loop >= 3, `${loop}`);
    }
    assert.equal(has({ shows, loop: 0 }, "loop"), false);
    // Round it at 2: about its foot from the side, and all round from the tip.
    const round = { shows, loop: 2 } as const;
    const ring = [
      ...points(round, "loop", "wire"),
      ...points(round, "loopBehind", "wire"),
    ];
    const ball = points(round, "polyp", "body");
    assert.ok(span(ring, 0)[0] < span(ball, 0)[0]);
    assert.ok(span(ring, 0)[1] > span(ball, 0)[1]);
    assert.ok(span(ring, 1)[1] < middle(ball)[1], "below its middle");
    const seen = points(round, "seenLoop", "wire");
    const seenBall = points(round, "seenPolyp", "body");
    for (const d of [0, 1] as const) {
      assert.ok(span(seen, d)[0] < span(seenBall, d)[0]);
      assert.ok(span(seen, d)[1] > span(seenBall, d)[1]);
    }
    // Drawn tight at 3, and in the jar at 4.
    assert.ok(M.loopAt(3).wide < 0.1 * M.loopAt(2).wide);
    const end = { shows, loop: 4 } as const;
    assert.ok(has(end, "jar") && !has(end, "polyp") && !has(end, "loop"));
    assert.equal(has({ shows, loop: 3.5 }, "jar"), false);
  });

  void test("the tube, the polyp and the bowel are as wide as they are said to be", () => {
    const shows = "polyp";
    near(
      size(points({ shows }, "polyp", "body"), 0),
      2 * M.POLYP.half * M.CLOSE_MM,
      0.02,
      "the polyp",
    );
    const face = points({ shows }, "tip", "face");
    near(far(face[0]!, face.at(-1)!), M.TUBE_MM * M.CLOSE_MM, 0.02, "the tube");
    for (const place of M.PLACES) {
      const [a, b] = M.spanOf(place);
      assert.ok(b > a);
      near(
        2 * M.halfAt((a + b) / 2),
        (M.ACROSS_MM[place] / 10) * M.CM,
        0.02,
        place,
      );
    }
    const [tube] = of({}, "tube", "body");
    near(tube!.width, (M.TUBE_MM / 10) * M.CM, 0.002, "the tube on the map");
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
      const named = Object.keys(M.colonoscopyAnchors(build(p)));
      assert.ok(named.length >= 6, said(p));
      for (const part of named) {
        assert.ok(keys.has(part), `${said(p)}: ${part} isn't drawn`);
        const at = f.nodes.get("n")!.anchors[part]!;
        const own = marksOf(f, part);
        assert.ok(
          own.some((m) => m.opacity > 0.05 && inside(m, at)),
          `${said(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [prop, last] of [
      ["course", M.COURSE_LAST],
      ["loop", M.LOOP_LAST],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [prop]: n }));
        assert.match(why, new RegExp(`prop "${prop}"`));
        assert.match(why, new RegExp(`to ${last}, .*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = M.Colonoscopy.props.parse(p);
      const absent = M.Colonoscopy.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!has(p, part), `${said(p)} ${part}`);
        const shows = M.COLONOSCOPY_VIEWS.find((v) => why.includes(`"${v}"`))!;
        const number = (prop: string): number | undefined => {
          const n = new RegExp(`"${prop}" ([\\d.]+)`).exec(why)?.[1];
          return n === undefined ? undefined : Number(n);
        };
        const course = number("course");
        const loop = number("loop");
        const as = {
          shows,
          ...(course === undefined ? {} : { course }),
          ...(loop === undefined || why.includes("until") ? {} : { loop }),
        };
        assert.ok(has(as, part), `${part} ${why}`);
      }
    }
  });

  void test("its words are calm, and none touches another", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /blood|cut|burn|pain|risk|danger|worr|embarrass|stool|poop|feces|laxative|drink|must|should|anus/i,
        said(p),
      );
      const { marks } = draw(USE, p);
      const boxes = lines(els(p)).map(([key]) => {
        const ps = marks
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flatMap((o) => [...o]));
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
    // Cancer is said once, with how seldom and how slowly.
    const cancer = ALL.filter((p) => /cancer/i.test(written(p)));
    assert.ok(cancer.length > 0);
    for (const p of cancer) {
      assert.match(
        written(p),
        /Most are harmless\. A few could turn into cancer over many years/,
      );
    }
  });
});
