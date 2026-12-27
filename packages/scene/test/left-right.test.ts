/**
 * Why the heart is on the left (left-right.ts): each organ lies on the
 * side the words give it, in the outlines and in the picture; a cilium
 * that leans carries more one way, worked out and not drawn by eye; the
 * tube bends between ends that stay put; the shares add up; and what is
 * said beside a picture is what the picture shows.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as L from "../src/left-right.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "LeftRight";
type Shown = Partial<L.SideBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => L.LAST[p.shows ?? "body"];
const steps = (shows: L.SideView, each: number): Shown[] =>
  along(0, L.LAST[shows], L.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = L.SIDE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = L.SIDE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): L.SideBuild => ({
  shows: "body",
  step: last(p),
  turns: 0,
  ...p,
});
const els = (p: Shown): Element[] => L.drawLeftRight(build(p));
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, p).marks;
  drawn.set(name(p), had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const middles = (p: Shown, ...within: readonly string[]): Vec[] =>
  shapes(p, ...within).map(middle);
const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How near two outlines come, or none where their boxes are well apart. */
const closest = (a: readonly Vec[], b: readonly Vec[]): number => {
  const gap = ([0, 1] as const).map((d) => {
    const [p, q] = [span(a, d), span(b, d)];
    return Math.max(p[0] - q[1], q[0] - p[1], 0);
  });
  return Math.hypot(...gap) > 0.3
    ? Infinity
    : Math.min(...a.map((q) => Math.min(...b.map((v) => apart(q, v)))));
};
const texts = (all: readonly Element[], at = ""): [string, string][] =>
  all.flatMap((e): [string, string][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    if (e.kind === "group") {
      return texts(e.children, key);
    }
    return e.kind === "text" ? [[key, String(e.text)]] : [];
  });
