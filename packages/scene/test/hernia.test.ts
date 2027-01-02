/**
 * What a hernia is (hernia.ts), read back from the drawing: the bulge
 * comes out only where the wall is weak and the belly presses, and goes
 * back after; the trapped loop swells and then loses its blood; every
 * bar is a study's own number, with who was in it; mesh's gain and harm
 * are drawn at one size; and the most urgent help comes first.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as H from "../src/hernia.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, issues, outlines } from "./drawn.ts";

const USE = "Hernia";
type Shown = Partial<H.HerniaBuild>;
const steps = (shows: H.HerniaView, each: number): Shown[] =>
  Array.from({ length: H.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = H.HERNIA_VIEWS.flatMap((v) => steps(v, 1));
const name = (p: Shown): string => JSON.stringify(p);
const els = (p: Shown): Element[] =>
  H.drawHernia({ shows: "bulge", step: 0, ...p });
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const had = drawn.get(name(p)) ?? draw(USE, { ...p }).marks;
  drawn.set(name(p), had);
  return had;
};
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  marks(p)
    .filter((m) => {
      const keys = m.key.split("/");
      return within.every((k) => keys.includes(k));
    })
    .flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] =>
  ps.reduce<[number, number]>(
    ([a, b], q) => [Math.min(a, q[d]), Math.max(b, q[d])],
    [Infinity, -Infinity],
  );
const long = (ps: readonly Vec[], d: 0 | 1): number => {
  const [a, b] = span(ps, d);
  return b - a;
};
const texts = (
  all: readonly Element[],
  at = "",
  plain = 1,
): [string, string, number][] =>
  all.flatMap((e): [string, string, number][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    const seen = plain * (e.opacity ?? 1);
    if (e.kind === "group") {
      return texts(e.children, key, seen);
    }
    return e.kind === "text" ? [[key, String(e.text), seen]] : [];
  });
const written = (p: Shown, under = ""): string =>
  texts(els(p))
    .filter(([k]) => k.includes(under))
    .map(([, s]) => s)
    .join(" ");
/** The one text of this key. */
const exactly = (p: Shown, key: string): string =>
  texts(els(p)).find(([k]) => k.endsWith(`/${key}`))![1];
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const barOf = (p: Shown, ...at: readonly string[]): number =>
  long(shapes(p, ...at).flat(), 0);

/** How long a bar is for each one it counts. */
const per = (p: Shown, n: number, ...at: readonly string[]): number =>
  barOf(p, ...at) / n;

