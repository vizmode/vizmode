/**
 * Apoptosis (apoptosis-pathways.ts): no cytochrome c comes from nowhere or
 * leaves but by a pore; one number says the whole balance; both ways end in
 * the same cutters; only the cell that needs the link waits for it; and the
 * cell that takes itself apart is never open, while the one beside it is.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as A from "../src/apoptosis-pathways.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "ApoptosisPathways";
type Shown = Partial<A.DeathBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const byStep = (shows: A.DeathView, n: number, more: Shown = {}): Shown[] =>
  along(0, A.LAST_OF[shows], n).map((step) => ({ shows, step, ...more }));
const ALL: readonly Shown[] = [
  ...A.DEATH_WAYS.flatMap((way) => byStep("ways", 20, { way })),
  ...byStep("link", 24),
  ...along(0, A.OPENERS, 48).map((openers): Shown => ({
    shows: "balance",
    openers,
  })),
  ...byStep("cell", 16),
  ...byStep("body", 8),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): A.DeathBuild => ({
  shows: "ways",
  step: A.LAST_OF[p.shows ?? "ways"],
  way: "both",
  openers: 10,
  ...p,
});
const els = (p: Shown): Element[] => A.drawDeath(build(p));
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
  const all = ps.map((p) => p[d]);
  return [Math.min(...all), Math.max(...all)];
};
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const lines = (all: readonly Element[], at = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    if (e.kind === "group") {
      return lines(e.children, key);
    }
    return e.kind === "text" ? [[key, String(e.text)]] : [];
  });
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" ");
const gap = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The dots of a part, each its middle. */
const spots = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).map(middle);
/** Where each cytochrome c is in "link", as drawn. */
const CYTO = ["cytochromeC", "all"] as const;

