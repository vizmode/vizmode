/**
 * Atoms, elements and the periodic table (atoms.ts, periodic-table.ts),
 * read back from the drawing: the proton, the cloud and the width told
 * are at one scale; the cloud is hydrogen's own; what an atom is called
 * is what is counted in it; all 118 elements are set down once, in order,
 * and every row ends where a shell does; the charts and the bars are at
 * the numbers' own heights; and no bond makes or loses an electron.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { seenThrough } from "../src/atom-art.ts";
import * as A from "../src/atoms.ts";
import type { Mark } from "../src/mark.ts";
import { PERIODIC, ROW_ENDS, elementOf } from "../src/periodic-table.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "Atoms";
type Shown = Partial<A.AtomsBuild>;
const steps = (shows: A.AtomView, each: number): Shown[] =>
  Array.from({ length: A.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = A.ATOM_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  A.drawAtoms({ shows: "atom", step: 0, ...p });
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
  drawn.set(name(p), had);
  return had;
};
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  marks(p)
    .filter((m) => {
      const keys = m.key.split("/");
      return within.every((k) => keys.includes(k));
    })
    .flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const long = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const texts = (
  all: readonly Element[],
  at = "",
  plain = 1,
): [string, string, number][] =>
  all.flatMap((e): [string, string, number][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    const seen = plain * (e.opacity ?? 1);
    if (e.kind === "group") {
      return texts(e.children, key, seen);
    }
    return e.kind === "text" ? [[key, String(e.text), seen]] : [];
  });
const written = (p: Shown, under = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(under))
    .map(([, s]) => s)
    .join(" ");
/** The one text of this key. */
const exactly = (p: Shown, key: string): string =>
  texts(els(p)).find(([k]) => k.endsWith(`/${key}`))![1];
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const barOf = (p: Shown, ...at: readonly string[]): number =>
  long(shapes(p, ...at).flat(), 0);

/** How long a bar is for each one it counts. */
const per = (p: Shown, n: number, ...at: readonly string[]): number =>
  barOf(p, ...at) / n;

