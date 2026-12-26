/**
 * Receptor-mediated endocytosis (endocytosis.ts): the side of the
 * membrane that was outside stays outside the cell's fluid at every step;
 * receptors, cargo and coat are all still there wherever they get to; and
 * what is written is what is drawn.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import * as E from "../src/endocytosis.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { depth, edges } from "../src/membrane-field.ts";
import { drawnKeys } from "../src/unseen.ts";
import { insidePolygon } from "../src/tube.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Endocytosis";
type Shown = Partial<E.EndoBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const VIEWS: readonly Shown[] = [
  {},
  { cargo: "iron" },
  { shows: "coat" },
  { shows: "ways" },
  { shows: "receptors" },
];
const last = (p: Shown): number => E.LAST[p.shows ?? "trip"];
const steps = (v: Shown, each: number): Shown[] =>
  along(0, last(v), last(v) * each).map((step) => ({ ...v, step }));
const WHOLE = VIEWS.flatMap((v) => steps(v, 1));
const ALL = VIEWS.flatMap((v) => steps(v, 4));
const TRIPS = VIEWS.slice(0, 2).flatMap((v) => steps(v, 8));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.EndoBuild => ({
  shows: "trip",
  cargo: "ldl",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawEndo(build(p));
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
const number = (p: Shown, key: string): number =>
  Number(
    texts(els(p)).find(([k]) => k.endsWith(`/counts/${key}Of`))?.[1] ??
      Number.NaN,
  );
const CARGO = { ldl: "ldl", iron: "transferrin" } as const;
const cargoOf = (p: Shown): "ldl" | "transferrin" => CARGO[p.cargo ?? "ldl"];

/** What is drawn inside the cell but not in its own fluid. */
const ROOMS = ["vesicle", "endosome", "carrier", "lysosome"] as const;
const within = (all: readonly Mark[]): ((q: Vec) => boolean) => {
  // Their sides are straight, so their corners will do: every sixth point.
  const rooms = all.flatMap((m) =>
    outlines(m).map((o) => o.filter((_, i) => i % 6 === 0)),
  );
  return (q) => rooms.some((o) => insidePolygon(o, q));
};
const inRoom = (p: Shown): ((q: Vec) => boolean) =>
  within(marks(p).filter((m) => ROOMS.some((k) => m.key.endsWith(`/${k}`))));
/** Not in the cell's fluid: outside it, or in one of its rooms. */
const isOut = (p: Shown): ((q: Vec) => boolean) =>
  within(
    marks(p).filter((m) =>
      [...ROOMS, "outside"].some((k) => m.key.endsWith(`/${k}`)),
    ),
  );
/** Each receptor's stem, from its tail, and its cup. */
const stems = (p: Shown): { tail: Vec; cup: Vec[] }[] => {
  const lines = shapes(p, "receptors", "stalks");
  return Array.from({ length: lines.length / 2 }, (_, i) => ({
    tail: lines[2 * i]![0]!,
    cup: lines[2 * i + 1]!,
  }));
};
/** Transferrin is drawn as two lobes: the middle of each pair. */
const carried = (p: Shown): Vec[] => {
  const all = middles(p, cargoOf(p), "particles");
  return cargoOf(p) === "ldl"
    ? all
    : Array.from({ length: all.length / 2 }, (_, i) => [
        (all[2 * i]![0] + all[2 * i + 1]![0]) / 2,
        (all[2 * i]![1] + all[2 * i + 1]![1]) / 2,
      ]);
};

