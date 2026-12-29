/**
 * An ear infection (ear-infection.ts): the tube, the fluid, the eardrum
 * and the words beside them are one state, moved by one count; dots and
 * bars are the numbers given; each study is named where it is used; and
 * nothing drawn reads as advice but when to get help.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as M from "../src/ear-infection.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "EarInfection";
type Shown = Partial<M.EarInfectionBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "course"];
const steps = (shows: M.EarInfectionView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.EAR_INFECTION_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.EAR_INFECTION_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.EarInfectionBuild => ({
  shows: "course",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawEarInfection(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, p).marks;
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
const size = (d: 0 | 1, p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), d);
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

void suite("ear infection", { concurrency: false }, () => {
  /** How many dots of a hundred are counted, and how many aren't. */
  const counts = (p: Shown, ...k: string[]): number[] =>
    ["kind0", "rest"].map((kind) => shapes(p, ...k, kind).length);
  const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);

  void test("one count moves the tube, the fluid, the eardrum and the words together", () => {
    const at = (step: number): Shown => ({ shows: "course", step });
    const now = (step: number, row: string): string =>
      written(at(step), `/${row}Now`);
    /** The narrowest the tube is within its lining, in millimeters. */
    const open = (step: number): number => {
      const [near, far] = M.tubeWalls(M.sickAt(step).swell);
      const gap = near.map((p, i) =>
        Math.hypot(p[0] - far[i]![0], p[1] - far[i]![1]),
      );
      return Math.min(...gap.slice(Math.round(gap.length / 2)));
    };
    /** How high the fluid stands, how far left the eardrum is, how many germs. */
    const fluid = (step: number): number =>
      size(1, at(step), "inside", "trapped");
    const drum = (step: number): number =>
      span(
        M.drumLine(M.sickAt(step).bulge).filter((p) => p[1] < 0),
        0,
      )[0];
    const bugs = (step: number): number =>
      shapes(at(step), "inside", "bugs").length;
    // Nothing goes back as the count goes on, between whole steps too.
    for (let n = 0; n < 40; n++) {
      const [a, b] = [M.sickAt(n / 8), M.sickAt((n + 1) / 8)];
      for (const k of ["swell", "full", "germs", "bulge"] as const) {
        assert.ok(b[k] >= a[k] - 1e-9, `${k} at ${n / 8}`);
      }
    }
    // The tube narrows, then shuts; only then does fluid gather, then germs, and then the eardrum bulges.
    assert.ok(open(0) > 1.5 && open(1) < open(0) * 0.8 && open(1) > 0.3);
    assert.deepEqual(
      [2, 3, 4, 5].map((n) => open(n) < 0.05),
      Array(4).fill(true),
    );
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((n) => has(at(n), "trapped")),
      [false, false, true, true, true, true],
    );
    assert.ok(
      fluid(3) > fluid(2) && fluid(4) > fluid(3) && fluid(5) > fluid(4),
    );
    assert.deepEqual([bugs(2), bugs(3)], [0, 0]);
    assert.ok(bugs(4) > 10 && bugs(5) > bugs(4));
    assert.ok(near(drum(4), drum(0)) && drum(0) - drum(5) > 1.5);
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((n) => now(n, "tube")),
      [
        "lets air in and fluid out",
        "swelling",
        ...Array<string>(4).fill("swollen shut"),
      ],
    );
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((n) => now(n, "behind")),
      [
        "air",
        "air",
        "air, and a little fluid",
        "fluid",
        "pus",
        "pus, pressing outward",
      ],
    );
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((n) => now(n, "eardrum")),
      [
        ...Array<string>(3).fill("moves freely"),
        "moves less",
        "red, and moves less",
        "red, and bulging",
      ],
    );
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((n) => now(n, "sounds")),
      ["clear", "clear", "clear", "dull", "dull", "dull"],
    );
    // The words are read from the state that is drawn.
    for (let n = 0; n <= M.LAST.course; n++) {
      const says = M.wordsFor(M.sickAt(n));
      for (const [row, word] of Object.entries(says)) {
        assert.equal(now(n, row), word);
      }
    }
    assert.match(
      written(at(1), "/colds/"),
      new RegExp(
        `${M.COLDS.children} young children in Texas, ${M.COLDS.infected} of 100 colds.*2008`,
      ),
    );
  });

  void test("the fluid lies behind the eardrum and in no other place, and the canal is what is sore in swimmer's ear", () => {
    const space = (n: number): Mark =>
      of({ shows: "course", step: n }, "inside", "space")[0]!;
    for (const n of [3, 4, 5]) {
      const p = { shows: "course", step: n } as const;
      for (const dot of [
        ...shapes(p, "inside", "bugs"),
        ...shapes(p, "inside", "immune"),
      ]) {
        const [x, y] = [span(dot, 0), span(dot, 1)];
        assert.ok(
          inside(space(n), [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]),
          `step ${n}: a dot lies outside`,
        );
      }
      const [top] = [span(shapes(p, "inside", "trapped").flat(), 1)[1]];
      assert.ok(top <= span(shapes(p, "inside", "space").flat(), 1)[1] + 1e-6);
    }
    // In swimmer's ear the canal is sore and the space is clear.
    const w = { shows: "swimmers" } as const;
    assert.ok(shapes(w, "behindEar", "bugs").length > 10);
    assert.equal(shapes(w, "canalEar", "bugs").length, 0);
    assert.equal(shapes(w, "canalEar", "trapped").length, 0);
    assert.match(written(w, "/inCanal/"), /skin in the canal/);
  });

  void test("the tube is as long and as steep as measured, at both ages", () => {
    const p = { shows: "children" } as const;
    const { long, slope } = M.TUBE;
    for (const [k, mm] of [
      ["babyTube", long.baby],
      ["adultTube", long.adult],
    ] as const) {
      const long = size(0, p, k, "wall");
      // As wide in the middle as at its ends.
      const [x, y] = [0, 1].map((d) =>
        span(shapes(p, k, "wall").flat(), d as 0 | 1),
      );
      for (const up of [-0.09, 0.09]) {
        assert.ok(
          inside(of(p, k, "wall")[0]!, [
            (x![0] + x![1]) / 2,
            (y![0] + y![1]) / 2 + up,
          ]),
          k,
        );
      }
      assert.ok(near(long, mm * M.PER_TUBE), `${k}: ${long}`);
    }
    for (const [k, degrees] of [
      ["childSlope", slope.child],
      ["grownSlope", slope.adult],
    ] as const) {
      // A round end adds the pill's width across, however it is turned.
      const [w, h] = [size(0, p, k, "wall") - 0.2, size(1, p, k, "wall") - 0.2];
      const drawnAt = (Math.atan2(h, w) * 180) / Math.PI;
      assert.ok(near(drawnAt, degrees, 0.2), `${k}: ${drawnAt}`);
    }
    assert.match(
      written(p, "/length/"),
      new RegExp(`${Math.round(long.baby)} mm.*${long.adult} mm.*11 people`),
    );
    assert.match(
      written(p, "/slope/"),
      new RegExp(
        `${slope.child}°.*${Math.round(slope.adult)}°.*Japan.*isn't the whole reason`,
      ),
    );
  });

  void test("the dots are the studies' numbers, and what can't be compared says so beside them", () => {
    const p = { shows: "children" } as const;
    for (const s of M.BY_THREE) {
      assert.deepEqual(
        ["kind0", "kind1", "rest"].map((k) => shapes(p, s.key, k).length),
        [s.often, s.had - s.often, 100 - s.had],
      );
      assert.match(
        written(p, `/${s.key}Says`),
        new RegExp(`${s.had} of 100; ${s.often}`),
      );
    }
    assert.match(written(p, "/caution"), /can't be compared directly/);
    const n = { shows: "next" } as const;
    const burst = Math.round((100 * M.BURST.burst) / M.BURST.children);
    for (const [k, had] of [
      ["inDay", M.BETTER.day],
      ["inDays", M.BETTER.days],
      ["didBurst", burst],
      ["closed", M.BURST.closed],
      ["month", M.FLUID.month],
      ["threeMonths", M.FLUID.threeMonths],
    ] as const) {
      assert.deepEqual(counts(n, k), [had, 100 - had], k);
      assert.match(written(n, `/${k}Says`), new RegExp(`${had} of 100`));
    }
    assert.match(
      written(n, "/burstFrom"),
      /271 children at a hospital in Israel.*1989.*may see the worse ones.*5 of 100.*worked out/,
    );
    assert.match(written(n, "/betterFrom"), /not given antibiotics.*2003/);
    assert.match(written(n, "/fluidFrom"), /worked out from the 2003 review/);
  });

  void test("antibiotics are drawn with what they gain and what they cost, as worked out", () => {
    const p = { shows: "treated" } as const;
    assert.deepEqual(
      M.REVIEW.map((r) => M.sharesOf(r)),
      [
        [17, 12],
        [5, 2],
        [19, 26],
      ],
    );
    for (const r of M.REVIEW) {
      const [without, withIt] = M.sharesOf(r);
      for (const [k, had] of [
        [`${r.key}Without`, without],
        [`${r.key}With`, withIt],
      ] as const) {
        assert.ok(near(size(0, p, k), had * M.PER_SHARE), k);
        assert.equal(written(p, `/${k}Says`), String(had));
      }
    }
    assert.deepEqual(counts(p, "byThen"), [M.BETTER.days, 100 - M.BETTER.days]);
    assert.match(written(p, "/byThenSays"), /80 of 100.*2003 review/);
    assert.match(
      written(p, "/antibiotics/from"),
      /2023 review of 13 trials, 3,401 children.*worked out/,
    );
    const tubes = written(p, "/smallTubes/");
    assert.match(tubes, /1\.5 infections a year, about as many as .*1\.6/);
    assert.ok(
      near(M.TUBES.with, 1.5, 0.05) && near(M.TUBES.without, 1.6, 0.05),
    );
    assert.match(
      tubes,
      new RegExp(
        `2010 review.*${M.HEARD.threeMonths} decibels better.*${M.HEARD.sixMonths} at 6 to 9 months.*no better after a year`,
      ),
    );
    // The small tube goes through the eardrum: it has ink on both sides.
    const drum = span(shapes(p, "withTube", "drum").flat(), 1);
    const small = span(shapes(p, "withTube", "insert").flat(), 1);
    assert.ok(small[0] > drum[0] && small[1] < drum[1]);
  });

  void test("when to get help goes from the most urgent to the least, babies included, and nothing else reads as advice", () => {
    assert.deepEqual(
      [0, 1, 2].map((step) =>
        M.HELP.map((h) => h.key).filter((k) => has({ shows: "help", step }, k)),
      ),
      [
        ["ambulance"],
        ["ambulance", "urgent"],
        ["ambulance", "urgent", "visit"],
      ],
    );
    const first = written({ shows: "help" }, "/ambulance/");
    for (const sign of [
      /stiff neck/,
      /rash that doesn't fade/,
      /bothered by light/,
      /first seizure/,
      /cold hands and feet/,
      /blue, gray, blotchy or very pale/,
      /hard to wake, or confused/,
      /trouble breathing/,
      /doesn't respond or feed as usual/,
    ]) {
      assert.match(first, sign);
    }
    assert.match(
      written({ shows: "help" }, "/urgent/"),
      /fever at or above: • under 3 months, 38 °C \(100\.4 °F\).*3 to 6 months, 39 °C \(102\.2 °F\).*swelling around the ear.*fluid coming out.*both ears, under age 2/,
    );
    assert.match(
      written({ shows: "help" }, "/visit/"),
      /under 12 months.*isn't better after 3 days/,
    );
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\byou\b|\byour\b|should(?!er)|\btry\b|\bavoid|ibuprofen|paracetamol|acetaminophen|amoxicillin|aspirin|\bdrops\b|\bmg\b|\bhome\b|\boil\b|\bpull|otoscope/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.EAR_INFECTION_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.EAR_INFECTION_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      // What shows of each mark: the ear is cut at its picture's edges.
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(
        M.earInfectionAnchors(build(p)),
      )) {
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
    /** Words written on the bone around the ear, on purpose. */
    const ON = /\/(canal|inner|drum|tube|bones|eardrum|insert)Name$/;
    for (const p of STATES) {
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => !words.some((w) => `${m.key}/`.includes(`${w.key}/`)))
        .flatMap((m) =>
          outlines(m).map((points) => ({
            key: m.key,
            points: [...points],
            box: markBox(m),
          })),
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
        for (const { key, points, box } of loose) {
          if (
            ON.test(a.key) &&
            /\/(plate|temporalBone\/.*|canalAir\/.*)$/.test(key)
          ) {
            continue;
          }
          const [x, y] = [
            // Only what its picture's edges let show.
            [
              Math.max(span(points, 0)[0], box.x0),
              Math.min(span(points, 0)[1], box.x1),
            ] as const,
            span(points, 1),
          ];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(\w+Leader|wall|bore|shaft|space|trapped|tubeLining|spaceLining|drum|walls|level)$/.test(
                key,
              ) &&
                !points.some(
                  (q) =>
                    q[0] > a.x[0] &&
                    q[0] < a.x[1] &&
                    q[1] > a.y[0] &&
                    q[1] < a.y[1],
                )),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.EAR_INFECTION_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.EarInfection.absent!(
        M.EarInfection.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(course|ear|children|next|help|treated|swimmers)"/.exec(
          how,
        )![1] as M.EarInfectionView;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(
            els({ shows, ...(n === undefined ? {} : { step: Number(n) }) }),
          ).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
