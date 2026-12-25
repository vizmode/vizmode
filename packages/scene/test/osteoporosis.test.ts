/**
 * What osteoporosis is (src/osteoporosis.ts): the bone drawn is the
 * bone said, measured from the drawing's own area; a strut that breaks
 * stays broken; the one place is taken away and built back, then built
 * back less; the hip, the spine and the wrist on the body; bone with
 * age as the sources give it; and calm, with no advice and no numbers
 * to aim for.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  inside,
  issues,
  labelsAstray,
  outlines,
  refusalsAstray,
  words,
} from "./drawn.ts";
import { contrast, parseColor } from "../src/color.ts";
import { FAINT_CONTRAST } from "../src/contrast.ts";
import { trueColorOn } from "../src/held.ts";
import * as O from "../src/osteoporosis.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Osteoporosis";
const WHOLE = [0, 1, 2, 3, 4, 5, 6, 7];
/** Each count drawn once and shared among the tests, which ask many things of the same frame. */
const frames = new Map<number, ReturnType<typeof draw>>();
const frameAt = (course: number): ReturnType<typeof draw> => {
  let f = frames.get(course);
  if (f === undefined) {
    f = draw(USE, { course });
    frames.set(course, f);
  }
  return f;
};
const wordsSeen = new Map<number, Map<string, string>>();
const wordsAt = (course: number): Map<string, string> => {
  let w = wordsSeen.get(course);
  if (w === undefined) {
    w = words(O.drawOsteoporosis({ course }));
    wordsSeen.set(course, w);
  }
  return w;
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
const said = (course: number): string =>
  [...wordsAt(course).values()].join(" ");
const heading = (course: number): string => wordsAt(course).get("title") ?? "";

/** The area inside outlines, row by row: where the loops wind round a point, it is inside, so a space within the bone is not, and overlaps count once. */
const woundArea = (all: readonly (readonly Vec[])[]): number => {
  const [y0, y1] = span(all, 1);
  const step = 0.002;
  let area = 0;
  for (let y = y0 + step / 2; y < y1; y += step) {
    const cuts: [number, number][] = [];
    for (const l of all) {
      for (let i = 0; i < l.length; i++) {
        const [p, q] = [l[i]!, l[(i + 1) % l.length]!];
        if (p[1] <= y !== q[1] <= y) {
          cuts.push([
            p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]),
            q[1] > p[1] ? 1 : -1,
          ]);
        }
      }
    }
    cuts.sort((a, b) => a[0] - b[0]);
    let wound = 0;
    for (const [i, [x, d]] of cuts.entries()) {
      if (wound !== 0) {
        area += x - cuts[i - 1]![0];
      }
      wound += d;
    }
  }
  return area * step;
};
/** The bone of the close-up, as drawn: the area its marks' outlines cover. */
const boneArea = (course: number): number =>
  woundArea(
    of(course, "closeUp")
      .filter((m) => {
        const keys = m.key.split("/");
        return ["struts", "parted"].some((k) => keys.includes(k));
      })
      .flatMap(outlines),
  );
/** How high the strut's top is drawn in the view closer still, over the pit's middle: the highest bone, old or new, below the cells. */
const surfaceAt = (course: number): number => {
  const x = O.PIT_X;
  const ys = [
    ...of(course, "closer", "bone"),
    ...of(course, "closer", "newBone", "fill"),
  ]
    .flatMap(outlines)
    .flatMap((l) =>
      l.flatMap((p, i) => {
        const q = l[(i + 1) % l.length]!;
        return p[0] <= x !== q[0] <= x
          ? [p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1])]
          : [];
      }),
    )
    .filter((y) => y < O.NEAR_TOP + 0.3);
  return Math.max(...ys);
};

