/**
 * Celiac disease (celiac-disease.ts): villi, squares, dots and bars are
 * the numbers given, a piece of gluten goes the way that is told, each
 * study is named where it is used, and nothing drawn reads as advice but
 * when to get help.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as M from "../src/celiac-disease.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "CeliacDisease";
type Shown = Partial<M.CeliacBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "lining"];
const steps = (shows: M.CeliacView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.CELIAC_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.CELIAC_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.CeliacBuild => ({
  shows: "lining",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawCeliac(build(p));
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

void suite("celiac disease", { concurrency: false }, () => {
  /** How many dots of each kind some people have, the last being the rest. */
  const counts = (p: Shown, ...k: string[]): number[] =>
    ["kind0", "kind1", "rest"].map((kind) => shapes(p, ...k, kind).length);
  const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);
  const mid = (p: Shown, ...k: string[]): Vec => {
    const all = shapes(p, ...k).flat();
    const [x, y] = [span(all, 0), span(all, 1)];
    return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
  };

  void test("the villi are as tall as measured, and the squares as large", () => {
    const p = { shows: "lining" } as const;
    // The line beside each slice runs from its foot to its mean height.
    for (const [key, v] of [
      ["healthyTall", M.VILLI.healthy],
      ["celiacTall", M.VILLI.celiac],
    ] as const) {
      assert.ok(near(size(1, p, key), v.tall * M.PER_MM, 0.05), key);
    }
    assert.match(written(p, "/healthySays"), /0\.48 mm/);
    assert.match(written(p, "/celiacSays"), /0\.20 mm/);
    for (const step of [0, 3]) {
      assert.match(
        written({ shows: "lining", step }, "/measured"),
        /children in Brazil: 26 without celiac disease, and 50 with it \(a 2022 study\)/,
      );
    }
    const side = (k: string): number => size(0, p, "surface", k);
    assert.ok(near(side("flatSquare"), M.SIDE));
    for (const k of ["healthy", "celiac"] as const) {
      const times = side(`${k}Square`) / side("flatSquare");
      assert.ok(near(times * times, M.SURFACE[k], 1e-4), k);
      assert.match(written(p, "/surface/"), new RegExp(`${M.SURFACE[k]} mm²`));
    }
    assert.match(written(p, "/surface/"), /Two of eight adults.*Finland/);
    // Less food is in the flattened lining than in the healthy one.
    const taken = (k: string): number => shapes(p, k, "taken").length;
    assert.ok(taken("celiacLining") * 3 < taken("healthyLining"));
  });

  void test("a piece of gluten gets under the lining, is changed by the enzyme and is shown to a T cell", () => {
    const at = (step: number): Shown => ({ shows: "reaction", step });
    const y = [0, 1, 2, 3].map((n) => mid(at(n), "piece")[1]);
    const under = span(shapes(at(0), "under").flat(), 1)[1];
    assert.ok(y[0]! > under + 1);
    assert.ok(y[1]! < under && y[2]! < under);
    const colors = (n: number): unknown =>
      of(at(n), "piece", "sites").map((m) => m.fill)[0];
    assert.deepEqual(colors(0), colors(1));
    assert.notDeepEqual(colors(1), colors(2));
    assert.deepEqual(colors(2), colors(5));
    // It lies between the cell that shows it and the T cell.
    const x = ["showingCell", "piece", "helper"].map(
      (k) => mid(at(3), k, k === "piece" ? "sites" : "body")[0],
    );
    assert.ok(x[0]! < x[1]! && x[1]! < x[2]!);
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5].map((n) =>
        ["enzyme", "showingCell", "helper", "antibodies", "killers"].filter(
          (k) => has(at(n), k),
        ),
      ),
      [
        [],
        [],
        ["enzyme"],
        ["enzyme", "showingCell", "helper"],
        ["enzyme", "showingCell", "helper", "antibodies", "killers"],
        ["enzyme", "showingCell", "helper", "antibodies", "killers"],
      ],
    );
    // As many cells die as have a killer under them.
    const dying = shapes(at(5), "liningCells", "dying");
    assert.equal(dying.length, shapes(at(5), "killers", "bodies").length);
    const tall = (n: number): number => size(1, at(n), "liningCells", "dying");
    assert.ok(tall(5) < tall(4) / 2);
    assert.match(written(at(1), "/crossing/"), /isn't settled/);
  });

  void test("the three are told apart, and as many had trouble with wheat as said so", () => {
    const p = { shows: "differs" } as const;
    const tall = (k: string): number => size(1, p, k, "edge");
    assert.ok(tall("allergy") > 1.3 * tall("celiac"));
    assert.ok(near(tall("allergy"), tall("sensitivity")));
    const n = Math.round(100 * M.BERLIN.said);
    assert.equal(n, 13);
    assert.deepEqual(counts(p, "berlin", "asked"), [n, 0, 100 - n]);
    assert.equal(1 / M.BERLIN.allergy, 400);
    assert.match(
      written(p, "/berlin/"),
      /1,770 people in Berlin, 2021 to 2022: 13 of 100.*1 in 400/,
    );
    const { gluten, people } = M.CHALLENGED;
    assert.match(
      written(p, "/sensitivity/"),
      new RegExp(`isn't settled: in 10 trials ${gluten} of ${people}`),
    );
  });

  void test("every dot and bar of who gets it is its number", () => {
    const p = { shows: "who" } as const;
    const { carry, get, patients, neither } = M.GENES;
    const have = Math.round((carry * get) / 100);
    assert.equal(have, 1);
    assert.deepEqual(counts(p, "everyone"), [have, carry - have, 100 - carry]);
    const n = Math.round((100 * (patients - neither)) / patients);
    assert.equal(n, 94);
    assert.deepEqual(counts(p, "patients"), [n, 0, 100 - n]);
    assert.deepEqual(counts(p, "one"), [M.RISK.one, 0, 100 - M.RISK.one]);
    assert.deepEqual(counts(p, "two"), [M.RISK.two, 0, 100 - M.RISK.two]);
    for (const r of M.PLACES) {
      assert.ok(near(size(0, p, r.key), r.had * M.PER_PLACE), r.key);
      assert.equal(written(p, `/${r.key}Says`), String(r.had));
    }
    const { had, unaware } = M.UNAWARE;
    assert.deepEqual(counts(p, "found"), [unaware, 0, had - unaware]);
    const says = written(p);
    assert.match(says, /1,008 people in Europe, a 2003 study/);
    assert.match(says, /6,403 children.*US, Finland, Germany and Sweden/);
    assert.match(says, /studies of 1991 to 2016/);
    assert.match(says, /US survey tested 7,798 people, 2009 to 2010/);
    // The genes are one color, and so is the disease.
    const fill = (...k: string[]): unknown => of(p, ...k)[0]!.fill;
    assert.deepEqual(fill("everyone", "kind1"), fill("patients", "kind0"));
    assert.deepEqual(fill("everyone", "kind0"), fill("one", "kind0"));
  });

  void test("the bars beyond the gut and of healing are the studies' numbers", () => {
    const beyond = { shows: "beyond" } as const;
    for (const r of M.BEYOND.rows) {
      assert.ok(near(size(0, beyond, r.key), r.had * M.PER_SIGN), r.key);
    }
    const adults = M.BEYOND.patients - M.BEYOND.children;
    assert.match(
      written(beyond, "/howOften/"),
      new RegExp(`Chicago.*157 children and ${adults} adults, 2002 to 2014`),
    );
    const p = { shows: "healing" } as const;
    for (const r of M.YEAR) {
      assert.ok(near(size(0, p, `${r.key}Found`), r.found * M.PER_TIMES));
      assert.ok(near(size(0, p, `${r.key}After`), r.after * M.PER_TIMES));
      assert.ok(r.after > r.found);
    }
    const rows = M.HEALED.flatMap((s) =>
      s.rows.map((r) => [s.key, r] as const),
    );
    for (const [i, [key, r]] of rows.entries()) {
      const k = `${key}${i + 1}`;
      assert.ok(near(size(0, p, k), r.had * M.PER_HEALED), k);
      assert.equal(written(p, `/${k}Says`), String(r.had));
      assert.equal(written(p, `/${k}When`), r.when);
    }
    const tall = (step: number): number =>
      size(1, { shows: "healing", step }, "lining", "edge");
    assert.ok(tall(0) < tall(1) && tall(1) < tall(2));
    assert.ok(has({ shows: "healing", step: 0 }, "eaten"));
    assert.ok(!has({ shows: "healing", step: 1 }, "eaten"));
  });

  void test("three grains have gluten, and oats are hedged as the sources hedge", () => {
    const at = (step: number): Shown => ({ shows: "gluten", step });
    for (const k of ["wheat", "barley", "rye"]) {
      assert.ok(has(at(0), k), k);
      assert.ok(
        Math.abs(mid(at(0), k)[0] - mid(at(0), `${k}Name`)[0]) < 0.1,
        `${k} stands over its name`,
      );
    }
    assert.ok(!has(at(1), "oats") && has(at(2), "oats"));
    const says = written(at(2), "/oatsSaid/");
    assert.match(says, /Research suggests that most people.*moderate amounts/);
    assert.match(says, /A few react.*weak evidence/);
  });

  void test("nothing drawn is advice but when to get help, and no medicine or test to do at home is named", () => {
    const help = written({ shows: "differs" }, "/help/");
    for (const sign of [
      /an ambulance at once if: lips, mouth, throat or tongue swell suddenly/,
      /hard to breathe or swallow/,
      /skin, tongue or lips turn blue, gray or pale/,
      /suddenly confused, drowsy or dizzy, or faints; or a child is limp/,
      /Signs of celiac disease are a reason to see a doctor/,
    ]) {
      assert.match(help, sign);
    }
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\byou\b|\byour\b|should|\btry\b|\bavoid|optimal|healthier|\bsafe|dapsone|prednisone|EpiPen|adrenaline|supplement|\bmg\b|home/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.CELIAC_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.CELIAC_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.celiacAnchors(build(p)))) {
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
    /** Words written on the tissue, on purpose. */
    const ON =
      /\/(insideName|underName|(enzyme|showingCell|helper|antibodies|killers)\/(name|makerName)\d?)$/;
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
          if (ON.test(a.key) && /\/tissue\/(inside|under)$/.test(key)) {
            continue;
          }
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(\w+Leader|stalk|bristles|skin|edge|flesh|vessels|holder)$/.test(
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
    for (const shows of M.CELIAC_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.CeliacDisease.absent!(
        M.CeliacDisease.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(lining|reaction|differs|who|beyond|healing|gluten)"/.exec(
            how,
          )![1] as M.CeliacView;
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