void suite("apoptosis", () => {
  void test("there are twelve cytochrome c all the way, and none appears, is lost or jumps", () => {
    for (const p of ALL.filter(
      (q) => !["cell", "body"].includes(q.shows ?? ""),
    )) {
      assert.equal(shapes(p, ...CYTO).length, A.CYTO, said(p));
    }
    const steps = along(0, 5, 9000);
    for (const way of A.DEATH_WAYS) {
      let before = A.waysAt(0, way).cytos;
      for (const step of steps) {
        const now = A.waysAt(step, way).cytos;
        for (const [i, c] of now.entries()) {
          assert.ok(gap(c, before[i]!) < 0.08, `${way} ${i} at ${step}`);
        }
        before = now;
      }
    }
    let before = along(0, 11, 11).map((i) => A.cytoAt(i, 0));
    for (const n of along(0, A.OPENERS, 24_000)) {
      const now = before.map((_, i) => A.cytoAt(i, n));
      for (const [i, c] of now.entries()) {
        assert.ok(gap(c, before[i]!) < 0.08, `${i} with ${n} openers`);
      }
      before = now;
    }
  });

  void test("none is outside until a pore is open, and each leaves by a pore", () => {
    const m = A.WAYS_MITO;
    for (const step of along(0, 1.4, 200)) {
      for (const c of A.waysAt(step, "both").cytos) {
        assert.ok(!A.outsideOf(m, c), `out at ${step}`);
      }
    }
    // Where each crosses the outer membrane is at one of the pores, and it is open then.
    let before = A.waysAt(0, "inside");
    let crossed = 0;
    for (const step of along(0, 5, 8000)) {
      const now = A.waysAt(step, "inside");
      for (const [i, c] of now.cytos.entries()) {
        if (A.outsideOf(m, c) !== A.outsideOf(m, before.cytos[i]!)) {
          crossed += 1;
          assert.ok(A.outsideOf(m, c), `${i} goes back in at ${step}`);
          assert.ok(now.open > 0.99, `${i} leaves a closed one at ${step}`);
          const by = m.pores.map((p) => {
            const a = p * 2 * Math.PI;
            return gap(c, [
              m.at[0] + m.a * Math.cos(a),
              m.at[1] + m.b * Math.sin(a),
            ]);
          });
          assert.ok(
            Math.min(...by) < 0.05,
            `${i} leaves by no pore at ${step}`,
          );
        }
      }
      before = now;
    }
    assert.equal(crossed, A.CYTO);
    // By the way from outside alone, in "ways", none ever leaves.
    for (const step of along(0, 5, 50)) {
      const { cytos } = A.waysAt(step, "outside");
      assert.ok(cytos.every((c) => !A.outsideOf(m, c)));
    }
  });

  void test("the wheel has seven arms, a cytochrome c at the end of each, and only then its caspase-9 is on", () => {
    const s = A.waysAt(3, "both");
    const tips = along(0, A.SPOKES - 1, A.SPOKES - 1).map((i) =>
      A.tipOf(A.WAYS_WHEEL, i),
    );
    assert.equal(tips.length, 7);
    for (const tip of tips) {
      assert.equal(s.cytos.filter((c) => gap(c, tip) < 1e-6).length, 1);
    }
    assert.equal(shapes({ step: 3 }, "wheel", "arms").length, 7);
    for (const step of along(0, 5, 500)) {
      const now = A.waysAt(step, "both");
      assert.ok(now.nine.on === 0 || now.made > 0.99, `${step}`);
    }
  });

  void test("one number says the balance: the scale, the pores, the count and the words", () => {
    for (const openers of along(0, A.OPENERS, 240)) {
      const p: Shown = { shows: "balance", openers };
      const out = spots(p, ...CYTO).filter(A.isOut).length;
      assert.equal(out, A.countOut(openers), said(p));
      const words = written(p);
      assert.match(words, new RegExp(`\\b${out} of ${A.CYTO}\\b`), said(p));
      const open = A.poresOf(openers)[0]! >= 1;
      const { state, line } = A.balanceSaid(openers);
      assert.equal(state === "Open", open, said(p));
      const some = out > 0 && out < A.CYTO;
      assert.equal(line.includes("is getting out"), some, said(p));
      assert.equal(line.includes("can get out"), open && out === 0, said(p));
      assert.ok(open || out === 0, `${said(p)}: out of a closed one`);
      // The openers on the scale are those said, and those switched on.
      const whole = Math.floor(openers + 1e-9);
      assert.equal(shapes(p, "scale", "openers").length, whole, said(p));
      assert.equal(shapes(p, "scale", "holders").length, A.HOLDERS);
      assert.match(words, new RegExp(`\\b${whole} openers?\\b`));
      assert.equal(shapes(p, "openers", "all").length, A.OPENERS);
      assert.equal(
        Math.sign(A.tiltOf(openers)),
        Math.sign(openers - A.HOLDERS),
      );
      // The outer membrane is in as many pieces as its open pores make.
      const gaps = A.poresOf(openers).filter((q) => q > 0.05).length;
      assert.equal(shapes(p, "membrane", "outer").length, 3);
      if (gaps === 0) {
        const xs = shapes(p, "membrane", "outer").map((s) => span(s, 0));
        assert.ok(xs.slice(1).every((x, i) => x[0] - xs[i]![1] < 0.03));
      }
    }
    // More openers never let less out, and each holder holds one.
    const counts = along(0, A.OPENERS, 600).map(A.countOut);
    assert.ok(counts.every((c, i) => i === 0 || c >= counts[i - 1]!));
    assert.equal(A.freeOf(A.HOLDERS), 0);
    assert.equal(A.countOut(A.HOLDERS + A.PER_PORE - 0.01), 0);
    assert.equal(A.countOut(A.OPENERS), A.CYTO);
    // The heavier side of the scale is the lower.
    for (const openers of [1, 11]) {
      const p: Shown = { shows: "balance", openers };
      const low = (k: string): number =>
        Math.min(...shapes(p, "scale", k).map((s) => span(s, 1)[0]));
      assert.equal(low("openers") < low("holders"), openers > A.HOLDERS);
    }
  });

  void test("either way ends in the same cutters, on only once a starter is, and then the cell is cut", () => {
    for (const way of A.DEATH_WAYS) {
      for (const step of along(0, 5, 500)) {
        const s = A.waysAt(step, way);
        const started = s.eights[0]!.on === 1 || s.nine.on === 1;
        const on = Math.max(...s.middle.map((c) => c.on));
        assert.ok(on === 0 || started, `${way} at ${step}`);
        assert.ok(s.cut === 0 || on === 1, `${way} cuts at ${step}`);
      }
      const last = A.waysAt(5, way);
      assert.deepEqual(last.middle, A.waysAt(5, "both").middle);
      assert.equal(last.cut, 1);
      // The one not taken is as it was at rest.
      assert.equal(last.eights[0]!.on, way === "inside" ? 0 : 1);
      assert.equal(last.nine.on, way === "outside" ? 0 : 1);
      const pieces = (step: number): number =>
        shapes({ way, step }, "proteins").length;
      assert.ok(pieces(5) > 3);
      assert.equal(
        drawnKeys(els({ way })).has("firstSwitch"),
        way !== "inside",
      );
      assert.equal(
        drawnKeys(els({ way })).has("secondSwitch"),
        way !== "outside",
      );
    }
  });

  void test("only the cell that needs the link waits for its mitochondrion", () => {
    for (const step of along(0, 3, 300)) {
      const [a, b] = [A.linkAt(step, "direct"), A.linkAt(step, "linked")];
      assert.deepEqual([a.bid, a.held, a.open], [0, 0, 0]);
      assert.ok(b.on === 0 || (b.made === 1 && b.held === 0), `${step}`);
      assert.ok(b.open === 0 || b.bid === 1, `opens before BID at ${step}`);
      assert.ok(b.out === 0 || b.open > 0.9, `leaks at ${step}`);
    }
    assert.equal(A.linkAt(1, "direct").on, 1);
    assert.equal(A.linkAt(2, "linked").on, 0);
    assert.equal(A.linkAt(3, "linked").on, 1);
    // Much caspase-8 on in the first, little in the second.
    const on = (id: string): number =>
      shapes({ shows: "link", step: 0 }, id, "caspase8", "jaws").length;
    assert.deepEqual([on("direct"), on("linked")], [3, 1]);
    const words = written({ shows: "link" });
    assert.match(words, /Shown in mice, and in cells grown in a lab/);
    assert.match(words, /Its mitochondria open as well/);
  });

  void test("the cell that takes itself apart is wrapped all the way, and nothing of it is outside a piece", () => {
    for (const step of along(0, 4, 32)) {
      const p: Shown = { shows: "cell", step };
      const d = A.dyingAt(step);
      const all = [d.middle, ...d.pieces];
      const within = (v: Vec): boolean =>
        all.some(([x, y, r]) => gap(v, [x, y]) <= r + 0.01);
      for (const k of ["dna", "beans"]) {
        for (const v of shapes(p, "apoptosis", k).flat()) {
          assert.ok(within(v), `${k} is loose at ${step}`);
        }
      }
    }
    // It shrinks, and the other swells; nothing leaks until that one tears.
    assert.ok(A.dyingAt(1).middle[2] < A.dyingAt(0).middle[2]);
    assert.ok(A.burstingAt(1).r > A.burstingAt(0).r);
    for (const step of along(0, 1.3, 10)) {
      assert.equal(of({ shows: "cell", step }, "spill").length, 0);
    }
    const { r } = A.burstingAt(4);
    const loose = spots({ shows: "cell" }, "spill").filter(
      (v) => gap(v, [3.88, 0]) > r,
    );
    assert.ok(loose.length > 15, `${loose.length}`);
    // At three the pieces are apart, and at four each is inside one that eats it.
    const { pieces, middle: m } = A.dyingAt(3);
    const apart = [m, ...pieces];
    for (const [i, a] of apart.entries()) {
      for (const b of apart.slice(i + 1)) {
        assert.ok(gap([a[0], a[1]], [b[0], b[1]]) > a[2] + b[2], `${i}`);
      }
    }
    const eaters = [0, 1].map((i) =>
      shapes({ shows: "cell" }, "eaters", `body${i}`).flat(),
    );
    for (const [x, y, size] of [A.dyingAt(4).middle, ...A.dyingAt(4).pieces]) {
      const held = eaters.some(
        (e) => Math.min(...e.map((v) => gap(v, [x, y]))) > size,
      );
      assert.ok(held, `${x}, ${y} isn't eaten`);
    }
  });

  void test("the webs draw back as their cells die, and the fingers don't change", () => {
    const fingers = (step: number): Vec[] =>
      shapes({ shows: "body", step }, "hand", "finger2").flat();
    assert.deepEqual(fingers(0), fingers(2));
    assert.ok(A.webAt(0) > 0.95 && A.webAt(2) < 0.55);
    assert.equal(of({ shows: "body", step: 0 }, "webCells").length, 0);
    assert.ok(of({ shows: "body", step: 1 }, "webCells").length > 0);
    assert.equal(of({ shows: "body", step: 2 }, "webCells").length, 0);
  });

  void test("it says what is hedged, and gives no advice", () => {
    assert.match(written({ shows: "balance" }), /still debated/);
    assert.match(
      written({ way: "outside" }),
      /In life the mitochondrion opens as well/,
    );
    assert.match(written({ shows: "cell" }), /Usually quiet, not always/);
    assert.match(written({ shows: "cell" }), /other orderly ways/);
    const body = written({ shows: "body" });
    assert.match(body, /"Either too little or too much"/);
    assert.match(body, /known mostly from mice and chicks/);
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\b(you|your|doctor|drugs?|medicines?|treatments?|cure|symptoms?)\b/i,
        said(p),
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = A.DEATH_BOUNDS;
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
      for (const [part, at] of Object.entries(A.deathAnchors(build(p)))) {
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => gap(q, at)),
        );
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.2, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another, or what it stands by, at any whole step", () => {
    const states = [
      ...A.DEATH_WAYS.flatMap((way) => byStep("ways", 5, { way })),
      ...byStep("link", 3),
      ...along(0, 12, 12).map((openers): Shown => ({
        shows: "balance",
        openers,
      })),
      ...byStep("cell", 4),
      ...byStep("body", 2),
    ];
    for (const p of states) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = [
        "off",
        "all",
        "arms",
        "strands",
        "way",
        "clamps",
        "whole",
        "bits",
        "goes",
        "stays",
      ].flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
          // A slanting arrow's box is far wider than its ink.
          if (b.key === "way") {
            continue;
          }
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of ["ways", "link", "cell", "body"] as const) {
      const last = A.LAST_OF[shows];
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`"${shows}".*to ${last}.*not ${n}`));
      }
    }
    for (const openers of [-1, 13]) {
      const [why = ""] = issues(draw(USE, { shows: "balance", openers }));
      assert.match(why, /"openers" goes from 0 to 12/);
    }
    const [why = ""] = issues(draw(USE, { shows: "balance", step: 1 }));
    assert.match(why, /goes by "openers"/);
    for (const p of [
      { step: 0 },
      { way: "inside" },
      { way: "outside" },
      { shows: "link" },
      { shows: "balance" },
      { shows: "cell", step: 0 },
      { shows: "body" },
    ] as Shown[]) {
      const here = drawnKeys(els(p));
      const absent = A.ApoptosisPathways.absent!(
        A.ApoptosisPathways.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${said(p)} ${part}`);
        const shows = /"(ways|link|balance|cell|body)"/.exec(
          how,
        )![1] as A.DeathView;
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
