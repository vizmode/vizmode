/**
 * What happens in the brain during a migraine (src/migraine.ts): the
 * stages on one line of time at lengths sources give; the aura's wave at
 * 3 mm a minute and the edge in sight where the wave says; nothing that
 * flickers, flashes or shimmers; the headache's signals on their way; and
 * words calm, with no blame and no advice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as F from "../src/migraine.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Migraine";
const WHOLE = [0, 1, 2, 3, 4, 5, 6];
const frames = new Map<number, ReturnType<typeof draw>>();
const frameAt = (course: number): ReturnType<typeof draw> => {
  let f = frames.get(course);
  if (f === undefined) {
    f = draw(USE, { course });
    frames.set(course, f);
  }
  return f;
};
const wordsAt = (course: number): Map<string, string> =>
  words(F.drawMigraine({ course }));
const said = (course: number): string =>
  [...wordsAt(course).values()].join(" ");
const spoken = (course: number): string => {
  const w = wordsAt(course);
  return [w.get("title"), w.get("said"), w.get("saidToo")].join(" ");
};
const of = (course: number, ...within: readonly string[]): Mark[] =>
  frameAt(course).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const loops = (course: number, ...within: readonly string[]): Vec[][] =>
  of(course, ...within)
    .flatMap(outlines)
    .map((o) => [...o]);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const dist = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far along the visual cortex a point is, 0 at the back to 1 forward, and how far it is from the middle line. */
const along = (p: Vec): { s: number; off: number } => {
  let best = { s: 0, off: Infinity };
  const n = F.CALCARINE.length - 1;
  for (let i = 0; i < n; i++) {
    const [a, b] = [F.CALCARINE[i]!.at, F.CALCARINE[i + 1]!.at];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const u = Math.min(
      1,
      Math.max(
        0,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy),
      ),
    );
    const off = Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
    if (off < best.off) {
      best = { s: (i + u) / n, off };
    }
  }
  return best;
};
/** A color in CIE L*a*b*, for how far apart two colors look. */
const lab = (hex: string): [number, number, number] => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const f = (t: number): number =>
    t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const [x, y, z] = [
    (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883,
  ];
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};
/** How far apart two colors look, CIE76's ΔE: about 2 is just seen, and past 30 they are plainly different colors. */
const apart = (a: string, b: string): number => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
/** A color's relative luminance, as WCAG reckons it. */
const luminance = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
/** Every leaf of a drawing by its key path, with its colors and how opaque it is, all its groups taken in. */
const leaves = (
  els: readonly Element[],
  out = new Map<string, { paint: string; opacity: number }>(),
  path = "",
  opacity = 1,
): Map<string, { paint: string; opacity: number }> => {
  for (const e of els) {
    const k = `${path}/${e.key ?? "?"}`;
    const o = opacity * (e.opacity ?? 1);
    if (e.kind === "group") {
      leaves(e.children, out, k, o);
    } else {
      const paint = JSON.stringify([
        "fill" in e ? e.fill : null,
        "stroke" in e && e.kind !== "text" ? e.stroke : null,
      ]);
      out.set(k, { paint, opacity: o });
    }
  }
  return out;
};

