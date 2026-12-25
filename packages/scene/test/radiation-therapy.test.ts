/**
 * How radiation therapy works (radiation-therapy.ts): the dose is added up
 * again here from the beams as they are drawn, and the map, the scale and the
 * numbers all say it; the tumor gets the most from many sides and not from
 * one; a healthy cell's DNA goes back to its own ends and a cancer cell's
 * doesn't; the week's counts fall as the model does; and its words are calm.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, inside, issues, marksOf, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as M from "../src/radiation-therapy.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "RadiationTherapy";
type Shown = Partial<M.RadiationBuild>;
const upTo = (last: number, per: number): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);
const GIVEN = upTo(M.BEAMS, 10);
const AFTER = upTo(M.AFTER_LAST, 10);
const DAYS = upTo(M.DAY_LAST, 10);
const SIDES = ["many sides", "one side"] as const;
const ALL: readonly Shown[] = [
  ...SIDES.flatMap((shows) => GIVEN.map((given) => ({ shows, given }))),
  ...AFTER.map((after) => ({ shows: "cell" as const, after })),
  ...DAYS.map((day) => ({ shows: "days" as const, day })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.RadiationBuild => ({
  shows: "many sides",
  given: M.BEAMS,
  after: 2,
  day: M.DAY_LAST,
  ...p,
});
const els = (p: Shown): Element[] => M.drawRadiationTherapy(build(p));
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
const middle = (ps: readonly Vec[]): Vec => {
  const [x0, x1] = span(ps, 0);
  const [y0, y1] = span(ps, 1);
  return [(x0 + x1) / 2, (y0 + y1) / 2];
};
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far a place is from a closed line. */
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

// ----- The dose, added up again --------------------------------------------------------------------------

/** What was measured in water, by depth in cm (Al-Aseebee and others 2026; the most at 1.7, Ghemiș and others 2023). */
const MEASURED = [
  [0, 0.4593],
  [1.7, 1],
  [5, 0.8545],
  [6.12, 0.8],
  [10, 0.6347],
  [13.95, 0.5],
  [20, 0.3499],
] as const;
const strength = (cm: number): number => {
  for (const [i, [d1, s1]] of MEASURED.entries()) {
    if (i > 0 && cm <= d1) {
      const [d0, s0] = MEASURED[i - 1]!;
      return s0 + ((s1 - s0) * (cm - d0)) / (d1 - d0);
    }
  }
  return 0.3499 * (0.3499 / 0.5) ** ((cm - 20) / 6.05);
};
/** The seven sides, from the dots left on the way round. */
const DOTS: readonly Vec[] = Array.from({ length: M.BEAMS }, (_, i): Vec => {
  const a = Math.PI / 2 - (i / M.BEAMS) * 2 * Math.PI;
  return [Math.cos(a), Math.sin(a)];
});
const [CX, CY] = M.ACROSS.at;
const inBody = ([x, y]: Vec): boolean =>
  ((x - CX) / M.ACROSS.a) ** 2 + ((y - CY) / M.ACROSS.b) ** 2 < 1;
/** How deep a place is, found by walking toward the machine until out of the body. */
const deep = (p: Vec, [ux, uy]: Vec): number => {
  let [a, b] = [0, 60 * M.CENTIMETER];
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (inBody([p[0] + ux * m, p[1] + uy * m])) {
      a = m;
    } else {
      b = m;
    }
  }
  return a / M.CENTIMETER;
};
/** The dose from whole beams from these sides, each giving the tumor's middle a seventh. */
const added = (p: Vec, sides: readonly Vec[]): number =>
  sides.reduce((sum, u) => {
    const off =
      Math.abs((p[0] - M.AIM[0]) * u[1] - (p[1] - M.AIM[1]) * u[0]) /
      M.CENTIMETER;
    const t = Math.min(1, Math.max(0, (off - 1.75) / 1.5));
    const wide = 1 - t * t * (3 - 2 * t);
    return (
      sum + (wide * strength(deep(p, u))) / strength(deep(M.AIM, u)) / M.BEAMS
    );
  }, 0);
const sidesOf = (shows: (typeof SIDES)[number]): readonly Vec[] =>
  shows === "one side" ? DOTS.map(() => DOTS[0]!) : DOTS;
