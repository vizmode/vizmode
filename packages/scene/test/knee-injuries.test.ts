/**
 * A torn ACL and a torn meniscus (knee-injuries.ts), read back from the
 * drawing: the shin bone slides as far as was measured, to scale, and
 * further without the ligament; the load's patch and its pressure are
 * the study's; every count is a trial's own, with who was in it; and
 * the most urgent help comes first.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as K from "../src/knee-injuries.ts";
import { ACL_SIDE, FEMUR_SIDE, TIBIA_SIDE } from "../src/knee-inside.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "KneeInjuries";
type Shown = Partial<K.InjuryBuild>;
const steps = (shows: K.InjuryView, each: number): Shown[] =>
  Array.from({ length: K.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = K.INJURY_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  K.drawKneeInjuries({ shows: "acl", step: 0, ...p });
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
  drawn.set(name(p), had);
  return had;
};
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  marks(p)
    .filter((m) => {
      const keys = m.key.split("/");
      return within.every((k) => keys.includes(k));
    })
    .flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const long = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const area = (l: readonly Vec[]): number =>
  Math.abs(
    l.reduce((n, [x, y], i) => {
      const [u, v] = l[(i + 1) % l.length]!;
      return n + x * v - u * y;
    }, 0),
  ) / 2;
const texts = (
  all: readonly Element[],
  at = "",
  plain = 1,
): [string, string, number][] =>
  all.flatMap((e): [string, string, number][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    const seen = plain * (e.opacity ?? 1);
    if (e.kind === "group") {
      return texts(e.children, key, seen);
    }
    return e.kind === "text" ? [[key, String(e.text), seen]] : [];
  });
const written = (p: Shown, under = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(under))
    .map(([, s]) => s)
    .join(" ");
/** The one text of this key. */
const exactly = (p: Shown, key: string): string =>
  texts(els(p)).find(([k]) => k.endsWith(`/${key}`))![1];
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const barOf = (p: Shown, ...at: readonly string[]): number =>
  long(shapes(p, ...at).flat(), 0);

