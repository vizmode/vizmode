/**
 * Food chains and food webs (src/food-web.ts): every arrow points to the
 * one that eats, every link is one its study lists and none is left out;
 * the squares' areas are the spring's numbers; the otters, urchins and
 * kelp drawn, the lines beside them and the words are one count; and what
 * isn't settled is said.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as F from "../src/food-web.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const USE = "FoodWeb";
type At = readonly [F.WebView, number];
const every = (per: number): At[] =>
  F.WEB_VIEWS.flatMap((shows) =>
    counts(F.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const EIGHTHS = every(8);
const frameAt = ([shows, step]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step });
const elsAt = ([shows, step]: At): Element[] => F.drawFoodWeb({ shows, step });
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
const wide = (l: readonly Vec[], d: 0 | 1 = 0): number => {
  const [a, b] = span([l], d);
  return b - a;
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

/** Table S2 of Baskerville and others (2011), of the thirteen drawn: what each eats. */
const STUDY: Readonly<Record<string, string>> = {
  zebra: "grass bush",
  wildebeest: "grass",
  gazelle: "grass",
  elephant: "grass bush thornTree",
  giraffe: "bush thornTree",
  baboon: "grass",
  mouse: "grass",
  lion: "wildebeest zebra gazelle giraffe mouse",
  leopard: "wildebeest zebra gazelle baboon mouse cheetah",
  cheetah: "wildebeest gazelle",
};