/** Places all over the body, as many to a centimeter as `per`. */
const places = (per: number): Vec[] => {
  const all: Vec[] = [];
  for (let i = -17 * per; i <= 17 * per; i++) {
    for (let j = -11 * per; j <= 11 * per; j++) {
      const p: Vec = [
        CX + (i / per) * M.CENTIMETER,
        CY + (j / per) * M.CENTIMETER,
      ];
      if (inBody(p)) {
        all.push(p);
      }
    }
  }
  return all;
};
const cmOff = (p: Vec): number => far(p, M.AIM) / M.CENTIMETER;

void suite("how radiation therapy works", () => {
  void test("each place's dose is the sum of the beams through it, after each beam", () => {
    for (const shows of SIDES) {
      for (const given of upTo(M.BEAMS, 1)) {
        for (const p of places(0.5)) {
          near(
            M.doseAt(shows, given, p),
            added(p, sidesOf(shows).slice(0, given)),
            1e-6,
            `${shows} ${given} at ${p.join()}`,
          );
        }
      }
    }
  });

  void test("from many sides the tumor gets the most, and from one what is before it does", () => {
    const all = places(2);
    const dose = (shows: (typeof SIDES)[number], p: Vec): number =>
      added(p, sidesOf(shows));
    for (const shows of SIDES) {
      near(dose(shows, M.AIM), 1, 1e-9, "the tumor's middle, the same in both");
    }
    const most = (
      shows: (typeof SIDES)[number],
      which: readonly Vec[],
    ): number => Math.max(...which.map((p) => dose(shows, p)));
    const tumor = all.filter((p) => cmOff(p) <= M.TUMOR_CM / 2 - 0.3);
    const away = all.filter((p) => cmOff(p) >= 5);
    assert.ok(tumor.length > 25 && away.length > 1500);
    // All the tumor is near what it is to get, and nothing 5 cm off is near half.
    assert.ok(Math.min(...tumor.map((p) => dose("many sides", p))) > 0.88);
    assert.ok(most("many sides", all) < 1.03);
    const peak = all.reduce((a, b) =>
      dose("many sides", b) > dose("many sides", a) ? b : a,
    );
    assert.ok(
      cmOff(peak) < M.TUMOR_CM / 2 - 0.2,
      `the most is ${cmOff(peak)} cm off its middle`,
    );
    assert.ok(most("many sides", away) < 0.5, `${most("many sides", away)}`);
    // From one side the most is under the skin, over half as much again.
    near(most("one side", all), 1.56, 0.02);
    const top = all.reduce((a, b) =>
      dose("one side", b) > dose("one side", a) ? b : a,
    );
    near(deep(top, DOTS[0]!), 1.7, 0.4, "how deep");
    assert.ok(far(top, M.ENTRY) < 2.2 * M.CENTIMETER);
    near(added(M.ENTRY, sidesOf("many sides")), 0.22, 0.01);
    // It isn't for nothing: more of the body gets a little.
    const some = (shows: (typeof SIDES)[number]): number =>
      all.filter((p) => dose(shows, p) > 0.1).length;
    assert.ok(some("many sides") > 2 * some("one side"));
  });

  void test("the map is that sum: each band is where it passes its step", () => {
    const all = places(1);
    let read = 0;
    for (const p of [
      { shows: "many sides", given: 7 },
      { shows: "many sides", given: 3 },
      { shows: "one side", given: 7 },
    ] as const) {
      const sides = sidesOf(p.shows).slice(0, p.given);
      for (const [i, [step]] of M.STEPS.entries()) {
        const loops = of(p, "dose", `past${i}`).flatMap((m) => outlines(m));
        for (const at of all) {
          const d = added(at, sides);
          const { a, b } = M.ACROSS;
          const edge =
            1 - Math.hypot((at[0] - CX) / a, (at[1] - CY) / b) < 0.09;
          // Not where it is too near a step, or the skin, to say.
          if (edge || Math.abs(d - step) < 0.035) {
            continue;
          }
          const within =
            loops.filter((l) => insidePolygon([...l], at)).length % 2 === 1;
          assert.equal(within, d > step, `${said(p)} ${step} at ${at.join()}`);
          read++;
        }
      }
    }
    assert.ok(read > 7000, `${read}`);
  });

  void test("the scale and its numbers say the same dose", () => {
    for (const shows of SIDES) {
      for (const given of GIVEN) {
        const p = { shows, given };
        const words = new Map(
          lines(els(p)).map(([k, s]) => [k.split("/").slice(-2).join("/"), s]),
        );
        const all = [...words.values()];
        for (const [part, at, name] of [
          ["tumorDose", M.AIM, "in the tumor"],
          ["skinDose", M.ENTRY, "just under the skin, at the top"],
        ] as const) {
          const d = M.doseAt(shows, given, at);
          const i = all.indexOf(name);
          assert.equal(all[i - 1], `${Math.round(100 * d)}%`, said(p));
          const line = points(p, part);
          const x = span(line, 0)[0];
          const [y] = [line.find((q) => q[0] < x + 0.02)![1]];
          near(y, M.onScale(d), 0.03, `${said(p)} ${part}`);
        }
      }
    }
    const end = (shows: (typeof SIDES)[number]): string => written({ shows });
    assert.match(end("many sides"), /100% in the tumor 22% just under/);
    assert.match(end("one side"), /100% in the tumor 156% just under/);
  });

  void test("it only adds up, and the machine is where the beam comes from", () => {
    for (const shows of SIDES) {
      let last = [-1, -1];
      for (const given of upTo(M.BEAMS, 40)) {
        const now = [M.AIM, M.ENTRY].map((p) => M.doseAt(shows, given, p));
        assert.ok(
          now.every((d, i) => d >= last[i]! - 1e-12),
          `${given}`,
        );
        last = now;
        const p = { shows, given };
        const i = Math.min(M.BEAMS - 1, Math.floor(given));
        const on = M.onAt(given, i);
        assert.equal(has(p, "beam"), on > 0 && on < 1, said(p));
        if (has(p, "beam")) {
          // It stands still while its beam is on, at the next of the sides.
          const head = middle(points(p, "machine", "face"));
          const out = far(head, M.AIM);
          const want = sidesOf(shows)[i]!;
          near((head[0] - M.AIM[0]) / out, want[0], 0.02, said(p));
          near((head[1] - M.AIM[1]) / out, want[1], 0.02, said(p));
        }
      }
    }
  });

  void test("the DNA is broken in both, and mends in one", () => {
    const gap = (a: M.Piece, b: M.Piece): number =>
      far(a.line.at(-1)!, b.line[0]!);
    const half = (all: readonly M.Piece[], k: number, h: string): M.Piece =>
      all.find((p) => p.of === k && p.half === h)!;
    for (const which of ["healthy", "cancer"] as const) {
      const whole = M.piecesAt(which, 0);
      const broken = M.piecesAt(which, 1);
      for (const k of [0, 1, 2, 3]) {
        near(gap(half(whole, k, "top"), half(whole, k, "foot")), 0, 1e-9);
        assert.ok(gap(half(broken, k, "top"), half(broken, k, "foot")) > 0.25);
      }
    }
    assert.deepEqual(
      M.piecesAt("healthy", 1).map((p) => p.line),
      M.piecesAt("cancer", 1).map((p) => p.line),
      "broken alike",
    );
    // The healthy cell's, once mended, is drawn exactly as it was whole: four
    // pieces, each one line from end to end.
    const strands = (which: string, after: number): Mark[] =>
      of({ shows: "cell", after }, which).filter((m) =>
        /\/strand\d$/.test(m.key),
      );
    const was = strands("healthyDna", 0);
    assert.equal(was.length, 4);
    const pathsOf = (m: Mark): number => outlines(m).length;
    assert.deepEqual(was.map(pathsOf), [1, 1, 1, 1]);
    assert.deepEqual(strands("healthyDna", 1).map(pathsOf), [2, 2, 2, 2]);
    for (const after of [2, 3, 4]) {
      assert.deepEqual(strands("healthyDna", after), was, `${after}`);
    }
    // In the cancer cell only the one that mended is one line again.
    for (const after of [2, 2.6, 3]) {
      assert.deepEqual(strands("cancerDna", after).map(pathsOf), [2, 2, 2, 1]);
    }
    assert.deepEqual(strands("cancerDna", 0).map(pathsOf), [1, 1, 1, 1]);
    // The cancer cell's: the first two joined top to top and foot to foot,
    // one still broken, one mended.
    const bad = M.piecesAt("cancer", 2);
    const apart = (a: Vec, b: Vec): number => far(a, b);
    const ends = (h: "top" | "foot"): Vec[] =>
      [0, 1].map((k) => half(bad, k, h).line.at(h === "top" ? -1 : 0)!);
    for (const h of ["top", "foot"] as const) {
      const [a, b] = ends(h);
      near(apart(a!, b!), 0, 0.04, `joined ${h}`);
    }
    for (const k of [0, 1, 2]) {
      assert.ok(gap(half(bad, k, "top"), half(bad, k, "foot")) > 0.25);
    }
    near(gap(half(bad, 3, "top"), half(bad, 3, "foot")), 0, 1e-9);
    // As it tries to divide, the tops are held across the middle, and the
    // joined feet are left there.
    const torn = M.piecesAt("cancer", 3);
    const [x0, x1] = [0, 1].map((k) => half(torn, k, "top").line.at(-1)![0]);
    assert.ok(x0! < -0.8 && x1! > 0.5, `${x0} ${x1}`);
    const [bridge] = [
      points({ shows: "cell", after: 3 }, "cancerDna", "bridge0"),
    ];
    assert.ok(bridge.length > 0);
    // All of it stays in its cell, and in the nucleus until it divides.
    for (const after of AFTER.filter((a) => a <= 3)) {
      for (const [cell, strands] of [
        ["healthyCell", "healthyDna"],
        ["cancerCell", "cancerDna"],
      ] as const) {
        const p = { shows: "cell", after } as const;
        const body = outlines(of(p, cell, "body")[0]!)[0]!;
        const round = after <= 2 ? outlines(of(p, cell, "inside")[0]!)[0]! : [];
        for (const at of points(p, strands)) {
          assert.ok(insidePolygon([...body], at), `${after} ${strands}`);
          if (after <= 2) {
            assert.ok(insidePolygon([...round], at), `${after} ${strands}`);
          }
        }
      }
    }
    assert.ok(has({ shows: "cell", after: 3 }, "cancerCell"));
    assert.ok(!has({ shows: "cell", after: 4 }, "cancerCell"));
    assert.ok(has({ shows: "cell", after: 4 }, "remains"));
    assert.ok(has({ shows: "cell", after: 4 }, "healthyDna"));
  });

  void test("the DNA's pieces never cross, nor touch the nucleus's edge while it is drawn", () => {
    // How near two lines come to each other, by their points and their sides.
    const between = (a: readonly Vec[], b: readonly Vec[]): number => {
      const to = (p: Vec, l: readonly Vec[]): number =>
        Math.min(...l.slice(1).map((q, i) => toLine([l[i]!, q], p)));
      return Math.min(...a.map((p) => to(p, b)), ...b.map((p) => to(p, a)));
    };
    const half = M.DNA_WIDE / 2;
    for (const which of ["healthy", "cancer"] as const) {
      for (let i = 0; i <= 310; i++) {
        const after = i / 100;
        const all = M.piecesAt(which, after);
        const lines = all.map((p) => ({ ...p, bridge: false }));
        const tops = [0, 1].map((k) =>
          all.find((p) => p.of === k && p.half === "top")!,
        );
        if (which === "cancer" && after > 2) {
          lines.push({
            of: 0,
            half: "top",
            line: tops.map((p) => p.line.at(-1)!),
            bridge: true,
          });
        }
        const joined = (a: M.Piece, b: M.Piece): boolean =>
          // The two halves of one, or, in the cancer cell, the two joined.
          (a.of === b.of &&
            a.half !== b.half &&
            (which === "healthy" || a.of === 3)) ||
          (which === "cancer" &&
            after > 1.15 &&
            a.of < 2 &&
            b.of < 2 &&
            a.half === b.half);
        for (const [j, a] of lines.entries()) {
          for (const b of lines.slice(j + 1)) {
            if (joined(a, b) || (after < 0.8 && a.of === b.of)) {
              continue;
            }
            // Two ends of one break face each other, and need only a gap.
            const room =
              a.bridge || b.bridge
                ? half + 0.045
                : a.of === b.of
                  ? 0.15
                  : 2 * half;
            const d = between(a.line, b.line);
            assert.ok(
              d > room,
              `${which} ${after}: ${a.of} ${a.half}, ${b.of} ${b.half}: ${d}`,
            );
          }
        }
        // The edge is drawn until it has faded.
        const edge = of({ shows: "cell", after }, `${which}Cell`, "envelope");
        if (edge.length > 0) {
          const [x0, x1] = span(
            points({ shows: "cell", after }, `${which}Cell`, "inside"),
            0,
          );
          const r = (x1 - x0) / 2 - 0.025;
          for (const p of all) {
            for (const q of p.line) {
              assert.ok(
                Math.hypot(q[0], q[1]) + half < r - 0.05,
                `${which} ${after}: ${p.of} ${p.half} at the edge`,
              );
            }
          }
        }
      }
    }
    // It has faded before they start to go apart.
    const still = M.piecesAt("cancer", 2);
    const gone = (after: number): boolean =>
      of({ shows: "cell", after }, "cancerCell", "envelope").length === 0;
    assert.ok(!gone(2.1) && gone(2.31));
    assert.deepEqual(M.piecesAt("cancer", 2.31), still);
  });

  void test("fewer cancer cells can divide after each treatment, by the model, and healthy ones mend by the next", () => {
    // 2 Gy, with α 0.15 per Gy and α/β 10 Gy.
    const left = (n: number): number =>
      Math.round(48 * Math.exp(-n * (0.15 * 2 + 0.015 * 2 * 2)));
    assert.deepEqual(
      upTo(5, 1).map((n) => M.ableAfter(n)),
      upTo(5, 1).map(left),
    );
    assert.deepEqual(upTo(5, 1).map(left), [48, 33, 23, 16, 11, 8]);
    let last = 48;
    for (const day of upTo(M.DAY_LAST, 100)) {
      const able = M.ableOn(day);
      assert.ok(able <= last, `${day}`);
      last = able;
      assert.match(
        written({ shows: "days", day }),
        new RegExp(`can still divide: ${able} of 48`),
      );
    }
    for (const day of [1, 2, 3, 4, 5]) {
      assert.equal(M.ableOn(day), left(day), "by the next morning");
      const healthy = M.cellsOn("healthy", day);
      assert.ok(healthy.filter((c) => c.broken > 0.01).length <= 1, `${day}`);
      const during = M.cellsOn("healthy", day - 0.75);
      assert.equal(during.filter((c) => c.broken > 0.9).length, 48);
    }
    // They don't die on the day, and some are there at the week's end.
    for (const day of upTo(4, 20)) {
      assert.ok(M.cellsOn("tumor", day).every((c) => c.gone === 0));
    }
    const end = M.cellsOn("tumor", M.DAY_LAST);
    assert.ok(end.some((c) => c.gone >= 0.98));
    assert.ok(end.some((c) => c.gone === 0 && !c.able));
    assert.ok(end.every((c) => !c.able || c.gone === 0));
    assert.ok(M.cellsOn("healthy", M.DAY_LAST).every((c) => c.able && !c.gone));
    // Five treatments, and none at the weekend.
    assert.deepEqual([...M.TREATED], [0, 1, 2, 3, 4]);
    for (const day of upTo(M.DAY_LAST, 20)) {
      if (has({ shows: "days", day }, "beam")) {
        assert.ok(day < 5, `${day}`);
      }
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
      const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
      const named = Object.keys(M.radiationAnchors(build(p)));
      assert.ok(named.length >= 3, said(p));
      for (const part of named) {
        assert.ok(keys.has(part), `${said(p)}: ${part} isn't drawn`);
        const at = f.nodes.get("n")!.anchors[part]!;
        assert.ok(
          marksOf(f, part).some(
            (m) =>
              m.opacity > 0.01 &&
              // On it, or on a line too thin to be inside.
              (inside(m, at) || outlines(m).some((o) => toLine(o, at) < 0.08)),
          ),
          `${said(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [prop, last] of [
      ["given", M.BEAMS],
      ["after", M.AFTER_LAST],
      ["day", M.DAY_LAST],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [prop]: n }));
        assert.match(why, new RegExp(`prop "${prop}"`));
        assert.match(why, new RegExp(`to ${last}, .*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = M.RadiationTherapy.props.parse(p);
      const absent = M.RadiationTherapy.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!has(p, part), `${said(p)} ${part}`);
        const shows = M.RADIATION_VIEWS.find((v) => why.includes(`"${v}"`))!;
        const number = /"(given|after)" ([\d.]+)/.exec(why);
        const as =
          number === null
            ? { shows }
            : { shows, [number[1]!]: Number(number[2]) };
        assert.ok(has(as, part), `${part} ${why}`);
      }
    }
  });

  void test("its words are calm, and none touches another", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /burn|pain|risk|danger|worr|cure|surviv|chance|kill|destroy|hazard|toxic|must|should|side effect/i,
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
    assert.match(written({ shows: "cell", after: 1 }), /Nothing is felt/);
    assert.match(written({ shows: "cell", after: 4 }), /days or weeks/);
    assert.match(written({ shows: "days" }), /How many weeks differs/);
  });
});