void suite("a torn ACL and a torn meniscus", { concurrency: false }, () => {
  void test("the shin bone slides as far as was measured, to scale, and more than twice as far with the ACL torn", () => {
    const front = (p: Shown): number =>
      span(shapes(p, "shinBone", "body").flat(), 0)[1];
    const thigh = shapes({ shows: "acl", step: 0 }, "thighBone", "body");
    let last = -1;
    for (const p of steps("acl", 8)) {
      const h = K.holdAt(p.step!);
      const slid = (front(p) - front({ shows: "acl", step: 0 })) / K.K;
      assert.ok(near(slid, h.slide, 0.02), `${name(p)}: ${slid}`);
      assert.ok(h.slide >= last, name(p));
      last = h.slide;
      assert.deepEqual(shapes(p, "thighBone", "body"), thigh);
      if (h.slide > 0.5 && p.step! >= 1) {
        assert.equal(written(p, "/slid/said"), `${h.slide.toFixed(1)} mm`);
        assert.ok(near(barOf(p, "slid", "gap") / K.K, h.slide, 0.05));
      }
    }
    assert.ok(near(K.holdAt(1).slide, 5.7) && near(K.holdAt(2).slide, 13));
    // The bars beside it are the same two numbers.
    const end = { shows: "acl", step: 2 } as const;
    assert.ok(
      near(
        barOf(end, "slides", "torn") / barOf(end, "slides", "whole"),
        13 / 5.7,
        1e-3,
      ),
    );
    assert.match(written(end), /338 people.*89 people.*Daniel 1985/);
    assert.match(written(end), /isn't a test to try/);
  });

  void test("the ligament is one band while it holds, and two ends apart once it is torn", () => {
    const pieces = (step: number): Vec[][] =>
      shapes({ shows: "acl", step }, "ligament", "band");
    assert.equal(pieces(0).length, 1);
    assert.equal(pieces(1).length, 1);
    const [a, b] = pieces(2).toSorted((p, q) => span(p, 0)[0] - span(q, 0)[0]);
    assert.ok(span(b!, 0)[0] - span(a!, 0)[1] > 3 * K.K, "the ends still meet");
    // It holds to both bones, before and after.
    for (const step of [0, 1, 2]) {
      const { slide } = K.holdAt(step);
      const all = pieces(step).flat();
      for (const at of [
        K.put(ACL_SIDE.thigh),
        K.put([ACL_SIDE.shin[0] + slide, ACL_SIDE.shin[1]]),
      ]) {
        assert.ok(
          all.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 4 * K.K),
          `${step}: an end is loose`,
        );
      }
    }
    // The model's bones: a shin bone about 59 mm from front to back.
    const deep = (l: readonly Vec[]): number => long(l, 0);
    assert.ok(deep(TIBIA_SIDE) > 55 && deep(TIBIA_SIDE) < 62);
    assert.ok(deep(FEMUR_SIDE) > 68 && deep(FEMUR_SIDE) < 78);
  });

  void test("with less of the meniscus the load has a smaller patch and a higher pressure, by the study's amounts", () => {
    const patch = (p: Shown): number =>
      area(shapes(p, "fromAbove", "patch")[0]!);
    const kept = (p: Shown): number =>
      shapes(p, "fromAbove", "menisci").reduce((n, l) => n + area(l), 0);
    const all = steps("meniscus", 8);
    const whole = patch(all[0]!);
    for (const [i, p] of all.entries()) {
      const l = K.loadAt(p.step!);
      assert.ok(near((100 * patch(p)) / whole, l.area, 0.3), name(p));
      assert.equal(
        exactly(p, "measures/areaN"),
        `${Math.round(l.area)}`,
        name(p),
      );
      assert.ok(near(barOf(p, "measures", "peak"), l.peak * 0.0125, 1e-3));
      if (i > 0) {
        assert.ok(kept(p) <= kept(all[i - 1]!) + 1e-6, name(p));
      }
    }
    for (const [i, b] of K.BORNE.entries()) {
      const { area: a, peak } = K.loadAt(i);
      assert.ok(near(a, b.area) && near(peak, b.peak));
    }
    assert.match(written(all[0]!), /four knees of people who had died/);
    assert.match(written(all[0]!), /Baratz 1986.*Lee 2006/);
  });

  void test("the most urgent help comes first, by the NHS's list, whole at every step", () => {
    for (const p of steps("help", 2)) {
      const said = written(p);
      const at = [
        /moved out of place, changed shape or points at an odd angle/,
        /Tingling, or no feeling/,
        /foot that is cool and blue/,
        /Very bad pain after a fall or an injury/,
        /can't bend or straighten/,
        /swollen and hot/,
        /See a doctor/,
        /stiff for more than 30 minutes after waking/,
      ].map((r) => said.search(r));
      assert.ok(!at.includes(-1), at.join());
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
    }
    const top = K.LAST.help;
    const y = ["cantWait", "urgent", "doctor"].map(
      (k) =>
        span(shapes({ shows: "help", step: top }, k, "paper").flat(), 1)[1],
    );
    assert.ok(y[0]! > y[1]! && y[1]! > y[2]!);
    for (const p of STATES) {
      assert.match(
        written(p, "/goNow"),
        /out of place.*numb, or cold and blue\? Go to an emergency room now/,
        name(p),
      );
    }
  });

  void test("words on a card are at full strength at every step", () => {
    for (const p of [
      ...steps("tears", 4),
      ...steps("signs", 4),
      ...steps("help", 4),
    ]) {
      for (const [key, , seen] of texts(els(p))) {
        assert.equal(seen, 1, `${name(p)} ${key}`);
      }
    }
  });

  void test("a scan's tears are the study's, and most who had one felt nothing", () => {
    const p = { shows: "scan", step: 1 } as const;
    for (const g of K.SCANNED.groups) {
      const share =
        barOf(p, "howMany", g.key) / barOf(p, "howMany", `${g.key}Whole`);
      assert.ok(near(share, g.n / 100, 1e-3), g.key);
    }
    assert.equal(shapes(p, "unfelt", "body").length, 61);
    assert.equal(shapes(p, "unfelt", "hurt").length, 39);
    assert.match(written(p), /nothing about a young person/);
    assert.match(
      written({ shows: "scan", step: 0 }),
      /991 people aged 50 to 90/,
    );
  });

  void test("each trial's numbers are its own, and it says who was in it", () => {
    const [acl, meniscus] = steps("care", 1);
    for (const t of K.ACL_TRIALS) {
      const share =
        barOf(acl!, "aclTrials", t.key) / barOf(acl!, `${t.key}Whole`);
      assert.ok(near(share, t.later / 100, 1e-3), t.key);
      assert.match(t.who, /\d+ (?:people|active adults).*\(\w+ 20\d\d\)/);
    }
    const said = written(acl!);
    assert.match(said, /no real difference/);
    assert.match(said, /too small a gap to matter/);
    assert.match(said, /still gave way.*here surgery did better/);
    for (const t of K.MENISCUS_TRIALS) {
      const [a, b] = t.groups.map((g) =>
        barOf(meniscus!, "meniscusTrials", g.key),
      );
      assert.ok(near(a! / b!, t.groups[0].n / t.groups[1].n, 1e-3), t.key);
    }
    assert.match(written(meniscus!), /can't be compared/);
    assert.match(written(meniscus!), /140 adults.*Kise 2016/);
    const [goBack, again] = steps("sport", 1);
    for (const [p, rows] of [
      [goBack!, K.BACK],
      [again!, K.AGAIN],
    ] as const) {
      for (const r of rows) {
        const share = barOf(p, r.key) / barOf(p, `${r.key}Whole`);
        assert.ok(near(share, r.n / 100, 1e-3), r.key);
      }
    }
    assert.match(written(again!), /no one's own chance/);
  });

  void test("the warm-up trial shows every tear there was, and says how unsure it is", () => {
    const [season, reviews] = steps("prevent", 1);
    for (const g of K.SEASON) {
      assert.equal(shapes(season!, "season", g.key).length, g.tore, g.key);
    }
    const said = written(season!);
    assert.match(said, /7 of 2,479 players, or 2\.8 of 1,000/);
    assert.match(said, /14 of 2,085 players, or 6\.7 of 1,000/);
    assert.match(said, /stays unsure/);
    assert.match(written(reviews!), /female athletes only/);
    for (const p of [season!, reviews!]) {
      assert.match(written(p), /isn't one to follow/);
    }
  });

  void test("no words touch, none leaves its card, and nothing runs past the edge", () => {
    for (const p of steps("acl", 8)) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
    }
    for (const p of STATES) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      for (const [i, a] of words.entries()) {
        for (const b of words.slice(i + 1)) {
          assert.ok(
            a.x[1] + 0.1 < b.x[0] ||
              b.x[1] + 0.1 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        const card =
          /\/(landing|twist|wear|\w+Signs|cantWait|urgent|doctor)\//.exec(
            a.key,
          )?.[1];
        if (card !== undefined) {
          const on = shapes(p, card, "paper").flat();
          assert.ok(
            a.x[1] < span(on, 0)[1] - 0.05 && a.y[0] > span(on, 1)[0] + 0.04,
            `${name(p)}: ${a.key} leaves its card`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of K.INJURY_VIEWS) {
      for (const n of [-0.1, K.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${K.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = K.KneeInjuries.absent!(
        K.KneeInjuries.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as K.InjuryView;
        const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
        assert.ok(
          drawnKeys(els({ shows, step: n })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