void suite("food chains and food webs", () => {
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

  void test("the web is the study's: every link there is, and no other", () => {
    const want = Object.entries(STUDY)
      .flatMap(([eater, foods]) => foods.split(" ").map((f) => `${f} ${eater}`))
      .toSorted();
    assert.deepEqual(F.LINKS.map(([f, e]) => `${f} ${e}`).toSorted(), want);
    assert.equal(want.length, 24);
    assert.equal(Object.keys(F.SPOTS).length, 13);
    // What is drawn and counted at each step.
    for (const step of counts(4, 8)) {
      const at: At = ["web", step];
      const drawn = F.LINKS.filter((_, i) => F.linkAt(i, step) >= 0.5).length;
      assert.equal(wordsAt(at).get("linkCount"), `${drawn} links`);
      for (const [i, [f, e]] of F.LINKS.entries()) {
        const key = `${f}To${e[0]!.toUpperCase()}${e.slice(1)}`;
        assert.equal(of(at, key).length > 0, F.linkAt(i, step) > 0.02, key);
        // An arrow never comes before the two that it joins.
        if (F.linkAt(i, step) > 0.02) {
          assert.ok(of(at, `${f}In`).length > 0 && of(at, `${e}In`).length > 0);
        }
      }
    }
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((s) => wordsAt(["web", s]).get("linkCount")),
      ["2 links", "9 links", "13 links", "15 links", "24 links"],
    );
    assert.match(F.SAID.web[4]![2], /24 links between 13 kinds.*592/);
  });

  void test("every arrow points from the eaten to the eater", () => {
    // Its head is the end that is widest across.
    const head = (at: At, key: string): { tip: Vec; tail: Vec } => {
      const all = loops(at, key);
      const byWidth = all.toSorted((a, b) => b.length - a.length);
      const [shaft, tri] = [byWidth[0]!, byWidth.at(-1)!];
      const [c, s] = [middle(tri), middle(shaft)];
      return { tip: c, tail: [2 * s[0] - c[0], 2 * s[1] - c[1]] };
    };
    for (const [i, [f, e]] of F.LINKS.entries()) {
      const at: At = ["web", 4];
      const { tip, tail } = head(
        at,
        `${f}To${e[0]!.toUpperCase()}${e.slice(1)}`,
      );
      const [from, to] = F.WAYS[i]!;
      const d = (a: Vec, b: Vec): number =>
        Math.hypot(a[0] - b[0], a[1] - b[1]);
      assert.ok(d(tip, to) < d(tip, from), `${f} ${e}`);
      assert.ok(d(tail, from) < d(tail, to), `${f} ${e}`);
      // And it ends nearer its eater than any other animal in the row.
      const row = Object.entries(F.SPOTS).filter(
        ([, s]) => s.row === F.SPOTS[e].row,
      );
      const nearest = row.toSorted(
        ([, a], [, b]) => Math.abs(a.x - to[0]) - Math.abs(b.x - to[0]),
      )[0]![0];
      assert.equal(nearest, e, `${f} ${e}`);
    }
    for (const [key, step] of [
      ["grassToZebra", 1],
      ["zebraToLion", 2],
    ] as const) {
      const { tip, tail } = head(["chain", step], key);
      assert.ok(tip[0] > tail[0], key);
    }
    // The one drawn wrong is crossed out, and only there.
    assert.ok(of(["chain", 3], "cross").length > 0);
    assert.equal(of(["chain", 2], "wrongWay").length, 0);
  });

  void test("the squares are the spring's numbers by area, and so are the bars and the words", () => {
    const at: At = ["energy", 4];
    for (const [i, { key, takes, living }] of F.SPRING.entries()) {
      const all = [...loops(at, key, "passedOn"), ...loops(at, key, "usedUp")];
      const [x, y] = [span(all, 0), span(all, 1)];
      const area = (x[1] - x[0]) * (y[1] - y[0]);
      assert.ok(near(area / (F.SIDE * F.SIDE) / takes, 1, 1e-3), key);
      assert.ok(near(x[1] - x[0], y[1] - y[0], 1e-6), `${key} is a square`);
      const used = wide(loops(at, key, "usedUp")[0]!, 1);
      assert.ok(near(used / (y[1] - y[0]), living / takes, 1e-3), key);
      const said = wordsAt(at).get(`${key}Takes`)!.replace(/\D/g, "");
      assert.equal(Number(said), takes);
      assert.equal(of(["energy", Math.max(0, i - 1)], key).length > 0, i === 0);
    }
    assert.deepEqual(
      F.SPRING.map((s) => s.takes),
      [20_810, 3368, 383, 21],
    );
    assert.deepEqual(F.PASSED.map(Math.round), [16, 11, 5]);
    const bars = ["toPlantEaters", "toHunters", "toTop"].map((k) =>
      wide(loops(at, k)[0]!),
    );
    const averages = [0, 1, 2].map((i) => wide(loops(at, `average${i}`)[0]!));
    const one = bars[0]! / F.PASSED[0]!;
    [...F.PASSED, ...F.AVERAGES.map(([, v]) => v)].forEach((v, i) => {
      assert.ok(near([...bars, ...averages][i]!, v * one, 1e-3), `${v}`);
    });
    // The dashed line stands at ten.
    const ten = span(loops(at, "ten"), 0)[0] - span(loops(at, "toTop"), 0)[0];
    assert.ok(near(ten, 10 * one, 0.02));
  });

  void test("otters, urchins and kelp in the water, their lines and their words are one count", () => {
    for (const step of counts(4, 8)) {
      const at: At = ["missing", step];
      const now = F.adakAt(step);
      const whole = (ls: Vec[][], full: number): number =>
        ls.filter((l) => wide(l) > full / 2).length;
      const urchins = whole(loops(at, "tests"), 0.34);
      const kelp = loops(at, "stipes").filter((l) => wide(l, 1) > 1.7).length;
      const otters = new Set(
        of(at, "otters")
          .map((m) => /otter\d+/.exec(m.key)![0])
          .filter((k) => wide(loops(at, k).flat()) > 0.44),
      ).size;
      for (const [k, n] of [
        ["otters", otters],
        ["urchins", urchins],
        ["kelp", kelp],
      ] as const) {
        assert.ok(
          Math.abs(n - now[k] / F.EACH[k]) <= 0.5 + 1e-9,
          `${step}: ${n} ${k} for ${now[k]}`,
        );
        assert.equal(
          wordsAt(at).get(`${k}Said`)!.split(": ")[1],
          F.countSaid(now[k]),
        );
        const [x, y] = middle(loops(at, `${k}Here`)[0]!);
        const [px, py] = F.plotted(k, now.year, now[k]);
        assert.ok(near(x, px, 0.01) && near(y, py, 0.01), `${step} ${k}`);
      }
    }
    // As counted: fewer otters, more urchins, and the kelp gone.
    assert.deepEqual(
      F.ADAK.map((a) => [a.year, a.otters, a.urchins, a.kelp]),
      [
        [1987, 11.7, 69, 39.8],
        [1997, 2.2, 117, 4.2],
        [2000, 2.3, 149, 7.8],
        [2008, 0.55, 132, 0.8],
      ],
    );
    assert.deepEqual(F.adakAt(4), F.adakAt(3));
  });

  void test("says what is measured, what is a sketch, and what isn't settled, and nothing gory", () => {
    const said = (at: At): string => [...wordsAt(at).values()].join(" ");
    assert.match(said(["chain", 0]), /Sizes aren't to scale/);
    assert.match(said(["soil", 0]), /A sketch/);
    assert.match(said(["missing", 0]), /first otter count is from 1991/);
    assert.match(said(["missing", 4]), /weaker.*likely killer whales.*debated/);
    assert.match(said(["energy", 4]), /rough rule.*122 studies/);
    const all = STEPS.map(said).join(" ");
    for (const term of [
      "producer",
      "consumer",
      "predator",
      "prey",
      "herbivore",
      "decomposers",
      "trophic level",
      "trophic cascade",
      "keystone species",
    ]) {
      assert.ok(all.includes(term), term);
    }
    assert.doesNotMatch(
      all,
      /\b(blood|bloody|kills?|killed|carcass|corpse|round)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one, at every eighth of a step", () => {
    const LINES = ["title", "said", "saidToo"];
    // Words that are written on the ground they name.
    const under = /\/(earth|water|bed)$/;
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
    const [x0, y0, x1, y1] = F.WEB_BOUNDS;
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
