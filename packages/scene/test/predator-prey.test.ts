/**
 * Hares and lynx (src/predator-prey.ts): the animals on the ground, the
 * lines and the words are one count, and that count is Kluane's; each
 * lynx peak drawn is the data's, as far behind as it says; the model's
 * loop closes and keeps what its equations keep; the fenced plots hold as
 * many hares as were found; and what isn't settled is said.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as libm from "../src/libm.ts";
import type { Mark } from "../src/mark.ts";
import * as P from "../src/predator-prey.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "PredatorPrey";
type At = readonly [P.PreyView, number];
const every = (per: number): At[] =>
  P.PREY_VIEWS.flatMap((shows) =>
    counts(P.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const EIGHTHS = every(8);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] =>
  P.drawPredatorPrey({ shows, step });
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

const KINDS = ["hares", "lynx"] as const;
/** How many animals of a kind are drawn, each under a key of its own. */
const animals = (at: At, kind: string, within: string): number =>
  new Set(
    of(at, within).flatMap((m) =>
      m.key.split("/").filter((k) => new RegExp(`^${kind}\\d+$`).test(k)),
    ),
  ).size;
/** The years in which a count is higher than for two years on either side. */
const peaks = (c: P.Counted): number[] =>
  c.n.flatMap((n, i) =>
    i > 0 &&
    i < c.n.length - 1 &&
    [-2, -1, 1, 2].every((d) => (c.n[i + d] ?? 0) < n)
      ? [c.from + i]
      : [],
  );

