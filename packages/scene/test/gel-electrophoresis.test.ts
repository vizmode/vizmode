/**
 * Gel electrophoresis (src/gel-electrophoresis.ts): the pieces in the
 * mesh are chains that never break, the same every time, and each band is
 * where they are; every other band is where a piece of its size was
 * measured; the size read off the curve is the one that is written; the
 * cut ring's pieces add up; the repeats compared are the standard's; and
 * what a match doesn't mean is said.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as G from "../src/gel-electrophoresis.ts";
import type { Vec } from "../src/geometry.ts";
import * as libm from "../src/libm.ts";
import type { Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "GelElectrophoresis";
type At = readonly [G.GelView, number];
const every = (per: number): At[] =>
  G.GEL_VIEWS.flatMap((shows) =>
    counts(G.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const EIGHTHS = every(8);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] => G.drawGel({ shows, step });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const p of ls.flat()) {
    low = Math.min(low, p[d]);
    high = Math.max(high, p[d]);
  }
  return [low, high];
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );
interface Box {
  readonly k: string;
  readonly x: [number, number];
  readonly y: [number, number];
}
const boxes = (at: At): Box[] =>
  textKeys(elsAt(at)).flatMap((k) => {
    const l = frameAt(at)
      .marks.filter((m) => m.opacity > 0.05 && `/${m.key}/`.includes(`${k}/`))
      .flatMap(outlines);
    return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
  });

const LENGTHS = ["short", "middle", "long"] as const;
/** How many holes down each length ends, on average. */
const ENDS = [430, 215, 146];
/** How far down a gel its bands of a group are, as drawn, highest first. */
const heights = (at: At, ...within: readonly string[]): number[] =>
  of(at, ...within, "band")
    .map((m) => middle(outlines(m)[0]!)[1])
    .toSorted((a, b) => b - a);

