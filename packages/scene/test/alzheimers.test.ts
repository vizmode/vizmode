/**
 * Dementia and Alzheimer's disease (alzheimers.ts): dementia comes
 * before its most common cause; the plaques, the tangles, the links, the
 * brain and the words are one state, moved by one count of years; dots
 * and bars are the numbers given; both sides of what is debated are told;
 * a gain is never drawn without its harm; and sudden confusion is an
 * emergency wherever help is told.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as M from "../src/alzheimers.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Alzheimers";
type Shown = Partial<M.AlzheimersBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "dementia"];
const steps = (shows: M.AlzheimersView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.ALZHEIMERS_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.ALZHEIMERS_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.AlzheimersBuild => ({
  shows: "dementia",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawAlzheimers(build(p));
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
const size = (d: 0 | 1, p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), d);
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

void suite("dementia and Alzheimer's disease", { concurrency: false }, () => {
  /** How many dots of a hundred are counted, and how many aren't. */
  const counts = (p: Shown, ...k: string[]): number[] =>
    ["counted", "rest"].map((kind) => shapes(p, ...k, kind).length);
  const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);

  void test("one count of years moves the plaques, the tangles, the links, the brain and the words together", () => {
    const at = (step: number): Shown => ({ shows: "course", step });
    const steps = [0, 1, 2, 3, 4, 5];
    const now = (step: number, row: string): string =>
      written(at(step), `/${row}Now`);
    const n = (step: number, key: string): number =>
      shapes(at(step), "closeUp", key).length;
    const links = (step: number): number => {
      const { links: lost } = M.changedAt(M.yearAt(step));
      return M.LINK_COUNT - Math.round(M.LINK_COUNT * 0.8 * lost);
    };
    // Nothing comes back as the years go on, between whole steps too.
    for (let i = 0; i < 40; i++) {
      const [a, b] = [M.yearAt(i / 8), M.yearAt((i + 1) / 8)];
      assert.ok(b >= a);
      const [c, d] = [M.changedAt(a), M.changedAt(b)];
      for (const k of Object.keys(c) as (keyof M.Changed)[]) {
        assert.ok(d[k] >= c[k] - 1e-9, `${k} at ${i / 8}`);
      }
    }
    // Each begins in the year the study gives, and no sooner.
    for (const [key, from] of [
      ["plaques", M.BEGINS.plaques],
      ["tangles", M.BEGINS.tangles],
      ["links", M.BEGINS.links],
      ["smaller", M.BEGINS.hippocampus],
      ["thinking", M.BEGINS.thinking],
    ] as const) {
      assert.equal(M.changedAt(from)[key], 0, key);
      assert.ok(M.changedAt(from + 1)[key] > 0, key);
    }
    // What is drawn follows: plaques, then tangles, then the brain.
    assert.deepEqual(
      steps.map((i) => n(i, "plaquesDrawn") > 0),
      [false, true, true, true, true, true],
    );
    assert.deepEqual(
      steps.map((i) => n(i, "tanglesDrawn") > 0),
      [false, false, true, true, true, true],
    );
    assert.ok(n(4, "plaquesDrawn") > n(1, "plaquesDrawn"));
    assert.ok(links(3) < links(2) && links(5) < links(4));
    const hippocampus = (i: number): number =>
      size(0, at(i), "brainNow", "hippocampusShape");
    const whole = (i: number): number =>
      size(0, at(i), "brainNow", "frontal_lobeFold");
    assert.ok(near(hippocampus(2), hippocampus(0)));
    assert.ok(
      hippocampus(3) < hippocampus(2) && hippocampus(5) < hippocampus(4),
    );
    // The hippocampus loses more of its size than the brain does.
    assert.ok(hippocampus(5) / hippocampus(0) < whole(5) / whole(0));
    assert.ok(whole(5) < whole(0));
    // The words are read from the state that is drawn.
    for (const i of steps) {
      const says = M.wordsFor(M.changedAt(M.yearAt(i)));
      for (const [row, word] of Object.entries(says)) {
        assert.equal(now(i, row), word, `step ${i}: ${row}`);
      }
    }
    assert.deepEqual(
      steps.map((i) => now(i, "thinking")),
      [
        "as usual",
        "as usual",
        "as usual",
        "as usual",
        "trouble with memory",
        "needs help every day",
      ],
    );
    // The time line's bars start in those years, and its mark is at the year.
    for (const key of [
      "plaques",
      "tangles",
      "links",
      "hippocampus",
      "thinking",
    ] as const) {
      const [x] = span(shapes(at(0), `${key}Track`).flat(), 0);
      assert.ok(near(x, M.yearX(M.BEGINS[key])), key);
      assert.match(
        written(at(0), `/${key}TrackSays`),
        new RegExp(`: ${-M.BEGINS[key]} years before$`),
      );
    }
    assert.match(
      written(at(5), "/from"),
      /648 people in China .*compared with 648 .*2024.*never get it/,
    );
  });

  void test("dementia is told before Alzheimer's disease, beside its other causes", () => {
    const p = { shows: "dementia" } as const;
    assert.match(
      written({ ...p, step: 0 }, "/signsTogether"),
      /isn't a normal part of getting older/,
    );
    assert.doesNotMatch(written({ ...p, step: 0 }), /Alzheimer/);
    for (const card of [
      "alzheimersCard",
      "vascularCard",
      "lewyCard",
      "frontCard",
    ]) {
      assert.ok(shapes(p, card, "brainOf").length > 0, card);
      assert.ok(written(p, `/${card}/says`).length > 30, card);
    }
    assert.match(
      written(p, "/alzheimersCard/"),
      new RegExp(`${M.SHARE.from} to ${M.SHARE.to} of 100`),
    );
    assert.deepEqual(
      M.MIXED.map(({ key }) => shapes(p, "oftenMixed", key).length),
      M.MIXED.map((m) => m.people),
    );
    assert.equal(
      M.MIXED.reduce((s, m) => s + m.people, 0),
      50,
    );
    assert.match(
      written(p, "/oftenMixed/says"),
      /2007.*15 had.*25 had.*6 had.*4 neither/,
    );
  });

  void test("the dots and bars are the studies' numbers, each with its study", () => {
    const p = { shows: "plaques" } as const;
    for (const [k, had] of [
      ["atFifty", M.PLAQUES.fifty],
      ["atNinety", M.PLAQUES.ninety],
      ["fromSixtyFive", M.LIFETIME.sixtyFive],
      ["fromNinety", M.LIFETIME.ninety],
    ] as const) {
      assert.deepEqual(counts(p, k), [had, 100 - had], k);
      assert.match(written(p, `/${k}Says`), new RegExp(`${had} of 100`));
    }
    assert.match(written(p, "/thinkingWell/says"), /2,914 people.*2015/);
    assert.match(written(p, "/modelSays"), /by a model \(2018\)/);
    const w = { shows: "who" } as const;
    assert.deepEqual(counts(w, "over65"), [
      M.BY_AGE.over65,
      100 - M.BY_AGE.over65,
    ]);
    assert.deepEqual(counts(w, "over80"), [
      M.BY_AGE.over80,
      100 - M.BY_AGE.over80,
    ]);
    assert.equal(M.BY_AGE.over65, Math.round(100 / 14));
    assert.equal(M.BY_AGE.over80, Math.round(100 / 6));
    for (const { key, odds } of M.APOE4) {
      assert.ok(near(size(0, w, key), odds * M.PER_ODDS), key);
      assert.equal(written(w, `/${key}Says`), `${odds.toFixed(1)} times`);
    }
    assert.match(
      written(w, "/genes/says"),
      /2023 study of 68,756 people.*never get the disease/,
    );
    assert.match(written(w, "/canChange"), /Nobody who has it brought it on/);
    const f = { shows: "found" } as const;
    for (const [k, n] of Object.entries(M.RIGHT)) {
      const whole = size(0, f, `${k}Of`);
      assert.ok(near(size(0, f, k), (whole * n) / 100), k);
      assert.equal(written(f, `/${k}Says`), String(n));
    }
    assert.match(
      written(f, "/bloodTest/says"),
      /1,213 people in Sweden with signs \(2024\)/,
    );
    assert.match(
      written(f, "/cannot/"),
      /whether a healthy person will get it: by one model/,
    );
  });

  void test("clearing plaque is drawn with its harm at the same size, and what answers the review", () => {
    for (const step of [0.8, 1, 2, 3]) {
      const p = { shows: "treated", step } as const;
      assert.equal(has(p, "gain"), has(p, "harm"));
    }
    const p = { shows: "treated" } as const;
    const {
      of: whole,
      worse,
      worseWithout,
      swelling,
      swellingWithout,
    } = M.CLEARED;
    const long = size(0, p, "worseOf");
    for (const [k, share] of [
      ["worse", worse / whole],
      ["worseWithout", worseWithout / whole],
      ["swelling", swelling / 100],
      ["swellingWithout", swellingWithout / 100],
      ["points", M.EASED.points / M.EASED.of],
      ["stopped", M.EASED.stopped / 100],
      ["stoppedWithout", M.EASED.stoppedWithout / 100],
    ] as const) {
      // Every track is as long, and stands for the whole of its scale.
      assert.ok(near(size(0, p, `${k}Of`), long), k);
      assert.ok(near(size(0, p, k), long * share), k);
    }
    assert.match(
      written(p, "/gain/says"),
      /18 months, 1,736 people.*2023.*doesn't bring back what is lost/,
    );
    assert.match(
      written(p, "/harm/says"),
      /Three deaths were linked to the antibody, one to the placebo.*Small bleeds happen too/,
    );
    assert.match(
      written(p, "/debate/"),
      /2026 review of 17 trials.*little or no difference.*Others answer.*below the 1 to 2 points/,
    );
  });

  void test("both sides of the debate stand together, and what isn't known is said", () => {
    const c = { shows: "cause" } as const;
    assert.ok(
      !has({ ...c, step: 0 }, "reasonsFor") &&
        !has({ ...c, step: 0 }, "reasonsAgainst"),
    );
    assert.ok(
      has({ ...c, step: 1 }, "reasonsFor") &&
        has({ ...c, step: 1 }, "reasonsAgainst"),
    );
    const each = (k: string): number =>
      (written(c, `/${k}/says`).match(/•/g) ?? []).length;
    assert.equal(each("reasonsFor"), each("reasonsAgainst"));
    assert.match(
      written(c, "/notKnown/"),
      /What starts it.*Why some people with many plaques stay well/,
    );
    assert.doesNotMatch(
      STATES.map((q) => written(q)).join(" "),
      /spread|from cell to cell|prion|seed/i,
    );
  });

  void test("how long people live is shown only in its own view, which opens on that nobody can say", () => {
    const p = { shows: "lifespan" } as const;
    const first = written({ ...p, step: 0 });
    assert.match(first, /Nobody can say how long it will be for one person/);
    assert.ok(!has({ ...p, step: 0 }, "averages"));
    assert.doesNotMatch(first, /\d/);
    for (const { key, years } of M.LIVED) {
      assert.ok(near(size(0, p, key), years * M.PER_LIVED), key);
      assert.equal(written(p, `/${key}Says`), years.toFixed(1));
    }
    assert.match(
      written(p, "/averages/says"),
      /235 studies.*2025 review.*many people lived longer/,
    );
    assert.match(written(p, "/subtitle"), /^Nobody can say it for one person/);
    // No other view gives it, or says that there is more to ask.
    const others = STATES.filter((q) => q.shows !== "lifespan");
    assert.doesNotMatch(
      others.map((q) => written(q)).join(" "),
      /how long|years lived|lived about|life expectancy|lifespan|235 studies/i,
    );
  });

  void test("sudden confusion is an emergency wherever help is told, first and from the first step", () => {
    for (const step of [0, 1, 2]) {
      assert.match(
        written({ shows: "help", step }, "/atOnce/"),
        /emergency number Sudden confusion, over hours or days/,
      );
      assert.match(
        written({ shows: "forgetting", step }, "/suddenly/"),
        /isn't Alzheimer's disease Call the emergency number/,
      );
    }
    assert.deepEqual(
      M.HELP.map((h) => h.key),
      ["atOnce", "quickly", "slowly"],
    );
    const x = M.HELP.map(
      (h) => span(shapes({ shows: "help" }, h.key, "band").flat(), 0)[0],
    );
    assert.ok(x[0]! < x[1]! && x[1]! < x[2]!);
    assert.match(
      written({ shows: "forgetting" }, "/notATest"),
      /This isn't a test/,
    );
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\byou\b|\byour\b|should(?!er)|\btry\b|\bavoid|lecanemab|donanemab|aducanumab|donepezil|memantine|rivastigmine|galantamine|\bmg\b|\bpill|draw a clock|senile|suffer|victim|burden/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.ALZHEIMERS_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.ALZHEIMERS_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      // What shows of each mark: the ear is cut at its picture's edges.
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.alzheimersAnchors(build(p)))) {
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
          outlines(m).map((points) => ({
            key: m.key,
            points: [...points],
            box: markBox(m),
          })),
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
        for (const { key, points, box } of loose) {
          const [x, y] = [
            // Only what its picture's edges let show.
            [
              Math.max(span(points, 0)[0], box.x0),
              Math.min(span(points, 0)[1], box.x1),
            ] as const,
            span(points, 1),
          ];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(folds|\w+Fold|before|links|marker|foundLine|stageBand|brainOf)$/.test(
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
    for (const shows of M.ALZHEIMERS_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Alzheimers.absent!(
        M.Alzheimers.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(dementia|forgetting|course|plaques|cause|who|found|treated|years|help|lifespan)"/.exec(
            how,
          )![1] as M.AlzheimersView;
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
