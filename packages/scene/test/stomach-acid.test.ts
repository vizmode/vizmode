/**
 * How the stomach makes acid (stomach-acid.ts): the stomach is the library's
 * own; what crosses a parietal cell's membranes is counted here from where
 * each ion is drawn, and has to balance; the pumps are one set, inside or at
 * the surface; and none of the acid that sets out for the wall gets there.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { draw, inside, issues, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as A from "../src/stomach-acid.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "StomachAcid";
type Shown = Partial<A.AcidBuild>;
const upTo = (last: number, per: number): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);
const NEAR = upTo(A.NEAR_LAST, 10);
const COURSE = upTo(A.COURSE_LAST, 20);
const SIGNALS = upTo(A.SIGNALS_LAST, 20);
const MEETS = upTo(1, 40);
const ALL: readonly Shown[] = [
  ...NEAR.map((near): Shown => ({ shows: "place", near })),
  ...COURSE.map((course): Shown => ({ shows: "cell", course })),
  ...SIGNALS.map((signals): Shown => ({ shows: "control", signals })),
  ...MEETS.map((meets): Shown => ({ shows: "lining", meets })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): A.AcidBuild => ({
  shows: "place",
  near: A.NEAR_LAST,
  course: A.COURSE_LAST,
  signals: 2,
  meets: 0,
  ...p,
});
const els = (p: Shown): Element[] => A.drawStomachAcid(build(p));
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

const IONS = ["hydrogen", "potassium", "chloride", "bicarbonate"] as const;
type Kind = (typeof IONS)[number];
const CHARGE: Readonly<Record<Kind, number>> = {
  hydrogen: 1,
  potassium: 1,
  chloride: -1,
  bicarbonate: -1,
};
type Counted = Record<Kind, number>;
/** The ions on each side of the cell's two membranes, from their discs as drawn. */
function counted(course: number): Record<A.Side, Counted> {
  const p: Shown = { shows: "cell", course };
  const [top, foot] = [
    span(points(p, "parietalCell", "body"), 1)[1],
    span(points(p, "blood", "body"), 1)[1],
  ];
  const none = (): Counted => ({
    hydrogen: 0,
    potassium: 0,
    chloride: 0,
    bicarbonate: 0,
  });
  const all = { stomach: none(), cell: none(), blood: none() };
  for (const kind of IONS) {
    for (const [, y] of shapes(p, kind, "ion").map(center)) {
      all[y > top ? "stomach" : y > foot ? "cell" : "blood"][kind] += 1;
    }
  }
  return all;
}
const charge = (c: Counted): number =>
  IONS.reduce((n, k) => n + c[k] * CHARGE[k], 0);