void suite("what osteoporosis is", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(O.LAST, 8)) {
      const wrong = issues(frameAt(course)).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, O.LAST), []);
  });

  void test("the bone drawn is the bone said: the share written is the drawing's own area against the healthy patch, and a third less at the end", () => {
    const healthy = boneArea(0);
    for (const course of [3.35, 3.5, 3.75, 4, 5, 7]) {
      const drawn = boneArea(course) / healthy;
      const written = /bone in this patch: (\d+)% of before/.exec(said(course));
      assert.ok(written !== null, `${course}: no share written`);
      assert.ok(
        Math.abs(Number(written[1]) / 100 - drawn) <= 0.02,
        `${course}: says ${written[1]}%, draws ${(100 * drawn).toFixed(1)}%`,
      );
      assert.ok(Math.abs(O.boneLeft(course) - drawn) <= 0.02, `${course}`);
    }
    assert.ok(Math.abs(boneArea(4) / healthy - O.LEFT) <= 0.02);
    // The speed of the thinning is written, not found: it must still leave LEFT.
    assert.ok(Math.abs(O.boneLeft(4) - O.LEFT) <= 0.001, `${O.boneLeft(4)}`);
    assert.match(said(4), /67% of before/);
    // Before it thins, all of it but the one dent.
    for (const course of [0, 1, 2]) {
      assert.ok(Math.abs(boneArea(course) / healthy - 1) <= 0.01, `${course}`);
    }
    // It only ever thins.
    let was = Infinity;
    for (const course of counts(O.LAST, 16)) {
      if (course < 3) {
        continue;
      }
      const now = O.boneLeft(course);
      assert.ok(now <= was + 1e-9, `${course}`);
      was = now;
    }
  });

  void test("healthy, the sponge is joined: every node inside the patch has two struts or more", () => {
    const inPatch = (p: Vec): boolean =>
      p[0] > -2.9 && p[0] < 1.9 && p[1] > -1.6 && p[1] < 1.9;
    O.NODES.forEach((n, i) => {
      const struts = O.STRUTS.filter((s) => s.a === i || s.b === i).length;
      assert.ok(
        !inPatch(n.at) || struts === 0 || struts >= 2,
        `node ${i} at ${n.at.join(",")}`,
      );
    });
    assert.ok(O.STRUTS[O.SITE]!.breaks === undefined);
  });

  void test("a strut that breaks stays broken: the broken ends only grow in number, and none before it thins", () => {
    let was = 0;
    for (const course of counts(O.LAST, 32)) {
      const now = loops(course, "closeUp", "parted").length;
      assert.ok(now >= was, `${course}: ${now} broken ends after ${was}`);
      was = now;
    }
    assert.equal(loops(3, "closeUp", "parted").length, 0);
    assert.ok(loops(4, "closeUp", "parted").length >= 6);
    const broke = O.STRUTS.filter((s) => s.breaks !== undefined);
    assert.ok(broke.length >= 4 && broke.length <= O.STRUTS.length / 3);
  });

  void test("the one place: old bone taken away and built back as much at 2, then built back less, so a dent is left at 3", () => {
    const at = O.siteAt;
    assert.ok(at(1).dug > 0.99 && at(1).built < 0.01 && at(1).taking > 0.5);
    assert.ok(at(2).built > 0.99 && at(2).taking < 0.01);
    assert.ok(at(3).built < 0.5 && at(3).dug > 0.99);
    // Each cell is drawn only while it is at work, and never both at once.
    for (const course of counts(O.LAST, 20)) {
      const s = at(course);
      assert.ok(s.taking < 0.5 || s.building < 0.5, `${course}`);
      assert.equal(
        of(course, "osteoclast").length > 0,
        s.taking > 0.05,
        `${course}`,
      );
      assert.equal(
        of(course, "osteoblasts").length > 0,
        s.building > 0.05,
        `${course}`,
      );
    }
    // Up close, the strut's top is level with where it began once the first pit is built back, and lower by the dent drawn once the second is.
    assert.ok(Math.abs(surfaceAt(0) - O.NEAR_TOP) < 0.01, `${surfaceAt(0)}`);
    assert.ok(Math.abs(surfaceAt(1) - (O.NEAR_TOP - O.PIT_D)) < 0.01);
    assert.ok(Math.abs(surfaceAt(2) - O.NEAR_TOP) < 0.01, `${surfaceAt(2)}`);
    assert.ok(
      Math.abs(surfaceAt(3) - (O.NEAR_TOP - O.DENT)) < 0.01,
      `${surfaceAt(3)}`,
    );
    // Plainly: the dent is a good part of the strut's thickness.
    assert.ok(O.DENT > 0.25);
    // The cells have gone, so nothing hides it.
    assert.equal(of(3, "osteoblasts").length + of(3, "osteoclast").length, 0);
    // And in the patch, at 3 there is less bone than at 2.
    assert.ok(boneArea(3) < boneArea(2));
    assert.equal(of(0, "osteoclast").length, 0);
  });

  void test("the healthy patch beside the one that thins is the same struts, whole", () => {
    const close = loops(0, "closeUp", "struts");
    const inset = loops(4, "inset", "struts");
    assert.equal(close.length, inset.length);
    assert.equal(loops(4, "inset", "parted").length, 0);
    assert.equal(loops(3, "inset").length, 0);
  });

  void test("the words change as the drawing does", () => {
    for (let k = 0; k <= O.LAST * 16; k++) {
      const course = k / 16 + 0.01;
      if (
        course > O.LAST ||
        O.WORDS_FROM.some((f) => course > f && course < f + 0.06)
      ) {
        continue;
      }
      const stage = O.WORDS_FROM.findLastIndex((f) => course >= f);
      assert.equal(
        of(course, "osteoclast").length > 0 && stage !== 1 && stage !== 3,
        false,
        `${course}`,
      );
      assert.equal(of(course, "inset").length > 0, stage >= 4, `${course}`);
      assert.equal(of(course, "sites").length > 0, stage >= 5, `${course}`);
      assert.equal(of(course, "curve").length > 0, stage >= 6, `${course}`);
      assert.equal(of(course, "scan").length > 0, stage >= 7, `${course}`);
      assert.equal(
        of(course, "closeUp", "parted").length > 0 && stage < 4,
        false,
        `${course}`,
      );
    }
    assert.notEqual(heading(1), heading(2));
  });

  void test("the hip, the spine and the wrist are rings on the body", () => {
    const body = of(5, "person");
    for (const k of ["hip", "spine", "wrist"]) {
      const ring = loops(5, "sites", k)[0]!;
      const [x, y] = [span([ring], 0), span([ring], 1)];
      const middle: Vec = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
      assert.ok(
        body.some((m) => inside(m, middle)),
        `${k} off the body`,
      );
    }
  });

  void test("bone with age: at its most around 30, a tenth lost in the five years after menopause, faster than at any other time, and a man's lost slowly with no such fall", () => {
    const women = (a: number): number => O.boneByAge(a, "women");
    const men = (a: number): number => O.boneByAge(a, "men");
    for (const who of [women, men]) {
      const ages = Array.from({ length: 91 }, (_, a) => a);
      const most = ages.reduce((b, a) => (who(a) > who(b) ? a : b), 0);
      assert.ok(most >= 25 && most <= 38, `${most}`);
      assert.ok(Math.abs(who(30) - 1) < 0.01);
    }
    const fall = (women(50) - women(55)) / women(50);
    assert.ok(fall > 0.08 && fall <= 0.1 + 1e-9, `${fall}`);
    for (let a = 30; a + 5 <= 90; a++) {
      if (a !== 50) {
        assert.ok(women(a) - women(a + 5) < women(50) - women(55), `${a}`);
      }
      assert.ok(men(a) - men(a + 5) < 0.03, `${a}`);
    }
  });

  void test("it says what osteoporosis is, where bones break, that there is usually no sign, and names the scan, with no advice and no numbers to aim for", () => {
    assert.match(said(1), /Bone is alive/);
    assert.match(said(1), /take old bone away/);
    assert.match(said(1), /build new bone/);
    assert.match(said(3), /more is taken than is built/);
    assert.match(said(4), /doesn't grow back/);
    assert.match(said(5), /small fall/);
    assert.match(said(5), /hip, the spine and the wrist/);
    assert.match(said(6), /around 30/);
    assert.match(said(6), /menopause/);
    assert.match(said(6), /Men get osteoporosis too/);
    assert.match(said(7), /usually no sign until a bone breaks/);
    assert.match(said(7), /DXA/);
    for (const course of counts(O.LAST, 2)) {
      assert.doesNotMatch(
        said(course),
        /\b(should|must|need to|diet|calcium|vitamin|exercise|target|score|T-score|crumbl)/i,
        `${course}`,
      );
    }
  });

  void test("calm: no alarm reds, and the person at ease and standing straight", () => {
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
    assert.ok(
      !["sad", "crying", "worried", "afraid", "tired"].includes(O.PERSON.mood),
    );
    assert.equal(O.PERSON.pose, "stand");
    // Not stooped: no age, so no stoop.
    assert.ok(!("age" in O.PERSON));
  });

  void test("bone and marrow are told apart at once in both themes", () => {
    for (const light of [true, false]) {
      const paint = trueColorOn(light);
      const [bone, marrow] = [O.HUE.bone, O.HUE.marrow].map((c) =>
        paint(parseColor(c)),
      );
      assert.ok(
        contrast(bone!, marrow!) >= FAINT_CONTRAST + 0.25,
        `${light ? "light" : "dark"}: ${contrast(bone!, marrow!).toFixed(2)}`,
      );
    }
  });

  void test("the words under the patch each have a swatch of what they name, in its color in both themes", () => {
    for (const course of [0, 4]) {
      for (const [swatch, part] of [
        ["strutsSwatch", "struts"],
        ["marrowSwatch", "marrow"],
      ] as const) {
        const [mark] = of(course, swatch, "fill");
        const [named] = of(course, "closeUp", part);
        assert.ok(
          mark !== undefined && named !== undefined,
          `${course} ${swatch}`,
        );
        for (const light of [true, false]) {
          const paint = trueColorOn(light);
          assert.deepEqual(
            paint(mark.fill as never),
            paint(named.fill as never),
            `${course} ${swatch} ${light ? "light" : "dark"}`,
          );
        }
        // Beside its word, on its left.
        const [word] = loops(course, `${part}Said`);
        const box = span(loops(course, swatch, "fill"), 0);
        assert.ok(word !== undefined && box[1] < span([word], 0)[0], swatch);
        assert.ok(span([word], 0)[0] - box[1] < 0.2, swatch);
      }
    }
  });

  void test("no line of words touches another, and each has clear room round it", () => {
    const room = 0.12;
    const LINES = [["title", "said", "saidToo"]];
    for (const course of counts(O.LAST, 4)) {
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
