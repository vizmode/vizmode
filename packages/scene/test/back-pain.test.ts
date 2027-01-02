/**
 * Back pain and sciatica (back-pain.ts), read back from the drawing: one
 * state bends the vertebrae, wedges the discs, opens and closes the gaps
 * and sets the pressure; the herniation reaches the root only when the
 * root is sore, and shrinks after; the pain goes down to the foot; every
 * bar is a study's own number, with who was in it; gain and harm are at
 * one size; and the most urgent help comes first, in every view.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as B from "../src/back-pain.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "BackPain";
type Shown = Partial<B.BackBuild>;
const steps = (shows: B.BackView, each: number): Shown[] =>
  Array.from({ length: B.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = B.BACK_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  B.drawBackPain({ shows: "bend", step: 0, ...p });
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
/** The one text of this key. */
const exactly = (p: Shown, key: string): string =>
  texts(els(p)).find(([k]) => k.endsWith(`/${key}`))![1];
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const barOf = (p: Shown, ...at: readonly string[]): number =>
  long(shapes(p, ...at).flat(), 0);

/** How long a bar is for each one it counts. */
const per = (p: Shown, n: number, ...at: readonly string[]): number =>
  barOf(p, ...at) / n;

void suite("back pain and sciatica", { concurrency: false }, () => {
  const bends = B.PRESSURE;
  const [standing, bent, lifting, leaning, lying] = steps("bend", 1);

  void test("one bend turns the bones, wedges the discs and changes the gaps together", () => {
    const area = (o: readonly Vec[]): number =>
      Math.abs(
        o.reduce((n, [x, y], i) => {
          const [u, v] = o[(i + 1) % o.length]!;
          return n + (x * v - u * y) / 2;
        }, 0),
      );
    const gaps = (p: Shown): number =>
      shapes(p, "gaps", "body").reduce((n, o) => n + area(o), 0);
    const front = (p: Shown): number =>
      span(shapes(p, "column", "bone4").flat(), 0)[0];
    for (const p of steps("bend", 8)) {
      const { bend } = B.backAt(p.step!);
      const ratio = gaps(p) / gaps(standing!);
      assert.ok(near(ratio, B.gapAt(bend), 5e-3), `${name(p)} ${ratio}`);
      assert.equal(
        exactly(p, "nowGapN"),
        `${Math.round(100 * B.gapAt(bend))} of 100`,
      );
      for (const i of [0, 1, 2, 3]) {
        const w = B.wedgeOf(i, bend);
        assert.ok(bend <= 0 || (w.front < 1 && w.back > 1), name(p));
        assert.ok(bend >= 0 || (w.front > 1 && w.back < 1), name(p));
        assert.ok(w.front > 0.3 && w.back > 0.3, `${name(p)}: a disc is shut`);
      }
    }
    assert.ok(front(bent!) < front(standing!) - 0.3);
    assert.ok(front(leaning!) > front(standing!) + 0.1);
    assert.ok(near(front(lying!), front(standing!)));
    assert.equal(B.JOINT.forward - B.JOINT.back, 14);
    assert.ok(B.JOINT.forward > -B.JOINT.back);
    // The lowest bone doesn't move.
    const sacrum = (p: Shown): number =>
      span(shapes(p, "column", "sacrum").flat(), 0)[0];
    assert.ok(near(sacrum(bent!), sacrum(leaning!)));
  });

  void test("the pressure is as it was measured, in one man, and isn't made up where it wasn't", () => {
    const one = per(standing!, 0.5, "pressure", "standing");
    for (const r of bends) {
      assert.ok(near(per(standing!, r.n, "pressure", r.key), one, 1e-3), r.key);
    }
    for (const [p, n] of [
      [standing!, "0.5"],
      [bent!, "1.1"],
      [lifting!, "2.3"],
      [lying!, "0.1"],
    ] as const) {
      assert.equal(exactly(p, "nowBarN"), n);
      assert.ok(near(per(p, Number(n), "pressure", "nowBar"), one, 1e-3));
    }
    assert.equal(exactly(leaning!, "nowBarN"), "not measured here");
    for (const p of steps("bend", 1)) {
      assert.match(written(p), /one man of 45 \(Wilke 1999\).*only a rough/);
      assert.match(written(p), /people who had died \(Inufusa 1996\)/);
      assert.match(written(p), /moving may hurt but isn't harmful \(NHS\)/);
    }
  });

  void test("most have no single cause, few a serious one, and it eases, with who was counted", () => {
    const [found, goes] = steps("course", 1);
    assert.equal(
      B.FOUND.reduce((n, f) => n + f.n, 0),
      100,
    );
    for (const f of B.FOUND) {
      const all = marks(found!).filter((m) => m.key.endsWith(`/${f.key}`));
      const drawnDots = all.flatMap((m) => outlines(m)).length;
      assert.equal(drawnDots, f.n, f.key);
    }
    assert.match(written(found!), /90 to 95.*5 to 10.*under 1/);
    assert.match(written(found!), /doesn't make the pain less real/);
    assert.match(written(found!), /1,172 people.*Sydney it was 11,/);
    for (const key of ["fresh", "lasting"] as const) {
      const at = shapes(goes!, key)
        .map((o): Vec => {
          const [[x0, x1], [y0, y1]] = [span(o, 0), span(o, 1)];
          return [(x0 + x1) / 2, (y0 + y1) / 2];
        })
        .toSorted((a, b) => a[0] - b[0]);
      assert.equal(at.length, 4);
      for (const [i, w] of B.COURSE.weeks.entries()) {
        assert.ok(near(at[i]![0], -6.9 + (6.3 * w) / 52, 1e-3));
        assert.ok(
          near(at[i]![1], -1.1 + (3.05 * B.COURSE[key][i]!) / 60, 1e-3),
        );
      }
    }
    for (const r of B.AGAIN) {
      const share = barOf(goes!, r.key) / barOf(goes!, `${r.key}Whole`);
      assert.ok(near(share, r.n / 100, 1e-3), r.key);
    }
    assert.match(written(goes!), /9,224 people in 47 groups/);
    for (const p of steps("course", 1)) {
      assert.match(written(p), /averages, and not anyone's own odds/);
    }
  });

  void test("the center comes out through the ring, meets the root before it is sore, and shrinks again", () => {
    const low = (p: Shown): number => {
      const o = shapes(p, "herniation", "body").flat();
      return o.length === 0 ? Infinity : span(o, 1)[0];
    };
    const edge = span(
      shapes({ shows: "disc", step: 0 }, "ring", "body").flat(),
      1,
    )[0];
    const root = span(
      shapes({ shows: "disc", step: 0 }, "pressedRoot", "body").flat(),
      1,
    )[1];
    const [whole, out, presses, shrunk] = steps("disc", 1);
    assert.equal(low(whole!), Infinity);
    assert.ok(low(out!) > root, "it meets the root already");
    assert.ok(low(out!) < edge, "it isn't through the ring");
    assert.ok(low(presses!) < edge && low(presses!) < root);
    assert.ok(low(shrunk!) > edge, "it is still outside the ring");
    for (const p of steps("disc", 8)) {
      const h = B.herniatedAt(p.step!);
      assert.ok(h.out >= 0 && h.out <= 1, name(p));
      assert.ok(h.sore === 0 || low(p) < root + 0.25, name(p));
    }
    assert.match(written(out!), /hasn't slipped anywhere/);
    for (const r of B.SHRANK) {
      const share = barOf(out!, r.key) / barOf(out!, `${r.key}Whole`);
      assert.ok(near(share, r.n / 100, 1e-3), r.key);
    }
    assert.match(written(out!), /9 studies \(Chiu 2015\).*67 of 100/);
  });

  void test("the pain goes from the buttock to the foot, by two ways, and the nerve down the back of the leg", () => {
    const [nerve, pain] = steps("leg", 1);
    for (const key of ["fromFive", "fromOne"]) {
      const at = (p: Shown): [number, number] =>
        span(shapes(p, key, "felt").flat(), 1);
      const leg = span(shapes(pain!, key, "body").flat(), 1);
      assert.ok(at(nerve!)[1] - at(nerve!)[0] < 0.6);
      assert.ok(at(pain!)[0] < leg[0] + 0.25, `${key} stops short`);
      assert.ok(at(pain!)[1] > leg[1] - 0.9, `${key} starts low`);
      let last = Infinity;
      for (const p of steps("leg", 8)) {
        assert.ok(at(p)[0] <= last + 1e-6, name(p));
        last = at(p)[0];
      }
    }
    for (const p of steps("leg", 1)) {
      assert.match(written(p), /609 people.*55 of 100 had improved/);
      assert.match(
        written(p),
        /top of the foot can be numb.*outer foot can be/,
      );
    }
  });

  void test("what scans show is in people with no pain, at 20 and then at 80 too", () => {
    const [young, both] = steps("scan", 1);
    for (const r of B.SCANNED) {
      const whole = barOf(both!, `${r.key}Whole`);
      const share = (key: string): number => barOf(both!, key) / whole;
      assert.ok(near(share(`${r.key}Young`), r.at20 / 100, 1e-3), r.key);
      assert.ok(near(share(`${r.key}Old`), r.at80 / 100, 1e-3), r.key);
      assert.equal(shapes(young!, `${r.key}Old`).length, 0);
      assert.ok(r.at80 > r.at20);
    }
    for (const p of [young!, both!]) {
      assert.match(written(p), /100 people with no back pain/);
      assert.match(written(p), /3,110 people with no pain \(Brinjikji 2015\)/);
      assert.match(written(p), /The pain is still real/);
    }
  });

  void test("each gain and each harm is drawn at one size, and what wasn't counted has no bar", () => {
    const [gains, harms, surgery] = steps("helps", 1);
    assert.equal(shapes(gains!, "harms").length, 0);
    const one = per(harms!, B.HELPS[0].gain, "gains", B.HELPS[0].key);
    for (const h of B.HELPS) {
      if (h.gain !== 0) {
        const n = Math.abs(h.gain);
        assert.ok(near(per(harms!, n, "gains", h.key), one, 1e-3), h.key);
      }
      const bar = shapes(harms!, "harms", `${h.key}More`);
      assert.equal(bar.length === 0, h.harm === undefined, h.key);
      if (h.harm !== undefined && h.harm > 0) {
        assert.ok(near(long(bar.flat(), 0) / h.harm, one, 1e-3), h.key);
      }
      assert.match(exactly(harms!, `${h.key}Who`), /compared with.*\d{4}\)/);
    }
    assert.match(exactly(harms!, "opioidsN"), /more, not less/);
    assert.match(exactly(harms!, "opioidsHarm"), /addictive.*could be chance/);
    const two = per(surgery!, B.SURGERY[0].n, B.SURGERY[0].key);
    let last = Infinity;
    for (const r of B.SURGERY) {
      assert.ok(near(per(surgery!, r.n, r.key), two, 1e-3), r.key);
      assert.ok(r.n < last);
      last = r.n;
    }
    assert.match(written(surgery!), /1,711 people.*low certainty/);
    assert.match(written(surgery!), /283 people.*95 of 100.*39 of 100/);
    for (const p of steps("helps", 1)) {
      assert.match(written(p), /not anyone's own odds/);
      assert.doesNotMatch(written(p), /\b(mg|milligrams?|dose|tablets?)\b/i);
    }
  });

  void test("the most urgent help comes first, whole at every step, and in every view", () => {
    for (const p of steps("help", 2)) {
      const said = written(p);
      const at = [
        /Numbness between the legs or around the bottom/,
        /Can't pass urine.*can't hold urine or stool/,
        /numbness in both legs/,
        /serious accident or fall/,
        /A fever, shivering/,
        /You have had cancer, are losing weight/,
        /No better after a few weeks/,
      ].map((r) => said.search(r));
      assert.ok(!at.includes(-1), at.join());
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
      for (const [key, , seen] of texts(els(p))) {
        assert.equal(seen, 1, `${name(p)} ${key}`);
      }
    }
    for (const p of B.BACK_VIEWS.flatMap((v) => steps(v, 4))) {
      const [now] = texts(els(p)).filter(([k]) => k.endsWith("/goNow"));
      assert.match(
        now![1],
        /Numb between the legs, trouble with urine or stool, or weak in both legs\? Go to an emergency room now/,
      );
      assert.equal(now![2], 1, name(p));
    }
  });

  void test("no words touch, none leaves its card, and nothing runs past the edge", () => {
    for (const p of [
      ...steps("bend", 8),
      ...steps("disc", 4),
      ...steps("leg", 4),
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
        const card = /\/(rightAway|sameDay|doctor)\//.exec(a.key)?.[1];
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
    for (const shows of B.BACK_VIEWS) {
      for (const n of [-0.1, B.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${B.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = B.BackPain.absent!(B.BackPain.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as B.BackView;
        const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
        assert.ok(
          drawnKeys(els({ shows, step: n })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