void suite("receptor-mediated endocytosis", { concurrency: false }, () => {
  void test("the side of the membrane that faced outside never faces the cell's fluid", () => {
    for (const p of TRIPS) {
      const out = isOut(p);
      const faces = (k: string): Vec[] =>
        shapes(p, "membrane", k)
          .flat()
          .filter((q, i) => i % 5 === 0 && q[0] > -7.4 && q[0] < 4.7);
      const [blue, brown] = [faces("outerFace"), faces("innerFace")];
      assert.ok(blue.length > 40 && brown.length > 40, name(p));
      for (const q of blue) {
        assert.ok(
          out(q),
          `${name(p)}: the outer face is in the fluid at ${q.join()}`,
        );
      }
      for (const q of brown) {
        assert.ok(!out(q), `${name(p)}: the inner face is out at ${q.join()}`);
      }
    }
  });

  void test("every receptor has its tail in the cell's fluid and its cup on the other side", () => {
    for (const p of TRIPS) {
      const out = isOut(p);
      for (const [i, r] of stems(p).entries()) {
        assert.ok(!out(r.tail), `${name(p)}: receptor ${i}'s tail is out`);
        assert.ok(
          r.cup.every((q) => out(q)),
          `${name(p)}: receptor ${i}'s cup is in the fluid`,
        );
      }
    }
  });

  void test("cargo stays out of the cell's fluid, and the coat and dynamin stay in it", () => {
    for (const p of TRIPS) {
      const out = isOut(p);
      for (const q of [...carried(p), ...middles(p, "ldl", "taken")]) {
        assert.ok(out(q), `${name(p)}: cargo in the fluid at ${q.join()}`);
      }
      for (const q of [
        ...middles(p, "coat", "hubs"),
        ...middles(p, "dynamin", "ring"),
      ]) {
        assert.ok(!out(q), `${name(p)}: coat or dynamin out at ${q.join()}`);
      }
      const small = middles(
        p,
        cargoOf(p) === "ldl" ? "cholesterol" : "iron",
        "dots",
      );
      const free = small.filter((q) => !out(q)).length;
      const from = cargoOf(p) === "ldl" ? 9.4 : 7.3;
      if (p.step! <= from) {
        assert.equal(free, 0, name(p));
      }
      if (p.step === 10) {
        assert.equal(free, cargoOf(p) === "ldl" ? E.FULL * E.CORE : 2 * E.FULL);
      }
    }
  });

  void test("nothing is lost: receptors, cargo, coat and the rest are all drawn at every step", () => {
    for (const p of TRIPS) {
      const ldl = cargoOf(p) === "ldl";
      assert.equal(stems(p).length, E.RECEPTORS, name(p));
      const taken = ldl ? shapes(p, "ldl", "taken").length / E.CORE : 0;
      assert.equal(carried(p).length + taken, E.CARGO, name(p));
      assert.equal(shapes(p, "coat", "hubs").length, E.PIECES, name(p));
      assert.equal(shapes(p, "coat", "pieces").length, 3 * E.PIECES, name(p));
      assert.equal(shapes(p, "dynamin", "ring").length, 6, name(p));
      assert.equal(shapes(p, "rest", "bits").length, E.OTHERS, name(p));
      assert.equal(
        shapes(p, ldl ? "cholesterol" : "iron", "dots").length,
        ldl ? E.CARGO * E.CORE : 2 * E.CARGO,
        name(p),
      );
    }
  });

  void test("what is written is what is drawn, on either side of each turn", () => {
    const turns = (cargo: E.Cargo): number[] => {
      const at = (t: number): string => JSON.stringify(E.ledger(t, cargo));
      const grid = along(0, 10, 100);
      return grid.slice(1).flatMap((b, i) => {
        let [lo, hi] = [grid[i]!, b];
        if (at(lo) === at(hi)) {
          return [];
        }
        while (hi - lo > 1e-4) {
          const m = (lo + hi) / 2;
          if (at(m) === at(lo)) {
            lo = m;
          } else {
            hi = m;
          }
        }
        return [lo, hi];
      });
    };
    for (const cargo of E.CARGOES) {
      const all = turns(cargo);
      assert.ok(all.length >= 8, `${cargo} turns ${all.length} times`);
      for (const step of [...all, ...along(0, 10, 40)]) {
        const p: Shown = { ...(cargo === "ldl" ? {} : { cargo }), step };
        const room = inRoom(p);
        const cups = stems(p).filter((r) => room(r.cup[2]!)).length;
        assert.equal(number(p, "receptorsIn"), cups, name(p));
        assert.equal(number(p, "receptorsOut"), E.RECEPTORS - cups, name(p));
        const inCell = carried(p).filter(room).length;
        assert.equal(number(p, "cargoIn"), inCell, name(p));
        const apart = cargo === "ldl" ? number(p, "cargoApart") : 0;
        assert.equal(number(p, "cargoOut"), E.CARGO - inCell - apart, name(p));
        assert.equal(apart, shapes(p, "ldl", "taken").length / E.CORE, name(p));
        assert.equal(
          number(p, "coatLoose") + number(p, "coatOn"),
          E.PIECES,
          name(p),
        );
        if (cargo === "iron") {
          assert.equal(
            number(p, "ironOn") + number(p, "ironFree"),
            2 * E.CARGO,
            name(p),
          );
        }
      }
    }
  });

  void test("each step leaves things where its words say", () => {
    const at = (step: number, cargo: E.Cargo = "ldl"): E.Ledger =>
      E.ledger(step, cargo);
    for (const cargo of E.CARGOES) {
      for (const n of [0, 1, 2, 3]) {
        assert.equal(at(n, cargo).receptors.inside, 0);
      }
      for (const n of [4, 5, 6, 7]) {
        assert.equal(at(n, cargo).receptors.inside, E.TAKEN);
        assert.equal(at(n, cargo).cargo.inside, E.FULL);
      }
      for (const n of [8, 9, 10]) {
        assert.equal(at(n, cargo).receptors.inside, 0);
      }
      assert.deepEqual(
        [0, 1, 2, 3, 4, 5, 10].map((n) => at(n, cargo).coat.on),
        [0, 0, 9, 9, 9, 0, 0],
      );
    }
    assert.deepEqual(at(8).cargo, { outside: 2, inside: 3, apart: 0 });
    assert.deepEqual(at(10).cargo, { outside: 2, inside: 0, apart: 3 });
    // Transferrin comes back out, and its iron stays.
    assert.deepEqual(at(8, "iron").cargo, { outside: 5, inside: 0, apart: 0 });
    assert.deepEqual(
      [6, 7, 10].map((n) => at(n, "iron").iron.free),
      [0, 6, 6],
    );
  });

  void test("the receptors that come back are the ones that hold the next cargo", () => {
    for (const cargo of E.CARGOES) {
      const t = E.trip(10, cargo);
      const holders = t.seats
        .map((s, i) => [i, s] as const)
        .filter(([, s]) =>
          t.cargo.some(
            (c) =>
              Math.abs(
                Math.hypot(c.at[0] - s.at[0], c.at[1] - s.at[1]) - E.HELD,
              ) < 0.01,
          ),
        )
        .map(([i]) => i);
      assert.deepEqual(holders, [1, 3], "of the four that went in");
    }
  });

  void test("nothing jumps", () => {
    for (const cargo of E.CARGOES) {
      let had = E.trip(0, cargo);
      for (const t of along(0.01, 10, 999)) {
        const now = E.trip(t, cargo);
        for (const [what, a, b, most] of [
          ["receptor", had.seats, now.seats, 0.24],
          ["cargo", had.cargo, now.cargo, 0.24],
        ] as const) {
          for (const [i, s] of b.entries()) {
            const d = Math.hypot(s.at[0] - a[i]!.at[0], s.at[1] - a[i]!.at[1]);
            assert.ok(d < most, `${cargo} ${what} ${i} moves ${d} at ${t}`);
          }
        }
        had = now;
      }
    }
  });

  void test("at first nothing is held, and then three are", () => {
    for (const cargo of E.CARGOES) {
      const held = (t: number): number => {
        const { seats, cargo: all } = E.trip(t, cargo);
        return all.filter(({ at }) =>
          seats.some((s) => Math.hypot(s.at[0] - at[0], s.at[1] - at[1]) < 0.6),
        ).length;
      };
      assert.deepEqual([held(0), held(1)], [0, 3], cargo);
    }
  });

  void test("a surface with no pit in it is level", () => {
    for (const cargo of E.CARGOES) {
      for (const t of [0, 1, 2, 5, 8, 9, 10]) {
        const { m } = E.trip(t, cargo);
        for (const x of along(-7.4, 4.7, 60)) {
          const off = Math.abs(depth(m, x, m.surface));
          assert.ok(off < 0.002, `${cargo} ${t}: off by ${off} at ${x}`);
        }
      }
    }
  });

  void test("the two ideas of the coat differ in how it grows, and end as one", () => {
    const { bent, flat } = E.IDEAS;
    const round = bent.map((c) => c.long / 2 / c.turn);
    assert.ok(
      round.every((r) => Math.abs(r - round[0]!) < 1e-9),
      "one curve",
    );
    assert.ok(
      flat.every((c) => c.long === flat[0]!.long),
      "one area",
    );
    assert.ok(flat[0]!.turn < 0.05 && bent[0]!.turn > 0.5);
    assert.deepEqual(bent[2], flat[2]);
    for (const which of ["bent", "flat"] as const) {
      for (const [i, c] of E.IDEAS[which].entries()) {
        const p: Shown = { shows: "coat" };
        assert.equal(shapes(p, `${which}${i}`, "hubs").length, c.n);
        assert.equal(written(p, `/${which}${i}/`), `${c.n} pieces`);
      }
    }
    assert.match(written({ shows: "coat", step: 0 }), /debated/);
    assert.match(written({ step: 3 }), /debated/);
  });

  void test("the closed coat has a piece at each of 60 corners, and 12 rings of five", () => {
    const { corners, links, fives, sixes } = E.CAGE;
    assert.equal(corners.length, 60);
    assert.equal(links.length, 90);
    const near = (i: number): number[] =>
      links.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : []));
    for (const i of corners.keys()) {
      assert.equal(near(i).length, 3, "three legs, three neighbors");
    }
    assert.equal(fives.length, 12);
    assert.equal(new Set(fives.flat()).size, 60);
    assert.equal(sixes.length, 20);
    for (const f of [...fives, ...sixes]) {
      for (const i of f) {
        assert.equal(near(i).filter((j) => f.includes(j)).length, 2);
      }
    }
  });

  void test("each way takes in what is written, and nothing vanishes or strays", () => {
    const boxes = {
      eat: [-7.45, -2.75],
      drink: [-2.35, 2.35],
      receptor: [2.75, 7.45],
    } as const;
    for (const way of E.TAKINGS) {
      const count = (step: number): number =>
        E.taking(way, step, 0).bits.length;
      for (const step of along(0, 2, 40)) {
        assert.equal(count(step), count(0), `${way} ${step}`);
      }
    }
    for (const p of steps({ shows: "ways" }, 8)) {
      for (const way of E.TAKINGS) {
        const n = E.takenIn(way, p.step!);
        const room = within(
          marks(p).filter(
            (m) => m.key.includes(`/${way}/`) && m.key.endsWith("/vesicle"),
          ),
        );
        const [ldl, rest] = [
          middles(p, way, "ldl", "particles"),
          middles(p, way, "rest"),
        ];
        assert.equal(ldl.filter(room).length, n.ldl, `${name(p)} ${way}`);
        assert.equal(rest.filter(room).length, n.rest, `${name(p)} ${way}`);
        assert.ok(
          written(p, `/${way}Said1`).endsWith(
            way === "eat"
              ? `: ${n.food}`
              : `: ${n.ldl} LDL, ${n.rest} other${n.rest === 1 ? "" : "s"}`,
          ),
        );
        for (const q of [...ldl, ...rest]) {
          assert.ok(
            q[0] > boxes[way][0] && q[0] < boxes[way][1] && q[1] < 2.97,
            `${name(p)} ${way}: something at ${q.join()}`,
          );
        }
      }
    }
    const [drink, got] = [E.takenIn("drink", 2), E.takenIn("receptor", 2)];
    const outside = E.MIX.filter((b) => b.ldl).length / E.MIX.length;
    assert.ok(drink.ldl / (drink.ldl + drink.rest) < 2 * outside);
    assert.ok(got.ldl / (got.ldl + got.rest) > 8 * outside);
  });

  void test("the arms that close over what is taken in are as thick all the way, with no point where they meet", () => {
    for (const way of ["eat", "drink"] as const) {
      const { m, blob } = E.taking(way, 1, 0);
      const over = edges(m, [0])[0]!
        .surface.filter(([, y]) => y > blob.y + 0.2)
        .map(([x, y]) => Math.hypot(x - blob.x, y - blob.y) - blob.r);
      assert.ok(over.length > 20, way);
      assert.ok(
        Math.max(...over) - Math.min(...over) < 0.03,
        `${way}: ${Math.min(...over)} to ${Math.max(...over)}`,
      );
    }
  });
  void test("the transferrins in the acidic endosome are drawn apart", () => {
    const held = middles(
      { cargo: "iron", step: 7 },
      "transferrin",
      "particles",
    );
    const wide = shapes({ cargo: "iron", step: 7 }, "transferrin", "particles")
      .map((o) => span(o, 0))
      .map(([a, b]) => b - a);
    // Two lobes to each, which touch, and none touches the next one's.
    for (const [i, p] of held.entries()) {
      for (const [j, q] of held.entries()) {
        if (j > i && i >> 1 !== j >> 1) {
          assert.ok(
            Math.hypot(p[0] - q[0], p[1] - q[1]) > wide[i]!,
            `lobes ${i} and ${j}`,
          );
        }
      }
    }
  });
  void test("the vesicles' sizes are drawn to the one scale that is said", () => {
    const wide = shapes({ shows: "ways" }, "sizes", "circles").map((o) => {
      const [a, b] = span(o, 0);
      return b - a;
    });
    const said = E.TAKINGS.map((way) =>
      Number(/[\d.]+/.exec(E.SIZES[way].said)![0]),
    );
    assert.deepEqual(said, [0.5, 0.2, 0.1]);
    const most = Math.max(...wide);
    assert.deepEqual(
      wide.map((w) => Math.round((w / most) * said[0]! * 1000) / 1000),
      said,
    );
  });

  void test("each person's cell has the receptors and the LDL that are said", () => {
    const p: Shown = { shows: "receptors" };
    for (const who of E.PEOPLE) {
      const lines = shapes(p, who.key, "stalks");
      assert.equal(lines.length / 2, who.receptors, who.key);
      assert.equal(
        shapes(p, who.key, "ldl", "particles").length,
        E.USUAL * who.blood,
        who.key,
      );
      // A pit is lower than the surface, which is at 0.35.
      const deep = lines.filter((l, i) => i % 2 === 0 && l[0]![1] < 0.1).length;
      assert.equal(deep, who.pit, who.key);
    }
    const [two, one, none, stray] = E.PEOPLE;
    assert.equal(one.receptors * 2, two.receptors);
    assert.equal(one.blood, 2);
    assert.ok(none.blood >= 6 && none.blood <= 10);
    assert.ok(stray.pit === 0 && stray.receptors === two.receptors);
    // The condition is named beside a cell that has it, and not before.
    assert.doesNotMatch(written({ ...p, step: 0 }), /familial/);
    assert.match(written({ ...p, step: 1 }), /familial/);
  });

  void test("it advises no one, and keeps to how cells do this", () => {
    for (const p of WHOLE) {
      assert.doesNotMatch(
        written(p),
        /virus|statin|\bdrug|medicine|diet|toxin|should|healthy|too high/i,
        name(p),
      );
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.ENDO_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.endoAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = shapes(p, part)
          .flat()
          .reduce(
            (a, q) => Math.min(a, Math.hypot(q[0] - at[0], q[1] - at[1])),
            Infinity,
          );
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches or runs on into another, or into what it is beside, at any whole step", () => {
    for (const p of WHOLE) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = [
        "stalks",
        "particles",
        "hubs",
        "pieces",
        "ring",
        "bits",
        "dots",
        "taken",
        "circles",
        "body",
        ...ROOMS,
      ].flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
          if (b.key === "pieces" && a.key.includes("/pieces")) {
            continue;
          }
          // Two labels side by side are read as one if they are close.
          const gap = b.key.startsWith("/") ? 0.13 : 0;
          assert.ok(
            a.x[1] + gap < b.x[0] ||
              b.x[1] + gap < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${name(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a number outside its range is refused by name, and an absent part says what draws it", () => {
    for (const v of VIEWS) {
      for (const n of [-0.1, last(v) + 0.1]) {
        const [why = ""] = issues(draw(USE, { ...v, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last(v)}.*not ${n}`));
      }
    }
    const [why = ""] = issues(draw(USE, { shows: "ways", cargo: "iron" }));
    assert.match(why, /"cargo" goes with "shows": "trip"/);
    for (const p of WHOLE) {
      const here = drawnKeys(els(p));
      const absent = E.Endocytosis.absent!(
        E.Endocytosis.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(trip|coat|ways|receptors)"/.exec(
          how,
        )![1] as E.EndoView;
        const n = / steps? (\d)/.exec(how)?.[1];
        const there: Shown = {
          shows,
          ...(/and "cargo": "iron"/.test(how) ? { cargo: "iron" } : {}),
          ...(n === undefined || part === "endosome"
            ? part === "endosome"
              ? { step: 7 }
              : {}
            : { step: Number(n) + (part === "carrier" ? 0.65 : 0) }),
        };
        assert.ok(drawnKeys(els(there)).has(part), `${part}: ${how}`);
      }
    }
  });
});
