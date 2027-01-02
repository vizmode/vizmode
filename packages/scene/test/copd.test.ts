/**
 * COPD (copd.ts), read back from the drawing: the wall the air sacs have
 * left is the surface told, and as much as was measured; both chests'
 * lungs, columns and words come to one count of liters, and only with
 * COPD does the small airway shut on the way out; who stops smoking loses
 * no more than is usual, and gets nothing back; every bar is a study's
 * own number, with who was in it; gain and harm are at one size; the most
 * urgent help comes first, in every view; and only one view says how long
 * people live.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as C from "../src/copd.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "Copd";
type Shown = Partial<C.CopdBuild>;
const steps = (shows: C.CopdView, each: number): Shown[] =>
  Array.from({ length: C.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = C.COPD_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  C.drawCopd({ shows: "sacs", step: 0, ...p });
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

void suite("COPD", { concurrency: false }, () => {
  const views = (each: number): Shown[] =>
    C.COPD_VIEWS.flatMap((v) => steps(v, each));
  const area = (o: readonly Vec[]): number =>
    Math.abs(
      o.reduce((n, [x, y], i) => {
        const [u, v] = o[(i + 1) % o.length]!;
        return n + (x * v - u * y) / 2;
      }, 0),
    );

  void test("the wall the sacs have left is the surface told, and as much as was measured", () => {
    const length = (step: number): number =>
      C.wallsOf(C.patchAt(step)).reduce(
        (n, [a, b]) => n + Math.hypot(a[0] - b[0], a[1] - b[1]),
        0,
      );
    const whole = length(0);
    let last = Infinity;
    for (const p of steps("sacs", 8)) {
      const now = C.patchAt(p.step!);
      assert.ok(near(length(p.step!) / whole, now.wall, 1e-6), name(p));
      assert.ok(now.wall <= last, name(p));
      last = now.wall;
      assert.equal(
        exactly(p, "copdWallN"),
        `${Math.round(100 * now.wall)} of 100`,
      );
      assert.ok(
        near(barOf(p, "copdWall") / barOf(p, "healthyWall"), now.wall, 1e-3),
      );
      const open = C.openOf(now);
      assert.ok(near(barOf(p, "copdWay") / barOf(p, "healthyWay"), open, 1e-3));
      // The airway narrows before the walls go, as it was found to.
      assert.ok(now.wall === 1 || now.narrowed === 1, name(p));
    }
    assert.ok(near(C.patchAt(2).wall, C.LEFT[1].n / 100));
    const p = { shows: "sacs", step: 2 } as const;
    for (const r of C.LEFT) {
      const share = barOf(p, r.key) / barOf(p, `${r.key}Whole`);
      assert.ok(near(share, r.n / 100, 1e-3), r.key);
    }
    assert.match(written(p), /34 people who had lung surgery \(Koo 2018\)/);
  });

  void test("the lungs, the column and the words are one count of liters, at one scale for both", () => {
    const lungs = (p: Shown, who: string): number =>
      shapes(p, `${who}Chest`, "lungs").reduce((n, o) => n + area(o), 0);
    const first = { shows: "breath", step: 0 } as const;
    const perLiter = lungs(first, "healthy") / C.LITERS.healthy.rest;
    const perTall =
      long(shapes(first, "healthyLiters", "inNow").flat(), 1) /
      C.LITERS.healthy.rest;
    for (const p of steps("breath", 8)) {
      for (const who of ["healthy", "copd"] as const) {
        const b = C.breathAt(who, p.step!);
        assert.ok(
          near(lungs(p, who) / b.now, perLiter, 2e-3 * perLiter),
          `${name(p)} ${who}`,
        );
        const tall = long(shapes(p, `${who}Liters`, "inNow").flat(), 1);
        assert.ok(near(tall / b.now, perTall, 1e-3), `${name(p)} ${who}`);
        assert.equal(
          exactly(p, `${who}Liters/nowN`),
          `${b.now.toFixed(1)} now`,
        );
        assert.match(
          exactly(p, `${who}Liters/extraN`),
          new RegExp(`: ${b.extra.toFixed(1)} liters`),
        );
        assert.ok(b.now < C.LITERS[who].full, `${name(p)}: past full`);
      }
    }
  });

  void test("only with COPD do the small airways shut on the way out, and more stays in when hurrying", () => {
    for (const out of [0, 2, 4]) {
      assert.ok(C.breathAt("copd", out).open < 0.1);
      assert.ok(C.breathAt("healthy", out).open > 0.8);
    }
    for (const into of [1, 3]) {
      assert.ok(C.breathAt("copd", into).open > 0.5);
    }
    const more = (who: C.Who): number =>
      C.breathAt(who, 4).now - C.breathAt(who, 2).now;
    assert.ok(near(more("copd"), 0.37));
    assert.ok(near(more("healthy"), 0.06));
    // The averages of 30 people, over how much more that is than expected.
    assert.ok(near(4.5 / 1.37, C.LITERS.healthy.rest, 0.05));
    assert.ok(near(7.2 / 1.19, C.LITERS.healthy.full, 0.06));
    const said = written({ shows: "breath", step: 4 });
    assert.match(said, /averages of 30 people.*Niérat 2017/);
    assert.match(said, /105 people with COPD.*21 without/);
    assert.match(said, /a barrel chest/);
  });

  void test("the people are counted as they were, and no one is blamed", () => {
    for (const [p, key, n] of [
      [{ shows: "who", step: 0 }, "neverSmoked", C.NEVER],
      [{ shows: "who", step: 1 }, "getIt", C.OF_SMOKERS],
      [{ shows: "found", step: 0 }, "unaware", C.MISSED],
    ] as const) {
      assert.equal(shapes(p, key).length, n, key);
    }
    const said = written({ shows: "who", step: 0 });
    assert.match(said, /14 countries \(Lamprecht 2011\).*25 to 45/);
    assert.match(said, /not a punishment/);
    for (const cause of [/Tobacco/, /cooking/, /Dust/, /Polluted/, /Alpha-1/]) {
      assert.match(said, cause);
    }
    for (const p of views(1)) {
      assert.doesNotMatch(
        written(p),
        /\b(fault|blame|guilt|self-inflicted|smokers who)\b/i,
        name(p),
      );
    }
  });

  void test("who stops gets nothing back, and from then on loses what is usual", () => {
    for (const stop of C.STOPS) {
      const at = C.sketchAt(stop, stop);
      for (let age = stop + 1; age <= 75; age++) {
        assert.ok(C.sketchAt(age, stop) < at, `${stop}: it comes back`);
        assert.ok(C.sketchAt(age, stop) > C.sketchAt(age, 99));
        const fell = C.sketchAt(age - 1, stop) - C.sketchAt(age, stop);
        const usual = C.sketchAt(age - 1, 25) - C.sketchAt(age, 25);
        assert.ok(near(fell, usual, 1e-9), `${stop} at ${age}`);
      }
    }
    const p = { shows: "quitting", step: 2 } as const;
    assert.match(written(p), /its shape, and not its numbers/);
    const drop = (key: string): number => {
      const [a, b] = span(
        marks(p)
          .filter((m) => m.key.endsWith(`/trial/${key}`))
          .flatMap((m) => outlines(m).flat()),
        1,
      );
      return b - a;
    };
    assert.ok(
      near(
        drop("smokingLine") / drop("quitLine"),
        C.FALLS.smoking / C.FALLS.quit,
        0.02,
      ),
    );
    for (const r of C.LOW) {
      const share = barOf(p, r.key) / barOf(p, `${r.key}Whole`);
      assert.ok(near(share, r.n / 100, 1e-3), r.key);
    }
  });

  void test("each gain and each harm is at one size, and what wasn't counted has no bar", () => {
    const [gains, harms, better, oxygen] = steps("helps", 1);
    assert.equal(shapes(gains!, "harms").length, 0);
    const one = per(harms!, C.HELPS[0].gain, "gains", C.HELPS[0].key);
    for (const h of C.HELPS) {
      assert.ok(near(per(harms!, h.gain, "gains", h.key), one, 1e-3), h.key);
      const b = shapes(harms!, "harms", `${h.key}More`);
      assert.equal(b.length === 0, h.harm === undefined, h.key);
      if (h.harm !== undefined && h.harm > 0) {
        assert.ok(near(long(b.flat(), 0) / h.harm, one, 1e-3), h.key);
      }
      assert.match(exactly(harms!, `${h.key}What`), /\d{4}\)$/);
    }
    assert.equal(C.HELPS[0].gain, C.LOW[1].n - C.LOW[0].n);
    const point = per(better!, C.DAILY[0].n, C.DAILY[0].key);
    assert.ok(near(per(better!, C.DAILY[1].n, C.DAILY[1].key), point, 1e-3));
    const mark = span(shapes(better!, "matters").flat(), 0);
    const from = span(shapes(better!, C.DAILY[0].key).flat(), 0)[0];
    assert.ok(
      near((mark[0] + mark[1]) / 2 - from, C.MATTERS * point, 0.01),
      "the least that matters is out of place",
    );
    const said = written(oxygen!);
    assert.match(said, /203 and.*87 people.*very ill/);
    assert.match(said, /738 people it made no difference/);
    assert.ok(near(per(oxygen!, 23, "trips"), per(oxygen!, 6, "burns"), 1e-3));
    for (const p of steps("helps", 1)) {
      assert.match(written(p), /not anyone's own odds/);
      assert.doesNotMatch(written(p), /\b(mg|mcg|milligrams?|dose|puffs?)\b/i);
    }
  });

  void test("flare-ups and the two ways to it are the studies' own", () => {
    for (const [p, rows] of [
      [{ shows: "flare", step: 0 }, C.BACK],
      [{ shows: "goes", step: 0 }, C.OFTEN],
    ] as const) {
      for (const r of rows) {
        const share = barOf(p, r.key) / barOf(p, `${r.key}Whole`);
        assert.ok(near(share, r.n / 100, 1e-3), r.key);
      }
    }
    const p = { shows: "goes", step: 1 } as const;
    const falls = C.PATHS.map((w) =>
      long(shapes(p, "twoWays", w.key).flat(), 1),
    );
    assert.ok(near(falls[0]! / falls[1]!, 53 / 27, 0.1));
    assert.match(written(p), /can't be cured|can't be undone/);
  });

  void test("the most urgent help comes first, whole at every step, and in every view", () => {
    for (const p of steps("help", 2)) {
      const said = written(p);
      const at = [
        /Gasping, choking, or too short of breath to get words out/,
        /on brown or black skin, look at the palms/,
        /Suddenly confused/,
        /tight or heavy chest/,
        /More short of breath than usual/,
        /A fever, or mucus/,
        /Out of breath doing things that used to be easy/,
      ].map((r) => said.search(r));
      assert.ok(!at.includes(-1), at.join());
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
      for (const [key, , seen] of texts(els(p))) {
        assert.equal(seen, 1, `${name(p)} ${key}`);
      }
    }
    for (const p of views(4)) {
      const [now] = texts(els(p)).filter(([k]) => k.endsWith("/goNow"));
      assert.match(
        now![1],
        /^Can't get words out, lips blue or gray, suddenly confused, or chest pain\? Call the emergency number now/,
      );
      assert.equal(now![2], 1, name(p));
    }
  });

  void test("how long people live is in one view, and no other leads to it", () => {
    const p = { shows: "years", step: 0 } as const;
    const one = per(p, C.YEARS[2].severe, "nowSevere");
    for (const y of C.YEARS) {
      assert.ok(near(per(p, y.moderate, `${y.key}Moderate`), one, 1e-3));
      assert.ok(near(per(p, y.severe, `${y.key}Severe`), one, 1e-3));
    }
    assert.match(written(p), /Only for someone who asks/);
    assert.match(written(p), /can't say how long any one person has/);
    for (const q of views(1).filter((v) => v.shows !== "years")) {
      assert.doesNotMatch(
        written(q),
        /life expectancy|years (?:fewer|to live|left)|\bdie[sd]?\b|\bdeaths?\b/i,
        name(q),
      );
    }
  });

  void test("no words touch, none leaves its card, and nothing runs past the edge", () => {
    for (const p of [...steps("sacs", 4), ...steps("breath", 8)]) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
    }
    for (const p of STATES) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      for (const [i, a] of words.entries()) {
        for (const b of words.slice(i + 1)) {
          assert.ok(
            a.x[1] + 0.1 < b.x[0] ||
              b.x[1] + 0.1 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        const card = /\/(rightAway|sameDay|doctor)\//.exec(a.key)?.[1];
        if (card !== undefined) {
          const on = shapes(p, card, "paper").flat();
          assert.ok(
            a.x[1] < span(on, 0)[1] - 0.05 && a.y[0] > span(on, 1)[0] + 0.04,
            `${name(p)}: ${a.key} leaves its card`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of C.COPD_VIEWS) {
      for (const n of [-0.1, C.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${C.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = C.Copd.absent!(C.Copd.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as C.CopdView;
        const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
        assert.ok(
          drawnKeys(els({ shows, step: n })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
