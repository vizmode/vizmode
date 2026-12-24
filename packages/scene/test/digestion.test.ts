/**
 * Where food goes (digestion.ts): the sneeze's child from the front, one
 * bite followed from the fork to the toilet, the part it is in lit, the
 * juices that come in from the side, and what leaves the gut.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  inside,
  issues,
  labelsAstray,
  marksOf,
  outlines,
  refusalsAstray,
} from "./drawn.ts";
import { inside as insideLoop } from "../src/cell-geom.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { markBox } from "../src/mark.ts";
import {
  BILE_DUCT,
  DIGESTION_BOUNDS,
  GALL_AT,
  LAST,
  LIT,
  LIVER_AT,
  NAMED_AT,
  PANCREAS_AT,
  PANCREAS_DUCT,
  PAPILLA,
  PAST_FLAP,
  RAISED,
  SQUEEZE_BEHIND,
  WAY,
  biteAt,
  biteCenter,
  drawDigestion,
  flapAt,
  inkOn,
  nutrientsAt,
  pipeHalfAt,
  pointAt,
  swallowAt,
  throughWallAt,
} from "../src/digestion.ts";

/** How far a point is from the way the food goes. */
function offWay(p: Vec): number {
  let best = Infinity;
  for (let i = 1; i < WAY.length; i++) {
    const [a, b] = [WAY[i - 1]!, WAY[i]!];
    const d: Vec = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) /
          (d[0] * d[0] + d[1] * d[1] || 1),
      ),
    );
    best = Math.min(
      best,
      Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]),
    );
  }
  return best;
}
const TUBES = [
  "foodPipe",
  "stomach",
  "duodenum",
  "smallIntestine",
  "largeIntestine",
  "rectum",
];
const wallOf = (course: number, part: string): string => {
  const [m] = marksOf(draw("Digestion", { course }), part).filter((x) =>
    x.key.endsWith(`${part}/wall`),
  );
  assert.ok(m !== undefined, `${course} ${part}`);
  return JSON.stringify(m.fill ?? m.stroke);
};
/** A mark's paint as its red, green and blue, from 0 to 1. */
const rgbOf = (paint: unknown): number[] => {
  assert.ok(Array.isArray(paint), JSON.stringify(paint));
  return (paint as number[]).slice(0, 3);
};
/** WCAG's contrast between two colors. */
const contrast = (a: readonly number[], b: readonly number[]): number => {
  const lum = (rgb: readonly number[]): number => {
    const [r, g, bl] = rgb.map((v) =>
      v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
/** A point of the drawing's own, where the frame puts it. */
const raised = ([x, y]: Vec): Vec => [x, y + RAISED];
/** Every word the drawing writes. */
const texts = (els: readonly Element[]): string[] =>
  els.flatMap((e) =>
    e.kind === "text" ? [e.text] : e.kind === "group" ? texts(e.children) : [],
  );

void suite(
  "where food goes: one bite from the mouth to the toilet, the part it is in lit, the juices from the side, and what leaves",
  () => {
    void test("draws at every quarter count within its bounds, which fit the frame's height", () => {
      assert.ok(DIGESTION_BOUNDS[3] - DIGESTION_BOUNDS[1] <= 9 - 1.1);
      for (const course of counts(LAST, 4)) {
        const f = draw("Digestion", { course });
        assert.deepEqual(issues(f), [], `${course}`);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= DIGESTION_BOUNDS[0] - 1e-6 &&
              b.x1 <= DIGESTION_BOUNDS[2] + 1e-6 &&
              b.y0 >= DIGESTION_BOUNDS[1] - 1e-6 &&
              b.y1 <= DIGESTION_BOUNDS[3] + 1e-6,
            `${course} ${m.key}`,
          );
        }
      }
    });

    void test("every label ends on what it names, at every count", () => {
      for (const course of counts(LAST)) {
        assert.deepEqual(labelsAstray("Digestion", course), []);
      }
    });

    void test("a count outside its course is refused by name, and a part not drawn yet says when it is", () => {
      assert.deepEqual(refusalsAstray("Digestion", LAST), []);
    });

    void test("the child is the sneeze's: its skin, hair and shirt", () => {
      const f = draw("Digestion", { course: 0 });
      const fillOf = (part: string): string =>
        JSON.stringify(marksOf(f, part)[0]!.fill);
      const side = draw("Sneeze", { course: 0 });
      const sideFill = (part: string): string =>
        JSON.stringify(marksOf(side, part)[0]!.fill);
      assert.equal(fillOf("face"), sideFill("face"));
      assert.equal(fillOf("hair"), sideFill("hair"));
      assert.equal(fillOf("shirt"), sideFill("shirt"));
    });

    void test("the bite is in the part lit at each count, and only that part of the gut is lit", () => {
      for (let k = 2; k <= LAST; k++) {
        const b = biteAt(k);
        const p = raised(pointAt(b.at - b.long / 2));
        const f = draw("Digestion", { course: k });
        const wall = marksOf(f, LIT[k]!).filter((m) =>
          m.key.endsWith(`${LIT[k]}/wall`),
        );
        assert.ok(
          wall.some((m) => inside(m, p)),
          `${k}: the bite isn't in ${LIT[k]}`,
        );
        const lit = wallOf(k, LIT[k]!);
        for (const part of TUBES) {
          if (part === LIT[k] || (k === 6 && part === "rectum")) {
            assert.equal(wallOf(k, part), lit, `${k} ${part}`);
          } else {
            assert.notEqual(wallOf(k, part), lit, `${k} ${part}`);
          }
        }
      }
      // Before it is swallowed, it is on the fork, then in the mouth.
      assert.ok(Math.hypot(...biteCenter(1)) > 0);
      assert.ok(biteCenter(0)[0] > biteCenter(1)[0]);
    });

    void test("the food never goes through the liver, the gallbladder or the pancreas, and their ducts join the duodenum", () => {
      for (let i = 0; i < WAY.length; i += 2) {
        const p = WAY[i]!;
        for (const [name, loop] of [
          ["liver", LIVER_AT],
          ["gallbladder", GALL_AT],
          ["pancreas", PANCREAS_AT],
        ] as const) {
          assert.ok(!insideLoop(loop, p), `${name} ${p.join(",")}`);
        }
      }
      for (const c of counts(LAST, 4).filter((c) => c >= 1)) {
        const p = biteCenter(c);
        for (const loop of [LIVER_AT, GALL_AT, PANCREAS_AT]) {
          assert.ok(!insideLoop(loop, p), `${c}`);
        }
      }
      // Both ducts end where the juices come in, on the duodenum's way.
      assert.deepEqual(BILE_DUCT.at(-1), PAPILLA);
      assert.deepEqual(PANCREAS_DUCT.at(-1), PAPILLA);
      assert.ok(offWay(PAPILLA) < 0.06);
      assert.ok(
        insideLoop(GALL_AT, BILE_DUCT[0]!) || offWay(BILE_DUCT[0]!) > 0.2,
      );
    });

    void test("the food pipe squeezes the bite down: narrow just behind it, wide round it", () => {
      for (const c of counts(LAST, 20).filter((c) => c > 1.7 && c < 2.9)) {
        const y = pointAt(biteAt(c).at)[1];
        assert.ok(pipeHalfAt(c, y + SQUEEZE_BEHIND) < 0.06, `${c}`);
        assert.ok(pipeHalfAt(c, y) > 0.12, `${c}`);
      }
      assert.ok(
        marksOf(draw("Digestion", { course: 2 }), "squeeze").length > 0,
      );
    });

    void test("the flap is down over the windpipe while the mouthful goes by it, and up to breathe before and after", () => {
      for (const c of counts(LAST, 40)) {
        const u = swallowAt(c);
        if (u >= PAST_FLAP[0] && u <= PAST_FLAP[1]) {
          assert.ok(flapAt(c) > 0.95, `${c}`);
        }
      }
      assert.equal(flapAt(1), 0);
      assert.equal(flapAt(3), 0);
      assert.ok(marksOf(draw("Digestion", { course: 2 }), "flap").length > 0);
    });

    void test("what leaves the gut is seen leaving: the good parts into the blood at 5, outside the tube, and the water at 6 in the close-up", () => {
      const f = draw("Digestion", { course: 5 });
      assert.ok(marksOf(f, "nutrients").length > 0);
      const gut = TUBES.flatMap((t) => marksOf(f, t));
      const out = nutrientsAt(5).filter(
        (p) => !gut.some((m) => inside(m, raised(p))),
      );
      assert.ok(out.length >= 4, `${out.length}`);
      const water = marksOf(draw("Digestion", { course: 6 }), "water");
      assert.ok(water.length > 0);
      assert.ok(water.every((m) => m.key.includes("/waterClose/")));
      for (const other of [4, 7]) {
        const f = draw("Digestion", { course: other });
        assert.equal(marksOf(f, "nutrients").length, 0);
        assert.equal(marksOf(f, "water").length, 0);
      }
    });

    void test("nothing of the body is drawn past the child's outline: no organ, vessel or drop crosses the shirt", () => {
      // The child's outline: its shirt, and its shorts, which the way out
      // goes down through.
      const outlineOf = (f: ReturnType<typeof draw>, part: string): Vec[] => {
        const [m] = marksOf(f, part);
        assert.ok(m !== undefined, part);
        return outlines(m)[0]!;
      };
      for (const course of counts(LAST, 4)) {
        const f = draw("Digestion", { course });
        const loops = [outlineOf(f, "shirt"), outlineOf(f, "shorts")];
        const inChild = (q: Vec): boolean =>
          loops.some((l) => insideLoop(l, q));
        const gut = f.marks.filter(
          (m) =>
            m.key.includes("/gut/") ||
            ["nutrients", "soup", "bite"].some((k) =>
              m.key.split("/").includes(k),
            ),
        );
        assert.ok(gut.length > 0);
        for (const m of gut) {
          // The food pipe goes up the neck to the mouth, and the bite is
          // in the mouth and on the fork before it is swallowed.
          // So the way out ends at the bottom, between the legs.
          if (
            ["/foodPipe/", "/bite/", "/rectum/"].some((k) => m.key.includes(k))
          ) {
            continue;
          }
          const half = m.stroke === null ? 0 : m.width / 2;
          for (const o of outlines(m)) {
            for (const p of o) {
              const ring: Vec[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [
                p[0] + half * Math.cos((i * Math.PI) / 4),
                p[1] + half * Math.sin((i * Math.PI) / 4),
              ]);
              assert.ok(
                ring.every(inChild),
                `${course} ${m.key} at ${p.map((v) => v.toFixed(2)).join(" ")}`,
              );
            }
          }
        }
        // The bite inside the child from the stomach until it heads out.
        if (course >= 3 && course <= 6) {
          for (const m of marksOf(f, "bite")) {
            for (const p of outlines(m).flat()) {
              assert.ok(inChild(p), `${course} ${m.key}`);
            }
          }
        }
      }
    });

    void test("the raised arm is one arm: from the shoulder, its elbow out to the side, its hand by the mouth, off the food pipe", () => {
      for (const course of counts(1, 8)) {
        const f = draw("Digestion", { course });
        const upper = marksOf(f, "upperArms");
        const fore = marksOf(f, "arms");
        const ends = (m: (typeof upper)[number]): Vec[] =>
          outlines(m).map((o) => o[0]!);
        // Each forearm starts where its upper arm ends: the elbow.
        const elbows = upper.flatMap((m) => outlines(m).map((o) => o.at(-1)!));
        const starts = fore.flatMap(ends);
        assert.equal(elbows.length, 2);
        for (const e of elbows) {
          assert.ok(
            starts.some((p) => Math.hypot(p[0] - e[0], p[1] - e[1]) < 0.02),
            `${course}`,
          );
        }
        // The fork arm's elbow is outside the body, on its own side.
        const [, right] = elbows.sort((a, b) => a[0] - b[0]);
        const shoulder = outlines(upper[0]!)
          .map((o) => o[0]!)
          .sort((a, b) => a[0] - b[0])
          .at(-1)!;
        assert.ok(right![0] >= shoulder[0] - 1e-6, `${course}`);
        // No part of the arm crosses the food pipe below the jaw.
        const pipe = marksOf(f, "foodPipe");
        for (const m of [...upper, ...fore]) {
          for (const p of outlines(m).flat()) {
            assert.ok(!pipe.some((q) => inside(q, p)), `${course} ${m.key}`);
          }
        }
      }
    });

    void test("a child's head, big for its body, the food pipe from below the jaw, and the fork put away once the bite is in", () => {
      const f = draw("Digestion", { course: 3 });
      const box = (part: string) => {
        const bs = marksOf(f, part).map(markBox);
        return {
          y0: Math.min(...bs.map((b) => b.y0)),
          y1: Math.max(...bs.map((b) => b.y1)),
        };
      };
      const head = box("hairBack");
      const face = box("face");
      const shorts = box("shorts");
      // From the crown to the chin, more than a quarter of the child from
      // the crown to the shorts' hem, where the frame cuts it.
      assert.ok(
        (head.y1 - face.y0) / (head.y1 - shorts.y0) > 0.27,
        `${(head.y1 - face.y0) / (head.y1 - shorts.y0)}`,
      );
      assert.ok(box("foodPipe").y1 < face.y0);
      assert.ok(marksOf(draw("Digestion", { course: 0 }), "fork").length > 0);
      for (const course of [1, 2, 5]) {
        assert.equal(
          marksOf(draw("Digestion", { course }), "fork").length,
          0,
          `${course}`,
        );
      }
    });

    void test("the gut's wall close up at 5 and 6: what leaves goes from inside the gut through the wall into the blood", () => {
      for (const [course, key] of [
        [5, "nutrientsClose"],
        [6, "waterClose"],
      ] as const) {
        assert.ok(marksOf(draw("Digestion", { course }), key).length > 0, key);
        for (const other of [4, 7]) {
          assert.equal(
            marksOf(draw("Digestion", { course: other }), key).length,
            0,
          );
        }
      }
      // Over a count, each piece is inside the gut, then in its wall, then in the blood.
      const ys = counts(1, 40).flatMap((u) =>
        throughWallAt(5 + u * 0.3, 5).map(([, y]) => y - 1.75),
      );
      assert.ok(ys.some((y) => y > 0.6));
      assert.ok(ys.some((y) => y < 0.2 && y > -0.35));
      assert.ok(ys.some((y) => y < -0.55));
    });

    void test("the close-up's words end on what they name: a piece in the blood at its whole count, and read on what is inside", () => {
      for (const [course, key, what] of [
        [5, "nutrientsClose", "pieces"],
        [6, "waterClose", "water"],
      ] as const) {
        const f = draw("Digestion", { course });
        const [leader] = marksOf(f, "whatLeader").filter((m) =>
          m.key.includes(`/${key}/`),
        );
        assert.ok(leader !== undefined, key);
        const end = outlines(leader).flat().at(-1)!;
        assert.ok(
          Math.hypot(end[0] - NAMED_AT[0], end[1] - NAMED_AT[1] - RAISED) <
            1e-6,
        );
        const pieces = marksOf(f, what).filter((m) =>
          m.key.includes(`/${key}/`),
        );
        assert.ok(
          pieces.some((m) => inside(m, end)),
          `${key}: the leader ends on no piece`,
        );
        // Whatever the inside's color, its words have the contrast to read.
        const [ground] = marksOf(f, "inside").filter((m) =>
          m.key.includes(`/${key}/`),
        );
        const [ink] = marksOf(f, "insideSaid");
        assert.ok(ground !== undefined && ink !== undefined);
        const ratio = contrast(rgbOf(ground.fill), rgbOf(ink.fill));
        assert.ok(ratio >= 4.5, `${key}: ${ratio}`);
      }
      assert.equal(inkOn("#5a3a24"), "#ffffff");
    });

    void test("each time's name is closer to its own bar than to the bar above it", () => {
      const f = draw("Digestion", { course: LAST });
      const boxOf = (part: string, end: (key: string) => boolean) => {
        const bs = marksOf(f, part)
          .filter((m) => end(m.key))
          .map(markBox);
        return {
          y0: Math.min(...bs.map((b) => b.y0)),
          y1: Math.max(...bs.map((b) => b.y1)),
        };
      };
      const rows = ["stomachHours", "smallHours", "largeHours"].map((part) => ({
        said: boxOf(part, (k) => k.includes("/said/")),
        bar: boxOf(part, (k) => k.endsWith("/least")),
      }));
      for (let i = 0; i < rows.length; i++) {
        const own = rows[i]!.said.y0 - rows[i]!.bar.y1;
        assert.ok(own >= 0, `${i}: ${own}`);
        if (i > 0) {
          const above = rows[i - 1]!.bar.y0 - rows[i]!.said.y1;
          assert.ok(above > 3 * own, `${i}: ${above} against ${own}`);
        }
      }
    });

    void test("how long each part takes, as cited, the large intestine's the longest", () => {
      const said = texts(drawDigestion({ course: LAST }));
      for (const s of [
        "tummy: 40 minutes to 4 hours",
        "small intestine: 3 to 7 hours",
        "large intestine: 16 to 29 hours",
        "the whole trip: 1 to 1½ days",
      ]) {
        assert.ok(said.includes(s), s);
      }
      const f = draw("Digestion", { course: LAST });
      const width = (part: string): number => {
        const b = marksOf(f, part).filter((m) => m.key.endsWith("most"))[0]!;
        const box = markBox(b);
        return box.x1;
      };
      assert.ok(width("largeHours") > width("smallHours"));
      assert.ok(width("smallHours") > width("stomachHours"));
    });
  },
);
