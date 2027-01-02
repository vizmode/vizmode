/**
 * Why the ground moves (plates.ts): the waves through the Earth keep the
 * times they are known to take and stop where the core is liquid; the map
 * is its data; one number, the years, moves the cut; a fault bends, slips
 * and is straight again, and nothing wide jolts; squares, arrows, curves
 * and the joined coasts are measured against their numbers; and what to
 * do when the ground shakes is all there at every step.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as M from "../src/plates.ts";
import { RADII, rayAt, rayOf, speedAt } from "../src/plates-waves.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Plates";
type Shown = Partial<M.PlatesBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "plates"];
const steps = (shows: M.PlateView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.PLATE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.PLATE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.PlatesBuild => ({
  shows: "plates",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawPlates(build(p));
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
    .join(" ")
    .replace(/\s+/g, " ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);
const DEG = Math.PI / 180;

void suite("plates, earthquakes and volcanoes", { concurrency: false }, () => {
  void test("the waves take the times they are known to, and S waves stop at the liquid core", () => {
    // Straight through, a P wave takes about 20 minutes.
    const through = rayOf("p", 0).at.at(-1)!;
    assert.ok(near(through[0], Math.PI, 1e-6) && near(through[2], 20.2, 0.2));
    // About 90 degrees away P arrives after about 13 minutes, S after 24.
    const arriving = (kind: "p" | "s", degrees: number): number => {
      const all = Array.from({ length: 200 }, (_, i) =>
        rayOf(kind, 14 + i / 10),
      )
        .filter(
          (r) =>
            r.arrives &&
            Math.min(...r.at.map((q) => q[1])) > RADII.outer / RADII.earth,
        )
        .map((r) => r.at.at(-1)!)
        .sort(
          (a, b) =>
            Math.abs(a[0] / DEG - degrees) - Math.abs(b[0] / DEG - degrees),
        );
      assert.ok(Math.abs(all[0]![0] / DEG - degrees) < 2, `${kind} ${degrees}`);
      return all[0]![2];
    };
    assert.ok(near(arriving("p", 90), 13.0, 0.4));
    assert.ok(near(arriving("s", 90), 23.9, 0.6));
    // Nothing carries S in the outer core; P slows down there.
    for (const r of [1300, 2000, 3000, 3470]) {
      assert.equal(speedAt(r, "s"), 0);
    }
    assert.ok(speedAt(3470, "p") < speedAt(3490, "p") - 4);
    assert.ok(speedAt(4000, "s") > 6 && speedAt(600, "s") > 3);
    for (let d = 0; d <= 40; d += 1) {
      const r = rayOf("s", d);
      const end = r.at.at(-1)!;
      if (r.arrives) {
        // No S wave comes straight up beyond the edge of the shadow.
        assert.ok(end[0] / DEG < 104, `${d}`);
      } else {
        assert.ok(near(end[1], RADII.outer / RADII.earth, 1e-6), `${d}`);
      }
      // A ray goes on and on, and never back in time.
      for (let i = 1; i < r.at.length; i++) {
        assert.ok(
          r.at[i]![2] >= r.at[i - 1]![2] && r.at[i]![0] >= r.at[i - 1]![0],
        );
      }
      assert.deepEqual(rayAt(r, 999), [end[0], end[1]]);
    }
  });

  void test("the cut through the Earth is to scale, and its waves are drawn where the model has them", () => {
    const p = { shows: "inside", step: 2 } as const;
    const across = (key: string): number => size(0, p, key) / 2;
    assert.ok(
      near(across("outerDisc") / across("mantleDisc"), 3480 / 6371, 1e-3),
    );
    assert.ok(
      near(across("innerDisc") / across("mantleDisc"), 1221.5 / 6371, 1e-3),
    );
    const away = (q: Vec): number =>
      Math.hypot(q[0] - M.CUT.at[0], q[1] - M.CUT.at[1]) / M.CUT.r;
    for (const step of [1, 1.5, 2]) {
      for (const q of shapes({ shows: "inside", step }, "sWays").flat()) {
        assert.ok(away(q) > RADII.outer / RADII.earth - 0.01, `${step}`);
      }
    }
    assert.ok(
      shapes(p, "pWays")
        .flat()
        .some((q) => away(q) < 0.1),
    );
    assert.ok(has(p, "noS") && !has({ ...p, step: 1 }, "noS"));
    assert.match(M.INSIDE_SAID[3], /solid, not a sea of magma/);
    const all = STATES.map((q) => written(q)).join(" ");
    assert.doesNotMatch(all, /float/i);
  });

  void test("the map's arrows are as long as the speeds, which are about a fingernail's", () => {
    const p = { shows: "plates", step: 1 } as const;
    for (const { key, cm, name: place } of M.SPEEDS) {
      const line = shapes(p, key, "goes")[0]!;
      const [a, b] = [line[0]!, line.at(-1)!];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      assert.ok(near(long, cm * M.PER_CM, 1e-3), key);
      assert.equal(written(p, `/${key}/`), `${place} ${cm}`);
    }
    assert.ok(Math.abs(M.AVERAGE.border - M.AVERAGE.nail) < 0.5);
    assert.ok(near((3.47 * 12) / 10, M.AVERAGE.nail, 0.05));
    // Each place is on a border of its own kind.
    for (const { key, lon, lat, kind } of M.SPEEDS) {
      const [x, y] = M.mapAt(lon, lat);
      const close = Math.min(
        ...shapes(p, "plateBorders", kind).flatMap((l) =>
          l.slice(1).map((q, i): number => {
            const o = l[i]!;
            const d = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1;
            const u = Math.max(
              0,
              Math.min(
                1,
                ((x - o[0]) * (q[0] - o[0]) + (y - o[1]) * (q[1] - o[1])) /
                  (d * d),
              ),
            );
            return Math.hypot(
              o[0] + (q[0] - o[0]) * u - x,
              o[1] + (q[1] - o[1]) * u - y,
            );
          }),
        ),
      );
      assert.ok(close < 0.12, `${key} is ${close} from a border`);
    }
  });

  void test("most strong earthquakes lie along the borders", () => {
    const p = { shows: "plates", step: 2 } as const;
    const lines = shapes(p, "plateBorders").filter((l) => l.length > 1);
    const dots = shapes(p, "began").map((o): Vec => {
      const [a, b] = [span(o, 0), span(o, 1)];
      return [(a[0] + a[1]) / 2, (b[0] + b[1]) / 2];
    });
    assert.equal(dots.length, 680);
    const points = lines.flat();
    // Within about 5 degrees, where a plate that sinks still breaks.
    const close = dots.filter((d) =>
      points.some((q) => Math.hypot(q[0] - d[0], q[1] - d[1]) < 0.21),
    );
    assert.ok(close.length / dots.length > 0.85, `${close.length}`);
  });

  void test("one number, the years, moves the whole cut, at the speeds given", () => {
    const at = (step: number): Shown => ({ shows: "moves", step });
    const x = (step: number, key: string): number =>
      span(shapes(at(step), key).flat(), 0)[0];
    for (const step of [0.5, 1, 2]) {
      const years = M.millionsAt(step);
      for (const [key, cm] of [
        ["nazcaPin", 6.4],
        ["africaPin", 3.4],
        ["atlanticPin", 0],
      ] as const) {
        assert.ok(near(x(step, key) - x(0, key), M.goes(cm, years), 1e-6), key);
      }
      // A ridge stays in the middle of what it makes.
      assert.ok(
        near(M.atlanticAt(years) - M.atlanticAt(0), M.goes(3.4, years) / 2),
      );
    }
    // 10 centimeters a year for a million years are 100 km, of about 1,030 to a unit.
    assert.ok(near(M.goes(10, 1), 100 / 1010, 0.003));
    assert.ok(near(3.4 * 10 * 10, 340) && near(6.4 * 10 * 10, 640));
    assert.match(M.MOVES_SAID[2], /340 km wider.*640 km/);
    // The floor is as old on both sides of a ridge, piece by piece.
    const pieces = (step: number): [number, number][] =>
      shapes(at(step), "evenFloor").map((o) => span(o, 0));
    const mid = M.atlanticAt(0);
    const [left, right] = [
      pieces(0).filter(([, b]) => b <= mid + 1e-6 && b > mid - 1.5),
      pieces(0).filter(([a]) => a >= mid - 1e-6 && a < mid + 1.5),
    ];
    assert.ok(left.length > 3);
    for (const [a, b] of left) {
      assert.ok(
        right.some(
          ([c, d]) =>
            near(c - mid, mid - b, 1e-3) && near(d - mid, mid - a, 1e-3),
        ),
      );
    }
  });

  void test("the fault sticks and bends, slips once, and the rock is straight again", () => {
    const far = 3.5;
    const [stuck, bent, slipped, after] = [0, 1, 2, 3].map(M.strainAt);
    assert.equal(M.shiftAt(far, stuck!), 0);
    // Bent: nothing moves at the fault, and the plates have far from it.
    assert.ok(Math.abs(M.shiftAt(0.001, bent!)) < 0.01);
    assert.ok(M.shiftAt(far, bent!) > 0.42 * M.SLIP);
    assert.ok(near(M.shiftAt(far, bent!), -M.shiftAt(-far, bent!)));
    // Slipped: each side is straight, and a whole slip apart.
    for (const state of [slipped!, after!]) {
      for (const d of [0.001, 1, far]) {
        assert.ok(near(M.shiftAt(d, state), M.SLIP / 2), `${d}`);
        assert.ok(near(M.shiftAt(-d, state), -M.SLIP / 2), `${d}`);
      }
    }
    // Far from the fault hardly anything moves in the slip, and nowhere
    // does anything jump: a hundredth of a step moves it 3% of a slip at most.
    assert.ok(
      Math.abs(M.shiftAt(far, slipped!) - M.shiftAt(far, bent!)) <
        0.08 * M.SLIP,
    );
    let most = 0;
    for (let i = 0; i < 300; i++) {
      for (const d of [0.001, 0.3, 1, far]) {
        const [a, b] = [i, i + 1].map((k) => M.shiftAt(d, M.strainAt(k / 100)));
        most = Math.max(most, Math.abs(b! - a!));
      }
    }
    assert.ok(most < 0.03 * M.SLIP, `${most}`);
    // The waves begin with the slip, and P runs ahead of S.
    assert.equal(M.wavesAt(1.7).p, 0);
    assert.ok(M.wavesAt(3).p > 1.6 * M.wavesAt(3).s);
    for (const p of steps("quake", 1)) {
      assert.match(written(p, "/noDay/"), /No\. Nobody has ever predicted/);
      assert.equal(written(p, "/doNow"), M.COVER);
    }
  });

  void test("the squares' areas are the energies, about 32 times a step", () => {
    const p = { shows: "magnitude" } as const;
    const area = (key: string): number =>
      size(0, p, key, "square") * size(1, p, key, "square");
    assert.ok(near(area("asSix") / area("asFive"), M.STEP.energy, 0.5));
    assert.ok(near(area("asSeven") / area("asFive"), 1000, 2));
    assert.match(written(p, "/howMany/"), /1,760.*130.*14.*about 1/);
    assert.ok(near(17560 / 10, 1760, 5) && near(1333 / 10, 130, 5));
    assert.ok(near(696 / 50, 14, 0.5) && near(40 / 50, 1, 0.25));
  });

  void test("a long wave is as fast as its depth says, and higher and shorter as it gets shallow", () => {
    assert.ok(near(M.tsunamiSpeed(4600), 765, 3));
    assert.match(written({ shows: "tsunami" }, "/deepRate/"), /760 km an hour/);
    assert.match(
      written({ shows: "tsunami" }, "/shelfRate/"),
      /140 km an hour/,
    );
    const [a, b, c] = [0, 1, 2].map(M.waveOf);
    assert.ok(c!.high > 2 * b!.high && near(a!.high, b!.high));
    assert.ok(c!.long < b!.long / 2);
    for (const p of steps("tsunami", 1)) {
      assert.equal(written(p, "/higher"), M.HIGHER);
      assert.equal(written(p, "/signs"), M.SIGNS);
    }
  });

  void test("three different things make rock melt", () => {
    const P = (km: number): number => km / 31;
    const { ridge, sinking, hotSpot } = M.REASONS;
    const melts = ([deg, km]: readonly [number, number], water = 0): boolean =>
      deg >= M.meltsAt(P(km)) - (water === 0 ? 0 : M.waterLowers(water));
    // Each begins solid and ends melting.
    assert.ok(!melts(ridge.from) && melts(ridge.to));
    assert.ok(!melts(sinking.from) && melts(sinking.to, sinking.water));
    assert.ok(!melts(hotSpot.from) && melts(hotSpot.to));
    // A ridge: no hotter, only nearer the top. A sinking plate: as hot and
    // as deep, and wet. A hot spot: hotter, and melting where a ridge isn't.
    assert.ok(ridge.to[0] <= ridge.from[0] && ridge.to[1] < ridge.from[1]);
    assert.deepEqual(sinking.from, sinking.to);
    assert.ok(!melts(sinking.to) && sinking.water > 0);
    assert.ok(hotSpot.from[0] >= ridge.from[0] + 200);
    const depth = (w: {
      from: readonly [number, number];
      to: readonly [number, number];
    }): number => {
      for (let k = 0; k <= 1; k += 0.001) {
        const km = w.from[1] + (w.to[1] - w.from[1]) * k;
        if (melts([w.from[0] + (w.to[0] - w.from[0]) * k, km])) {
          return km;
        }
      }
      return 0;
    };
    assert.ok(depth(hotSpot) > depth(ridge) + 30);
    for (const view of ["atRidge", "overSinking", "atHotSpot"]) {
      assert.ok(
        shapes({ shows: "volcano" }, view, "melted").length === 1,
        view,
      );
    }
    assert.ok(has({ shows: "volcano", step: 0.5 }, "overSinking"));
  });

  void test("South America, turned as worked out in 1965, fits Africa", () => {
    const gap = (step: number): number => {
      const p = { shows: "found", step } as const;
      const africa = shapes(p, "africaShape").flat();
      const east = shapes(p, "americaShape").flat();
      // From the bulge of Brazil to the nearest of Africa.
      const [, right] = span(east, 0);
      const tip = east.find((q) => near(q[0], right))!;
      return Math.min(
        ...africa.map((q) => Math.hypot(q[0] - tip[0], q[1] - tip[1])),
      );
    };
    assert.ok(gap(0) > 1 && gap(1) < 0.2, `${gap(0)} ${gap(1)}`);
    // The turn keeps the sphere's own distances.
    const [a, b] = [M.turnedBack([-35, -8], 1), M.turnedBack([-58, -34], 1)];
    const along = (p: Vec, q: Vec): number => {
      const [f, g] = [p[1] * DEG, q[1] * DEG];
      return Math.acos(
        Math.sin(f) * Math.sin(g) +
          Math.cos(f) * Math.cos(g) * Math.cos((p[0] - q[0]) * DEG),
      );
    };
    assert.ok(near(along(a, b), along([-35, -8], [-58, -34]), 1e-9));
    // The stripes are the same on both sides of the ridge.
    const p = { shows: "found" } as const;
    const mid = span(shapes(p, "ridgeLine").flat(), 0)[0];
    const ends = shapes(p, "darkStripes")
      .flatMap((o) => span(o, 0))
      .map((x) => (x - mid).toFixed(3));
    for (const x of ends) {
      assert.ok(ends.includes((-Number(x)).toFixed(3)), x);
    }
  });

  void test("what to do is whole at every step, with drop first, and nothing is frightening", () => {
    const whole = texts(els({ shows: "act" })).map(([k, s]) => `${k} ${s}`);
    for (const p of steps("act", 4)) {
      assert.deepEqual(
        texts(els(p)).map(([k, s]) => `${k} ${s}`),
        whole,
      );
      for (const m of marks(p)) {
        if (/says|name|first|left|right|bySea/.test(m.key)) {
          assert.ok(m.opacity === undefined || m.opacity === 1, m.key);
        }
      }
    }
    assert.deepEqual(
      M.CARDS.map((c) => c.name),
      ["1  Drop", "2  Cover", "3  Hold on"],
    );
    const all = written({ shows: "act" });
    assert.match(all, /Drop, cover, and hold on\. Don't run outside/);
    assert.match(
      all,
      /In bed.*In a car.*Outside.*In a wheelchair.*more shaking can follow/,
    );
    assert.ok(all.includes(M.HIGHER));
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\bdie[sd]?\b|\bdeaths?\b|\bdead\b|kill|victim|destroy|collapse|disaster|terrible|deadly/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.PLATE_VIEWS.filter((v) => v !== "act")) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.PLATES_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.platesAnchors(build(p)))) {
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

  void test("no word touches another, or a line it isn't written on, at any whole step", () => {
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
        // What words are written on: the map, the rock, a chart, a card.
        .filter(
          (m) =>
            !/\/(ocean|landShape|warm|solidRock|someMelt|africaShape|americaShape|bar|paper|paperRim)$/.test(
              m.key,
            ),
        )
        .flatMap((m) =>
          outlines(m).map((o) => ({ key: m.key, points: [...o] })),
        );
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
        for (const { key, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              !points.some((q, k) =>
                [0, 0.25, 0.5, 0.75].some((u) => {
                  const o = points[k + 1] ?? q;
                  const [s, t] = [
                    q[0] + (o[0] - q[0]) * u,
                    q[1] + (o[1] - q[1]) * u,
                  ];
                  return s > a.x[0] && s < a.x[1] && t > a.y[0] && t < a.y[1];
                }),
              ),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.PLATE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Plates.absent!(M.Plates.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.PLATE_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
