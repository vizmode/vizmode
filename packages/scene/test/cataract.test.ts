/**
 * A cataract (cataract.ts, cataract-sight.ts), read back from the drawing:
 * how clouded the lens looks, how many rays miss their point and how hazy
 * the picture seen is are one number at every moment. Counts and bars are
 * the numbers given, and nothing drawn reads as advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as S from "../src/cataract-sight.ts";
import * as M from "../src/cataract.ts";
import { parseColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import type { RGB } from "../src/spread-light.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Cataract";
type Shown = Partial<M.CataractBuild>;
const steps = (shows: M.CataractView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.CATARACT_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.CATARACT_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.CataractBuild => ({
  shows: "light",
  step: 0,
  ...p,
});
const els = (p: Shown): Element[] => M.drawCataract(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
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
const wide = (ps: readonly Vec[]): number => {
  const [a, b] = span(ps, 0);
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
const LIGHT = steps("light", 8);
const cloudOf = (p: Shown): number => M.cloudAt(p.step!);
const total = (c: RGB): number => c[0] + c[1] + c[2];

void suite("a cataract", { concurrency: false }, () => {
  void test("the lens, the rays and the picture are clouded by one number, at every moment", () => {
    let [paler, haze] = [Infinity, Infinity];
    const seen: number[] = [];
    for (const p of LIGHT) {
      const cloud = cloudOf(p);
      // The lens is drawn in its color, further from clear the more it clouds.
      const lens = of(p, "lens", "body")[0]!.fill!;
      assert.deepEqual(lens, parseColor(M.lensColor(cloud)), name(p));
      // Of ten rays as many are off their way as the share it scatters.
      const off = M.raysAt(cloud).reduce((sum, r) => sum + r.off, 0);
      assert.ok(near(off / M.RAYS, S.scattered(cloud), 1e-9), name(p));
      // Those drawn straight end at the point, and the others don't.
      const drawn = (key: string): Vec[] =>
        shapes(p, "rays", key).map((l) => l.at(-1)!);
      const [straight, strays] = [drawn("straight"), drawn("scattered")];
      assert.equal(straight.length + strays.length, M.RAYS, name(p));
      assert.equal(straight.length, M.meeting(cloud), name(p));
      const point = M.onEye(M.POINT);
      for (const e of straight) {
        assert.ok(Math.hypot(e[0] - point[0], e[1] - point[1]) < 0.06, name(p));
      }
      assert.match(
        written(p, "/count"),
        new RegExp(`^${straight.length} of ${M.RAYS} rays meet`),
      );
      // The house against the sky, as far apart as their light is.
      const at = S.seenAt(cloud, false);
      const apart = Math.abs(total(at([-37, 9])) - total(at([-37, 30])));
      const roof = at([-30, 17]);
      const strong = roof[0] / total(roof);
      if (cloud > 0) {
        assert.ok(apart < haze, `${name(p)}: hazier`);
        assert.ok(strong < paler, `${name(p)}: the red roof is paler`);
        haze = apart;
        paler = strong;
      }
      seen.push(straight.length);
    }
    assert.equal(seen[0], M.RAYS);
    assert.equal(seen.at(-1), Math.round(M.RAYS * (1 - S.MOST)));
    assert.ok(seen.every((n, i) => i === 0 || n <= seen[i - 1]!));
  });

  void test("the picture that is drawn is the one worked out", () => {
    for (const step of [1, 2, 3]) {
      const p = { shows: "light", step } as const;
      const rows = of(p, "seen", "cells");
      const at = S.seenAt(M.cloudAt(step), false);
      for (const j of [10, 40, 75]) {
        const { stops } = rows[j]!.fillGradient!;
        const v = S.HIGH - ((j + 0.5) * 2 * S.HIGH) / rows.length;
        const mid = stops[(stops.length - 1) / 2]!;
        const c = at([0, v]).map((x) => S.shown(x));
        c.forEach((x, k) =>
          assert.ok(Math.abs(x - mid.color[k]!) < 0.01, `${step}: row ${j}`),
        );
      }
    }
  });

  void test("every scattered ray lands on the back of the eye", () => {
    const jelly = shapes({ step: 3 }, "vitreous", "body")[0]!;
    for (const e of shapes({ step: 3 }, "rays", "scattered").map((l) =>
      l.at(-1)!,
    )) {
      const d = Math.min(
        ...jelly.map((a, i) => {
          const b = jelly[(i + 1) % jelly.length]!;
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
          const u = Math.max(
            0,
            Math.min(
              1,
              ((e[0] - a[0]) * dx + (e[1] - a[1]) * dy) /
                (dx * dx + dy * dy || 1),
            ),
          );
          return Math.hypot(e[0] - a[0] - u * dx, e[1] - a[1] - u * dy);
        }),
      );
      assert.ok(d < 0.01, `${d}`);
      assert.ok(e[0] > M.onEye([500, 0])[0], "the back half");
    }
  });

  void test("by night a clouded lens puts glare and a ring round a lamp, and a clear one doesn't", () => {
    const [x, y] = S.LAMPS[2]!.at;
    const round = (cloud: number, r: number): number =>
      total(S.seenAt(cloud, true)([x - r, y]));
    assert.ok(round(M.SEES, 4) > 3 * round(0, 4));
    assert.ok(round(M.SEES, 8.5) > round(M.SEES, 6.4), "a ring");
    assert.ok(round(M.SEES, 8.5) > round(M.SEES, 11));
    for (const r of [4, 6, 8.5, 12]) {
      assert.ok(round(0.6, r) > round(0.3, r));
      assert.ok(round(0.3, r) > round(0, r));
    }
  });

  void test("the clear view stays as it is, and the other starts the same", () => {
    const fills = (p: Shown, key: string): string =>
      JSON.stringify(of(p, key).map((m) => m.fill));
    const first = { shows: "sees", step: 0 } as const;
    assert.equal(fills(first, "clearView"), fills(first, "cloudedView"));
    assert.equal(
      fills(first, "clearView"),
      fills({ shows: "sees", step: 1 }, "clearView"),
    );
    assert.equal(
      of({ shows: "sees", step: 2 }, "clearView", "cells").length,
      0,
    );
    assert.ok(
      of({ shows: "sees", step: 1 }, "cloudedView", "cells").length > 50,
    );
  });

  void test("the first cells are still there in old age, at their size, under the newer ones", () => {
    const p = { shows: "why", step: 0 } as const;
    const size = (within: string, n: number): number =>
      wide(shapes(p, within, `layer${n}`)[0]!);
    for (let n = 1; n <= M.LAYERS.young; n++) {
      assert.ok(near(size("layers", n), size("firstLayers", n), 1e-6));
    }
    for (let n = 2; n <= M.LAYERS.old; n++) {
      assert.ok(size("layers", n) > size("layers", n - 1));
    }
    assert.equal(of(p, "layers").length, M.LAYERS.old);
    assert.equal(of(p, "firstLayers").length, M.LAYERS.young);
  });

  void test("light goes straight through even proteins, and turns only where it meets a clump", () => {
    const [even, clumped] = [M.proteinsAt(0), M.proteinsAt(1)];
    assert.equal(even.length, clumped.length);
    const nearest = (all: readonly Vec[]): number[] =>
      all.map((a, i) =>
        Math.min(
          ...all
            .filter((_, j) => j !== i)
            .map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])),
        ),
      );
    const [apart, close] = [nearest(even), nearest(clumped)];
    assert.ok(Math.min(...apart) > 0.2 + 0.05, "none touches another");
    assert.ok(Math.max(...close) < Math.min(...apart), "all are in a clump");
    assert.ok(
      M.crossings(0).every((l) => l.length === 2 && l[0]![1] === l[1]![1]),
    );
    for (const l of M.crossings(1)) {
      assert.equal(l.length, 3);
      const turn = l[1]!;
      const d = Math.min(
        ...clumped.map((q) => Math.hypot(q[0] - turn[0], q[1] - turn[1])),
      );
      assert.ok(d < 0.22, `turned ${d} from any protein`);
    }
    assert.match(written({ shows: "why", step: 1 }, "/subtitle"), /calves/);
  });

  void test("each kind is clouded where it is said to be", () => {
    const p = { shows: "why", step: 3 } as const;
    M.KINDS.forEach((k, i) => {
      const body = shapes(p, k.key, "body").flat();
      const cloud = shapes(p, k.key, "clouded").flat();
      const [x0, x1] = span(body, 0);
      const half = (x1 - x0) / 2;
      const mid = M.kindAt(i);
      const outer = shapes(p, k.key, "body")[0]!;
      assert.ok(
        cloud.every(
          (q) =>
            inside(of(p, k.key, "body")[0]!, q) ||
            outer.some((o) => Math.hypot(o[0] - q[0], o[1] - q[1]) < 0.2),
        ),
        `${k.key} is in its lens`,
      );
      if (k.key === "nuclear") {
        assert.ok(wide(cloud) < 1.3 * half);
      } else if (k.key === "back") {
        assert.ok(cloud.every((q) => q[0] > mid[0] + 0.5 * half));
      } else {
        assert.ok(
          cloud.every(
            (q) =>
              Math.hypot(q[0] - mid[0], (q[1] - mid[1]) / 2.2) > 0.3 * half,
          ),
        );
      }
      assert.match(
        written(p, `/${k.key}/n`),
        new RegExp(`${Math.round(k.n)} of 100$`),
      );
    });
    assert.match(written(p, "/subtitle"), /4,926 people.*Beaver Dam/);
  });

  void test("bars and dots are the numbers each study found, and each study is introduced", () => {
    const p = { shows: "who", step: 1 } as const;
    for (const a of M.AGES) {
      assert.ok(near(wide(shapes(p, a.key, "bar")[0]!), a.n * M.PER, 1e-6));
      assert.match(
        written(p, `/${a.key}/n`),
        new RegExp(`^${Math.round(a.n)}$`),
      );
    }
    assert.equal(
      M.OF_100.reduce((a, b) => a + b, 0),
      100,
    );
    M.CAUSES.forEach((c, i) => {
      assert.equal(shapes(p, "world", c.key).length, M.OF_100[i]);
      assert.ok(Math.abs(M.OF_100[i]! - (100 * c.m) / M.BLIND) <= 0.5);
      assert.match(
        written(p, `/row${i}`),
        new RegExp(`${c.name}, ${M.OF_100[i]!}`),
      );
    });
    assert.equal(shapes(p, "world", "byOthers").length, M.OF_100.at(-1));
    assert.match(written(p, "/world/"), /15\.2 million of 33\.6 million/);
    assert.match(written({ shows: "who", step: 0 }), /Congdon 2004/);
    assert.match(written(p, "/subtitle"), /GBD study, 2021/);
    const r = { shows: "operation", step: 4 } as const;
    const [before, after] = M.READS;
    const bar = (key: string): number => wide(shapes(r, key, "bar")[0]!);
    assert.ok(near(bar("after") / bar("before"), after.n / before.n, 1e-6));
    assert.equal(shapes(r, "harmed").length, M.HARM.n);
    assert.equal(shapes(r, "unharmed").length, M.HARM.of - M.HARM.n);
    assert.ok(Math.abs(M.HARM.n / M.HARM.of - 1086 / 221594) < 0.0025);
    assert.match(written(r), /UK, 2006 to 2010 .*Medicare, US, 1994 to 2006/);
    assert.match(written(r), /9 in 10 .*National Eye Institute/);
  });

  void test("the operation takes the lens and leaves the bag, and the new one lies within it", () => {
    const at = (step: number): Shown => ({ shows: "operation", step });
    assert.equal(of(at(0), "oldLens").length, 1);
    assert.equal(of(at(1), "oldLens").length, M.PIECES);
    const left = [1, 1.25, 1.5, 1.75, 2].map(
      (s) => of(at(s), "oldLens").length,
    );
    assert.ok(left.every((n, i) => i === 0 || n <= left[i - 1]!));
    assert.equal(left.at(-1), 0);
    for (const step of [0, 1, 2, 3, 4]) {
      assert.equal(of(at(step), "bag").length, 1, `${step}`);
      assert.equal(of(at(step), "tool").length > 0, step === 1 || step === 2);
      assert.equal(of(at(step), "newLens").length > 0, step >= 3);
    }
    const bag = of(at(0), "oldLens", "whole")[0]!;
    for (const q of shapes(at(3), "newLens").flat()) {
      assert.ok(inside(bag, q), q.join());
    }
    // Its front is open from the pupil's edge to the other, its back whole.
    const open = M.openBag();
    assert.ok(open.every(([x, y]) => x > 280 || Math.abs(y - 523) > 58));
    assert.ok(Math.max(...open.map((q) => q[0])) > 355);
  });

  void test("nothing drawn is advice, a medicine, or a test of one's own sight", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\bavoid|\bdrops?\b|\bdose|\bpill|steroid|\bcheck\b/i,
    );
    assert.match(all, /comes on slowly, and differs between people/);
    // What matters for reading a picture is said in it.
    const says = (shows: M.CataractView, step: number): string =>
      written({ shows, step });
    assert.match(says("light", 1), /An example\. .*differs/);
    for (const step of [0, 1, 2]) {
      assert.match(says("sees", step), /one example.*sudden loss.*emergency/);
    }
    assert.match(says("why", 3), /only the more marked.*more than one kind/);
    assert.match(says("who", 0), /Not counted: .*replaced/);
    assert.match(says("operation", 3), /An example.*may still need glasses/);
    assert.match(says("operation", 4), /Not all are the same eyes.*worse/);
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
    }
    for (const shows of M.CATARACT_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.CATARACT_BOUNDS;
    for (const p of ALL) {
      const all = marks(p)
        .filter((m) => !m.key.includes("/pane/"))
        .flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.cataractAnchors(build(p)))) {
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
    for (const p of STATES) {
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter(
          (m) =>
            !m.key.includes("/pane/") &&
            !words.some((w) => `${m.key}/`.includes(`${w.key}/`)),
        )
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
          const crosses = points.some(
            (q, k) =>
              k > 0 &&
              Array.from({ length: 9 }, (_, j) => j / 8).some((u) => {
                const o = points[k - 1]!;
                const x = o[0] + (q[0] - o[0]) * u;
                const y = o[1] + (q[1] - o[1]) * u;
                return (
                  x > a.x[0] - 0.02 &&
                  x < a.x[1] + 0.02 &&
                  y > a.y[0] - 0.02 &&
                  y < a.y[1] + 0.02
                );
              }),
          );
          assert.ok(!crosses, `${name(p)}: ${a.key} lies over ${key}`);
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.CATARACT_VIEWS) {
      for (const n of [-0.1, M.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${M.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Cataract.absent!(M.Cataract.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(light|sees|why|who|operation)"/.exec(
          how,
        )![1] as M.CataractView;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(els({ shows, step: Number(n ?? 0) })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
