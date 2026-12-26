/**
 * Glycolysis and gluconeogenesis (gluconeogenesis.ts): carbon, phosphate
 * and electrons balance at every step of both ways; what is drawn and
 * written is what the steps add up to; and the two ways share seven steps
 * and part at three.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as G from "../src/gluconeogenesis.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Gluconeogenesis";
type Shown = Partial<G.SugarBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const VIEWS: readonly Shown[] = [
  {},
  { way: "glycolysis" },
  { way: "gluconeogenesis" },
  { shows: "switch" },
  { shows: "cori" },
  { shows: "from" },
];
const last = (p: Shown): number =>
  G.lastOf({ shows: p.shows ?? "paths", way: p.way ?? "both" });
const WHOLE: readonly Shown[] = VIEWS.flatMap((v) =>
  along(0, last(v), last(v)).map((step) => ({ ...v, step })),
);
const ALL: readonly Shown[] = VIEWS.flatMap((v) =>
  along(0, last(v), last(v) * 4).map((step) => ({ ...v, step })),
);
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): G.SugarBuild => ({
  shows: "paths",
  way: "both",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => G.drawSugar(build(p));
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
const subtitle = (p: Shown): string => written(p, "/subtitle");
const toLine = (p: Vec, a: Vec, b: Vec): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(
    0,
    Math.min(
      1,
      ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
    ),
  );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const ONE = ["glycolysis", "gluconeogenesis"] as const;

/** What each molecule is made of, written apart from the drawing's own table. */
const FORMULA: Readonly<
  Record<string, readonly [number, number, number, number]>
> = {
  glucose: [6, 12, 6, 0],
  "glucose 6-phosphate": [6, 13, 9, 1],
  "fructose 6-phosphate": [6, 13, 9, 1],
  "fructose 1,6-bisphosphate": [6, 14, 12, 2],
  "DHAP, glyceraldehyde 3-P": [3, 7, 6, 1],
  "glyceraldehyde 3-phosphate": [3, 7, 6, 1],
  "1,3-bisphosphoglycerate": [3, 8, 10, 2],
  "3-phosphoglycerate": [3, 7, 7, 1],
  "2-phosphoglycerate": [3, 7, 7, 1],
  "phosphoenolpyruvate (PEP)": [3, 5, 6, 1],
  pyruvate: [3, 4, 3, 0],
  oxaloacetate: [4, 4, 5, 0],
  lactate: [3, 6, 3, 0],
};
/** Electrons that a molecule could still give up, with its phosphorus as in phosphate. */
const electrons = (p: G.Place): number => {
  const [c, h, o, f] = FORMULA[p.name]!;
  return p.chains.length * (4 * c + h - 2 * o + 5 * f);
};

