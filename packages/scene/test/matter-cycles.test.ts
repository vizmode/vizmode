/**
 * The cycles of matter (carbon-cycle.ts, nitrogen-cycle.ts, over
 * cycle-place.ts): every place holds as many balls as its source says and
 * none is lost, every arrow is as wide as what it carries, and nothing of
 * what people add is drawn before the last count.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  marksOf,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import * as C from "../src/carbon-cycle.ts";
import { LEAST } from "../src/cycle-place.ts";
import type { Vec } from "../src/geometry.ts";
import { exactMarkBox } from "../src/mark.ts";
import * as N from "../src/nitrogen-cycle.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const USES = { CarbonCycle: C.LAST, NitrogenCycle: N.LAST } as const;
type Use = keyof typeof USES;
const EACH = Object.entries(USES) as [Use, number][];

/** How wide a straight arrow's shaft is drawn, and people's share of it. */
function widths(use: Use, course: number, arrow: string): [number, number] {
  const wide = (key: string): number => {
    const mark = marksOf(draw(use, { course }), arrow).find((m) =>
      m.key.endsWith(`/${key}`),
    );
    if (mark === undefined) {
      return 0;
    }
    const xs = outlines(mark)[0]!.map((p) => p[0]);
    return Math.max(...xs) - Math.min(...xs);
  };
  return [wide("arrow"), wide("added")];
}
/** People's orange, as a frame holds it: the color of the key's own swatch. */
const ORANGE = draw("CarbonCycle", { course: C.LAST }).marks.find((m) =>
  m.key.endsWith("/swatch"),
)!.fill!;
const isOrange = (hue: readonly number[] | null): boolean =>
  hue?.every((v, i) => v === ORANGE[i]) ?? false;
/** How many separate shapes a part's marks hold, by their last key. */
const shapes = (use: Use, course: number, part: string, key?: string) =>
  marksOf(draw(use, { course }), part)
    .filter((m) => key === undefined || m.key.endsWith(`/${key}`))
    .reduce((n, m) => n + m.path.length, 0);
const near = (a: number, b: number, by = 0.0015): boolean =>
  Math.abs(a - b) < by;

void suite("the cycles of matter", () => {
  void test("each draws at every count, all of it in its bounds and readable", () => {
    for (const [use, last] of EACH) {
      for (const course of counts(last, 4)) {
        assert.deepEqual(
          // Parts are anchors by the same names, as across the library.
          issues(draw(use, { course })).filter(
            (i) => !i.includes("both anchors and keyed"),
          ),
          [],
          `${use} ${course}`,
        );
      }
    }
  });

  void test("every label ends on what it names, at every count", () => {
    for (const [use, last] of EACH) {
      for (const course of counts(last, 4)) {
        assert.deepEqual(labelsAstray(use, course), []);
      }
    }
  });

  void test("a count outside its course is refused by name, and an absent part says when it is drawn", () => {
    for (const [use, last] of EACH) {
      assert.deepEqual(refusalsAstray(use, last), []);
    }
  });

  void test("nothing people add is drawn before the last count, and all of it then", () => {
    for (const [use, last] of EACH) {
      const orange = (course: number): string[] =>
        draw(use, { course }).marks.flatMap((m) =>
          isOrange(m.fill) || isOrange(m.stroke) ? [m.key] : [],
        );
      for (const course of counts(last - 1)) {
        assert.deepEqual(orange(course), [], `${use} ${course}`);
      }
      assert.ok(orange(last).length >= 5, use);
    }
  });

  void test("no part once drawn is lost as the counts pass, but for the trees people cut", () => {
    for (const [use, last] of EACH) {
      let before = new Set<string>();
      for (const course of counts(last, 10)) {
        const now = new Set(
          marksOf(draw(use, { course }), "scene").map(
            (m) => m.key.split("/scene/")[1]!.split("/")[0]!,
          ),
        );
        for (const part of before) {
          assert.ok(
            now.has(part) || part === "youngTrees",
            `${use} ${course} loses ${part}`,
          );
        }
        before = now;
      }
    }
  });
});

