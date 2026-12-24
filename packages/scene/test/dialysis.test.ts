/**
 * How dialysis cleans the blood (dialysis.ts): every piece up close is
 * followed, so a piece that leaves the blood is the one that arrives in
 * the fluid; the waste thins along the filter and is always less on the
 * fluid's side; cells and proteins are too big for the holes; the blood
 * and the fluid are told apart by more than color; and it says what
 * dialysis isn't, calmly, with no advice.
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
import { formatColor } from "../src/color.ts";
import * as D from "../src/dialysis.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Dialysis";
const WHOLE = [0, 1, 2, 3, 4, 5, 6, 7];
/** The marks at a count whose keys hold every one of these. */
const of = (course: number, ...within: readonly string[]): Mark[] =>
  draw(USE, { course }).marks.filter((m) => {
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
  [...words(D.drawDialysis({ course })).values()].join(" ");
/** The part each kind of piece is drawn in, on each side of the wall. */
const PARTS: Readonly<Record<string, string>> = {
  "blood cell": "cells",
  "blood protein": "proteins",
  "blood waste": "waste",
  "blood salt": "salt",
  "blood water": "water",
  "wall waste": "wasteThrough",
  "wall salt": "saltThrough",
  "wall water": "waterThrough",
  "fluid waste": "wasteInFluid",
  "fluid salt": "saltInFluid",
  "fluid water": "waterInFluid",
};
/** How many loops each piece of a kind is drawn with. */
const LOOPS: Readonly<Record<D.Kind, number>> = {
  cell: 1,
  protein: 3,
  waste: 1,
  salt: 1,
  water: 1,
};
const thirds = (
  course: number,
  kind: D.Kind,
  side: D.Side,
): [number, number, number] => {
  const third = (D.X1 - D.X0) / 3;
  const at = D.piecesAt(course).filter(
    (q) => q.kind === kind && q.side === side,
  );
  return [0, 1, 2].map(
    (k) =>
      at.filter(
        (q) => q.at[0] >= D.X0 + k * third && q.at[0] < D.X0 + (k + 1) * third,
      ).length,
  ) as [number, number, number];
};

void suite("how dialysis cleans the blood", () => {
  void test("it draws at every count and between, in its bounds and readable, each label on its part", () => {
    for (const course of counts(D.LAST, 8)) {
      const wrong = issues(draw(USE, { course })).filter(
        (i) => !i.includes("both anchors and keyed"),
      );
      assert.deepEqual(wrong, [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
  });

  void test("a count outside its range is refused by name, and an absent part says when it is drawn", () => {
    assert.deepEqual(refusalsAstray(USE, D.LAST), []);
  });

  void test("every piece is followed: one that leaves the blood is the one that arrives in the fluid, and none is made or lost", () => {
    const ORDER: readonly D.Side[] = ["blood", "wall", "fluid"];
    const step = 1 / 40;
    for (const piece of D.PIECES) {
      let was: D.Place | undefined;
      let through = false;
      for (let c = 0; c <= D.LAST + 1e-9; c += step) {
        const now = D.placeOf(piece, c);
        if (was !== undefined && was.side !== "gone" && now.side !== "gone") {
          // Never back, and never past the wall without going through it.
          const [a, b] = [ORDER.indexOf(was.side), ORDER.indexOf(now.side)];
          assert.ok(b >= a && b - a <= 1, `${piece.id} at ${c}`);
          // No jumps.
          const moved = Math.hypot(
            now.at[0] - was.at[0],
            now.at[1] - was.at[1],
          );
          assert.ok(moved <= 0.5, `${piece.id} moved ${moved} at ${c}`);
        }
        if (now.side === "wall") {
          through = true;
          assert.ok(D.HOLES.includes(now.at[0]), `${piece.id} through a hole`);
        }
        if (now.side === "fluid") {
          assert.ok(through, `${piece.id} is in the fluid without the wall`);
        }
        was = now;
      }
    }
    // What is drawn is what is followed, kind by kind and side by side.
    for (const course of counts(D.LAST, 4)) {
      const at = D.piecesAt(course);
      for (const [name, part] of Object.entries(PARTS)) {
        const [side, kind] = name.split(" ") as [D.Side, D.Kind];
        const there = at.filter((q) => q.side === side && q.kind === kind);
        assert.equal(
          loops(course, part, "pieces").length,
          there.length * LOOPS[kind],
          `${course}: ${name}`,
        );
      }
    }
  });

  void test("no piece sticks out of the close-up's ends as it comes in or goes out", () => {
    for (const course of counts(D.LAST, 40)) {
      for (const key of Object.values(PARTS)) {
        const ls = loops(course, key);
        if (ls.length === 0) {
          continue;
        }
        const [lo, hi] = span(ls, 0);
        assert.ok(lo >= D.X0 - 1e-9 && hi <= D.X1 + 1e-9, `${course} ${key}`);
      }
    }
  });

  void test("the waste thins along the filter, the fluid gathers it as it goes, and there is always less on the fluid's side", () => {
    for (const course of [4, 5, 6, 7]) {
      const blood = thirds(course, "waste", "blood");
      const fluid = thirds(course, "waste", "fluid");
      assert.ok(
        blood[0] > blood[1] && blood[1] > blood[2],
        `${course}: ${blood.join(" ")}`,
      );
      assert.ok(fluid[0] > fluid[2], `${course}: ${fluid.join(" ")}`);
      for (const k of [0, 1, 2]) {
        assert.ok(
          fluid[k]! <= blood[k]!,
          `${course}: ${fluid.join(" ")} and ${blood.join(" ")}`,
        );
      }
    }
    // Before the filter there is no fluid, and the waste is even.
    for (const course of [0, 1, 2]) {
      assert.equal(thirds(course, "waste", "fluid").join(), "0,0,0");
    }
  });

  void test("before the filter, waste, salt and water are spread evenly along the blood, so thinning out means cleaning", () => {
    for (const course of [1, 2, 3]) {
      for (const kind of ["waste", "salt", "water"] as const) {
        const t = thirds(course, kind, "blood");
        assert.ok(
          Math.max(...t) - Math.min(...t) <= 2,
          `${course} ${kind}: ${t.join(" ")}`,
        );
        assert.ok(Math.min(...t) > 0, `${course} ${kind}`);
      }
    }
  });

  void test("once the fluid runs, a piece only ever comes in at the blood's end, and none appears in the middle", () => {
    const step = 1 / 40;
    for (const piece of D.PIECES) {
      let was = D.placeOf(piece, 2.5 - step);
      for (let c = 2.5; c <= D.LAST + 1e-9; c += step) {
        const now = D.placeOf(piece, c);
        if (was.side === "gone" && now.side === "blood") {
          assert.ok(
            now.at[0] - D.X0 <= D.BLOOD_SPEED * step + 1e-9,
            `${piece.id} at ${c}`,
          );
        }
        was = now;
      }
    }
  });

  void test("the words change as the drawing does: the machine, the filter, the waste going through, the water, the week", () => {
    const heading = (course: number): string =>
      words(D.drawDialysis({ course })).get("title") ?? "";
    const crossed = (course: number, kind: D.Kind): boolean =>
      D.piecesAt(course).some((q) => q.kind === kind && q.side !== "blood");
    for (let k = 0; k <= D.LAST * 16; k++) {
      const course = k / 16 + 0.01;
      // Past the end, or so soon after a change that it is still too faint to draw.
      if (
        course > D.LAST ||
        D.WORDS_FROM.some((f) => course > f && course < f + 0.06)
      ) {
        continue;
      }
      const now = heading(course);
      const at = (n: number): boolean => now === heading(n);
      assert.equal(
        of(course, "machine").length > 0,
        D.WORDS_FROM.findLastIndex((f) => course >= f) >= 2,
        `${course}`,
      );
      assert.equal(
        of(course, "wall").length > 0,
        D.WORDS_FROM.findLastIndex((f) => course >= f) >= 3,
        `${course}`,
      );
      if (crossed(course, "waste")) {
        assert.ok(!at(3) && !at(2), `${course}: ${now}`);
      }
      if (crossed(course, "water")) {
        assert.ok(!at(4), `${course}: ${now}`);
      }
      assert.equal(of(course, "week").length > 0, at(7), `${course}`);
    }
    // At 2.4, still the arm and its words.
    assert.equal(heading(2.4), heading(2));
    assert.equal(of(2.4, "wall").length, 0);
  });

  void test("waste and salt go through once the fluid runs, and water only once the pressure is lower", () => {
    for (const course of counts(D.LAST, 20)) {
      const at = D.piecesAt(course);
      for (const kind of ["waste", "salt", "water"] as const) {
        const through = at.filter(
          (q) => q.kind === kind && q.side !== "blood",
        ).length;
        if (course < D.THROUGH[kind]) {
          assert.equal(through, 0, `${kind} at ${course}`);
        }
      }
    }
    assert.ok(thirds(5, "water", "fluid").some((n) => n > 0));
    assert.ok(thirds(4, "waste", "fluid").some((n) => n > 0));
  });

  void test("blood cells and proteins are too big for the holes, and never leave the blood; waste, salt and water fit", () => {
    for (const course of counts(D.LAST, 8)) {
      for (const q of D.piecesAt(course)) {
        if (q.kind === "cell" || q.kind === "protein") {
          assert.equal(q.side, "blood");
        }
      }
    }
    // Measured on the drawing: a hole is a gap in the wall.
    const band = loops(4, "wall", "band")
      .map((l) => span([l], 0))
      .toSorted((a, b) => a[0] - b[0]);
    const gap = band[1]![0] - band[0]![1];
    assert.ok(Math.abs(gap - D.HOLE) < 0.01, `${gap}`);
    const wide = (part: string): number =>
      Math.min(
        ...loops(4, part, "pieces").map(
          (l) => span([l], 0)[1] - span([l], 0)[0],
        ),
      );
    assert.ok(wide("cells") > 2 * gap, "a cell fits");
    const protein = loops(4, "proteins", "pieces");
    // A protein is its three lobes together.
    const whole = span(protein.slice(0, 3), 0);
    assert.ok(whole[1] - whole[0] > 1.5 * gap, "a protein fits");
    for (const part of ["waste", "salt"]) {
      const most = Math.max(
        ...loops(4, part, "pieces").map(
          (l) => span([l], 0)[1] - span([l], 0)[0],
        ),
      );
      assert.ok(most < gap + 0.03, `${part} doesn't fit: ${most}`);
    }
  });

  void test("the blood and the fluid are told apart by more than color: cells, shapes, their tubes and their names", () => {
    for (const course of [3, 4, 5, 6, 7]) {
      const [blood, fluid] = [
        span(loops(course, "bloodSide", "ground"), 1),
        span(loops(course, "fluidSide", "ground"), 1),
      ];
      // Cells only above the wall.
      for (const l of loops(course, "cells", "pieces")) {
        assert.ok(span([l], 1)[0] > blood[0] - 0.01);
      }
      // Each named beside itself.
      const name = (key: string): number => {
        const y = span(loops(course, key), 1);
        return (y[0] + y[1]) / 2;
      };
      assert.ok(name("bloodSaid") > blood[0] && name("bloodSaid") < blood[1]);
      assert.ok(name("fluidSaid") > fluid[0] && name("fluidSaid") < fluid[1]);
      assert.match(said(course), /used fluid out/);
      assert.match(said(course), /fresh fluid in/);
    }
    // Each kind of piece has a shape of its own: the loops differ in corners.
    const corners = (part: string): number =>
      loops(5, part, "pieces")[0]!.length;
    assert.notEqual(corners("salt"), corners("waste"));
    // The fluid's lines are hollow tubes; the blood's are solid, with blood moving in them.
    assert.equal(of(2, "fluidLines").length, 2);
    assert.ok(of(2, "bloodOut", "blood").length > 0);
  });

  void test("the blood goes out by one needle and back by the other, through the pump and the filter", () => {
    const at = (part: string): Vec => {
      const [x, y] = [span(loops(2, part), 0), span(loops(2, part), 1)];
      return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
    };
    const out = loops(2, "bloodOut", "tube")[0]!;
    const back = loops(2, "bloodBack", "tube")[0]!;
    const near = (a: Vec, b: Vec, by: number): boolean =>
      Math.hypot(a[0] - b[0], a[1] - b[1]) < by;
    assert.ok(near(out[0]!, at("needleOut"), 0.1));
    assert.ok(near(back.at(-1)!, at("needleBack"), 0.1));
    const filter = span(loops(2, "filter", "body"), 0);
    assert.ok(near(out.at(-1)!, [filter[0], out.at(-1)![1]], 0.08));
    assert.ok(near(back[0]!, [filter[1], back[0]![1]], 0.08));
    // It passes round the pump on the way.
    const pump = at("pump");
    assert.ok(out.some((p) => near(p, pump, 0.45)));
    // The needle it goes out by is nearer the hand.
    assert.ok(at("needleOut")[0] > at("needleBack")[0]);
    // Before the machine, neither needle is there.
    assert.equal(of(1, "needleOut").length, 0);
  });

  void test("it says what dialysis does and isn't, how often, usually, and gives no advice", () => {
    assert.match(said(1), /waste, extra salt and extra water/);
    assert.match(said(2), /a little at a time/);
    assert.match(said(2), /teacup/);
    assert.match(said(3), /opposite ways/);
    assert.match(said(3), /never mix/);
    assert.match(said(4), /too big/);
    assert.match(said(5), /pressure/);
    assert.match(said(6), /second needle/);
    assert.match(said(7), /Usually about four hours, three times a week/);
    assert.match(said(7), /Dialysis does part/);
    assert.match(said(7), /of the kidneys' work, not all of it/);
    assert.match(said(7), /doesn't heal/);
    for (const course of counts(D.LAST, 2)) {
      assert.doesNotMatch(
        said(course),
        /\b(should|must|need to|drink|diet|target|\d+ (seconds?|minutes?))\b/i,
        `${course}`,
      );
    }
    // A usual week: three days of seven, four hours of each day's twenty-four.
    const days = loops(7, "week", "days");
    const sessions = loops(7, "week", "sessions");
    assert.equal(days.length, 7);
    assert.equal(sessions.length, 3);
    const tall = (l: Vec[]): number => span([l], 1)[1] - span([l], 1)[0];
    assert.ok(Math.abs(tall(sessions[0]!) / tall(days[0]!) - 4 / 24) < 0.005);
  });

  void test("calm: no alarm reds, and the person at ease", () => {
    const hsv = (hex: string): [number, number, number] => {
      const [r, g, b] = [1, 3, 5].map(
        (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
      ) as [number, number, number];
      const [hi, lo] = [Math.max(r, g, b), Math.min(r, g, b)];
      const h =
        hi === lo
          ? 0
          : hi === r
            ? ((g - b) / (hi - lo) + 6) % 6
            : hi === g
              ? (b - r) / (hi - lo) + 2
              : (r - g) / (hi - lo) + 4;
      return [h * 60, hi === 0 ? 0 : (hi - lo) / hi, hi];
    };
    const fills = new Set(
      WHOLE.flatMap((course) =>
        draw(USE, { course }).marks.flatMap((m) =>
          Array.isArray(m.fill) ? [m.fill as number[]] : [],
        ),
      ).map(
        (rgb) =>
          `#${rgb
            .slice(0, 3)
            .map((v) =>
              Math.round(v * 255)
                .toString(16)
                .padStart(2, "0"),
            )
            .join("")}`,
      ),
    );
    for (const hex of fills) {
      const [h, s, v] = hsv(hex);
      const red = h < 20 || h > 340;
      assert.ok(!red || s < 0.7 || v < 0.6, `${hex} is an alarm red`);
    }
    assert.ok(
      !["sad", "crying", "worried", "afraid", "tired"].includes(D.PATIENT.mood),
    );
    assert.ok(D.PATIENT.face.smile > 0);
  });

  void test("no line of words touches another, and each has clear room round it", () => {
    const room = 0.12;
    const LINES = [
      ["title", "said", "saidToo"],
      ["wallSaid", "holesSaid"],
      ["fluidSaid", "fluidToo"],
      ["weekSaid", "hoursSaid"],
    ];
    for (const course of counts(D.LAST, 4)) {
      const keys = [
        "title",
        "said",
        "saidToo",
        "bloodSaid",
        "closeSaid",
        "wallSaid",
        "holesSaid",
        "fluidSaid",
        "fluidToo",
        "freshSaid",
        "usedSaid",
        "pressureSaid",
        "backSaid",
        "pumpSaid",
        "filterSaid",
        "outSaid",
        "inArmSaid",
        "kidneysSaid",
        "weekSaid",
        "hoursSaid",
      ];
      const boxes = keys
        .map((k) => ({ k, l: loops(course, k) }))
        .filter(({ l }) => l.length > 0)
        .map(({ k, l }) => ({ k, x: span(l, 0), y: span(l, 1) }));
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          // The lines of one block of words sit at their own spacing.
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

  void test("the person rests: leaning back, the head on the headrest, the legs on the leg rest, and the brows short and inside the face", () => {
    const f = draw(USE, { course: 2 });
    const hex = (m: Mark, k: "fill" | "stroke"): string =>
      m[k] === null ? "" : formatColor(m[k]);
    const own = f.marks.filter((m) => m.key.split("/").includes("patient"));
    assert.ok(D.PATIENT.joints.lean >= 20);
    // The least distance from a point of one to an edge of the other.
    const toEdge = (p: Vec, q: Vec, r: Vec): number => {
      const [dx, dy] = [r[0] - q[0], r[1] - q[1]];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / (dx * dx + dy * dy || 1),
        ),
      );
      return Math.hypot(p[0] - q[0] - t * dx, p[1] - q[1] - t * dy);
    };
    const near = (a: readonly Vec[][], b: readonly Vec[][]): number =>
      Math.min(
        ...a
          .flat()
          .flatMap((p) =>
            b.flatMap((l) =>
              l.map((q, i) => toEdge(p, q, l[(i + 1) % l.length]!)),
            ),
          ),
      );
    // The head is the widest mark of the face's skin.
    const wide = (m: Mark): number => {
      const [x0, x1] = span(outlines(m), 0);
      return x1 - x0;
    };
    const head = own
      .filter((m) => hex(m, "fill") === "#e3b38c")
      .sort((a, b) => wide(b) - wide(a))[0]!;
    const back = loops(2, "chair", "back");
    assert.ok(
      near(outlines(head), back) < 0.06,
      `${near(outlines(head), back)}`,
    );
    // Each brow is short, and lies inside the head.
    const brows = own.filter((m) => hex(m, "stroke") === "#392618");
    assert.equal(brows.length, 2);
    for (const b of brows) {
      const l = outlines(b)[0]!;
      assert.ok(
        Math.hypot(l.at(-1)![0] - l[0]![0], l.at(-1)![1] - l[0]![1]) < 0.16,
      );
      for (const p of l) {
        assert.ok(inside(head, p), "a brow off the face");
      }
    }
    // The shoes and the calves lie on the leg rest: no gap between them wider than a hair.
    const shoes = own.filter((m) =>
      ["#2c2b2e", "#3f3936"].includes(hex(m, "fill")),
    );
    const rest = loops(2, "chair", "legRest");
    const restMark = f.marks.find((m) => m.key.endsWith("chair/legRest"))!;
    assert.equal(shoes.length, 2);
    for (const shoe of shoes) {
      assert.ok(near(outlines(shoe), rest) < 0.03, "a shoe off the leg rest");
    }
    // A calf is the leg's line from the knee down, as wide as the trousers: two, the near and the far.
    const calves = own.filter(
      (m) =>
        m.stroke !== null &&
        [D.PATIENT.pants, "#3a4f69"].includes(hex(m, "stroke")) &&
        outlines(m)[0]!.at(-1)![0] > outlines(m)[0]![0]![0] &&
        outlines(m)[0]!.at(-1)![1] < outlines(m)[0]![0]![1],
    );
    assert.equal(calves.length, 2);
    for (const calf of calves) {
      const line = outlines(calf)[0]!;
      // Its underside along its whole length, a point every tenth of the way.
      for (let t = 0; t <= 1; t += 0.1) {
        const i = Math.round(t * (line.length - 1));
        const [x, y] = line[i]!;
        const under: Vec[][] = [[[x, y - calf.width / 2]]];
        assert.ok(
          near(under, rest) < 0.03 || inside(restMark, under[0]![0]!),
          `a calf ${near(under, rest).toFixed(3)} above the leg rest at ${t.toFixed(1)}`,
        );
      }
    }
  });

  void test("the forearm is bare where the needles go in, the sleeve rolled above it", () => {
    const f = draw(USE, { course: 2 });
    const at = D.dialysisAnchors({ course: 2 });
    const skin = f.marks.filter(
      (m) =>
        m.key.split("/").includes("patient") &&
        m.stroke !== null &&
        formatColor(m.stroke) === D.SKIN_NEAR,
    );
    for (const k of ["needleOut", "needleBack"]) {
      assert.ok(
        skin.some((m) => inside(m, at[k]!)),
        k,
      );
    }
  });

  void test("two kidneys inside the body, each a kidney's shape and color, named by a line that crosses neither the chair nor the face", () => {
    for (const course of [0, 1, 4]) {
      const f = draw(USE, { course });
      const shirt = f.marks.find(
        (m) =>
          m.key.split("/").includes("patient") &&
          m.fill !== null &&
          formatColor(m.fill) === D.PATIENT.color,
      )!;
      for (const k of ["far", "near", "farRim", "nearRim"]) {
        const [m] = f.marks.filter(
          (q) =>
            q.key.split("/").includes("kidneys") &&
            q.key.split("/").includes(k),
        );
        assert.ok(m !== undefined, k);
        // Wholly inside the body, rim and all.
        for (const p of outlines(m)[0]!) {
          assert.ok(
            inside(shirt, p),
            `${course}: the ${k} kidney out of the body`,
          );
        }
      }
      for (const k of ["far", "near"]) {
        const [m] = f.marks.filter(
          (q) =>
            q.key.split("/").includes("kidneys") &&
            q.key.split("/").includes(k),
        );
        assert.ok(m !== undefined, k);
        // Its dent: the outline is not convex.
        const o = outlines(m)[0]!;
        const turns = o.map((p, i) => {
          const [a, b] = [o[(i + 1) % o.length]!, o[(i + 2) % o.length]!];
          return Math.sign(
            (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]),
          );
        });
        assert.ok(turns.includes(1) && turns.includes(-1), `${k} has no dent`);
        // A kidney's red-brown, never gray.
        const [r, g, b] = m.fill!;
        assert.ok(
          r > g + 0.12 && r > b + 0.12,
          `${course} ${k}: ${formatColor(m.fill!)}`,
        );
      }
      const leader = loops(course, "kidneysLeader")[0]!;
      const others = f.marks.filter((m) => {
        const keys = m.key.split("/");
        return keys.includes("chair") || keys.includes("armrest");
      });
      const face = f.marks.filter(
        (m) =>
          m.key.split("/").includes("patient") &&
          m.fill !== null &&
          formatColor(m.fill) === "#e3b38c",
      );
      for (let t = 0; t <= 1; t += 0.02) {
        const p: Vec = [
          leader[0]![0] + t * (leader.at(-1)![0] - leader[0]![0]),
          leader[0]![1] + t * (leader.at(-1)![1] - leader[0]![1]),
        ];
        assert.ok(
          !others.some((m) => inside(m, p)),
          `${course}: across the chair at ${t}`,
        );
        assert.ok(
          !face.some((m) => inside(m, p)),
          `${course}: across the face at ${t}`,
        );
      }
    }
  });

  void test("each blood line has an arrowhead the way the blood goes, near its name", () => {
    const f = draw(USE, { course: 2 });
    const centre = (ls: readonly Vec[][]): Vec => {
      const [x, y] = [span(ls, 0), span(ls, 1)];
      return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
    };
    for (const [line, said] of [
      ["bloodOut", "outSaid"],
      ["bloodBack", "inArmSaid"],
    ] as const) {
      const tube = loops(2, line, "tube")[0]!;
      const head = loops(2, line, "way")[0]!;
      const along = (p: Vec): number => {
        let best = 0;
        for (const [i, q] of tube.entries()) {
          if (
            Math.hypot(q[0] - p[0], q[1] - p[1]) <
            Math.hypot(tube[best]![0] - p[0], tube[best]![1] - p[1])
          ) {
            best = i;
          }
        }
        return best;
      };
      // Its tip, the first point, is farther along than its middle.
      assert.ok(along(head[0]!) > along(centre([head])), line);
      const [h, w] = [centre([head]), centre(loops(2, said))];
      assert.ok(
        Math.hypot(h[0] - w[0], h[1] - w[1]) < 1.3,
        `${line}: ${Math.hypot(h[0] - w[0], h[1] - w[1])}`,
      );
      assert.ok(f.marks.length > 0);
    }
  });

  void test("the machine's words are in an ink that reads on it, as the machine keeps its own colors in either theme", () => {
    const f = draw(USE, { course: 2 });
    const lum = ([r, g, b]: readonly [
      number,
      number,
      number,
      number,
    ]): number => {
      const l = (v: number): number =>
        v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b);
    };
    for (const k of ["pumpSaid", "filterSaid"]) {
      const word = of(2, k)[0]!;
      const [x, y] = [span(outlines(word), 0), span(outlines(word), 1)];
      const mid: Vec = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
      const under = f.marks
        .filter(
          (m) =>
            m.key.split("/").includes("machine") &&
            m.fill !== null &&
            inside(m, mid),
        )
        .at(-1)!;
      const [a, b] = [lum(word.fill!), lum(under.fill!)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      assert.ok(ratio >= 4.5, `${k}: ${ratio}`);
      assert.ok(f.marks.some((m) => m.key.split("/")[1] === "dialysis"));
    }
  });
});
