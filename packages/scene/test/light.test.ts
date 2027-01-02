/**
 * Light and color (light.ts, light-optics.ts): every ray keeps Snell's law
 * or the mirror's; the sky's blue and the screen's yellow are those that
 * were published; the bows are where they are seen; a lens's rays meet;
 * and the photons land as the wave has it.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { formatColor } from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { type Mark, markBox } from "../src/mark.ts";
import * as M from "../src/light.ts";
import * as O from "../src/light-optics.ts";
import * as S from "../src/light-scene.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Light";
type Shown = Partial<M.LightBuild>;
const last = (p: Shown): number => M.LAST[p.shows ?? "spectrum"];
const steps = (shows: M.LightView, each: number): Shown[] =>
  Array.from({ length: M.LAST[shows] * each + 1 }, (_, i) => ({
    shows,
    step: i / each,
  }));
const STATES = M.LIGHT_VIEWS.flatMap((v) => steps(v, 1));
const ALL = M.LIGHT_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): M.LightBuild => ({
  shows: "spectrum",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => M.drawLight(build(p));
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
const DEG = Math.PI / 180;
const angle = (a: Vec, b: Vec): number =>
  Math.acos((a[0] * b[0] + a[1] * b[1]) / Math.hypot(...a) / Math.hypot(...b)) /
  DEG;
const from = (a: Vec, b: Vec): Vec => [b[0] - a[0], b[1] - a[1]];
/** The corners of each line in a part. */
const lineOf = (p: Shown, key: string): Vec[][] =>
  of(p, key).flatMap((m) =>
    m.path.map(({ pts }) =>
      Array.from({ length: (pts.length - 2) / 6 + 1 }, (_, i): Vec => [
        pts[i * 6]!,
        pts[i * 6 + 1]!,
      ]),
    ),
  );