void suite("the carbon cycle", () => {
  void test("each place holds its carbon, a ball to a hundred billion tonnes", () => {
    const { air, soil, surfaceSea, deepSea, coal, oil, gas, plants } = C.STORES;
    assert.deepEqual(
      [air, plants, soil, surfaceSea, deepSea, coal, oil, gas],
      [591, 450, 1700, 900, 37_100, 580, 230, 118],
    );
    assert.equal(C.AIR.length, Math.round(air / C.BALL));
    assert.equal(C.SOIL.length, soil / C.BALL);
    assert.equal(C.SURFACE.length, surfaceSea / C.BALL);
    assert.equal(C.DEEP.length, deepSea / C.BALL);
    // Each ball is a disk and its rim; half a ball is a shape of its own.
    const balls = (part: string, course = 0): number =>
      shapes("CarbonCycle", course, part) / 2;
    assert.equal(balls("soilCarbon"), 17);
    assert.equal(balls("surfaceCarbon"), 9);
    assert.equal(balls("deepCarbon"), 371);
    assert.equal(balls("livingCarbon"), 4);
    assert.equal(shapes("CarbonCycle", 0, "tree", "half"), 1);
    // The reserves left today, and what has been dug of each since.
    assert.deepEqual(
      ["coalHeld", "oilHeld", "gasHeld"].map((k) => balls(k, 6)),
      [coal, oil, gas].map((t) => Math.round(t / C.BALL)),
    );
    assert.deepEqual(
      ["coalHeld", "oilHeld", "gasHeld"].map((k) => balls(k)),
      [8, 4, 2],
    );
  });

  void test("every ball dug up is somewhere, and they come to rest in the air and the sea", () => {
    assert.equal(
      Math.round(C.MOVED.dug / C.BALL),
      Math.round(C.MOVED.air / C.BALL) + Math.round(C.MOVED.sea / C.BALL),
    );
    const orange = (course: number) =>
      marksOf(draw("CarbonCycle", { course }), "added")
        .filter((m) => m.key.includes("/added/balls") && isOrange(m.fill))
        .flatMap(outlines)
        .map((o) => {
          const ys = o.map((p) => p[1]);
          return (Math.min(...ys) + Math.max(...ys)) / 2;
        });
    for (const course of counts(6, 40).filter((c) => c >= 5)) {
      const held = ["coalHeld", "oilHeld", "gasHeld"].reduce(
        (n, k) => n + shapes("CarbonCycle", course, k) / 2,
        0,
      );
      const moving = orange(course).length;
      assert.equal(held + moving, 14, `${course}`);
      assert.equal(shapes("CarbonCycle", course, "dugUp"), moving, `${course}`);
    }
    const f = draw("CarbonCycle", { course: 6 });
    const surface = Math.max(
      ...marksOf(f, "sea").flatMap((m) =>
        outlines(m).flatMap((o) => o.map((p) => p[1])),
      ),
    );
    assert.equal(orange(6).filter((y) => y > surface).length, 3);
    assert.equal(orange(6).filter((y) => y < surface).length, 2);
  });

  void test("each arrow is as wide as what it carries, and says how much", () => {
    const said = (course: number) =>
      words(C.drawCarbonCycle(C.carbonBuild({ course })));
    for (const [arrow, size, was, is] of [
      ["photosynthesis", "photosynthesisSize", "113", "142"],
      ["respiration", "respirationSize", "111", "137"],
      ["intoSea", "intoSeaSize", "54", "80"],
      ["outOfSea", "outOfSeaSize", "55", "78"],
    ] as const) {
      const [natural, people] = C.FLOWS[arrow];
      const before = widths("CarbonCycle", 5, arrow);
      const after = widths("CarbonCycle", 6, arrow);
      assert.ok(near(before[0], C.SCALE * natural), arrow);
      assert.equal(before[1], 0, arrow);
      assert.ok(near(after[0], C.SCALE * (natural + people)), arrow);
      assert.ok(near(after[1], C.SCALE * people), arrow);
      assert.equal(said(5).get(size), was);
      assert.equal(said(6).get(size), is);
    }
    // What is burned is one-way, and small beside what goes round.
    assert.equal(said(6).get("fossilSize"), "9.8");
    assert.equal(said(6).get("clearingSize"), "1.4");
    assert.ok(C.SCALE * C.FLOWS.fossilFuel[1] > LEAST);
    // Before people, the land and the sea give back nearly what they take.
    const net = (a: C.FlowName, b: C.FlowName) =>
      Math.abs(C.FLOWS[a][0] - C.FLOWS[b][0]) / C.FLOWS[a][0];
    assert.ok(net("photosynthesis", "respiration") < 0.02);
    assert.ok(net("intoSea", "outOfSea") < 0.02);
  });
});

