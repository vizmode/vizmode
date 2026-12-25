/**
 * How the brain stores a memory (memory.ts): the brain is the library's own
 * and the hippocampus lies where it does in it; the memory is in several
 * places and never in one; it leans less on the hippocampus and more on the
 * cortex as time goes; and each signal at a synapse is as large as the
 * receptors drawn there are many, counted again here from the drawing.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { draw, inside, issues, marksOf, outlines } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import { decodeLoop } from "../src/figure.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import * as M from "../src/memory.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";

const USE = "Memory";
type Shown = Partial<M.MemoryBuild>;
const upTo = (last: number, per: number): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);
const TIME = upTo(M.TIME_LAST, 10);
const USED = upTo(M.USED_LAST, 10);
const ALL: readonly Shown[] = [
  ...TIME.map((time) => ({ time })),
  { shows: "debated" },
  ...USED.map((used) => ({ shows: "synapse" as const, used })),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.MemoryBuild => ({
  shows: "brain",
  time: 2,
  used: M.USED_LAST,
  ...p,
});
const els = (p: Shown): Element[] => M.drawMemory(build(p));
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  draw(USE, p).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const points = (p: Shown, ...within: readonly string[]): Vec[] =>
  of(p, ...within).flatMap((m) => outlines(m).flatMap((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const on = ps.map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far a place is from a closed line. */
const toLine = (l: readonly Vec[], p: Vec): number =>
  Math.min(
    ...l.map((a, i) => {
      const b = l[(i + 1) % l.length]!;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t =
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
      const u = Math.min(1, Math.max(0, t));
      return far(p, [a[0] + u * dx, a[1] + u * dy]);
    }),
  );
const near = (got: number, want: number, by: number, what = ""): void =>
  assert.ok(Math.abs(got - want) <= by, `${what}: ${got}, not ${want}`);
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
    .join(" ");
const has = (p: Shown, part: string): boolean => drawnKeys(els(p)).has(part);

// ----- What the figures hold ----------------------------------------------------------------------------

/** A figure's loops as the library holds them, by part. */
interface Part {
  readonly key: string;
  readonly d: readonly string[];
  readonly shadow?: readonly string[];
  readonly light?: readonly string[];
}
const figure = (name: string): readonly Part[] =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../anatomy/figures/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { body: { parts: Part[] } }
  ).body.parts;
const loops = (name: string, key: string): Vec[][] =>
  figure(name)
    .find((p) => p.key === key)!
    .d.map((s) => decodeLoop(s));
/** The receptors drawn on each spine, two lobes each, by the synapse they are nearest. */
const receptors = (used: number): Vec[][] => {
  const at: Vec[][] = M.SYNAPSES.map(() => []);
  const lobes = of({ shows: "synapse", used }, "receptors").flatMap((m) =>
    outlines(m).map((o): Vec => {
      const [x, y] = [span(o, 0), span(o, 1)];
      return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
    }),
  );
  assert.equal(lobes.length % 2, 0);
  for (let i = 0; i < lobes.length; i += 2) {
    const [a, b] = [lobes[i]!, lobes[i + 1]!];
    const mid: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const near = M.SYNAPSES.map((s) => Math.abs(s.x - mid[0]));
    at[near.indexOf(Math.min(...near))]!.push(mid);
  }
  return at;
};
/** The traces as drawn: each one's height, by the synapse and the test it is under. */
const traces = (used: number): number[][] => {
  const all = of({ shows: "synapse", used }, "traces", "sizes").flatMap(
    outlines,
  );
  return M.SYNAPSES.map((s) =>
    all
      .filter((l) => Math.abs((l[0]![0] + l.at(-1)![0]) / 2 - s.x) < 2)
      .toSorted((a, b) => a[0]![0] - b[0]![0])
      .map((l) => span(l, 1)[1] - l[0]![1]),
  );
};

