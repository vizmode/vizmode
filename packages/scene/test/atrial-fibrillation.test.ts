/**
 * What atrial fibrillation is (atrial-fibrillation.ts): the heart, its
 * trace and the signals beside it all tell the same beats; the AV node
 * stops only what comes while it recovers; the usual trace has a P wave
 * before every spike and the other has none; as many dots, beads and
 * bars are drawn as were counted, and as long; one color means one thing
 * throughout; and nothing in it is advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as A from "../src/atrial-fibrillation.ts";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "AtrialFibrillation";
type Shown = Partial<A.AfibBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => A.LAST[p.shows ?? "both"];
const clocked = (shows: A.AfibView): boolean => A.CLOCKED.includes(shows);
/** Every view at rest, and `each` times as often between. */
const steps = (shows: A.AfibView, each: number): Shown[] =>
  clocked(shows)
    ? along(0, A.LAST_BEAT, A.LAST_BEAT * each).map((beats) => ({
        shows,
        beats,
      }))
    : along(0, A.LAST[shows], A.LAST[shows] * each).map((step) => ({
        shows,
        step,
      }));
const STATES = A.AFIB_VIEWS.flatMap((v) => steps(v, 1));
const ALL = A.AFIB_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): A.AfibBuild => ({
  shows: "both",
  step: last(p),
  beats: 5.25,
  ...p,
});
const els = (p: Shown): Element[] => A.drawAfib(build(p));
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

