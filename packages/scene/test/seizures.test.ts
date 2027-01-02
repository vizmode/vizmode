/**
 * What a seizure is, and epilepsy (seizures.ts): nothing flickers, in any
 * view or between steps, measured on the picture itself; what to do comes
 * first, readable whole at every step, and every other view says when to
 * call; the trace is the count of the cells drawn, and the links carry
 * the firing; dots and bars are the numbers given; no gain without its
 * harm; and only the view that is asked for speaks of sudden death.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { renderAsync } from "@resvg/resvg-js";
import { BACKGROUND, LIGHT_BACKGROUND } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import { DARK, LIGHT } from "../src/effects.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as M from "../src/seizures.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { frameToSvg } from "../src/svg.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";
import { testShaper } from "./fixtures.ts";

const USE = "Seizures";
type Shown = Partial<M.SeizureBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "act"];
const steps = (shows: M.SeizureView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.SEIZURE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.SEIZURE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.SeizureBuild => ({
  shows: "act",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawSeizures(build(p));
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
/** A line by its two ends, whichever way it runs. */
const ends = (l: readonly Vec[]): string =>
  [l[0]!, l.at(-1)!]
    .map((q) => `${q[0].toFixed(3)},${q[1].toFixed(3)}`)
    .sort()
    .join(" ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);

/** How bright a color is, 0 to 1, as WCAG 2.2 counts it. */
const LINEAR = Array.from({ length: 256 }, (_, v) =>
  v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
);
const luminance = (r: number, g: number, b: number): number =>
  0.2126 * LINEAR[r]! + 0.7152 * LINEAR[g]! + 0.0722 * LINEAR[b]!;
const rgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

void suite("seizures and epilepsy", { concurrency: false }, () => {
  void test("nothing flickers: no place in any view grows brighter and darker again within a count, in either theme", async () => {
    // The picture itself, ten times in each count, through every step of
    // every view. WCAG 2.2 (2.3.1) calls it a flash when a place changes
    // by a tenth of the brightest there is and back, and allows three in
    // a second over less than a quarter of any block a third of the
    // screen wide and high. Here a count, which a story takes a line to
    // pass, has to hold none at all but where a word gives way to another.
    const EACH = 10;
    const [W, H] = [144, 81];
    const shaper = await testShaper();
    let fastest = { change: 0, where: "" };
    let widest = { share: 0, where: "" };
    for (const [look, background] of [
      [DARK, BACKGROUND],
      [LIGHT, LIGHT_BACKGROUND],
    ] as const) {
      for (const shows of M.SEIZURE_VIEWS) {
        const seen: Float32Array[] = [];
        for (const { step } of steps(shows, EACH)) {
          const frame = evaluateScene(
            {
              name: "t",
              nodes: [
                {
                  id: "n",
                  use: USE,
                  props: { shows, step: step! },
                  place: [{ at: "center" }, { fit: true }],
                },
              ],
              params: {},
              camera: {},
            },
            STANDARD_COMPONENTS,
            shaper,
          );
          // One picture at a time (notebooks/ci.md, "resvg's memory").
          const { pixels, width, height } = await renderAsync(
            frameToSvg(frame, { width: W, look, background }),
            // Words are drawn as shapes, so no font is looked up.
            { font: { loadSystemFonts: false } },
          );
          assert.deepEqual([width, height], [W, H]);
          seen.push(
            Float32Array.from({ length: W * H }, (_, i) =>
              luminance(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!),
            ),
          );
        }
        // The blocks WCAG measures by, a third of the picture each way.
        const blocks = (of: (i: number) => number): number => {
          let most = 0;
          for (let y = 0; y <= H - H / 3; y += 9) {
            for (let x = 0; x <= W - W / 3; x += 12) {
              let sum = 0;
              for (let v = 0; v < H / 3; v++) {
                for (let u = 0; u < W / 3; u++) {
                  sum += of((y + v) * W + x + u);
                }
              }
              most = Math.max(most, sum / ((W / 3) * (H / 3)));
            }
          }
          return most;
        };
        for (let t = 1; t < seen.length; t++) {
          const [a, b] = [seen[t - 1]!, seen[t]!];
          const change = blocks((i) => Math.abs(b[i]! - a[i]!));
          if (change > fastest.change) {
            fastest = { change, where: `${shows} at ${t / EACH}` };
          }
        }
        for (let t = 0; t + EACH < seen.length; t++) {
          const flashes = Float32Array.from({ length: W * H }, (_, i) => {
            // The largest way up and back, or down and back, in this count.
            let [low, high] = [seen[t]![i]!, seen[t]![i]!];
            let [rise, fall] = [0, 0];
            let back = 0;
            for (let k = t + 1; k <= t + EACH; k++) {
              const v = seen[k]![i]!;
              back = Math.max(
                back,
                Math.min(rise, high - v),
                Math.min(fall, v - low),
              );
              [rise, fall] = [
                Math.max(rise, v - low),
                Math.max(fall, high - v),
              ];
              [low, high] = [Math.min(low, v), Math.max(high, v)];
            }
            return back >= 0.1 ? 1 : 0;
          });
          const share = blocks((i) => flashes[i]!);
          if (share > widest.share) {
            widest = { share, where: `${shows} from ${t / EACH}` };
          }
        }
      }
    }
    // The fastest change in brightness over the largest area: across the
    // most changed block, a third of the picture each way, 0.058 of full
    // brightness on average in a tenth of a count. It is the thousand dots
    // of "rare" coming once, and they don't go again.
    assert.ok(fastest.change < 0.06, JSON.stringify(fastest));
    // What goes up and back within a count is 1.5% of a block at most: the
    // mark that passes along the trace, and words that give way to others.
    assert.ok(widest.share < 0.02, JSON.stringify(widest));
  });

  void test("nothing comes and goes more than once, or faster than over half a count, and no color changes", () => {
    for (const shows of M.SEIZURE_VIEWS) {
      const all = steps(shows, 60);
      const seen = new Map<string, { paint: string; opacity: number[] }>();
      for (const [i, p] of all.entries()) {
        const leaves = (
          es: readonly Element[],
          at: string,
          under: number,
        ): void => {
          for (const e of es) {
            const key = `${at}/${e.key ?? ""}`;
            const opacity = under * ((e as { opacity?: number }).opacity ?? 1);
            if (e.kind === "group") {
              leaves(e.children, key, opacity);
              continue;
            }
            const { fill, stroke } = e as { fill?: unknown; stroke?: unknown };
            const paint = JSON.stringify([fill, stroke]);
            const was = seen.get(key) ?? {
              paint,
              opacity: Array.from({ length: all.length }, () => 0),
            };
            assert.equal(paint, was.paint, `${shows}: ${key} changes color`);
            was.opacity[i] = opacity;
            seen.set(key, was);
          }
        };
        leaves(els(p), "", 1);
      }
      for (const [k, { opacity }] of seen) {
        let [turns, way] = [0, 0];
        for (let i = 1; i < opacity.length; i++) {
          const d = opacity[i]! - opacity[i - 1]!;
          assert.ok(Math.abs(d) <= 0.07, `${shows}: ${k} jumps at ${i / 60}`);
          if (Math.abs(d) > 1e-6) {
            turns += way !== 0 && Math.sign(d) !== way ? 1 : 0;
            way = Math.sign(d);
          }
        }
        assert.ok(turns <= 1, `${shows}: ${k} comes and goes again`);
      }
    }
  });

  void test("a cell that fires is as bright as one at rest, far from it in color, and nothing is a saturated red", () => {
    const [fires, rests] = [rgb(M.HUE.firing), rgb(M.HUE.resting)];
    assert.ok(Math.abs(luminance(...fires) - luminance(...rests)) < 0.03);
    assert.ok(fires[0] - fires[2] > 150 && rests[2] - rests[0] > 30);
    for (const hex of Object.values(M.HUE)) {
      const [r, g, b] = rgb(hex);
      assert.ok(r / (r + g + b) < 0.8, hex);
    }
  });

  void test("what to do is the view it opens on, with every word there at full strength at every step", () => {
    assert.equal(M.Seizures.props.parse({}).shows, "act");
    const whole = texts(els({ shows: "act" })).map(([k, s]) => `${k} ${s}`);
    for (const p of steps("act", 4)) {
      assert.deepEqual(
        texts(els(p)).map(([k, s]) => `${k} ${s}`),
        whole,
        name(p),
      );
      // Only a picture waits, and it can be seen while it does.
      const faint = of(p, "act").concat(of(p, "art"));
      assert.ok(faint.length > 0);
      for (const m of marks(p)) {
        if (/says|name|when|call|first|stares|notBreathing/.test(m.key)) {
          assert.ok(m.opacity === undefined || m.opacity === 1, m.key);
        }
      }
    }
    const all = written({ shows: "act" });
    for (const must of [
      /Longer than 5 minutes, or a first seizure\? Call the emergency number now/,
      /cushion the head/,
      /Look at a clock/,
      /Don't hold them down\. Put nothing in the mouth, not even fingers/,
      /When the shaking stops, roll them on their side\. Stay/,
      /it lasts more than 5 minutes/,
      /another one follows soon after/,
      /they don't wake up fully after it/,
      /they are hurt, or have trouble breathing/,
      /it happens in water/,
      /they are pregnant/,
      /they have diabetes/,
      /aren't breathing normally\? Call, and start CPR/,
      /Only staring, or confused and wandering\? Stay with them/,
    ]) {
      assert.match(all, must);
    }
    // Every other view says when to call, at each step.
    for (const p of STATES.filter((q) => q.shows !== "act")) {
      assert.equal(written(p, "/callNow"), M.CALL, name(p));
    }
    assert.match(M.CALL, /first seizure.*5 minutes.*another.*not waking/);
  });

  void test("the trace is the count of the cells drawn that fire, and the links carry the firing", () => {
    for (const [step, moment] of M.MOMENTS.entries()) {
      const p = { shows: "fires", step } as const;
      assert.equal(M.momentAt(step), moment);
      const firing = shapes(p, `moment${step}`, "firing");
      assert.equal(firing.length, M.RUN[moment]!.length, `step ${step}`);
      assert.equal(shapes(p, "atRest").length, M.CELL_COUNT);
      const [x, y] = M.traceAt(moment);
      const end = shapes(p, "sum").flat().at(-1)!;
      assert.ok(near(end[0], x) && near(end[1], y), `step ${step}`);
      assert.ok(near(y, M.TRACE.y + M.TRACE.each * firing.length));
      assert.match(
        written(p, "/count"),
        new RegExp(`^${firing.length} of the ${M.CELL_COUNT} cells`),
      );
      // Nothing of another moment is there at a whole step.
      for (const other of M.MOMENTS.keys()) {
        assert.ok(other === step || !has(p, `moment${other}`));
      }
      // The bar is how strongly the cells hold each other back.
      assert.ok(
        near(wide(p, "hold") / wide(p, "holdOf"), M.holdAt(moment)),
        `step ${step}`,
      );
    }
    const count = M.MOMENTS.map((t) => M.RUN[t]!.length);
    const hold = M.MOMENTS.map((t) => M.holdAt(t));
    assert.ok(count[1]! > 2 * count[0]! && count[2]! > count[1]!);
    assert.equal(count[3], 0);
    assert.ok(hold[0] === 1 && hold[1]! < 1 && hold[2]! < hold[1]!);
    assert.equal(hold[3], 1);
    // Strongly held, what stirs by itself sets nothing else off.
    const most = (from: number, to: number): number =>
      Math.max(...M.RUN.slice(from, to).map((r) => r.length));
    assert.ok(most(0, 44) <= 5 && most(96, 132) >= 40);
    // A cell held as strongly as in health needs more than ever fire near
    // it there; where the hold has failed, one is enough.
    assert.equal(M.needed(1), 10);
    assert.equal(M.needed(0.1), 1);
    for (let t = 1; t < 44; t++) {
      const before = new Set(M.RUN[t - 1]);
      for (const linked of M.LINKED) {
        assert.ok(linked.filter((j) => before.has(j)).length < M.needed(1));
      }
    }
    // Each link that carried it is one of those drawn at rest, and goes to
    // a cell that fires.
    const drawnLinks = new Set(
      shapes({ shows: "fires" }, "links").map((l) => ends(l)),
    );
    for (const step of [1, 2] as const) {
      const p = { shows: "fires", step } as const;
      assert.ok(shapes(p, `moment${step}`, "carriedBy").length > 10);
      const spots = new Set(
        shapes(p, `moment${step}`, "firing").map((o) =>
          [0, 1]
            .map((d) => {
              const [a, b] = span(o, d as 0 | 1);
              return ((a + b) / 2).toFixed(2);
            })
            .join(),
        ),
      );
      for (const l of shapes(p, `moment${step}`, "carriedBy")) {
        assert.ok(drawnLinks.has(ends(l)));
        const to = l.at(-1)!;
        assert.ok(spots.has([to[0].toFixed(2), to[1].toFixed(2)].join()));
      }
    }
  });

  void test("the dots and bars are the numbers given, each with its group", () => {
    const counts = (p: Shown, k: string, ...parts: string[]): number[] =>
      parts.map((part) => shapes(p, k, part).length);
    const o = { shows: "once" } as const;
    assert.deepEqual(counts(o, "anySeizure", "counted", "rest"), [10, 90]);
    assert.deepEqual(counts(o, "everEpilepsy", "counted", "rest"), [4, 96]);
    assert.equal(M.IN_LIFE.epilepsy, Math.round(100 / M.IN_LIFE.oneIn));
    assert.deepEqual(counts(o, "afterFever", "counted", "rest"), [2, 98]);
    assert.deepEqual(
      counts(o, "afterFirst", "counted", "maybe", "rest"),
      [21, 24, 55],
    );
    assert.match(written(o, "/afterFever/"), /130,248 children in South Korea/);
    assert.match(written(o, "/everEpilepsy/"), /Rochester, Minnesota/);
    assert.match(written(o, "/afterFirst/"), /21 to 45 of 100.*Adults/);
    const w = { shows: "who" } as const;
    for (const { key, n } of M.BY_AGE) {
      assert.ok(near(wide(w, key), n * M.PER_100K), key);
      assert.equal(written(w, `/${key}Says`), String(n));
    }
    assert.deepEqual(counts(w, "halfUnknown", "counted", "rest"), [50, 50]);
    assert.match(
      written(w, "/nobody"),
      /Having it is nothing to be ashamed of, and nobody can catch it/,
    );
    const l = { shows: "living" } as const;
    assert.deepEqual(
      counts(l, "lightOf100", "counted", "maybe", "rest"),
      [2, 12, 86],
    );
    const f = { shows: "found" } as const;
    for (const [k, n] of Object.entries(M.EEG)) {
      assert.ok(near(wide(f, k), (wide(f, `${k}Of`) * n) / 100), k);
      assert.equal(written(f, `/${k}Says`), String(n));
    }
    assert.match(written(f, "/cannot/"), /a normal EEG doesn't rule it out/);
    assert.match(
      written(f, "/cannot/"),
      /of\s+13,658 healthy young men 69 had\s+them/,
    );
    const r = { shows: "rare" } as const;
    assert.deepEqual(counts(r, "inAYear", "notAffected", "affected"), [999, 1]);
  });

  void test("no gain is drawn without its harm, on a track as long", () => {
    const ways = ["withMedicine", "withSurgery", "withDiet", "withDevice"];
    for (const p of steps("treated", 4)) {
      for (const way of ways.filter((k) => has(p, k))) {
        assert.ok(shapes(p, way, "gain").length > 0, `${name(p)} ${way}`);
        assert.ok(shapes(p, way, "harm").length > 0, `${name(p)} ${way}`);
      }
    }
    const p = { shows: "treated" } as const;
    const long = wide(p, "freeOf");
    for (const [k, share, says] of [
      ["free", 0.64, "64"],
      ["firstOne", 0.51, "51"],
      ["sideEffects", 0.31, "31"],
      ["freeAfter", 0.58, "58"],
      ["freeWithout", 0.08, "8"],
      ["surgeryHarm", 0.1, "10"],
      ["dietHalf", 0.38, "38"],
      ["dietWithout", 0.06, "6"],
      ["dietStopped", 0.08, "8"],
      ["nerveHalf", 1.7 / 3, "1.7"],
      ["hoarse", 2.2 / 3, "2.2"],
    ] as const) {
      assert.ok(near(wide(p, `${k}Of`), long), k);
      assert.ok(near(wide(p, k), long * share), k);
      assert.equal(written(p, `/${k}Says`), says);
    }
    assert.equal(M.DIET.stopped, Math.round((6 / 73) * 100));
    assert.match(written(p, "/withSurgery/"), /77 free, 33 seriously harmed/);
    assert.match(
      written({ ...p, step: 0 }, "/notSuddenly"),
      /Stopping or missing a medicine can bring seizures on/,
    );
  });

  void test("sudden death is only in its own view, which opens on that it is rare", () => {
    const first = written({ shows: "rare", step: 0 });
    assert.match(first, /It is rare, and there is much that lowers the risk/);
    assert.ok(!has({ shows: "rare", step: 0 }, "inAYear"));
    assert.match(
      written({ shows: "rare" }, "/subtitle"),
      /999 of 1,000 adults with epilepsy aren't affected/,
    );
    const others = STATES.filter((q) => q.shows !== "rare");
    assert.doesNotMatch(
      others.map((q) => written(q)).join(" "),
      /sudden death|SUDEP|\bdie[sd]?\b|\bdeath\b(?!s like these)|fatal/i,
    );
  });

  void test("a seizure is told apart from epilepsy, and nothing names a medicine or a dose", () => {
    const o = { shows: "once" } as const;
    assert.doesNotMatch(written({ ...o, step: 0 }, "/setsOff"), /epilepsy/i);
    for (const cause of [
      /fever/,
      /low blood sugar/,
      /drinking/,
      /head injury/,
    ]) {
      assert.match(written({ ...o, step: 0 }, "/setsOff"), cause);
    }
    assert.match(
      written({ shows: "kinds" }, "/subtitle"),
      /A stare that can't be broken can be one too/,
    );
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\bmg\b|\bdose|diazepam|midazolam|lorazepam|valpro|carbamazepine|lamotrigine|levetiracetam|\bepileptics?\b|suffer|victim|attack|\bfits?\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.SEIZURE_VIEWS.filter((v) => v !== "act")) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.SEIZURE_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.seizureAnchors(build(p)))) {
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
        .filter((m) => !words.some((w) => `${m.key}/`.includes(`${w.key}/`)))
        // The bar and the cards' paper are what those words are written on.
        .filter((m) => !/\/(bar|paper|paperRim)$/.test(m.key))
        .flatMap((m) =>
          outlines(m).map((o) => ({ key: m.key, points: [...o] })),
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
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(sum|folds|\w+Half|mat)$/.test(key) &&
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
    for (const shows of M.SEIZURE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Seizures.absent!(M.Seizures.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.SEIZURE_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
