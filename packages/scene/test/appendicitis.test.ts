/**
 * Appendicitis (appendicitis.ts): dots and bars are the counts given, the
 * appendix lies as the 200 did, the pain is felt where its nerves say,
 * each study is named where it is used, and nothing drawn reads as advice
 * but when to get help.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/appendicitis.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Appendicitis";
type Shown = Partial<M.AppendicitisBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "inflamed"];
const steps = (shows: M.AppendicitisView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.APPENDICITIS_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.APPENDICITIS_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.AppendicitisBuild => ({
  shows: "inflamed",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawAppendicitis(build(p));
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

void suite("appendicitis", { concurrency: false }, () => {
  /** How many dots of each kind a hundred has, the last being the rest. */
  const counts = (p: Shown, ...k: string[]): number[] =>
    [
      shapes(p, ...k, "kind0"),
      shapes(p, ...k, "kind1"),
      shapes(p, ...k, "kind2"),
      shapes(p, ...k, "rest"),
    ].map((all) => all.length);
  const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);
  const color = (p: Shown, ...k: string[]): unknown => of(p, ...k)[0]!.fill;

  void test("it swells beyond a narrow mouth, blocked or not, and as many had hard stool as the trial found", () => {
    const at = (step: number): Shown => ({ shows: "inflamed", step });
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((n) => has(at(n), "block")),
      [false, true, true, false, false],
    );
    const tall = (step: number, k: string): number => {
      const [a, b] = span(shapes(at(step), k).flat(), 1);
      return b - a;
    };
    assert.ok(tall(2, "wall") > tall(1, "wall"));
    assert.equal(tall(3, "wall"), tall(2, "wall"));
    assert.ok(has(at(3), "pusCells") && !has(at(1), "pusCells"));
    // The stool is wider than the mouth it lies in.
    const stool = shapes(at(2), "block", "stool")[0]!;
    const [x0, x1] = span(stool, 0);
    assert.ok(x1 - x0 > 0.45);
    const n = Math.round((100 * M.STOOL.had) / M.STOOL.people);
    assert.equal(n, 27);
    assert.deepEqual(counts(at(4), "stoolFound"), [n, 0, 0, 100 - n]);
    const says = written(at(4), "/stoolFound/");
    assert.match(
      says,
      /1,552 adults in a US trial, 2016 to 2020: in 27 of 100/,
    );
    assert.match(says, /1983 study.*8 of 27/);
  });

  void test("the 200 bodies add up, and each way one lay goes from the same root to its own count", () => {
    const p = { shows: "place" } as const;
    const all = M.LAY.reduce((s, l) => s + l.n, M.ELSEWHERE);
    assert.equal(all, M.BODIES);
    const roots = new Set(M.LAY.map((l) => String(l.along[0])));
    assert.equal(roots.size, 1);
    for (const l of M.LAY) {
      assert.equal(written(p, `/${l.key}Count`), String(l.n));
      assert.match(written(p, "/lies/"), new RegExp(l.says));
      const end = l.along.at(-1)!;
      assert.ok(Math.hypot(end[0] - l.count[0], end[1] - l.count[1]) < 0.45);
    }
    assert.match(
      written(p, "/size/"),
      /91 mm.*80 mm.*200 bodies.*Iran.*2010 to 2011/,
    );
    assert.match(written(p), /What it does is debated/);
    assert.match(written(p, "/use/"), /may.*could.*isn't settled/);
    // The appendix is on the person's right, which is the left of the picture.
    const mid = (k: string): number => {
      const [a, b] = span(shapes(p, k, "body").flat(), 0);
      return (a + b) / 2;
    };
    assert.ok(mid("inBelly") < mid("person"));
    const [right] = span(shapes(p, "right").flat(), 0);
    const [left] = span(shapes(p, "left").flat(), 0);
    assert.ok(right < left);
  });

  void test("the pain is felt at the belly button first and at the appendix later, and as many had it move as were counted", () => {
    const at = (step: number): Shown => ({ shows: "pain", step });
    const felt = [0, 1, 2, 3, 4].map((n) =>
      ["feltFirst", "feltLater"].filter((k) => has(at(n), k)),
    );
    assert.deepEqual(felt, [
      [],
      ["feltFirst"],
      ["feltLater"],
      ["feltLater"],
      ["feltLater"],
    ]);
    const mid = (p: Shown, ...k: string[]): Vec => {
      const all = shapes(p, ...k).flat();
      const [x, y] = [span(all, 0), span(all, 1)];
      return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
    };
    const [navel, first] = [mid(at(1), "navel"), mid(at(1), "feltFirst")];
    assert.ok(Math.hypot(navel[0] - first[0], navel[1] - first[1]) < 0.01);
    assert.ok(
      of(at(2), "inBelly").some((m) =>
        outlines(m)
          .flat()
          .some((q) => {
            const c = mid(at(2), "feltLater");
            return Math.hypot(q[0] - c[0], q[1] - c[1]) < 0.3;
          }),
      ),
    );
    // A nerve, its pain and what is said of it are one color.
    const one = (p: Shown, ...k: string[]): string =>
      JSON.stringify(of(p, ...k)[0]!.stroke ?? of(p, ...k)[0]!.fill);
    assert.equal(
      one(at(1), "ownNerves", "line"),
      one(at(1), "feltFirst", "rings"),
    );
    assert.equal(
      one(at(2), "wallNerves", "line"),
      one(at(2), "feltLater", "rings"),
    );
    const { adults, children } = M.MOVED;
    const share = Math.round((100 * adults.moved) / adults.people);
    assert.equal(share, 59);
    assert.deepEqual(counts(at(4), "adults"), [share, 0, 0, 100 - share]);
    assert.deepEqual(counts(at(4), "children"), [50, 0, 0, 50]);
    assert.ok(near(children.seen * children.had, 270, 5));
    const says = written(at(4), "/notEveryone/");
    assert.match(says, /59: 69 adults.*Japan, 2018 to 2020/);
    assert.match(says, /50: about 270.*Boston \(a 2007 study\)/);
  });

  void test("a burst one leaks, an abscess holds it and peritonitis doesn't, and the bars are the shares", () => {
    const at = (step: number): Shown => ({ shows: "bursts", step });
    assert.deepEqual(
      [0, 1, 2, 3].map((n) => [has(at(n), "hole"), has(at(n), "abscess")]),
      [
        [false, false],
        [true, false],
        [true, true],
        [true, false],
      ],
    );
    const pus = of(at(2), "abscess", "pus");
    for (const dot of shapes(at(2), "hole", "leak")) {
      assert.ok(pus.some((m) => inside(m, dot[0]!)));
    }
    assert.ok(wide(at(3), "hole", "leak") > 3 * wide(at(2), "hole", "leak"));
    assert.notDeepEqual(
      of(at(3), "liningLine")[0]!.stroke,
      of(at(2), "liningLine")[0]!.stroke,
    );
    const rows: [string, number][] = [
      ["washington", M.BURST.washington],
      ["taiwan", M.BURST.taiwan],
      ...M.BURST.sweden.map((r): [string, number] => [
        r.key,
        (100 * r.burst) / r.all,
      ]),
    ];
    for (const [k, v] of rows) {
      assert.ok(near(wide(at(4), "howOften", k), v * M.PER_BURST), k);
      assert.equal(written(at(4), `/${k}Says`), String(Math.round(v)), k);
    }
    const says = written(at(4), "/howOften/");
    assert.match(says, /9,048 adults in Washington State, US, 2010 to 2011/);
    assert.match(says, /294,544 people of all ages in Taiwan, 2000 to 2011/);
    assert.match(says, /47,677 children operated on in Sweden, 1987 to 2009/);
    assert.equal(
      M.BURST.sweden.reduce((s, r) => s + r.all, 0),
      47677,
    );
  });

  void test("every bar and dot of who gets it is its number", () => {
    const p = { shows: "who" } as const;
    assert.equal(
      M.AGES.reduce((s, r) => s + r.people, 0),
      M.ALL_AGES,
    );
    const shares = M.AGES.map((r) => Math.round((100 * r.people) / M.ALL_AGES));
    assert.equal(
      shares.reduce((a, b) => a + b, 0),
      100,
    );
    for (const [i, r] of M.AGES.entries()) {
      assert.ok(near(wide(p, "byAge", r.key), shares[i]! * M.PER_AGE), r.key);
    }
    for (const r of M.RATES) {
      for (const sex of ["males", "females"] as const) {
        const v = r[sex];
        if (v !== undefined) {
          const key = `${r.key}_${sex}`;
          assert.ok(near(wide(p, "newCases", key), v * M.PER_RATE), key);
          assert.equal(written(p, `/${key}Says`), String(Math.round(v)));
        }
      }
    }
    for (const sex of ["males", "females"] as const) {
      const n = Math.round(M.LIFETIME[sex]);
      assert.deepEqual(counts(p, "lifetime", sex), [n, 0, 0, 100 - n]);
    }
    const says = written(p);
    assert.match(says, /294,544 people, Taiwan, 2000 to 2011/);
    assert.match(
      says,
      /Sweden.*178.*1987 to 100 in 2013.*US.*76.*1993 to 94 in 2008/,
    );
  });

  void test("the appendix goes when it is taken out, stays and calms with antibiotics, and is drained after a burst", () => {
    const at = (step: number): Shown => ({ shows: "treated", step });
    assert.deepEqual(
      [0, 1, 2, 3].map((n) => has(at(n), "appendixSore")),
      [true, false, true, true],
    );
    assert.ok(has(at(1), "takenOut") && !has(at(2), "takenOut"));
    assert.ok(has(at(2), "medicine") && !has(at(3), "medicine"));
    assert.ok(has(at(3), "drain") && has(at(3), "pusAround"));
    assert.notDeepEqual(
      color(at(2), "appendixSore"),
      color(at(0), "appendixSore"),
    );
  });

  void test("the three trials are drawn as they counted, both sides of each", () => {
    const p = { shows: "trials" } as const;
    const { us, finland, children } = M.TRIALS;
    assert.deepEqual(counts(p, "usTrial", "out"), [us.out, 0, 0, 71]);
    const [one, five, ten] = finland.out.map((v) => Math.round(100 * v));
    assert.deepEqual([one, five, ten], [27, 39, 44]);
    assert.deepEqual(counts(p, "finnishTrial", "out"), [27, 12, 5, 56]);
    assert.deepEqual(counts(p, "antibioticsFailed"), [
      Math.round(100 * children.antibiotics),
      0,
      0,
      66,
    ]);
    assert.deepEqual(counts(p, "surgeryFailed"), [
      Math.round(100 * children.surgery),
      0,
      0,
      93,
    ]);
    for (const [k, v] of Object.entries({ us, finland })) {
      for (const side of ["antibiotics", "surgery"] as const) {
        const n = v.troubled[side];
        assert.ok(near(wide(p, `${k}_${side}`), n * M.PER_TROUBLED), k);
        assert.equal(written(p, `/${k}_${side}Says`), String(n));
      }
    }
    const says = written(p);
    assert.match(says, /1,552 people, 25 hospitals, 2016 to 2020/);
    assert.match(says, /530 people, 6 hospitals, 2009 to 2012/);
    assert.match(
      says,
      /936 children, 11 hospitals in 5 countries, 2016 to 2021/,
    );
    assert.match(says, /their numbers can't be compared directly/);
  });

  void test("nothing drawn is advice but when to get help, and no medicine or test of one's pain is named", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    const help = written({ shows: "bursts" }, "/help/");
    for (const sign of [
      /same day: belly pain that keeps getting worse, doesn't go away, or moves to the lower right/,
      /emergency: severe belly pain; or confusion, blotchy or paler skin, or trouble breathing/,
    ]) {
      assert.match(help, sign);
    }
    // The view of the pain says both levels, the most urgent first.
    assert.match(
      written({ shows: "pain" }, "/subtitle"),
      /^Severe belly pain is an emergency\. .*help the same day/,
    );
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\bavoid|optimal|healthier|\bsafe|rebound|\bpress(ed|ing)?\b|cough|\bhop|metronidazole|levofloxacin|ertapenem|\bmg\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.APPENDICITIS_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.APPENDICITIS_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(
        M.appendicitisAnchors(build(p)),
      )) {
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
    const ON = /\/(cecumName|smallName|liningName|behindCecumCount)$/;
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
          if (
            ON.test(a.key) &&
            /\/(cecum\/body|space\/body|liningLine|band|behindCecumHidden)$/.test(
              key,
            )
          ) {
            continue;
          }
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(\w+Leader|\w+Hidden|body|rim|line|up|was|band|frame|below|before|behindSmall|liningLine|drainTube|wall|lining|mucus)$/.test(
                key,
              ) &&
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
    for (const shows of M.APPENDICITIS_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Appendicitis.absent!(
        M.Appendicitis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(inflamed|place|pain|bursts|who|treated|trials)"/.exec(
          how,
        )![1] as M.AppendicitisView;
        const n = /(?:at|from) steps? (\d)/.exec(how)?.[1];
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