void suite("hares and lynx", () => {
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

  void test("the animals, the lines and the words are one count at every eighth of a step", () => {
    for (const step of counts(4, 8)) {
      const at: At = ["cycle", step];
      const now = P.kluaneAt(step);
      for (const k of KINDS) {
        // One is drawn for each ten or part of ten; the last may be on its way in.
        const n = animals(at, k, k);
        const want = P.drawnOf(now[k]);
        assert.ok(n === want || n === want - 1, `${step}: ${n} ${k}`);
        if (Number.isInteger(step)) {
          assert.equal(n, want, `${step} ${k}`);
        }
        const said = wordsAt(at).get(`${k}Said`)!.split(": ")[1];
        assert.equal(said, P.countSaid(now[k]));
        const [x, y] = middle(loops(at, `${k}Here`)[0]!);
        const [px, py] = P.onPanel(P.TURN[k], now.year, now[k]);
        assert.ok(near(x, px, 0.01) && near(y, py, 0.01), `${step} ${k}`);
        // The line ends at the dot.
        if (step > 0) {
          const end = span(loops(at, `${k}Line`), 0)[1];
          assert.ok(near(end, px, 0.04), `${step} ${k} line`);
        }
      }
      assert.equal(wordsAt(at).get("year"), `${Math.round(now.year)}`);
    }
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((s) => KINDS.map((k) => P.drawnOf(P.kluaneAt(s)[k]))),
      [
        [1, 1],
        [20, 6],
        [14, 9],
        [1, 1],
        [10, 3],
      ],
    );
  });

  void test("what the words say of the counts, the counts say", () => {
    const [few, high, late, crash, back] = P.STOPS.map((y) => ({
      hares: P.countOf(P.KLUANE.hares, y),
      lynx: P.countOf(P.KLUANE.lynx, y),
    }));
    assert.match(P.SAID.cycle[1]![1], /about 30 times/);
    assert.equal(Math.round(high!.hares / few!.hares), 30);
    assert.ok(late!.hares < high!.hares && late!.lynx > high!.lynx);
    assert.match(P.SAID.cycle[3]![1], /1 hare for every 58/);
    assert.equal(Math.round(high!.hares / crash!.hares), 58);
    assert.ok(near(back!.hares / high!.hares, 0.5, 0.03));
    assert.match(P.SAID.lag[2]![1], /about 20 times/);
    assert.equal(Math.round(late!.hares / few!.hares), 20);
    assert.equal(wordsAt(["lag", 2]).get("c1994"), `1994: ${few!.hares}`);
    assert.equal(
      wordsAt(["lag", 2]).get("c1999"),
      `1999: ${Math.round(late!.hares)}`,
    );
  });

  void test("every peak is the data's, and the lynx's is as far behind as is written", () => {
    const [hares, lynx] = [peaks(P.KLUANE.hares), peaks(P.KLUANE.lynx)];
    assert.deepEqual(
      P.KLUANE_PEAKS.map(([h]) => h),
      hares,
    );
    for (const [h, l] of P.KLUANE_PEAKS) {
      assert.ok(lynx.includes(l) && l - h === 1);
    }
    for (const [shows, step, two, pairs] of [
      ["lag", 1, P.THREE, P.KLUANE_PEAKS],
      ["furs", 2, P.TRADE, P.FUR_PEAKS],
    ] as const) {
      const at: At = [shows, step];
      const tops = { hares: "harePeaks", lynx: "lynxPeaks" } as const;
      for (const [k, i] of [
        ["hares", 0],
        ["lynx", 1],
      ] as const) {
        const drawn = loops(at, tops[k]).map(middle);
        for (const [n, pair] of pairs.entries()) {
          const year = pair[i];
          const c = two[k].counted;
          const [x, y] = P.onPanel(two[k], year, P.countOf(c, year));
          assert.ok(
            drawn.some((p) => near(p[0], x, 0.02) && near(p[1], y, 0.02)),
          );
          // Higher than the years beside it.
          const v = P.countOf(c, year);
          assert.ok(P.countOf(c, year - 1) <= v && P.countOf(c, year + 1) <= v);
          const years = pair[1] - pair[0];
          const said = wordsAt(at).get(`late${n}`)!;
          assert.equal(
            years === 0 ? "same year" : String(years),
            years === 0 ? said : said.split(" ")[0],
          );
        }
      }
    }
    // The lynx furs' peaks are the data's too, and the years between them.
    const furs = peaks(P.FURS.lynx);
    assert.deepEqual(furs, [1847, ...P.FUR_PEAKS.map(([, l]) => l)]);
    furs.slice(1).forEach((y, i) => {
      assert.equal(
        wordsAt(["furs", 3]).get(`span${i}`),
        `${y - furs[i]!} years`,
      );
    });
    // Every line drawn stops where the hares stop being furs.
    assert.equal(P.FURS.hares.from + P.FURS.hares.n.length - 1, 1903);
    assert.equal(P.FURS.lynx.n.length, P.FURS.hares.n.length);
  });

  void test("the model's loop closes, keeps what its rules keep, and has the lynx behind", () => {
    // What never changes along a loop: hares less their logarithm, and the same of lynx.
    const kept = ([h, l]: P.Pair): number => h - libm.log(h) + l - libm.log(l);
    for (const start of P.STARTS) {
      const { at, lasts } = P.loop(start);
      const [a, z] = [at[0]!, at.at(-1)!];
      assert.equal(at.length, P.POINTS + 1);
      assert.ok(Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-6, `${start}`);
      for (const p of at) {
        assert.ok(near(kept(p), kept(a), 1e-8), `${start}`);
      }
      // Once around, and not twice: each is highest once.
      const top = (k: 0 | 1): number =>
        at.reduce((best, p, i) => (p[k] > at[best]![k] ? i : best), 0);
      const later = (top(1) - top(0)) / P.POINTS;
      assert.ok(later > 0.05 && later < 0.3, `${start}: ${later}`);
      for (const k of [0, 1] as const) {
        const turns = at.filter(
          (p, i) =>
            i > 0 &&
            i < P.POINTS &&
            p[k] > at[i - 1]![k] &&
            p[k] >= at[i + 1]![k],
        );
        assert.equal(turns.length, 1);
      }
      assert.ok(lasts > 2 * Math.PI && lasts < 12);
    }
    // At 1 and 1 nothing changes.
    assert.deepEqual(P.change([1, 1]).map(Math.abs), [0, 0]);
    // The dot is on the loop, and the two lines say where it is.
    for (const u of counts(1, 8)) {
      const at: At = ["model", 2 + u];
      const p = P.along(P.loop(P.STARTS[0]), u);
      const [x, y] = middle(loops(at, "now")[0]!);
      const [px, py] = P.onPlane(p);
      assert.ok(near(x, px, 0.01) && near(y, py, 0.01), `${u}`);
      KINDS.forEach((k, i) => {
        const [tx, ty] = middle(loops(at, `${k}Now`)[0]!);
        const [qx, qy] = P.onTime(u, p[i]!);
        assert.ok(near(tx, qx, 0.01) && near(ty, qy, 0.01), `${u} ${k}`);
      });
    }
    // Loops from other beginnings never touch it.
    const [main, small, large] = P.STARTS.map((s) => kept([s, s]));
    assert.ok(small! < main! && main! < large!);
  });

  void test("each plot holds as many hares as were found, and only the open ones a lynx", () => {
    for (const [i, { key, times, fence, food }] of P.FENCES.entries()) {
      const at: At = ["fences", 4];
      assert.equal(animals(at, "hare", key), times, key);
      assert.equal(of(at, key, "lynx").length > 0, !fence, key);
      assert.equal(of(at, key, "fence").length > 0, fence, key);
      assert.equal(of(at, key, "food").length > 0, food, key);
      if (i > 0) {
        assert.equal(of(["fences", i - 1], key).length, 0, key);
      }
    }
    assert.deepEqual(
      P.FENCES.map((f) => f.times),
      [1, 2, 3, 11],
    );
  });

  void test("says what was counted, what wasn't, and what isn't settled, and nothing gory", () => {
    const said = (at: At): string => [...wordsAt(at).values()].join(" ");
    assert.match(said(["cycle", 0]), /only the tracks of lynx/);
    assert.match(said(["furs", 1]), /skins, not animals/);
    assert.match(said(["furs", 2]), /not from the same parts of Canada/);
    assert.match(said(["model", 4]), /never run out of food.*no owls/);
    assert.match(said(["fences", 4]), /must be lynx: no.*still debated/);
    assert.match(said(["fences", 4]), /Only one fence of each kind/);
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\b(blood|bloody|kills?|killed|carcass|corpse|round)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one, at every eighth of a step", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words that are written on the ground they name.
    const under = /\/(card|box\d)$/;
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
    const [x0, y0, x1, y1] = P.PREY_BOUNDS;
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