void suite("gel electrophoresis", () => {
  void test("draws with no issues and every part it says is there, at every eighth of a step", () => {
    for (const at of EIGHTHS) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
    }
    const c = STANDARD_COMPONENTS.get(USE)!;
    const drawn = new Map<string, Set<string>>();
    for (const at of STEPS) {
      const set = drawn.get(at[0]) ?? new Set<string>();
      frameAt(at).marks.forEach((m) =>
        m.key.split("/").forEach((k) => set.add(k)),
      );
      drawn.set(at[0], set);
    }
    for (const [shows, step] of STEPS) {
      const p = c.props.parse({ shows, step });
      for (const [part, why] of Object.entries(c.absent!(p, {} as never))) {
        const view = /"shows": "(\w+)"/.exec(why)![1]!;
        assert.ok(drawn.get(view)!.has(part), `${part}: ${why}`);
      }
      const here = new Set(
        frameAt([shows, step]).marks.flatMap((m) => m.key.split("/")),
      );
      for (const part of Object.keys(c.anchors!(p, {} as never))) {
        assert.ok(here.has(part), `${shows} ${step}: ${part}`);
      }
    }
  });

  void test("a piece is a chain that never breaks, goes hole by hole and is the same every time", () => {
    const all = G.pieces();
    assert.equal(all.length, 3 * G.PIECES);
    assert.equal(G.pieces(), all);
    for (const p of all) {
      const n = G.LINKS[p.length];
      for (const chain of p.at) {
        assert.equal(chain.length, n);
        for (const [k, [x, y]] of chain.entries()) {
          assert.ok(Number.isInteger(x) && Number.isInteger(y) && y >= 0);
          // Holes are on every other place, with the strands between them.
          assert.equal(Math.abs(x + y) % 2, 0);
          if (k > 0) {
            const [a, b] = chain[k - 1]!;
            const [dx, dy] = [Math.abs(x - a), Math.abs(y - b)];
            assert.ok((dx === 0 && dy === 0) || (dx === 1 && dy === 1));
          }
        }
      }
      // All start at the well.
      assert.ok(p.at[0]!.every(([, y]) => y <= 1));
    }
    // Known by a few of its places, so that a change to it is seen.
    const ends = all.map((p) => G.downOf(p, p.at.length - 1));
    assert.deepEqual(
      LENGTHS.map((l) => Math.round(G.meanDown(l, G.momentOf(2)))),
      ENDS,
    );
    // The shorter, the farther: no piece of one length is among another's.
    const of3 = LENGTHS.map((_, i) =>
      ends.slice(i * G.PIECES, (i + 1) * G.PIECES),
    );
    assert.ok(Math.min(...of3[0]!) > Math.max(...of3[1]!));
    assert.ok(Math.min(...of3[1]!) > Math.max(...of3[2]!));
  });

  void test("each line of a band is one piece, where the piece is", () => {
    for (const step of counts(2, 8)) {
      const at: At = ["run", step];
      const moment = G.momentOf(step);
      for (const l of LENGTHS) {
        const lines = of(at, `${l}Band`);
        const mine = G.pieces().filter((p) => p.length === l);
        assert.equal(lines.length, mine.length);
        for (const [i, p] of mine.entries()) {
          const [, y] = middle(outlines(lines[i]!)[0]!);
          assert.ok(
            near(y, G.laneY(G.downOf(p, moment)), 1e-6),
            `${step} ${l}`,
          );
        }
      }
      // The close look shows every piece that is wholly within it.
      if (step <= 1) {
        assert.equal(of(at, "longPieces").length, G.PIECES);
      }
    }
    for (const l of LENGTHS) {
      const said = wordsAt(["run", 2]).get(`${l}Far`)!;
      const n = Math.round(G.meanDown(l, G.momentOf(2)));
      assert.ok(said.endsWith(`${G.LINKS[l]} links: ${n} holes`), said);
    }
  });

  void test("a longer piece never runs farther, and the curve is straight only over a range", () => {
    for (const [i, [size, ran]] of G.RAN.entries()) {
      assert.ok(
        near(G.runOf(size), ran) && near(G.sizeAt(ran), size, 1e-6 * size),
      );
      if (i > 0) {
        assert.ok(size < G.RAN[i - 1]![0] && ran > G.RAN[i - 1]![1]);
      }
    }
    // How much farther for each tenth of the size, between two sizes.
    const slope = (a: number, b: number): number =>
      (G.runOf(b) - G.runOf(a)) / libm.log10(a / b);
    const parts = [slope(500, 300), slope(1000, 500), slope(2000, 1000)];
    for (const s of parts) {
      assert.ok(near(s / slope(2000, 300), 1, 0.12), String(s));
    }
    assert.ok(slope(10_000, 5000) < 0.35 * slope(2000, 300));
    assert.match(G.SAID.read[3]![2], /Above about 2,000 it bends/);
  });

  void test("the ladder is drawn as measured, and the unknown is read off as it is written", () => {
    const at: At = ["read", 3];
    const want = G.RAN.map(([, r]) => G.downAt(G.GEL, r));
    heights(at, "ladder").forEach((y, i) => {
      assert.ok(near(y, want[i]!, 1e-6));
    });
    const [y] = heights(at, "unknown");
    const [px, py] = middle(loops(at, "readAt")[0]!);
    assert.ok(near(py, y!, 0.01));
    // The point is on the curve's own line, and its size is what is said.
    const size = G.sizeAt(G.UNKNOWN.ran);
    assert.ok(near(px, G.acrossAt(size, 1), 0.01));
    const said = Number(/\d+/.exec(wordsAt(at).get("readSaid")!)![0]);
    assert.ok(Math.abs(said - size) <= 5);
    assert.ok(size > 700 && size < 800);
    assert.ok(Math.abs(size / G.UNKNOWN.size - 1) < 0.03);
    // The points go from even steps to even ratios, each at its own height.
    for (const step of [2, 2.5, 3]) {
      const dots = loops(["read", step], "points").map(middle);
      for (const [i, [s, r]] of G.RAN.entries()) {
        const x = G.acrossAt(s, G.logsAt(step));
        assert.ok(near(dots[i]![0], x, 0.01), `${step} ${s}`);
        assert.ok(near(dots[i]![1], G.downAt(G.GEL, r), 0.01));
      }
    }
  });

  void test("with as many of each piece, a band glows by its length", () => {
    const at: At = ["read", 4];
    const glow = G.CUT.map(
      (s) => of(at, "equalCopies", `c${s}`, "band")[0]!.opacity,
    );
    const bySize = G.CUT.map((s, i) => [s, glow[i]!] as const).toSorted(
      (a, b) => a[0] - b[0],
    );
    bySize.slice(1).forEach(([, g], i) => {
      assert.ok(g > bySize[i]![1]);
    });
    // The ladder's landmarks glow more than longer pieces beside them.
    const b = (s: number): number =>
      of(at, "ladder", `b${s}`, "band")[0]!.opacity;
    assert.ok(b(500) > b(10_000) && b(1000) > b(2000));
  });

  void test("the ring's pieces go all around it, add up, and are the bands in the lane", () => {
    assert.equal(
      G.CUT.reduce((sum: number, v) => sum + v, 0),
      G.RING,
    );
    assert.equal(G.ARCS[0]![0], 0);
    assert.ok(near(G.ARCS.at(-1)![1], 1));
    const sorted = [...G.CUT].toSorted((a, b) => b - a);
    const at: At = ["uses", 2];
    const lane = heights(at, "cutLane");
    assert.equal(lane.length, G.CUT.length);
    const ladder = G.RAN.map(([s]) => s);
    const all = heights(at, "ladder");
    sorted.forEach((s, i) => {
      assert.ok(near(lane[i]!, all[ladder.indexOf(s)]!, 1e-6), `${s}`);
    });
    const sum = [...G.SAID.uses[2]![1].split("=")[0]!.matchAll(/[\d,]+/g)].map(
      (m) => Number(m[0].replace(",", "")),
    );
    assert.deepEqual(sum, sorted);
    // One PCR product to a lane, between the ladder's bands it should be.
    for (const size of G.COPIED) {
      assert.equal(of(["uses", 0], `p${size}`, "band").length, 1);
      assert.ok(G.SAID.uses[0]![1].includes(G.inWords(size)));
    }
  });

  void test("a child's bands are each a parent's, and the repeats are the standard's", () => {
    const { mother, child, father } = G.FAMILY;
    const has = (all: readonly number[], r: number): boolean => all.includes(r);
    for (const r of child) {
      assert.ok(has(mother, r) !== has(father, r));
    }
    const at: At = ["profile", 1];
    const [a, b] = G.PLACES[1].c;
    assert.deepEqual(
      [0, 1].map((i) => loops(at, `repeats${i}`, "tiles").length),
      [a, b],
    );
    for (const [i, n] of [a, b].entries()) {
      const [x] = middle(loops(at, `peak${i}`)[0]!);
      assert.ok(near(x, G.peakX(n), 0.02));
    }
    // NIST's certificate for SRM 2391d, components A, B and C.
    assert.deepEqual(
      G.PLACES.map((p) => [p.at, ...[p.a, p.b, p.c].map((n) => n.join(","))]),
      [
        ["D8S1179", "12,13", "12,15", "12,15"],
        ["D3S1358", "17,17", "15,17", "14,18"],
        ["D5S818", "10,11", "12,12", "13,15"],
        ["D13S317", "9,12", "11,11", "12,14"],
        ["D21S11", "29,30", "28,29", "29,31"],
      ],
    );
    const table = wordsAt(["profile", 2]);
    const matches = (who: string): number =>
      G.PLACES.filter((_, i) => table.get(`${who}${i}Is`) === "match").length;
    assert.deepEqual([matches("b"), matches("c")], [1, 5]);
    assert.match(
      table.get("sum")!,
      /A matches at 1 place of 5, and B at all 5/,
    );
  });

  void test("each fault looks as it is said to", () => {
    const good = heights(["wrong", 0], "good", "ladder");
    assert.equal(good.length, G.RAN.length);
    // Too hot: the middle lane is as far as it should be, and the outer ones behind.
    const hot = heights(["wrong", 1], "voltage", "ladder");
    assert.ok(hot.every((y, i) => y > good[i]! + 0.02));
    const mid = heights(["wrong", 1], "voltage", "secondLane");
    const was = heights(["wrong", 1], "good", "secondLane");
    mid.forEach((y, i) => {
      assert.ok(near(y, was[i]!, 0.02));
    });
    // Run on: the short sizes are gone, and those left are all farther.
    const on = heights(["wrong", 2], "ranOff", "ladder");
    assert.ok(on.length < good.length && on.every((y, i) => y < good[i]!));
    assert.equal(heights(["wrong", 2], "ranOff", "secondLane").length, 1);
    for (const [step, key] of [
      [3, "smear"],
      [4, "noBand"],
    ] as const) {
      const at: At = ["wrong", step];
      assert.equal(heights(at, key, "ladder").length, good.length);
      assert.equal(heights(at, key, "thirdLane").length, 2);
      assert.equal(of(at, key, "secondLane").length, 0);
      const smears = of(at, key).filter((m) => /smear\d/.test(m.key)).length;
      assert.equal(smears > 0, key === "smear");
    }
  });

  void test("says what is a model, a sketch or made up, and what a match doesn't mean", () => {
    const said = (at: At): string => [...wordsAt(at).values()].join(" ");
    assert.match(said(["run", 0]), /A model/);
    assert.match(said(["read", 0]), /measured on one real gel/);
    assert.match(said(["profile", 0]), /made up/);
    assert.match(said(["profile", 3]), /came from somebody else, unrelated/);
    assert.match(said(["profile", 3]), /isn't the chance of guilt/);
    assert.match(said(["profile", 3]), /how or when .* identical twins/);
    assert.match(said(["uses", 3]), /Western blot/);
    assert.match(said(["wrong", 1]), /not photographed/);
    // No recipe: no amounts, times or voltages.
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(
      all,
      /\d ?(V|volts?|mM|ml|g|minutes?|hours?|°)\b|\b(blood|kill\w*|corpse|round|be said|aloud)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one, at every eighth of a step", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words that are written on the ground they name.
    const under = /\/(gelSlab|\w*Plate|plate)$/;
    for (const at of EIGHTHS) {
      const all = boxes(at);
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.includes(k.split("/").at(-1)!),
          );
          const gap = both ? 0 : 0.03;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${at.join(" ")}: ${a.k} close to ${b.k}`,
          );
        }
      }
      const texts = textKeys(elsAt(at));
      for (const m of frameAt(at).marks) {
        if (
          m.opacity <= 0.05 ||
          under.test(m.key) ||
          texts.some((k) => `/${m.key}/`.includes(`${k}/`))
        ) {
          continue;
        }
        const l = outlines(m);
        const by = m.width / 2;
        const [mx, my] = [span(l, 0), span(l, 1)];
        for (const b of all) {
          if (
            mx[0] - by > b.x[1] ||
            mx[1] + by < b.x[0] ||
            my[0] - by > b.y[1] ||
            my[1] + by < b.y[0]
          ) {
            continue;
          }
          for (const u of counts(1, 8)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
              ];
              assert.ok(!covers(m, p), `${at.join(" ")}: ${m.key} on ${b.k}`);
            }
          }
        }
      }
    }
  });

  void test("no word is drawn smaller than 0.24, and all of it is inside its bounds", () => {
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = G.GEL_BOUNDS;
    for (const at of EIGHTHS) {
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });
});
