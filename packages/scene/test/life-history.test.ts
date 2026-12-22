/**
 * The history of life (cambrian.ts, oxygenation.ts, mass-extinctions.ts,
 * over deep-time.ts): the sea holds the phyla its chart counts, the air's
 * oxygen keeps within its sources' bounds and the lens holds as much as
 * the chart, and each extinction takes what its ring says.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import * as C from "../src/cambrian.ts";
import { AXIS, EARTH, EONS } from "../src/deep-time.ts";
import type { Element } from "../src/draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import * as M from "../src/mass-extinctions.ts";
import * as O from "../src/oxygenation.ts";
import { transformPath } from "../src/path.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();
const USES = {
  CambrianExplosion: C.LAST,
  Oxygenation: O.LAST,
  MassExtinctions: M.LAST,
} as const;
type Use = keyof typeof USES;
const counts = (last: number, per = 1): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);

const frames = new Map<string, Frame>();
function draw(use: Use, props: Record<string, unknown>): Frame {
  const key = `${use} ${JSON.stringify(props)}`;
  const made =
    frames.get(key) ??
    evaluateScene(
      {
        name: "t",
        nodes: [{ id: "n", use, props, place: [{ origin: [0, 0] }] }],
        params: {},
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
    );
  frames.set(key, made);
  return made;
}
const issues = (f: Frame): string[] => f.issues.map(formatIssue);
const marksOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.split("/").includes(part));

/** A mark's outlines, its curves walked in short steps, where the frame draws them. */
function outlines(m: Mark): Vec[][] {
  return transformPath(m.path, m.matrix).map(({ pts }) => {
    const out: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        const on = (d: 0 | 1): number =>
          (1 - t) ** 3 * pts[i + d]! +
          3 * t * (1 - t) ** 2 * pts[i + 2 + d]! +
          3 * t * t * (1 - t) * pts[i + 4 + d]! +
          t ** 3 * pts[i + 6 + d]!;
        out.push([on(0), on(1)]);
      }
    }
    return out;
  });
}
/** Whether a point is on a mark: in its fill, or on its line. */
const inside = (m: Mark, p: Vec): boolean =>
  outlines(m).some(
    (o) =>
      (m.fill !== null && insidePolygon(o, p)) ||
      (m.stroke !== null &&
        o.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < m.width / 2)),
  );

/** The words a drawing writes, by key. */
function words(els: readonly Element[], out = new Map<string, string>()) {
  for (const e of els) {
    if (e.kind === "text") {
      out.set(e.key ?? "", e.text);
    } else if (e.kind === "group") {
      words(e.children, out);
    }
  }
  return out;
}

