/**
 * Parkinson's disease (parkinsons.ts): the cells, the dopamine, the
 * walking and the words beside them are one state, moved by one count;
 * dots and bars are the numbers given; each study is named where it is
 * used; what isn't known is said; and nothing drawn reads as advice but
 * when to get help.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import * as M from "../src/parkinsons.ts";
import { BRAIN, GANGLIA } from "../src/parkinsons-shapes.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Parkinsons";
type Shown = Partial<M.ParkinsonsBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "lost"];
const steps = (shows: M.ParkinsonsView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.PARKINSONS_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.PARKINSONS_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.ParkinsonsBuild => ({
  shows: "lost",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawParkinsons(build(p));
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

void suite("parkinson's disease", { concurrency: false }, () => {
  /** How many dots of a hundred are counted, and how many aren't. */
  const counts = (p: Shown, ...k: string[]): number[] =>
    ["counted", "rest"].map((kind) => shapes(p, ...k, kind).length);
  const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);

  void test("one count moves the cells, the dopamine, the walking and the words together", () => {
    const at = (step: number): Shown => ({ shows: "lost", step });
    const now = (step: number, row: string): string =>
      written(at(step), `/${row}Now`);
    const cells = (step: number): number =>
      shapes(at(step), "nigraCells", "leftCells").length;
    const gone = (step: number): number =>
      shapes(at(step), "nigraCells", "goneCells").length;
    const grains = (step: number): number =>
      shapes(at(step), "dopamineGap", "grains").length;
    /** How far someone gets in the same time. */
    const far = (step: number): number =>
      size(0, at(step), "walkingSteps", "feet");
    // Nothing comes back as the count goes on, between whole steps too.
    for (let n = 0; n < 32; n++) {
      const [a, b] = [M.leftAt(n / 8), M.leftAt((n + 1) / 8)];
      for (const k of ["cells", "dopamine", "walk"] as const) {
        assert.ok(b[k] <= a[k] + 1e-9, `${k} at ${n / 8}`);
      }
    }
    const steps = [0, 1, 2, 3, 4];
    for (const n of steps) {
      const left = M.leftAt(n);
      assert.equal(cells(n), Math.round(100 * left.cells), `step ${n}`);
      assert.equal(cells(n) + gone(n), 100, `step ${n}`);
      assert.equal(grains(n), Math.round(M.GRAINS * left.dopamine));
    }
    // Some cells are gone before anything shows, and about half when it does.
    assert.equal(far(1), far(0));
    assert.ok(cells(1) < cells(0) && grains(1) < grains(0));
    assert.equal(cells(2), 100 - M.GONE.cells);
    assert.ok(far(2) < far(1) && far(3) < far(2) && far(4) < far(3));
    assert.deepEqual(
      steps.map((n) => now(n, "cells")),
      [
        "all there",
        "some are gone",
        "about half are gone",
        "most are gone",
        "few are left",
      ],
    );
    assert.deepEqual(
      steps.map((n) => now(n, "dopamine")),
      ["plenty", "less", "about half", "little", "very little"],
    );
    assert.deepEqual(
      steps.map((n) => now(n, "walking")),
      [
        "as usual",
        "as usual",
        "a little slower",
        "slower, in smaller steps",
        "slow, in short steps",
      ],
    );
    // The words are read from the state that is drawn.
    for (const n of steps) {
      for (const [row, says] of Object.entries(M.wordsFor(M.leftAt(n)))) {
        assert.equal(now(n, row), says);
      }
    }
    assert.match(written(at(4), "/example"), /An example.*differs a lot/);
  });

  void test("the brain's shapes are the anatomy figures' own, and each way runs from the nigra to the striatum", () => {
    const figures: readonly [
      string,
      Readonly<Record<string, readonly string[]>>,
    ][] = [
      ["brain_inside", BRAIN],
      ["basal_ganglia", GANGLIA],
    ];
    for (const [figure, held] of figures) {
      const { parts } = (
        JSON.parse(
          fs.readFileSync(
            new URL(`../anatomy/figures/${figure}.json`, import.meta.url),
            "utf8",
          ),
        ) as { body: { parts: { key: string; d: string[] }[] } }
      ).body;
      for (const [key, loops] of Object.entries(held)) {
        assert.deepEqual(
          [...loops],
          parts.find((p) => p.key === key)?.d,
          `${figure}.${key}`,
        );
      }
    }
    const p = { shows: "where" } as const;
    const within = (key: string, at: Vec): boolean =>
      of(p, "deepParts", key).some((m) => inside(m, at));
    for (let i = 0; i < 4; i++) {
      const tip = shapes(p, `way${i}`, "tip").flat();
      const [x, y] = [span(tip, 0), span(tip, 1)];
      assert.ok(
        within("striatum", [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]),
        `way ${i} ends outside the striatum`,
      );
      assert.ok(
        shapes(p, `way${i}`, "shaft")
          .flat()
          .some((q) => within("nigraShape", q)),
        `way ${i} starts outside the nigra`,
      );
    }
  });

  void test("how much is gone is drawn as each study gives it, with why they differ", () => {
    const p = { shows: "gone" } as const;
    for (const [key, n] of [
      ["cellsGone", M.GONE.cells],
      ["endingsGone", M.GONE.endings],
      ["across", M.GONE.scanAcross],
      ["same", M.GONE.scanSame],
    ] as const) {
      assert.ok(near(size(0, p, key), n * M.PER_GONE), key);
      assert.ok(near(size(0, p, `${key}Of`), 100 * M.PER_GONE), key);
      assert.match(written(p, `/${key}Says`), new RegExp(`${n}$`));
    }
    assert.match(
      written(p, "/cellsName"),
      /worked out in a 1991 study, 20 people/,
    );
    assert.match(
      written(p, "/endingsName"),
      /worked out in a 1989 study, 57 people/,
    );
    assert.match(written(p, "/onScans/head"), /8 people .*1996/);
    assert.match(
      written(p, "/range"),
      /count different things.*50 of 100.*2015 review says 60 to 80/,
    );
  });

  void test("what the clumps do is never said to be known", () => {
    const p = { shows: "clumps" } as const;
    assert.ok(!has({ ...p, step: 0 }, "lewyBody"));
    assert.match(
      written(p, "/unknown"),
      /Why they form.*Whether they harm the cell, or are part of how it responds/,
    );
    // The protein is in the cell's far end, and the clump in its body.
    const cell = of(p, "nerveCell", "cellBody")[0]!;
    for (const dot of [
      ...shapes(p, "nerveCell", "protein"),
      ...shapes(p, "lewyBody", "core"),
    ]) {
      const [x, y] = [span(dot, 0), span(dot, 1)];
      assert.ok(inside(cell, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]));
    }
    const all = STATES.map((q) => written(q)).join(" ");
    assert.doesNotMatch(
      all,
      /spread|caused by (the )?clumps|clumps (cause|kill)/i,
    );
  });

  void test("who shakes, what comes before, who has it and whose genes are changed are the studies' numbers", () => {
    const s = { shows: "signs" } as const;
    assert.deepEqual(counts(s, "shook"), [
      M.TREMOR.shook,
      100 - M.TREMOR.shook,
    ]);
    assert.match(
      written(s, "/shookSays"),
      /77 of 100 had it, and 23 did not.*1993/,
    );
    for (const { key, times } of M.BEFORE) {
      assert.ok(near(size(0, s, key), (times - 1) * M.PER_TIMES), key);
      assert.equal(written(s, `/${key}Says`), `${times.toFixed(1)}×`);
    }
    assert.match(
      written(s, "/before/caution"),
      /4,769 people, and 25,544 without it \(2015\).*most people who have them never get it/,
    );
    const w = { shows: "who" } as const;
    for (const { key, of: n } of M.BY_AGE) {
      assert.ok(near(size(0, w, key), (n / 100) * M.PER_THOUSAND), key);
      assert.equal(written(w, `/${key}Says`), (n / 100).toFixed(1));
    }
    assert.match(written(w, "/byAge/from"), /47 studies.*2014/);
    assert.deepEqual(counts(w, "geneFound"), [
      M.GENES.found,
      100 - M.GENES.found,
    ]);
    assert.match(
      written(w, "/geneSays"),
      /13 of 100, among 8,301 people.*2024/,
    );
    const y = { shows: "years" } as const;
    for (const [key, n, says] of [
      ["earlyGroup", M.DEMENTIA.early, "earlySays"],
      ["clinicGroup", M.DEMENTIA.clinic, "clinicSays"],
    ] as const) {
      assert.deepEqual(counts(y, key), [n, 100 - n], key);
      assert.match(written(y, `/${says}`), new RegExp(`^${n} of 100`));
    }
    assert.match(written(y, "/thinking/caution"), /can't be compared directly/);
  });

  void test("each treatment gives its study, its gain and its harm, and none is said to stop the disease", () => {
    const p = { shows: "treated" } as const;
    for (const { key, points } of M.EXERCISE) {
      assert.ok(near(size(0, p, key), points * M.PER_POINT), key);
      assert.equal(written(p, `/${key}Says`), points.toFixed(1));
    }
    const [least] = span(shapes(p, "noticed").flat(), 0);
    const [zero] = span(shapes(p, "dance").flat(), 0);
    assert.ok(near((least - zero) / M.PER_POINT, M.NOTICED, 0.1));
    assert.match(
      written(p, "/exercise/says"),
      /2024 review: 60 trials, 2,721 people/,
    );
    assert.match(
      written(p, "/stimulation/says"),
      new RegExp(
        `255 people \\(2009\\).*${M.STIMULATED.gained} more hours a day.*more serious harms`,
      ),
    );
    assert.match(
      written(p, "/moreDopamine/says"),
      /At first it often helps a great deal.*wear off.*aren't wanted/,
    );
    assert.match(
      written(p, "/notYet"),
      /No treatment has been shown to slow or stop/,
    );
    // The wire ends deep in the brain, by the midbrain.
    const target = shapes(p, "stimulation", "target").flat();
    const deep = shapes(p, "stimulation", "midbrainCut").flat();
    assert.ok(Math.abs(span(target, 1)[0] - span(deep, 1)[1]) < 0.2);
  });

  void test("when to get help goes from the most urgent, and nothing else reads as advice", () => {
    const y = { shows: "years" } as const;
    assert.match(
      written(y, "/atOnce/"),
      /right away.*stopped suddenly or cut back, and then a very high fever, bad confusion or trouble breathing: call the emergency number.*Tell the doctor right away.*confusion, seeing or hearing things that aren't there, fainting, vomiting/,
    );
    assert.match(
      written(y, "/soon/"),
      /See a doctor.*may be Parkinson's.*get worse, or new.*care at home/,
    );
    assert.ok(
      span(shapes(y, "atOnce", "band").flat(), 0)[1] <
        span(shapes(y, "soon", "band").flat(), 0)[0],
    );
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\byou\b|\byour\b|should(?!er)|\btry\b|\bavoid|levodopa|carbidopa|amantadine|agonist|\bmg\b|\bpill|\btap\b|spiral|handwriting/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.PARKINSONS_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.PARKINSONS_BOUNDS;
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
      for (const [part, at] of Object.entries(M.parkinsonsAnchors(build(p)))) {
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
              (/\/(\w+Leader|shaft|cellBody|person|folds|edges|stem|lobes|others|striatum|hollows|road)$/.test(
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
    for (const shows of M.PARKINSONS_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Parkinsons.absent!(
        M.Parkinsons.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(lost|where|gone|clumps|signs|who|treated|years)"/.exec(
          how,
        )![1] as M.ParkinsonsView;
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