void suite("what atrial fibrillation is", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  /** Where a trace's line rises past a height, left to right. */
  const spikes = (p: Shown, key: string): number[] => {
    const line = shapes(p, key, "line")[0]!;
    const [low, high] = span(line, 1);
    const over = low + 0.6 * (high - low);
    const out: Vec[][] = [];
    for (const [i, q] of line.entries()) {
      if (q[1] > over) {
        if (i === 0 || line[i - 1]![1] <= over) {
          out.push([]);
        }
        out.at(-1)!.push(q);
      }
    }
    return out.map((top) => top.reduce((a, b) => (b[1] > a[1] ? b : a))[0]);
  };
  const ground = (p: Shown, key: string): [number, number] =>
    span(shapes(p, key, "ground")[0]!, 0);
  const at = ([a, b]: readonly [number, number], beat: number): number =>
    a + ((b - a) * beat) / A.LAST_BEAT;

  void test("the trace has a spike for every beat of the heart beside it, and the words count them", () => {
    for (const beats of along(0, A.LAST_BEAT, 60)) {
      const p: Shown = { shows: "both", beats };
      for (const [key, all] of [
        ["usual", A.EVEN],
        ["afib", A.UNEVEN],
      ] as const) {
        const n = all.filter((b) => b <= beats).length;
        const said = written(p, `${key}Count`);
        assert.equal(n === 0 ? "" : `${n}`, said.split(" ")[0], name(p));
        // Off the very moment of a spike, the line shows as many.
        if (all.some((b) => Math.abs(b - beats) < 0.05) || n === 0) {
          continue;
        }
        const drawnAt = spikes(p, `${key}Trace`);
        const across = ground(p, `${key}Trace`);
        assert.equal(drawnAt.length, n, name(p));
        for (const [i, x] of drawnAt.entries()) {
          assert.ok(near(x, at(across, all[i]!), 0.03), `${name(p)} ${key}`);
        }
      }
    }
    // The lower chambers squeeze just after a spike, and at no other time.
    for (const [afib, all] of [
      [false, A.EVEN],
      [true, A.UNEVEN],
    ] as const) {
      for (const beats of along(0, A.LAST_BEAT, 240)) {
        const since = Math.min(
          ...all.map((b) => beats - b).filter((d) => d >= 0),
        );
        const { s } = A.poseAt(afib, beats);
        assert.ok(since < 0.41 || s < 0.01, `${afib} ${beats}`);
        assert.ok(since < 0.15 || since > 0.23 || s > 0.95, `${afib} ${beats}`);
      }
    }
  });

  void test("the usual beats are even, and the others uneven and no two gaps in a row alike", () => {
    const gaps = (all: readonly number[]): number[] =>
      all.slice(1).map((b, i) => b - all[i]!);
    assert.ok(gaps(A.EVEN).every((g) => near(g, 1, 1e-9)));
    const uneven = gaps(A.UNEVEN);
    assert.ok(Math.max(...uneven) > 2 * Math.min(...uneven));
    assert.ok(
      uneven.slice(1).every((g, i) => !near(g, uneven[i]!, 0.03)),
      uneven.join(" "),
    );
    const p: Shown = { shows: "trace" };
    for (const [key, all] of [
      ["evenGaps", A.EVEN],
      ["unevenGaps", A.UNEVEN],
    ] as const) {
      const long = shapes(p, key)
        .map((s) => span(s, 0))
        .map(([a, b]) => b - a + 0.1);
      const across = ground(p, "usualTrace");
      const each = (across[1] - across[0]) / A.LAST_BEAT;
      assert.equal(long.length, all.length - 1);
      for (const [i, g] of gaps(all).entries()) {
        assert.ok(near(long[i]! / each, g, 0.01), `${key} ${i}`);
      }
    }
  });

  void test("a P wave comes before each usual spike, and none in AFib", () => {
    for (const b of A.EVEN) {
      const before = A.heightAt(false, A.EVEN, b - 0.18);
      assert.ok(before > 0.15 && before < 0.2, `${b}`);
      // The upper chambers have squeezed before the lower ones do.
      assert.ok(A.poseAt(false, b - 0.08).u > 0.9, `${b}`);
    }
    // Between the resetting after one spike and the next, only ripples.
    for (const t of along(0, A.LAST_BEAT, 600)) {
      const since = t - (A.UNEVEN.findLast((b) => b <= t) ?? -1);
      const until = (A.UNEVEN.find((b) => b > t) ?? 9) - t;
      if (since > 0.36 && until > 0.06) {
        assert.ok(Math.abs(A.heightAt(true, A.UNEVEN, t)) < 0.06, `${t}`);
      }
      const { u } = A.poseAt(true, t);
      assert.ok(u >= -0.001 && u < 0.35, `${t}: ${u}`);
    }
    assert.match(written({ shows: "trace", step: 1 }), /no P waves/);
  });

  void test("the node stops only what comes while it recovers, and each signal it lets through is a beat", () => {
    for (const s of A.SIGNALS) {
      const through = A.PASSES.some((p) => p.at === s);
      const recovering = A.PASSES.some((p) => p.at < s && s < p.ready);
      assert.notEqual(through, recovering, `${s}`);
    }
    for (const beats of along(0, A.LAST_BEAT, 24)) {
      const p: Shown = { shows: "node", beats };
      const came = A.SIGNALS.filter((s) => s >= 0 && s <= beats);
      const passed = A.PASSES.filter((q) => q.at >= 0 && q.at <= beats);
      assert.equal(count(p, "passed"), passed.length, name(p));
      assert.equal(count(p, "arrivals"), came.length - passed.length, name(p));
      assert.match(
        written(p, "count"),
        new RegExp(`${came.length} signals?, ${passed.length} let through`),
      );
      const gray = shapes(p, "notReady").map((s) => span(s, 0));
      for (const x of shapes(p, "arrivals").map((s) => s[0]![0])) {
        assert.ok(
          gray.some(([a, b]) => x > a - 0.01 && x < b + 0.01),
          name(p),
        );
      }
    }
    // The foot of each is at the spike it makes.
    const p: Shown = { shows: "node", beats: 6 };
    const feet = shapes(p, "passed").map((s) => s.at(-1)![0]);
    const tops = spikes(p, "afibTrace");
    assert.equal(tops.length, feet.length);
    assert.ok(feet.every((x, i) => near(x, tops[i]!, 0.03)));
    // As many a minute as were measured.
    const minute = A.SIGNALS.filter((s) => s >= 0 && s < 6).length * 10;
    assert.ok(minute >= A.A_MINUTE[0] && minute <= A.A_MINUTE[1], `${minute}`);
    assert.deepEqual(
      A.A_MINUTE,
      [174, 136].map((ms) => Math.round(60_000 / ms / 5) * 5),
    );
    // Slowed, it lets fewer through.
    assert.ok(A.SLOWER.length < A.UNEVEN.length);
  });

  void test("the dots, bars and arrows are as many and as long as what was measured", () => {
    const filling: Shown = { shows: "filling", step: 0 };
    for (const [key, n] of [
      ["atTwenty", A.PUSHED.twenty],
      ["atEighty", A.PUSHED.eighty],
    ] as const) {
      assert.equal(count(filling, key, "poured"), 100 - n);
      assert.equal(count(filling, key), 100);
      assert.equal(count({ ...filling, step: 1 }, key, "lost"), n);
      assert.equal(count({ ...filling, step: 1 }, key, "poured"), 100 - n);
    }
    const size = (p: Shown, d: 0 | 1, ...keys: readonly string[]): number => {
      const [a, b] = span(shapes(p, ...keys)[0]!, d);
      return b - a;
    };
    const ratio = (a: number, b: number, is: number): void =>
      assert.ok(near(a / b, is, 1e-3), `${a / b} for ${is}`);
    const pumped: Shown = { shows: "filling" };
    ratio(
      size(pumped, 1, "unevenBar"),
      size(pumped, 1, "evenBar"),
      A.PUMPED.uneven / A.PUMPED.even,
    );
    const changes: Shown = { shows: "changes" };
    ratio(
      size(changes, 0, "goats", "bar1", "body"),
      size(changes, 0, "goats", "bar0", "body"),
      A.GOAT_REST.after / A.GOAT_REST.before,
    );
    ratio(
      size(changes, 0, "people", "bar1", "body"),
      size(changes, 0, "people", "bar0", "body"),
      A.LASTS.after / A.LASTS.without,
    );
    assert.equal(count(changes, "week", "held"), 10);
    // Where the early signals started, each by its own vein.
    const spots = shapes({ shows: "starts", step: 1 }, "spots").map(middle);
    assert.equal(spots.length, 69);
    const room = middle(
      shapes({ shows: "starts", step: 1 }, "leftChamber", "body")[0]!,
    );
    const far = spots.filter((q) => Math.abs(q[0] - room[0]) > 1.6);
    const by = (left: boolean, up: boolean): number =>
      far.filter((q) => q[0] < room[0] === left && q[1] > room[1] + 0.9 === up)
        .length;
    assert.equal(by(true, true), A.SPOTS.leftUpper);
    assert.equal(by(true, false), A.SPOTS.leftLower);
    assert.equal(by(false, true), A.SPOTS.rightUpper);
    assert.equal(by(false, false), A.SPOTS.rightLower + A.SPOTS.rightChamber);
    for (const [i, { of100 }] of A.STAYED.entries()) {
      const p: Shown = { shows: "stays", step: i + 1 };
      assert.equal(count(p, "stayed"), of100);
      assert.equal(count(p, "crowd", "not"), 100 - of100);
    }
    const who: Shown = { shows: "who" };
    for (const [i, a] of A.BY_AGE.entries()) {
      const unit = A.BY_AGE[4].men;
      const tallest = size(who, 1, "each4", "men");
      ratio(size(who, 1, `each${i}`, "men"), tallest, a.men / unit);
      ratio(size(who, 1, `each${i}`, "women"), tallest, a.women / unit);
      ratio(
        size({ ...who, step: 0 }, 1, `all${i}`, "bar"),
        tallest,
        a.all / unit,
      );
      assert.ok(a.women < a.all && a.all < a.men, a.age);
    }
    for (const key of ["nothing", "heart", "other"] as const) {
      assert.equal(count(who, "felt", key), A.FELT[key]);
    }
  });

  void test("an arrow out of the pouch is as long as the blood is fast, and the clot is in the pouch", () => {
    const p: Shown = { shows: "pouch" };
    const long = (key: string): number => {
      const line = shapes(p, key, "line")[0]!;
      return line.slice(1).reduce((sum, q, i) => sum + apart(q, line[i]!), 0);
    };
    assert.ok(
      near(
        long("afibSpeed") / long("usualSpeed"),
        A.POUCH_SPEED.afib / A.POUCH_SPEED.usual,
        0.01,
      ),
    );
    const lump = shapes(p, "clot", "lump")[0]!;
    const chamber = shapes(p, "afibRoom", "chamber");
    assert.ok(lump.every((q) => chamber.some((c) => insidePolygon(c, q))));
    const tip = middle(lump);
    assert.ok(tip[0] > middle(shapes(p, "afibRoom", "chamber").flat())[0]);
  });

  void test("a color means one thing in every view", () => {
    const MEANS: Readonly<Record<string, readonly string[]>> = {
      "#f0ad1f": [
        "signal",
        "falling",
        "arrivals",
        "passed",
        "Node",
        "burst",
        "scarred",
      ],
      "#cf3f72": [
        "afib",
        "Afib",
        "uneven",
        "quiver",
        "lost",
        "AFib",
        "spots",
        "bar1",
        "week",
        "goes",
        "lasts",
        "longer",
        "stayed",
        "ages",
        "nothing",
        "before",
        "slower",
      ],
      "#1c8f86": [
        "usual",
        "Usual",
        "even",
        "squeez",
        "push",
        "bar0",
        "goes",
        "lasts",
        "longer",
        "not",
        "after",
      ],
      "#6b35a3": ["clot"],
      "#2f73c4": ["men", "/m0/"],
      "#8a7a12": ["women", "/w0/"],
      "#a8323a": ["poured", "flow"],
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

  void test("it says what is drawn, worked out or from animals, and gives no advice", () => {
    for (const shows of ["both", "trace"] as const) {
      assert.match(written({ shows }), /[Dd]rawn for this, not recorded/);
    }
    assert.match(written({ shows: "node" }), /The times drawn are an example/);
    assert.match(written({ shows: "changes", step: 1 }), /In goats/);
    assert.match(written({ shows: "stays" }), /Three examples|Not a forecast/);
    assert.match(written({ shows: "stays" }), /Not a forecast for any one/);
    assert.match(written({ shows: "who" }), /Denmark in 2018/);
    assert.match(written({ shows: "who" }), /34 felt nothing/);
    assert.match(written({ shows: "treatment" }), /bleeding more likely/);
    assert.match(written({ shows: "treatment", step: 1 }), /It can come back/);
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /you should|\byour?\b|\bdoctor|\bpulse|aspirin|warfarin|blocker|digoxin|\bdose|\bmg\b|\bscore|commonest|\bround\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of A.AFIB_VIEWS.filter((v) => !clocked(v))) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, A.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = A.AFIB_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(A.afibAnchors(build(p)))) {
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
    /** What a word may lie over: the paper of a card, and the heart. */
    const GROUND = [
      "paper",
      "paperRim",
      "chambers",
      "ways",
      "between",
      "muscle",
      "chamber",
      "halo",
    ];
    /** Words that belong on what they lie over. */
    const ON: readonly (readonly [string, string])[] = [];
    const HEART = ["arteries", "upperChambers", "lowerChambers", "insides"];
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
        .filter(
          ({ keys }) =>
            !GROUND.includes(keys.at(-1)!) &&
            !HEART.some((k) => keys.includes(k)),
        )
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
              ON.some(([w, k]) => k === key && a.key.includes(w)) ||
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
    for (const shows of A.AFIB_VIEWS) {
      const prop = clocked(shows) ? "beats" : "step";
      const most = clocked(shows) ? A.LAST_BEAT : last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, [prop]: n }));
        assert.match(why, new RegExp(`prop "${prop}"`));
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = A.AtrialFibrillation.absent!(
        A.AtrialFibrillation.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(both|node|trace|filling|pouch|starts|changes|stays|who|treatment)"/.exec(
            how,
          )![1] as A.AfibView;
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
