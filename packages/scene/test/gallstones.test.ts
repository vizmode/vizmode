/**
 * Gallstones (gallstones.ts): people and bars are the counts given, an
 * emptied gallbladder is smaller by its volume, each stone stuck lies in
 * the place its number names, a sketch is said to be one, and nothing
 * drawn reads as advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/gallstones.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Gallstones";
type Shown = Partial<M.GallstoneBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "forms"];
const steps = (shows: M.GallstoneView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.GALLSTONE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.GALLSTONE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.GallstoneBuild => ({
  shows: "forms",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawGallstones(build(p));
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

void suite("gallstones", { concurrency: false }, () => {
  void test("crystals gather into a stone, and of each 100 people as many have a color as the studies found", () => {
    const at = (step: number, ...k: string[]): number =>
      shapes({ shows: "forms", step }, ...k).length;
    assert.equal(at(0, "crystals"), 0);
    assert.equal(at(1, "crystals", "faces"), at(2, "crystals", "faces"));
    assert.equal(at(1, "mucus"), 0);
    assert.ok(at(2, "mucus") > 0);
    assert.equal(at(3, "crystals"), 0);
    assert.ok(at(3, "grownStone") > 0);
    const spread = (step: number): number =>
      wide({ shows: "forms", step }, "crystals", "faces");
    assert.ok(spread(2) < spread(1) / 2);
    for (const who of ["germany", "china"] as const) {
      const n = M.inHundred(who);
      const { counted, people } = M.KINDS[who];
      const sum = (o: Readonly<Record<string, number>>): number =>
        Object.values(o).reduce((a, b) => a + b, 0);
      assert.equal(sum(n), 100, who);
      assert.equal(sum(counted), people, who);
      for (const k of ["cholesterol", "pigment", "mixed", "other"] as const) {
        assert.equal(
          shapes({ shows: "forms" }, `${who}People`, k).length,
          n[k],
          `${who} ${k}`,
        );
      }
    }
    assert.ok(M.inHundred("germany").cholesterol > 50);
    assert.ok(M.inHundred("china").cholesterol < 40);
    const says = written({ shows: "forms" }, "/shares/");
    assert.match(says, /Germany 1,025 people 2001 to 2005/);
    assert.match(says, /Guangzhou, China 807 people 2009 to 2012/);
  });

  void test("an emptied gallbladder is smaller by its volume, and small drops hold the big one's fat", () => {
    const { before, after } = M.VOLUMES;
    assert.ok(near(M.LEFT * M.LEFT * M.LEFT, after / before, 1e-3));
    const p = { shows: "job" } as const;
    const long = (...k: string[]): number => wide(p, "emptied", ...k);
    assert.ok(
      near(long("after", "wall") / long("before", "wall"), M.LEFT, 5e-3),
    );
    const says = written(p, "/emptied/");
    assert.match(says, /70 people.*Italy/);
    assert.match(says, new RegExp(`${Math.round(before)} mL`));
    assert.match(says, new RegExp(`${Math.round(after)} mL`));
    const small = shapes(p, "smallDrops", "small");
    assert.equal(small.length, M.BROKEN.drops);
    const { drops, thinner } = M.BROKEN;
    assert.equal(drops, thinner * thinner * thinner);
    const ratio =
      wide(p, "smallDrops", "big") /
      (span(small[0]!, 0)[1] - span(small[0]!, 0)[0]);
    assert.ok(near(ratio, thinner, 1e-3));
    assert.match(
      written(p, "/smallDrops/"),
      new RegExp(`${drops} small drops.*${thinner} times`),
    );
    // Bile is held back until a meal, and then runs out.
    const has = (step: number, k: string): boolean =>
      drawnKeys(els({ ...p, step })).has(k);
    // The arrows of water lie about a full one, clear of its name.
    const full = wide({ ...p, step: 1 }, "gallbladder", "wall");
    for (let step = 0; step <= 2; step += 0.05) {
      if (has(step, "waterOut")) {
        const now = wide({ ...p, step }, "gallbladder", "wall");
        assert.ok(now > 0.96 * full, `${step}`);
      }
    }
    assert.ok(has(1, "filling") && !has(1, "pouring"));
    assert.ok(has(2, "pouring") && !has(2, "filling"));
  });

  void test("the pain is a sketch that rises while the stone is in the neck, and 595 people are 595 dots", () => {
    const p = { shows: "hurts" } as const;
    assert.match(written(p, "/sketch"), /a sketch, not measured/);
    const pain = (step: number): number =>
      span(shapes({ ...p, step }, "attack", "now").flat(), 1)[1];
    const right = (step: number): number =>
      span(shapes({ ...p, step }, "cutOpen", "stone", "face").flat(), 0)[1];
    assert.ok(pain(0) < pain(1) && pain(1) < pain(2) && pain(3) < pain(2));
    assert.ok(right(1) > right(0) + 1 && right(2) > right(3) + 1);
    const { people, complicated, plain } = M.CARRIERS;
    assert.equal(complicated, Math.round(0.072 * people));
    assert.equal(plain, Math.round(0.094 * people));
    const n = (k: string): number => shapes(p, "people", k).length;
    assert.equal(n("complicated"), complicated);
    assert.equal(n("plain"), plain);
    assert.equal(n("none"), people - complicated - plain);
    assert.match(
      written(p, "/carriers/"),
      /595 people in Copenhagen.*496.*56.*43.*1982 to 1994.*17\.5 years/,
    );
    assert.match(written(p, "/told/"), /220 patients in Norway/);
  });

  void test("each stuck stone is in its own place, and harms what its number says", () => {
    const p = { shows: "stuck" } as const;
    const color = (step: number, ...k: string[]): unknown =>
      of({ ...p, step }, ...k)[0]!.fill;
    const stones = (step: number): string[] =>
      M.PLACES_STUCK.map((q) => q.key).filter((k) =>
        drawnKeys(els({ ...p, step })).has(k),
      );
    const keys = M.PLACES_STUCK.map((q) => q.key);
    assert.deepEqual(stones(0), []);
    for (const i of [0, 1, 2]) {
      assert.deepEqual(stones(i + 1), [keys[i]]);
    }
    assert.deepEqual(stones(4), keys);
    const wall = (s: number): unknown => color(s, "gallbladder", "wall");
    const pancreas = (s: number): unknown => color(s, "pancreas", "body");
    assert.notDeepEqual(wall(1), wall(0));
    assert.deepEqual(wall(2), wall(0));
    assert.deepEqual(pancreas(1), pancreas(0));
    assert.deepEqual(pancreas(2), pancreas(0));
    assert.notDeepEqual(pancreas(3), pancreas(0));
    // The first lies in the gallbladder, the second in the duct above the pancreas, the third in the pancreas's head.
    const [neck, duct, end] = M.PLACES_STUCK.map((q) => q.at);
    const on = (part: string, at: Vec): boolean =>
      of({ ...p, step: 0 }, part, part === "pancreas" ? "body" : "wall").some(
        (m) => inside(m, at),
      );
    assert.ok(on("gallbladder", neck!) && !on("gallbladder", duct!));
    assert.ok(on("pancreas", end!) && !on("pancreas", duct!));
    // Each number is beside its own stone, and on no organ it doesn't name.
    for (const [i, q] of M.PLACES_STUCK.entries()) {
      const far = (o: (typeof M.PLACES_STUCK)[number]): number =>
        Math.hypot(q.badge[0] - o.at[0], q.badge[1] - o.at[1]);
      assert.ok(far(q) < 0.7, q.key);
      assert.ok(
        M.PLACES_STUCK.every((o) => o === q || far(o) > far(q)),
        q.key,
      );
      const organs = ["liver", "gallbladder", "duodenum", "pancreas"];
      const under = organs.filter((o) =>
        of({ ...p, step: 0 }, o).some((m) => inside(m, q.badge)),
      );
      assert.deepEqual(under, i === 2 ? ["pancreas"] : [], q.key);
    }
    assert.match(written(p), /43 had a complication/);
    assert.match(written(p, "/howOften/"), /595 people in Copenhagen/);
    assert.match(written(p), /aren't one person's/);
  });

  void test("every bar of who has them is as long as its number, on one scale", () => {
    const p = { shows: "who" } as const;
    for (const r of [...M.COPENHAGEN, ...M.US, M.STRONG_HEART]) {
      for (const sex of ["women", "men"] as const) {
        assert.ok(near(wide(p, r.key, sex), r[sex] * M.PER, 1e-6), r.key);
        assert.match(
          written(p, `/${r.key}/${sex}Share`),
          new RegExp(`^${r[sex]}$`),
        );
      }
      assert.ok(r.women > r.men, r.key);
    }
    assert.ok(M.STRONG_HEART.women > 50);
    const says = written(p);
    assert.match(says, /3,608 people, 1982 to 1984/);
    assert.match(says, /14,000 people, ages 20 to 74, 1988 to 1994/);
    assert.match(says, /3,296 people of 13 tribes/);
    assert.match(says, /can't be compared directly/);
  });

  void test("the gallbladder goes when it is taken out, and the trial's bars are its counts", () => {
    const p = { shows: "treated" } as const;
    const has = (step: number, k: string): boolean =>
      drawnKeys(els({ ...p, step })).has(k);
    assert.ok(has(0, "gallbladder") && !has(1, "gallbladder"));
    assert.ok(!has(0, "takenOut") && has(1, "takenOut"));
    assert.ok(has(2, "straight") && has(3, "tube") && !has(4, "tube"));
    const { each, ...groups } = M.TRIAL;
    const [one, two] = [groups.surgery, groups.wait];
    const had = (g: typeof one | typeof two): number =>
      Math.round((100 * g.had) / each);
    assert.ok(
      near(
        wide(p, "trial", "surgeryHad") / wide(p, "trial", "waitHad"),
        had(one) / had(two),
        1e-6,
      ),
    );
    const scale = wide(p, "trial", "surgeryStart") / one.start;
    for (const [k, g] of Object.entries(groups)) {
      assert.ok(near(wide(p, "trial", `${k}Start`), g.start * scale, 1e-6), k);
      assert.ok(near(wide(p, "trial", `${k}Later`), g.later * scale, 1e-6), k);
      assert.match(written(p, `/${k}HadSays`), new RegExp(`^${had(g)}$`));
    }
    assert.match(written(p, "/trial/"), /434 adults.*UK, 2016 to 2019/);
  });

  void test("nothing drawn is advice but the one call for help, and no medicine is named", () => {
    const all = STATES.map((p) => written(p)).join(" ");
    assert.match(
      all,
      /Severe belly pain, a high fever or yellow skin needs a doctor at once/,
    );
    assert.doesNotMatch(
      all,
      /\byou\b|\byour\b|should|\btry\b|\bavoid|optimal|healthier|\bsafe|recipe|ursodiol|\bacid\b/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.GALLSTONE_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.GALLSTONES_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.gallstonesAnchors(build(p)))) {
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
    const ON = /\/liverName$|\/n$/;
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
            /\/(liver\/body|disc|pancreas\/body)$/.test(key)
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
              (/\/(\w+Leader|axes|all|\w*Wall|\w*Bile|was|body|opening|duct|down)$/.test(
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
    for (const shows of M.GALLSTONE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Gallstones.absent!(
        M.Gallstones.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(forms|job|hurts|stuck|who|treated)"/.exec(
          how,
        )![1] as M.GallstoneView;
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
