/**
 * Rocks, and how a fossil forms (rocks.ts): crystals grow until they
 * meet; the piece of rock goes its way without a jump; every kind can
 * become every kind; the canyon's layers are as thick as measured, and
 * came from the bottom up; the atoms are counted as drawn; a fossil is
 * buried before it turns to stone; and a tool marks only what is softer.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as M from "../src/rocks.ts";
import { drawnKeys } from "../src/unseen.ts";
import { TINT } from "../src/rocks-texture.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Rocks";
type Shown = Partial<M.RocksBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "kinds"];
const steps = (shows: M.RockView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.ROCK_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.ROCK_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.RocksBuild => ({
  shows: "kinds",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawRocks(build(p));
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
const size = (d: 0 | 1, p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), d);
  return b - a;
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
    .join(" ")
    .replace(/\s+/g, " ");
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const has = (p: Shown, k: string): boolean => drawnKeys(els(p)).has(k);
const area = (o: readonly Vec[]): number =>
  Math.abs(
    o.reduce((a, [x, y], i) => {
      const [u, v] = o[(i + 1) % o.length]!;
      return a + x * v - u * y;
    }, 0) / 2,
  );
const all = (l: readonly (readonly Vec[])[]): number =>
  l.map(area).reduce((a, b) => a + b, 0);

void suite("rocks, and how a fossil forms", { concurrency: false }, () => {
  void test("crystals grow until they meet, and few make large ones", () => {
    const at = (step: number, key: string): Vec[][] =>
      [0, 1, 2, 3].flatMap((i) =>
        shapes({ shows: "crystals", step }, key, `mineral${i}`),
      );
    const sizes: number[] = [];
    for (const [key, which] of [
      ["coolsSlowly", "slow"],
      ["coolsFast", "fast"],
    ] as const) {
      const [x0, y0, x1, y1] = M.BOXES[which];
      const whole = (x1 - x0) * (y1 - y0);
      let before = 0;
      for (const step of [0, 0.5, 1, 1.5, 2]) {
        const now = all(at(step, key)) / whole;
        assert.ok(now > before, `${key} at ${step}`);
        before = now;
      }
      // In the end they fill the square, none over another.
      assert.ok(near(before, 1, 1e-3), `${key}: ${before}`);
      assert.ok(all(at(0, key)) / whole < 0.05);
      assert.equal(at(2, key).length, M.STARTS[which]);
      sizes.push(whole / M.STARTS[which]);
    }
    assert.ok(sizes[0]! > 20 * sizes[1]!);
    assert.match(
      written({ shows: "crystals" }),
      /thousands to millions of years/,
    );
  });

  void test("each piece of rock looks the same every time, and has what its words say", () => {
    for (const rock of ["granite", "sandstone", "limestone", "marble"]) {
      const key = `${rock}Tile`;
      const a = shapes({ step: 2 }, key);
      assert.ok(a.length > 1, rock);
      assert.deepEqual(shapes({ step: 2.0 }, key), a);
    }
    // Granite's crystals are far larger than the specks in basalt.
    const mean = (l: Vec[][]): number => all(l) / l.length;
    const granite = [0, 1, 2, 3].flatMap((i) =>
      shapes({}, "graniteTile", `mineral${i}`),
    );
    const basalt = shapes({}, "basaltTile", "fineLight");
    assert.ok(mean(granite) > 50 * mean(basalt));
    assert.ok(shapes({}, "limestoneTile", "shells").length > 5);
    assert.ok(Object.values(TINT).every((t) => /^#[0-9a-f]{6}$/.test(t)));
  });

  void test("one number moves the piece around, and it never jumps", () => {
    let before = M.pieceAt(0);
    for (let n = 1; n <= 400; n++) {
      const now = M.pieceAt(n / 100);
      assert.ok(
        Math.hypot(now[0] - before[0], now[1] - before[1]) < 0.2,
        `${n}`,
      );
      before = now;
    }
    for (let n = 0; n <= 4; n++) {
      const [[x0, x1], [y0, y1]] = [0, 1].map((d) =>
        span(
          shapes({ shows: "cycle", step: n }, "pieceDot").flat(),
          d as 0 | 1,
        ),
      ) as [[number, number], [number, number]];
      const at = M.pieceAt(n);
      assert.ok(near((x0 + x1) / 2, at[0], 1e-3));
      assert.ok(near((y0 + y1) / 2, at[1], 1e-3));
    }
    // It is deep, then in the open, then buried, then deeper.
    const deep = [0, 1, 2, 3, 4].map((n) => M.pieceAt(n)[1]);
    assert.ok(deep[1]! > deep[0]! + 2 && deep[2]! < deep[1]! - 2);
    assert.ok(deep[3]! < deep[2]! && deep[4]! < deep[3]!);
    assert.match(written({ shows: "cycle" }), /only one way around of many/);
  });

  void test("every kind of rock can become every kind, each way drawn once", () => {
    const kinds = ["igneous", "sedimentary", "metamorphic"] as const;
    for (const a of kinds) {
      for (const b of kinds) {
        assert.equal(
          M.WAYS.filter(([x, y]) => x === a && y === b).length,
          1,
          `${a} to ${b}`,
        );
        assert.ok(shapes({ shows: "ways" }, `${a}To${b}`).length > 0);
      }
    }
    // The usual circle alone is the first step.
    assert.ok(!has({ shows: "ways", step: 0 }, "otherWays"));
    assert.ok(has({ shows: "ways", step: 0 }, "usualCircle"));
  });

  void test("the canyon's layers are as thick as measured, the oldest lowest, and came in that order", () => {
    const p = { shows: "layers", step: 2 } as const;
    let low = -Infinity;
    let age = Infinity;
    for (const l of M.LEVEL) {
      const [y0, y1] = span(shapes(p, "levelLayers", l.key).flat(), 1);
      assert.ok(near(y1 - y0, (l.m / 1000) * M.CANYON.perKm, 1e-3), l.key);
      assert.ok(y0 >= low - 1e-3 && l.ma < age, l.key);
      low = y1;
      age = l.ma;
      assert.ok(written(p).includes(`${l.ma} · ${l.name}`), l.key);
    }
    // Halfway there the upper ones haven't come.
    const half = { shows: "layers", step: 1.5 } as const;
    assert.ok(has(half, "tapeats") && !has(half, "kaibab"));
    // The tilted ones end at the level they were worn to, and so does
    // the rock that cut them.
    for (const key of ["tiltedLayers", "cutThrough"]) {
      const [, top] = span(shapes(p, key).flat(), 1);
      assert.ok(near(top, M.CANYON.y, 1e-3), key);
    }
    // The river is as far below the rim as the canyon is deep.
    const [, y] = span(
      shapes({ shows: "layers" }, "oldestRock", "schist").flat(),
      1,
    );
    assert.ok(y <= M.CANYON.y + 1e-6);
    assert.ok(
      near(
        M.TOP - M.WALL.at(-1)![1],
        (M.CANYON.deep / 1000) * M.CANYON.perKm,
        1e-9,
      ),
    );
    // The wall only goes outward from the rim down.
    for (const [i, q] of M.WALL.slice(1).entries()) {
      assert.ok(q[0] > M.WALL[i]![0] && q[1] < M.WALL[i]![1]);
    }
  });

  void test("the atoms are counted as drawn, and about half go in each half-life", () => {
    for (let n = 0; n <= 4; n++) {
      const p = { shows: "clock", step: n } as const;
      const left = shapes(p, "notYet").length;
      assert.equal(left, M.leftAt(n));
      assert.equal(
        left + (n === 0 ? 0 : shapes(p, "changed").length),
        M.ATOMS.n,
      );
      assert.ok(written(p).includes(`${left} of ${M.ATOMS.n} left`));
      const sure = M.ATOMS.n / 2 ** n;
      assert.ok(Math.abs(left - sure) <= 2 * Math.sqrt(sure), `${n}: ${left}`);
      assert.ok(
        near(
          size(1, { shows: "clock" }, `after${n}`, "leftBar"),
          (2.1 * left) / M.ATOMS.n,
          1e-3,
        ),
      );
    }
    // None changes back.
    for (let t = 0; t < 4; t += 0.1) {
      assert.ok(M.leftAt(t) >= M.leftAt(t + 0.1));
    }
    const said = written({ shows: "clock" });
    const c = M.HALF_LIFE.carbon14;
    assert.equal(Math.round(66e6 / c / 500) * 500, 11500);
    assert.ok(said.includes("11,500 half-lives"));
    assert.ok(near(2 ** (50000 / c), 400, 40) && said.includes("1 in 400"));
    assert.match(said, /5,730 years.*1\.25 billion|1\.25 billion.*5,730 years/);
    assert.match(said, /not rock/);
  });

  void test("a fish is buried before its bones turn to stone, and shows only once the rock is worn", () => {
    const at = (step: number): Shown => ({ shows: "fossil", step });
    assert.ok(has(at(0), "softParts") && !has(at(0), "boneNow"));
    assert.ok(!has(at(1), "softParts") && has(at(1), "boneNow"));
    assert.ok(!has(at(1), "boneStone") && has(at(2), "boneStone"));
    const top = (step: number): number =>
      span(shapes(at(step), "mudLayers").flat(), 1)[1];
    const bones = span(shapes(at(1), "theBones").flat(), 1);
    // Covered from the first step on.
    assert.ok(top(0) < bones[1] && top(1) > bones[1] && top(2) > top(1) + 2);
    // At the end the rock stops at the tail, and not before.
    const tail = span(shapes(at(3), "theBones").flat(), 0)[1];
    const face = shapes(at(3), "mudLayers", "bed1").flat();
    assert.ok(Math.abs(span(face, 0)[1] - tail) < 0.2);
    assert.match(written(at(3)), /few living things leave a fossil/);
  });

  void test("how few are known is counted in dots, and said to be unsure", () => {
    const p = { shows: "traces" } as const;
    const n = (key: string): number => shapes(p, "whichKinds", key).length;
    assert.equal(n("knownKinds"), M.KNOWN.guess);
    assert.equal(n("maybeKinds"), M.KNOWN.to - M.KNOWN.guess);
    assert.equal(n("knownKinds") + n("maybeKinds") + n("unknownKinds"), 100);
    const said = written(p);
    assert.match(said, /rough guess/);
    assert.ok(said.includes(`${M.KNOWN.from} to ${M.KNOWN.to} in 100`));
    assert.match(said, /many times more or fewer/);
  });

  void test("each tool marks the minerals softer than it, and no other", () => {
    for (const [i, [tool, hard]] of M.TOOLS.entries()) {
      const p = { shows: "minerals", step: i + 1 } as const;
      const marks = shapes(p, `tool${i}`, "grooves");
      const marked = M.SCALE.map(([name]) => {
        const [x0, x1] = span(
          shapes(p, "hardnessRow", `${name}Tile`).flat(),
          0,
        );
        return marks.some((l) => {
          const [a, b] = span(l, 0);
          return a > x0 && b < x1;
        });
      });
      assert.deepEqual(
        marked,
        M.SCALE.map((_, k) => k + 1 < hard),
        tool,
      );
    }
    assert.ok(!has({ shows: "minerals", step: 0 }, "grooves"));
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.ROCK_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.ROCKS_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.rocksAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => Math.hypot(q[0] - at[0], q[1] - at[1])),
        );
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or a line it isn't written on, at any whole step", () => {
    for (const p of STATES) {
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => !words.some((w) => `${m.key}/`.includes(`${w.key}/`)))
        // What words are written on: the rock, the sea, a tile.
        .filter(
          (m) =>
            !/\/(landShape|seaShape|hotRock|magmaBody|graniteBody|schist|bed0|waterShape)$/.test(
              m.key,
            ),
        )
        .flatMap((m) =>
          outlines(m).map((o) => ({ key: m.key, points: [...o] })),
        );
      for (const [i, a] of words.entries()) {
        for (const b of words.slice(i + 1)) {
          assert.ok(
            a.x[1] + 0.1 < b.x[0] ||
              b.x[1] + 0.1 < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
        for (const { key, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          assert.ok(
            a.x[1] < x[0] ||
              a.x[0] > x[1] ||
              a.y[1] < y[0] ||
              a.y[0] > y[1] ||
              // A bent line has room within its own box.
              !points.some((q, k) =>
                [0, 0.25, 0.5, 0.75].some((u) => {
                  const o = points[k + 1] ?? q;
                  const [s, t] = [
                    q[0] + (o[0] - q[0]) * u,
                    q[1] + (o[1] - q[1]) * u,
                  ];
                  return s > a.x[0] && s < a.x[1] && t > a.y[0] && t < a.y[1];
                }),
              ),
            `${name(p)}: ${a.key} lies over ${key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of M.ROCK_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Rocks.absent!(M.Rocks.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.ROCK_VIEWS.find((v) => how.includes(`"${v}"`))!;
        const n = /(?:at|from) step (\d)/.exec(how)?.[1];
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