void suite("how the stomach makes acid", () => {
  void test("the stomach is the library's own", () => {
    const file = JSON.parse(
      fs.readFileSync(
        new URL("../anatomy/figures/stomach.json", import.meta.url),
        "utf8",
      ),
    ) as { body: { parts: (typeof A.FIGURE)[number][] } };
    assert.deepEqual(
      A.FIGURE,
      file.body.parts.map(({ key, d, shadow, light }) => ({
        key,
        d,
        shadow,
        light,
      })),
    );
    // What is looked into is on it, and each picture is of a place in the last.
    const [organ] = of({}, "stomach", "body");
    assert.ok(inside(organ!, A.stomachAcidAnchors(build({}))["stomach"]!));
  });

  void test("for each hydrogen ion out, one potassium comes in, one chloride goes out and one bicarbonate goes to the blood", () => {
    const [before, after] = [counted(0), counted(A.COURSE_LAST)];
    const n = after.stomach.hydrogen;
    assert.equal(n, A.EACH_ION);
    assert.equal(after.stomach.chloride - before.stomach.chloride, n);
    assert.equal(after.blood.bicarbonate - before.blood.bicarbonate, n);
    assert.equal(before.blood.chloride - after.blood.chloride, n);
    // The potassium went out first, and is all back.
    assert.equal(counted(2).stomach.potassium, n);
    assert.equal(after.stomach.potassium, 0);
    // The cell holds what it began with: acid to one side, bicarbonate to the other.
    assert.deepEqual(after.cell, before.cell);
    // As many waters and carbon dioxides used, and as many ATP.
    for (const part of ["water", "carbonDioxide"]) {
      assert.equal(of({ shows: "cell", course: 0 }, part).length, 2 * n, part);
      assert.equal(of({ shows: "cell", course: 1 }, part).length, 0, part);
    }
    const atp = (course: number, s: string): number =>
      lines(els({ shows: "cell", course })).filter(([, t]) => t === s).length;
    assert.equal(atp(2, "ATP"), n);
    assert.equal(atp(3, "ADP"), n);
  });

  void test("no side is left with a charge at any whole step, and no ion is made or lost but where water is split", () => {
    const rest = counted(0);
    for (let course = 0; course <= A.COURSE_LAST; course++) {
      const now = counted(course);
      for (const side of ["stomach", "cell", "blood"] as const) {
        assert.equal(
          charge(now[side]),
          charge(rest[side]),
          `${course}: ${side}`,
        );
      }
      assert.equal(charge(now.stomach), 0);
      assert.equal(charge(now.cell), 0);
    }
    for (const course of COURSE) {
      const now = counted(course);
      const total = (k: Kind): number =>
        now.stomach[k] + now.cell[k] + now.blood[k];
      assert.equal(total("chloride"), 2 * A.EACH_ION, `${course}`);
      assert.equal(total("potassium"), A.EACH_ION, `${course}`);
      assert.equal(total("hydrogen"), total("bicarbonate"), `${course}`);
    }
  });

  void test("the tally says what has crossed, all the way", () => {
    for (const course of COURSE) {
      const p: Shown = { shows: "cell", course };
      const now = counted(course);
      const crossed: Counted = {
        hydrogen: now.stomach.hydrogen,
        chloride: now.stomach.chloride,
        potassium: course < 2 ? 0 : now.cell.potassium,
        bicarbonate: now.blood.bicarbonate,
      };
      for (const kind of IONS) {
        assert.equal(
          shapes(p, "tally", `${kind}Crossed`).length,
          crossed[kind],
          `${course}: ${kind}`,
        );
        const [, words] = lines(els(p)).find(([k]) =>
          k.endsWith(`/${kind}Said`),
        )!;
        assert.match(words, new RegExp(`^${crossed[kind]} `), `${course}`);
      }
    }
  });

  void test("each ion crosses only by its own way", () => {
    const ways: Record<string, Partial<Record<Kind, readonly number[]>>> = {
      top: {
        hydrogen: A.WAYS.pumps,
        potassium: [A.WAYS.potassium, ...A.WAYS.pumps],
        chloride: [A.WAYS.chloride],
      },
      foot: {
        bicarbonate: [A.WAYS.exchanger],
        chloride: [A.WAYS.exchanger],
      },
    };
    let crossings = 0;
    for (let i = 0; i <= 2000; i++) {
      for (const ion of A.ionsAt((i / 2000) * A.COURSE_LAST)) {
        for (const [y, way] of [
          [A.TOP, "top"],
          [A.FOOT, "foot"],
        ] as const) {
          if (Math.abs(ion.at[1] - y) > 0.09 || ion.kind === "carbonDioxide") {
            continue;
          }
          const by = ways[way]![ion.kind as Kind] ?? [];
          assert.ok(
            by.some((x) => Math.abs(ion.at[0] - x) < 0.2),
            `${ion.kind} at ${ion.at.join(", ")}`,
          );
          crossings += 1;
        }
      }
    }
    assert.ok(crossings > 100);
  });

  void test("turned up, more pumps are at the surface, turned down fewer, and there are always as many", () => {
    const surface = (signals: number): number => {
      const p: Shown = { shows: "control", signals };
      const [cell] = shapes(p, "channel", "body");
      const pumps = shapes(p, "pumps").map(center);
      assert.equal(pumps.length, A.PUMPS, `${signals}`);
      return pumps.filter(
        (at) => Math.min(...cell!.map((q) => far(q, at))) < 0.07,
      ).length;
    };
    const seen = [0, 1, 2, 3].map((signals) => {
      const n = surface(signals);
      assert.match(
        written({ shows: "control", signals }),
        new RegExp(`${n} of ${A.PUMPS} pumps at the surface`),
      );
      return n;
    });
    const [rest, nerve, full, down] = seen as [number, number, number, number];
    assert.ok(
      rest < nerve && nerve < full && down < nerve && down > 0,
      seen.join(", "),
    );
    // More of them at the surface makes the channel's wall longer.
    const wall = (signals: number): number => {
      const [loop] = shapes({ shows: "control", signals }, "channel", "body");
      return loop!.slice(1).reduce((n, q, i) => n + far(q, loop![i]!), 0);
    };
    assert.ok(wall(2) > 1.2 * wall(0));
    for (const signals of SIGNALS) {
      const n = A.atSurface(signals);
      assert.ok(n >= 3 && n <= A.PUMPS);
      assert.ok(
        shapes({ shows: "control", signals }, "pumps").length === A.PUMPS,
      );
    }
  });

  void test("what turns it up and down comes in its order", () => {
    const here = (signals: number): Set<string> =>
      drawnKeys(els({ shows: "control", signals }));
    for (const [signals, there, not] of [
      [
        0,
        [],
        ["acetylcholine", "gastrin", "histamine", "somatostatin", "acid"],
      ],
      [1, ["acetylcholine"], ["gastrin", "histamine", "somatostatin", "acid"]],
      [2, ["acetylcholine", "gastrin", "histamine"], ["somatostatin", "acid"]],
      [3, ["somatostatin", "acid"], ["acetylcholine"]],
    ] as const) {
      for (const k of there) {
        assert.ok(here(signals).has(k), `${signals}: ${k}`);
      }
      for (const k of not) {
        assert.ok(!here(signals).has(k), `${signals}: ${k}`);
      }
    }
  });

  void test("the acid that sets out for the wall is all met in the mucus, one bicarbonate each", () => {
    const at = (meets: number, part: string): Vec[] =>
      shapes({ shows: "lining", meets }, part, "ion").map(center);
    const [foot, top] = span(points({ shows: "lining" }, "mucus", "body"), 1);
    assert.equal(at(0, "hydrogen").length, A.MET);
    assert.equal(at(0, "bicarbonate").length, A.MET);
    assert.ok(at(0, "hydrogen").every(([, y]) => y > top));
    assert.ok(at(0, "bicarbonate").every(([, y]) => y < foot));
    for (const meets of MEETS) {
      assert.ok(
        at(meets, "hydrogen").every(([, y]) => y > foot + 0.5),
        `${meets}`,
      );
      assert.equal(
        at(meets, "hydrogen").length,
        at(meets, "bicarbonate").length,
      );
    }
    assert.equal(at(1, "hydrogen").length, 0);
    const p: Shown = { shows: "lining", meets: 1 };
    assert.equal(of(p, "water").length, 2 * A.MET);
    assert.equal(of(p, "carbonDioxide").length, 2 * A.MET);
  });

  void test("the pH drawn goes from 2 in the stomach to 7 at the wall, and never back", () => {
    assert.equal(A.phAt(A.LAYER.y1), A.PH.stomach);
    assert.equal(A.phAt(A.LAYER.y0), A.PH.wall);
    let last: number = A.PH.wall;
    const curve = points({ shows: "lining" }, "scale", "curve");
    for (const y of upTo(1, 40).map(
      (u) => A.LAYER.y0 + u * (A.LAYER.y1 - A.LAYER.y0),
    )) {
      const ph = A.phAt(y);
      assert.ok(ph <= last);
      last = ph;
      assert.ok(
        Math.min(...curve.map((q) => far(q, A.onPhChart(ph, y)))) < 0.1,
      );
    }
    const words = written({ shows: "lining" });
    assert.match(words, /pH about 2 \| in the stomach/);
    assert.match(words, /pH about 7 \| at the wall/);
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const [x0, y0, x1, y1] = A.STOMACH_ACID_BOUNDS;
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, [x, y]] of Object.entries(
        A.stomachAcidAnchors(build(p)),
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
      ["near", A.NEAR_LAST],
      ["course", A.COURSE_LAST],
      ["signals", A.SIGNALS_LAST],
      ["meets", 1],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${last}.*not ${n}`));
      }
    }
    const number = {
      place: "near",
      cell: "course",
      control: "signals",
      lining: "meets",
    } as const;
    for (const p of ALL) {
      const props = A.StomachAcid.props.parse(p);
      const absent = A.StomachAcid.absent!(props, {} as never);
      const here = drawnKeys(els(p));
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = A.ACID_VIEWS.find((v) =>
          why.includes(`"shows": "${v}"`),
        )!;
        const at = /"(?:near|course|signals|meets)" (\d)/.exec(why)?.[1];
        const says: Shown = {
          shows,
          ...(at === undefined ? {} : { [number[shows]]: Number(at) }),
        };
        assert.ok(drawnKeys(els(says)).has(part), `${part} ${why}`);
      }
    }
  });

  void test("nothing on it is about medicine or gives advice", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /medicine|drug|doctor|dose|ulcer|risk|should/i,
      );
    }
  });
});
