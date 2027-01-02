/**
 * What depression is (depression.ts): every view, at every step, says
 * where help is now, and nothing anywhere names a way of ending a life;
 * one state moves the path, the person and the four signs, down and as
 * plainly back up; dots and bars are the numbers given; no gain without
 * its harm; both sides on serotonin; and no test, no dose, no medicine's
 * name, and no blame.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import * as M from "../src/depression.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import { SOURCES } from "../src/sources.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Depression";
type Shown = Partial<M.DepressionBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "what"];
const steps = (shows: M.DepressionView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.DEPRESSION_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.DEPRESSION_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.DepressionBuild => ({
  shows: "what",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawDepression(build(p));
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
    .join(" ")
    .replace(/\s+/g, " ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);

void suite("depression", { concurrency: false }, () => {
  /** How many dots of each kind a hundred has. */
  const counts = (p: Shown, k: string, ...parts: string[]): number[] =>
    parts.map((part) => shapes(p, k, part).length);
  /** The guide's section on it, as it is written. */
  const guide = (): string => {
    const all = fs.readFileSync(
      new URL("../../core/src/guides.ts", import.meta.url),
      "utf8",
    );
    const from = all.indexOf("\nDEPRESSION\n");
    assert.ok(from > 0);
    return all.slice(from, all.indexOf("\n\n", from));
  };

  void test("every view says where help is now, at every step, at full strength and in one place", () => {
    assert.match(
      M.HELP_NOW,
      /Help is there now: call or text 988 \(US\), your emergency number, or a crisis line/,
    );
    const where = JSON.stringify(markBox(of({}, "helpBand")[0]!));
    for (const p of ALL) {
      assert.equal(written(p, "/helpNow/"), M.HELP_NOW, name(p));
      const band = of(p, "helpNow");
      assert.ok(band.length > 1, name(p));
      for (const m of band) {
        assert.ok(m.opacity === undefined || m.opacity === 1, name(p));
      }
      assert.equal(JSON.stringify(markBox(of(p, "helpBand")[0]!)), where);
    }
    // The guide says it before it says how to draw.
    const says = guide();
    assert.ok(says.indexOf("988") < says.indexOf("Depression draws"));
    assert.match(says, /before any picture.*988.*stay with them/s);
  });

  void test("no way of ending a life is named, in the picture, the guide or the sources", () => {
    const sources = JSON.parse(
      fs.readFileSync(
        new URL("../rigs/specs/depression.json", import.meta.url),
        "utf8",
      ),
    ) as { sources: (keyof typeof SOURCES)[] };
    const all = [
      ...STATES.map((p) => written(p)),
      guide(),
      JSON.stringify(sources),
      JSON.stringify(sources.sources.map((id) => SOURCES[id])),
    ].join(" ");
    assert.doesNotMatch(
      all,
      /overdos|poison|\bhang|\bjump|\bgun|firearm|weapon|\bcut(ting)? (their|your|them)|\bdrown|\bbridge|\brope|\bknife|\bpills?\b|lethal|commit(ted)? suicide|successful suicide/i,
    );
    // The word itself is said only where it leads to help, or is a
    // source's warning.
    for (const p of STATES) {
      for (const [k, s] of texts(els(p))) {
        if (/suicid/i.test(s)) {
          assert.match(
            k,
            /helpSays|afraidForThem|firstWeeks|subtitle/,
            `${name(p)} ${k}`,
          );
        }
      }
    }
  });

  void test("one state moves the path, the person and the four signs, down and back up as far", () => {
    const at = (step: number): Shown => ({ shows: "course", step });
    const whole = [0, 1, 2, 3, 4];
    const sign = (step: number, key: string): number =>
      wide(at(step), key, "sign") / wide(at(step), key, "signOf");
    for (const step of [...whole, 0.4, 1.5, 2.7, 3.3]) {
      const month = M.monthAt(step);
      const [x, y] = M.wayAt(month);
      // The person stands on the path where the state says.
      const feet = span(shapes(at(step), "someone", "legs").flat(), 1)[0];
      assert.ok(Math.abs(feet - y) < 0.08, `step ${step}`);
      const [a, b] = span(shapes(at(step), "someone", "legs").flat(), 0);
      assert.ok(a < x && b > x);
      for (const { key, behind } of M.SIGNS) {
        assert.ok(
          near(sign(step, key), M.levelAt(month - behind)),
          `${key} at ${step}`,
        );
      }
    }
    for (const { key } of M.SIGNS) {
      const v = whole.map((step) => sign(step, key));
      assert.ok(v[1]! < v[0]! && v[2]! < v[1]!, `${key} sinks`);
      assert.ok(v[3]! > v[2]! && v[4]! > v[3]!, `${key} comes back`);
      assert.ok(Math.abs(v[4]! - v[0]!) < 0.03, `${key} comes all the way`);
      assert.equal(written(at(4), `/${key}/signSays`), "as usual");
      assert.notEqual(written(at(2), `/${key}/signSays`), "as usual");
    }
    // They bow at the lowest, and stand up again.
    const tall = (step: number): number => {
      const [a, b] = span(shapes(at(step), "someone").flat(), 1);
      return b - a;
    };
    assert.ok(tall(2) < tall(0) - 0.1 && near(tall(4), tall(0), 0.02));
    // Sleep is back before hope is, as the words say.
    assert.ok(sign(3, "sleeping") > sign(3, "hoping") + 0.15);
    assert.match(M.COURSE_SAID[3], /Sleep often returns before hope/);
    // Nobody is alone at the bottom, or after it.
    for (const step of [2, 3, 4]) {
      assert.ok(has(at(step), "besideThem"));
    }
    assert.match(M.COURSE_SAID[0], /no forecast/);
    assert.match(M.COURSE_SAID[2], /part of the illness/);
    assert.match(M.COURSE_SAID[4], /Most people get better/);
  });

  void test("sadness comes and goes, and depression is there nearly every day for more than two weeks", () => {
    const p = { shows: "what" } as const;
    for (const [part, low] of [
      ["sadness", M.LOW_DAYS.sadness],
      ["depression", M.LOW_DAYS.depression],
    ] as const) {
      assert.equal(shapes(p, part, "lowDays").length, low.length);
      assert.equal(shapes(p, part, "usualDays").length, M.DAYS - low.length);
    }
    const run = (days: readonly number[], n: number): number =>
      Math.max(
        ...Array.from(
          { length: M.DAYS - n + 1 },
          (_, i) => days.filter((d) => d >= i && d < i + n).length,
        ),
      );
    assert.ok(run(M.LOW_DAYS.depression, 14) >= 13);
    assert.ok(run(M.LOW_DAYS.sadness, 14) <= 7);
    assert.ok(!has({ ...p, step: 0 }, "depression"));
    assert.match(
      written(p, "/isNot/"),
      /Not weakness\..*Not laziness\..*Not a choice\./,
    );
    assert.match(
      M.WHAT_SAID[1],
      /most of the day, nearly every day, for two weeks or longer/,
    );
  });

  void test("the dots and bars are the numbers given, each with its group", () => {
    const c = { shows: "cause" } as const;
    for (const { key, times } of M.RAISES) {
      assert.ok(near(wide(c, key), times * M.PER_TIME), key);
      assert.equal(written(c, `/${key}Says`), `${times} times`);
    }
    const w = { shows: "who" } as const;
    assert.deepEqual(counts(w, "men", "counted", "rest"), [4, 96]);
    assert.deepEqual(counts(w, "women", "counted", "rest"), [6, 94]);
    assert.deepEqual(
      counts(w, "years23", "never", "again", "stays"),
      [50, 35, 15],
    );
    for (const { key, n } of M.RECOVERED) {
      assert.ok(near(wide(w, key), (wide(w, `${key}Of`) * n) / 100), key);
      assert.equal(written(w, `/${key}Says`), String(n));
    }
    assert.match(written(w, "/howLong/says"), /Adults in the Netherlands/);
    assert.match(written(w, "/comesBack/says"), /92 people in Baltimore, US/);
    assert.match(written(w, "/haveIt/says"), /Adults, worldwide, in 2023/);
    const f = { shows: "finding" } as const;
    for (const [k, n] of [
      ...M.TRIES.map(({ key, n }) => [key, n] as const),
      ["on", M.STAYED.on],
      ["off", M.STAYED.off],
    ] as const) {
      assert.ok(near(wide(f, k), (wide(f, `${k}Of`) * n) / 100), k);
      assert.equal(written(f, `/${k}Says`), String(n));
    }
    assert.match(
      written(f, "/nextTry/says"),
      /35 of 100 got there in all, not 67/,
    );
    assert.match(
      written(f, "/firstWeeks/"),
      /under 25 years may experience an increase/,
    );
  });

  void test("no gain is drawn without its harm, on a track as long, and compared with a placebo or usual care", () => {
    const ways = ["talking", "byMedicine", "moving", "stimulating"];
    for (const p of steps("treated", 4)) {
      for (const way of ways.filter((k) => has(p, k))) {
        for (const side of ["gain", "harm"]) {
          assert.ok(shapes(p, way, side).length > 0, `${name(p)} ${way}`);
        }
      }
      assert.match(written(p, "/measures"), /Measures differ/);
    }
    const p = { shows: "treated" } as const;
    const long = wide(p, "talkBetterOf");
    for (const [k, n] of [
      ["talkBetter", 41],
      ["talkUsual", 17],
      ["talkWorse", 5],
      ["talkWorseUsual", 12],
      ["medMuch", 24.5],
      ["medPlacebo", 9.6],
      ["medStopping", 31],
      ["medStoppingPlacebo", 17],
      ["magBetter", 29],
      ["magSham", 10],
      ["magStopped", 4.5],
    ] as const) {
      assert.ok(near(wide(p, `${k}Of`), long), k);
      assert.ok(near(wide(p, k), (long * n) / 100), k);
      assert.equal(written(p, `/${k}Says`), String(n));
    }
  });

  void test("both sides on serotonin stand together, and the medicines aren't said to do nothing", () => {
    for (const step of [0.5, 1, 2]) {
      const p = { shows: "cause", step } as const;
      assert.equal(has(p, "imbalance"), has(p, "notTheMedicine"));
    }
    const c = { shows: "cause" } as const;
    assert.match(
      written(c, "/imbalance/"),
      /found no steady link.*Other researchers answer.*17 people.*20 without/,
    );
    assert.match(written(c, "/notTheMedicine/"), /some people are helped/);
    assert.match(M.CAUSE_SAID[1], /too simple\. So is saying/);
    assert.match(M.CAUSE_SAID[2], /nothing to be ashamed of/);
  });

  void test("nothing reads as a test, a dose or a medicine to take, and nobody is blamed or said to have it", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /\bmg\b|\bdoses\b|sertraline|fluoxetine|citalopram|paroxetine|venlafaxine|mirtazapine|ketamine|amitriptyline|\bscore|questionnaire|you have depression|you are depressed|suffer|victim|cheer up|cure/i,
    );
    assert.match(written({ shows: "looks" }, "/noTest/"), /This isn't a test/);
    assert.match(
      written({ shows: "close", step: 0 }, "/afraidForThem/"),
      /ask plainly.*listen.*stay with them.*emergency number, at once\. Don't leave them alone/,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.DEPRESSION_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.DEPRESSION_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.depressionAnchors(build(p)))) {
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
        // The help's band and the ground are what those words are written on.
        .filter((m) => !/\/(helpBand|ground)$/.test(m.key))
        .flatMap((m) =>
          outlines(m).map((o) => ({ key: m.key, points: [...o] })),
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
              (/\/path$/.test(key) &&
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
    for (const shows of M.DEPRESSION_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Depression.absent!(
        M.Depression.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.DEPRESSION_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
