/**
 * Multiple sclerosis (multiple-sclerosis.ts): one clock and the speeds
 * given say where each signal is, a cell that leaves the blood is in the
 * tissue, bars and dots are as long or as many as the numbers beside
 * them, no line in the courses starts from another's, and nothing drawn
 * reads as advice or a forecast.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/multiple-sclerosis.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "MultipleSclerosis";
type Shown = Partial<M.MsBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "signal"];
const steps = (shows: M.MsView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.MS_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.MS_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.MsBuild => ({
  shows: "signal",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawMs(build(p));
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
const wide = (p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), 0);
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

void suite("multiple sclerosis", { concurrency: false }, () => {
  void test("where a signal is follows from the clock and the speeds", () => {
    const { wrapped, slowest, fastest, bare, times } = M.SPEED;
    assert.ok(slowest < bare && bare < fastest);
    // The speed with myelin is within what "1/20 to 1/40" gives.
    assert.ok(Math.abs(slowest * times[1] - wrapped) <= 1.01);
    assert.ok(Math.abs(fastest * times[0] - wrapped) <= 1.01);
    for (const isBare of [false, true]) {
      const all = Array.from({ length: 300 }, (_, i) =>
        M.placeAt(i / 100, isBare),
      );
      assert.ok(all.every((v, i) => i === 0 || v >= all[i - 1]!));
      assert.equal(all.at(-1), M.FIBER.long);
    }
    assert.ok(near(M.placeAt(M.ARRIVES.bare, true), M.FIBER.long));
    // They are level until the myelin is missing.
    const [from] = M.FIBER.bare;
    assert.ok(near(M.placeAt(M.CLOCK[1], true), from));
    assert.ok(near(M.placeAt(M.CLOCK[1], false), from));
    assert.ok(M.placeAt(M.CLOCK[2], true) < from + 0.2);
    assert.match(written({ step: 3 }, "/wrapped/"), /after 0\.2 ms/);
    assert.equal(M.ARRIVES.wrapped.toFixed(1), "0.2");
    assert.match(written({ step: 3 }, "/slowed/"), /after about 2 ms/);
    assert.equal(Math.round(M.ARRIVES.bare), 2);
    assert.match(written({ step: 3 }, "/stopped/"), /never comes/);
    assert.match(written({ step: 0 }), /An example, worked out/);
  });

  void test("each signal's light is where the clock puts it, and each fiber has the myelin said", () => {
    const x = (p: Shown, row: string): number => {
      const [a, b] = span(shapes(p, row, "light", "dot").flat(), 0);
      return (a + b) / 2;
    };
    const [start, end] = [x({ step: 0 }, "wrapped"), x({ step: 3 }, "wrapped")];
    const to = (mm: number): number =>
      start + ((end - start) * mm) / M.FIBER.long;
    for (const p of steps("signal", 1)) {
      const ms = M.CLOCK[p.step!]!;
      assert.ok(near(x(p, "wrapped"), to(M.placeAt(ms, false)), 0.02));
      assert.ok(near(x(p, "slowed"), to(M.placeAt(ms, true)), 0.02));
      assert.ok(
        x(p, "stopped") <= to(M.FIBER.bare[0] + M.STOPS) + 0.02,
        name(p),
      );
      const coats = M.ROWS.map(
        (r) => shapes(p, r.key, "myelin", "coat").length,
      );
      const lost = M.FIBER.bare[1] - M.FIBER.bare[0];
      assert.deepEqual(coats, [
        M.FIBER.long,
        M.FIBER.long - lost,
        M.FIBER.long - lost,
      ]);
    }
    const p = { shows: "signal", step: 2 } as const;
    assert.ok(
      near(
        wide(p, "fast", "bar") / wide(p, "slow", "bar"),
        M.SPEED.wrapped / M.SPEED.fastest,
        1e-3,
      ),
    );
    assert.match(written(p, "/speeds/"), /of rats.*worked out.*1\.1 to 2\.3/);
  });

  void test("a cell that leaves the blood is in the tissue, and none is made or lost", () => {
    for (const p of steps("attack", 4)) {
      const bodies = ["tCells", "clearingCells"].flatMap((k) =>
        shapes(p, k, "body"),
      );
      assert.equal(bodies.length, M.CELLS.length, name(p));
    }
    const wall = span(shapes({ shows: "attack" }, "vessel", "wall").flat(), 1);
    const below = (step: number): number =>
      M.CELLS.filter((c) => M.cellAt(c, step)[1] < wall[0]).length;
    const crossers = M.CELLS.filter((c) => c.gap !== undefined).length;
    assert.deepEqual([0, 1, 2, 3].map(below), [
      0,
      crossers,
      crossers,
      crossers,
    ]);
    // Myelin is lost at the end, as much of it as is attacked.
    const coats = (step: number, row: string): number =>
      shapes({ shows: "attack", step }, row, "coat").length;
    for (const [i, row] of ["bareFiber", "cutFiber"].entries()) {
      assert.equal(coats(0, row) - coats(3, row), M.ATTACKED[i]!.length, row);
    }
    assert.equal(shapes({ shows: "attack" }, "cutFiber", "axon").length, 2);
    assert.equal(shapes({ shows: "attack" }, "bareFiber", "axon").length, 1);
    const end = written({ shows: "attack" });
    assert.match(end, /what sets off the attack isn't known/);
    assert.match(end, /In mice.*It isn't MS/);
  });

  void test("the risk's bars and the thousand dots are the numbers written", () => {
    const p = { shows: "cause" } as const;
    assert.ok(
      near(
        wide(p, "after", "bar") / wide(p, "without", "bar"),
        M.RISK.after / M.RISK.without,
        1e-3,
      ),
    );
    assert.match(written(p, "/after/"), new RegExp(`${M.RISK.after} times`));
    const had = shapes(p, "thousand", "had").length;
    const not = shapes(p, "thousand", "hadNot").length;
    assert.equal(had + M.PEOPLE.ms, M.PEOPLE.had);
    assert.equal(had + not + M.PEOPLE.ms, M.PEOPLE.all);
    assert.ok(M.THE_ONE < M.PEOPLE.had);
    assert.match(written(p), /more than 900 have had it about 1 gets MS/);
    assert.match(written(p, "/subtitle"), /isn't settled/);
    assert.match(written(p), /Others say that isn't shown yet/);
  });

  void test("the places come one by one, and the shares are the people counted", () => {
    for (const p of steps("places", 1)) {
      const here = drawnKeys(els(p));
      for (const [i, place] of M.PLACES.entries()) {
        assert.equal(here.has(place.key), i <= p.step!, `${name(p)} ${i}`);
      }
    }
    // Nothing is said to happen to everyone.
    assert.ok(M.PLACES.every((place) => /\bcan\b/.test(place.says)));
    assert.equal(M.COUNTED, 1385);
    const p = { shows: "places" } as const;
    const shares = M.FIRST.map((f) => {
      const share = (100 * f.people) / M.COUNTED;
      assert.ok(
        near(wide(p, f.key, "bar") + 0.03, (share / 100) * M.SHARE_LONG, 1e-3),
        f.key,
      );
      assert.match(
        written(p, `/${f.key}/`),
        new RegExp(`${Math.round(share)}%`),
      );
      return Math.round(share);
    });
    assert.equal(
      shares.reduce((a, b) => a + b),
      100,
    );
  });

  void test("signals get through once the swelling is down, and never by the cut fiber", () => {
    const front = (step: number, key: string): number =>
      span(
        shapes({ shows: "recovery", step }, key, "light", "dot").flat(),
        0,
      )[1];
    const far = front(3, "mended");
    for (const [key, does] of Object.entries(M.THROUGH)) {
      for (const [step, through] of does.entries()) {
        assert.equal(near(front(step, key), far, 1e-3), through === 1, key);
      }
    }
    const coats = (step: number, key: string) =>
      shapes({ shows: "recovery", step }, key, "coat");
    // What is put back is in shorter, thinner lengths.
    assert.equal(coats(1, "mended").length, coats(3, "leftBare").length);
    const [first, ...more] = coats(3, "mended");
    const long = (o: readonly Vec[], d: 0 | 1): number =>
      span(o, d)[1] - span(o, d)[0];
    const back = more.filter((o) => long(o, 0) < long(first!, 0) * 0.8);
    assert.ok(back.length > 3);
    assert.ok(back.every((o) => long(o, 1) < long(first!, 1)));
    assert.match(written({ shows: "recovery" }), /cut stays cut/);
    assert.match(written({ shows: "recovery" }), /How much comes back differs/);
  });

  void test("relapses rise and pass, slow worsening only climbs, and treatment means fewer relapses", () => {
    const [comes, later, slow] = M.COURSES;
    assert.ok(comes!.slow === undefined && later!.slow !== undefined);
    assert.equal(slow!.relapses.length, 0);
    for (const c of M.COURSES) {
      for (const r of c.relapses) {
        assert.ok(r.stays < r.by, "some of it passes");
      }
      const all = Array.from({ length: 31 }, (_, y) =>
        M.hardAt(y, c.relapses, c.slow),
      );
      const climbs = all.every((v, i) => i === 0 || v >= all[i - 1]!);
      assert.equal(climbs, c.relapses.length === 0, c.key);
    }
    assert.ok(M.TREATED.length < comes!.relapses.length);
    assert.ok(M.TREATED.length > 0, "fewer, and not none");
    const end = written({ shows: "courses" });
    for (const p of steps("courses", 1)) {
      assert.match(
        written(p),
        /Each line is an example, and no one's forecast/,
      );
    }
    assert.match(end, /don't undo/);
    assert.match(end, /None fully prevents or reverses slow worsening/);
    assert.match(
      written({ shows: "courses", step: 2 }),
      /can't tell how it will go for anyone/,
    );
  });

  void test("nothing drawn is advice, a promise or a forecast", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\baim\b|optimal|\bcured?\b|healthier|\bsafe|recipe|benefit/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.MS_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.MS_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.msAnchors(build(p)))) {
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
    /** Words written on a shape, on purpose. */
    const ON =
      /\/(number|listed|share|inBlood|inTissue)$|\/(leftBare|cut|mended)\/note\/said$|\/swellingSaid\/says$/;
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
          outlines(m).map((points) => ({ key: m.key, points: [...points] })),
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
        for (const { key, points } of loose) {
          if (
            ON.test(a.key) &&
            /\/(badges|bar|blood|ground|cloud|lead)$/.test(key)
          ) {
            continue;
          }
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(course|line|axis|trail|person\/body)$/.test(key) &&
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
    for (const shows of M.MS_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.MultipleSclerosis.absent!(
        M.MultipleSclerosis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(signal|attack|cause|places|recovery|courses)"/.exec(
          how,
        )![1] as M.MsView;
        const n = /^[^,]*(?:, the default,)? (?:at|from) step (\d)/.exec(
          how,
        )?.[1];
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
