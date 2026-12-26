/**
 * Ventilation–perfusion mismatch (ventilation-perfusion.ts): the oxygen the
 * air loses is what the blood gains; the bars, the dots, the vessels and the
 * words are one answer; extra air can't make up for too little elsewhere;
 * more oxygen helps where some air gets in; and it is hedged where its
 * sources are.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { HALF, fullAt, tenseAt } from "../src/hemoglobin-oxygen.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import * as G from "../src/ventilation-perfusion.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "VentilationPerfusion";
type Shown = Partial<G.VqBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const ALL: readonly Shown[] = [
  ...along(0, 1, 25).map((spread): Shown => ({ spread })),
  ...along(0, 1, 25).map((air): Shown => ({ shows: "mix", air })),
  ...along(0, 1, 20).map((narrows): Shown => ({ shows: "mix", narrows })),
  ...along(0, 1, 8).map((air): Shown => ({ shows: "mix", air, narrows: 1 })),
  ...along(G.IN_AIR, G.MOST_OXYGEN, 13).map((oxygen): Shown => ({
    shows: "oxygen",
    oxygen,
  })),
  { shows: "upright" },
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.VqBuild => ({
  shows: "range",
  spread: 1,
  air: 0.25,
  narrows: 0,
  oxygen: 40,
  outline: undefined,
  ...p,
});
const els = (p: Shown): Element[] => G.drawVentilationPerfusion(build(p));
/** Each state is drawn once, and asked about many times. */
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const key = said(p);
  const had = drawn.get(key) ?? draw(USE, p).marks;
  drawn.set(key, had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const size = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const lines = (all: readonly Element[], under = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const wordOf = (p: Shown, key: string): string =>
  lines(els(p)).find(([k]) => k.endsWith(`/${key}`))?.[1] ?? "";
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" | ");
/** How full a drawn bar is, measured. */
const filled = (p: Shown, key: string): number =>
  size(shapes(p, key, "full").flat(), 0) /
  size(shapes(p, key, "all").flat(), 0);
/** How wide the blood is drawn under the middle of a sac, measured. */
const bloodIn = (p: Shown, key: string): number => {
  const flow = shapes(p, key, "blood", "flow").flat();
  if (flow.length === 0) {
    return 0;
  }
  const [x0, x1] = span(flow, 0);
  const middle = flow.filter(([x]) => Math.abs(x - (x0 + x1) / 2) < 0.03);
  return size(middle, 1);
};
const breathIn = (p: Shown, key: string): number => {
  const arrow = shapes(p, key, "breath").flat();
  if (arrow.length === 0) {
    return 0;
  }
  const [y0, y1] = span(arrow, 1);
  return size(
    arrow.filter(([, y]) => Math.abs(y - (y0 + y1) / 2) < 0.02 * (y1 - y0)),
    0,
  );
};

void suite("ventilation-perfusion mismatch", () => {
  void test("the oxygen the air loses is the oxygen the blood gains, on the library's own curve", () => {
    const rest = tenseAt(HALF.rest);
    const held = (p: number): number => 20.1 * fullAt(p, rest) + 0.0031 * p;
    for (const percent of [21, 30, 40, 60]) {
      for (const air of [0.05, 0.25, 0.6, 1, 1.75, 2]) {
        for (const blood of [0.25, 0.6, 1, 1.4]) {
          const p = G.leaving({ air, blood }, percent);
          // For each liter of blood: liters of air, and milliliters of oxygen.
          const lost = (((0.8 * air) / blood) * (7.13 * percent - p)) / 0.863;
          const gained = 10 * (held(p) - held(G.leaving({ air: 0, blood })));
          assert.ok(
            Math.abs(lost - gained) < 1e-6,
            `${percent} ${air} ${blood}: ${lost} ${gained}`,
          );
        }
      }
    }
    // As it comes, with no air; and as the air is, with no blood.
    assert.ok(
      Math.abs(G.shareAt(G.leaving({ air: 0, blood: 1 })) - 0.75) < 1e-6,
    );
    assert.equal(G.leaving({ air: 1, blood: 0 }), G.breathed(21));
    // A matched part is as the hemoglobin's drawing has the lungs: about 100.
    assert.ok(Math.abs(G.leaving({ air: 1, blood: 1 }) - 100) < 2);
  });

  void test("each bar is as full as its words say, and as its air and blood make it", () => {
    for (const spread of along(0, 1, 10)) {
      for (const r of G.rangeAt(spread)) {
        if (r.blood < 0.006) {
          assert.equal(shapes({ spread }, `${r.key}Gauge`).length, 0);
          assert.match(wordOf({ spread }, `${r.key}Full`), /no blood/);
          continue;
        }
        const share = filled({ spread }, `${r.key}Gauge`);
        assert.ok(Math.abs(share - G.shareAt(G.leaving(r))) < 1e-3);
        assert.equal(
          wordOf({ spread }, `${r.key}Full`),
          `leaves ${Math.round(100 * share)}% full`,
        );
      }
    }
    for (const p of ALL.filter((q) => q.shows === "mix")) {
      for (const k of ["wellAired", "poorlyAired"]) {
        assert.equal(
          wordOf(p, `${k}Full`),
          `${Math.round(100 * filled(p, `${k}Gauge`))}%`,
        );
      }
      assert.equal(
        wordOf(p, "togetherFull"),
        `together ${Math.round(100 * filled(p, "togetherGauge"))}% full`,
      );
    }
  });

  void test("the arrow is as wide as the air, the vessel as the blood, and a dot is 10 mmHg", () => {
    const usual = { spread: 0 };
    const [air1, blood1] = [
      breathIn(usual, "matched"),
      bloodIn(usual, "matched"),
    ];
    for (const spread of along(0, 1, 8)) {
      for (const r of G.rangeAt(spread)) {
        const p = { spread };
        if (r.air > 0.02) {
          assert.ok(
            Math.abs(breathIn(p, r.key) / air1 - r.air) < 0.03,
            `${spread} ${r.key} ${breathIn(p, r.key) / air1} ${r.air}`,
          );
        }
        if (r.blood > 0.005) {
          assert.ok(
            Math.abs(bloodIn(p, r.key) / blood1 - r.blood) < 0.06,
            `${spread} ${r.key} ${bloodIn(p, r.key) / blood1} ${r.blood}`,
          );
        }
        assert.equal(
          shapes(p, r.key, "oxygen", "bits").length,
          Math.round(G.leaving(r) / G.EACH_DOT),
        );
      }
    }
  });

  void test("the range runs from no air to no blood, and what lies between is partial", () => {
    const all = G.rangeAt(1).map(G.ratioOf);
    assert.deepEqual(
      [...all].sort((a, b) => a - b),
      all,
    );
    assert.equal(all[0], 0);
    assert.equal(all[2], G.USUAL_RATIO);
    assert.equal(all[4], Infinity);
    assert.ok(all[1]! > 0 && Number.isFinite(all[3]!));
    for (const [i, r] of G.rangeAt(1).entries()) {
      const ratio = wordOf({}, `${r.key}Ratio`);
      assert.equal(
        ratio,
        i === 4 ? "V/Q has no limit" : `V/Q ${Number(all[i]!.toFixed(1))}`,
      );
    }
    // All one at the start, and called so.
    assert.ok(G.rangeAt(0).every((r) => r.air === 1 && r.blood === 1));
    assert.match(wordOf({ spread: 0 }, "shuntSaid"), /Matched/);
  });

  void test("extra air can't make up: the well-aired blood gains little, and the mix falls", () => {
    const matched = G.shareAt(G.leaving({ air: 1, blood: 1 }));
    let last = 1;
    for (const air of along(1, 0, 20)) {
      const pair = G.pairOf(air, 0);
      // None of the air or the blood is lost: it goes to the other part.
      assert.ok(Math.abs(pair[0].air + pair[1].air - 2) < 1e-9);
      const [good, poor] = pair.map((s) => G.shareAt(G.leaving(s)));
      const both = G.shareAt(G.joined(pair));
      assert.ok(good! - matched < 0.015, `${air}: ${good! - matched}`);
      assert.ok(both <= last + 1e-9 && both >= poor! && both <= good!);
      last = both;
      // The oxygen in the mix is what its two parts bring.
      const brought = pair.reduce(
        (a, s) => a + (s.blood / 2) * G.contentAt(G.leaving(s)),
        0,
      );
      assert.ok(Math.abs(G.contentAt(G.joined(pair)) - brought) < 1e-6);
    }
    assert.ok(matched - last > 0.05);
    // The points stand on the curve where the parts are.
    for (const [key, p] of [
      ["wellAiredPoint", G.leaving(G.pairOf(0.25, 0)[0])],
      ["poorlyAiredPoint", G.leaving(G.pairOf(0.25, 0)[1])],
      ["togetherPoint", G.joined(G.pairOf(0.25, 0))],
    ] as const) {
      const ps = shapes({ shows: "mix" }, key, "spot").flat();
      const at = G.onVqChart(p, G.shareAt(p));
      const [x, y] = [span(ps, 0), span(ps, 1)];
      assert.ok(Math.abs((x[0] + x[1]) / 2 - at[0]) < 1e-3, key);
      assert.ok(Math.abs((y[0] + y[1]) / 2 - at[1]) < 1e-3, key);
    }
  });

  void test("narrowed arteries send blood to the other part, as the study found, and the words hedge it", () => {
    const [wide, narrow] = [G.pairOf(0.25, 0), G.pairOf(0.25, 1)];
    assert.ok(Math.abs(narrow[0].blood + narrow[1].blood - 2) < 1e-9);
    // A share of 55 in 100 fell to 33.
    assert.ok(Math.abs(narrow[1].blood / wide[1].blood - 33 / 55) < 1e-9);
    assert.ok(G.joined(narrow) > G.joined(wide));
    // Where nothing is short of air, nothing narrows, and none is said to.
    assert.deepEqual(G.pairOf(1, 1), G.pairOf(1, 0));
    assert.equal(
      written({ shows: "mix", air: 1, narrows: 1 }),
      written({ shows: "mix", air: 1 }),
    );
    const words = written({ shows: "mix", narrows: 1 });
    assert.match(words, /can narrow/);
    assert.match(words, /in people is debated/);
  });

  void test("more oxygen helps where some air gets in, and not where none does", () => {
    let last = 0;
    for (const oxygen of along(G.IN_AIR, G.MOST_OXYGEN, 13)) {
      const some = G.shareAt(G.leaving(G.SOME, oxygen));
      const none = G.shareAt(G.leaving(G.NONE, oxygen));
      assert.ok(some > last && Math.abs(none - G.ARRIVES) < 1e-6);
      last = some;
      const p: Shown = { shows: "oxygen", oxygen };
      if (oxygen > 22) {
        for (const [key, share] of [
          ["partlyAired", some],
          ["notAired", none],
        ] as const) {
          assert.ok(Math.abs(filled(p, `${key}Now`) - share) < 1e-3);
          assert.equal(
            wordOf(p, `${key}NowFull`),
            `${Math.round(100 * share)}%`,
          );
          assert.ok(
            wordOf(p, `${key}After`).includes(`${Math.round(oxygen)}%`),
          );
        }
      }
    }
    // Before is as it is in air, however much is breathed now.
    assert.equal(wordOf({ shows: "oxygen" }, "partlyAiredThenFull"), "86%");
    assert.ok(written({ shows: "oxygen" }).includes("much less"));
  });

  void test("up the lung both air and blood fall, blood more, so the ratio rises; and it is normal", () => {
    const p: Shown = { shows: "upright" };
    const wide = (key: string): number[] =>
      shapes(p, key, "bars")
        .map((l) => ({ y: span(l, 1)[0], x: size(l, 0) }))
        .sort((a, b) => a.y - b.y)
        .map((l) => l.x);
    const [air, blood, ratio] = ["airBars", "bloodBars", "vqBars"].map(wide);
    assert.equal(air!.length, G.LEVELS);
    for (let i = 1; i < G.LEVELS; i++) {
      assert.ok(air![i]! < air![i - 1]!);
      assert.ok(blood![i]! / blood![i - 1]! < air![i]! / air![i - 1]!);
      assert.ok(ratio![i]! > ratio![i - 1]!);
      // The third bar is the first over the second.
      assert.ok(
        Math.abs(
          ratio![i]! / ratio![0]! -
            air![i]! / air![0]! / (blood![i]! / blood![0]!),
        ) < 1e-3,
      );
    }
    assert.match(written(p), /This is normal/);
    assert.match(written(p), /is an example/);
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = G.VQ_BOUNDS;
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, at] of Object.entries(
        G.ventilationPerfusionAnchors(build(p)),
      )) {
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => Math.hypot(q[0] - at[0], q[1] - at[1])),
        );
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.15, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another, or the blood", () => {
    for (const p of ALL) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1), ps };
      });
      const veins = [...of(p, "joined"), ...of(p, "blood", "flow")].map((m) => {
        const ps = outlines(m).flat();
        return [m, span(ps, 0), span(ps, 1)] as const;
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const [vein, xs, ys] of veins) {
          assert.ok(
            a.x[1] < xs[0] ||
              xs[1] < a.x[0] ||
              a.y[1] < ys[0] ||
              ys[1] < a.y[0] ||
              !a.ps.some((q) => inside(vein, q)),
            `${said(p)}: ${a.key} lies on ${vein.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [key, least, most] of [
      ["spread", 0, 1],
      ["air", 0, 1],
      ["narrows", 0, 1],
      ["oxygen", 21, 60],
    ] as const) {
      for (const n of [least - 0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`from ${least}.*to ${most}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const here = drawnKeys(els(p));
      const absent = G.VentilationPerfusion.absent!(
        G.VentilationPerfusion.props.parse(p),
        {} as never,
      );
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"shows": "([a-z]+)"/.exec(why)?.[1];
        const view = ALL.filter((q) => (q.shows ?? "range") === shows);
        assert.ok(
          view.some((q) => drawnKeys(els(q)).has(part)),
          `${part}: ${why}`,
        );
      }
    }
  });

  void test("it is calm: an example, no verdict, and no illness named", () => {
    for (const p of ALL) {
      const words = written(p);
      assert.match(words, /example/, said(p));
      assert.doesNotMatch(
        words,
        /\byou\b|\byour\b|danger|disease|pneumonia|embol|fail|death|severe/i,
        said(p),
      );
    }
  });
});