const written = (p: Shown, part = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(part))
    .map(([, s]) => s)
    .join(" ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

/** The share of an outline's area on the body's own left. */
const leftShare = (line: readonly (readonly [number, number])[]): number => {
  const area = (all: readonly (readonly [number, number])[]): number =>
    Math.abs(
      all.reduce((sum, [x, y], i) => {
        const [u, v] = all[(i + 1) % all.length]!;
        return sum + x * v - u * y;
      }, 0),
    ) / 2;
  const kept = line.flatMap(([x, y], i): [number, number][] => {
    const [u, v] = line[(i + 1) % line.length]!;
    const cut: [number, number][] =
      x >= 0 === u >= 0 ? [] : [[0, y + ((v - y) * -x) / (u - x)]];
    return x >= 0 ? [[x, y], ...cut] : cut;
  });
  return area(kept) / area(line);
};

void suite("why the heart is on the left", { concurrency: false }, () => {
  void test("each organ lies on the side that the words give it", () => {
    const share = (k: L.Organ): number => leftShare(L.ORGANS[k]);
    // "about two thirds of it lies left of the middle"
    assert.ok(share("heart") > 0.62 && share("heart") < 0.71);
    assert.ok(share("liver") < 0.4);
    assert.ok(share("stomach") > 0.85);
    for (const k of ["spleen", "leftTop", "leftLow"] as const) {
      assert.equal(share(k), 1, k);
    }
    for (const k of ["rightTop", "rightMiddle", "rightLow", "up"] as const) {
      assert.equal(share(k), 0, k);
    }
    assert.ok(share("down") > 0.98);
    // Their left is on the right of the picture, in every view.
    const at = (key: string): number =>
      middle(shapes({}, "person", "skin")[0]!)[0] -
      middle(shapes({}, key)[0]!)[0];
    assert.ok(at("heart") < 0 && at("spleen") < 0 && at("liver") > 0);
    for (const p of STATES) {
      for (const [l] of texts(els(p)).filter(([, s]) => s === "their left")) {
        const r = l.replace("theirLeft", "theirRight");
        const x = (k: string): number =>
          middle(shapes(p, ...k.split("/").filter((s) => s !== "")).flat())[0];
        assert.ok(x(l) > x(r), name(p));
      }
    }
  });

  void test("the outside is the same on both sides, and the inside is turned over whole", () => {
    const skin = shapes({ step: 0 }, "person", "skin")[0]!;
    const m = middle(skin)[0];
    for (const [x, y] of skin) {
      assert.ok(closest([[2 * m - x, y]], skin) < 0.02);
    }
    const line = (who: string, organ: string): Vec[] =>
      shapes({ shows: "chance" }, who, organ)[0]!;
    const from = (who: string, organ: string): number =>
      middle(line(who, organ))[0] - middle(line(who, "skin"))[0];
    for (const organ of ["heart", "liver", "stomach", "spleen", "up"]) {
      const usual = from("usual", organ);
      assert.ok(near(from("mirrored", organ), -usual, 1e-3), organ);
      assert.ok(
        near(from("mixed", organ), organ === "heart" ? usual : -usual, 1e-3),
        organ,
      );
    }
  });

  void test("upright it carries as much back as forth, and leaning it carries more to the left", () => {
    const flat = L.pushOf(0);
    assert.ok(near(flat.left, flat.right, 1e-9));
    const lean = L.pushOf();
    assert.ok(lean.left > lean.right * 2);
    // What is left over goes by the sine of the lean and the square of the
    // sine of the swing, as the whole sum of height times push gives it.
    const rad = (d: number): number => (d * Math.PI) / 180;
    assert.ok(
      near(
        lean.left - lean.right,
        Math.PI * Math.sin(rad(L.SWING)) ** 2 * Math.sin(rad(L.LEAN)),
        1e-4,
      ),
    );
    assert.equal(Math.round(L.LEAN), 27);
    // It turns clockwise as seen from its tip, the head up: at its highest it
    // is toward the head and on its way left.
    const [high, low] = [L.tipAt(0.25), L.tipAt(0.75)];
    for (const t of along(0, 1, 40)) {
      assert.ok(L.tipAt(t).high <= high.high + 1e-9);
      assert.ok(L.tipAt(t).high >= low.high - 1e-9 && low.high > 0.2);
    }
    assert.ok(high.tail < low.tail);
    assert.ok(L.tipAt(0.26).left > L.tipAt(0.24).left);
    assert.ok(L.tipAt(0.76).left < L.tipAt(0.74).left);
  });

  void test("the bars and the arrows are as long as what is carried", () => {
    const wide = (p: Shown, ...key: string[]): number => {
      const [a, b] = span(shapes(p, ...key).flat(), 0);
      return b - a;
    };
    for (const step of [1, 2]) {
      const p: Shown = { shows: "cilium", step };
      const { left, right } = L.pushOf();
      const one = wide(p, "barLeft") / left;
      assert.ok(near(wide(p, "barBack"), right * one, 0.01));
      assert.ok(near(wide(p, "barMore"), (left - right) * one, 0.01));
      assert.ok(wide(p, "strokeLeft") > wide(p, "strokeBack") * 1.8);
      const up = (k: string): number => middle(shapes(p, k).flat())[1];
      assert.ok(up("strokeLeft") > up("strokeBack") + 1);
    }
    const p: Shown = { shows: "cilium", step: 0 };
    assert.ok(near(wide(p, "barLeft"), wide(p, "barBack"), 1e-3));
    assert.ok(wide(p, "barMore") < 0.03);
  });

  void test("a whole turn brings each cilium back, and all stay in the pit", () => {
    for (const shows of ["pit", "cilium", "others"] as const) {
      const hairs = (turns: number): Vec[] =>
        shapes(
          { shows, turns },
          shows === "cilium" ? "cilium" : "hairs",
        ).flat();
      const [a, b] = [hairs(0), hairs(3)];
      a.forEach((q, i) => assert.ok(apart(q, b[i]!) < 1e-3, shows));
      assert.ok(
        hairs(0.4).some((q, i) => apart(q, a[i]!) > 0.05),
        shows,
      );
    }
    for (const p of [
      ...steps("pit", 4),
      { shows: "pit", turns: 1.3 } as const,
    ]) {
      const floor = shapes(p, "pit", "floor")[0]!;
      for (const q of [
        ...shapes(p, "turning").flat(),
        ...shapes(p, "flow").flat(),
      ]) {
        assert.ok(insidePolygon(floor, q), name(p));
      }
    }
    // Only the still cilia on their left answer.
    const mid = middle(shapes({ shows: "pit" }, "pit", "floor")[0]!)[0];
    const lit = middles({ shows: "pit" }, "calcium");
    assert.ok(lit.length >= 5 && lit.every(([x]) => x > mid + 1));
    assert.equal(middles({ shows: "pit", step: 1 }, "calcium").length, 0);
    const flank = shapes({ shows: "pit" }, "signal", "flank").flat();
    const spine = middle(shapes({ shows: "pit" }, "disc")[0]!)[0];
    assert.ok(flank.every(([x]) => x > spine + 0.1));
  });

  void test("the heart's tube grows between ends that stay put, and bends to their right", () => {
    const [first, ...rest] = along(0, 2, 20).map((t) => L.tubeAt(t).mid);
    const long = (line: readonly Vec[]): number =>
      line.slice(1).reduce((sum, q, i) => sum + apart(q, line[i]!), 0);
    let was = long(first!);
    for (const line of rest) {
      assert.ok(apart(line[0]!, first![0]!) < 1e-9);
      assert.ok(apart(line.at(-1)!, first!.at(-1)!) < 1e-9);
      assert.ok(long(line) > was);
      was = long(line);
    }
    const x0 = first![0]![0];
    const bend = L.tubeAt(1).mid.map(([x]) => x - x0);
    assert.ok(Math.min(...bend) < -1 && Math.max(...bend) < 0.4);
    // Looped, the right ventricle is on their right and the left on their left.
    const p: Shown = { shows: "tube", step: 2 };
    assert.ok(middle(shapes(p, "tube", "right")[0]!)[0] < x0 - 0.4);
    assert.ok(middle(shapes(p, "tube", "left")[0]!)[0] > x0 + 0.4);
    const g: Shown = { shows: "tube" };
    const all = shapes(g, "grownHeart", "ventricles")[0]!;
    const point = all.reduce((a, q) => (q[1] - q[0] < a[1] - a[0] ? q : a));
    assert.ok(point[0] > x0 + 0.8);
  });

  void test("the shares add up, and each bar is as long as its number", () => {
    for (const all of Object.values(L.ORDERS)) {
      assert.equal(
        all.reduce((a, b) => a + b, 0),
        100,
      );
    }
    const p: Shown = { shows: "chance" };
    for (const [key, all] of [
      ["pcd", L.ORDERS.people],
      ["mice", L.ORDERS.mice],
      ["fares", L.DEFECTS.map((d) => d.from)],
    ] as const) {
      const tracks = shapes(p, key, "track");
      const bars = shapes(p, key, "bars");
      all.forEach((n, i) => {
        const [a, b] = [span(tracks[i]!, 0), span(bars[i]!, 0)];
        assert.ok(near(b[0], a[0], 1e-3), key);
        assert.ok(near((b[1] - b[0]) / (a[1] - a[0]), n / 100, 1e-3), key);
      });
    }
    for (const { from, to, says } of L.DEFECTS) {
      assert.ok(says.includes(String(from)) && says.includes(String(to)));
    }
  });

  void test("a chick's cells move to the left around the node, and touch nothing", () => {
    for (const t of along(1, 2, 8)) {
      const at = L.MOVERS.map((q) => L.moverAt(q, t));
      at.forEach((q, i) => {
        assert.ok(q[0] >= L.MOVERS[i]![0]);
        assert.ok(Math.hypot(q[0] / 0.6, q[1] / 0.5) > 1, `${t}: ${i}`);
        for (const o of at.slice(i + 1)) {
          assert.ok(apart(q, o) > 0.24);
        }
      });
    }
    assert.ok(L.moverAt([0, 1], 2)[0] > 0.3);
  });

  void test("at the last step of \"others\" both cards have Nodal, on their left alone, and nothing else is in a chick's cells' color", () => {
    const p: Shown = { shows: "others" };
    const fills = (q: Shown, k: string): string[] =>
      of(q, k).flatMap((m) => (m.fill === null ? [] : [formatColor(m.fill)]));
    const green = new Set(fills({ shows: "pit" }, "flank"));
    assert.equal(green.size, 1);
    assert.deepEqual(new Set(fills(p, "stripe")), green);
    for (const [card, node] of [
      ["byFlow", "floor"],
      ["byCells", "knot"],
    ] as const) {
      const [, right] = span(shapes(p, card, node).flat(), 0);
      const stripe = shapes(p, card, "stripe").flat();
      assert.ok(span(stripe, 0)[0] > right + 0.1, card);
      const words = texts(els(p)).filter(([, s]) => s === "Nodal");
      assert.equal(words.length, 2);
      const name = shapes(p, card, "nodal", "nodalName0").flat();
      assert.ok(name.length > 0 && span(name, 0)[0] > span(stripe, 0)[1]);
      // It comes with the step, and not before.
      assert.equal(shapes({ ...p, step: 1 }, card, "nodal").length, 0);
    }
    const cells = shapes(p, "byCells", "cells").flat();
    assert.ok(
      span(cells, 0)[1] < span(shapes(p, "byCells", "stripe").flat(), 0)[0],
    );
    // The cells' color means nothing else, here or in another view.
    const [own] = fills(p, "cells");
    for (const q of STATES) {
      for (const m of marks(q)) {
        if (!m.key.endsWith("/cells")) {
          for (const c of [m.fill, m.stroke]) {
            assert.ok(
              c === null || formatColor(c) !== own,
              `${name(q)} ${m.key}`,
            );
          }
        }
      }
    }
    assert.ok(!green.has(own!));
  });

  void test("it says what was seen in mice, hedges where its sources do, and advises nothing", () => {
    const pit = written({ shows: "pit", step: 2 });
    assert.match(pit, /Seen in mice\. In people it is inferred/);
    assert.match(pit, /is debated/);
    assert.match(written({ shows: "chance", step: 2 }), /may only tip/);
    assert.match(written({ shows: "others", step: 1 }), /isn't known/);
    assert.match(written({ shows: "tube" }), /Seen in mice/);
    const all = STATES.map((p) => written(p)).join(" ");
    assert.doesNotMatch(
      all,
      /you should|your doctor|normal|abnormal|suffer|ask a|treat/i,
    );
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of L.SIDE_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, L.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = L.SIDE_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(L.sideAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = closest([at], shapes(p, part).flat());
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or what it is beside, at any whole step", () => {
    const LOOSE = [
      "heart",
      "leftTop",
      "rightTop",
      "liver",
      "stomach",
      "spleen",
      "up",
      "down",
      "disc",
      "crown",
      "flank",
      "middle",
      "round",
      "push",
      "axis",
      "hair",
      "upright",
      "zoom",
      "line",
      "atria",
      "left",
      "right",
      "out",
      "in",
      "ventriclesRim",
      "rightAtriumRim",
      "furrow",
      "track",
      "barLeft",
      "barBack",
      "barMore",
      "cells",
      "way",
      "floor",
      "streak",
      "skin",
      "stripe",
    ];
    /** Words that belong on what they lie over. */
    const ON: readonly (readonly [string, string])[] = [
      ["lefty", "disc"],
      ["rightName", "ventriclesRim"],
      // The middle's line is behind the heart there.
      ["grownNames/rightName", "line"],
    ];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = LOOSE.flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, points: s })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          // Two labels side by side are read as one if they are close.
          assert.ok(
            a.x[1] + 0.13 < b.x[0] ||
              b.x[1] + 0.13 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A slanted or curved line has room within its own box.
          assert.ok(
            !over ||
              ON.some(([w, k]) => k === key && a.key.includes(w)) ||
              (!points.some(
                (q) =>
                  q[0] > a.x[0] &&
                  q[0] < a.x[1] &&
                  q[1] > a.y[0] &&
                  q[1] < a.y[1],
              ) &&
                !insidePolygon(points, [
                  (a.x[0] + a.x[1]) / 2,
                  (a.y[0] + a.y[1]) / 2,
                ])),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of L.SIDE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = L.LeftRight.absent!(
        L.LeftRight.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(body|pit|cilium|tube|chance|others)"/.exec(
          how,
        )![1] as L.SideView;
        const n = /(?:at|from|up to) step (\d)/.exec(how)?.[1];
        assert.ok(
          drawnKeys(
            els({ shows, ...(n === undefined ? {} : { step: Number(n) }) }),
          ).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
