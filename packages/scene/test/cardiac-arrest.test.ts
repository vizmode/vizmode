/**
 * Cardiac arrest (cardiac-arrest.ts), read back from the drawing: what to
 * do comes first and in order; the heart's walls, its signal, its trace
 * and the blood it pushes change together; the push is as deep as it
 * says; and the lines, bars and counts are the numbers given.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as A from "../src/cardiac-arrest.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "CardiacArrest";
type Shown = Partial<A.ArrestBuild>;
const steps = (shows: A.ArrestView, each: number): Shown[] =>
  Array.from({ length: A.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = A.ARREST_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  A.drawCardiacArrest({ shows: "act", step: 0, ...p });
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
const texts = (all: readonly Element[], at = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    if (e.kind === "group") {
      return texts(e.children, key);
    }
    return e.kind === "text" ? [[key, String(e.text)]] : [];
  });
/** How strongly each piece of text is drawn, its groups' opacities with it. */
const strengths = (all: readonly Element[], by = 1): number[] =>
  all.flatMap((e): number[] => {
    const own = by * (typeof e.opacity === "number" ? e.opacity : 1);
    return e.kind === "group"
      ? strengths(e.children, own)
      : e.kind === "text"
        ? [own]
        : [];
  });
const written = (p: Shown, part = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(part))
    .map(([, s]) => s)
    .join(" ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
/** A trace's own line, without the ground it runs over. */
const trace = (p: Shown, key: string): Vec[] =>
  [0, 1, 2].flatMap((i) => shapes(p, key, `line${i}`).flat());

void suite("cardiac arrest", { concurrency: false }, () => {
  void test("what to do comes unasked, whole and in order, by the American Heart Association's numbers", () => {
    const all = written({ shows: "act", step: A.LAST.act });
    assert.deepEqual(
      draw(USE, {}).marks.map((m) => m.key),
      marks({ shows: "act", step: A.LAST.act }).map((m) => m.key),
    );
    const order = [
      /Call the emergency number first/,
      /Tap the shoulders and shout/,
      /A gasp now and then is not normal breathing/,
      /911, 999, 112, or the number where you are/,
      /Send someone for a defibrillator/,
      /Hard and fast, in the middle of the chest/,
      /As soon as an AED comes, turn it on/,
      /until help takes over/,
      /doesn't replace a course/,
    ].map((r) => all.search(r));
    assert.ok(!order.includes(-1), order.join());
    assert.deepEqual(
      order,
      order.toSorted((a, b) => a - b),
    );
    const { from, to, inches, cm } = A.PUSHING;
    assert.ok(
      all.includes(
        `${from} to ${to} a minute, at least ${inches} inches (${cm} cm)`,
      ),
    );
    // Each step is there from the first, for whoever needs it now, its
    // words as strong as they will be.
    const last = strengths(els({ shows: "act", step: A.LAST.act }));
    assert.ok(last.length > 0);
    for (const p of steps("act", 1)) {
      assert.equal(written(p), all);
      assert.deepEqual(strengths(els(p)), last, name(p));
    }
  });

  void test("every other picture says to call first, and none names a medicine", () => {
    for (const p of STATES) {
      if (p.shows !== "act") {
        assert.match(
          written(p, "/callFirst"),
          /not breathing normally\? Call the emergency number, then push/,
          name(p),
        );
      }
      assert.doesNotMatch(
        written(p),
        /adrenaline|epinephrine|amiodarone|naloxone|aspirin|\bmg\b/i,
      );
    }
  });

  void test("the walls, the signal, the trace and the blood pushed out change together", () => {
    const all = steps("stops", 10);
    for (const p of all) {
      const t = p.step!;
      const [usual, now] = [A.heartAt(false, t), A.heartAt(true, t)];
      const wild = t >= A.STOPS_AT;
      assert.equal(now.wild, wild, name(p));
      assert.equal(drawnKeys(els(p)).has("wildSignal"), wild, name(p));
      if (wild) {
        // The walls never squeeze, no spike stands out, and nothing more is pushed.
        assert.ok(now.squeeze < 0.2 && now.squeeze > 0);
        assert.ok(Math.abs(now.trace) < 0.5);
        assert.equal(A.pushedBy(true, t).length, 2);
      } else {
        assert.deepEqual(now.pose, usual.pose);
        assert.ok(near(now.trace, usual.trace));
        assert.deepEqual(A.pushedBy(true, t), A.pushedBy(false, t));
      }
      const count = (key: string): number =>
        Number(/(\d+) time/.exec(written(p, key))![1]);
      assert.equal(count("/usualCount"), A.pushedBy(false, t).length);
      assert.equal(count("/arrestCount"), A.pushedBy(true, t).length);
    }
    // Read off the hearts: how much each one's outside moves once the signal is wild.
    const later = all.filter((p) => p.step! > 2.6);
    const moves = (heart: string): number =>
      long(
        later.map((p): Vec => [
          0,
          span(shapes(p, heart, "lowerChambers").flat(), 1)[0],
        ]),
        1,
      ) +
      long(
        later.map((p): Vec => [
          0,
          long(shapes(p, heart, "insides", "chambers").flat(), 0),
        ]),
        1,
      );
    assert.ok(moves("usual") > 4 * moves("arrest"), `${moves("arrest")}`);
    // And drops leave the usual heart only.
    assert.ok(later.some((p) => shapes(p, "usual", "bloodOut").length > 0));
    assert.ok(later.every((p) => shapes(p, "arrest", "bloodOut").length === 0));
    // Its trace has the two beats and then waves with no spike among them.
    const [end] = [{ shows: "stops", step: 6 } as const];
    const line = shapes(end, "arrestTrace", "line1").flat();
    const beats = shapes(end, "arrestTrace", "line0").flat();
    const usual = shapes(end, "usualTrace", "line0").flat();
    assert.ok(near(span(beats, 1)[1], span(usual, 1)[1], 0.02));
    assert.ok(long(line, 1) < 0.75 * long(beats, 1));
  });

  void test("a heart attack has a blocked artery and a beat, and a cardiac arrest neither", () => {
    const [one, , both] = steps("attack", 1);
    const alone = drawnKeys(els(one!));
    assert.ok(alone.has("blockedArtery") && alone.has("awake"));
    assert.ok(!alone.has("collapsed") && !alone.has("wildSignal"));
    assert.match(written(one!), /still beating/);
    assert.match(written(one!), /Call at once for this too/);
    const said = written(both!);
    assert.match(said, /can bring on/);
    assert.ok(said.includes("452 of 8,112"));
    assert.equal(Math.round((100 * A.LED.arrests) / A.LED.attacks), 6);
    assert.match(said, /about 6 in 100 \(Karam 2016\)/);
    assert.ok(
      long(trace(both!, "attackTrace"), 1) >
        1.4 * long(trace(both!, "wildTrace"), 1),
    );
  });

  void test("the breastbone goes down as far as it says, the heart is squeezed, and the spine lies still", () => {
    const [rest, pressed, up] = steps("pushes", 1);
    const lowest = (p: Shown): number =>
      span(shapes(p, "breastbone", "bones").flat(), 1)[0];
    const down = (lowest(rest!) - lowest(pressed!)) / A.PER_CM;
    assert.ok(near(down, A.PUSHING.cm, 0.15), `${down}`);
    assert.ok(near(lowest(up!), lowest(rest!)));
    const tall = (p: Shown): number =>
      long(shapes(p, "squeezed", "inside").flat(), 1);
    assert.ok(tall(pressed!) < 0.55 * tall(rest!));
    assert.deepEqual(
      shapes(pressed!, "spine", "bones"),
      shapes(rest!, "spine", "bones"),
    );
    // Heart, breastbone and spine never run into one another.
    for (const p of steps("pushes", 8)) {
      const [low, high] = span(shapes(p, "squeezed", "muscle").flat(), 1);
      assert.ok(low > span(shapes(p, "spine", "bones").flat(), 1)[1], name(p));
      assert.ok(high < lowest(p) + 0.17, name(p));
    }
  });

  void test("pushing moves a quarter of the usual flow, and a pause costs more than its own time", () => {
    const { from, to } = A.PAUSE;
    assert.ok(near(A.flowAt(from), A.PUSHED_FLOW, 0.1));
    // Over half a minute to come near its level, and over again after a pause.
    assert.ok(A.flowAt(0.3) < 0.7 * A.PUSHED_FLOW);
    assert.ok(A.flowAt(1) > 0.95 * A.PUSHED_FLOW);
    assert.ok(A.flowAt(to) < 0.35 * A.PUSHED_FLOW);
    assert.ok(A.flowAt(to + 0.25) < 0.75 * A.PUSHED_FLOW);
    assert.ok(A.flowAt(to + 1) > 0.95 * A.PUSHED_FLOW);
    const last = { shows: "pushes", step: 3 } as const;
    const ground = span(shapes(last, "flow", "axes").flat(), 1);
    const usual = span(shapes(last, "flow", "bar").flat(), 1);
    const line = span(shapes(last, "flow", "line").flat(), 1);
    const zero = line[0];
    const top = (usual[0] + usual[1]) / 2;
    assert.ok(ground[0] < zero);
    assert.ok(near((line[1] - zero) / (top - zero), 0.25, 0.005));
    assert.match(written(last), /in pigs/);
    assert.match(written(last), /Steen 2003.*sketch.*Andreka 2006/);
  });

  void test("a shock stills the wild signal, the heart's own beat follows, and a flat line stays flat", () => {
    const high = (a: number, b: number): number =>
      Math.max(
        ...Array.from({ length: 200 }, (_, i) =>
          Math.abs(A.shockedAt(a + ((b - a) * i) / 199)),
        ),
      );
    assert.ok(high(0, A.SHOCK_AT - 0.01) > 0.2);
    assert.ok(near(high(A.SHOCK_AT + 0.21, A.BACK[0] - 0.4), 0));
    for (const b of A.BACK) {
      assert.ok(A.shockedAt(b) > 0.9);
    }
    const all = steps("shock", 1);
    const wild = all.map((p) => drawnKeys(els(p)).has("wildSignal"));
    assert.deepEqual(wild, [true, false, false, false]);
    // The heart is as its line says at every moment between, too.
    for (let i = 0; i <= 60; i++) {
      const { upTo, heart } = A.shockAt(i / 20);
      const now = drawnKeys(els({ shows: "shock", step: i / 20 }));
      assert.equal(heart === "wild", upTo < A.SHOCK_AT, `${i / 20}`);
      assert.equal(now.has("wildSignal"), upTo < A.SHOCK_AT, `${i / 20}`);
      assert.equal(now.has("sinusNode"), upTo > A.BACK[0] - 0.399, `${i / 20}`);
    }
    const flat = shapes(all[3]!, "flatLine", "line0").flat();
    assert.ok(long(flat, 1) < 0.02 * long(flat, 0));
    assert.match(written(all[3]!), /can't restart a flat line/);
    assert.match(written(all[3]!), /60 of 100.*35 of 100 at home/);
  });

  void test("survival falls as the model says, and each kind of help holds it up", () => {
    assert.equal(A.alive(0, A.NONE), 67);
    assert.ok(near(A.alive(1, A.NONE), 67 - 5.5));
    for (let m = 1; m <= 12; m++) {
      const with_ = A.alive(m, A.HELP);
      assert.ok(with_ >= A.alive(m, A.NONE));
      for (const k of ["cpr", "shock", "care"] as const) {
        assert.ok(with_ >= A.alive(m, { ...A.HELP, [k]: 99 }), `${k} ${m}`);
      }
    }
    const p = { shows: "time", step: 1 } as const;
    assert.match(written(p, "/falls/end"), /^1 of 100$/);
    assert.match(written(p, "/helped/end"), /^36 of 100$/);
    const [falls, helped] = ["falls", "helped"].map((k) =>
      shapes(p, k, "line").flat(),
    );
    const unit = long(falls!, 1) / (A.alive(0, A.NONE) - A.alive(12, A.NONE));
    assert.ok(
      near(
        long(helped!, 1),
        unit * (A.alive(0, A.HELP) - A.alive(12, A.HELP)),
        1e-3,
      ),
    );
    const two = { shows: "time", step: 2 } as const;
    const [within, after] = A.SOON.map((s) =>
      long(shapes(two, "casinos", s.key).flat(), 0),
    );
    assert.ok(near(within! / after!, 74 / 49, 1e-3));
  });

  void test("the countries' bars are the studies' numbers, and who it happens to a hundred", () => {
    const [by, whom] = steps("who", 1);
    for (const c of A.COUNTRIES) {
      const [more, less] = ["bar", "less"].map((k) =>
        long(shapes(by!, c.key, k).flat(), 0),
      );
      assert.ok(near(more! / less!, c.with / c.without, 1e-3), c.key);
      const said = written(by!, `/${c.key}/`);
      assert.ok(said.includes(c.with.toFixed(1)));
      assert.ok(said.includes(c.without.toFixed(1)));
    }
    assert.match(written(by!), /compare within a country, not between them/);
    assert.match(
      written(by!),
      /Some of the difference may not come from the CPR/,
    );
    assert.equal(shapes(whom!, "hundred", "body").length, A.US.men);
    assert.equal(shapes(whom!, "hundred", "women").length, 100 - A.US.men);
  });

  void test("no words touch, and nothing runs past the drawing's edge", () => {
    for (const p of [...STATES, { shows: "stops", step: 1.6 } as const]) {
      const frame = draw(USE, { ...p });
      assert.deepEqual(issues(frame), [], name(p));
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
      }
      if (p.shows === "act") {
        // What is on a card stays on it.
        for (const key of ["check", "callNow", "compressions", "aed"]) {
          const card = shapes(p, key, "paper").flat();
          for (const w of words.filter((v) => v.key.includes(`/${key}/`))) {
            assert.ok(
              w.x[0] > span(card, 0)[0] + 0.08 &&
                w.x[1] < span(card, 0)[1] - 0.02 &&
                w.y[0] > span(card, 1)[0] + 0.08,
              `${w.key} leaves its card`,
            );
          }
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of A.ARREST_VIEWS) {
      for (const n of [-0.1, A.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${A.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = A.CardiacArrest.absent!(
        A.CardiacArrest.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as A.ArrestView;
        const n = /(?:at|from) step ([\d.]+)/.exec(how)?.[1];
        const at =
          n === undefined ? (/just after/.test(how) ? 0.7 : 0) : Number(n);
        assert.ok(
          drawnKeys(els({ shows, step: at })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