void suite("light and color", { concurrency: false }, () => {
  void test("the whole spectrum is one scale of 50 doublings, and what we see is less than one", () => {
    const ends = M.KINDS.map((k) => M.doublingOf(k.to));
    assert.ok(near(ends.at(-1)!, M.DOUBLINGS, 1e-9));
    assert.ok(ends.every((e, i) => i === 0 || e > ends[i - 1]!));
    const seen = M.doublingOf(7e-7) - M.doublingOf(4e-7);
    assert.ok(seen > 0.8 && seen < 1, String(seen));
    const wide = size(0, { shows: "spectrum", step: 1 }, "visibleSlice");
    assert.ok(near(wide / 14.9, seen / M.DOUBLINGS, 0.002), String(wide));
    assert.ok(near(size(0, { step: 2 }, "hue0") * 90, 14.2, 1.3));
    // The two waves are to one scale, 700 to 400.
    assert.match(written({ step: 0 }), /1,400 red waves/);
    assert.equal(Math.floor(1e6 / 700 / 100) * 100, 1400);
  });

  void test("the colors run from violet to red, and darken where the eye answers less", () => {
    const rgb = (nm: number): number[] =>
      [1, 3, 5].map((i) => parseInt(O.colorAt(nm).slice(i, i + 2), 16));
    const [, , b] = rgb(450);
    assert.ok(b! > rgb(450)[0]! && b! > rgb(450)[1]!);
    assert.ok(rgb(530)[1]! > rgb(530)[0]! && rgb(530)[1]! > rgb(530)[2]!);
    assert.ok(rgb(650)[0]! > 200 && rgb(650)[1]! < 40);
    assert.ok(Math.max(...rgb(700)) < Math.max(...rgb(640)));
    assert.ok(Math.max(...rgb(400)) < Math.max(...rgb(440)));
    assert.match(written({ step: 2 }), /out of its reach/);
  });

  void test("the sky's light does to the eye what Smith's pale blue does, and isn't violet", () => {
    const match = M.matched();
    M.skyMatch.sky.forEach((v, i) =>
      assert.ok(near(match[i]! / v, 1, 0.015), String(match[i]! / v)),
    );
    assert.ok(M.skyMatch.blue > 0 && M.skyMatch.white > 0);
    // Of every pure color, Smith's blue needs the least correction.
    const even = O.conesOf(() => 1);
    const off = (nm: number): number => {
      const [l, m, s] = O.conesAt(nm);
      const [L, N, S] = M.skyMatch.sky;
      const d = l * even[2] - even[0] * s;
      const blue = (L * even[2] - even[0] * S) / d;
      const white = (l * S - L * s) / d;
      return blue < 0 ? Infinity : Math.abs(blue * m + white * even[1] - N);
    };
    const best = Array.from({ length: 31 }, (_, i) => 455 + i).reduce((a, c) =>
      off(c) < off(a) ? c : a,
    );
    assert.ok(near(best, 474, 2), String(best));
    assert.match(written({ shows: "sky", step: 2 }), /474 nm/);
    // Violet is turned aside more than blue, as it says.
    assert.ok(O.airDepth(410) > O.airDepth(450));
    assert.ok(O.sunlight(410) < O.sunlight(450));
  });

  void test("air turns aside what was published, and the numbers said are its own", () => {
    assert.ok(near(O.airDepth(450), 0.22111, 2e-5));
    assert.ok(near(O.airDepth(650), 0.049188, 2e-5));
    assert.ok(near(O.airDepth(560), 0.090188, 2e-5));
    assert.ok(near(O.airDepth(450) / O.airDepth(650), 4.5, 0.01));
    const half = O.airDepth(350) / O.airDepth(700);
    assert.ok(half > 16 && half < 18, String(half));
    assert.equal(Math.round(M.SUNSET_AIR), 38);
    const left = O.passed(M.SUNSET_AIR, M.SUNSET_OZONE);
    assert.ok(near(left(700) / O.sunlight(700), 0.25, 0.025));
    assert.ok(near(O.sunlight(450) / left(450), 4400, 60));
    // The red is what is left, and the blue what was turned.
    const red = M.skyColumns(3);
    const blue = M.skyColumns(1);
    assert.ok(red.at(-1)! > 10 * red[8]!);
    assert.ok(blue[2]! > 5 * blue.at(-1)!);
  });

  void test("a day's sky pales toward the horizon, and a dusk's goes from orange to blue", () => {
    const rgb = (light: O.Light): number[] =>
      [1, 3, 5].map((i) => parseInt(O.colorOf(light).slice(i, i + 2), 16));
    // Overhead it is what the air turns aside, and at the horizon near white.
    const [high, low] = [rgb(O.dayAt(90, 89)), rgb(O.dayAt(1))];
    assert.ok(high[2]! - high[0]! > 100 && low[2]! - low[0]! < 40);
    const [glow, above] = [rgb(O.duskAt(0.5)), rgb(O.duskAt(40))];
    assert.ok(glow[0]! > glow[2]! + 150 && above[2]! > above[0]! + 40);
    // Ozone takes in orange light, most near 600 nm, and is 300 Dobson units.
    assert.ok(near(O.ozoneDepth(600), 0.0405, 0.001));
    assert.ok(O.ozoneDepth(600) > 20 * O.ozoneDepth(450));
    // A level way out of the air crosses far more of both than straight up.
    assert.ok(near(O.SUNSET[0], 35.5, 1) && near(O.SUNSET[1], 10, 1));
  });

  void test("the sky isn't the sea's reflection: it is blue over a desert, and black on the Moon", () => {
    const p: Shown = { shows: "sky", step: 4 };
    const skyOf = (part: string): string =>
      JSON.stringify(
        ((m) => m.fillGradient?.stops ?? m.fill)(of(p, part, "skyAbove")[0]!),
      );
    assert.equal(skyOf("desert"), skyOf("seaToo"));
    assert.notEqual(skyOf("moonSky"), skyOf("desert"));
    assert.match(written(p, "subtitle"), /doesn't get its blue from the sea/);
  });

  void test("every ray in a drop keeps both laws, and none comes back wider than its bow", () => {
    for (const nm of [410, 550, 650]) {
      const n = O.water(nm);
      for (const high of [0.1, 0.5, 0.86, 0.97]) {
        for (const bounces of [1, 2]) {
          const { at, out } = O.throughDrop(high, nm, bounces);
          const legs = at.slice(1).map((q, i) => from(at[i]!, q));
          assert.ok(at.every((q) => near(Math.hypot(...q), 1)));
          const inner = angle(legs[0]!, [-at[0]![0], -at[0]![1]]);
          assert.ok(near(Math.sin(inner * DEG) * n, high), `${nm} ${high}`);
          legs.forEach((leg, i) => {
            assert.ok(near(angle(leg, at[i + 1]!), inner, 1e-5));
          });
          assert.ok(
            near(Math.sin(angle(out, at.at(-1)!) * DEG), high, 1e-6),
            "it leaves as it came",
          );
        }
      }
      const seen = Array.from({ length: 999 }, (_, i) =>
        O.seenAt(O.throughDrop((i + 1) / 1000, nm, 1)),
      );
      assert.ok(near(Math.max(...seen), O.bowAt(nm, 1), 1e-3));
      const wider = Array.from({ length: 400 }, (_, i) =>
        O.seenAt(O.throughDrop(0.6 + i / 1000, nm, 2)),
      );
      assert.ok(Math.min(...wider) >= O.bowAt(nm, 2) - 1e-6);
    }
  });

  void test("the bows are at 41 to 42 and 50 to 53 degrees, and the second has its colors turned over", () => {
    assert.equal(Math.round(O.bowAt(650, 1)), 42);
    assert.equal(Math.round(O.bowAt(410, 1)), 41);
    assert.ok(O.bowAt(650, 1) > O.bowAt(410, 1));
    assert.ok(O.bowAt(650, 2) < O.bowAt(410, 2));
    assert.ok(O.bowAt(680, 2) > 50 && O.bowAt(405, 2) < 53.6);
    // The light is added up with no angle put in, and lies where the rule has it.
    const light = O.bowLight();
    const at = (c: 0 | 1 | 2, from: number, to: number): number => {
      const k = Array.from({ length: (to - from) / O.BOW_EACH }, (_, n) =>
        Math.round(from / O.BOW_EACH + n),
      );
      return (
        k.reduce((a, b) => (light[b]![c] > light[a]![c] ? b : a)) * O.BOW_EACH
      );
    };
    assert.ok(near(at(0, 35, 46), O.bowAt(620, 1), 0.3), String(at(0, 35, 46)));
    assert.ok(at(2, 35, 46) < at(1, 35, 46) && at(1, 35, 46) < at(0, 35, 46));
    assert.ok(at(2, 48, 58) > at(1, 48, 58) && at(1, 48, 58) > at(0, 48, 58));
    // No light between, some inside, and the second bow fainter.
    const red = (deg: number): number =>
      light[Math.round(deg / O.BOW_EACH)]![0];
    assert.ok(near(red(46), 0, 1e-12) && red(30) > 0);
    assert.ok(red(at(0, 35, 46)) > 4 * red(at(0, 48, 58)));
    // And it is drawn where it is, over its land.
    for (const [step, v] of [
      [0, M.BOW_VIEWS.wide],
      [5, M.BOW_VIEWS.less],
    ] as const) {
      const p: Shown = { shows: "rainbow", step };
      for (const part of ["firstBow", "secondBow"]) {
        const g = of(p, part)[0]!.fillGradient!;
        assert.equal(g.kind, "radial", part);
        const [x, y] = span(shapes(p, part).flat(), 1);
        assert.ok(near(x, v.ground, 1e-3) && y > v.ground + 1, part);
      }
      const shown = S.bowShades();
      const most = shown
        .filter(([a]) => a < 46)
        .reduce((a, b) => (b[2] > a[2] ? b : a))[0];
      assert.ok(most > 41 && most < 42.5, String(most));
    }
  });

  void test("each drop sends the eye only the color whose angle it is at", () => {
    const p: Shown = { shows: "rainbow", step: 3 };
    const lit = new Set(
      marks(p)
        .filter((m) => /litDrop/.test(m.key))
        .map((m) => m.key),
    );
    assert.ok(lit.size >= 20, String(lit.size));
    for (const key of lit) {
      const ps = marks(p)
        .filter((m) => m.key === key)
        .flatMap((m) => outlines(m).flat());
      const [x, y] = [span(ps, 0), span(ps, 1)];
      const a =
        Math.atan2(
          (y[0] + y[1]) / 2 - M.LOOK.eye[1],
          (x[0] + x[1]) / 2 - M.LOOK.eye[0],
        ) / DEG;
      assert.ok(a > O.bowAt(405, 1) - 0.1 && a < O.bowAt(680, 1) + 0.1, key);
    }
  });

  void test("the straw's light bends by Snell's law, and its foot seems where two near rays cross", () => {
    const { foot, eye } = M.STRAW;
    const [deep, far, high] = [0.35 - foot[1], eye[0] - foot[0], eye[1] - 0.35];
    const x = O.leavesAt(deep, far, high);
    const below = x / Math.hypot(x, deep);
    const above = (far - x) / Math.hypot(far - x, high);
    assert.ok(near(above / below, O.water(589), 1e-6));
    const seems = M.strawSeems(foot);
    assert.ok(seems[1] > foot[1] && seems[1] < 0.35);
    // It lies on the ray to the eye, carried back.
    const leaves: Vec = [foot[0] + x, 0.35];
    assert.ok(near(angle(from(seems, leaves), from(leaves, eye)), 0, 1e-3));
    // From right above it is three quarters as deep.
    assert.ok(near(O.seemsAt(2, 1e-3, 1)[1] / 2, 0.75, 0.001));
  });

  void test("light is slower in water by its index, and past the critical angle none gets out", () => {
    const said = written({ shows: "bending", step: 1 });
    assert.match(said, /299,700/);
    assert.equal(Math.round(M.SPEED / O.water(589) / 100), 2248);
    assert.match(said, /224,800/);
    assert.ok(near(1 - 1 / O.water(589), 0.25, 0.001));
    assert.ok(near(M.CRITICAL, 48.6, 0.05));
    for (const a of M.RISES) {
      const d: Vec = [Math.sin(a * DEG), Math.cos(a * DEG)];
      const out = O.bend(d, [0, -1], O.water(589));
      assert.equal(out === undefined, a > M.CRITICAL, String(a));
      if (out !== undefined) {
        assert.ok(near(out[0], O.water(589) * d[0]));
      }
    }
  });

  void test("the prism bends violet most and red least, at both its faces by Snell's law", () => {
    const turn = (nm: number): number => {
      const { out } = M.throughPrism(nm);
      return angle(out, [Math.cos(34 * DEG), Math.sin(34 * DEG)]);
    };
    const turns = [410, 450, 500, 550, 600, 650, 690].map(turn);
    assert.ok(turns.every((v, i) => i === 0 || v < turns[i - 1]!));
    assert.ok(near(O.flint(587.56), 1.78472, 1e-4));
    const { into: p, from: q, out } = M.throughPrism(550);
    const inner = from(p, q);
    const n = O.flint(550);
    const face = (a: number): Vec => [Math.cos(a * DEG), Math.sin(a * DEG)];
    const first = angle(inner, face(330));
    const second = angle(inner, face(30));
    assert.ok(near(first + second, M.PRISM.corner, 1e-6));
    assert.ok(near(Math.sin(first * DEG) * n, Math.sin(M.PRISM.meets * DEG)));
    assert.ok(
      near(Math.sin(second * DEG) * n, Math.sin(angle(out, face(30)) * DEG)),
    );
  });

  void test("a mirror's rays leave as they came, and its image is as far behind", () => {
    const { foot, tall, eye } = M.LOOKS;
    for (const up of [0.35, 1, tall]) {
      const p: Vec = [foot[0], foot[1] + up];
      const at = M.meets(p);
      assert.ok(near(at[0], 0));
      const into = from(p, at);
      const back = from(at, eye);
      assert.ok(near(into[1] / into[0], -back[1] / back[0]), String(up));
    }
    const x = (key: string): number => {
      const [a, b] = span(shapes({ shows: "mirror", step: 0 }, key).flat(), 0);
      return (a + b) / 2;
    };
    assert.ok(near(x("theCandle"), -x("itsImage"), 1e-3));
    // Each hand stays on its side.
    const hand = (who: string, key: string): number =>
      span(shapes({ shows: "mirror", step: 1 }, who, key).flat(), 1)[0];
    for (const key of ["upperHand", "lowerHand"]) {
      assert.ok(near(hand("personAbove", key), hand("personInMirror", key)));
    }
  });

  void test("a lens's rays all meet where its law says, and the image grows as the candle comes nearer", () => {
    for (const step of [1, 1.5, 2]) {
      const away = M.standsAt(step);
      const back = O.imageAt(away, M.FOCUS);
      assert.ok(near(1 / away + 1 / back, 1 / M.FOCUS));
      const ends = lineOf({ shows: "lens", step }, "fromTip").map((l) =>
        l.at(-1)!,
      );
      assert.ok(ends.length >= 6);
      for (const e of ends) {
        assert.ok(near(e[0], back, 1e-6) && near(e[1], ends[0]![1], 1e-6));
      }
    }
    const tall = (step: number): number =>
      size(1, { shows: "lens", step }, "candleImage");
    assert.ok(tall(2) > 2 * tall(1));
    // Inside the focus there is no image behind it.
    assert.ok(O.imageAt(M.STANDS[3], M.FOCUS) < 0);
    assert.ok(
      size(1, { shows: "lens", step: 3 }, "bigCandle") >
        2 * size(1, { shows: "lens", step: 3 }, "candleBody"),
    );
    assert.match(written({ shows: "lens", step: 0 }), /Never at the Sun/);
  });

  void test("a screen's red and green do to the cones what pure yellow does, as Smith's did", () => {
    // Smith (2005): 1.64 of 640 nm to 1 of 580.
    assert.ok(near(M.mixFor(580).red, 1.64, 0.03), String(M.mixFor(580).red));
    const { pure, red, green, mixed } = M.YELLOW;
    const both = mixed(red, green);
    assert.ok(near(both[0], pure[0]) && near(both[1], pure[1]));
    assert.ok(both[2] < 0.01 && pure[2] < 0.01);
    assert.ok(red > 0 && green > 0);
    // Neither light is yellow.
    assert.match(written({ shows: "color", step: 2 }), /no yellow light/);
  });

  void test("lights add and inks take away, and a red thing is dark in green light", () => {
    const p: Shown = { shows: "color", step: 0 };
    const hue = (part: string, key: string): string =>
      formatColor(of(p, part, key)[0]!.fill!);
    assert.equal(hue("addingLight", "two0"), "#ffff00");
    assert.equal(hue("addingLight", "allThree"), "#ffffff");
    assert.equal(hue("mixingInk", "two2"), "#00ff00");
    const sum = (v: readonly number[]): number => v.reduce((a, b) => a + b);
    const [white, redLamp, greenLamp, blueLamp] = M.LAMPS.map((l) => l.light);
    const red = (l: O.Light): number => sum(M.shownIn(l, M.redThing));
    const green = (l: O.Light): number => sum(M.shownIn(l, M.greenThing));
    assert.ok(red(redLamp!) > 8 * red(greenLamp!));
    assert.ok(green(greenLamp!) > 5 * green(redLamp!));
    assert.ok(red(blueLamp!) < 0.15 && red(white!) > 0.5);
  });

  void test("the photons land as the wave has it, each where it stays", () => {
    assert.deepEqual([0, 1, 2].map(M.landedAt), [20, 200, 2000]);
    const mid = -1.075;
    const dark = M.LANDS.filter(([x]) => {
      const u = Math.abs((x - mid) / 0.78) % 1;
      return u > 0.4 && u < 0.6;
    }).length;
    const bright = M.LANDS.filter(([x]) => {
      const u = Math.abs((x - mid) / 0.78) % 1;
      return u < 0.1 || u > 0.9;
    }).length;
    assert.ok(bright > 15 * dark, `${bright} ${dark}`);
    const said = written({ shows: "photons", step: 2 });
    assert.match(said, /lands? whole/);
    // A watt of green light, 555 nm.
    const each = (6.62607015e-34 * 299792458) / 555e-9;
    assert.ok(near(1 / each / 1e18, 3, 0.3));
  });

  void test("white is white and black is black in both themes", () => {
    for (const m of marks({ shows: "color", step: 0 })) {
      assert.ok(m.held !== true, m.key);
    }
  });

  void test("nothing flashes: one dark room stays behind every step, and between them", () => {
    for (const shows of M.LIGHT_VIEWS) {
      const rooms = steps(shows, 8).map((p) => {
        const [room, ...more] = of(p, "darkRoom");
        assert.equal(more.length, 0);
        return JSON.stringify([room!.fill, room!.opacity, room!.path]);
      });
      assert.equal(new Set(rooms).size, 1, shows);
    }
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of M.LIGHT_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p, "/subtitle"));
      assert.equal(new Set(said).size, M.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = M.LIGHT_BOUNDS;
    for (const p of ALL) {
      for (const m of marks(p)) {
        const box = markBox(m);
        assert.ok(
          box.x0 >= x0 && box.y0 >= y0 && box.x1 <= x1 && box.y1 <= y1,
          `${name(p)}: ${m.key}`,
        );
      }
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(M.lightAnchors(build(p)))) {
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
        // What words are written on: the dark, water, paper, the sky.
        .filter(
          (m) =>
            !/\/(room|waterTop|water|whitePaper|rainSky|cloud\d|firstLight|secondLight|rainVeil|rainFar|behindGlass|plate)$/.test(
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
    for (const shows of M.LIGHT_VIEWS) {
      for (const n of [-0.1, last({ shows }) + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${last({ shows })}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = M.Light.absent!(M.Light.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows = M.LIGHT_VIEWS.find((v) => how.includes(`"${v}"`))!;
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