void suite("the nitrogen cycle", () => {
  void test("each arrow is as wide as what it carries, and says how much", () => {
    const said = (course: number) =>
      words(N.drawNitrogenCycle(N.nitrogenBuild({ course })));
    for (const [arrow, was, is] of [
      ["denitrification", "50", "109"],
      ["fixationAtSea", "160", "160"],
    ] as const) {
      const [natural, people] = N.FLOWS[arrow];
      const before = widths("NitrogenCycle", 5, arrow);
      const after = widths("NitrogenCycle", 6, arrow);
      assert.ok(near(before[0], N.SCALE * natural), arrow);
      assert.ok(near(after[0], N.SCALE * (natural + people)), arrow);
      assert.ok(near(after[1], N.SCALE * people), arrow);
      const size = arrow === "fixationAtSea" ? "seaSize" : `${arrow}Size`;
      assert.equal(said(5).get(size), was);
      assert.equal(said(6).get(size), is);
    }
    assert.ok(
      near(
        widths("NitrogenCycle", 6, "industry")[0],
        N.SCALE * N.FLOWS.industry[1],
      ),
    );
    for (const [size, was, is] of [
      ["fixationSize", "58", "118"],
      ["recyclingSize", "950", "950"],
      ["runoffSize", "15", "45"],
      ["industrySize", undefined, "124"],
      ["fertilizerSize", undefined, "100"],
    ] as const) {
      assert.equal(said(5).get(size), was, size);
      assert.equal(said(6).get(size), is, size);
    }
  });

  void test("all of it goes on in soil and water, none of it in rock", () => {
    for (const course of counts(N.LAST, 4)) {
      const f = draw("NitrogenCycle", { course });
      const layer = (key: string): Vec[][] =>
        marksOf(f, "ground")
          .filter((m) => m.key.endsWith(`/${key}`))
          .flatMap(outlines);
      const rock = layer("rock");
      const over = ["subsoil", "topsoil", "mud"].flatMap(layer);
      const top = Math.max(...rock.flat().map((p) => p[1]));
      const onRock = (p: Vec): boolean =>
        p[1] < top &&
        rock.some((o) => insidePolygon(o, p)) &&
        !over.some((o) => insidePolygon(o, p));
      // The rock is there to be found, under the soil and under the sea.
      assert.ok(onRock([-3, -2.55]) && onRock([5, -2.45]), `${course}`);
      const astray = marksOf(f, "scene")
        .filter((m) => !/\/scene\/(ground|sky|sea)\//.test(m.key))
        .filter((m) => exactMarkBox(m).y0 < top)
        .filter((m) => outlines(m).some((o) => o.some(onRock)))
        .map((m) => m.key);
      assert.deepEqual(astray, [], `${course}`);
    }
  });

  void test("without people the land gives back what it gains", () => {
    const { fixation, lightning, denitrification, runoff } = N.FLOWS;
    const gained = fixation[0] + lightning[0];
    const lost = denitrification[0] + runoff[0];
    // Vitousek and others: 58 and 5, with 2 from the sea; 30, 20 and 15.
    assert.equal(lost - gained, 2);
    // What is used again is many times what is new.
    assert.ok(N.FLOWS.recycling[0] > 10 * gained);
  });

  void test("what the sea gives back is solid to the least and pale to the most", () => {
    const f = draw("NitrogenCycle", { course: 5 });
    const [pale, sure] = ["perhaps", "sure"].map((k) =>
      marksOf(f, k).find((m) => m.key.endsWith("/arrow")),
    );
    const wide = (m: typeof pale): number => {
      const xs = outlines(m!)[0]!.map((p) => p[0]);
      return Math.max(...xs) - Math.min(...xs);
    };
    assert.ok(near(wide(pale), N.SCALE * N.FROM_SEA[1]));
    assert.ok(near(wide(sure), N.SCALE * N.FROM_SEA[0]));
    assert.ok(pale!.opacity < 0.6 && sure!.opacity === 1);
  });

  void test("the bacteria come to work in the order nitrogen reaches them", () => {
    const keys = counts(N.LAST).map((course) =>
      drawnKeys(N.drawNitrogenCycle(N.nitrogenBuild({ course }))),
    );
    const from = (part: string): number => keys.findIndex((k) => k.has(part));
    assert.deepEqual(
      [
        "airNitrogen",
        "fixingBacteria",
        "eating",
        "decomposers",
        "nitrifyingBacteria",
        "denitrifyingBacteria",
        "factory",
      ].map(from),
      [0, 1, 2, 3, 4, 5, 6],
    );
  });
});
