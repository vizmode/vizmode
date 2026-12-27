/**
 * Cystic fibrosis (cystic-fibrosis.ts): chloride goes out of the airway's
 * cells and into the sweat duct's wall by the same door, and none is made
 * or lost; dots, bars and pairs are the numbers written beside them; what
 * was seen in pigs is said to be; and nothing drawn is advice, a medicine
 * or a forecast.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as M from "../src/cystic-fibrosis.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "CysticFibrosis";
type Shown = Partial<M.CfBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "channel"];
const steps = (shows: M.CfView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.CF_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.CF_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.CfBuild => ({
  shows: "channel",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawCf(build(p));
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

void suite("cystic fibrosis", { concurrency: false }, () => {
  void test("in the airway chloride goes out by the doors there are, and none is made or lost", () => {
    const l = { x: 0, top: 0, wide: 1.4 };
    for (const [doors, out] of [
      [M.WITH.working, M.WITH.working.length * M.OUT.by],
      [M.WITH.few, M.WITH.few.length * M.OUT.by],
    ] as const) {
      const above = (t: number): number =>
        M.chlorideAt(l, doors, t).filter((v) => v[1] > l.top).length;
      assert.equal(above(0), 0);
      assert.equal(above(1), out);
      assert.equal(above(3), out);
      for (const t of [0, 0.3, 0.6, 1]) {
        assert.equal(
          M.chlorideAt(l, doors, t).length,
          M.CELLS * M.OUT.each,
          "none is lost",
        );
      }
    }
    for (const side of ["working", "few"] as const) {
      const doors = shapes({ step: 0 }, side, "doors", "halves").length / 2;
      assert.equal(doors, M.WITH[side].length, side);
    }
    // The liquid is lower with too little, and its cilia lie down.
    const top = (side: string, what: string): number =>
      span(shapes({}, side, what).flat(), 1)[1];
    assert.ok(top("few", "liquid") < top("working", "liquid"));
    assert.ok(top("few", "cilia") < top("working", "cilia"));
    // Mucus is swept along on one side, and stays on the other.
    const at = (step: number, side: string): number =>
      span(shapes({ step }, side, "specks").flat(), 0)[0];
    assert.ok(at(3, "working") > at(2, "working") + 1);
    assert.ok(near(at(3, "few"), at(2, "few"), 1e-3));
    assert.match(written({}, "/lack/"), /still debated/);
  });

  void test("in the sweat duct chloride goes in, and what is left is the strength written", () => {
    for (const side of ["working", "few"] as const) {
      const [left, right] = span(
        shapes({ shows: "sweat" }, side, "ductWall")
          .flat()
          .filter((v) => v[1] > 0.5),
        0,
      );
      const inside = (v: Vec): boolean => v[0] > left && v[0] < right;
      const start = M.sweatAt(side, 0);
      const end = M.sweatAt(side, 1);
      assert.equal(start.length, M.SWEAT.made);
      assert.equal(end.length, M.SWEAT.made);
      const taken = end.filter((v) => v[1] < 1.8);
      assert.equal(taken.length, M.TAKEN[side]);
      assert.ok(
        taken.every((v) => !inside(v)),
        "into the body, by the wall",
      );
      const strength = (M.SWEAT.made - M.TAKEN[side]) * M.SWEAT.each;
      assert.match(
        written({ shows: "sweat" }, `/${side}/strength/`),
        new RegExp(`^${strength} mmol/L$`),
      );
      assert.ok(
        side === "working" ? strength < M.TEST.usual : strength > M.TEST.cf,
      );
      // One goes in by each door drawn.
      const doors =
        shapes({ shows: "sweat" }, side, "doors", "halves").length / 2;
      assert.equal(doors, M.DUCT_DOORS[side].length);
      assert.equal(doors, M.TAKEN[side]);
    }
    // The two small pictures point the two ways.
    const mid = (part: string, d: 0 | 1): number => {
      const [a, b] = span(
        shapes({ shows: "sweat" }, "twoWays", part).flat(),
        d,
      );
      return (a + b) / 2;
    };
    assert.ok(mid("liquid", 1) > mid("cell", 1), "the liquid is over the cell");
    assert.ok(
      mid("sweat", 0) < mid("wall", 0),
      "the sweat is left of the wall",
    );
    const tip = (arrow: string, d: 0 | 1): number => {
      const ps = (part: string) =>
        shapes({ shows: "sweat" }, "twoWays", arrow, part).flat();
      return span(ps("tip"), d)[1] - span(ps("shaft"), d)[1];
    };
    assert.ok(tip("goesOut", 1) > 0, "out is up, into the liquid");
    assert.ok(tip("goesIn", 0) > 0, "in is right, into the wall");
    const said = written({ shows: "sweat" }, "/twoWays/");
    assert.match(said, /Airway: out.*Sweat duct: in/);
  });

  void test("each idea says what it was seen in, and what comes from pigs says so", () => {
    const at = (part: string) => written({ shows: "debate" }, `/${part}/`);
    assert.match(at("littleLiquid"), /Human airway cells in a dish/);
    assert.match(at("tiedMucus"), /^.*Newborn pigs with CF/);
    assert.match(at("concentrated"), /Pig airways and human ones.*could/);
    assert.match(at("acid"), /newborn pigs.*30 children.*no more acid/);
    for (const p of steps("debate", 1)) {
      assert.match(written(p, "/title"), /still debated/);
    }
    assert.match(written({ shows: "lungs" }), /Newborn pigs with CF failed/);
  });

  void test("over time the airway keeps its germs, swells, and is widened in one place", () => {
    const many = (step: number, ...k: string[]): number =>
      shapes({ shows: "lungs", step }, ...k).length;
    assert.equal(many(0, "germs"), 0);
    assert.equal(many(1, "germs"), M.GERMS);
    assert.equal(many(3, "germs"), M.GERMS);
    assert.equal(many(1, "whiteCells"), 0);
    assert.equal(many(2, "whiteCells", "bodies"), M.WHITE_AT.length);
    // Swelling narrows the way, and the damage widens it for good.
    assert.ok(near(M.halfAt(0, 1), M.halfAt(0.62, 1)));
    assert.ok(M.halfAt(0.62, 2) < M.halfAt(0.62, 1));
    assert.ok(M.halfAt(0.62, 3) > M.halfAt(0.62, 1));
    const p = { shows: "lungs" } as const;
    const [three, later] = M.WIDENED;
    assert.ok(
      near(
        wide(p, three.key, "bar") / wide(p, later.key, "bar"),
        three.share / later.share,
        1e-3,
      ),
    );
    for (const w of M.WIDENED) {
      assert.match(
        written(p, `/${w.key}/`),
        new RegExp(`${Math.round(w.share)}%`),
      );
    }
  });

  void test("the organs come one by one, and the share on enzymes is the one counted", () => {
    for (const p of steps("body", 1)) {
      const here = drawnKeys(els(p));
      for (const [i, o] of M.ORGANS.entries()) {
        assert.equal(here.has(o.key), i <= p.step!, `${name(p)} ${o.key}`);
      }
    }
    const said = written({ shows: "body" });
    assert.match(said, /80 in 100/);
    assert.equal(Math.round((100 * 8329) / 10424), 80);
    assert.match(said, /Sperm are still made/);
  });

  void test("the four pairs are every pair of the parents' copies, and one in four has both changed", () => {
    const pairs = [false, true].flatMap((a) =>
      [false, true].map((b) => [a, b]),
    );
    const key = (c: readonly boolean[]): string => c.map(String).join();
    assert.deepEqual(
      M.CHILDREN.map((c) => key(c.copies)).sort(),
      pairs.map(key).sort(),
    );
    const p = { shows: "inherited" } as const;
    for (const c of M.CHILDREN) {
      const changed = c.copies.filter(Boolean).length;
      assert.equal(shapes(p, c.key, "changed").length, changed);
      assert.equal(shapes(p, c.key, "works").length, 2 - changed);
      assert.match(written(p, `/${c.key}/`), /^1 in 4/);
      assert.equal(/\bCF\b/.test(written(p, `/${c.key}/`)), changed === 2);
    }
    // Each parent is a carrier, and gives one copy to each egg or sperm.
    for (const parent of ["oneParent", "otherParent"]) {
      assert.equal(shapes(p, parent, "changed").length, 1);
      assert.equal(shapes(p, parent, "works").length, 1);
    }
    const said = written(p);
    assert.match(said, /1 in 4 for each child anew/);
    assert.match(said, /not the odds in any family/);
    const { all, one, white, hispanic, black } = M.TESTED;
    assert.match(
      written(p, "/howMany/"),
      new RegExp(
        `${all.toLocaleString("en-US")}.*1 in ${one}.*1 in ${white}.*1 in ${hispanic}.*1 in ${black}`,
      ),
    );
  });

  void test("each kind of change has the doors it says, and no change does better than working", () => {
    const p = { shows: "kinds" } as const;
    const [working, ...changed] = M.KINDS;
    for (const k of M.KINDS) {
      const there = k.doors.filter((d) => d !== "missing").length;
      assert.equal(shapes(p, k.key, "surface", "halves").length / 2, there);
      assert.equal(shapes(p, k.key, "chloride").length, M.PER_KIND, k.key);
      const line = span(shapes(p, k.key, "membrane").flat(), 1)[1];
      const out = shapes(p, k.key, "chloride").filter(
        (o) => span(o, 1)[0] > line,
      ).length;
      assert.equal(out, k.out, k.key);
    }
    assert.ok(changed.every((k) => k.out < working!.out));
    assert.ok(
      changed
        .filter((k) => k.doors.every((d) => d === "missing"))
        .every((k) => k.out === 0),
    );
    assert.equal(shapes(p, "lost", "made").length, 0);
    assert.ok(shapes(p, "lost", "brokenDown").length > 0);
    assert.equal(shapes(p, "noneMade", "brokenDown").length, 0);
    const all = M.LISTED.reduce<number>((a, b) => a + b, 0);
    const none = M.LISTED.at(-1)!;
    const said = written(p);
    assert.match(
      said,
      new RegExp(
        `${none} of ${all.toLocaleString("en-US")} .*${Math.round((100 * none) / all)} in 100`,
      ),
    );
    assert.match(said, /don't suit every change/);
    assert.match(said, /don't undo damage/);
    assert.match(written({ ...p, step: 4 }), /more than one kind/);
  });

  void test("the years' bars are the ages written, and half of a hundred live past the last", () => {
    const p = { shows: "years" } as const;
    const tall = (key: string): number => {
      const [a, b] = span(shapes(p, key, "bar").flat(), 1);
      return b - a;
    };
    const one = tall("us2012") / 40;
    for (const b of [...M.US, ...M.UK]) {
      assert.ok(near(tall(b.key) / b.age, one, 1e-3), b.key);
      const says = "says" in b ? b.says : b.age.toFixed(1);
      assert.ok(written(p, `/${b.key}/age`) === says, b.key);
    }
    for (const b of M.UK) {
      assert.ok(b.low < b.age && b.age < b.high);
      const low = span(shapes(p, b.key, "below").flat(), 1)[0];
      const high = span(shapes(p, b.key, "above").flat(), 1)[1];
      assert.ok(near(high - low, (b.high - b.low) * M.SCALE.year, 0.04));
    }
    const past = shapes(p, "hundred", "past").length;
    assert.equal(past * 2, M.HUNDRED);
    assert.equal(shapes(p, "hundred", "notPast").length, past);
    const last = M.UK.at(-1)!;
    assert.match(
      written(p, "/hundred/"),
      new RegExp(`past ${Math.round(last.age)} .*decades earlier`),
    );
    assert.match(written(p, "/subtitle"), /says of no one how long/);
    assert.match(written(p), /The two are worked out differently/);
  });

  void test("nothing drawn is advice, a promise or a medicine's name", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\baim\b|optimal|\bcured?\b|healthier|\bsafe|recipe|benefit|caftor|suffer|victim/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.CF_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.CF_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.cfAnchors(build(p)))) {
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
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(lead|lines|skin)$/.test(key) &&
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
    for (const shows of M.CF_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.CysticFibrosis.absent!(
        M.CysticFibrosis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(channel|debate|lungs|body|sweat|inherited|kinds|years)"/.exec(
            how,
          )![1] as M.CfView;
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
