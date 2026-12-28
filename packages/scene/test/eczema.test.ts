/**
 * What eczema is (eczema.ts): water and what lands on the skin pass only
 * where the wall has gaps; both skins are drawn alike but for color; as
 * many beads are drawn as were counted, and bars as long; one color means
 * one thing; what was seen only in mice says so; and nothing is advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as E from "../src/eczema.ts";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Eczema";
type Shown = Partial<E.EczemaBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "barrier"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.EczemaView, each: number): Shown[] =>
  E.LAST[shows] === 0
    ? [{ shows, step: 0 }]
    : along(0, E.LAST[shows], E.LAST[shows] * each).map((step) => ({
        shows,
        step,
      }));
const STATES = E.ECZEMA_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.ECZEMA_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.EczemaBuild => ({
  shows: "barrier",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawEczema(build(p));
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
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How near two outlines come, or none where their boxes are well apart. */
const closest = (a: readonly Vec[], b: readonly Vec[]): number => {
  const gap = ([0, 1] as const).map((d) => {
    const [p, q] = [span(a, d), span(b, d)];
    return Math.max(p[0] - q[1], q[0] - p[1], 0);
  });
  return Math.hypot(...gap) > 0.3
    ? Infinity
    : Math.min(...a.map((q) => Math.min(...b.map((v) => apart(q, v)))));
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

const hue = (m: Mark): string => formatColor(m.fill ?? m.stroke!).toLowerCase();

void suite("what eczema is", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  const size = (p: Shown, d: 0 | 1, ...keys: readonly string[]): number => {
    const [a, b] = span(shapes(p, ...keys)[0]!, d);
    return b - a;
  };
  const fats = (p: Shown, ...where: readonly string[]): Vec[][] =>
    shapes(p, ...where, "fats");

  void test("water leaves, and germs get in, only where the wall has a gap", () => {
    const p: Shown = { shows: "barrier", step: 2 };
    const [usual, leaky] = [fats(p, "usual"), fats(p, "leaky")];
    // The usual wall is whole, and only the other is broken.
    const across = (wall: readonly Vec[][], y: number): number =>
      wall
        .filter((c) => span(c, 1)[0] < y && span(c, 1)[1] > y)
        .reduce((sum, c) => sum + span(c, 0)[1] - span(c, 0)[0], 0);
    const [low, high] = span(usual.flat(), 1);
    const row = (high - low) / 6;
    for (const y of along(low + row / 2, high - row / 2, 5)) {
      assert.ok(near(across(usual, y), 7.1, 0.01), `${y}`);
      assert.ok(across(leaky, y) < 6.5, `${y}`);
    }
    // The ways out cross no cell and no fat, each in a gap of its own.
    const ways = of(p, "leaky", "water").filter((m) =>
      /out\d$/.test(m.key.split("/").at(-1)!),
    );
    assert.equal(ways.length, 3);
    for (const m of ways) {
      const line = outlines(m)[0]!;
      assert.ok(
        line.every((q) => !leaky.some((c) => insidePolygon(c, q))),
        m.key,
      );
    }
    // On the usual skin all of it stays on top.
    const [floor] = [span(usual.flat(), 1)[1]];
    const sat = (key: string): number =>
      shapes(p, key, "grains").filter((g) => middle(g)[1] > floor).length;
    assert.equal(sat("usual"), 6);
    assert.equal(count(p, "usual", "grains"), 6);
    assert.equal(sat("leaky"), 3);
    assert.equal(count(p, "leaky", "grains"), 6);
  });

  void test("scratching takes away the top of the wall, and what was unbroken before is whole", () => {
    const p: Shown = { shows: "itch" };
    for (const key of ["onNerves", "aScratch"]) {
      const wall = fats(p, key);
      const rows = new Set(wall.map((c) => middle(c)[1].toFixed(2)));
      assert.equal(rows.size, 4);
    }
    const [whole, torn] = ["aScratch", "aBreak"].map((k) =>
      fats(p, k).reduce((sum, c) => sum + (span(c, 0)[1] - span(c, 0)[0]), 0),
    );
    assert.ok(torn! < whole! * 0.8, `${torn} of ${whole}`);
  });

  void test("both skins are drawn alike, in all but color", () => {
    for (const step of [0, 1, 2, 3]) {
      const p: Shown = { shows: "looks", step };
      const [dark, white] = ["brownArm", "whiteArm"].map((k) => of(p, k));
      assert.equal(dark!.length, white!.length);
      const by = 7.7;
      const colors = [new Set<string>(), new Set<string>()];
      for (const [i, m] of dark!.entries()) {
        const [a, b] = [outlines(m).flat(), outlines(white![i]!).flat()];
        assert.equal(a.length, b.length, m.key);
        assert.ok(
          a.every((q, k) => apart([q[0] + by, q[1]], b[k]!) < 0.001),
          m.key,
        );
        if (!/paper|photoRim/.test(m.key)) {
          colors[0]!.add(hue(m));
          colors[1]!.add(hue(white![i]!));
        }
      }
      assert.ok([...colors[0]!].every((c) => !colors[1]!.has(c)));
    }
  });

  void test("each patch is on the body, at the places named", () => {
    const patches = (key: string): number =>
      count({ shows: "where" }, key, "patches");
    assert.equal(patches("baby"), E.PLACES.baby.length);
    assert.equal(
      patches("child"),
      E.PLACES.childFront.length + E.PLACES.childBack.length,
    );
    assert.equal(
      patches("adult"),
      E.PLACES.adultFront.length + E.PLACES.adultBack.length,
    );
    for (const key of ["baby", "child", "adult"]) {
      const body = shapes({ shows: "where" }, key, "body");
      for (const patch of shapes({ shows: "where" }, key, "patches")) {
        for (const q of patch) {
          assert.ok(
            body.some((c) => insidePolygon(c, q)),
            `${key} ${q.join(" ")}`,
          );
        }
      }
    }
    // Each age keeps its own words.
    assert.match(
      written({ shows: "where", step: 0 }),
      /face, scalp, hands and feet/,
    );
    assert.match(
      written({ shows: "where", step: 1 }),
      /elbows and knees, and the front of the neck/,
    );
    assert.match(
      written({ shows: "where", step: 2 }),
      /wrists, ankles and eyelids/,
    );
  });

  void test("as many beads as were counted, and bars as long", () => {
    const beads = (p: Shown, ...keys: readonly string[]): [number, number] => [
      count(p, ...keys, "counted"),
      count(p, ...keys, "some"),
    ];
    const gene: Shown = { shows: "gene" };
    for (const [key, { from, to }] of [
      ["withEczema", E.CHANGED.eczema],
      ["withoutEczema", E.CHANGED.without],
    ] as const) {
      // A ring is drawn as its inner and outer edge, or as one.
      const [full, rings] = beads(gene, key);
      assert.equal(full, from);
      assert.equal(rings, to - from);
      assert.equal(count(gene, key, "rest"), 100 - to);
      assert.match(written(gene, "carry"), new RegExp(`${from} to ${to}`));
    }
    assert.equal(beads(gene, "babies")[0], E.CARRIERS);
    assert.equal(count(gene, "babies", "rest"), 100 - E.CARRIERS);
    assert.match(written(gene, "carriers"), /30 in every 100.*other 70/);
    assert.equal(beads(gene, "cases")[0], Math.round(E.SHARE));
    assert.match(
      written(gene, "share"),
      new RegExp(`About ${Math.round(E.SHARE)} of every 100`),
    );
    const treated: Shown = { shows: "treatment" };
    assert.equal(beads(treated, "blockedGroup")[0], E.CLEARED.blocked);
    assert.equal(beads(treated, "dummyGroup")[0], E.CLEARED.dummy);
    assert.match(written(treated, "calm"), /38 of 100 with it 10 with placebo/);
    assert.equal(count(treated, "flaredWithout"), E.FLARES.without);
    assert.equal(count(treated, "flaredWith"), E.FLARES.with);
    const ratio = (a: number, b: number, is: number): void =>
      assert.ok(near(a / b, is, 1e-3), `${a / b} for ${is}`);
    ratio(
      size(treated, 0, "break", "bar"),
      size(treated, 0, "break", "barToo"),
      E.FELL.habit / E.FELL.alone,
    );
    const [habit, alone] = [E.FELL.habit, E.FELL.alone].map(Math.round);
    assert.match(
      written(treated, "break"),
      new RegExp(`${habit} points, .* ${alone} points without`),
    );
    const prevent: Shown = { shows: "prevention", step: 0 };
    for (const [key, n] of [
      ["moisturized", E.AT_TWO.moisturizer],
      ["notMoisturized", E.AT_TWO.without],
    ] as const) {
      assert.equal(beads(prevent, key)[0], n);
      assert.match(written(prevent, key), new RegExp(`${n} in every 100`));
    }
    const looks: Shown = { shows: "looks" };
    ratio(
      size(looks, 0, "allowing", "bar"),
      size(looks, 0, "asScored", "bar"),
      E.ODDS.allowing / E.ODDS.withRedness,
    );
    assert.match(written(looks, "asScored"), /0\.8 times, no clear difference/);
    // The study was small, so its range is on the picture too.
    assert.match(
      written(looks, "allowing"),
      /5\.9 times, and likely between 2 and 18/,
    );
    for (const step of [0, 1, 2]) {
      assert.match(
        written({ shows: "barrier", step }, "gapsAre"),
        /they aren't open cracks/,
      );
    }
  });

  void test("who has it, and how many still do, are drawn to one scale", () => {
    const p: Shown = { shows: "who" };
    const ends = E.BY_COUNTRY.map((c) =>
      shapes(p, c.key, "ends")
        .map((s) => middle(s)[0])
        .toSorted((a, b) => a - b),
    );
    const per = (i: number): number => {
      const c = E.BY_COUNTRY[i]!;
      return (ends[i]![1]! - ends[i]![0]!) / (c.most.of100 - c.least.of100);
    };
    assert.ok(near(per(0), per(1), 1e-6));
    for (const c of E.BY_COUNTRY) {
      assert.ok(
        written(p, c.key).includes(`${c.least.place} ${c.least.of100}`),
      );
      assert.ok(written(p, c.key).includes(`${c.most.place} ${c.most.of100}`));
    }
    assert.equal(count(p, "atFirst", "still"), E.STILL.found);
    assert.equal(count(p, "afterEight", "still"), E.STILL.eight);
    assert.equal(count(p, "afterEight", "eased"), 16);
    // Fewer than one is a ring, and no whole bead.
    assert.equal(count(p, "afterTwenty", "still"), 0);
    assert.equal(count(p, "afterTwenty", "fewer"), 1);
    assert.equal(count(p, "afterTwenty", "eased"), 19);
    assert.match(written(p), /come back, or start later/);
  });

  void test("a color means one thing in every view", () => {
    const MEANS: Readonly<Record<string, readonly string[]>> = {
      "#2a86c8": ["drops", "/out", "waterLost"],
      "#7646ad": ["grains"],
      "#e06a10": ["messages", "weaker/up", "warmth"],
      "#2f8f63": ["senders", "calm/cell"],
      "#1d8c99": ["lookout", "calls"],
      "#7d8a1f": ["moreMessages/cells"],
      "#34507a": ["nerve"],
      "#4f5fc9": ["carry", "cases"],
      "#137f7b": ["blockedGroup", "dummyGroup", "break/bar"],
      "#c5386c": [
        "sore",
        "patch",
        "still",
        "fewer",
        "survey",
        "byAge",
        "babies",
        "flared",
        "allowing",
        "oisturized",
        "wider",
      ],
    };
    const seen = new Set<string>();
    for (const p of STATES) {
      for (const m of marks(p)) {
        const c =
          m.fill === null && m.stroke === null ? "" : hue(m).slice(0, 7);
        const means = MEANS[c];
        if (means !== undefined) {
          seen.add(c);
          assert.ok(
            means.some((k) => m.key.includes(k)),
            `${name(p)}: ${m.key} is ${c}`,
          );
        }
      }
    }
    assert.equal(seen.size, Object.keys(MEANS).length);
  });

  void test("what was seen in mice says so, every study is introduced, and nothing is advice", () => {
    const itch = written({ shows: "itch" });
    assert.match(itch, /Seen in mice, and in nerve cells from people/);
    assert.match(itch, /Seen in people: 10 adults/);
    assert.match(itch, /Seen in people: when 40 healthy people/);
    assert.match(itch, /In mice, scratching also/);
    assert.match(itch, /Seen in mice: scratching set off/);
    const immune = written({ shows: "messages" });
    assert.match(immune, /Seen in human skin kept alive in a lab/);
    assert.match(immune, /Seen in nerve cells of mice and people/);
    for (const [p, study] of [
      [{ shows: "barrier" }, /a study of 1,903 babies in Ireland/],
      [{ shows: "looks" }, /a UK study of 137 children/],
      [{ shows: "who", step: 0 }, /a survey of children around the world/],
      [{ shows: "who", step: 1 }, /45 studies followed children/],
      [{ shows: "who" }, /7 other studies/],
      [{ shows: "gene" }, /a study in Ireland/],
      [{ shows: "gene" }, /3,099 children in Germany/],
      [{ shows: "gene" }, /262 Black children in the US/],
      [{ shows: "treatment" }, /6 studies of 607 people/],
      [{ shows: "treatment" }, /671 adults, paid for by the makers/],
      [{ shows: "treatment" }, /39 children, in two groups/],
      [{ shows: "prevention" }, /a UK trial/],
      [{ shows: "help" }, /the NHS, the UK's health service/],
    ] satisfies [Shown, RegExp][]) {
      assert.match(written(p), study);
    }
    assert.match(written({ shows: "where", step: 0 }), /isn't caught/);
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /should|\byour?\b|\bdose|\bmg\b|dupilumab|mometasone|steroid|cortisone|commonest|\bround\b|emollient/i,
    );
    // Each sign on the list stands by itself.
    const help = written({ shows: "help" });
    assert.match(help, /any one of these/);
    for (const sign of [
      /blistered, crusty or leaking, or has spots filled with pus/,
      /painful, swollen or warm/,
      /suddenly gets worse or bigger/,
      /a fever, or the person feels ill/,
    ]) {
      assert.match(help, sign);
    }
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of E.ECZEMA_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });
  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.ECZEMA_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.eczemaAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = closest([at], shapes(p, part).flat());
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or what it is beside, at any whole step", () => {
    type Box = Readonly<Record<"x" | "y", readonly [number, number]>>;
    const within = ({ x, y }: Box, q: Vec): boolean =>
      q[0] > x[0] && q[0] < x[1] && q[1] > y[0] && q[1] < y[1];
    /** A line's points, no two further apart than a word is high. */
    const walked = (line: readonly Vec[]): Vec[] =>
      line.slice(1).flatMap((q, i) => {
        const from = line[i]!;
        const n = Math.max(1, Math.ceil(apart(from, q) / 0.05));
        return along(0, 1, n).map((u): Vec => [
          from[0] + (q[0] - from[0]) * u,
          from[1] + (q[1] - from[1]) * u,
        ]);
      });
    /** What a word may lie over: the paper of a card, and the skin below the cells. */
    const GROUND = ["paper", "paperRim", "deep"];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => m.glyph === undefined)
        .map((m) => ({ m, keys: m.key.split("/") }))
        .filter(({ keys }) => !GROUND.includes(keys.at(-1)!))
        .flatMap(({ m, keys }) =>
          outlines(m).map((points) => ({
            key: keys.at(-1)!,
            line: m.fill === null,
            points,
          })),
        );
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          // Two labels side by side are read as one if they are close.
          assert.ok(
            a.x[1] + 0.13 < b.x[0] ||
              b.x[1] + 0.13 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, line, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A line is on a word where it runs through it, and a shape also where it holds it.
          assert.ok(
            !over ||
              !(line
                ? walked(points).some((q) => within(a, q))
                : points.some((q) => within(a, q)) ||
                  insidePolygon(points, [
                    (a.x[0] + a.x[1]) / 2,
                    (a.y[0] + a.y[1]) / 2,
                  ])),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of E.ECZEMA_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(
          why,
          most === 0
            ? new RegExp(`one state.*not ${n}`)
            : new RegExp(`to ${most}.*not ${n}`),
        );
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.Eczema.absent!(E.Eczema.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(barrier|messages|itch|where|looks|who|gene|treatment|prevention|help)"/.exec(
            how,
          )![1] as E.EczemaView;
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
