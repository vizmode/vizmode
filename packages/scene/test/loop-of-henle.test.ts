/**
 * The loop of Henle (loop-of-henle.ts): water and salt that leave one place
 * arrive in another, in every round and every share of one; every number
 * written is the model's; the gradient comes of the rounds alone; and the
 * duct and the blood lose nothing either.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as L from "../src/loop-of-henle.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "LoopOfHenle";
type Shown = Partial<L.LoopBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const byStep = (shows: L.LoopView, n: number): Shown[] =>
  along(0, L.LAST_OF[shows], n).map((step) => ({ shows, step }));
const inRounds = (n: number): Shown[] =>
  along(0, L.ROUNDS, n).map((rounds) => ({ shows: "rounds", rounds }));
const ALL: readonly Shown[] = [
  ...byStep("whole", 20),
  ...inRounds(L.ROUNDS * 4),
  ...byStep("duct", 24),
  ...byStep("vessels", 24),
];
const WHOLE: readonly Shown[] = [
  ...byStep("whole", 5),
  ...inRounds(L.ROUNDS),
  ...byStep("duct", 3),
  ...byStep("vessels", 2),
];
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): L.LoopBuild => ({
  shows: "whole",
  step: L.LAST_OF[p.shows ?? "whole"],
  rounds: L.ROUNDS,
  ...p,
});
const els = (p: Shown): Element[] => L.drawLoop(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const key = name(p);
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
const word = (p: Shown, end: string): string => {
  const found = lines(els(p)).find(([key]) => key.endsWith(end));
  assert.ok(found, `${name(p)}: no ${end}`);
  return found[1];
};
const gap = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far a point is from a straight line between two others. */
const toLine = (p: Vec, a: Vec, b: Vec): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const long = dx * dx + dy * dy;
  const t =
    long === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / long),
        );
  return gap(p, [a[0] + dx * t, a[1] + dy * t]);
};
const near = (a: number, b: number, why: string): void =>
  assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a}, not ${b}`);
const rows = Array.from({ length: L.LEVELS }, (_, i) => i);
const total = (hs: readonly L.Held[], k: keyof L.Held): number =>
  hs.reduce((n, h) => n + h[k], 0);

void suite("the loop of Henle", () => {
  void test("no water and no salt is made or lost, at any point of any round", () => {
    const start = [...L.EVEN.down, ...L.EVEN.tissue, ...L.EVEN.up];
    for (const count of along(0, L.ROUNDS, L.ROUNDS * 40)) {
      const { state: m } = L.roundsAt(count);
      for (const k of ["water", "salt"] as const) {
        const held = total([...m.down, ...m.tissue, ...m.up], k);
        near(
          held + m.left[k] + m.blood[k],
          total(start, k) + m.came[k],
          `${k} after ${count}`,
        );
      }
      for (const h of [...m.down, ...m.tissue, ...m.up]) {
        assert.ok(h.water > 0 && h.salt > 0, `an empty place at ${count}`);
      }
    }
  });

  void test("what leaves one place arrives in the next, level by level", () => {
    for (const { before, given } of L.allRounds()) {
      for (const share of [0.3, 1]) {
        const m = L.worked(before, given, share);
        let [water, salt] = [0, 0];
        for (const i of rows) {
          const g = given[i]!;
          // The limb going down gives water and no salt; the thick one salt and no water.
          assert.equal(m.down[i]!.salt, before.down[i]!.salt);
          assert.equal(m.up[i]!.water, before.up[i]!.water);
          const out = before.down[i]!.water - m.down[i]!.water;
          const pumped = before.up[i]!.salt - m.up[i]!.salt;
          assert.ok(out >= 0 && pumped >= 0);
          near(
            out,
            m.tissue[i]!.water -
              before.tissue[i]!.water +
              g.toBlood.water * share,
            `water at ${i}`,
          );
          near(
            pumped,
            m.tissue[i]!.salt - before.tissue[i]!.salt + g.toBlood.salt * share,
            `salt at ${i}`,
          );
          water += g.toBlood.water * share;
          salt += g.toBlood.salt * share;
        }
        near(m.blood.water - before.blood.water, water, "the blood's water");
        near(m.blood.salt - before.blood.salt, salt, "the blood's salt");
      }
    }
  });

  void test("the 200 from side to side is all that is given, and the rest comes of it", () => {
    let bottom = L.BLOOD;
    for (const [k, { after }] of L.allRounds().entries()) {
      const c = after.tissue.map(L.strength);
      for (const i of rows) {
        near(c[i]! - L.strength(after.up[i]!), L.STEP, `round ${k + 1}, ${i}`);
        near(c[i]!, L.strength(after.down[i]!), `round ${k + 1}, ${i}`);
        assert.ok(i === 0 || c[i]! >= c[i - 1]! - 1e-6);
      }
      assert.ok(c.at(-1)! > bottom, `round ${k + 1} is no deeper`);
      bottom = c.at(-1)!;
    }
    // The pump by itself gets no further, and makes nothing from top to bottom.
    const one = L.allRounds()[0]!.after;
    const [top, foot] = L.endsAfter(1);
    near(top, foot, "after one round");
    for (const i of rows) {
      const more = L.givenAt(one.down[i]!, one.tissue[i]!, one.up[i]!);
      assert.ok(more.salt < 1e-6 && more.water < 1e-6);
    }
    // It ends near the 600 that is measured, which nothing here was set to.
    assert.ok(Math.abs(bottom - L.OUTER) < 0.06 * L.OUTER);
    assert.ok(L.settled(L.ROUNDS) && !L.settled(L.ROUNDS / 2));
    // And what leaves the loop is weaker than blood.
    assert.ok(L.strength(L.allRounds().at(-1)!.after.up[0]!) < L.BLOOD / 2);
  });

  void test("every number written in the rounds is the model's", () => {
    for (const p of inRounds(L.ROUNDS * 8)) {
      const { state } = L.roundsAt(p.rounds!);
      const numbers = new Map(
        lines(els(p))
          .filter(([key]) => key.includes("/numbers/"))
          .map(([key, s]) => [key.split("/").at(-1)!, s]),
      );
      for (const i of rows) {
        assert.equal(
          numbers.get(`t${i}`),
          L.said(L.strength(state.tissue[i]!)),
        );
        assert.equal(
          numbers.get(`p${L.LEVELS + i}`),
          L.said(L.strength(state.up[L.LEVELS - 1 - i]!)),
        );
        const down = numbers.get(`p${i}`);
        assert.ok(
          down === L.said(L.strength(state.down[i]!)) ||
            (i === 0 && down === undefined),
          name(p),
        );
      }
    }
  });

  void test("the words over the rounds say what is under them, at each whole round and between", () => {
    for (let k = 0; k <= L.ROUNDS; k++) {
      const p: Shown = { shows: "rounds", rounds: k };
      const line = word(p, "/subtitle");
      const [top, foot] = [
        Number(word(p, "/numbers/t0")),
        Number(word(p, `/numbers/t${L.LEVELS - 1}`)),
      ];
      const told = /(\d+) from top to bottom/.exec(line)?.[1];
      assert.equal(told, k < 2 ? undefined : String(foot - top), line);
      assert.equal(line.includes("nothing yet from top"), k === 1);
      assert.equal(line.includes("An even start"), k === 0);
      assert.equal(line.includes("settled"), k > 0 && L.settled(k), line);
      if (k > 0) {
        assert.match(line, new RegExp(`${L.STEP} from side to side`));
        assert.equal(
          word(p, "/outSaid0"),
          `out: ${word(p, `/numbers/p${2 * L.LEVELS - 1}`)}`,
        );
        assert.match(word(p, "/title"), new RegExp(`round ${k}$`));
      }
      if (k >= 2) {
        assert.equal(word(p, "/bottomSaid"), `bottom: ${foot}`);
        assert.equal(word(p, "/topSaid"), `top: ${top}`);
      }
      // On the way to the next, no number is claimed that isn't there yet.
      for (const t of [1e-3, 0.5, 0.999]) {
        if (k < L.ROUNDS) {
          assert.doesNotMatch(L.roundSaid(k + t), /\d from top to bottom/);
        }
      }
    }
  });

  void test("the duct's 24 dots are all there at every step, and the count is of those still in it", () => {
    for (const adh of [true, false]) {
      const id = adh ? "withADH" : "withoutADH";
      let before = L.dotsAt(0, adh);
      for (const step of along(0, 3, 3000)) {
        const now = L.dotsAt(step, adh);
        assert.equal(now.length, L.WATER);
        for (const [i, d] of now.entries()) {
          assert.ok(gap(d.at, before[i]!.at) < 0.05, `${id} ${i} at ${step}`);
          assert.ok(d.out >= before[i]!.out - 1e-9, `${id} ${i} comes back`);
          assert.ok(adh || d.out === 0, `${i} leaves with no ADH`);
        }
        before = now;
      }
      for (const p of byStep("duct", 24)) {
        const left = L.inDuct(p.step!, adh);
        const c = L.said((L.BLOOD * L.SOLUTE) / left);
        assert.equal(
          word(p, `/${id}/count`),
          `${left} left, ${L.WATER - left} in the blood: ${c} mOsm/kg`,
        );
        assert.equal(shapes(p, id, "water").length, L.WATER, name(p));
        const solute = shapes(p, id, "dissolved").map((s) =>
          s[0]!.map((v) => v.toFixed(2)).join(),
        );
        assert.equal(new Set(solute).size, L.SOLUTE, name(p));
      }
    }
    // With ADH it comes to what is around it at every stop, and never past.
    for (const [stop, around] of L.AROUND.entries()) {
      if (stop > 0) {
        near(L.ductStrength(L.inDuct(stop, true)), around, `stop ${stop}`);
      }
    }
    assert.equal(L.ductStrength(L.inDuct(3, false)), 100);
  });

  void test("the blood gains what the tissue gives, and going back up gives most of it back", () => {
    for (const run of [L.HAIRPIN, L.STRAIGHT]) {
      const { picked, back, off } = L.tally(run);
      near(picked - back, off, "what it carries off");
      let c = L.BLOOD;
      for (const [i, t] of run.took.entries()) {
        c += t;
        near(run.after[i]!, c, `level ${i}`);
      }
    }
    const [there, through] = [L.tally(L.HAIRPIN), L.tally(L.STRAIGHT)];
    assert.ok(there.back > there.picked / 2);
    assert.ok(there.off < through.off / 4);
    const p: Shown = { shows: "vessels" };
    // What is written adds up as it is written.
    const [a, b, c] = (word(p, "/hairpin/tally").match(/\d+/g) ?? []).map(
      Number,
    );
    assert.equal(a! - b!, c);
    assert.match(word(p, "/straight/tally"), /up 726, .* off 726$/);
    for (const q of byStep("vessels", 24)) {
      for (const [id, run] of [
        ["hairpin", L.HAIRPIN],
        ["straight", L.STRAIGHT],
      ] as const) {
        const n = L.passedAt(q.step!, id === "hairpin");
        for (const [i, v] of run.after.entries()) {
          const at = lines(els(q)).find(([k]) =>
            k.endsWith(`/${id}/vessel/n${i}`),
          );
          assert.equal(at?.[1], i < n ? L.said(v) : undefined, name(q));
        }
      }
    }
  });

  void test("each step of the whole draws what it says, and nothing before it is said", () => {
    const seen = (step: number): Set<string> => drawnKeys(els({ step }));
    for (const [key, from] of [
      ["salt", 1],
      ["water", 2],
      ["ductWater", 4],
      ["urea", 4],
      ["bloodFlow", 5],
    ] as const) {
      for (let step = 0; step <= 5; step++) {
        assert.equal(seen(step).has(key), step >= from, `${key} at ${step}`);
      }
    }
    assert.doesNotMatch(written({ step: 0 }), /pumps salt|lets water|600/);
    assert.match(written({ step: 3 }), /600/);
    // Water leaves deeper only once the tissue is concentrated there, and
    // the outer medulla is first tinted as one round would leave it.
    const deeper = (step: number) =>
      ["out0", "out1", "out2", "out3"].filter((k) =>
        JSON.stringify(els({ step })).includes(`"${k}"`),
      ).length;
    assert.deepEqual([1, 2, 3].map(deeper), [0, 2, 4]);
    assert.equal(
      L.SALTED,
      Math.round(L.strength(L.roundsAt(1).state.tissue[0]!)),
    );
    // The tissue is measured to be blood's 300, 600 and 1,200, and between them it only rises.
    let before = 0;
    for (const y of along(L.DEEP.top, L.DEEP.tip, 60)) {
      assert.ok(L.tissueAt(y) >= before);
      before = L.tissueAt(y);
    }
    near(L.tissueAt(L.DEEP.outer), L.OUTER, "the outer medulla's foot");
    near(L.tissueAt(L.DEEP.tip), L.INNER, "the tip");
  });

  void test("it says what isn't known and whose the numbers are, and gives no advice", () => {
    const all = written({});
    assert.match(
      all,
      /no pump\. How the tissue here gets so concentrated is still unsolved/,
    );
    assert.match(all, /a person's urine reaches; a rat's, about 3,000/);
    assert.match(all, /urea/);
    const rounds = written({ shows: "rounds" });
    assert.match(rounds, /not in rounds/);
    assert.match(rounds, /Only the outer medulla/);
    assert.match(rounds, /some doubt this is the whole story/);
    assert.match(rounds, /the 200 is an example/);
    assert.match(written({ shows: "duct" }), /urea isn't counted/);
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\b(you|your|doctor|drugs?|medicines?|drink|diuretics?|pressure|hormones?)\b/i,
        name(p),
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = L.LOOP_BOUNDS;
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
      for (const [part, at] of Object.entries(L.loopAnchors(build(p)))) {
        const close = Math.min(
          ...shapes(p, part).flatMap((o) =>
            o.slice(1).map((q, i) => toLine(at, o[i]!, q)),
          ),
        );
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.2, `${name(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another, or an arrow or a dot, at any whole step", () => {
    for (const p of WHOLE) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = [
        "salt",
        "water",
        "ductWater",
        "urea",
        "flow",
        "dissolved",
        "bottoms",
        "tops",
      ].flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of ["whole", "duct", "vessels"] as const) {
      const last = L.LAST_OF[shows];
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`"${shows}".*to ${last}.*not ${n}`));
      }
    }
    for (const rounds of [-1, L.ROUNDS + 1]) {
      const [why = ""] = issues(draw(USE, { shows: "rounds", rounds }));
      assert.match(why, new RegExp(`"rounds" goes from 0 to ${L.ROUNDS}`));
    }
    const [why = ""] = issues(draw(USE, { shows: "rounds", step: 1 }));
    assert.match(why, /goes by "rounds"/);
    for (const p of WHOLE) {
      const here = drawnKeys(els(p));
      const absent = L.LoopOfHenle.absent!(
        L.LoopOfHenle.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(whole|rounds|duct|vessels)"/.exec(
          how,
        )![1] as L.LoopView;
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
