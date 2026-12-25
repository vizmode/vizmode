/**
 * The Frank-Starling mechanism (frank-starling.ts): how much the ventricle
 * holds is measured here from its outline as drawn, and has to agree with the
 * point on the curve, the bars and the words; the muscle's length and the
 * heads that pull are counted from the drawing too; and beat by beat, no blood
 * is made or lost between the two sides.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { draw, inside, issues, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as S from "../src/frank-starling.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "FrankStarling";
type Shown = Partial<S.StarlingBuild>;
const PARTS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const FILLS = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const CURVE: readonly Shown[] = FILLS.flatMap((fill) =>
  PARTS.map((squeeze) => ({ fill, squeeze })),
);
const BEATS = Array.from({ length: S.BEATS * 20 + 1 }, (_, i) => i / 20);
const ALL: readonly Shown[] = [
  ...CURVE,
  ...PARTS.map((squeeze): Shown => ({ shows: "fills", squeeze })),
  ...PARTS.map((squeeze): Shown => ({ shows: "fiber", squeeze })),
  ...BEATS.map((beats): Shown => ({ shows: "sides", beats })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): S.StarlingBuild => ({
  shows: "curve",
  fill: 1,
  squeeze: 1,
  beats: S.BEATS,
  ...p,
});
const els = (p: Shown): Element[] => S.drawStarling(build(p));
const has = (p: Shown, part: string): boolean => drawnKeys(els(p)).has(part);
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const points = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).flat();
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const center = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const lines = (all: readonly Element[], under = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = `${under}/${e.key ?? ""}`;
    return e.kind === "text"
      ? [[key, e.text]]
      : e.kind === "group"
        ? lines(e.children, key)
        : [];
  });
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" | ");
const near = (a: number, b: number, by: number, why: string): void =>
  assert.ok(
    Math.abs(a - b) <= by,
    `${why}: ${a.toFixed(2)}, not ${b.toFixed(2)}`,
  );

/** How much an outline holds, as its area squared over its length. */
function holds(loop: readonly Vec[]): number {
  let twice = 0;
  for (const [i, p] of loop.entries()) {
    const q = loop[(i + 1) % loop.length]!;
    twice += p[0] * q[1] - q[0] * p[1];
  }
  const [lo, hi] = span(loop, 1);
  return (twice / 2) ** 2 / (hi - lo);
}
const ventricle = (p: Shown, heart: string): Vec[] => {
  const [loop, ...rest] = shapes(p, heart, "leftVentricle");
  assert.ok(loop !== undefined && rest.length === 0);
  return loop;
};
/** Milliliters in the ventricle drawn: filled as usual it is 120. */
const UNIT = 120 / holds(ventricle({ squeeze: 0 }, "heart"));
const drawnVolume = (p: Shown, heart = "heart", k = 0.68): number =>
  holds(ventricle(p, heart)) * UNIT * (0.68 / k) ** 3;

