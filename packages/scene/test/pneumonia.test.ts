/**
 * Pneumonia (pneumonia.ts): the oxygen, the cells and the people drawn
 * are the counts given, bars are as long as their numbers, what is worked
 * out is what the shares give, the X-ray is said to be a drawing, and
 * nothing drawn reads as advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/pneumonia.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { ARRIVES } from "../src/ventilation-perfusion.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Pneumonia";
type Shown = Partial<M.PneumoniaBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "filled"];
const steps = (shows: M.PneumoniaView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.PNEUMONIA_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.PNEUMONIA_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.PneumoniaBuild => ({
  shows: "filled",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawPneumonia(build(p));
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

void suite("pneumonia", { concurrency: false }, () => {
  void test("a filled air sac passes no oxygen on, and the blood together is what the shares give", () => {
    const p = { shows: "filled" } as const;
    const { comes, leaves } = M.CARRIED;
    const dots = (step: number, sac: string): number =>
      shapes({ ...p, step }, sac, "comes").length +
      shapes({ ...p, step }, sac, "goes").length +
      shapes({ ...p, step }, sac, "crossed", "bits").length;
    assert.equal(dots(0, "openSac"), comes + leaves);
    assert.equal(dots(0, "filledSac"), comes + leaves);
    assert.equal(dots(1, "openSac"), comes + leaves);
    assert.equal(dots(1, "filledSac"), 2 * comes);
    assert.match(
      written({ ...p, step: 0 }, "/filledSacSays"),
      new RegExp(`${comes} dots come, ${leaves} leave`),
    );
    assert.match(
      written({ ...p, step: 1 }, "/filledSacSays"),
      new RegExp(`${comes} dots come, ${comes} leave`),
    );
    // No air is left in a filled sac, and none of its fluid is in an open one.
    assert.equal(shapes({ ...p, step: 1 }, "filledSac", "airLeft").length, 0);
    assert.equal(shapes({ ...p, step: 1 }, "openSac", "fluid").length, 0);
    for (const s of M.PASSES) {
      const past = s.parts > 0 ? wide(p, s.key, "past") : 0;
      const whole = past + wide(p, s.key, "bar");
      assert.ok(near(past / whole, s.parts / 100, 1e-3), s.key);
      const sum = (s.parts * ARRIVES + (100 - s.parts) * M.OPEN) / 100;
      assert.ok(near(M.together(s.parts), sum));
      assert.match(
        written(p, `/mixed/${s.key}Full`),
        new RegExp(`${Math.round(100 * sum)}% full of oxygen`),
      );
    }
    assert.match(written(p, "/worked"), /Worked out/);
  });

  void test("the air sac holds as many of each as its count at every step, and what is named is there", () => {
    const { days } = M.LAST;
    for (let step = 0; step <= days; step++) {
      const p = { shows: "days", step } as const;
      const n = (k: string): number =>
        [...drawnKeys(els(p))].filter((key) =>
          new RegExp(`^${k}\\d+$`).test(key),
        ).length;
      assert.equal(n("germ"), M.DAYS.germs[step], `${step} germs`);
      assert.equal(n("macrophage"), M.DAYS.macrophages[step]);
      assert.equal(n("neutrophil"), M.DAYS.neutrophils[step]);
      assert.equal(n("red"), M.DAYS.reds[step]);
      const here = drawnKeys(els(p));
      for (const [key, many] of [
        ["germs", M.DAYS.germs[step]!],
        ["macrophages", M.DAYS.macrophages[step]!],
        ["neutrophils", M.DAYS.neutrophils[step]!],
        ["reds", M.DAYS.reds[step]!],
        ["fluid", M.DAYS.fluid[step]!],
        ["fibrin", M.DAYS.fibrin[step]!],
      ] as const) {
        assert.equal(here.has(`${key}Name`), many > 0, `${step} ${key}`);
      }
      assert.equal(here.has("airLeft"), M.DAYS.fluid[step]! < 1);
    }
    // No cell lies on another while the sac is full.
    const cells = Array.from({ length: M.DAYS.neutrophils[2] }, (_, i) =>
      shapes({ shows: "days", step: 2 }, `neutrophil${i}`, "body").flat(),
    );
    const mid = cells.map((c): Vec => {
      const [x, y] = [span(c, 0), span(c, 1)];
      return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
    });
    assert.ok(
      mid.every((a, i) =>
        mid
          .slice(i + 1)
          .every((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.4),
      ),
    );
  });

  void test("what was seen in monkeys and in people is said to be, and its bars are the counts", () => {
    const p = { shows: "days" } as const;
    assert.match(written(p, "/monkeys/head"), /Seen in monkeys/);
    assert.match(written(p, "/cleared/head"), /Seen in people/);
    assert.match(written({ ...p, step: 0 }, "/asleep/"), /Seen in people/);
    const [red, gray] = M.MONKEYS;
    assert.ok(red.to < gray.from);
    const days = (m: (typeof M.MONKEYS)[number]): number => m.to - m.from + 1;
    assert.ok(
      near(
        (wide(p, red.key, "bar") + 0.04) / days(red),
        (wide(p, gray.key, "bar") + 0.04) / days(gray),
        1e-3,
      ),
    );
    for (const c of M.CLEARED) {
      assert.ok(
        near(
          wide(p, c.key, "bar") / wide(p, c.key, "track"),
          c.clear / c.of,
          1e-3,
        ),
      );
      assert.match(
        written(p, `/${c.key}Count`),
        new RegExp(`${c.clear} of ${c.of} people`),
      );
    }
  });

  void test("the X-ray is said to be a drawing, and its shadow is where the lobe is filled", () => {
    const p = { shows: "places" } as const;
    assert.match(written(p, "/filmSaid/"), /not a photograph/);
    const from = (key: readonly string[], mid: number): number => {
      const [a, b] = span(shapes(p, ...key).flat(), 0);
      return (a + b) / 2 - mid;
    };
    const middle = (key: readonly string[]): number => {
      const [a, b] = span(shapes(p, ...key).flat(), 0);
      return (a + b) / 2;
    };
    const lobe = from(["oneLobe", "affected"], middle(["oneLobe", "lungs"]));
    const shadow = from(["film", "shadow"], middle(["film", "airInLungs"]));
    assert.ok(near(lobe, shadow, 0.02));
    // The person's right is on the picture's left.
    assert.ok(lobe < 0);
    const sides = shapes(p, "patches", "affected").map(
      (o) => span(o, 0)[0] < middle(["patches", "lungs"]),
    );
    assert.equal(sides.length, M.PATCHES.length);
    assert.ok(sides.includes(true) && sides.includes(false));
    const said = written(p, "/seen/");
    for (const s of M.SHOWN) {
      assert.match(said, new RegExp(`${s.of}  `));
    }
    assert.match(said, /Some had two/);
  });

  void test("of each 100 people as many have a color as the studies found", () => {
    const p = { shows: "causes" } as const;
    for (const who of ["adults", "children"] as const) {
      const n = M.inHundred(who);
      assert.equal(
        Object.values(n).reduce((a, b) => a + b, 0),
        100,
        who,
      );
      for (const k of ["virus", "bacteria", "both", "other", "none"] as const) {
        assert.equal(shapes(p, who, k).length, n[k], `${who} ${k}`);
      }
    }
    assert.match(
      M.CAUSES_SAID[0],
      new RegExp(`in ${M.inHundred("adults").none}\\.`),
    );
    assert.ok(M.inHundred("children").virus > 50, "a virus in most");
    assert.match(written(p, "/who/"), /2,259 adults.*US, 2010 to 2012/);
    assert.match(written(p, "/whoChildren/"), /2,222 children/);
    assert.match(written(p, "/limits/"), /Tests miss some.*before COVID-19/);
  });

  void test("the bars by age are as tall as their numbers, with a place and a year", () => {
    const p = { shows: "ages" } as const;
    for (const [key, rows] of [
      ["stays", M.STAYS],
      ["deaths", M.DEATHS],
    ] as const) {
      const bars = shapes(p, key, "bar");
      assert.equal(bars.length, rows.length);
      const tall = bars.map((b) => span(b, 1)[1] - span(b, 1)[0]);
      const most = Math.max(...rows.map((r) => r[1]));
      for (const [i, [age, n]] of rows.entries()) {
        assert.ok(near(tall[i]! / Math.max(...tall), n / most, 1e-3), age);
        assert.match(written(p, `/${key}/count${i}`), new RegExp(n.toFixed(1)));
      }
      assert.equal(rows.at(-1)![1], most, "the oldest have the most");
    }
    assert.match(written(p, "/staysWhere"), /US cities, 2010 to 2012/);
    assert.match(written(p, "/deathsHead/"), /the world, 2021/);
    assert.match(written(p, "/deathsAge/"), /COVID-19 isn't counted/);
  });

  void test("antibiotics leave the viruses, a filled sac gets no more oxygen, and the trial's bars are its counts", () => {
    const at = (step: number, ...k: string[]): number =>
      shapes({ shows: "helps", step }, ...k).length;
    assert.equal(at(1, "antibiotics", "killed"), 12);
    assert.equal(at(2, "antibiotics", "killed"), 0);
    assert.equal(
      at(2, "antibiotics", "viruses"),
      at(0, "antibiotics", "viruses"),
    );
    assert.ok(
      at(3, "richerAir", "partFilled", "bits") >
        at(2, "richerAir", "partFilled", "bits"),
    );
    assert.equal(at(3, "richerAir", "wholeFilled", "bits"), 0);
    const tall = (...k: string[]): number => {
      const [a, b] = span(
        shapes({ shows: "helps" }, "prevented", ...k).flat(),
        1,
      );
      return b - a;
    };
    const each = tall("anyCauseWithout") / M.TRIAL[1].without;
    for (const r of M.TRIAL) {
      assert.ok(near(tall(`${r.key}Without`), r.without * each, 1e-3), r.key);
      assert.ok(near(tall(`${r.key}With`), r.with * each, 1e-3), r.key);
    }
    assert.match(written({ shows: "helps" }), /too close to tell apart/);
    assert.match(written({ shows: "helps" }), /it can kill/);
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
    for (const shows of M.PNEUMONIA_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.PNEUMONIA_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.pneumoniaAnchors(build(p)))) {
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
    const ON = /\/mixed\/\w+Parts$|\/blood$|\/(itsTypes|anyCause)(N|M\/says)$/;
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
            /\/(past|ground|vessel\/(body|flow))$/.test(key)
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
              (/\/(axis|fissures)$/.test(key) &&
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
    for (const shows of M.PNEUMONIA_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Pneumonia.absent!(
        M.Pneumonia.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(filled|days|places|causes|ages|helps)"/.exec(
          how,
        )![1] as M.PneumoniaView;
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
