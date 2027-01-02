/**
 * The water cycle (src/water-cycle.ts): its twenty-three drops are never
 * added to or lost, and the picture, the counts and the year's flows
 * agree; each change close up keeps its molecules; the squares and the
 * arrows are to their numbers; a stay is the store over the flow; and
 * what people change is given with its place and year, and how sure it is.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import * as C from "../src/water-cycle.ts";

const USE = "WaterCycle";
type At = readonly [C.WaterView, number];
const every = (per: number): At[] =>
  C.WATER_VIEWS.flatMap((shows) =>
    counts(C.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const EIGHTHS = every(8);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] =>
  C.drawWaterCycle({ shows, step });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const p of ls.flat()) {
    low = Math.min(low, p[d]);
    high = Math.max(high, p[d]);
  }
  return [low, high];
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );
interface Box {
  readonly k: string;
  readonly x: [number, number];
  readonly y: [number, number];
}
const boxes = (at: At): Box[] =>
  textKeys(elsAt(at)).flatMap((k) => {
    const l = frameAt(at)
      .marks.filter((m) => m.opacity > 0.05 && `/${m.key}/`.includes(`${k}/`))
      .flatMap(outlines);
    return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
  });

const wide = (l: readonly Vec[], d: 0 | 1 = 0): number => {
  const [a, b] = span([l], d);
  return b - a;
};
const number = (s: string | undefined): number =>
  Number(/-?[\d,.]+/.exec(s ?? "")![0].replaceAll(",", ""));

void suite("the water cycle", () => {
  void test("draws with no issues and every part it says is there, at every eighth of a step", () => {
    for (const at of EIGHTHS) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
    }
    const c = STANDARD_COMPONENTS.get(USE)!;
    const drawn = new Map<string, Set<string>>();
    for (const at of STEPS) {
      const set = drawn.get(at[0]) ?? new Set<string>();
      frameAt(at).marks.forEach((m) =>
        m.key.split("/").forEach((k) => set.add(k)),
      );
      drawn.set(at[0], set);
    }
    for (const [shows, step] of STEPS) {
      const p = c.props.parse({ shows, step });
      for (const [part, why] of Object.entries(c.absent!(p, {} as never))) {
        const view = /"shows": "(\w+)"/.exec(why)![1]!;
        assert.ok(drawn.get(view)!.has(part), `${part}: ${why}`);
      }
      const here = new Set(
        frameAt([shows, step]).marks.flatMap((m) => m.key.split("/")),
      );
      for (const part of Object.keys(c.anchors!(p, {} as never))) {
        assert.ok(here.has(part), `${shows} ${step}: ${part}`);
      }
    }
  });

  void test("the same twenty-three drops are there at every moment, drawn, and counted where they are", () => {
    for (const step of counts(C.LAST.cycle, 16)) {
      const at: At = ["cycle", step];
      const all = C.dropsAt(step);
      assert.equal(all.length, 23);
      const drawn = new Set(
        of(at, "moving").map((m) => /drop(\d+)/.exec(m.key)![1]),
      );
      assert.equal(drawn.size, 23, `${step}`);
      const n = C.tally(step);
      assert.equal(n.sea + n.air + n.land, 23);
      const said = wordsAt(at);
      for (const k of ["sea", "air", "land"] as const) {
        assert.equal(number(said.get(`${k}Said`)), n[k]);
        assert.equal(loops(at, `${k}Count`).length, n[k], `${step} ${k}`);
      }
      assert.equal(number(said.get("allSaid")), 23);
      // Gas is only ever in the air, and it is drawn paler.
      for (const d of all) {
        assert.ok(d.form !== "vapor" || d.place === "air", `${step}`);
      }
    }
  });

  void test("each step moves them as it says, and the last is the first again", () => {
    const at = [0, 1, 2, 3, 4, 5, 6].map(C.tally);
    assert.deepEqual(
      at.map((n) => [n.sea, n.air, n.land]),
      [
        [20, 0, 3],
        [0, 23, 0],
        [0, 23, 0],
        [0, 23, 0],
        [18, 0, 5],
        [18, 0, 5],
        [20, 0, 3],
      ],
    );
    const seats = (step: number): string[] =>
      C.dropsAt(step)
        .map((d) => d.at.map((v) => v.toFixed(3)).join(" "))
        .toSorted();
    assert.deepEqual(seats(6), seats(0));
    // None jumps: a sixtieth of a step takes none farther than this.
    for (let k = 0; k < 6 * 60; k++) {
      const [a, b] = [C.dropsAt(k / 60), C.dropsAt((k + 1) / 60)];
      a.forEach((d, i) => {
        const far = Math.hypot(d.at[0] - b[i]!.at[0], d.at[1] - b[i]!.at[1]);
        assert.ok(far < 0.35, `${k / 60}: drop ${i} goes ${far}`);
      });
    }
    // What comes down never goes up, once it is water again.
    for (let k = 31; k < 60 * 2; k++) {
      const s = 3 + k / 60;
      const [a, b] = [C.dropsAt(s), C.dropsAt(s + 1 / 60)];
      a.forEach((d, i) => {
        assert.ok(b[i]!.at[1] <= d.at[1] + 0.03, `${s}: drop ${i} rises`);
      });
    }
    // A cloud is there only while drops are in it.
    for (const [step, there] of [
      [0.5, false],
      [2, true],
      [3, true],
      [4, false],
    ] as const) {
      assert.equal(of(["cycle", step], "seaCloud").length > 0, there);
      assert.equal(of(["cycle", step], "blownCloud").length > 0, there);
    }
  });

  void test("the drops are the year's flows, to the nearest drop, and both balance", () => {
    for (const k of ["seaUp", "seaRain", "landRain", "landUp"] as const) {
      assert.equal(Math.round(C.FLOWS[k] / C.DROP), C.COUNT[k], k);
    }
    assert.equal(Math.round(C.CARRIED / C.DROP), 2);
    assert.equal(Math.round(C.RUNOFF / C.DROP), 2);
    assert.equal(C.DROPS, C.COUNT.seaRain + C.COUNT.landRain);
    assert.equal(Math.round(C.STORES.sea / C.DROP / 1000), 58);
    assert.match(wordsAt(["cycle", 0]).get("cycleNote")!, /sea holds 58,000/);
    // What crosses by air is what runs back, to what is known of it.
    assert.ok(near(C.CARRIED, C.RUNOFF, 0.2));
    const said = wordsAt(["flow", 1]);
    for (const k of ["b2", "b5"]) {
      const [a, b, sum] = said.get(k)!.match(/\d+/g)!.map(Number);
      assert.equal(a! + b!, sum);
    }
    assert.equal(number(said.get("b1")), Math.round(C.FLOWS.seaUp));
    assert.match(C.SAID.flow[1]![1], /450 .* 404 .* 46/);
    assert.match(C.SAID.flow[1]![2], /117 .* 71 .* 46/);
  });

  void test("each arrow is as wide as what it carries", () => {
    const at: At = ["flow", 0];
    for (const [key, v, across] of [
      ["seaUp", C.FLOWS.seaUp, 0],
      ["seaRain", C.FLOWS.seaRain, 0],
      ["landRain", C.FLOWS.landRain, 0],
      ["landUp", C.FLOWS.landUp, 0],
      ["carried", C.CARRIED, 1],
      ["runoff", C.RUNOFF, 1],
    ] as const) {
      const [l] = loops(at, key);
      // Its tail is the two corners it starts from.
      const tail = l!.filter((p) =>
        near(p[1 - across]!, l![0]![1 - across]!, 1e-6),
      );
      const w = wide(tail, across);
      assert.ok(near(w / C.WIDTH, v, 0.5), `${key}: ${w / C.WIDTH}`);
    }
  });

  void test("how long water stays is what is there over what moves through", () => {
    const said = wordsAt(["flow", 3]);
    for (const s of C.STAYS) {
      assert.equal(said.get(`${s.key}Lasts`), C.lasts(s.store / s.flow));
      const [, x1] = span(loops(["flow", 3], `${s.key}Stay`), 0);
      assert.ok(near(x1, C.ageX(s.store / s.flow), 1e-6), s.key);
    }
    assert.deepEqual(
      C.STAYS.map((s) => C.lasts(C.stayOf(s))),
      ["9 days", "2 months", "1,700 years", "3,000 years"],
    );
    // The air's is van der Ent and Tuinenburg's 8.9 days, 0.4 either way.
    assert.ok(near(C.stayOf(C.STAYS[0]) * 365.25, 8.9, 0.4));
    assert.match(C.SAID.flow[2]![1], /holds 12\.7, and 520 falls/);
    assert.match(C.SAID.flow[2]![2], /0\.024 of a year, or 9 days.* 41 times/);
    assert.equal(Math.round(1 / C.stayOf(C.STAYS[0])), 41);
    // Its two bars are to one scale.
    const tall = (k: string): number => wide(loops(["flow", 2], k)[0]!, 1);
    assert.ok(near(tall("airStore") / tall("airFlow"), 12.7 / 520, 1e-4));
  });

  void test("there are a thousand squares, each place's are its share, and the speck is to scale", () => {
    const at: At = ["where", 1];
    const n = (k: string): number => loops(at, k).length;
    const shares = {
      seaSquares: C.STORES.sea,
      iceSquares: C.STORES.ice,
      freshGroundSquares: C.FRESH_GROUND * C.STORES.ground,
      saltGroundSquares: (1 - C.FRESH_GROUND) * C.STORES.ground,
    };
    let all = 0;
    for (const [k, v] of Object.entries(shares)) {
      assert.ok(near(n(k), (1000 * v) / C.ALL, 0.9), `${k}: ${n(k)}`);
      all += n(k);
    }
    assert.equal(all, 1000);
    const area = (k: string, step = 1): number => {
      const [l] = loops(["where", step], k);
      return wide(l!, 0) * wide(l!, 1);
    };
    const square = C.GRID.cell * C.GRID.cell;
    assert.ok(near(area("speck") / square, (1000 * C.SPECK) / C.ALL, 1e-3));
    // Magnified, its parts are to one scale, and fill it.
    const parts = [
      "lakes",
      "frozenSoil",
      "soil",
      "air",
      "reservoirs",
      "snow",
      "living",
    ] as const;
    const whole = C.BIG * C.BIG;
    let sum = 0;
    for (const k of parts) {
      const a = area(`${k}Part`, 2);
      assert.ok(near(a / whole, C.STORES[k] / C.SPECK, 1e-3), k);
      sum += a;
    }
    assert.ok(near(sum, whole, 1e-6));
    const times = (C.BIG / C.SPECK_SIDE) * (C.BIG / C.SPECK_SIDE);
    assert.ok(near(times, 1200, 30));
    assert.ok(near(1 / ((1000 * C.SPECK) / C.ALL), 6, 0.3));
  });

  void test("close up, no molecule or drop is added or lost, and each ends where it is said to", () => {
    for (const t of counts(1, 16)) {
      assert.equal(C.pool(t).length, 80);
      assert.equal(C.gas(t).length, 28);
      assert.equal(C.beads(t).length, 32);
      assert.equal(C.seeped(t).length, C.RAINED);
    }
    const said = (step: number, key: string): number[] =>
      [0, 1].map((i) => number(wordsAt(["close", step]).get(`${key}${i}`)));
    assert.deepEqual(
      [said(0, "evaporated"), said(1, "evaporated")],
      [
        [80, 0],
        [74, 6],
      ],
    );
    assert.deepEqual(
      [said(2, "condensed"), said(3, "condensed")],
      [
        [0, 28],
        [24, 4],
      ],
    );
    assert.deepEqual(
      [said(4, "transpired"), said(5, "transpired")],
      [
        [32, 0],
        [27, 5],
      ],
    );
    assert.deepEqual(
      [said(6, "sunk"), said(7, "sunk")],
      [
        [24, 0],
        [0, 24],
      ],
    );
    // As many oxygens are drawn, and twice as many hydrogens.
    for (const [step, n] of [
      [0, 80],
      [1, 80],
      [2, 28],
      [3, 28],
      [4, 32],
      [5, 32],
    ] as const) {
      assert.equal(loops(["close", step], "oxygen").length, n);
      assert.equal(loops(["close", step], "hydrogen").length, 2 * n);
    }
    // Sunk, all of it lies under the water table; on its way none goes through a grain.
    assert.ok(C.seeped(1).every(([, y]) => y < C.TABLE));
    const grains = loops(["close", 6], "grains").filter((l) => wide(l) > 0.62);
    for (const t of counts(1, 40)) {
      for (const [x, y] of C.seeped(t)) {
        for (const g of grains) {
          const [gx, gy] = middle(g);
          assert.ok(Math.hypot(x - gx, y - gy) > 0.32, `${t}`);
        }
      }
    }
  });

  void test("rain falls on the sea as much as it does, and the pictures with people are as many as were found", () => {
    const sea = C.FLOWS.seaRain / (C.FLOWS.seaRain + C.FLOWS.landRain);
    assert.equal(C.RAIN_50, Math.round(50 * sea));
    const at: At = ["wrong", 2];
    assert.equal(loops(at, "onSea").length, 39);
    assert.equal(loops(at, "onLand").length, 11);
    const g: At = ["wrong", 3];
    assert.equal(loops(g, "pictures").length, 100);
    assert.equal(loops(g, "heads").length, 15);
    assert.match(C.SAID.wrong[3]![1], /2019 Benjamin Abbott and others .*464/);
    assert.match(C.SAID.wrong[3]![2], /15 in 100 .* 2 in 100/);
    // The lake is there only in the picture that is wrong.
    assert.ok(of(["wrong", 0], "underLake").length > 0);
    assert.equal(of(["wrong", 1], "underLake").length, 0);
  });

  void test("what people change is drawn to its numbers, with place, year and how sure it is", () => {
    const wells: At = ["people", 0];
    const deep = (k: string): number => wide(loops(wells, k)[0]!, 1) / C.METER;
    assert.ok(near(deep("averageDry"), C.SANK.average, 1e-6));
    assert.ok(near(deep("mostDry"), C.SANK.most, 1e-6));
    assert.match(
      C.SAID.people[0]![2],
      /1950 to 2019 .* 5 meters .* 81 .*Texas/,
    );
    const area = (k: string): number => {
      const [l] = loops(["people", 1], k);
      return wide(l!, 0) * wide(l!, 1);
    };
    assert.ok(near(area("aralLeft") / area("aralWas"), 0.12, 1e-6));
    assert.match(C.SAID.people[1]![2], /1960 to 2009 .* 88 percent/);
    assert.equal(loops(["people", 4], "coolVapor").length, 100);
    assert.equal(loops(["people", 4], "warmVapor").length, 100 + C.HOLDS);
    assert.match(C.SAID.people[2]![1], /By 2008 .* 10,800/);
    assert.match(C.SAID.people[3]![2], /United States.* 3\.3 percent/);
    const sure = [...wordsAt(["people", 5]).values()].join(" ");
    for (const word of ["Wells", "Farms", "Dams", "Paving", "Warming"]) {
      assert.ok(sure.includes(word), word);
    }
    assert.match(sure, /an? fair estimate, not a measurement/);
    assert.match(sure, /1\.9 to 4\.7/);
    // What happened, and nothing about what ought to be done.
    const all = STEPS.map((at) => [...wordsAt(at).values()].join(" ")).join(
      " ",
    );
    assert.doesNotMatch(
      all,
      /\b(should|must|ought|policy|crisis|blame|greedy|about on|round|be said|aloud)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one, at every eighth of a step", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words that are written on the ground they name.
    const under =
      /\/(air|surface|depths|earth|groundwater|closeAir|closeWater|leaf|clay|gaps|lakesPart|well\w+|wetGround|\w*Dry|dam\w+|held|below|row\d|name\d|\w*Ground)$/;
    for (const at of EIGHTHS) {
      const all = boxes(at);
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.includes(k.split("/").at(-1)!),
          );
          const gap = both ? 0 : 0.03;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${at.join(" ")}: ${a.k} close to ${b.k}`,
          );
        }
      }
      const texts = textKeys(elsAt(at));
      for (const m of frameAt(at).marks) {
        if (
          m.opacity <= 0.05 ||
          under.test(m.key) ||
          texts.some((k) => `/${m.key}/`.includes(`${k}/`))
        ) {
          continue;
        }
        const l = outlines(m);
        const by = m.width / 2;
        const [mx, my] = [span(l, 0), span(l, 1)];
        for (const b of all) {
          if (
            mx[0] - by > b.x[1] ||
            mx[1] + by < b.x[0] ||
            my[0] - by > b.y[1] ||
            my[1] + by < b.y[0]
          ) {
            continue;
          }
          for (const u of counts(1, 8)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
              ];
              assert.ok(!covers(m, p), `${at.join(" ")}: ${m.key} on ${b.k}`);
            }
          }
        }
      }
    }
  });

  void test("no word is drawn smaller than 0.24, and all of it is inside its bounds", () => {
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = C.WATER_BOUNDS;
    for (const at of EIGHTHS) {
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });
});
