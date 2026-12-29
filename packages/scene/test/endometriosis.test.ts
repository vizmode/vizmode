/**
 * Endometriosis (endometriosis.ts): dots and bars are the numbers given,
 * the uterus's lining goes and what a patch sheds stays, no idea of how
 * it begins is called settled, each study is named where it is used, and
 * nothing drawn reads as advice but when to get help.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as M from "../src/endometriosis.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Endometriosis";
type Shown = Partial<M.EndometriosisBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "places"];
const steps = (shows: M.EndometriosisView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.ENDOMETRIOSIS_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.ENDOMETRIOSIS_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.EndometriosisBuild => ({
  shows: "places",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawEndometriosis(build(p));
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

void suite("endometriosis", { concurrency: false }, () => {
  /** How many dots of a hundred are counted, and how many aren't. */
  const counts = (p: Shown, ...k: string[]): number[] =>
    ["counted", "rest"].map((kind) => shapes(p, ...k, kind).length);
  const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);
  const mid = (p: Shown, ...k: string[]): Vec => {
    const all = shapes(p, ...k).flat();
    const [x, y] = [span(all, 0), span(all, 1)];
    return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
  };

  void test("patches are outside the uterus, each number is on its place, and the bars are the study's", () => {
    const p = { shows: "places" } as const;
    assert.ok(!has({ ...p, step: 0 }, "patches"));
    for (const from of ["front", "sideOrgans"]) {
      const wall = of(p, from, "wall")[0]!;
      const patches = shapes(p, from, "patches");
      assert.ok(patches.length > 4, from);
      for (const dot of patches) {
        const [x, y] = [span(dot, 0), span(dot, 1)];
        assert.ok(
          !inside(wall, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]) ||
            dot.some((q) => !inside(wall, q)),
          `${from}: a patch lies within the uterus`,
        );
      }
    }
    for (const f of M.FOUND) {
      assert.ok(near(size(0, p, f.key), f.had * M.PER_FOUND), f.key);
      assert.equal(written(p, `/${f.key}Says`), String(Math.round(f.had)));
      assert.equal(written(p, `/${f.key}Badge/`), String(f.n));
    }
    // Each number is by its place: on the ovary, and on the bladder.
    const by = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const ovary = shapes(p, "front", "ovaries").flat();
    const badge = mid(p, "onOvary", "disk");
    assert.ok(Math.min(...ovary.map((q) => by(q, badge))) < 0.35);
    const bladder = shapes(p, "sideOrgans", "bladder").flat();
    const five = mid(p, "onBladder", "disk");
    assert.ok(Math.min(...bladder.map((q) => by(q, five))) < 0.45);
    assert.match(
      written(p, "/found/"),
      /1,101 patients in France, 1989 to 2009/,
    );
  });

  void test("the lining grows, is shed and leaves; what a patch sheds stays, immune cells gather and scars reach the next organ", () => {
    const at = (step: number): Shown => ({ shows: "month", step });
    /** How much of the space inside is taken by the lining. */
    const room = (n: number): number => size(0, at(n), "uterus", "cavity");
    assert.ok(room(1) < room(0) && room(2) > room(1));
    assert.ok(
      size(0, at(1), "patch", "body") > size(0, at(0), "patch", "body"),
    );
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((n) =>
        ["leaving", "trapped", "gathering", "scars"].filter((k) =>
          has(at(n), k),
        ),
      ),
      [[], [], ["leaving", "trapped"], ["gathering"], ["gathering", "scars"]],
    );
    // What the uterus sheds goes below it.
    const [low] = span(shapes(at(2), "leaving").flat(), 1);
    const [floor] = span(shapes(at(2), "uterus", "wall").flat(), 1);
    assert.ok(low < floor);
    // Each scar runs from the patch to the organ above.
    const above = span(shapes(at(4), "around", "above").flat(), 1)[0];
    const [bottom, top] = span(shapes(at(4), "scars").flat(), 1);
    assert.ok(top > above);
    assert.ok(bottom < span(shapes(at(4), "patch").flat(), 1)[1]);
    const n = Math.round(M.STUCK);
    assert.match(
      written(at(4), "/stuck/"),
      new RegExp(`${n} of 100 of 1,101 patients in France.*1989 to 2009`),
    );
    assert.match(written(at(1), "/answers/"), /can respond/);
    assert.match(written(at(2), "/noWayOut/"), /may bleed/);
  });

  void test("how much there is isn't tied to how much it hurts", () => {
    const p = { shows: "pain" } as const;
    const patches = (k: string): number => shapes(p, k, "patches").length;
    assert.equal(patches("little"), 1);
    assert.ok(patches("much") > 6);
    assert.match(written(p, "/littleSays"), /hurt very much/);
    assert.match(written(p, "/muchSays"), /hurt little, or not at all/);
    const { milan, chance, without } = M.LINKED;
    const says = written(p, "/studies");
    assert.match(
      says,
      new RegExp(`${milan.toLocaleString("en-US")} women in Milan.*loosely`),
    );
    assert.match(
      says,
      new RegExp(
        `Norway, ${chance.people} women.*${chance.pain} of 100 had pelvic pain; of ${without.people} without it, ${without.pain} of 100`,
      ),
    );
  });

  void test("three ideas stand side by side, each with what it leaves open, and none is called settled", () => {
    const p = { shows: "begin" } as const;
    const ideas = ["backward", "inPlace", "carried"];
    const x = ideas.map((k) => mid(p, k, "wall")[0]);
    assert.ok(x[0]! < x[1]! && x[1]! < x[2]!);
    for (const k of ideas) {
      assert.ok(written(p, `/${k}/fits`).length > 20, k);
      assert.ok(written(p, `/${k}/doesnt`).length > 20, k);
    }
    assert.match(
      written(p, "/backward/"),
      new RegExp(`${M.BACKWARD} of 100 women with open tubes.*1984`),
    );
    assert.match(written(p, "/subtitle"), /None of these is settled/);
    // The first idea's arrows run from the uterus out to the tubes' ends.
    const flow = shapes(p, "flow0", "tip").flat();
    assert.ok(Math.abs(span(flow, 0)[0] - x[0]!) > 1);
  });

  void test("the dots and years of who has it are the studies' numbers", () => {
    const p = { shows: "who" } as const;
    for (const c of M.COMMON) {
      const n = Math.round(c.had);
      assert.deepEqual(counts(p, c.key), [n, 100 - n], c.key);
      assert.match(written(p, `/${c.key}Says`), new RegExp(`${n} of 100`));
    }
    const from = written(p, "/delay/from");
    for (const d of M.DELAY) {
      assert.ok(near(size(0, p, d.key), d.years * M.PER_YEAR), d.key);
      assert.equal(written(p, `/${d.key}Says`), d.years.toFixed(1));
      assert.match(from, new RegExp(`${d.people} .*\\(${d.of}\\)`));
    }
    assert.deepEqual(counts(p, "mistaken"), [M.MISTAKEN, 100 - M.MISTAKEN]);
    assert.match(
      written(p, "/why/"),
      new RegExp(`Austria and Germany, ${M.MISTAKEN} of 100`),
    );
  });

  void test("births and pregnancies are drawn with endometriosis and without, and surgery again as worked out", () => {
    const p = { shows: "children" } as const;
    const { birth, pregnant, afterInfertility: after } = M.FINLAND;
    for (const [k, v] of [
      ["hadChildren", birth],
      ["pregnancies", pregnant],
    ] as const) {
      for (const [side, had] of [
        ["With", v.with],
        ["Without", v.without],
      ] as const) {
        const n = Math.round(had);
        assert.deepEqual(counts(p, `${k}${side}`), [n, 100 - n], k);
      }
      const says = written(p, `/${k}/from`);
      assert.match(says, /Finland/);
      assert.ok(says.includes(v.people.toLocaleString("en-US")), k);
      assert.ok(says.includes(v.others.toLocaleString("en-US")), k);
    }
    const n = Math.round(after.had);
    assert.deepEqual(counts(p, "later"), [n, 100 - n]);
    assert.match(written(p, "/trouble/"), /4,374 women in Finland.*66 of 100/);
    const t = { shows: "treated" } as const;
    for (const g of M.AGAIN) {
      for (const [i, had] of g.had.entries()) {
        assert.ok(near(size(0, t, `${g.key}${i}`), had * M.PER_AGAIN));
        assert.equal(written(t, `/${g.key}${i}Says`), String(Math.round(had)));
        assert.equal(written(t, `/${g.key}${i}When`), `${M.YEARS[i]} years`);
      }
    }
    assert.match(
      written(t, "/again/from"),
      /Cleveland, US \(2008\), worked out/,
    );
    // Bars side by side invite a comparison, so the picture says it isn't one.
    assert.match(
      written(t, "/again/from"),
      /weren't chosen by lot, so they can't be compared/,
    );
    const patches = (k: string): number => shapes(t, k, "patches").length;
    assert.ok(patches("ease") > 6);
    assert.equal(patches("takeOut"), 0);
  });

  void test("nothing drawn is advice but when to get help, and no medicine or test to do at home is named", () => {
    const help = written({ shows: "pain" }, "/help/");
    for (const sign of [
      /An ambulance: pelvic pain that is severe, getting worse/,
      /fainting; pain in the tip of the shoulder; trouble breathing/,
      /heavy bleeding from the vagina; or sudden confusion/,
      /Urgently: severe period pain that painkillers don't help/,
      /with a fever, or in a pregnancy/,
      /A doctor's visit: pain that affects everyday life, work or relationships/,
    ]) {
      assert.match(help, sign);
    }
    assert.doesNotMatch(
      STATES.map((p) => written(p)).join(" "),
      /\byou\b|\byour\b|should(?!er)|\btry\b|\bavoid|optimal|healthier|\bsafe|ibuprofen|naproxen|paracetamol|acetaminophen|progest|\bIUD\b|\bpill|agonist|\bmg\b|\bhome\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.ENDOMETRIOSIS_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.ENDOMETRIOSIS_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(
        M.endometriosisAnchors(build(p)),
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
    /** Words written on an organ or a disk, on purpose. */
    const ON =
      /\/(sBladder|\w+Badge\/n|on(Ovary|Bands|Hollow|Pouch|Bladder)\/n)$/;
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
          if (ON.test(a.key) && /\/(bladder(Rim)?|disk)$/.test(key)) {
            continue;
          }
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              (/\/(\w+Leader|tube(s|Rims)|wall(Rim)?|holds|bands|tailbone(Rim)?|bowel(Rim)?|drape|vagina|liningTissue|above|ground|ends|fibers|bandsOfScar|vessels|frontBone(Rim)?|shaft)$/.test(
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
    for (const shows of M.ENDOMETRIOSIS_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Endometriosis.absent!(
        M.Endometriosis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(places|month|pain|begin|who|children|treated)"/.exec(
          how,
        )![1] as M.EndometriosisView;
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