void suite("what happens in the brain during a migraine", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(F.LAST, 8)) {
      assert.deepEqual(issues(frameAt(course)), [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), [], `${course}`);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, F.LAST), []);
  });

  void test("the stages are drawn on one line of time at lengths inside what sources give, the hour drawn never going back", () => {
    // First signs hours, or up to 2 days, before (NHS); an aura of 5 to 60
    // minutes (the Migraine Trust), before the headache; a headache of 4
    // hours to 3 days (NHS); after it, hours or days.
    assert.ok(F.SIGNS_FROM < 0 && F.SIGNS_FROM >= -48);
    assert.ok(F.AURA_MINUTES >= 5 && F.AURA_MINUTES <= 60);
    assert.ok(F.AURA_TO <= 0 && F.AURA_TO >= -1);
    assert.ok(F.HEADACHE_TO >= 4 && F.HEADACHE_TO <= 72);
    assert.ok(F.AFTER_TO > F.HEADACHE_TO && F.AFTER_TO - F.HEADACHE_TO <= 72);
    const hourAt = (x: number): number =>
      F.LINE.h0 +
      ((x - F.LINE.x0) / (F.LINE.x1 - F.LINE.x0)) * (F.LINE.h1 - F.LINE.h0);
    for (const [k, from, to] of [
      ["signsBar", F.SIGNS_FROM, F.AURA_FROM],
      ["auraBar", F.AURA_FROM, F.AURA_TO],
      ["headacheBar", 0, F.HEADACHE_TO],
      ["afterBar", F.HEADACHE_TO, F.AFTER_TO],
    ] as const) {
      const [x0, x1] = span(loops(0, k), 0);
      assert.ok(Math.abs(hourAt(x0) - from) < 0.01, `${k} from ${from}`);
      assert.ok(Math.abs(hourAt(x1) - to) < 0.01, `${k} to ${to}`);
    }
    let last = -Infinity;
    for (const course of counts(F.LAST, 60)) {
      const h = F.hourOf(course);
      assert.ok(h >= last - 1e-9, `the hour goes back at ${course}`);
      last = h;
    }
    for (const [course, now] of [
      [1, /hours before: first signs/],
      [2, /^the aura, minute 0$/],
      [3, /^the aura, minute 18$/],
      [4, /^the aura, minute 24$/],
      [5, /^the headache, hour 3$/],
      [6, /^after: hour 24$/],
    ] as const) {
      assert.match(wordsAt(course).get("nowSaid") ?? "", now, `${course}`);
      const mark = loops(course, "now", "mark");
      const [x0, x1] = span(mark, 0);
      const x = F.xOfHour(F.hourOf(course));
      assert.ok(Math.abs((x0 + x1) / 2 - x) < 1e-6, `${course}: the mark`);
      const [w0, w1] = span(loops(course, "nowSaid"), 0);
      assert.ok(
        Math.min(Math.abs(w0 - x), Math.abs(w1 - x)) < 0.3,
        `${course}`,
      );
      // The mark stops above the bar and its words.
      assert.ok(span(mark, 1)[0] >= F.BAR_Y + 0.07, `${course}: into the bar`);
    }
  });

  void test("the wave crosses the visual cortex at 3 mm a minute, and the edge in sight is where the wave says", () => {
    // About 83 mm of the visual cortex hold sight out to 90 degrees.
    assert.ok(Math.abs(F.V1_MM - 82.97) < 0.05);
    // The wave's front edge, where it crosses the middle line.
    const front = (course: number): number =>
      Math.max(
        ...loops(course, "wave", "front")
          .flat()
          .map(along)
          .filter(({ off }) => off < 1e-6)
          .map(({ s }) => s),
      ) * F.V1_MM;
    let before: [number, number] | undefined;
    for (const course of [2.05, 2.3, 2.6, 3, 3.3, 3.6, 3.9]) {
      const m = F.minutesOf(course);
      const mm = front(course);
      assert.ok(
        Math.abs(mm - (F.D0 + F.SPEED * m)) < 0.01,
        `${course}: the wave at ${mm} mm`,
      );
      if (before !== undefined) {
        const speed = (mm - before[1]) / (m - before[0]);
        assert.ok(
          Math.abs(speed - 3) < 0.25,
          `${course}: ${speed} mm a minute`,
        );
      }
      before = [m, mm];
      // The edge in sight, from the zigzag as drawn: halfway between its corners.
      const ds = loops(course, "sight", "edge")
        .flat()
        .map((p) => dist(p, F.PANEL));
      const r = (Math.min(...ds) + Math.max(...ds)) / 2;
      const degrees = (r / F.PANEL_R) * F.SIGHT;
      const expected = F.E2 * (Math.exp(mm / F.A) - 1);
      const allowed = 0.05 + 0.002 * expected;
      assert.ok(
        Math.abs(degrees - Math.min(F.SIGHT, expected)) <= allowed,
        `${course}: the edge at ${degrees} degrees, the wave says ${expected}`,
      );
      // The right half's wave changes the left half of sight.
      assert.ok(
        loops(course, "sight", "edge")
          .flat()
          .every((p) => p[0] <= F.PANEL[0] + 0.01),
        `${course}: on the left`,
      );
    }
    // It begins near where the eyes look and reaches the edge of sight as the aura ends.
    assert.ok(F.seenAt(F.waveAt(F.minutesOf(2))) < 1);
    assert.ok(F.seenAt(F.waveAt(F.minutesOf(4))) > 80);
  });

  void test("nothing flickers: every part comes and goes once, slowly, no color changes, and what passes differs little in brightness", () => {
    const steps = counts(F.LAST, 60);
    const seen = new Map<string, { paint: string; opacity: number[] }>();
    for (const [i, course] of steps.entries()) {
      for (const [k, { paint, opacity }] of leaves(
        F.drawMigraine({ course }),
      )) {
        const was = seen.get(k) ?? {
          paint,
          opacity: Array.from({ length: steps.length }, () => 0),
        };
        assert.equal(paint, was.paint, `${k} changes color at ${course}`);
        was.opacity[i] = opacity;
        seen.set(k, was);
      }
    }
    for (const [k, { opacity }] of seen) {
      let turns = 0;
      let way = 0;
      for (let i = 1; i < opacity.length; i++) {
        const d = opacity[i]! - opacity[i - 1]!;
        // A change no faster than a fade over a tenth of a count.
        assert.ok(Math.abs(d) <= 0.27, `${k} jumps at ${steps[i]}`);
        if (Math.abs(d) > 1e-6) {
          const now = Math.sign(d);
          turns += way !== 0 && now !== way ? 1 : 0;
          way = now;
        }
      }
      assert.ok(turns <= 1, `${k} comes and goes ${turns + 1} times`);
    }
    // What passes over a place, the wave and the quiet behind it, the
    // zigzag and the patch behind it, differs from what is under it, the
    // brain or the whole scene in sight, and from each other, by less
    // than a tenth in relative luminance: under what WCAG 2.2 counts as a
    // flash. The wave, the quiet and the edge differ from what is under
    // them plainly in color, so they are seen by hue.
    const scene = [
      F.HUE.field,
      F.HUE.hill,
      F.HUE.crown,
      F.HUE.trunk,
      F.HUE.wall,
      F.HUE.roof,
    ];
    for (const [moving, under, hued] of [
      [
        [F.HUE.wave, F.HUE.quiet],
        [F.HUE.visual, F.HUE.brain],
        [F.HUE.wave, F.HUE.quiet],
      ],
      [[F.HUE.zigzag, F.HUE.patch], scene, [F.HUE.zigzag]],
    ] as const) {
      for (const a of moving) {
        for (const b of [...moving, ...under]) {
          assert.ok(
            Math.abs(luminance(a) - luminance(b)) < 0.1,
            `${a} and ${b} differ by a flash`,
          );
        }
      }
      for (const a of hued) {
        for (const b of under) {
          assert.ok(apart(a, b) > 30, `${a} hard to see on ${b}`);
        }
      }
    }
    // The scene in sight is what is drawn there: every part of it is in
    // that list, and its colors keep it out of glare in dark.
    const parts = new Set(
      of(0, "sight", "scene").map((m) => m.key.split("/").at(-1)),
    );
    assert.deepEqual([...parts].sort(), [
      "crown",
      "door",
      "field",
      "hill",
      "roof",
      "trunk",
      "wall",
    ]);
    for (const hex of scene) {
      assert.ok(luminance(hex) < 0.45, `${hex} glares`);
    }
    // No saturated red, which WCAG counts apart.
    for (const hex of Object.values(F.HUE)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      assert.ok(r! / (r! + g! + b!) < 0.8, `${hex} is a saturated red`);
    }
    // The zigzag's teeth keep their places as it grows: it never shimmers.
    const angles = (r: number): number[] =>
      F.zigzagAt(r).map(([x, y]) => Math.atan2(y - F.PANEL[1], x - F.PANEL[0]));
    const wide = angles(1.4);
    angles(0.3).forEach((a, i) => {
      assert.ok(Math.abs(a - wide[i]!) < 1e-9);
    });
  });

  void test("in the headache the signals go from the covering to the brainstem, the thalamus and the cortex, the vessel its width throughout", () => {
    const way = loops(5, "signals", "way").flat();
    const near = (p: Vec): number => Math.min(...way.map((q) => dist(p, q)));
    assert.ok(near(F.SPOT) < 0.25, "from the covering");
    assert.ok(near(F.NUCLEUS) < 0.05, "by the nerve's nucleus");
    assert.ok(near(F.THALAMUS) < 0.05, "by the thalamus");
    assert.equal(F.signalsGone(5), 1);
    assert.equal(of(6, "signals").length, 0);
    assert.equal(of(4, "closeUp").length, 0);
    assert.equal(of(5, "sight").length, 0);
    const widths = [4.7, 5, 5.5].map((course) =>
      span(loops(course, "closeUp", "vessel"), 1),
    );
    for (const w of widths) {
      assert.ok(Math.abs(w[1] - w[0] - (widths[0]![1] - widths[0]![0])) < 1e-9);
    }
    // The first signs: the hypothalamus.
    assert.ok(of(1, "signs").length > 0);
    assert.equal(of(3, "signs").length, 0);
  });

  void test("the words take the stages in order, calm and plain, with no blame and no advice", () => {
    for (const [course, title] of [
      [1, /^1\. First signs/],
      [2, /^2\. An aura/],
      [5, /^3\. The headache/],
      [6, /^4\. After/],
    ] as const) {
      assert.match(wordsAt(course).get("title") ?? "", title);
    }
    assert.match(spoken(0), /not just a bad headache/);
    assert.match(spoken(0), /Not everyone has every one/);
    assert.match(spoken(1), /up to 2 days/);
    assert.match(spoken(1), /hypothalamus/);
    assert.match(spoken(2), /1 in 3/);
    assert.match(spoken(3), /3 mm a minute/);
    assert.match(spoken(3), /zigzag/);
    assert.match(spoken(4), /5 to 60 minutes/);
    assert.match(spoken(5), /trigeminal/);
    assert.match(spoken(5), /CGRP/);
    assert.match(spoken(5), /old account/);
    assert.match(said(5), /agreed: .*still debated: /);
    assert.match(spoken(6), /postdrome/);
    for (const course of counts(F.LAST, 4)) {
      assert.doesNotMatch(
        said(course),
        /\b(should|must|need to|you will|trigger|cure|treat|fault|blame|agony|excruciating|unbearable|suffer|scream)/i,
        `${course}`,
      );
    }
  });

  void test("calm: no alarm reds", () => {
    const fills = new Set(
      WHOLE.flatMap((course) =>
        frameAt(course).marks.flatMap((m) =>
          Array.isArray(m.fill) ? [m.fill as number[]] : [],
        ),
      ).map((rgb) => rgb.slice(0, 3).map((v) => Math.round(v * 255))),
    );
    for (const [r, g, b] of fills) {
      const [hi, lo] = [Math.max(r!, g!, b!), Math.min(r!, g!, b!)];
      const red = r === hi && g! - b! < (hi - lo) * 0.35;
      assert.ok(
        !red || (hi - lo) / hi < 0.7 || hi < 150,
        `${r},${g},${b} is an alarm red`,
      );
    }
  });

  void test("no lead line crosses a word, its own or another, at any whole count", () => {
    for (const course of WHOLE) {
      const boxes = [...wordsAt(course).keys()]
        .map((k) => ({ k, l: loops(course, k) }))
        .filter(({ l }) => l.length > 0)
        .map(({ k, l }) => ({ k, x: span(l, 0), y: span(l, 1) }));
      const leads = frameAt(course).marks.filter((m) =>
        /(Lead|zoom)$/.test(m.key.split("/").at(-1) ?? ""),
      );
      assert.ok(course === 0 || leads.length > 0, `${course}: no leads`);
      for (const lead of leads) {
        const name = lead.key.split("/").at(-1)!;
        // The line walked in short steps, so a crossing is a step inside a word.
        const points = outlines(lead).flatMap((l) =>
          l.slice(1).flatMap((q, i) => {
            const p = l[i]!;
            return Array.from({ length: 20 }, (_, j): Vec => [
              p[0] + ((q[0] - p[0]) * j) / 20,
              p[1] + ((q[1] - p[1]) * j) / 20,
            ]);
          }),
        );
        for (const b of boxes) {
          assert.ok(
            !points.some(
              ([x, y]) =>
                x > b.x[0] - 0.02 &&
                x < b.x[1] + 0.02 &&
                y > b.y[0] - 0.02 &&
                y < b.y[1] + 0.02,
            ),
            `${course}: ${name} crosses ${b.k}`,
          );
        }
      }
    }
  });

  void test("no line of words touches another, and each has clear room round it", () => {
    const room = 0.08;
    const LINES = [["title", "said", "saidToo"]];
    for (const course of counts(F.LAST, 4)) {
      const keys = [...wordsAt(course).keys()];
      const boxes = keys
        .map((k) => ({ k, l: loops(course, k) }))
        .filter(({ l }) => l.length > 0)
        .map(({ k, l }) => ({ k, x: span(l, 0), y: span(l, 1) }));
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const gap = LINES.some((l) => l.includes(a.k) && l.includes(b.k))
            ? 0
            : room;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${course}: ${a.k} close to ${b.k}`,
          );
        }
      }
    }
  });
});