void suite(
  "atoms, elements and the periodic table",
  { concurrency: false },
  () => {
    void test("the proton, the cloud and the width told are at one true scale", () => {
      for (const p of steps("atom", 4)) {
        const { proton, across } = A.seenAt(p.step!);
        const wide = long(shapes(p, "zoomedIn", "body").flat(), 0);
        // Meters to each unit drawn.
        const per = across / wide;
        assert.ok(near((2 * A.SIZES.proton) / per, 2 * proton, 1e-6), name(p));
        if (proton > 0.004) {
          const drawnWide = long(shapes(p, "proton", "ball").flat(), 0);
          assert.ok(near(drawnWide / (2 * proton), 1, 0.01), name(p));
        } else {
          assert.equal(shapes(p, "proton").length, 0, name(p));
        }
      }
      // The pea and the fields keep the same proportion.
      assert.ok(
        near(
          A.AWAY / (A.PEA / 2),
          A.SIZES.electron / A.SIZES.proton,
          1e-6 * 62942,
        ),
      );
      assert.equal(Math.round(A.AWAY / 10) * 10, 250);
      assert.ok(near(A.AWAY / A.FIELD, 2.75, 0.01));
      const p = { shows: "atom", step: 0 } as const;
      const field = 4 * long(shapes(p, "field0Strip0").flat(), 0);
      const way = long(shapes(p, "way").flat(), 0);
      assert.ok(near(way / field, A.AWAY / A.FIELD, 0.03));
      assert.ok(near(1 / (1 + 1 / A.HEAVIER), 0.9995, 5e-5));
    });

    void test("the cloud is hydrogen's own: as many dots within each distance as the electron is likely to be", () => {
      // Within one Bohr radius, 32.3 times in 100; within two, 76.2.
      assert.ok(near(A.within(1), 0.3233, 1e-4));
      assert.ok(near(A.within(2), 0.7619, 1e-4));
      assert.equal(A.within(0), 0);
      // It is likeliest just at the Bohr radius.
      const rate = (r: number): number =>
        A.within(r + 1e-3) - A.within(r - 1e-3);
      assert.ok(rate(1) > rate(0.9) && rate(1) > rate(1.1));
    });

    void test("what an atom is called is what is counted in it, at each step and for any given", () => {
      const given = (
        protons: number,
        neutrons: number,
        electrons: number,
      ): Shown => ({ shows: "count", protons, neutrons, electrons }) as never;
      const balls = (p: Shown, which: string): number =>
        marks(p)
          .filter((m) =>
            new RegExp(`/${which}/balls/(?:\\d+|dark)$`).test(m.key),
          )
          .flatMap((m) => outlines(m)).length;
      const said = [
        "carbon-12",
        "carbon-14",
        "nitrogen-14",
        "nitrogen-14, charge +1",
      ];
      for (const [i, p] of steps("count", 1).entries()) {
        const c = A.COUNTED[i]!;
        assert.equal(A.calledOf(c), said[i]);
        assert.equal(exactly(p, "whole"), said[i]);
        for (const k of ["protons", "neutrons", "electrons"] as const) {
          assert.equal(balls(p, k), c[k], `${name(p)} ${k}`);
        }
      }
      for (const [p, whole, n] of [
        [given(1, 0, 0), "hydrogen-1, charge +1", [1, 0, 0]],
        [given(17, 18, 18), "chlorine-35, charge −1", [17, 18, 18]],
        [given(20, 20, 20), "calcium-40", [20, 20, 20]],
      ] as const) {
        const d = draw(USE, { ...p });
        assert.deepEqual(issues(d), [], whole);
        assert.equal(
          A.calledOf({ protons: n[0], neutrons: n[1], electrons: n[2] }),
          whole,
        );
        for (const [j, k] of ["protons", "neutrons", "electrons"].entries()) {
          assert.equal(balls(p, k), n[j], `${whole} ${k}`);
        }
      }
      // A neutron that turns into a proton leaves as many particles as before.
      for (let i = 0; i <= 16; i++) {
        const c = A.wholeOf(A.countsAt(1 + i / 16));
        assert.equal(c.protons + c.neutrons, 14, `at ${1 + i / 16}`);
      }
      for (let z = 1; z <= 20; z++) {
        assert.deepEqual(
          A.shellsOf(z),
          elementOf(z).shells,
          elementOf(z).symbol,
        );
      }
    });

    void test("a neutron turns into a proton in its own place, and the picture of the atom never empties", () => {
      for (let i = 0; i <= 8; i++) {
        const all = A.nucleons(A.countsAt(1 + i / 8));
        assert.equal(all.length, 14);
        assert.ok(all.every((q) => q.size === 1));
        assert.ok(
          near(
            all.reduce((n, q) => n + q.proton, 0),
            A.countsAt(1 + i / 8).protons,
          ),
        );
      }
      for (const p of steps("models", 8)) {
        const here = drawnKeys(els(p));
        assert.ok(here.has("thomson") || here.has("rutherford"), name(p));
        assert.ok(here.has("electrons") || here.has("cloudy"), name(p));
        assert.ok(here.has("seenIn") && here.has("evidence"), name(p));
      }
      for (const p of steps("trends", 20)) {
        const here = drawnKeys(els(p));
        assert.ok(here.has("roomChart"), name(p));
        // The first is out of the way before the second comes.
        const { room, holds } = A.heights(p.step!);
        assert.ok(!here.has("holdChart") || room[0] > holds[1] + 0.3, name(p));
      }
    });

    void test("the cloud is as dense as all of it along the line of sight, and the salt is half of each", () => {
      assert.ok(near(seenThrough(0), 1, 1e-3));
      let had = 1.01;
      for (let q = 0; q <= 5; q += 0.25) {
        assert.ok(seenThrough(q) < had);
        had = seenThrough(q);
      }
      // As much of it, added up over rings, as `within` says there is.
      const d = 0.01;
      let sum = 0;
      for (let q = d / 2; q < 9; q += d) {
        sum += 2 * Math.PI * q * d * seenThrough(q);
      }
      assert.ok(near(sum / Math.PI, 1, 0.01), `${sum / Math.PI}`);
      const keys = marks({ shows: "bonds", step: 1 })
        .map((m) => m.key.split("/"))
        .filter((k) => k.includes("crystal"))
        .map((k) => k.at(-1)!.slice(0, 2));
      // All that show of a cube of 64, whose nearest corner is one chloride.
      assert.equal(keys.length, 64 - 27);
      assert.equal(keys.filter((k) => k === "cl").length, 19);
    });

    void test("all 118 are set down once, in order, and each row ends where its shell does", () => {
      assert.equal(PERIODIC.length, 118);
      assert.equal(new Set(PERIODIC.map((e) => e.symbol)).size, 118);
      const places = new Set<string>();
      for (const e of PERIODIC) {
        const [x0, y0, x1, y1] = A.boxFor(e);
        places.add(`${x0.toFixed(2)},${y0.toFixed(2)}`);
        assert.ok(x0 >= -7.45 && x1 <= 7.45 && y0 < y1, e.symbol);
        if (e.shells !== null) {
          assert.equal(
            e.shells.reduce((n, k) => n + k, 0),
            e.z,
            `${e.symbol}: its electrons`,
          );
          // All but palladium have begun as many shells as their row's number.
          assert.equal(
            e.shells.length,
            e.symbol === "Pd" ? 4 : e.period,
            e.symbol,
          );
        }
      }
      assert.equal(places.size, 118, "two elements are in one place");
      for (const [i, end] of ROW_ENDS.entries()) {
        const long = A.KINDS_OF_ROW[i]!.reduce((n, b) => n + A.ROOMS[b], 0);
        assert.equal(end - (ROW_ENDS[i - 1] ?? 0), long, `row ${i + 1}`);
        assert.equal(A.setDown(i), end);
        const last = elementOf(end);
        assert.equal(last.group, 18);
        assert.ok(
          last.shells === null || last.shells.at(-1) === (i === 0 ? 2 : 8),
        );
      }
      for (const e of PERIODIC.filter((q) => q.group === 1)) {
        assert.equal(e.shells!.at(-1), 1, e.symbol);
      }
      let had = 0;
      for (const p of steps("table", 4)) {
        const n = A.setDown(p.step!);
        assert.ok(n >= had);
        had = n;
        const symbols = texts(els(p)).filter(([k]) =>
          /\/elements\/[A-Z][a-z]?$/.test(k),
        );
        assert.deepEqual(
          symbols.map(([, s]) => s),
          PERIODIC.slice(0, n).map((e) => e.symbol),
          name(p),
        );
      }
    });

    void test("the charts are at the numbers' own heights, and peak where a shell begins or ends", () => {
      for (const [step, key, of] of [
        [0, "room", A.roomOf],
        [1, "holds", (e: (typeof PERIODIC)[number]) => e.holds ?? undefined],
      ] as const) {
        const p = { shows: "trends", step } as const;
        const known = PERIODIC.filter((e) => of(e) !== undefined);
        const at = shapes(p, key, "each")
          .map((o) => [span(o, 0), span(o, 1)] as const)
          .map(([[x0, x1], [y0, y1]]): Vec => [(x0 + x1) / 2, (y0 + y1) / 2])
          .toSorted((a, b) => a[0] - b[0]);
        assert.equal(at.length, known.length, key);
        const [base] = span(shapes(p, key, "axis").flat(), 1);
        const unit = (at[0]![1] - base) / of(known[0]!)!;
        for (const [i, e] of known.entries()) {
          assert.ok(
            near((at[i]![1] - base) / of(e)!, unit, 0.02 * unit + 0.004),
            e.symbol,
          );
        }
      }
      const top = (
        of: (z: number) => number | undefined,
        row: number,
      ): string => {
        const all = PERIODIC.filter(
          (e) => e.period === row && of(e.z) !== undefined,
        );
        return all.reduce((a, b) => (of(b.z)! > of(a.z)! ? b : a)).symbol;
      };
      assert.deepEqual(
        [2, 3, 4, 5, 6].map((r) => top((n) => A.roomOf(elementOf(n)), r)),
        ["Li", "Na", "K", "Rb", "Cs"],
      );
      assert.deepEqual(
        [1, 2, 3, 4, 5, 6].map((r) =>
          top((n) => elementOf(n).holds ?? undefined, r),
        ),
        ["He", "Ne", "Ar", "Kr", "Xe", "Rn"],
      );
    });

    void test("what Mendeleev said and what was found are drawn at one size", () => {
      const [before, first, both] = steps("gaps", 1);
      assert.equal(shapes(before!, "gallium", "found").length, 0);
      assert.equal(shapes(first!, "germanium", "found").length, 0);
      for (const g of A.PREDICTED) {
        for (const k of ["weight", "density"] as const) {
          const said = per(both!, g[k][0], g.key, `${k}Said`);
          const real = per(both!, g[k][1], g.key, `${k}Real`, "found");
          assert.ok(near(said, real, 1e-3), `${g.key} ${k}`);
        }
        assert.ok(
          near(Number(elementOf(g.z).weight), g.weight[1], 0.05),
          g.key,
        );
      }
    });

    void test("no bond makes or loses an electron", () => {
      const dotsOf = (p: Shown, key: string): number =>
        marks(p)
          .filter((m) => m.key.endsWith(`/${key}/dark`))
          .flatMap((m) => outlines(m)).length;
      const water = { shows: "bonds", step: 0 } as const;
      // Six of oxygen's outermost and one of each hydrogen's: two pairs shared.
      assert.equal(dotsOf(water, "shared"), 4);
      assert.equal(dotsOf(water, "own"), 4);
      for (const step of [0.75, 1]) {
        const salt = { shows: "bonds", step } as const;
        assert.equal(dotsOf(salt, "its") + dotsOf(salt, "given"), 8);
      }
      const metal = { shows: "bonds", step: 2 } as const;
      assert.equal(dotsOf(metal, "loose"), dotsOf(metal, "atoms"));
      assert.equal(elementOf(29).shells!.at(-1), 1);
      assert.equal(elementOf(11).shells!.at(-1), 1);
      assert.equal(elementOf(17).shells!.at(-1), 7);
    });

    void test("it says what the pictures are not", () => {
      assert.match(
        written({ shows: "models", step: 2 }),
        /rings are a useful fiction/,
      );
      assert.match(
        written({ shows: "count", step: 0 }),
        /rings are for counting.*far too large/,
      );
      assert.match(
        written({ shows: "table", step: 6 }),
        /not what the elements look like/,
      );
      assert.match(
        written({ shows: "bonds", step: 0 }),
        /colors only tell the atoms apart/,
      );
      assert.match(
        written({ shows: "origins", step: 3 }),
        /still being worked out/,
      );
      assert.equal(A.PREPARED.length, 28);
    });

    void test("nothing runs past the edge, and no words lie on others", () => {
      for (const v of A.ATOM_VIEWS) {
        for (const p of steps(v, 4)) {
          assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
        }
      }
    });

    void test("a step or a count outside its range is refused by name, and an absent part says what draws it", () => {
      for (const shows of A.ATOM_VIEWS) {
        for (const n of [-0.1, A.LAST[shows] + 0.1]) {
          const [why = ""] = issues(draw(USE, { shows, step: n }));
          assert.match(why, /prop "step"/);
          assert.match(why, new RegExp(`to ${A.LAST[shows]}.*not ${n}`));
        }
      }
      for (const [given, says] of [
        [
          { shows: "count", protons: 21 },
          /"protons" goes from 1 to 20, and not 21/,
        ],
        [{ shows: "count", neutrons: 29 }, /"neutrons" goes from 0 to 28/],
        [
          { shows: "table", electrons: 3 },
          /"electrons" is for "shows": "count"/,
        ],
      ] as const) {
        assert.match(issues(draw(USE, given))[0] ?? "", says);
      }
      for (const p of STATES) {
        const here = drawnKeys(els(p));
        const absent = A.Atoms.absent!(A.Atoms.props.parse(p), {} as never);
        for (const [part, how] of Object.entries(absent)) {
          assert.ok(!here.has(part), `${name(p)} ${part}`);
          const shows = /"shows": "(\w+)"/.exec(how)![1] as A.AtomView;
          const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
          assert.ok(
            drawnKeys(els({ shows, step: n })).has(part),
            `${part}: ${how}`,
          );
        }
      }
    });
  },
);
