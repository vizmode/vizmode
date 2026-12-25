/**
 * What sepsis is (src/sepsis.ts): the response to an infection in one
 * place, then all through the body; the vessels one tree from the heart,
 * inside the body, each drawn as wide as it is, the fluid drawn as it
 * leaks, and the blood pressure counted from both; plain germs; each
 * step naming only what is new; and words calm, with no odds and no
 * blame.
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
import type { Mark } from "../src/mark.ts";
import * as F from "../src/sepsis.ts";

const USE = "Sepsis";
const WHOLE = [0, 1, 2, 3, 4, 5];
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
  words(F.drawSepsis({ course }));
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
/** Every element of a drawing by its key path. */
const leaves = (
  els: readonly Element[],
  out = new Map<string, Element>(),
  path = "",
): Map<string, Element> => {
  for (const e of els) {
    const k = `${path}/${e.key ?? "?"}`;
    if (e.kind === "group") {
      leaves(e.children, out, k);
    } else {
      out.set(k, e);
    }
  }
  return out;
};
/** Each small vessel's drawn width, as a share of its width at rest. */
const drawnWidths = (course: number): number[] => {
  const all = leaves(F.drawSepsis({ course }));
  return F.NET.map((_, i) => {
    const k = [...all.keys()].find((p) =>
      p.endsWith(`/smallVessels/vessel${i}`),
    );
    assert.ok(k !== undefined, `vessel${i} at ${course}`);
    const e = all.get(k)!;
    return ("width" in e ? e.width : NaN) / F.BASE[F.NET[i]!.rank]!;
  });
};
/** A bar's drawn share: how far along its track it is filled. */
const drawnShare = (course: number, bar: string): number => {
  const [x0, x1] = span(loops(course, `${bar}Bar`), 0);
  assert.ok(Math.abs(x0 - F.BARS.x0) < 1e-6);
  return (x1 - F.BARS.x0) / (F.BARS.x1 - F.BARS.x0);
};

