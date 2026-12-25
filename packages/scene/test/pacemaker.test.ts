/**
 * How a pacemaker works (pacemaker.ts): a pulse is sent only when a whole
 * wait goes by without a beat, and always then; one clock moves the line,
 * the wait, the wire and the chambers; the pacemaker is as large beside the
 * body as in life; and its words alarm nobody and advise nothing.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, inside, issues, marksOf, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as M from "../src/pacemaker.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "Pacemaker";
type Shown = Partial<M.PacemakerBuild>;
const STEPS = Array.from({ length: M.LAST * 10 + 1 }, (_, i) => i / 10);
const ALL: readonly Shown[] = [
  ...M.PACEMAKER_VIEWS.flatMap((shows) =>
    STEPS.filter((_, i) => i % (shows === "pacemaker" ? 1 : 3) === 0).map(
      (beats) => ({ shows, beats }),
    ),
  ),
  ...[2.45, 3.62, 3.68, 3.74, 3.95].map((beats) => ({ beats })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.PacemakerBuild => ({
  shows: "pacemaker",
  beats: 5,
  ...p,
});
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const points = (p: Shown, ...within: readonly string[]): Vec[] =>
  of(p, ...within).flatMap((m) => outlines(m).flatMap((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const size = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const near = (got: number, want: number, by: number, what = ""): void =>
  assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);
const lines = (els: readonly Element[], under = ""): [string, string][] =>
  els.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (p: Shown): string =>
  lines(M.drawPacemaker(build(p)))
    .map(([, s]) => s)
    .join(" ");

/** Hearts whose own beats come and stay away as they like, the same each run. */
const HEARTS: readonly (readonly number[])[] = Array.from(
  { length: 200 },
  (_, h) => {
    const out: number[] = [];
    let seed = h * 7919 + 17;
    let at = 0;
    while (at < 40) {
      seed = (seed * 48271) % 2147483647;
      at += 0.35 + (2.6 * seed) / 2147483647;
      out.push(at);
    }
    return out;
  },
);

