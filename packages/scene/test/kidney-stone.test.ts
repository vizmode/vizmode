/**
 * Kidney stones (kidney-stone.ts): every bit of salt is somewhere, and
 * counted where it is drawn; urine backs up behind the stone and nowhere
 * else; and each dot, bar and share is what the study cited found.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as K from "../src/kidney-stone.ts";
import type { Mark } from "../src/mark.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "KidneyStone";
type Shown = Partial<K.StoneBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => K.LAST[p.shows ?? "passes"];
const steps = (shows: K.StoneView, each: number): Shown[] =>
  along(0, K.LAST[shows], K.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const WHOLE = K.STONE_VIEWS.flatMap((v) => steps(v, 1));
const ALL = K.STONE_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): K.StoneBuild => ({
  shows: "passes",
  step: K.DRAWN_AT[p.shows ?? "passes"],
  ...p,
});
const els = (p: Shown): Element[] => K.drawStone(build(p));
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
const wide = (p: Shown, ...key: readonly string[]): number => {
  const [a, b] = span(shapes(p, ...key).flat(), 0);
  return b - a;
};

void suite("kidney stones", { concurrency: false }, () => {
  void test("every pair that has come is in a duct, the cup or the stone, or has been carried off", () => {
    let before = K.ledger(0);
    for (const step of along(0, 5, 500)) {
      const p = { shows: "forms", step } as const;
      const n = K.ledger(step);
      assert.equal(n.duct + n.cup + n.stone + n.gone, n.all, name(p));
      assert.ok(n.all >= before.all && n.stone >= before.stone, name(p));
      assert.ok(n.gone >= before.gone && n.all <= K.UNITS, name(p));
      before = n;
      if (Math.round(step * 100) % 20 !== 0) {
        continue;
      }
      for (const k of ["duct", "cup", "stone", "gone", "all"] as const) {
        assert.equal(number(p, k), n[k], `${name(p)} ${k}`);
      }
      for (const kind of ["calcium", "oxalate"]) {
        assert.equal(
          middles(p, "dissolved", kind).length,
          n.duct + n.cup,
          name(p),
        );
        assert.equal(middles(p, "stone", kind).length, n.stone, name(p));
      }
    }
    assert.deepEqual(K.ledger(5), {
      all: K.UNITS,
      duct: 3,
      cup: 10,
      stone: K.IN_STONE,
      gone: 21,
    });
    assert.equal(
      K.ledger(2).stone,
      0,
      "nothing settles before there is a patch",
    );
  });

  void test("what is dissolved is in urine, and what is in the stone is inside it", () => {
    for (const step of along(0, 5, 50)) {
      const p = { shows: "forms", step } as const;
      const rooms = [
        ...shapes(p, "cup", "inside"),
        ...shapes(p, "papilla", "ducts"),
      ];
      const [papilla] = shapes(p, "papilla", "body");
      const ducts = shapes(p, "papilla", "ducts");
      for (const u of K.units(step)) {
        if (u.where === "stone") {
          const [body] = shapes(p, "stone", "body");
          assert.ok(insidePolygon(body!, u.at), `${name(p)}: ${u.at.join()}`);
        } else {
          assert.ok(
            rooms.some((r) => insidePolygon(r, u.at)),
            `${name(p)}: ${u.at.join()} is in no urine`,
          );
        }
        if (u.where === "cup" && Number.isInteger(step)) {
          assert.ok(!insidePolygon(papilla!, u.at), name(p));
        }
        if (u.where === "duct") {
          assert.ok(
            ducts.some((d) => insidePolygon(d, u.at)),
            `${name(p)}: ${u.at.join()} is outside its duct`,
          );
        }
      }
    }
  });

  void test("no two pairs lie on one another at a whole step, nor a loose one on the stone", () => {
    for (const p of steps("forms", 1)) {
      const all = K.units(p.step!).filter((u) => u.where !== "gone");
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const least = a.where === "stone" && b.where === "stone" ? 0.09 : 0.2;
          assert.ok(
            apart(a.at, b.at) > least,
            `${name(p)}: ${a.at.join()} is on ${b.at.join()}`,
          );
        }
        if (a.where === "cup") {
          for (const body of shapes(p, "stone", "body")) {
            assert.ok(!insidePolygon(body, a.at), name(p));
          }
        }
      }
    }
  });

  void test("the stone grows with what is in it, held to the papilla until it comes loose", () => {
    let had = 0;
    for (const step of along(2.4, 4, 16)) {
      const p = { shows: "forms", step } as const;
      const body = shapes(p, "stone", "body")[0];
      if (body === undefined) {
        assert.equal(K.ledger(step).stone, 0);
        continue;
      }
      const tall = span(body, 1)[1] - span(body, 1)[0];
      assert.ok(tall >= had - 1e-9, name(p));
      had = tall;
      const [papilla] = shapes(p, "papilla", "body");
      assert.ok(
        body.some((q) => insidePolygon(papilla!, q)),
        `${name(p)} touches it`,
      );
    }
    const loose = shapes({ shows: "forms" }, "stone", "body")[0]!;
    const tip = shapes({ shows: "forms" }, "papilla", "body")[0]!;
    assert.ok(loose.every((q) => !insidePolygon(tip, q)));
  });

  void test("urine backs up only while the stone sticks, and only behind it", () => {
    /** How far apart the ureter's sides are, so far down it. */
    const across = (t: number): number[] => {
      const side = K.tract(t).inside[0]!;
      const n = side.length;
      return Array.from({ length: Math.floor(n / 2) }, (_, i) =>
        apart(side[i]!, side[n - 1 - i]!),
      );
    };
    const usual = across(0);
    for (const step of along(0, 6, 60)) {
      const now = across(step);
      const wider = now.map((w, i) => w - usual[i]!);
      if (K.held(step) === 0) {
        assert.ok(
          wider.every((d) => Math.abs(d) < 1e-9),
          `${step}: wide with nothing held back`,
        );
      }
      assert.ok(
        wider.every((d) => d > -1e-9),
        `${step}`,
      );
    }
    for (const step of [2, 4]) {
      assert.equal(K.held(step), 1);
      const at = K.stonePlace(step).at;
      const side = K.tract(step).inside[0]!;
      const n = side.length;
      const now = across(step);
      for (const [i, w] of now.entries()) {
        const here: Vec = [
          (side[i]![0] + side[n - 1 - i]![0]) / 2,
          (side[i]![1] + side[n - 1 - i]![1]) / 2,
        ];
        if (apart(here, at) < 0.4) {
          continue;
        }
        const below = here[1] < at[1] || here[0] > at[0] + 0.3;
        assert.ok(
          below ? Math.abs(w - usual[i]!) < 1e-6 : w > usual[i]! + 0.1,
          `${step}: ${w} against ${usual[i]!} at ${here.join()}`,
        );
      }
    }
    for (const step of [0, 1, 3, 5, 6]) {
      assert.equal(K.held(step), 0);
    }
  });

  void test("the pressure, the close-up and what is said go with what is held back", () => {
    for (const step of along(0, 6, 120)) {
      const p = { step };
      const share = wide(p, "pressure", "fill") / wide(p, "pressure", "track");
      assert.ok(Math.abs(share - (0.18 + 0.67 * K.held(step))) < 1e-6, name(p));
      assert.equal(
        /pain, often/.test(written(p, "felt")),
        K.held(step) > 0.5,
        `${name(p)}: ${written(p, "felt")}`,
      );
      // Never the arrows of both.
      assert.ok(
        of(p, "closeUp", "flow").length === 0 ||
          of(p, "closeUp", "push").length === 0,
        name(p),
      );
    }
    for (const step of [2, 4]) {
      assert.equal(of({ step }, "closeUp", "flow").length, 0);
      assert.ok(of({ step }, "closeUp", "push").length > 0);
    }
  });

  void test("the stone stays in urine all the way out, and the close-up's stone inside its walls", () => {
    let was = -1;
    for (const step of along(0, 6, 120)) {
      const { at, far } = K.stonePlace(step);
      assert.ok(far >= was, `${step} goes back`);
      was = far;
      assert.ok(
        K.tract(step).inside.some((r) => insidePolygon(r, at)),
        `${step}: ${at.join()}`,
      );
      const [x] = middle(shapes({ step }, "closeUp", "stone", "body").flat());
      const [a, b] = span(shapes({ step }, "closeUp", "walls").flat(), 0);
      assert.ok(x > a && x < b, `${step}`);
    }
  });

  void test("94 stones lie where the scans had them, most in two places", () => {
    assert.deepEqual(
      K.FOUND.map((f) => f.n),
      [10, 22, 1, 4, 57],
    );
    const p = { shows: "places" } as const;
    assert.equal(middles(p, "found", "stones").length, 94);
    for (const f of K.FOUND) {
      assert.ok(written(p, `${f.key}Of`).startsWith(`${f.n} of 94`));
    }
    // The shares that were published.
    assert.deepEqual(
      K.FOUND.map((f) => Math.round((1000 * f.n) / 94) / 10),
      [10.6, 23.4, 1.1, 4.3, 60.6],
    );
    assert.equal(of({ shows: "places", step: 0 }, "found").length, 0);
    assert.equal(K.FOUND.filter((f) => f.taught).length, 3);
  });

  void test("392 stones by width, each once, and as many passed as were counted", () => {
    const sum = (k: "n" | "passed"): number =>
      K.WIDTHS.reduce((n, w) => n + w[k], 0);
    assert.deepEqual([sum("n"), sum("passed")], [392, 312]);
    for (const step of [0, 1]) {
      const p = { shows: "sizes", step } as const;
      for (const w of K.WIDTHS) {
        assert.equal(middles(p, w.key, "passed").length, w.passed);
        assert.equal(middles(p, w.key, "stayed").length, w.n - w.passed);
      }
    }
    const shares = K.WIDTHS.map((w) =>
      written({ shows: "sizes" }, `${w.key}Share`),
    );
    assert.deepEqual(shares, ["98%", "98%", "81%", "65%", "33%", "9%"]);
    assert.equal(of({ shows: "sizes", step: 0 }, "shares").length, 0);
  });

  void test("395 people had quiet stones, and 81 of them symptoms", () => {
    const p = { shows: "pain", step: 0 } as const;
    assert.equal(middles(p, "people", "some").length, 81);
    assert.equal(middles(p, "people", "none").length, 395 - 81);
    assert.equal(of(p, "blocked").length + of(p, "evidence").length, 0);
  });

  void test("the same salt is in twice the urine, and each trial's bars are its shares", () => {
    const p = { shows: "water" } as const;
    const tall = (k: string): number => {
      const [a, b] = span(shapes(p, k, "urine").flat(), 1);
      return b - a;
    };
    assert.ok(Math.abs(tall("more") - 2 * tall("less")) < 1e-6);
    assert.ok(
      Math.abs(wide(p, "more", "urine") - wide(p, "less", "urine")) < 1e-6,
    );
    for (const k of ["less", "more"]) {
      const salt = shapes(p, k, "salt").map(middle);
      const [urine] = shapes(p, k, "urine");
      assert.equal(salt.length, K.SALT);
      assert.ok(
        salt.every((q) => insidePolygon(urine!, q)),
        k,
      );
    }
    for (const T of K.TRIALS) {
      for (const [j, a] of T.arms.entries()) {
        const share = wide(p, T.key, `share${j}`) / wide(p, T.key, `track${j}`);
        assert.ok(Math.abs(share - a.again / a.n) < 1e-6, T.key);
      }
    }
    assert.match(written(p, "/first/"), /12 of 99, 12%.*27 of 100, 27%/);
    assert.match(written(p, "/second/"), /154 of 826, 19%.*165 of 832, 20%/);
    assert.equal(of({ shows: "water", step: 2 }, "second").length, 0);
  });

  void test("nothing jumps from one hundredth of a step to the next", () => {
    for (const step of along(0, 5, 500).slice(1)) {
      const [a, b] = [K.units(step - 0.01), K.units(step)];
      for (const [i, u] of a.entries()) {
        const next = b[i]!;
        assert.ok(
          apart(u.at, next.at) < 0.45,
          `${step}: ${u.at.join()} to ${next.at.join()}`,
        );
      }
    }
    for (const step of along(0, 6, 600).slice(1)) {
      const [a, b] = [K.stonePlace(step - 0.01), K.stonePlace(step)];
      assert.ok(apart(a.at, b.at) < 0.15, `${step}`);
      const [c, d] = [K.closeUp(step - 0.01), K.closeUp(step)];
      assert.ok(apart(c.at, d.at) < 0.1, `${step}`);
      assert.ok(Math.abs(c.above - d.above) < 0.05, `${step}`);
    }
  });

  void test("each note comes with the study or thing it is about, and none advises", () => {
    for (const p of WHOLE) {
      assert.doesNotMatch(
        written(p),
        /should|you\b|your\b|medicine|\bdrug|diet|spinach|doctor|see a |wait\b|safe\b|need to/i,
        name(p),
      );
    }
    const said = (step: number): string => written({ step });
    assert.match(said(2), /15 people/);
    assert.match(said(4), /57 of the stones/);
    assert.match(said(6), /312 of 392/);
    // What is known mostly from animals and dishes says so.
    assert.match(written({ shows: "forms" }), /animals and cells in dishes/);
    assert.match(written({ shows: "forms", step: 2 }), /debated/);
    assert.match(written({ shows: "pain" }), /laboratory.*Still open/);
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = K.STONE_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(K.stoneAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        const close = shapes(p, part)
          .flat()
          .reduce((a, q) => Math.min(a, apart(q, at)), Infinity);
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
        "calcium",
        "oxalate",
        "stones",
        "salt",
        "passed",
        "stayed",
        "some",
        "none",
        "rings",
        "stone",
      ].flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      for (const [i, a] of boxes.entries()) {
        for (const b of [...boxes.slice(i + 1), ...loose]) {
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

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of K.STONE_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of WHOLE) {
      const here = drawnKeys(els(p));
      const absent = K.KidneyStone.absent!(
        K.KidneyStone.props.parse(p),
        {} as never,
      );
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"(passes|forms|places|sizes|pain|water)"/.exec(
          how,
        )![1] as K.StoneView;
        const n = /"[^"]*" (?:at|from) step (\d)/.exec(how)?.[1];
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