void suite("how the brain stores a memory", () => {
  void test("the brain is the library's, and the hippocampus is where it lies in it", () => {
    assert.deepEqual(
      M.LOBES.map((l) => ({ ...l })),
      figure("brain_lobes").map(({ key, d, shadow, light }) => ({
        key,
        d,
        shadow: shadow ?? [],
        light: light ?? [],
      })),
    );
    assert.deepEqual(
      M.HIPPOCAMPUS,
      figure("brain_deep").find((p) => p.key === "hippocampus")!.d,
    );
    // The two figures are at sizes of their own. "brain_inside" shows the
    // brainstem the one has and the cerebellum the other has.
    const box = (all: readonly (readonly Vec[])[]): number[] => {
      const ps = all.flat();
      return [...span(ps, 0), ...span(ps, 1)];
    };
    const toLobes = ([x, y]: Vec): Vec => [
      41 + (x - 31) * 0.9787,
      41 + (y - 31) * 0.9787,
    ];
    const same = (a: number[], b: number[], by: number): void => {
      for (const [i, v] of a.entries()) {
        near(v, b[i]!, by, `side ${i}`);
      }
    };
    const inner = (key: string): Vec[][] =>
      loops("brain_inside", key).map((l) => l.map(toLobes));
    const right = (key: string, all: Vec[][]): number[] => {
      const [, x1, , y1] = box(all);
      assert.ok(key.length > 0);
      return [x1!, y1!];
    };
    // Its front is behind the brainstem from the side, its back and foot aren't.
    same(
      right("cerebellum", inner("cerebellum")),
      right("cerebellum", loops("brain_lobes", "cerebellum")),
      3,
    );
    same(
      box(loops("brain_deep", "brainstem").map((l) => l.map(M.fromDeep))),
      box([
        ...inner("midbrain"),
        ...inner("pons"),
        ...inner("medulla_oblongata"),
      ]),
      14,
    );
    const [temporal] = loops("brain_lobes", "temporal_lobe");
    for (const p of decodeLoop(M.HIPPOCAMPUS[0]!).map(M.fromDeep)) {
      assert.ok(insidePolygon(temporal!, p), p.join(", "));
    }
  });

  void test("a memory is some of the cells in several places, and never a thing in one", () => {
    const where = {
      seen: loops("brain_lobes", "occipital_lobe")[0]!,
      heard: loops("brain_lobes", "temporal_lobe")[0]!,
      where: loops("brain_lobes", "parietal_lobe")[0]!,
      hub: decodeLoop(M.HIPPOCAMPUS[0]!).map(M.fromDeep),
    };
    for (const [k, some] of Object.entries(M.CELLS)) {
      const loop = where[k as keyof typeof where];
      assert.ok(
        some.every((c) => insidePolygon(loop, c.at)),
        k,
      );
      const mine = some.filter((c) => c.mine).length;
      assert.ok(mine >= 3 && mine < some.length / 2, `${k} ${mine}`);
    }
    // Every one of them is drawn, and none on another.
    for (const p of [{ time: 0 }, { time: 2 }, { time: 5 }]) {
      const discs = of(p, "memoryCells")
        .filter((m) => /(Mine|Others)$/.test(m.key))
        .flatMap(outlines)
        .map((o) => {
          const [x, y] = [span(o, 0), span(o, 1)];
          return {
            at: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2] as Vec,
            r: (x[1] - x[0]) / 2,
          };
        });
      assert.equal(discs.length, Object.values(M.CELLS).flat().length);
      for (const [i, a] of discs.entries()) {
        for (const b of discs.slice(i + 1)) {
          assert.ok(far(a.at, b.at) > a.r + b.r, `${said(p)}: two touch`);
        }
      }
    }
  });

  void test("it leans less on the hippocampus and more on the cortex as time goes", () => {
    const wide = (time: number, part: string): number[] =>
      of({ time }, part).map((m) => m.width);
    const at = (time: number): readonly [number, number] => {
      const [h, c] = [
        wide(time, "hippocampusLinks"),
        wide(time, "cortexLinks"),
      ];
      assert.ok(h.length === 0 || h.length === 3, `${time}`);
      assert.ok(c.length === 0 || c.length === 3, `${time}`);
      return [h[0] ?? 0, c[0] ?? 0];
    };
    assert.deepEqual(at(0), [0, 0]);
    const [first, held, slept, later] = [1, 2, 3, 4].map(at);
    assert.ok(first![0] > 0 && first![1] === 0);
    // Held by both, the hippocampus the more.
    assert.ok(held![1] > 0 && held![0] > 3 * held![1]);
    assert.ok(slept![1] > held![1] && slept![0] === held![0]);
    assert.ok(later![1] > 3 * later![0] && later![0] > 0);
    for (const [i, time] of TIME.slice(0, -1).entries()) {
      assert.ok(at(TIME[i + 1]!)[1] >= at(time)[1], `${time}`);
    }
    // What is left of the hippocampus's part is debated, and drawn broken.
    const broken = (time: number): boolean =>
      of({ time }, "hippocampusLinks").every((m) => m.dash !== null);
    for (const time of [1, 2, 3]) {
      assert.ok(!broken(time), `${time}`);
    }
    assert.ok(broken(4) && broken(5));
    assert.ok(of({ time: 5 }, "cortexLinks").every((m) => m.dash === null));
    // The two views differ in that and nothing else in the cortex.
    const view = (which: string, part: string): number =>
      of({ shows: "debated" }, which, part).length;
    assert.equal(view("alone", "hippocampusLinks"), 0);
    assert.equal(view("both", "hippocampusLinks"), 3);
    assert.equal(view("alone", "cortexLinks"), view("both", "cortexLinks"));
  });

  void test("one part of it brings back the rest", () => {
    const lit = (time: number): string[] =>
      ["seen", "heard", "where", "hub"].filter(
        (k) => of({ time }, `${k}Glow`).length > 0,
      );
    assert.deepEqual(lit(0), []);
    assert.deepEqual(lit(1), ["seen", "heard", "where", "hub"]);
    assert.deepEqual(lit(2), []);
    assert.deepEqual(lit(3), ["seen", "heard", "where", "hub"]);
    assert.deepEqual(lit(4), []);
    assert.deepEqual(lit(4.4), ["heard"]);
    // Whether the hippocampus is needed is left to "debated".
    assert.deepEqual(lit(5), ["seen", "heard", "where"]);
    // Asleep, the hippocampus begins it.
    assert.deepEqual(lit(2.25), ["hub"]);
  });

  void test("each signal is as large as the receptors drawn are many", () => {
    const [before, after] = [receptors(1), receptors(4)];
    assert.deepEqual(
      before.map((r) => r.length),
      [3, 3, 3],
    );
    assert.deepEqual(
      after.map((r) => r.length),
      [6, 3, 6],
    );
    assert.deepEqual(traces(0), [[], [], []]);
    for (const [i, [one]] of traces(1).entries()) {
      near(one! / before[i]!.length, M.EACH, 0.004, `before ${i}`);
    }
    for (const [i, [one, two]] of traces(4).entries()) {
      near(one! / before[i]!.length, M.EACH, 0.004, `before ${i}`);
      near(two! / after[i]!.length, M.EACH, 0.004, `after ${i}`);
    }
    // And the number written is the number drawn.
    const says = lines(els({ shows: "synapse", used: 4 }))
      .filter(([k]) => /\/count\d\d$/.test(k))
      .map(([, s]) => s);
    assert.deepEqual(
      says,
      before.flatMap((b, i) => [
        `${b.length} receptors`,
        `${after[i]!.length} receptors`,
      ]),
    );
  });

  void test("the same signal comes each time, and only what is used changes", () => {
    const across = (used: number): number =>
      of({ shows: "synapse", used }, "transmitter").flatMap(outlines).length;
    // Three vesicles each let go four, before and after.
    assert.equal(across(0.5), across(3.5));
    const cut = (used: number, x0: number, x1: number): Vec[] =>
      points({ shows: "synapse", used }, "nextCell", "membrane").filter(
        ([x]) => x > x0 && x < x1,
      );
    const wide = (used: number, x: number): number => {
      const [a, b] = span(
        cut(used, x - 1.2, x + 1.2).filter(([, y]) => y > 0),
        0,
      );
      return b - a;
    };
    for (const { x, used: mine } of M.SYNAPSES) {
      for (const used of upTo(2, 10)) {
        near(wide(used, x), wide(0, x), 1e-9, `${x} at ${used}`);
      }
      if (mine) {
        assert.ok(wide(3, x) > 1.6 * wide(0, x), `${x}`);
      } else {
        near(wide(3, x), wide(0, x), 1e-9, `${x} grew`);
      }
    }
    // Calcium comes in only where two are used together.
    for (const used of USED) {
      const calcium = points({ shows: "synapse", used }, "calcium");
      assert.ok(
        calcium.every(([x]) => Math.abs(x) > 3),
        `${used}`,
      );
      assert.ok(calcium.length === 0 || (used > 1 && used < 3), `${used}`);
    }
  });

  void test("the receptors stay on their spine, or in it, and none lies on another", () => {
    for (const used of upTo(M.USED_LAST, 50)) {
      for (const [i, s] of M.SYNAPSES.entries()) {
        const all = M.receptorsAt(i, used);
        const g = span(
          points({ shows: "synapse", used }, "nextCell", "membrane").filter(
            ([x, y]) => Math.abs(x - s.x) < 1.2 && y > 0.3,
          ),
          0,
        );
        for (const [j, r] of all.entries()) {
          assert.ok(
            r.at[0] - 0.1 > g[0] && r.at[0] + 0.1 < g[1],
            `${used}: ${r.at.join(", ")} past the spine ${g.join(", ")}`,
          );
          for (const q of all.slice(j + 1)) {
            assert.ok(Math.abs(q.at[0] - r.at[0]) > 0.18, `${used}`);
          }
        }
      }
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
      const keys = new Set(f.marks.flatMap((m) => m.key.split("/")));
      const named = Object.keys(M.memoryAnchors(build(p)));
      assert.ok(named.length >= 3, said(p));
      for (const part of named) {
        assert.ok(keys.has(part), `${said(p)}: ${part} isn't drawn`);
        const at = f.nodes.get("n")!.anchors[part]!;
        assert.ok(
          marksOf(f, part).some(
            (m) =>
              m.opacity > 0.01 &&
              // On it, or on a line too thin to be inside.
              (inside(m, at) || outlines(m).some((o) => toLine(o, at) < 0.08)),
          ),
          `${said(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("the parts at a synapse are named once each, by a short line from the part to its word", () => {
    const first = {
      axon: ["an axon's end", "axonEnds"],
      receptor: ["receptors", "receptors"],
      spine: ["a spine", "nextCell"],
      cell: ["the cell all three are on", "nextCell"],
    };
    const then = {
      transmitter: ["transmitter", "transmitter"],
      calcium: ["calcium", "calcium"],
    };
    const all = { ...first, ...then };
    for (const [used, names] of [first, first, then, {}, {}].entries()) {
      const p = { shows: "synapse" as const, used };
      const texts = lines(els(p));
      for (const [name, [says, part]] of Object.entries(all)) {
        const what = `${name} at ${used}`;
        const words = texts.filter(([key]) => key.endsWith(`/${name}Said`));
        assert.deepEqual(
          words.map(([, t]) => t),
          name in names ? [says] : [],
          what,
        );
        if (words.length === 0) {
          continue;
        }
        const line = points(p, `${name}Line`);
        const word = points(p, `${name}Said`);
        const off = (q: Vec): number => Math.min(...word.map((w) => far(w, q)));
        const [to, from] = [line[0]!, line.at(-1)!].toSorted(
          (a, b) => off(a) - off(b),
        );
        assert.ok(off(to!) < 0.3, what);
        assert.ok(far(from!, to!) < 1.2, what);
        assert.ok(
          of(p, part!).some(
            (m) =>
              inside(m, from!) ||
              outlines(m).some((o) => toLine(o, from!) < 0.1),
          ),
          `${what} points at nothing`,
        );
      }
    }
  });

  void test("no line from a part to its word crosses a word, at any whole count", () => {
    let looked = 0;
    for (const p of ALL) {
      if (((p.time ?? 0) + (p.used ?? 0)) % 1 !== 0) {
        continue;
      }
      const boxes = lines(els(p)).map(([key]) => {
        const ps = points(p, key.split("/").at(-1)!);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      for (const lead of drawnKeys(els(p))) {
        if (
          !/^(hub|axon|receptor|spine|cell|transmitter|calcium)Line$/.test(lead)
        ) {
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
    // The hippocampus's at each of six, and four, four and two.
    assert.equal(looked, 16);
  });

  void test("a count outside its range is refused by name, and an absent part says what draws it", () => {
    for (const [prop, last] of [
      ["time", M.TIME_LAST],
      ["used", M.USED_LAST],
    ] as const) {
      for (const n of [-0.1, last + 0.1]) {
        const [why = ""] = issues(draw(USE, { [prop]: n }));
        assert.match(why, new RegExp(`prop "${prop}"`));
        assert.match(why, new RegExp(`to ${last}, .*not ${n}`));
      }
    }
    for (const p of ALL) {
      const props = M.Memory.props.parse(p);
      const absent = M.Memory.absent!(props, {} as never);
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!has(p, part), `${said(p)} ${part}`);
        const shows = M.MEMORY_VIEWS.find((v) => why.includes(`"${v}"`))!;
        const number = /"(time|used)" ([\d.]+)/.exec(why);
        const as =
          number === null
            ? { shows }
            : { shows, [number[1]!]: Number(number[2]) };
        assert.ok(has(as, part), `${part} ${why}`);
      }
    }
  });

  void test("its words give no advice and say what is debated, and none touches another", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /dementia|alzheimer|disease|illness|doctor|test|worr|improve|boost|train|exercise|diet|supplement|should|must|stored in the/i,
        said(p),
      );
      const { marks } = draw(USE, p);
      const boxes = lines(els(p)).map(([key]) => {
        const ps = marks
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flatMap((o) => [...o]));
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
    // Not in one place, and which kind of memory it is.
    assert.match(written({ time: 0 }), /Not in one place/);
    for (const time of TIME) {
      assert.match(written({ time }), /events and facts\. Skills/);
    }
    // What is debated is said to be.
    assert.match(written({ time: 4 }), /How it moves, how long .* are debated/);
    assert.match(written({ shows: "debated" }), /still debated/);
    assert.match(written({ time: 5 }), /strengthen it, and can also change it/);
  });
});