void suite("how a pacemaker works", () => {
  void test("no pulse is sent when a beat comes within the wait, and one always is when none does", () => {
    const { WAIT } = M;
    let sent = 0;
    let quiet = 0;
    for (const own of [...HEARTS, M.OWN, [], [0.4]]) {
      const beats = M.beatsOf(own, 0, WAIT, 40);
      let last = 0;
      for (const { at, by } of beats) {
        const inTime = own.find((t) => t > last && t <= last + WAIT);
        if (by === "device") {
          assert.equal(inTime, undefined, `a pulse at ${at} after ${last}`);
          near(at - last, WAIT, 1e-9, "it waits the whole wait");
          sent++;
        } else {
          assert.equal(at, inTime, "the heart's own beat is let be");
          quiet++;
        }
        last = at;
      }
      // Never longer than the wait between two beats, to the very end.
      assert.ok(40 - last < WAIT, `${last}`);
      // And none of the heart's own beats is lost.
      const kept = beats.filter((b) => b.by === "heart").map((b) => b.at);
      assert.deepEqual(
        kept,
        own.filter((t) => t <= 40),
      );
    }
    assert.ok(sent > 1000 && quiet > 1000, `${sent} sent, ${quiet} not`);
  });

  void test("what is drawn is that rule: three beats of its own, two pulses, and its own again", () => {
    const { beats } = M.COURSES.pacemaker;
    assert.deepEqual(
      beats.map((b) => [Math.round(b.at * 10) / 10, b.by]),
      [
        [0.4, "heart"],
        [1.4, "heart"],
        [2.4, "heart"],
        [3.6, "device"],
        [4.8, "device"],
        [5.8, "heart"],
        [6.8, "heart"],
      ],
    );
    for (const t of STEPS) {
      const so = beats.filter((b) => b.at <= t && b.by === "device");
      // As many pulses stand on the chart as have been sent.
      const ticks = of({ beats: t }, "pulses", "body").flatMap(outlines);
      const xs = new Set(ticks.map((o) => Math.round(span([...o], 0)[0] * 20)));
      assert.equal(xs.size, so.length, `at ${t}`);
      // The wait is full at a beat, and never runs out but at a pulse.
      const left = M.waitAt(t);
      assert.ok(left >= 0 && left <= 1);
    }
    for (const [i, b] of beats.entries()) {
      near(M.waitAt(b.at + 1e-6), 1, 1e-5, "the wait starts again");
      const next = beats[i + 1];
      if (next !== undefined) {
        const before = M.waitAt(next.at - 1e-6);
        if (next.by === "device") {
          near(before, 0, 1e-5, "it has run out");
        } else {
          assert.ok(before > 0.1, `${before} was left`);
        }
      }
    }
  });

  void test("one clock: the lower chambers squeeze after each beat, whoever began it, and never without one", () => {
    for (const shows of M.PACEMAKER_VIEWS) {
      const { beats, starts } = M.COURSES[shows];
      const rests = M.squeezeAt(shows, 0);
      assert.equal(rests, 0);
      for (const { at, by } of beats) {
        assert.equal(M.squeezeAt(shows, at), 0, `${shows} ${at}: not before`);
        if (at + 0.33 <= M.LAST) {
          assert.equal(M.squeezeAt(shows, at + 0.33), 1, `${shows} ${at}`);
        }
        // The heart's own comes from the top first, and a pulse doesn't.
        const from = starts.filter((s) => s < at && s > at - 0.3);
        assert.equal(from.length, by === "heart" ? 1 : 0, `${shows} ${at}`);
      }
      for (const t of STEPS) {
        const since = beats.map((b) => t - M.reaches(b));
        if (
          since.some((d) => [0.05, 0.54].some((e) => Math.abs(d - e) < 0.02))
        ) {
          continue;
        }
        const beat = since.some((d) => d > 0.05 && d < 0.54);
        assert.equal(M.squeezeAt(shows, t) > 1e-9, beat, `${shows} ${t}`);
      }
    }
    // The chambers drawn are smaller for it, and the line high at the same beat.
    const top = (beats: number): number =>
      span(points({ beats }, "lowerChambers", "body"), 1)[1];
    for (const { at } of M.COURSES.pacemaker.beats.slice(0, 6)) {
      assert.ok(top(at + 0.33) < top(at) - 0.2, `${at}`);
      const high = Math.max(
        ...Array.from({ length: 30 }, (_, i) =>
          M.traceAt("pacemaker", at - 0.05 + i / 100),
        ),
      );
      assert.ok(high > 0.75, `${at}: ${high}`);
    }
    // Nothing answers a pulse until it has come down the wire.
    for (const b of M.COURSES.pacemaker.beats) {
      if (b.by === "device") {
        for (const t of [b.at + M.ALONG / 2, b.at + M.ALONG - 0.001]) {
          assert.equal(of({ beats: t }, "wire", "sent").length > 0, true);
          assert.equal(M.traceAt("pacemaker", t), 0, `the line at ${t}`);
          assert.equal(M.squeezeAt("pacemaker", t), 0, `the chambers at ${t}`);
          assert.equal(of({ beats: t }, "spread").length, 0, `${t}`);
        }
      }
    }
    // A pulse is on the wire just as the wait has run out, and at no other time.
    for (const t of [...STEPS, 3.65, 4.85]) {
      const beat = M.COURSES.pacemaker.beats.findLast((b) => b.at <= t);
      const on = beat !== undefined && t - beat.at <= M.ALONG;
      const keys = drawnKeys(M.drawPacemaker(build({ beats: t })));
      const marks = of({ beats: t }, "wire", "sent").length > 0;
      assert.ok(keys.has("wire"));
      assert.equal(marks, on && beat.by === "device", `${t}`);
      assert.equal(
        of({ beats: t }, "wire", "heard").length > 0,
        on && beat.by === "heart",
        `${t}`,
      );
    }
  });

  void test("a slow signal leaves a gap, and a held-up one starts on time and brings no beat", () => {
    const { slow } = M.COURSES;
    const gaps = slow.beats.slice(1).map((b, i) => b.at - slow.beats[i]!.at);
    assert.ok(Math.max(...gaps) > 2);
    assert.equal(slow.starts.length, slow.beats.length);
    const held = M.COURSES["held up"];
    for (const [i, s] of held.starts.slice(1).entries()) {
      near(s - held.starts[i]!, 1, 1e-9, "each starts on time");
    }
    assert.equal(held.starts.length - held.beats.length, 2);
    // The signal goes no further than between the chambers.
    const low = (p: Shown): number => span(points(p, "route", "signal"), 1)[0];
    const [, between] = M.pacemakerAnchors(
      build({ shows: "held up", beats: 3.5 }),
    )["junction"]!;
    assert.ok(low({ shows: "held up", beats: 3.5 }) > between - 0.12);
    assert.ok(low({ shows: "held up", beats: 2.5 }) < between - 1.5);
    // Nothing is said to be held up, or to bring no beat, until one has.
    const [first] = M.HELD;
    const says = (beats: number): string =>
      written({ shows: "held up", beats });
    for (const t of STEPS.filter((x) => x <= first)) {
      assert.doesNotMatch(says(t), /held up here|no beat/, `${t}`);
    }
    assert.match(says(first + 0.11), /held up here/);
    assert.doesNotMatch(says(first + M.CROSSING), /no beat/);
    for (const t of STEPS.filter((x) => x > first + M.CROSSING + 0.11)) {
      assert.match(says(t), /no beat/, `${t}`);
      assert.match(says(t), /held up here/, `${t}`);
    }
  });

  void test("beside the body it is as large as in life", () => {
    const shows = "device";
    const { body, close } = M.TO_SCALE;
    const [small, large] = ["case", "enlarged"].map((k) =>
      points({ shows }, k),
    );
    near(size(small!, 0), M.CASE_CM.wide * body, 0.03, "its width");
    near(size(small!, 1), M.CASE_CM.tall * body, 0.03, "its height");
    near(size(large!, 0), M.CASE_CM.wide * close, 0.12, "enlarged");
    near(size(large!, 1), M.CASE_CM.tall * close, 0.12, "enlarged");
    // The person's left collarbone, on the right of the picture.
    const [middle] = M.NOTCH;
    const bone = points({ shows }, "collarbone", "body").filter(
      ([x]) => x > middle,
    );
    near(size(bone, 0), M.COLLARBONE_CM * body, 0.03, "the collarbone");
    // The case lies under it, on that side.
    assert.ok(span(small!, 0)[0] > middle);
    assert.ok(span(small!, 1)[1] < span(bone, 1)[0]);
    // The lines that say its size are as long as it is.
    near(size(points({ shows }, "size", "lines"), 1), 3.2 + 0.36, 0.1);
    assert.match(
      written({ shows }),
      /about 5 cm \(2 inches\) about 4 cm \(1\.5 inches\)/,
    );
  });

  void test("it draws every view through its beats, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
      const named = Object.keys(M.pacemakerAnchors(build(p)));
      assert.ok(named.length >= 8, said(p));
      for (const part of named) {
        assert.ok(keys.has(part), `${said(p)}: ${part} isn't drawn`);
        const at = f.nodes.get("n")!.anchors[part]!;
        const own = marksOf(f, part);
        const i = f.marks.findLastIndex(
          (m) => own.includes(m) && m.opacity > 0.05 && inside(m, at),
        );
        assert.ok(i >= 0, `${said(p)}: ${part} has no ink there`);
        const over = f.marks.find(
          (m, k) =>
            k > i &&
            !own.includes(m) &&
            m.opacity >= f.marks[i]!.opacity &&
            inside(m, at),
        );
        assert.equal(over?.key, undefined, `${said(p)}: ${part} is covered`);
      }
    }
  });

  void test("a count outside its range is refused by name, and an absent part says what draws it", () => {
    for (const n of [-0.1, M.LAST + 0.1]) {
      const [why = ""] = issues(draw(USE, { beats: n }));
      assert.match(why, /prop "beats"/);
      assert.match(why, new RegExp(`0 to ${M.LAST}, not ${n}`));
    }
    for (const p of ALL) {
      const props = M.Pacemaker.props.parse(p);
      const absent = M.Pacemaker.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        const from = /from "beats" ([\d.]+)/.exec(why)?.[1];
        const views = M.PACEMAKER_VIEWS.filter((v) => why.includes(`"${v}"`));
        assert.ok(views.length > 0, `${part} ${why}`);
        for (const shows of views) {
          const as = build({
            shows,
            ...(from === undefined ? {} : { beats: Number(from) }),
          });
          assert.ok(drawnKeys(M.drawPacemaker(as)).has(part), `${part} ${why}`);
        }
      }
    }
  });

  void test("its words are calm, and none touches another or the line", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /shock|danger|fail|death|die|emergency|warning|stop|phone|magnet|avoid|must|should/i,
        said(p),
      );
      const { marks } = draw(USE, p);
      const boxes = lines(M.drawPacemaker(build(p))).map(([key]) => {
        const ps = marks
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flatMap((o) => [...o]));
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      assert.ok(boxes.length >= 3, `${said(p)}: ${boxes.length}`);
      const apart = (
        a: { x: [number, number]; y: [number, number] },
        b: { x: [number, number]; y: [number, number] },
      ): boolean =>
        a.x[1] < b.x[0] ||
        b.x[1] < a.x[0] ||
        a.y[1] < b.y[0] ||
        b.y[1] < a.y[0];
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(apart(a, b), `${said(p)}: ${a.key} touches ${b.key}`);
        }
        const line = points(p, "trace").filter(
          ([x, y]) => x > a.x[0] && x < a.x[1] && y > a.y[0] && y < a.y[1],
        );
        assert.equal(line.length, 0, `${said(p)}: ${a.key} is on the line`);
      }
    }
  });
});