void suite("the history of life", () => {
  void test("each draws at every count, all of it in its bounds and readable", () => {
    for (const [use, last] of Object.entries(USES) as [Use, number][]) {
      for (const course of counts(last, 4)) {
        const f = draw(use, { course });
        assert.deepEqual(
          // Parts are anchors by the same names, as across the library.
          issues(f).filter((i) => !i.includes("both anchors and keyed")),
          [],
          `${use} ${course}`,
        );
      }
    }
  });

  void test("every label ends on what it names, at every count", () => {
    const astray: string[] = [];
    for (const [use, last] of Object.entries(USES) as [Use, number][]) {
      for (const course of counts(last, 4)) {
        const f = draw(use, { course });
        const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
        const component = STANDARD_COMPONENTS.get(use)!;
        const named = component.anchors!(
          component.props.parse({ course }),
          {} as never,
        );
        const all = Object.keys(named).filter((k) => keys.has(k));
        assert.ok(all.length > 1, `${use} ${course} ${all.join(" ")}`);
        for (const part of all) {
          const at = f.nodes.get("n")!.anchors[part]!;
          const own = marksOf(f, part);
          // The part's own ink is there, and nothing as solid is over it: a
          // picture still to come is faint, and one going fades over the next.
          const i = f.marks.findLastIndex(
            (m) => own.includes(m) && m.opacity > 0.05 && inside(m, at),
          );
          const over = f.marks.find(
            (m, k) =>
              k > i &&
              !own.includes(m) &&
              m.opacity >= (f.marks[i]?.opacity ?? 0) &&
              inside(m, at),
          );
          if (i < 0 || over !== undefined) {
            astray.push(
              `${use} ${course} ${part} ${i < 0 ? "has no ink there" : `is under ${over!.key}`}`,
            );
          }
        }
      }
    }
    assert.deepEqual(astray, []);
  });

  void test("a count outside its course is refused by name, and an absent part says when it is drawn", () => {
    for (const [use, last] of Object.entries(USES) as [Use, number][]) {
      for (const course of [-0.1, last + 0.1]) {
        const [said = ""] = issues(draw(use, { course }));
        assert.match(said, /prop "course"/);
        assert.match(
          said,
          new RegExp(`from 0, .* to ${last}, .*not ${course}`),
        );
      }
      const component = STANDARD_COMPONENTS.get(use)!;
      const at = (course: number) =>
        component.absent!(component.props.parse({ course }), {} as never);
      const last1 = drawnKeys(
        counts(last).flatMap((course) =>
          component.render(component.props.parse({ course }), {} as never),
        ),
      );
      for (const course of counts(last)) {
        const here = drawnKeys(
          component.render(component.props.parse({ course }), {} as never),
        );
        for (const [part, why] of Object.entries(at(course))) {
          assert.ok(last1.has(part) && !here.has(part), `${use} ${part}`);
          assert.match(why, /[a-z]/);
          // The count each reason sends its reader to does draw the part.
          const to = /"course" (\d)/.exec(why);
          if (to !== null) {
            const there = drawnKeys(
              component.render(
                component.props.parse({ course: Number(to[1]) }),
                {} as never,
              ),
            );
            assert.ok(there.has(part), `${use} ${course} ${part}: ${why}`);
          }
        }
      }
    }
  });

  void test("the strip is Earth's time in its four eons", () => {
    assert.equal(EARTH, 4567);
    assert.deepEqual(
      EONS.map((e) => e.from),
      [4567, 4031, 2500, 538.8],
    );
    assert.match(AXIS, /^#/);
  });
});

void suite("the Cambrian explosion", () => {
  void test("the phyla by stage are those of the table of first fossils", () => {
    const by = (stage: string): number =>
      C.PHYLA.filter((p) => p.first === stage).length;
    assert.deepEqual(
      ["Fortunian", "Stage 2", "Stage 3", "Stage 4", "Wuliuan"].map(by),
      [4, 3, 9, 0, 1],
    );
    assert.deepEqual(C.MOMENTS.map(C.phylaBy), [2, 5, 7, 16, 17]);
    assert.equal(C.phylaBy(485), 18);
  });

  void test("the sea holds an animal of each phylum the chart counts, and never fewer as time goes", () => {
    let last = new Set<string>();
    for (const course of counts(C.LAST, 40)) {
      const here = C.phylaDrawn(course);
      const said = words(C.drawCambrian(C.cambrianBuild({ course })));
      assert.equal(said.get("number"), `${here.size}`, `${course}`);
      for (const p of last) {
        assert.ok((here as ReadonlySet<string>).has(p), `${course} ${p}`);
      }
      // None before the stage its first fossil is found in.
      assert.ok(here.size <= C.phylaBy(C.dateAt(course)), `${course}`);
      last = new Set(here);
      if (Number.isInteger(course)) {
        assert.equal(here.size, C.phylaBy(C.MOMENTS[course]!), `${course}`);
        assert.equal(
          said.get("date"),
          `${C.MOMENTS[course]} million years ago`,
        );
      }
    }
  });

  void test("the rows grow with time, and the mat goes as the burrows come", () => {
    const reach = (course: number): number =>
      Math.max(
        ...marksOf(draw("CambrianExplosion", { course }), "sponges").map(
          (m) => exactMarkBox(m).x1,
        ),
      );
    const at = counts(C.LAST).map(reach);
    assert.ok(at.every((x, i) => i === 0 || x > at[i - 1]!));
    const keys = counts(C.LAST).map((course) =>
      drawnKeys(C.drawCambrian(C.cambrianBuild({ course }))),
    );
    assert.deepEqual(
      keys.map((k) => k.has("microbialMat")),
      [true, true, false, false, false],
    );
    assert.deepEqual(
      keys.map((k) => k.has("burrows")),
      [false, true, true, true, true],
    );
    assert.deepEqual(
      keys.map((k) => k.has("charnia")),
      [true, false, false, false, false],
    );
  });
});

void suite("oxygen", () => {
  void test("the air's oxygen keeps within what its sources say", () => {
    // Shares of today's level (Planavsky 2021, Reinhard 2022) and of the
    // air (Geological history of oxygen).
    assert.ok(O.levelAt(3000)[1] <= 1e-5);
    for (const ma of [2200, 1500, 1000]) {
      assert.ok(O.levelAt(ma)[0] >= 0.99e-3 && O.levelAt(ma)[1] <= 0.101);
    }
    const near = (a: number, b: number) => Math.abs(a - b) < 0.02 * b;
    assert.ok(near(O.levelAt(800)[0], 0.01) && near(O.levelAt(800)[1], 0.18));
    assert.ok(near(O.levelAt(500)[0] * O.TODAY, 0.02));
    assert.ok(near(O.levelAt(500)[1] * O.TODAY, 0.11));
    assert.ok(near(O.levelAt(300)[1] * O.TODAY, 0.35));
    assert.deepEqual(O.levelAt(0), [1, 1]);
    for (let ma = 4500; ma >= 0; ma -= 10) {
      const [lo, hi] = O.levelAt(ma);
      assert.ok(lo <= hi, `${ma}`);
    }
  });

  void test("the lens holds a hundred molecules, as much oxygen among them as the chart says", () => {
    assert.deepEqual(
      O.MOMENTS.map((ma) => O.inHundred(ma)),
      [
        [0, 0],
        [0, 0],
        [0, 2],
        [0, 2],
        [0, 4],
        [21, 21],
      ],
    );
    assert.deepEqual(
      O.MOMENTS.map((ma) => O.shareSaid(ma)),
      [
        "almost none",
        "almost none",
        "0.02 to 2%",
        "0.02 to 2%",
        "0.2 to 4%",
        "21%",
      ],
    );
    for (const course of counts(O.LAST, 10)) {
      const f = draw("Oxygenation", { course });
      const of = (key: string): number =>
        marksOf(f, key).reduce((n, m) => n + m.path.length, 0);
      const [sure, most] = O.inHundred(O.dateAt(course));
      assert.equal(of("oxygenForSure"), sure, `${course}`);
      assert.equal(of("perhapsOxygen"), most - sure, `${course}`);
      assert.equal(of("nitrogenAndRest"), 100 - sure, `${course}`);
    }
  });

  void test("no oxygen is made before the cyanobacteria, and the iron takes it first", () => {
    const keys = counts(O.LAST).map((course) =>
      drawnKeys(O.drawOxygenation(O.oxygenationBuild({ course }))),
    );
    const when = (part: string): number[] =>
      counts(O.LAST).filter((i) => keys[i]!.has(part));
    assert.deepEqual(when("purpleBacteria"), [0]);
    assert.deepEqual(when("cyanobacteria"), [1, 2]);
    assert.deepEqual(when("algalCell"), [3, 4]);
    assert.deepEqual(when("leafCell"), [5]);
    assert.deepEqual(when("oxygen"), [1, 2, 3, 4, 5]);
    assert.deepEqual(when("rust"), [1, 2]);
    assert.deepEqual(when("bandedIron"), [1, 2, 3, 4, 5]);
    assert.deepEqual(when("redBeds"), [2, 3, 4, 5]);
    assert.deepEqual(when("dissolvedIron"), [0, 1, 2, 3]);
    assert.deepEqual(when("chloroplasts"), [3, 4, 5]);
    assert.deepEqual(when("forest"), [5]);
    assert.deepEqual(when("stromatolites"), [0, 1, 2, 3, 4, 5]);
    // The oxygen stays under the sea's surface until the air holds some.
    const top = (course: number, part: string): number =>
      Math.max(
        ...marksOf(draw("Oxygenation", { course }), part).map(
          (m) => exactMarkBox(m).y1,
        ),
      );
    assert.ok(top(1, "oxygen") < top(1, "sea"));
    assert.ok(top(2, "oxygen") > top(2, "sea") + 1);
  });

  void test("the iron's bands are only ever added to, and stop by 1,850 million years ago", () => {
    let last = 0;
    for (const course of counts(O.LAST, 40)) {
      const n = O.bandsAt(course);
      assert.ok(n >= last, `${course}`);
      if (O.dateAt(course) <= 1850) {
        assert.equal(n, 7, `${course}`);
      }
      last = n;
    }
    assert.equal(O.bandsAt(0), 0);
  });
});

void suite("the mass extinctions", () => {
  void test("each rests just after its extinction, and the last is today", () => {
    assert.deepEqual(
      counts(M.LAST).map((c) => Math.round(10 * M.dateAt(c)) / 10),
      [453, 443.1, 358.9, 251.9, 201.4, 66, 0],
    );
    let last = Infinity;
    for (const course of counts(M.LAST, 50)) {
      assert.ok(M.dateAt(course) <= last, `${course}`);
      last = M.dateAt(course);
    }
  });

  void test("the count of genera falls through each, and climbs back past it after", () => {
    for (const [i, e] of M.FIVE.entries()) {
      assert.ok(M.generaAt(e.to) < 0.85 * M.generaAt(e.from), e.key);
      const until = M.FIVE[i + 1]?.from ?? 0;
      const best = Math.max(
        ...Array.from({ length: 100 }, (_, k) =>
          M.generaAt(e.to + ((until - e.to) * k) / 99),
        ),
      );
      assert.ok(best > M.generaAt(e.to) * 1.2, e.key);
    }
    // The worst is the end-Permian's, by the count and by the species.
    const left = M.FIVE.map((e) => M.generaAt(e.to) / M.generaAt(e.from));
    assert.equal(left.indexOf(Math.min(...left)), 2);
    assert.deepEqual(
      M.FIVE.map((e) => e.lost),
      [71, 70, 81, 70, 75],
    );
  });

  void test("each ring is filled to the share it says, and only once its extinction has come", () => {
    for (const course of counts(M.LAST)) {
      const els = M.drawExtinctions(M.extinctionsBuild({ course }));
      const f = draw("MassExtinctions", { course });
      for (const [i, e] of M.FIVE.entries()) {
        const lost = marksOf(f, e.key).filter((m) => m.key.endsWith("/lost"));
        assert.equal(lost.length, course > i ? 1 : 0, `${course} ${e.key}`);
        if (course <= i) {
          continue;
        }
        // The arc's last point, as a share of the turn from the top.
        const [ring] = marksOf(f, e.key).filter((m) => m.key.endsWith("/ring"));
        const b = exactMarkBox(ring!);
        const [cx, cy] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
        const end = outlines(lost[0]!)[0]!.at(-1)!;
        const turn = Math.atan2(end[0] - cx, end[1] - cy) / (2 * Math.PI);
        assert.ok(
          Math.abs(((turn + 1) % 1) - e.lost / 100) < 0.005,
          `${e.key} ${turn}`,
        );
      }
      const said = [...words(els).entries()];
      assert.ok(said.length > 0);
    }
  });

  void test("each animal stands at a time it lived, under the curve", () => {
    for (const course of counts(M.LAST)) {
      const f = draw("MassExtinctions", { course });
      const sea = marksOf(f, "seaLife").filter((m) =>
        m.key.endsWith("/living"),
      );
      const [x0, x1] = [
        Math.min(...sea.map((m) => exactMarkBox(m).x0)),
        Math.max(...sea.map((m) => exactMarkBox(m).x1)),
      ];
      for (const a of ["trilobite", "ammonite", "ichthyosaur", "armoredFish"]) {
        const at = f.nodes.get("n")!.anchors[a];
        if (at !== undefined) {
          assert.ok(at[0] > x0 && at[0] < x1, `${course} ${a}`);
          assert.ok(
            sea.some((m) => inside(m, at)),
            `${course} ${a}`,
          );
        }
      }
    }
  });
});