void suite("the more the heart fills", () => {
  void test("what the ventricle drawn holds, what it sends out and the point on the curve agree", () => {
    // The chart's scale, from two places on it.
    const [low, high] = [S.onChart(80, 0), S.onChart(160, 100)];
    const per = [(high[0] - low[0]) / 80, (high[1] - low[1]) / 100] as const;
    for (const fill of FILLS) {
      const full = drawnVolume({ fill, squeeze: 0 });
      near(full, S.volumeAt(fill), 1, `filled ${fill}`);
      for (const squeeze of PARTS) {
        const p = { fill, squeeze };
        const [x, y] = center(points(p, "point"));
        near(80 + (x - low[0]) / per[0], full, 1, `${said(p)}, across`);
        near(
          (y - low[1]) / per[1],
          full - drawnVolume(p),
          1.5,
          `${said(p)}, up`,
        );
      }
      const at = S.onChart(full, full - drawnVolume({ fill, squeeze: 1 }));
      const curve = points({ fill }, "curve");
      assert.ok(
        Math.min(...curve.map((c) => Math.hypot(c[0] - at[0], c[1] - at[1]))) <
          0.12,
        `${fill}: squeezed, it is on the curve`,
      );
      assert.match(
        written({ fill }),
        new RegExp(
          `Filled with ${Math.round(S.volumeAt(fill))} mL, it sends out ${Math.round(S.sentAt(S.volumeAt(fill)))} mL`,
        ),
      );
    }
  });

  void test("fuller, it always sends out more, and never all it holds", () => {
    let [last, step] = [0, Infinity];
    for (let v = 80; v <= 160; v += 5) {
      const sent = S.sentAt(v);
      assert.ok(sent > last && sent < v, `${v}`);
      if (last > 0) {
        assert.ok(sent - last < step + 1e-9, `${v}: it levels off`);
        step = sent - last;
      }
      last = sent;
    }
  });

  void test("it is the library's own beating heart, filled and squeezed", () => {
    // As its lower chambers are full, brought from its scale and place to these.
    const own = draw("BeatingHeart", { course: 1 }).marks.find((m) =>
      m.key.split("/").includes("leftVentricle"),
    )!;
    const [loop = []] = outlines(own);
    const mine = ventricle({ squeeze: 0 }, "heart");
    assert.ok(loop.length > 20);
    assert.equal(mine.length, loop.length);
    for (const [i, [x, y]] of loop.entries()) {
      near(mine[i]![0], ((x + 1.24) / 0.8) * 0.68 - 4.35, 1e-3, `x ${i}`);
      near(mine[i]![1], (y / 0.8) * 0.68 - 0.3, 1e-3, `y ${i}`);
    }
    // The inside never comes through the muscle around it.
    for (const p of [
      { fill: 2, squeeze: 0 },
      { fill: 0, squeeze: 1 },
    ]) {
      const [muscle] = of(p, "heart", "muscle");
      for (const at of ventricle(p, "heart").filter(([, y]) => y < -0.9)) {
        assert.ok(inside(muscle!, at), `${said(p)}: ${at.join(", ")}`);
      }
    }
  });

  void test("side by side, each heart, its bar and its words say the same", () => {
    const sizes = [];
    for (const [i, key] of ["less", "usual", "more"].entries()) {
      const wide = (p: Shown, part: string): number => {
        const ps = points(p, "amounts", `${key}${part}`);
        return ps.length === 0 ? 0 : span(ps, 0)[1] - span(ps, 0)[0];
      };
      for (const squeeze of PARTS) {
        const p: Shown = { shows: "fills", squeeze };
        const full = drawnVolume(
          { shows: "fills", squeeze: 0 },
          `${key}Heart`,
          0.48,
        );
        const now = drawnVolume(p, `${key}Heart`, 0.48);
        near(full, S.volumeAt(i), 1, `${key} full`);
        const [out, stays] = [wide(p, "Out"), wide(p, "Stays")];
        near(
          (out / (out + stays)) * full,
          full - now,
          1.5,
          `${key} at ${squeeze}`,
        );
      }
      sizes.push(
        (wide({ shows: "fills" }, "Out") + wide({ shows: "fills" }, "Stays")) /
          S.volumeAt(i),
      );
      assert.match(
        written({ shows: "fills" }),
        new RegExp(
          `filled with ${S.volumeAt(i)} mL \\| sends out ${S.sentAt(S.volumeAt(i))} mL`,
        ),
      );
    }
    near(sizes[0]!, sizes[2]!, 1e-3, "one scale for every bar");
  });

  void test("up close, the fuller the longer, the calcium the same, and a head pulls for each 5 mL sent out", () => {
    const p: Shown = { shows: "fiber" };
    const seen = ["less", "usual", "more"].map((key, i) => {
      const unit = `${key}Unit`;
      const ends = span(points(p, unit, "zDiscs"), 0);
      const thick = span(points(p, unit, "rods"), 0);
      const pull = shapes(p, unit, "holding").length;
      assert.equal(pull, S.sentAt(S.volumeAt(i)) / S.PER_HEAD, key);
      assert.match(
        written(p),
        new RegExp(`${pull} heads pull \\| sends out ${pull * S.PER_HEAD} mL`),
      );
      return {
        long: ends[1] - ends[0],
        thick: thick[1] - thick[0],
        calcium: shapes(p, unit, "calcium").length,
        pull,
      };
    });
    assert.ok(seen[0]!.long < seen[1]!.long && seen[1]!.long < seen[2]!.long);
    assert.ok(seen[0]!.calcium > 10);
    for (const [i, s] of seen.entries()) {
      assert.equal(s.calcium, seen[0]!.calcium);
      near(s.thick, seen[0]!.thick, 1e-3, "a filament keeps its length");
      // Every ion comes to rest on a thin filament, and none past its end.
      const unit = `${["less", "usual", "more"][i]!}Unit`;
      const beads = shapes(p, unit, "actin").map(center);
      const ions = shapes(p, unit, "calcium").map(center);
      for (const [j, a] of ions.entries()) {
        for (const b of ions.slice(j + 1)) {
          assert.ok(
            Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.12,
            `${unit}: two calcium ions look like one`,
          );
        }
      }
      for (const at of ions) {
        assert.ok(
          beads.some((b) => Math.hypot(b[0] - at[0], b[1] - at[1]) < 0.22),
          `${unit}: calcium at ${at.map((n) => n.toFixed(2)).join(", ")}`,
        );
      }
      // The way round the middle of the wall, as its volume's cube root.
      const long = S.longAt(S.volumeAt(i));
      near(
        (long / S.USUAL_LONG) ** 3,
        (S.volumeAt(i) + 40) / 160,
        1e-3,
        `${i}`,
      );
      assert.ok(long > 1.8 && long < 2.4, `${long} micrometers`);
    }
    // None pulls until the calcium has come.
    for (const squeeze of PARTS.filter((q) => q <= 0.5)) {
      assert.equal(shapes({ shows: "fiber", squeeze }, "holding").length, 0);
    }
    assert.match(written(p), /Settled: .*\| Still debated: /);
  });

  void test("beat by beat the left keeps what it didn't send and gets what the right did, until they match", () => {
    let full = S.volumeAt(1);
    const p: Shown = { shows: "sides" };
    const tall = (part: string): number[] =>
      shapes(p, part)
        .toSorted((a, b) => span(a, 0)[0] - span(b, 0)[0])
        .map((b) => span(b, 1)[1] - span(b, 1)[0]);
    const [right, left] = [tall("rightSends"), tall("leftSends")];
    assert.equal(right.length, S.BEATS);
    assert.equal(left.length, S.BEATS);
    const per = right[0]! / S.RIGHT[0];
    for (const [i, r] of S.RIGHT.entries()) {
      near(S.LEFT_FULL[i]!, full, 1e-9, `beat ${i}`);
      near(right[i]!, r * per, 1e-3, `right ${i}`);
      near(left[i]!, S.sentAt(full) * per, 1e-3, `left ${i}`);
      // The heart drawn is that full as the beat begins, and has sent that much by the middle of it.
      const begins = drawnVolume({ shows: "sides", beats: i }, "heart", 0.5);
      const sent =
        begins - drawnVolume({ shows: "sides", beats: i + 0.5 }, "heart", 0.5);
      near(begins, full, 1, `beat ${i} begins`);
      near(sent, S.sentAt(full), 1.5, `beat ${i} sends`);
      full = full - S.sentAt(full) + r;
    }
    near(left[1]!, left[0]!, 1e-3, "it has not come round yet");
    for (let i = 2; i < S.BEATS; i++) {
      assert.ok(left[i]! > left[i - 1]!, `beat ${i}`);
    }
    assert.ok(S.RIGHT.at(-1)! - S.sentAt(S.LEFT_FULL.at(-1)!) < 0.5);
    const now = lines(els(p));
    for (const side of ["right", "left"]) {
      assert.equal(
        now.find(([k]) => k.endsWith(`/${side}${S.BEATS - 1}`))![1],
        "80",
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      const [x0, y0, x1, y1] = S.STARLING_BOUNDS;
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, [x, y]] of Object.entries(
        S.starlingAnchors(build(p)),
      )) {
        const ps = points(p, part);
        const near = Math.min(...ps.map((q) => Math.hypot(q[0] - x, q[1] - y)));
        const on = of(p, part).some((m) => inside(m, [x, y]));
        assert.ok(on || near < 0.12, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another, and no line from a part to its word crosses one", () => {
    let looked = 0;
    for (const p of ALL) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = points(p, ...key.split("/").filter((k) => k !== ""));
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const clear = (a: (typeof boxes)[0], b: (typeof boxes)[0]): boolean =>
        a.x[1] < b.x[0] ||
        b.x[1] < a.x[0] ||
        a.y[1] < b.y[0] ||
        b.y[1] < a.y[0];
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(clear(a, b), `${said(p)}: ${a.key} touches ${b.key}`);
        }
      }
      for (const lead of drawnKeys(els(p))) {
        if (!lead.endsWith("Line")) {
          continue;
        }
        const line = points(p, lead);
        const [a, b] = [line[0]!, line.at(-1)!];
        for (let i = 0; i <= 100; i++) {
          const x = a[0] + ((b[0] - a[0]) * i) / 100;
          const y = a[1] + ((b[1] - a[1]) * i) / 100;
          for (const w of boxes) {
            assert.ok(
              x < w.x[0] || x > w.x[1] || y < w.y[0] || y > w.y[1],
              `${said(p)}: ${lead} crosses ${w.key}`,
            );
          }
        }
        looked += 1;
      }
    }
    assert.ok(looked > 90, `${looked}`);
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [key, last] of [
      ["fill", S.FILL_LAST],
      ["squeeze", 1],
      ["beats", S.BEATS],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [key]: n }));
        assert.match(why, new RegExp(`prop "${key}"`));
        assert.match(why, new RegExp(`to ${last}.*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = S.FrankStarling.props.parse(p);
      const absent = S.FrankStarling.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!has(p, part), `${said(p)} ${part}`);
        const shows = S.STARLING_VIEWS.find((v) => why.includes(`"${v}"`))!;
        assert.ok(has({ shows }, part), `${part} ${why}`);
      }
    }
  });

  void test("every view with numbers of its own says they are an example, and none gives advice", () => {
    for (const shows of ["curve", "fills", "sides"] as const) {
      assert.match(written({ shows }), /The numbers are an example/);
    }
    for (const p of ALL) {
      assert.doesNotMatch(written(p), /fail|disease|doctor|risk|should|must/i);
    }
  });
});