void suite("what a hernia is", { concurrency: false }, () => {
  void test("it comes out only through a weak spot, only as the belly presses, and goes back after", () => {
    const skin = (p: Shown): number =>
      span(shapes(p, "wall", "body").flat(), 0)[1];
    const loop = (p: Shown): number =>
      span(shapes(p, "bowel", "loop").flat(), 0)[1];
    const sac = (p: Shown): number =>
      span(shapes(p, "lining", "body").flat(), 0)[1];
    const rest = { shows: "bulge", step: 0 } as const;
    const muscle = span(shapes(rest, "wall", "muscle").flat(), 0);
    for (const p of steps("bulge", 8)) {
      const now = H.coughAt(p.step!);
      assert.ok(near(now.out, H.outAt(now.pressure, now.weak)), name(p));
      assert.equal(
        exactly(p, "pressure/nowBarN"),
        `${Math.round(now.pressure)}`,
      );
      assert.ok(loop(p) < sac(p), `${name(p)}: bowel is out of its lining`);
      assert.ok(sac(p) < skin(p), `${name(p)}: the lining is out of the skin`);
      if (now.out === 0) {
        assert.ok(near(skin(p), skin(rest)), name(p));
        assert.ok(loop(p) < muscle[0], name(p));
      }
    }
    const [, whole, weak, out, back] = steps("bulge", 1);
    assert.equal(H.coughAt(1).pressure, H.coughAt(3).pressure);
    assert.ok(near(skin(whole!), skin(rest)), "a whole wall gives way");
    assert.equal(shapes(whole!, "wall", "muscle").length, 1);
    assert.equal(shapes(weak!, "wall", "muscle").length, 2);
    assert.ok(skin(out!) > skin(rest) + 0.6);
    assert.ok(loop(out!) > muscle[1] + 0.6, "the loop isn't through the wall");
    assert.ok(near(skin(back!), skin(rest)));
    assert.equal(shapes(back!, "wall", "muscle").length, 2);
  });

  void test("the pressures are as long as they are, and with who had them", () => {
    const p = { shows: "bulge", step: 3 } as const;
    const one = per(p, 20, "pressure", "standing");
    for (const r of H.PRESSURE) {
      assert.ok(near(per(p, r.n, "pressure", r.key), one, 1e-4), r.key);
    }
    assert.match(written(p), /20 healthy people aged 18 to 30 \(Cobb 2005\)/);
    assert.match(written(p), /only makes one show.*not of the other/);
  });

  void test("a trapped loop is pinched, swells, and only then goes dark, its artery cut at the gap", () => {
    const tall = (p: Shown): number =>
      long(
        shapes(p, "bowel", "loop")
          .flat()
          .filter(([x]) => x > -3.95),
        1,
      );
    const artery = (p: Shown): number =>
      span(shapes(p, "bowel", "artery").flat(), 0)[1];
    const plain = (p: Shown): number =>
      marks(p).find((m) => m.key.endsWith("/bowel/dark"))?.opacity ?? 0;
    const [slides, stuck, swells, starves] = steps("trapped", 1);
    assert.ok(tall(swells!) > tall(stuck!) + 0.08);
    assert.ok(near(tall(swells!), tall(starves!), 0.02));
    assert.equal(plain(slides!), 0);
    assert.equal(plain(stuck!), 0);
    assert.ok(plain(swells!) > 0 && plain(swells!) < 0.5);
    assert.ok(near(plain(starves!), 1));
    const gap = span(shapes(slides!, "wall", "muscle").flat(), 0);
    assert.ok(artery(swells!) > gap[1]);
    assert.ok(artery(starves!) < gap[1]);
    let last = 1;
    for (const p of steps("trapped", 8)) {
      const h = H.heldAt(p.step!);
      assert.ok(h.blood <= last, name(p));
      assert.ok(h.swollen === 0 || h.stuck === 1, name(p));
      assert.ok(h.blood === 1 || h.swollen === 1, name(p));
      last = h.blood;
    }
    assert.match(written(slides!), /as little as 6 hours \(Merck Manual\)/);
    assert.match(written(slides!), /5 of 100 repairs.*36 of 100 of femoral/);
  });

  void test("in the groin the way closes behind the testicle, or stays open and bowel follows", () => {
    const [before, after, open] = steps("groin", 1);
    const spot = (p: Shown): number =>
      span(shapes(p, "testicle", "body").flat(), 1)[0];
    const wall = span(shapes(before!, "groinWall", "body").flat(), 1);
    assert.ok(spot(before!) > wall[0], "it doesn't begin in the belly");
    assert.ok(spot(after!) < wall[0], "it doesn't leave the belly");
    assert.ok(near(spot(after!), spot(open!)));
    assert.equal(H.passageAt(1).open, 0);
    assert.equal(H.passageAt(2).open, 1);
    assert.equal(shapes(after!, "follows").length, 0);
    assert.ok(shapes(open!, "follows", "body").length > 0);
    for (const [p, rows, who] of [
      [after!, H.LIFETIME, /30,675 repairs \(Primatesta 1996\)/],
      [open!, H.PASSAGE, /337 adults.*Netherlands.*van Veen 2007/],
    ] as const) {
      for (const r of rows) {
        const share = barOf(p, r.key) / barOf(p, `${r.key}Whole`);
        assert.ok(near(share, r.n / 100, 1e-3), r.key);
      }
      assert.match(written(p), who);
    }
  });

  void test("the hiatal one is told apart: the stomach's top goes above the diaphragm, and no bulge is claimed", () => {
    const [usual, slid] = steps("hiatal", 1);
    const top = (p: Shown): number =>
      span(shapes(p, "slid", "ring").flat(), 1)[1];
    const gap = span(shapes(usual!, "diaphragm", "body").flat(), 1)[1];
    assert.ok(top(usual!) < gap && top(slid!) > gap);
    const said = written(slid!);
    assert.match(said, /a different thing/);
    assert.match(said, /no bulge to see or feel/);
    assert.match(
      said,
      /squeezes, crushes or presses\? It can be a heart attack\. Call the emergency number now/,
    );
    assert.match(
      written({ shows: "where", step: 1 }),
      /herniated disc isn't one of these/,
    );
  });

  void test("the most urgent help comes first, whole at every step, and no view says to push one back", () => {
    for (const p of steps("help", 2)) {
      const said = written(p);
      const at = [
        /Very bad belly pain, or sudden or severe pain at the bulge/,
        /Vomiting or feeling sick.*pass gas or have a bowel movement/,
        /suddenly larger, changes color, or no longer goes back/,
        /Fever, shivering or sudden confusion/,
        /Any other pain in or around the hernia, a bloated belly, or constipation/,
        /See a doctor/,
        /A new lump or bulge/,
        /In a baby, a bulge in the groin.*needs a doctor soon/,
      ].map((r) => said.search(r));
      assert.ok(!at.includes(-1), at.join());
      assert.deepEqual(
        at,
        at.toSorted((a, b) => a - b),
      );
    }
    const y = ["cantWait", "urgent", "doctor"].map(
      (k) => span(shapes({ shows: "help", step: 2 }, k, "paper").flat(), 1)[1],
    );
    assert.ok(y[0]! > y[1]! && y[1]! > y[2]!);
    for (const p of STATES) {
      assert.match(
        written(p, "/goNow"),
        p.shows === "hiatal"
          ? /Call the emergency number now/
          : /belly pain, vomiting, or a bulge that is stuck.*Go to an emergency room now/,
        name(p),
      );
      assert.doesNotMatch(
        written(p),
        /\b(push|press|massage|ease|gently)\b[^.]*\bback\b/i,
        name(p),
      );
    }
  });

  void test("words on a card are at full strength at every step", () => {
    for (const p of [...steps("help", 4), ...steps("trapped", 4)]) {
      for (const [key, , seen] of texts(els(p))) {
        assert.equal(seen, 1, `${name(p)} ${key}`);
      }
    }
  });

  void test("watching and repairing are compared by the trials' own numbers, in whom they were", () => {
    const [two, later] = steps("wait", 1);
    for (const [p, rows] of [
      [two!, H.PAINED],
      [later!, H.LATER],
    ] as const) {
      for (const r of rows) {
        const share = barOf(p, r.key) / barOf(p, `${r.key}Whole`);
        assert.ok(near(share, r.n / 100, 1e-3), r.key);
      }
      assert.match(written(p), /say nothing of women, or of femoral hernias/);
    }
    assert.match(written(two!), /720 men.*could be chance/);
    assert.match(written(two!), /1 of 364 men.*10 of 255 men/);
    assert.match(written(later!), /38 of 100.*compared with 18 of 100/);
  });

  void test("what mesh gains and what it harms are drawn at one size, the unsure one marked", () => {
    const p = { shows: "results", step: 0 } as const;
    const axis = span(shapes(p, "meshFor", "axis").flat(), 0);
    const mid = (axis[0] + axis[1]) / 2;
    const one = per(p, H.perThousand(H.MESH[0].one), "meshFor", H.MESH[0].key);
    for (const r of H.MESH) {
      const n = H.perThousand(r.one);
      assert.ok(near(per(p, n, "meshFor", r.key), one, 1e-4), r.key);
      const [x0, x1] = span(shapes(p, "meshFor", r.key).flat(), 0);
      assert.ok(r.more ? near(x0, mid, 0.02) : near(x1, mid, 0.02), r.key);
      assert.equal(exactly(p, `meshFor/${r.key}N`), `${n}`);
    }
    assert.match(written(p), /infected wound \(unsure\)/);
    assert.match(written(p), /25 trials of 6,293 adults.*Lockhart 2018/);
  });

  void test("open and keyhole surgery, and mesh and stitches, have each trial's numbers and people", () => {
    const [, ways, returns] = steps("results", 1);
    const rows: readonly [Shown, string, number][] = [
      ...H.WAYS.flatMap((w): [Shown, string, number][] => [
        [ways!, `${w.key}Open`, w.open],
        [ways!, `${w.key}Keyhole`, w.keyhole],
      ]),
      ...H.RETURNS.flatMap((w): [Shown, string, number][] => [
        [returns!, `${w.key}Mesh`, w.mesh],
        [returns!, `${w.key}Stitches`, w.stitches],
      ]),
    ];
    for (const [p, key, n] of rows) {
      assert.ok(near(per(p, n, key), 0.1, 1e-4), key);
    }
    assert.match(written(ways!), /1,370 men in Sweden \(Eklund 2010\)/);
    assert.match(
      written(ways!),
      /1,696 US veterans \(Neumayer 2004\), another/,
    );
    assert.match(written(ways!), /10 to 12 of 100/);
    assert.match(
      written(returns!),
      /300 adults.*Kaufmann 2018.*154 people.*Luijendijk 2000/,
    );
    for (const p of steps("results", 1)) {
      assert.match(written(p), /no one's own chance/);
    }
  });

  void test("no words touch, none leaves its card, and nothing runs past the edge", () => {
    for (const p of [
      ...steps("bulge", 8),
      ...steps("groin", 8),
      ...steps("trapped", 4),
    ]) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
    }
    for (const p of STATES) {
      assert.deepEqual(issues(draw(USE, { ...p })), [], name(p));
      const words = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => `${m.key}/`.includes(`${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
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
        const card = /\/(cantWait|urgent|doctor)\//.exec(a.key)?.[1];
        if (card !== undefined) {
          const on = shapes(p, card, "paper").flat();
          assert.ok(
            a.x[1] < span(on, 0)[1] - 0.05 && a.y[0] > span(on, 1)[0] + 0.04,
            `${name(p)}: ${a.key} leaves its card`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const shows of H.HERNIA_VIEWS) {
      for (const n of [-0.1, H.LAST[shows] + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${H.LAST[shows]}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = H.Hernia.absent!(H.Hernia.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = /"shows": "(\w+)"/.exec(how)![1] as H.HerniaView;
        const n = Number(/(?:at|from) step ([\d.]+)/.exec(how)?.[1] ?? 0);
        assert.ok(
          drawnKeys(els({ shows, step: n })).has(part),
          `${part}: ${how}`,
        );
      }
    }
  });
});