void suite("gluconeogenesis and glycolysis", () => {
  void test("every molecule has the carbons and phosphates of its formula", () => {
    for (const p of [...G.PLACES, G.OXALOACETATE, G.LACTATE]) {
      const [c, , , f] = FORMULA[p.name]!;
      assert.ok(
        p.chains.every((n) => n === c),
        p.name,
      );
      assert.equal(p.phosphates, f, p.name);
    }
  });

  void test("carbon, phosphate and electrons balance after every step of both ways", () => {
    for (const way of ONE) {
      for (let n = 0; n <= G.STEPS[way].length; n++) {
        const p = G.after(way, n);
        const { net, spent, made } = G.ledger(way, n);
        const at = `${way} ${n}`;
        assert.equal(G.carbons(p) + net.co2, 6, `${at}: carbon`);
        assert.equal(
          G.phosphates(p) + net.pi + net.atp + net.gtp,
          0,
          `${at}: phosphate`,
        );
        assert.equal(
          electrons(p) + 2 * net.nadh,
          way === "glycolysis" ? 24 : 20,
          `${at}: electrons`,
        );
        for (const k of ["atp", "gtp", "nadh", "pi", "co2"] as const) {
          assert.equal(made[k] - spent[k], net[k], `${at}: ${k}`);
        }
      }
    }
  });

  void test("ten steps down gain 2 ATP, eleven up spend 4 ATP and 2 GTP, and 2 NADH go across", () => {
    assert.deepEqual(G.WHOLE.glycolysis.net, {
      atp: 2,
      gtp: 0,
      nadh: 2,
      pi: -2,
      co2: 0,
    });
    assert.deepEqual(G.WHOLE.gluconeogenesis.net, {
      atp: -4,
      gtp: -2,
      nadh: -2,
      pi: 6,
      co2: 0,
    });
    assert.equal(G.after("glycolysis", 10).name, "pyruvate");
    assert.equal(G.after("gluconeogenesis", 11).name, "glucose");
    assert.equal(G.ROUND_TRIP, -4);
  });

  void test("seven steps are shared, with one enzyme for either way, and four enzymes go around the other three", () => {
    const shared = (way: "glycolysis" | "gluconeogenesis"): readonly G.Step[] =>
      G.STEPS[way].filter((s) => s.own !== true);
    const own = (way: "glycolysis" | "gluconeogenesis"): string[] =>
      G.STEPS[way].filter((s) => s.own === true).map((s) => s.enzyme);
    assert.deepEqual(
      shared("glycolysis").map((s) => s.enzyme),
      shared("gluconeogenesis")
        .map((s) => s.enzyme)
        .toReversed(),
    );
    assert.equal(shared("glycolysis").length, 7);
    assert.deepEqual(own("glycolysis"), [
      "hexokinase",
      "phosphofructokinase-1",
      "pyruvate kinase",
    ]);
    assert.deepEqual(own("gluconeogenesis"), [
      "pyruvate carboxylase",
      "PEPCK",
      "fructose 1,6-bisphosphatase",
      "glucose 6-phosphatase",
    ]);
    // Run back, a shared step undoes just what it did.
    const up = shared("gluconeogenesis").toReversed();
    for (const [i, s] of shared("glycolysis").entries()) {
      for (const k of ["atp", "gtp", "nadh", "pi", "co2"] as const) {
        assert.equal((s[k] ?? 0) + (up[i]![k] ?? 0), 0, `${s.enzyme} ${k}`);
      }
    }
    const all = written({ step: 3 }).replaceAll(/\s+/g, " ");
    for (const e of [...own("glycolysis"), ...own("gluconeogenesis")]) {
      assert.ok(all.replaceAll("- ", "-").includes(e), e);
    }
  });

  void test("the three steps that aren't shared are the three that let out most", () => {
    const by = G.LET_OUT.map((e, i) => [e, i] as const).toSorted(
      ([a], [b]) => b - a,
    );
    assert.deepEqual(
      by
        .slice(0, 3)
        .map(([, i]) => i)
        .toSorted((a, b) => a - b),
      G.GLYCOLYSIS.flatMap((s, i) => (s.own === true ? [i] : [])),
    );
    assert.equal(G.NEAR, 3.3);
    const bars = shapes({ step: 1 }, "energy", "bars").map((b) => span(b, 0));
    assert.equal(bars.length, 10);
    const base = Math.max(...bars.map(([a]) => a));
    const long = bars.map(([a, b]) => b - a);
    for (const [i, e] of G.LET_OUT.entries()) {
      assert.ok(
        Math.abs(long[i]! / long[0]! - Math.abs(e) / 33.5) < 0.005,
        `${i}`,
      );
      // What takes energy in points the other way.
      assert.equal(bars[i]![1] <= base + 1e-6, e > 0, `${i}`);
    }
    const says = written({ step: 1 }, "/energy");
    for (const e of ["34 kJ", "22 kJ", "17 kJ", "about 3 kJ at most"]) {
      assert.ok(says.includes(e), e);
    }
  });

  void test("beads and dots drawn are the molecule's, in the ladder and by itself", () => {
    for (const [i, p] of G.PLACES.entries()) {
      assert.equal(shapes({}, `m${i}`, "carbons").length, G.carbons(p), p.name);
      assert.equal(
        shapes({}, `m${i}`, "phosphates").length,
        G.phosphates(p),
        p.name,
      );
    }
    assert.equal(shapes({}, "mitochondrion", "carbons").length, 8);
    // Which carbon it is on is drawn too: the mutase moves it along by one.
    const [three, two, pep] = [7, 8, 9].map((i) => {
      const beads = shapes({}, `m${i}`, "carbons").map((b) => span(b, 0));
      const [low, high] = span(shapes({}, `m${i}`, "phosphates")[0]!, 0);
      return beads.findIndex(
        ([a, b]) => Math.abs((a + b) / 2 - (low + high) / 2) < 1e-6,
      );
    });
    assert.deepEqual([three, two, pep], [2, 1, 1]);
    for (const way of ONE) {
      for (const step of along(
        0,
        G.STEPS[way].length,
        G.STEPS[way].length * 4,
      )) {
        const p = G.after(way, G.done(step));
        const here = { way, step };
        assert.equal(shapes(here, "now", "carbons").length, G.carbons(p));
        assert.equal(shapes(here, "now", "phosphates").length, G.phosphates(p));
        const says = written(here, "/now");
        assert.ok(says.includes(`${G.carbons(p)} carbons`), name(here));
        assert.ok(says.includes(p.name), name(here));
        assert.ok(
          says.includes(
            `${G.phosphates(p) === 0 ? "no" : G.phosphates(p)} phosphate`,
          ),
          name(here),
        );
      }
    }
  });

  void test("what is written and drawn as spent and made is the count so far, at the thresholds too", () => {
    for (const way of ONE) {
      const n = G.STEPS[way].length;
      for (const step of [
        ...along(0, n, n),
        ...along(0.5, n - 0.5, n - 1),
        ...along(0.499, n - 0.501, n - 1),
      ]) {
        const here = { way, step };
        const l = G.ledger(way, G.done(step));
        const says = written(here, `/${way}Cost`);
        for (const k of ["atp", "gtp", "nadh"] as const) {
          assert.equal(
            shapes(here, `${way}Cost`, `${k}Coins`, "face").length,
            l.spent[k] + l.made[k],
            `${name(here)} ${k}`,
          );
          const verb = k === "nadh" ? "uses" : "spends";
          assert.equal(
            says.includes(`${verb} ${l.spent[k]} ${k.toUpperCase()}`),
            l.spent[k] > 0,
          );
          assert.equal(
            says.includes(`makes ${l.made[k]} ${k.toUpperCase()}`),
            l.made[k] > 0,
          );
        }
        const sum = G.worth(l.net);
        if (l.spent.atp + l.made.atp > 0) {
          assert.ok(
            says.includes(
              sum === 0
                ? ": even"
                : `: ${Math.abs(sum)} ${sum > 0 ? "gained" : "spent"}`,
            ),
            `${name(here)}: ${says}`,
          );
        } else {
          assert.match(says, /nothing spent yet/);
        }
        assert.equal(says.includes("in all"), G.done(step) === n, name(here));
      }
      // A step's line is said while it happens, and stays when it is done.
      for (let i = 1; i <= n; i++) {
        for (const step of [i - 0.9, i]) {
          assert.equal(subtitle({ way, step }), G.STEPS[way][i - 1]!.says);
          assert.ok(written({ way, step }).includes(`step ${i} of ${n}`));
        }
      }
    }
    // Where the drawing says so, ATP was spent, made or neither.
    for (const s of [...G.GLYCOLYSIS, ...G.GLUCONEOGENESIS]) {
      assert.equal(
        /ATP/.test(s.says),
        (s.atp ?? 0) !== 0 || /No ATP/.test(s.says),
        s.says,
      );
      assert.equal(/GTP/.test(s.says), (s.gtp ?? 0) !== 0, s.says);
      assert.equal(/NADH/.test(s.says), (s.nadh ?? 0) !== 0, s.says);
    }
  });

  void test("side by side, both costs are whole and say 2 gained and 6 spent", () => {
    assert.match(
      written({}, "/glycolysisCost"),
      /spends 2 ATP makes 4 ATP makes 2 NADH in all: 2 gained/,
    );
    assert.match(
      written({}, "/gluconeogenesisCost"),
      /spends 4 ATP spends 2 GTP uses 2 NADH in all: 6 spent/,
    );
    assert.match(subtitle({}), /6 spent, against 2 gained/);
    assert.ok(!drawnKeys(els({ step: 3 })).has("costs"));
  });

  void test("the way up goes in and out of the mitochondrion, and by itself past the three gaps", () => {
    const [ox, oy] = [0, 1].map((d) =>
      span(shapes({}, "mitochondrion", "even").flat(), d as 0 | 1),
    );
    const into = shapes({}, "gluconeogenesis", "own9", "in").flat();
    const back = shapes({}, "gluconeogenesis", "own9", "back").flat();
    assert.ok(span(into, 0)[1] > ox![0] && span(into, 0)[0] < ox![0]);
    assert.ok(span(back, 1)[0] < oy![1] && span(back, 1)[1] > oy![1]);
    // No line of the way down is where a line of the way up is.
    const down = span(shapes({}, "glycolysis").flat(), 0);
    const up = span(shapes({}, "gluconeogenesis").flat(), 0);
    assert.ok(down[1] < up[0]);
    assert.equal(of({ step: 2 }, "gluconeogenesis", "own9").length, 0);
    assert.ok(!drawnKeys(els({ step: 1 })).has("sharedSteps"));
  });

  void test("one way by itself is drawn in full just as far as it has come", () => {
    // Each of its own steps, by what draws it and the step that takes it.
    const own = {
      glycolysis: [
        ["own0", "line", 1],
        ["own2", "line", 3],
        ["own9", "line", 10],
      ],
      gluconeogenesis: [
        ["own9", "in", 1],
        ["own9", "back", 2],
        ["own2", "line", 9],
        ["own0", "line", 11],
      ],
    } as const;
    for (const way of ONE) {
      for (const step of along(0, G.STEPS[way].length, G.STEPS[way].length)) {
        const here = { way, step };
        for (const [part, line, by] of own[way]) {
          const [m] = of(here, way, part, line);
          assert.equal(
            (m!.opacity ?? 1) > 0.99,
            step >= by,
            `${name(here)} ${part} ${line}`,
          );
        }
        const p = G.after(way, step);
        const full = of(here, way)
          .filter((m) => /shared/.test(m.key) && !/toCome/.test(m.key))
          .flatMap((m) => outlines(m).flat());
        const at = G.HIGH[G.PLACES.indexOf(p)];
        if (full.length > 0 && at !== undefined) {
          const [low, high] = span(full, 1);
          const tip = way === "glycolysis" ? low : high;
          assert.ok(
            way === "glycolysis" ? tip > at - 0.2 : tip < at + 0.2,
            `${name(here)}: the line is at ${tip}, past ${at}`,
          );
        }
      }
    }
  });

  void test("the signal turns one way up and the other down, and its words follow at the exact places", () => {
    const wide = (p: Shown, part: string): number =>
      Math.max(...of(p, part, "way").map((m) => m.width ?? 0));
    let was = 0;
    for (const lever of along(0, G.LEVER.places, G.LEVER.places)) {
      const { down, up } = G.works(lever);
      assert.ok(down > was, "more of it, more of the way down");
      was = down;
      assert.ok(Math.abs(down + up - 1) < 1e-9);
      assert.ok(down > 0.05 && up > 0.05, "neither is ever quite off");
      assert.equal(
        G.leaning(lever),
        down > 0.75 ? "down" : up > 0.75 ? "up" : "both",
      );
    }
    for (const step of along(0, 2, 40)) {
      const p: Shown = { shows: "switch", step };
      const n = G.leverAt(step);
      assert.equal(shapes(p, "signal", "there").length, n, name(p));
      const lean = G.leaning(n);
      assert.match(
        subtitle(p),
        { both: /both at once/, down: /After a meal/, up: /Between meals/ }[
          lean
        ],
        name(p),
      );
      const says = written(p, "/when");
      assert.equal(
        /Sugar in the blood is high/.test(says),
        lean === "down" && says !== "",
        name(p),
      );
      assert.equal(/Glucagon is up/.test(says), lean === "up", name(p));
      assert.equal(
        wide(p, "glycolysis") > wide(p, "gluconeogenesis"),
        G.works(n).down > 0.5,
        name(p),
      );
    }
    const p: Shown = { shows: "switch", step: 0 };
    assert.equal(shapes(p, "roundTrip", "gained", "face").length, 2);
    assert.equal(shapes(p, "roundTrip", "atpCoins", "face").length, 6);
    assert.equal(shapes(p, "roundTrip", "gtpCoins", "face").length, 2);
    assert.match(
      written(p),
      /down: gains 2 up: spends 6 4 gone for each round/,
    );
  });

  void test("around between muscle and liver, six carbons stay six and the sums are the two ways'", () => {
    assert.deepEqual(
      [G.MUSCLE, G.LIVER],
      [
        { atp: 2, nadh: 0 },
        { atp: -4, gtp: -2, nadh: 0 },
      ],
    );
    // Lactate holds the electrons that glucose had: nothing is left over.
    assert.equal(electrons(G.LACTATE), electrons(G.PLACES[0]!));
    let was: string | undefined;
    const turns: number[] = [];
    for (const step of along(0, 4, 80)) {
      const p: Shown = { shows: "cori", step };
      const beads = shapes(p, "sixCarbons", "carbons");
      assert.equal(beads.length, 6, name(p));
      const says = /one glucose|two lactate/.exec(written(p))![0];
      const chains = shapes(p, "sixCarbons", "bonds").length;
      assert.ok(chains >= (says === "one glucose" ? 1 : 2), name(p));
      if (was !== undefined && says !== was) {
        turns.push(step);
      }
      was = says;
      const paid = shapes(p, "liverCost", "face").length;
      assert.ok(paid === 0 || paid === 6, name(p));
      assert.ok(shapes(p, "muscleGain", "face").length <= 2, name(p));
    }
    // It turns inside an organ: once in the muscle, and once in the liver.
    assert.equal(turns.length, 2);
    for (const [i, step] of turns.entries()) {
      const beads = shapes(
        { shows: "cori", step },
        "sixCarbons",
        "carbons",
      ).flat();
      const x = (span(beads, 0)[0] + span(beads, 0)[1]) / 2;
      const y = (span(beads, 1)[0] + span(beads, 1)[1]) / 2;
      assert.ok(Math.abs(x - [-5.3, 5.3][i]!) < 0.1, `${step}: ${x}`);
      assert.ok(y > -1.75 && y < 1.55, `${step}: ${y}`);
    }
    const all = written({ shows: "cori" });
    for (const s of [
      "+2 ATP",
      "−4 ATP,",
      "−2 GTP",
      "2 − 6 = −4",
      "NADH comes out even",
    ]) {
      assert.ok(all.includes(s), s);
    }
  });

  void test("fatty acids come in and go out again, and reach no step of the way up", () => {
    assert.equal(G.ACETYL.in, G.ACETYL.off);
    const p: Shown = { shows: "from" };
    assert.equal(shapes(p, "fattyAcids", "carbonsIn").length, 2);
    assert.equal(shapes(p, "fattyAcids", "carbonsOff").length, 2);
    const stops = span(shapes(p, "stops").flat(), 0);
    assert.ok(span(shapes(p, "fattyAcids").flat(), 0)[1] < stops[0]);
    for (const [part, to] of [
      ["lactate", ["pyruvate"]],
      ["aminoAcids", ["oxaloacetate", "pyruvate"]],
      ["glycerol", ["triose"]],
    ] as const) {
      for (const [i, stop] of to.entries()) {
        const line = shapes(p, part, `to${i}`).flat();
        const tip = line.reduce((a, b) => (b[0] > a[0] ? b : a));
        const box = shapes(p, "stops", stop, "even").flat();
        assert.ok(tip[0] > stops[0] - 0.25 && tip[0] < stops[0] + 0.05, part);
        assert.ok(
          tip[1] > span(box, 1)[0] && tip[1] < span(box, 1)[1],
          `${part} ${stop}`,
        );
      }
    }
  });

  void test("it says what isn't counted, who it was seen in and what isn't settled, and gives no advice", () => {
    assert.match(
      written({}),
      /Net counts, for one glucose\. NADH isn't turned into ATP here/,
    );
    assert.match(
      written({}),
      /moving things between parts of the cell isn't counted/,
    );
    // Each note comes with what it is about.
    assert.doesNotMatch(written({ step: 0 }), /energy|Net counts/);
    assert.match(written({ step: 1 }), /The energy is for one mole/);
    assert.doesNotMatch(written({ step: 3 }), /Net counts/);
    assert.match(written({ shows: "switch" }), /Seen in human liver cells/);
    assert.match(
      written({ shows: "switch" }),
      /How much is drawn here is an example/,
    );
    assert.match(
      written({ shows: "cori" }),
      /In six people .* about 18% .* how to measure it is debated/,
    );
    assert.match(
      written({ shows: "from" }),
      /Most fatty acids give no net glucose/,
    );
    assert.match(written({ shows: "from" }), /Whether it does isn't settled/);
    assert.doesNotMatch(written({ shows: "from", step: 2 }), /[Ff]atty/);
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\b(you|your|doctor|drugs?|medicines?|metformin|diet|fasting|diabet\w+|healthier|weight)\b/i,
        name(p),
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = G.SUGAR_BOUNDS;
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        name(p),
      );
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${name(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, at] of Object.entries(G.sugarAnchors(build(p)))) {
        const close = shapes(p, part)
          .flatMap((o) => o.slice(1).map((q, i) => toLine(at, o[i]!, q)))
          .reduce((a, b) => Math.min(a, b), Infinity);
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.2, `${name(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches or runs on into another, or into a coin, at any whole step", () => {
    for (const p of WHOLE) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = ["face", "carbons", "phosphates", "bars", "there"].flatMap(
        (k) =>
          shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
          // Two labels side by side are read as one if they are close.
          const gap = b.key.startsWith("/") ? 0.13 : 0;
          assert.ok(
            a.x[1] + gap < b.x[0] ||
              b.x[1] + gap < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const v of VIEWS) {
      for (const n of [-0.1, last(v) + 0.1]) {
        const [why = ""] = issues(draw(USE, { ...v, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last(v)}.*not ${n}`));
      }
    }
    const [why = ""] = issues(draw(USE, { shows: "cori", way: "glycolysis" }));
    assert.match(why, /"way" goes with "shows": "paths"/);
    for (const p of WHOLE) {
      const here = drawnKeys(els(p));
      const absent = G.Gluconeogenesis.absent!(
        G.Gluconeogenesis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(paths|switch|cori|from)"/.exec(how)![1] as G.SugarView;
        const step = / step (\d)/.exec(how)?.[1];
        const there: Shown = {
          shows,
          ...(step === undefined ? {} : { step: Number(step) }),
        };
        assert.ok(drawnKeys(els(there)).has(part), `${part}: ${how}`);
      }
    }
  });
});
