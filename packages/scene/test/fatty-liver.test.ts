/**
 * What fatty liver disease is (src/fatty-liver.ts): the share of cells
 * holding fat and the share of the patch that is scar are the drawing's
 * own, counted and measured from its outlines; cells are lost only to
 * scar; what can go back is drawn going back, and cirrhosis is said not
 * to; how many go on; and calm, with no blame and no advice.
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
import { trueColorOn } from "../src/held.ts";
import * as F from "../src/fatty-liver.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "FattyLiver";
const WHOLE = [0, 1, 2, 3, 4, 5, 6];
/** Each count drawn once and shared among the tests. */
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
    w = words(F.drawFattyLiver({ course }));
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
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const said = (course: number): string =>
  [...wordsAt(course).values()].join(" ");
const heading = (course: number): string => wordsAt(course).get("title") ?? "";
/** Inside a loop, by the even-odd rule. */
const within = (l: readonly Vec[], p: Vec): boolean => {
  let isIn = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [a, b] = [l[i]!, l[j]!];
    if (a[1] > p[1] !== b[1] > p[1]) {
      const x = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (p[0] < x) {
        isIn = !isIn;
      }
    }
  }
  return isIn;
};

/** The area inside outlines, row by row: where the loops wind round a point it is inside, so overlaps count once. */
const woundArea = (all: readonly (readonly Vec[])[]): number => {
  if (all.length === 0) {
    return 0;
  }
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
const PATCH_AREA = (F.PATCH.x1 - F.PATCH.x0) * (F.PATCH.y1 - F.PATCH.y0);

/** The cells drawn, plain and swollen, and the drops of fat, as drawn: each drop's cell is the one its middle is in. */
const cellsDrawn = (course: number): { cells: Vec[][]; holding: number } => {
  const cells = [
    ...loops(course, "closeUp", "cells"),
    ...loops(course, "closeUp", "swollen", "fill"),
  ];
  const drops = loops(course, "closeUp", "fat");
  const holding = new Set<number>();
  for (const d of drops) {
    const at = cells.findIndex((c) => within(c, middle(d)));
    assert.ok(at >= 0, `${course}: a drop of fat outside every cell`);
    holding.add(at);
  }
  assert.equal(holding.size, drops.length, `${course}: two drops in a cell`);
  return { cells, holding: holding.size };
};
const percent = (course: number, re: RegExp): number | undefined => {
  const m = re.exec(said(course));
  return m === null ? undefined : Number(m[1]);
};

void suite("what fatty liver disease is", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(F.LAST, 8)) {
      const wrong = issues(frameAt(course)).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, F.LAST), []);
  });

  void test("the fat drawn is the fat said: the share of the cells drawn that hold a drop, under 5% healthy and 40% from the first stage", () => {
    for (const course of [...counts(4, 8), 4]) {
      const { cells, holding } = cellsDrawn(course);
      const drawn = holding / cells.length;
      const written = percent(course, /cells holding fat: (\d+)%/);
      assert.ok(written !== undefined, `${course}: no share written`);
      assert.ok(
        Math.abs(written / 100 - drawn) <= 0.005,
        `${course}: says ${written}%, draws ${(100 * drawn).toFixed(1)}%`,
      );
      assert.ok(Math.abs(F.fatShare(Math.min(course, 4)) - drawn) < 1e-9);
    }
    const share = (course: number): number => {
      const { cells, holding } = cellsDrawn(course);
      return holding / cells.length;
    };
    assert.ok(share(0) > 0 && share(0) < F.FAT_LINE, `${share(0)}`);
    for (const course of [1, 2, 3, 4]) {
      assert.ok(
        Math.abs(share(course) - F.FAT) <= 0.015,
        `${course}: ${share(course)}`,
      );
      assert.ok(share(course) > F.FAT_LINE);
    }
    // It only gathers on the way to 1: a cell that holds fat keeps it.
    let was = 0;
    for (const course of counts(1, 16)) {
      const now = cellsDrawn(course).holding;
      assert.ok(now >= was, `${course}`);
      was = now;
    }
  });

  void test("the scar drawn is the scar said: the area inside its outlines against the patch's, 8% at 3 and 20% at 4, and none before", () => {
    const scar = (course: number): number =>
      woundArea(loops(course, "closeUp", "scar")) / PATCH_AREA;
    for (const course of [2.3, 2.4, 2.6, 2.8, 3, 3.3, 3.6, 4]) {
      const drawn = scar(course);
      const written = percent(course, /scar: (\d+)% of the patch/);
      // Too little to write is too little to see.
      if (written === undefined) {
        assert.ok(drawn < 0.005, `${course}: no share written of ${drawn}`);
        continue;
      }
      assert.ok(
        Math.abs(written / 100 - drawn) <= 0.006,
        `${course}: says ${written}%, draws ${(100 * drawn).toFixed(2)}%`,
      );
    }
    // The widths written down are the ones that make those shares, so nothing is solved as it plays.
    assert.ok(Math.abs(F.scarShare(3) - F.SCAR) <= 0.001, `${F.scarShare(3)}`);
    assert.ok(
      Math.abs(F.scarShare(4) - F.SCAR_RINGED) <= 0.001,
      `${F.scarShare(4)}`,
    );
    assert.ok(Math.abs(F.widthFor(F.SCAR, 3, 0) - F.SCAR_WIDTHS[0]) < 1e-4);
    assert.ok(Math.abs(scar(3) - F.SCAR) <= 0.003, `${scar(3)}`);
    assert.ok(Math.abs(scar(4) - F.SCAR_RINGED) <= 0.003, `${scar(4)}`);
    for (const course of [0, 1, 2]) {
      assert.equal(loops(course, "scar").length, 0, `${course}`);
      assert.doesNotMatch(said(course), /scar: /);
    }
    let was = 0;
    for (const course of counts(4, 8)) {
      const now = F.scarShare(Math.min(course, 4));
      assert.ok(now >= was - 1e-9, `${course}`);
      was = now;
    }
  });

  void test("cells are lost only where scar has taken their place, or, in cirrhosis, where no lump takes them", () => {
    for (const course of [0, 1, 2]) {
      assert.equal(F.patchAt(course).cells.length, F.CELLS.length, `${course}`);
    }
    for (const course of [2.5, 2.8, 3]) {
      const here = new Set(F.patchAt(course).cells.map((c) => c.cell.i));
      const scar = loops(course, "closeUp", "scar");
      for (const c of F.CELLS.filter((x) => !here.has(x.i))) {
        // Scar covers one of the points it is looked at, in its row, to the outline's simplifying.
        const at = F.cellAt(c, course);
        const covered = (q: Vec): boolean =>
          scar.some(
            (l) =>
              within(l, q) ||
              l.some((p, i) => {
                const r = l[(i + 1) % l.length]!;
                const [dx, dy] = [r[0] - p[0], r[1] - p[1]];
                const t = Math.max(
                  0,
                  Math.min(
                    1,
                    ((q[0] - p[0]) * dx + (q[1] - p[1]) * dy) /
                      (dx * dx + dy * dy || 1),
                  ),
                );
                return (
                  Math.hypot(q[0] - p[0] - t * dx, q[1] - p[1] - t * dy) <= 0.01
                );
              }),
          );
        const near = (): boolean =>
          F.PROBES.some(([dx, dy]) => covered([at[0] + dx, at[1] + dy]));
        assert.ok(near(), `${course}: cell ${c.i} lost with no scar there`);
      }
    }
    // In cirrhosis a cell is gone only if scar took it by 3 or no lump takes it, and each lump's cells are packed inside it, clear of the scar.
    const by3 = new Set(F.patchAt(3).cells.map((c) => c.cell.i));
    for (const course of [3.5, 4]) {
      const here = new Set(F.patchAt(course).cells.map((c) => c.cell.i));
      for (const c of F.CELLS) {
        assert.equal(
          here.has(c.i),
          by3.has(c.i) && F.PACKED.has(c.i),
          `${course}: cell ${c.i}`,
        );
      }
    }
    for (const c of F.patchAt(4).cells) {
      const [x, y, r] = F.LUMPS[F.lumpOf(c.cell)!]!;
      const k = F.PACKED.get(c.cell.i)!;
      assert.ok(
        Math.hypot(c.at[0] - x, c.at[1] - y) + 0.9 * k.r <= r,
        `cell ${c.cell.i} outside its lump`,
      );
      assert.ok(F.scarAt(c.at, 4) < 0, `cell ${c.cell.i} on scar`);
    }
    assert.ok(F.patchAt(4).cells.length < F.CELLS.length * 0.97);
    // Scar rings each lump: half way across its ring is scar, wherever that is in the patch and clear of the corner and the vein.
    for (const [l, [x, y, r]] of F.LUMPS.entries()) {
      let ringed = 0;
      let seen = 0;
      for (let a = 0; a < 2 * Math.PI; a += Math.PI / 12) {
        const q: Vec = [
          x + (r + F.SCAR_WIDTHS[1] / 2) * Math.cos(a),
          y + (r + F.SCAR_WIDTHS[1] / 2) * Math.sin(a),
        ];
        const clear =
          Math.hypot(q[0] - F.TRIAD[0], q[1] - F.TRIAD[1]) > F.TRIAD_R + 0.05 &&
          Math.hypot(q[0] - F.VEIN[0], q[1] - F.VEIN[1]) > F.VEIN_R + 0.05;
        if (
          clear &&
          q[0] > F.PATCH.x0 + 0.03 &&
          q[0] < F.PATCH.x1 - 0.03 &&
          q[1] > F.PATCH.y0 + 0.03 &&
          q[1] < F.PATCH.y1 - 0.03
        ) {
          seen += 1;
          ringed += F.scarAt(q, 4) > 0 ? 1 : 0;
        }
      }
      assert.equal(ringed, seen, `lump ${l}`);
    }
  });

  void test("blood gets through less well in cirrhosis: its way bends round the lumps, thinner, with fewer blood cells, and never crosses scar", () => {
    for (const course of counts(4.4, 40)) {
      const way = F.flowAt(course);
      const half = F.flowWidth(course) / 2;
      for (let i = 0; i + 1 < way.length; i++) {
        for (let t = 0; t < 1; t += 0.1) {
          const q: Vec = [
            way[i]![0] + t * (way[i + 1]![0] - way[i]![0]),
            way[i]![1] + t * (way[i + 1]![1] - way[i]![1]),
          ];
          assert.ok(
            F.scarAt(q, Math.min(course, 4)) < -half,
            `${course}: the blood's way crosses scar at ${q.map((v) => v.toFixed(2)).join(", ")}`,
          );
        }
      }
    }
    const bent = (course: number): number => {
      const way = F.flowAt(course);
      return (
        Math.max(...way.map((p) => p[1])) - Math.min(...way.map((p) => p[1]))
      );
    };
    assert.ok(bent(4) > bent(0) + 0.4, `${bent(0)} to ${bent(4)}`);
    assert.ok(F.flowWidth(4) < F.flowWidth(0) * 0.6);
    assert.ok(
      loops(4, "closeUp", "redCells").length <
        loops(2, "closeUp", "redCells").length * 0.7,
    );
  });

  void test("swollen cells and white cells come with inflammation, and stay", () => {
    for (const course of counts(F.LAST, 8)) {
      const inflamed = course >= 1.5 && course <= 4.1;
      if ((course > 1.1 && course < 1.5) || (course > 4.1 && course < 4.4)) {
        continue;
      }
      assert.equal(
        of(course, "closeUp", "swollen").length > 0,
        inflamed,
        `${course}`,
      );
      assert.equal(
        of(course, "closeUp", "whiteCells").length > 0,
        inflamed,
        `${course}`,
      );
    }
    // Swollen cells are larger than the plain ones near them.
    const big = loops(2, "closeUp", "swollen", "fill").map(
      (l) => span([l], 0)[1] - span([l], 0)[0],
    );
    const plain = loops(2, "closeUp", "cells").map(
      (l) => span([l], 0)[1] - span([l], 0)[0],
    );
    const usual = plain.toSorted((a, b) => a - b)[
      Math.floor(plain.length / 2)
    ]!;
    assert.ok(
      big.every((w) => w > usual * 1.1),
      `${big} against ${usual}`,
    );
  });

  void test("nothing is looked for or solved as it plays: what was found once is written down, and held here to how it was found", () => {
    assert.deepEqual(F.swollenFound(), F.SWOLLEN);
    for (let s = 0; s <= 4; s += 0.0125) {
      assert.ok(F.bloodClear(F.BLOOD_AT, s), `blood at ${s}`);
      if (F.scarShare(s) >= 0.005) {
        assert.ok(F.scarAt(F.SCAR_AT, s) > 0.01, `scar at ${s}`);
      }
    }
  });

  void test("what can go back is drawn going back, from fat, inflammation and scar, and cirrhosis is said to be mostly not undoable", () => {
    for (const course of [0, 1, 2, 3, 4]) {
      assert.equal(loops(course, "stages", "backHeads").length, 3, `${course}`);
      assert.equal(
        loops(course, "stages", "aheadHeads").length,
        4,
        `${course}`,
      );
      assert.equal(F.litStage(course), course);
    }
    // The back arrows end under healthy, fat and inflamed, and none starts under cirrhosis.
    const ends = loops(2, "stages", "backHeads").map((l) => middle(l)[0]);
    const stage = (k: number): number => middle(loops(2, `stage${k}`)[0]!)[0];
    for (const [i, x] of ends.toSorted((a, b) => a - b).entries()) {
      assert.ok(Math.abs(x - stage(i)) < Math.abs(x - stage(i + 1)), `${i}`);
    }
    assert.equal(said(4).match(/mostly can't be undone/g)?.length, 2);
    assert.match(said(3), /can go away, and scar can lessen/);
    // Going back is the same drawing: the count is all there is.
    assert.equal(
      JSON.stringify(F.drawFattyLiver({ course: 1 })),
      JSON.stringify(F.drawFattyLiver({ course: 1 })),
    );
  });

  void test("the whole liver changes with the patch: paler with fat, smaller and lumpy in cirrhosis", () => {
    const [whole0, whole1, whole4] = [0, 1, 4].map((c) =>
      loops(c, "organ", "lobes"),
    ) as [Vec[][], Vec[][], Vec[][]];
    const width = (ls: Vec[][]): number => span(ls, 0)[1] - span(ls, 0)[0];
    assert.ok(width(whole1) > width(whole0));
    assert.ok(width(whole4) < width(whole0) * 0.96);
    // With fat it is yellower and paler, and in cirrhosis tan.
    const rgb = (c: string): number[] =>
      [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
    const [r0, g0, b0] = rgb(F.liverColor(0));
    const [r1, g1, b1] = rgb(F.liverColor(1));
    assert.ok(r1! + g1! + b1! > r0! + g0! + b0! + 120);
    assert.ok(g1! / r1! > g0! / r0! + 0.2);
    assert.equal(of(3, "organ", "bumps").length, 0);
    assert.ok(of(4, "organ", "bumps").length > 0);
    // Its lumps are of uneven sizes, none over another.
    const sizes = F.BUMPS.map((b) => b[2]);
    assert.ok(Math.max(...sizes) > Math.min(...sizes) * 2);
    for (const [i, a] of F.BUMPS.entries()) {
      for (const b of F.BUMPS.slice(i + 1)) {
        assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > a[2] + b[2]);
      }
    }
  });

  void test("how many go on, as sources give it: most no further, 20 to 30 of 100 the inflamed kind, and about 1 in 5 of those to cirrhosis over years", () => {
    const n = (k: string): number => loops(5, "people", k).length;
    // 20 sure and 10 that may be, as ACG gives about 20% and MedlinePlus up to 30%; 1 in 5 of each, as ACG gives, if it goes on for years.
    assert.equal(n("inflamedOnly") + n("toCirrhosis"), 20);
    assert.equal(n("inflamedMaybe") + n("toCirrhosisMaybe"), 10);
    assert.equal(n("toCirrhosis"), 4);
    assert.equal(n("toCirrhosisMaybe"), 2);
    assert.equal(
      n("fatOnly") +
        n("inflamedOnly") +
        n("toCirrhosis") +
        n("inflamedMaybe") +
        n("toCirrhosisMaybe"),
      100,
    );
    assert.match(said(5), /go no further/);
    assert.match(said(5), /20 to 30/);
    assert.match(said(5), /1 in 5 of those may get cirrhosis/);
    assert.match(said(5), /years/);
    // No number is given for those who go no further, so none is written.
    assert.match(said(5), /most: fat/);
    assert.doesNotMatch(said(5), /\b(70|80)\b/);
  });

  void test("the scan shows the liver only inside its fan, cut off at the edge as a scan is", () => {
    const fan = F.FAN;
    const inside = (q: Vec): boolean =>
      fan.every((a, i) => {
        const b = fan[(i + 1) % fan.length]!;
        return (
          (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) <= 1e-9
        );
      }) ||
      fan.every((a, i) => {
        const b = fan[(i + 1) % fan.length]!;
        return (
          (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) >= -1e-9
        );
      });
    for (const l of loops(6, "scan", "echo")) {
      for (const q of l) {
        assert.ok(
          inside(q),
          `echo at ${q.map((v) => v.toFixed(2)).join(", ")}`,
        );
      }
    }
    assert.ok(loops(6, "scan", "echo").length > 0);
  });

  void test("it names it as people were told it, says there are usually no signs, and how it is found, with no blame and no advice", () => {
    assert.match(said(1), /more than 5% of the liver/);
    assert.match(said(1), /MASLD, once called NAFLD/);
    assert.match(said(1), /fatty liver disease/);
    assert.match(said(2), /MASH, once called NASH/);
    assert.match(said(6), /usually no signs early/);
    assert.match(said(6), /blood test/);
    assert.match(said(6), /scan done for something else/);
    assert.notEqual(heading(1), heading(2));
    for (const course of counts(F.LAST, 2)) {
      assert.doesNotMatch(
        said(course),
        /\b(should|must|need to|diet|food|eat|drink|alcohol|weight|obes|overweight|exercise|lifestyle|fault|blame|cancer|failure)/i,
        `${course}`,
      );
    }
  });

  void test("calm: no alarm reds, and the person at ease", () => {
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
    assert.equal(F.PERSON.mood, "calm");
    assert.equal(F.PERSON.pose, "stand");
    const body = of(0, "person");
    assert.ok(
      body.some((m) => inside(m, F.IN_BODY)),
      "the liver ringed off the body",
    );
  });

  void test("each word of the key has a swatch of what it names, in its color in both themes", () => {
    for (const [course, pairs] of [
      [
        0,
        [
          ["cellsKey", "cells"],
          ["bloodKey", "blood"],
          ["fatKey", "fat"],
        ],
      ],
      [
        3,
        [
          ["swollenKey", "swollen"],
          ["whiteCellsKey", "whiteCells"],
          ["scarKey", "scar"],
        ],
      ],
    ] as const) {
      for (const [k, part] of pairs) {
        const [mark] = of(course, k, "fill");
        const [named] = of(course, "closeUp", part).filter(
          (m) => m.fill !== null,
        );
        assert.ok(mark !== undefined && named !== undefined, `${course} ${k}`);
        for (const light of [true, false]) {
          const paint = trueColorOn(light);
          assert.deepEqual(
            paint(mark.fill as never),
            paint(named.fill as never),
            `${course} ${k} ${light ? "light" : "dark"}`,
          );
        }
        const [w] = loops(course, `${k}Said`);
        const box = span(loops(course, k, "fill"), 0);
        assert.ok(w !== undefined && box[1] < span([w], 0)[0], k);
        assert.ok(span([w], 0)[0] - box[1] < 0.2, k);
      }
    }
  });

  void test("no line of words touches another, and each has clear room round it", () => {
    const room = 0.1;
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