void suite("what sepsis is", () => {
  void test("draws with no issues and every label on its part, at every eighth of a count", () => {
    for (const course of counts(F.LAST, 8)) {
      assert.deepEqual(issues(frameAt(course)), [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), [], `${course}`);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, F.LAST), []);
  });

  void test("the blood pressure is counted from the widths and the fluid drawn", () => {
    for (const course of counts(F.LAST, 8)) {
      const widths = drawnWidths(course);
      const fluid = drawnShare(course, "fluid");
      const pressure = drawnShare(course, "pressure");
      // Each vessel's resistance as one over its width to the fourth
      // (Poiseuille), so the net's conductance is the mean of the widths to
      // the fourth; the heart's output, simplified, as the fluid left.
      const mean4 = widths.reduce((s, w) => s + w ** 4, 0) / widths.length;
      assert.ok(
        Math.abs(pressure - fluid / mean4) < 1e-6,
        `${course}: pressure ${pressure}, from the drawing ${fluid / mean4}`,
      );
      assert.equal(
        wordsAt(course).get("pressureSaid"),
        `blood pressure: ${Math.round(100 * pressure)}% of usual`,
      );
      assert.equal(
        wordsAt(course).get("fluidSaid"),
        `fluid in the blood vessels: ${Math.round(100 * fluid)}% of usual`,
      );
    }
    // As it was, barely moved by a response in one place, then down to
    // what every vessel 10% wider and a tenth of the fluid gone give.
    assert.ok(Math.abs(drawnShare(0, "pressure") - 1) < 1e-9);
    assert.ok(drawnShare(1, "pressure") > 0.98);
    for (const course of [3, 4, 5]) {
      assert.ok(Math.abs(drawnShare(course, "fluid") - 0.9) < 1e-3);
      assert.ok(
        Math.abs(drawnShare(course, "pressure") - 0.9 / 1.1 ** 4) < 2e-3,
        `${course}`,
      );
    }
    // It never goes back up.
    let last = Infinity;
    for (const course of counts(F.LAST, 30)) {
      const p = F.pressureOf(course);
      assert.ok(p <= last + 1e-12, `${course}`);
      last = p;
    }
  });

  void test("in one place the vessels respond; in sepsis, all of them", () => {
    const near = drawnWidths(1);
    F.NET.forEach((v, i) => {
      const d = v.from;
      if (d > 0.8) {
        assert.ok(Math.abs(near[i]! - 1) < 1e-9, `vessel${i} at 1`);
      }
    });
    assert.ok(
      near.some((w) => w > 1.05),
      "none respond at 1",
    );
    for (const course of [3, 4, 5]) {
      for (const w of drawnWidths(course)) {
        assert.ok(Math.abs(w - F.WIDER) < 1e-6, `${course}`);
      }
    }
  });

  void test("the close-up is a vessel of the net, as wide as the net is there, and leaks as it does", () => {
    for (const course of counts(F.LAST, 8)) {
      const up = course < 1.45 ? "nearUp" : "farUp";
      const [y0, y1] = span(loops(course, up, "vessel", "lumen"), 1);
      const width = (y1 - y0) / 2 / F.LUMEN;
      const at = course < 1.45 ? 0 : dist(F.FAR, F.INFECTION);
      const expected = 1 + (F.WIDER - 1) * F.respondedAt(at, course);
      assert.ok(Math.abs(width - expected) < 1e-6, `${course}: ${width}`);
      if (up === "farUp") {
        const drops = of(course, "farUp", "fluid").flatMap(outlines).length;
        assert.equal(
          drops,
          Math.round(F.DROPS * F.farLeak(course)),
          `${course}`,
        );
      }
    }
    // Germs only where the infection is; the far vessel has none near.
    assert.ok(of(1, "nearUp", "germs").length > 0);
    for (const course of [2, 3, 4, 5]) {
      assert.equal(of(course, "nearUp").length, 0);
      assert.equal(of(course, "farUp", "germs").length, 0);
    }
    assert.equal(of(3, "clot").length, 0);
    assert.ok(of(4, "clot").length > 0);
    // The usual width, a dashed line on each side where the wall is at rest.
    for (const course of WHOLE) {
      const up = course < 1.45 ? "nearUp" : "farUp";
      const dashed = of(course, up, "usualLine");
      assert.equal(dashed.length, 1, `${course}`);
      assert.ok(dashed[0]!.dash !== null, `${course}`);
      const ys = outlines(dashed[0]!).map((l) => l[0]![1]);
      assert.deepEqual(
        ys.map((y) => Math.abs(y - F.PANEL[1]).toFixed(6)),
        [F.LUMEN.toFixed(6), F.LUMEN.toFixed(6)],
        `${course}`,
      );
    }
    // Germs drawn over the fluid by them; no white cell over a red one.
    const order = frameAt(1).marks.map((m) => m.key);
    const germAt = order.findIndex(
      (k) => k.includes("/nearUp/") && k.includes("/germs/"),
    );
    const fluidAt = order.findIndex(
      (k) => k.includes("/nearUp/") && k.endsWith("/fluid"),
    );
    assert.ok(fluidAt >= 0 && germAt > fluidAt);
    for (const course of counts(F.LAST, 8)) {
      const reds = of(course, "closeUp", "redCells").flatMap(outlines);
      const whites = of(course, "closeUp", "whiteCells", "cells").flatMap(
        outlines,
      );
      for (const w of whites) {
        const o: Vec = [
          w.reduce((s, p) => s + p[0], 0) / w.length,
          w.reduce((s, p) => s + p[1], 0) / w.length,
        ];
        const r = Math.max(...w.map((p) => dist(p, o)));
        for (const red of reds) {
          assert.ok(
            red.every((p) => dist(p, o) > r),
            `${course}: a white cell over a red one`,
          );
        }
      }
    }
  });

  void test("the words take it in order, calm and plain, with no odds, no blame and no kind of germ", () => {
    for (const [course, title] of [
      [0, /^Sepsis: /],
      [1, /^1\. In one place/],
      [2, /^2\. In sepsis, it spreads/],
      [3, /^3\. Fluid leaks out, and the pressure falls/],
      [4, /^4\. Small clots/],
      [5, /^5\. Organs/],
    ] as const) {
      assert.match(wordsAt(course).get("title") ?? "", title);
    }
    assert.match(spoken(0), /emergency/);
    assert.match(spoken(2), /not fully known/);
    assert.match(spoken(3), /Simplified/);
    assert.match(spoken(5), /different from an infection/);
    for (const course of counts(F.LAST, 4)) {
      assert.doesNotMatch(
        said(course),
        /\b(should|must|need to|blame|fault|chance|odds|risk|die|dies|death|deadly|fatal|surviv|kill|bacteri|virus|fung|coli|staph|strep|spread by|catch)/i,
        `${course}`,
      );
    }
    // The organs are named for what a named health service lists as signs.
    const w = wordsAt(5);
    assert.deepEqual(
      ["brainSaidToo", "lungsSaidToo", "heartSaidToo", "kidneysSaidToo"].map(
        (k) => w.get(k),
      ),
      ["confusion", "breathing fast", "beating fast", "less urine"],
    );
  });

  void test("the vessels are one tree from the heart, every piece joined to it, none leaving the body", () => {
    // Each vessel starts at a point of one before it, so all are joined.
    const joined = new Set([0]);
    F.NET.forEach((v, i) => {
      if (i === 0) {
        assert.deepEqual(v.pts[0], [0.12, 0.34], "the first is from the heart");
        return;
      }
      const from = F.NET.slice(0, i).findIndex((u) =>
        u.pts.some((p) => dist(p, v.pts[0]!) < 1e-9),
      );
      assert.ok(from >= 0, `vessel${i} joins none before it`);
      assert.ok(joined.has(from), `vessel${i}`);
      joined.add(i);
    });
    // Every vessel as drawn, its line and its width, inside the person.
    for (const course of [0, 3]) {
      const frame = frameAt(course);
      const body = frame.marks
        .filter((m) => /\/person\/(torso|head|arms)$/.test(m.key))
        .flatMap(outlines);
      assert.ok(body.length >= 4);
      const inBody = (p: Vec): boolean =>
        body.some((loop) => {
          let k = false;
          for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
            const [a, b] = [loop[i]!, loop[j]!];
            if (a[1] > p[1] !== b[1] > p[1]) {
              const x = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
              if (x > p[0]) k = !k;
            }
          }
          return k;
        });
      const vessels = of(course, "smallVessels");
      assert.equal(vessels.length, F.NET.length);
      for (const m of vessels) {
        for (const [x, y] of outlines(m).flat()) {
          for (let a = 0; a < 8; a++) {
            const t = (Math.PI * a) / 4;
            const p: Vec = [
              x + (m.width / 2) * Math.cos(t),
              y + (m.width / 2) * Math.sin(t),
            ];
            assert.ok(inBody(p), `${course}: ${m.key} leaves the body`);
          }
        }
      }
    }
  });

  void test("the germs in the lung are a few, apart from each other", () => {
    const germs = of(0, "infection").map((m) => {
      const o = outlines(m).flat();
      return [
        o.reduce((s, p) => s + p[0], 0) / o.length,
        o.reduce((s, p) => s + p[1], 0) / o.length,
      ] as Vec;
    });
    assert.ok(germs.length >= 3 && germs.length <= 6);
    for (const [i, a] of germs.entries()) {
      for (const b of germs.slice(i + 1)) {
        assert.ok(dist(a, b) > 0.15, "two germs touch");
      }
    }
  });

  void test("each step names only what is new, and the last leaves the close-up quiet", () => {
    const close = (course: number): string[] =>
      [...wordsAt(course).keys()]
        .filter((k) =>
          frameAt(course).marks.some((m) => m.key.endsWith(`/${k}Lead`)),
        )
        .filter(
          (k) => !/^(infection|net|brain|lungs|heart|kidneys)Said$/.test(k),
        )
        .toSorted();
    assert.deepEqual(close(0), []);
    assert.deepEqual(close(1), [
      "germsSaid",
      "usualSaid",
      "whiteSaid",
      "widerSaid",
    ]);
    assert.deepEqual(close(2), ["farUsualSaid", "farWiderSaid", "stuckSaid"]);
    assert.deepEqual(close(3), ["leakSaid", "swollenSaid"]);
    assert.deepEqual(close(4), ["clotSaid"]);
    assert.deepEqual(close(5), []);
    assert.equal(of(5, "zoom").length, 0);
    assert.ok(wordsAt(5).has("brainSaid") && !wordsAt(4).has("brainSaid"));
    // The usual width is named once in each close-up.
    for (const course of WHOLE) {
      const named = [...wordsAt(course).values()].filter(
        (w) => w === "its usual width",
      );
      assert.ok(named.length <= 1, `${course}`);
    }
  });

  void test("no two lead lines cross, at every eighth of a count", () => {
    const segs = (m: Mark): [Vec, Vec][] =>
      outlines(m).flatMap((l) =>
        l.slice(1).map((q, i): [Vec, Vec] => [l[i]!, q]),
      );
    const cross = ([a, b]: [Vec, Vec], [c, d]: [Vec, Vec]): boolean => {
      const side = (p: Vec, q: Vec, r: Vec): number =>
        (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      return (
        side(a, b, c) * side(a, b, d) < -1e-12 &&
        side(c, d, a) * side(c, d, b) < -1e-12
      );
    };
    for (const course of counts(F.LAST, 8)) {
      const leads = frameAt(course).marks.filter((m) =>
        /(Lead|zoom)$/.test(m.key.split("/").at(-1) ?? ""),
      );
      for (const [i, a] of leads.entries()) {
        for (const b of leads.slice(i + 1)) {
          assert.ok(
            !segs(a).some((s) => segs(b).some((t) => cross(s, t))),
            `${course}: ${a.key} crosses ${b.key}`,
          );
        }
      }
    }
  });

  void test("calm: no alarm reds", () => {
    for (const hex of Object.values(F.HUE)) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      const [hi, lo] = [Math.max(r!, g!, b!), Math.min(r!, g!, b!)];
      const red = r === hi && g! - b! < (hi - lo) * 0.35;
      assert.ok(
        !red || (hi - lo) / hi < 0.7 || hi < 150,
        `${hex} is an alarm red`,
      );
    }
  });

  void test("no lead line crosses a word, its own or another, at every eighth of a count", () => {
    for (const course of counts(F.LAST, 8)) {
      const boxes = [...wordsAt(course).keys()]
        .map((k) => ({ k, l: loops(course, k) }))
        .filter(({ l }) => l.length > 0)
        .map(({ k, l }) => ({ k, x: span(l, 0), y: span(l, 1) }));
      const leads = frameAt(course).marks.filter((m) =>
        /(Lead|zoom)$/.test(m.key.split("/").at(-1) ?? ""),
      );
      assert.ok(leads.length > 0 || !WHOLE.includes(course), `${course}`);
      for (const lead of leads) {
        const name = lead.key.split("/").at(-1)!;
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
