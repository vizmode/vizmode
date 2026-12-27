/**
 * Autoimmune disease (autoimmune.ts): the cells drawn are the counts
 * given at every step, only the germ's panel comes to rest, what slips
 * through the thymus is what turns up in the blood, bars and dots are as
 * long or as many as the numbers beside them, and nothing drawn reads as
 * advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/autoimmune.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "AutoimmuneDisease";
type Shown = Partial<M.AutoimmuneBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "attack"];
const steps = (shows: M.AutoimmuneView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.AUTOIMMUNE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.AUTOIMMUNE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.AutoimmuneBuild => ({
  shows: "attack",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawAutoimmune(build(p));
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

void suite("autoimmune disease", { concurrency: false }, () => {
  void test("the cells drawn are the counts, and only the germ's attack ends", () => {
    for (const p of steps("attack", 1)) {
      const t = p.step!;
      for (const panel of ["germ", "own"] as const) {
        const { tCells, gone, held } = M.ATTACK[panel];
        assert.equal(shapes(p, panel, "tCells", "body").length, tCells[t]);
        assert.equal(M.cellsAt(panel, t), tCells[t]);
        const lost = (gone[t] as readonly number[]).length;
        assert.equal(shapes(p, panel, "lost", "ring").length > 0, lost > 0);
        assert.equal(
          shapes(p, panel, "body").length - tCells[t]!,
          10 - lost,
          `${name(p)} ${panel}`,
        );
        const sick = (held as readonly number[]).filter(
          (i) => t < 3 && !(gone[t] as readonly number[]).includes(i),
        ).length;
        assert.equal(shapes(p, panel, "germs").length, 4 * sick);
      }
    }
    const { germ, own } = M.ATTACK;
    assert.deepEqual(germ.gone[3], []);
    // Only cells that hold the germ are killed on its side.
    const held: readonly number[] = germ.held;
    assert.ok(germ.gone.flat().every((i) => held.includes(i)));
    assert.ok(germ.tCells[3] < germ.tCells[1]);
    assert.ok(own.tCells.every((n, i) => i === 0 || n >= own.tCells[i - 1]!));
    assert.ok(
      own.gone.every((g, i) => i === 0 || g.length > own.gone[i - 1]!.length),
    );
    for (let t = 0; t <= 3; t += 0.05) {
      const [a, b] = [M.cellsAt("germ", t), M.cellsAt("own", t)];
      assert.ok(a > 0.9 && a < 6.1 && b > 0.9 && b < 6.1);
    }
    assert.match(written({ shows: "attack" }), /examples, not counts/);
    assert.match(written({ shows: "attack" }), /minority/);
  });

  void test("who leaves the thymus is who wasn't removed, and some that fit the body's own do", () => {
    const of = (fate: string): number =>
      M.TESTED.filter((c) => c.fate === fate).length;
    const young = (step: number): number =>
      shapes({ shows: "sorting", step }, "young", "body").length;
    const all = M.TESTED.length;
    assert.deepEqual(
      [0, 1, 2, 3].map(young),
      [all, all - of("weak"), all - of("weak") - of("removed")].concat(
        all - of("weak") - of("removed"),
      ),
    );
    assert.ok(of("weak") > of("kept") && of("removed") > of("slips"));
    assert.ok(of("slips") > 0 && of("holds") > 0);
    // Those that hold a piece hard are the ones that fit the body's own.
    const blood = span(shapes({ shows: "sorting" }, "blood").flat(), 1);
    const inBlood = shapes({ shows: "sorting" }, "young").flat();
    assert.ok(inBlood.every((q) => q[1] > blood[0] && q[1] < blood[1]));
    const end = written({ shows: "sorting" });
    assert.match(end, /Seen in mice.*90 in 100/);
    assert.match(end, /Seen in healthy people/);
    assert.match(end, /More are drawn as kept here than truly are/);
  });

  void test("a T cell is held back until its check fails", () => {
    const reach = (step: number, key: string): number =>
      span(shapes({ shows: "checks", step }, key, "tCell").flat(), 0)[1];
    const cell = (key: string): number =>
      span(shapes({ shows: "checks" }, key, "target", "body").flat(), 0)[0];
    for (const key of ["secondSignal", "brakes", "regulatory"]) {
      assert.ok(reach(2, key) < cell(key) - 0.3, key);
      assert.ok(reach(3, key) > cell(key), key);
    }
    const at = (step: number): ReadonlySet<string> =>
      drawnKeys(els({ shows: "checks", step }));
    assert.ok(at(2).has("brake") && !at(3).has("brake"));
    assert.ok(at(2).has("hold") && !at(3).has("hold"));
    assert.ok(!at(2).has("signal") && at(3).has("signal"));
  });

  void test("the places come one by one, and multiple sclerosis is only named", () => {
    for (const p of steps("places", 1)) {
      const here = drawnKeys(els(p));
      for (const [i, place] of M.PLACES.entries()) {
        assert.equal(here.has(place.key), i <= p.step!, `${name(p)} ${i}`);
      }
    }
    assert.match(written({ shows: "places" }), /multiple sclerosis/);
  });

  void test("the twins' bars and the people with the genes are the numbers written", () => {
    const p = { shows: "why" } as const;
    const each = wide(p, "celiacTwins", "bar") / M.TWINS[0].same;
    for (const d of M.TWINS) {
      assert.ok(near(wide(p, d.key, "bar"), d.same * each, 1e-3), d.key);
      assert.ok(near(wide(p, d.key, "bar2"), d.other * each, 1e-3), d.key);
      assert.ok(d.same > d.other && d.same < 50, "more often, yet not most");
      assert.match(
        written(p, `/${d.key}/`),
        new RegExp(`${d.same} ${d.other}$`),
      );
    }
    const { people, carry, have } = M.CELIAC;
    assert.equal(shapes(p, "carriers", "without").length, people - carry);
    assert.equal(shapes(p, "carriers", "carry").length, carry - have);
    assert.equal(shapes(p, "carriers", "have").length, have);
    // 3 in 100 of the 30 who carry the genes.
    assert.equal(Math.round(carry * 0.03), have);
    assert.match(written(p, "/subtitle"), /isn't known/);
    const rows = written(p, "/surroundings/");
    assert.match(rows, /Epstein-Barr/);
    assert.match(rows, /Which comes first isn't clear/);
  });

  void test("of each 100 people as many are red as the count says", () => {
    const p = { shows: "common" } as const;
    for (const c of M.COMMON) {
      assert.equal(Math.round(c.exact), c.have);
      assert.equal(shapes(p, c.key, "have").length, c.have);
      assert.equal(shapes(p, c.key, "without").length, 100 - c.have);
      assert.match(written(p, `/${c.key}/`), new RegExp(`${c.exact} in 100`));
    }
    assert.match(written(p), /2000 to 2019/);
    assert.match(written(p, "/chromosome/"), /Male mice/);
    assert.match(written(p, "/hormones/"), /In mice/);
  });

  void test("each treatment changes its own picture, and what is lost stays lost", () => {
    const count = (step: number, ...k: string[]): number =>
      shapes({ shows: "treatment", step }, ...k).length;
    const roused = (step: number): number =>
      Array.from({ length: 6 }, (_, i) =>
        count(step, "calm", `t${i}`, "body"),
      ).reduce((a, b) => a + b, 0);
    assert.ok(roused(1) < roused(0) && roused(1) > 0);
    assert.equal(count(1, "replace", "given"), 0);
    assert.ok(count(2, "replace", "given") > count(2, "replace", "made"));
    assert.equal(count(2, "replace", "ring"), count(0, "replace", "ring"));
    assert.ok(count(2, "withoutGluten", "gluten") > 0);
    assert.equal(count(3, "withoutGluten", "gluten"), 0);
    const tall = (step: number): number => {
      const [a, b] = span(
        shapes({ shows: "treatment", step }, "withoutGluten", "lining").flat(),
        1,
      );
      return b - a;
    };
    assert.ok(tall(3) > 2 * tall(2));
    assert.match(written({ shows: "treatment" }), /infections are a risk/);
  });

  void test("nothing drawn is advice, a promise or a forecast", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\baim\b|optimal|healthier|\bsafe|recipe|benefit/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.AUTOIMMUNE_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.AUTOIMMUNE_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.autoimmuneAnchors(build(p)))) {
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
    /** Words written on a shape, on purpose. */
    const ON =
      /\/(weakSaid|keptSaid|hardSaid|signal|brake)\/says$|\/inBloodSaid$/;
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
          if (ON.test(a.key) && /\/ground$/.test(key)) {
            continue;
          }
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(line|axis|lead|person\/skin)$/.test(key) &&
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
    for (const shows of M.AUTOIMMUNE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.AutoimmuneDisease.absent!(
        M.AutoimmuneDisease.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(attack|sorting|checks|places|why|common|treatment)"/.exec(
            how,
          )![1] as M.AutoimmuneView;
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
