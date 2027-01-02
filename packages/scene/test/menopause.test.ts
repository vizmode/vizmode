/**
 * What menopause is (menopause.ts), read back from the drawing: one
 * clock moves the follicles, the periods and estrogen, and its average
 * turns when the study's did; menopause is a year without a period; the
 * same small rise in heat is a hot flash only where there is no room for
 * it; gains and harms are drawn at one size, each with who was in the
 * trial; and bleeding after menopause is in every picture.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as M from "../src/menopause.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "Menopause";
type Shown = Partial<M.MenopauseBuild>;
const steps = (shows: M.MenopauseView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.MENOPAUSE_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  M.drawMenopause({ shows: "change", step: 0, ...p });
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
const lerpTo = (a: number, b: number, u: number): number => a + (b - a) * u;
/** The one text of this key. */
const exactly = (p: Shown, key: string): string =>
  texts(els(p)).find(([k]) => k.endsWith(`/${key}`))![1];
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const barOf = (p: Shown, ...at: readonly string[]): number =>
  long(shapes(p, ...at).flat(), 0);

/** How long a bar is for each one it counts. */
const per = (p: Shown, n: number, ...at: readonly string[]): number =>
  barOf(p, ...at) / Math.abs(n);

void suite("what menopause is", { concurrency: false }, () => {
  void test("one clock: fewer follicles, then irregular periods, then none, and estrogen turning when the study's did", () => {
    // The dots and the number beside them are the same count, and only fall.
    let last = Infinity;
    for (const p of steps("change", 8)) {
      const t = M.yearsAt(p.step!);
      const seeds = shapes(p, "follicles", "body").length;
      assert.equal(seeds, M.seedsAt(t), name(p));
      assert.ok(seeds <= last, name(p));
      last = seeds;
      assert.equal(
        exactly(p, "follicles/said"),
        `follicles left: about ${(seeds * 100).toLocaleString("en-US")}`,
      );
      const n = M.periodsIn(t);
      assert.equal(shapes(p, "periods", "body").length, n, name(p));
      assert.equal(
        exactly(p, "twelveMonths/count"),
        n === 0
          ? "no period in 12 months"
          : `${n} ${n === 1 ? "period" : "periods"}`,
      );
      // A follicle is drawn ripening only where a period is still to come.
      if (shapes(p, "ripening", "body").length > 0) {
        assert.ok(t < 0, `${name(p)}: one ripens after the last period`);
      }
    }
    assert.ok(near(M.follicleCount(37.5), 25_000));
    assert.ok(near(M.follicleCount(51), 1000, 30));
    // The average is flat, falls from two years before, and is steady two after.
    for (let t = -10; t <= -3; t += 0.25) {
      assert.ok(near(M.averageAt(t), 100, 13), `${t}: ${M.averageAt(t)}`);
    }
    const low = M.averageAt(7);
    const turn = (share: number): number => {
      let t = -4;
      while (M.averageAt(t) > lerpTo(low, 100, share)) {
        t += 0.05;
      }
      return t;
    };
    assert.ok(near(turn(0.95), M.TURNS.falls, 0.5), `falls at ${turn(0.95)}`);
    assert.ok(near(turn(0.04), M.TURNS.steady, 1), `steady at ${turn(0.04)}`);
    for (let t = M.TURNS.steady; t < 8; t += 0.25) {
      assert.ok(near(M.averageAt(t), low, 3), `${t}`);
    }
    for (let t = -12; t < 8; t += 0.25) {
      assert.ok(M.fshAt(t + 0.25) >= M.fshAt(t) - 1e-9, `FSH falls at ${t}`);
    }
  });

  void test("each period comes two weeks after a day when estrogen ran high, and after the last there is none", () => {
    for (const d of M.PERIODS.filter((x) => x > -11 * 365)) {
      const peak = M.estrogenAt((d - 14) / 365.25);
      const before = M.estrogenAt((d - 1) / 365.25);
      assert.ok(peak > before + 0.4, `${d}: ${peak} and ${before}`);
    }
    const after = Math.max(
      ...Array.from({ length: 2000 }, (_, i) => M.estrogenAt((i + 1) / 365.25)),
    );
    assert.ok(after < 0.2, `${after}`);
    // Before they end it can run higher than it used to (Santoro 1996).
    const most = (a: number, b: number): number =>
      Math.max(
        ...Array.from({ length: 365 }, (_, i) =>
          M.estrogenAt(a + ((b - a) * i) / 365),
        ),
      );
    assert.ok(most(-4, -3) > 1.2 * most(-9, -8));
  });

  void test("it is menopause after 12 months without a period, and not before", () => {
    const [usual, , skipped, reached] = steps("change", 1);
    assert.equal(M.periodsIn(M.yearsAt(usual!.step!)), 13);
    const few = M.periodsIn(M.yearsAt(skipped!.step!));
    assert.ok(few > 0 && few < 9);
    assert.equal(M.periodsIn(M.yearsAt(reached!.step!)), 0);
    assert.ok(M.yearsAt(reached!.step!) >= 1);
    assert.equal(M.periodsIn(0.98), 1);
    assert.match(
      written(reached!),
      /A year without a period: this is menopause/,
    );
    for (const p of steps("change", 1)) {
      assert.match(
        written(p),
        /Pregnancy is still possible until menopause is complete/,
      );
      assert.match(written(p), /not everyone who goes through it is a woman/);
    }
  });

  void test("the ages are a hundred women, each at the study's shares", () => {
    const p = { shows: "when", step: 1 } as const;
    assert.equal(
      M.AGES.reduce((n, a) => n + a.n, 0),
      100,
    );
    for (const a of M.AGES) {
      assert.equal(shapes(p, "ages", a.key).length, a.n, a.key);
    }
    assert.match(
      written(p),
      /51,450 women.*Mishra 2017.*3,302 US women.*Gold 2013/,
    );
    assert.match(
      written(p),
      /1 year from the last period at 50 or over, and 2 years from 40 to 49/,
    );
  });

  void test("the same small rise sets off a flash only where there is no room, and it lasts as long as one does", () => {
    const roomy = M.courseOf(M.ZONE.usual);
    const narrow = M.courseOf(0.05);
    assert.ok(roomy.every((w) => w.flushed === 0 && w.chilled === 0));
    assert.ok(narrow.some((w) => w.flushed === 1));
    const first = narrow.findIndex((w) => w.flushed > 0.5);
    const end = narrow.findIndex((w, i) => i > first && w.flushed < 0.5);
    const minutes = (end - first) / 10;
    assert.ok(minutes >= 0.5 && minutes <= 5, `${minutes} minutes`);
    const cold = narrow.findIndex((w) => w.chilled > 0.5);
    assert.ok(cold > first, "the chill comes first");
    // The band is to scale: as tall as 0.4 of a degree in one, nearly nothing in the other.
    const [, , flash, chill] = steps("flash", 1);
    const tall = (key: string): number =>
      long(shapes(flash!, key, "zone").flat(), 1);
    assert.ok(near(tall("withRoom") / tall("withNone"), 0.4 / 0.05, 0.1));
    assert.ok(shapes(flash!, "person", "sweat").length > 0);
    assert.equal(shapes(chill!, "person", "sweat").length, 0);
    assert.match(written(flash!), /20 women after menopause, which is few/);
    assert.match(
      written(flash!),
      /What isn't known.*Most of that is from rats/,
    );
  });

  void test("gains and harms are at one size within each picture, with who was in the trial", () => {
    const [relief, first, byAge, since] = steps("hormones", 1);
    for (const r of M.RELIEF) {
      assert.ok(
        near(
          barOf(relief!, r.key) / barOf(relief!, `${r.key}Whole`),
          r.n / 100,
          1e-3,
        ),
      );
    }
    const same = (
      p: Shown,
      rows: readonly (readonly [string, number])[],
    ): void => {
      const one = per(p, rows[0]![1], rows[0]![0]);
      for (const [key, n] of rows) {
        assert.ok(near(per(p, n, key), one, 1e-4), key);
        assert.equal(exactly(p, `${key}N`), `${Math.abs(n)}`);
      }
    };
    same(
      first!,
      M.TRIAL.map((r) => [r.key, r.n]),
    );
    same(
      byAge!,
      M.BY_YEARS.map((r) => [r.key, r.n]),
    );
    same(
      byAge!,
      M.BY_AGE.flatMap((r): [string, number][] => [
        [`${r.key}Both`, r.both],
        ...(r.alone === undefined
          ? []
          : [[`${r.key}Alone`, r.alone] as [string, number]]),
      ]),
    );
    same(
      since!,
      M.BREAST.flatMap((r): [string, number][] => [
        [`${r.key}Took`, r.took],
        [`${r.key}Placebo`, r.placebo],
      ]),
    );
    // More and fewer lie either side of one line.
    const line = span(shapes(first!, "firstTrial", "axis").flat(), 0);
    const mid = (line[0] + line[1]) / 2;
    for (const r of M.TRIAL) {
      const [x0, x1] = span(shapes(first!, "firstTrial", r.key).flat(), 0);
      assert.ok(near(r.n > 0 ? x0 : x1, mid, 0.02), r.key);
    }
    assert.match(
      written(first!),
      /16,608 healthy US women, 50 to 79.*average age was 63.*two in three were past 60/,
    );
    assert.match(written(byAge!), /Some of that could be chance/);
    assert.match(written(byAge!), /stroke rose at every age/);
    assert.match(written(byAge!), /under 60, or within 10 years of menopause/);
    assert.match(written(since!), /isn't settled/);
    assert.match(written(since!), /27\.1 of 100, and 27\.6/);
  });

  void test("what was shown to help and what wasn't are both there, and no product or amount is named", () => {
    const [p] = steps("others", 1);
    assert.match(
      written(p!, "/helped"),
      /cognitive behavioral.*hypnosis.*antidepressants/,
    );
    assert.match(written(p!, "/notHelped"), /black cohosh.*Soy.*acupuncture/i);
    for (const q of STATES) {
      assert.doesNotMatch(
        written(q),
        /\b\d+(\.\d+)? ?mg\b|fezolinetant|gabapentin|oxybutynin|paroxetine|venlafaxine|clonidine|premarin|veozah/i,
        name(q),
      );
    }
  });

  void test("the most urgent help comes first, and bleeding after menopause is in every picture", () => {
    for (const p of steps("help", 2)) {
      const said = written(p);
      const at = [
        /racing or pounding heart that doesn't stop, or with chest pain/,
        /Thoughts of ending your life\. In the US, call or text 988/,
        /The same day: bleeding that soaks a pad/,
        /Within days: any bleeding after 12 months without a period, even once, a little/,
        /A doctor or nurse/,
        /That is reason enough/,
        /Signs of menopause before 45/,
      ].map((r) => said.search(r));
      assert.ok(!at.includes(-1), at.join());
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
      assert.match(said, /9 had cancer of the womb's lining and 91 did not/);
    }
    const y = ["cantWait", "soon", "doctor"].map(
      (k) => span(shapes({ shows: "help", step: 2 }, k, "paper").flat(), 1)[1],
    );
    assert.ok(y[0]! > y[1]! && y[1]! > y[2]!);
    for (const p of STATES) {
      assert.match(
        written(p, "/seeSoon"),
        /Any bleeding after 12 months without a period needs a doctor soon, even once and even a little/,
        name(p),
      );
    }
  });

  void test("words on a card are at full strength at every step", () => {
    for (const p of [
      ...steps("help", 4),
      ...steps("others", 4),
      ...steps("when", 4),
      ...steps("feel", 1),
    ]) {
      for (const [key, , seen] of texts(els(p))) {
        assert.equal(seen, 1, `${name(p)} ${key}`);
      }
    }
    for (const p of steps("later", 4)) {
      for (const [key, , seen] of texts(els(p))) {
        assert.ok(seen === 1 || key.includes("/picture/"), `${name(p)} ${key}`);
      }
    }
  });

  void test("no words touch, none leaves its card, and nothing runs past the edge", () => {
    for (const p of [
      ...steps("change", 8),
      ...steps("flash", 8),
      ...steps("later", 4),
    ]) {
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
          /\/(cantWait|soon|doctor|helped|notHelped|shown|linked|tangled|bones|heartRisk|bladder|byItself|ovariesOut|treated)\//.exec(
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
    for (const shows of M.MENOPAUSE_VIEWS) {
      for (const n of [-0.1, M.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${M.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Menopause.absent!(
        M.Menopause.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as M.MenopauseView;
        const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
        assert.ok(
          drawnKeys(els({ shows, step: n })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
