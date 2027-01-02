/**
 * Why there are seasons (src/seasons.ts, src/earth-sun.ts): day lengths,
 * noon heights and sunlight are held to what the US Naval Observatory and
 * NASA publish; the axis points one way all year and the lit side is the
 * Sun's; each picture says what its numbers say; and a day moves every
 * picture a little, and none of them fast.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as E from "../src/earth-sun.ts";
import type { Vec } from "../src/geometry.ts";
import * as libm from "../src/libm.ts";
import type { Mark } from "../src/mark.ts";
import * as S from "../src/seasons.ts";

const USE = "Seasons";
type Build = Partial<S.SeasonsBuild>;
const whole = (b: Build): S.SeasonsBuild => ({
  shows: "tilt",
  step: 0,
  day: 172,
  place: "minneapolis",
  hour: 12,
  ...b,
});
const wordsAt = (b: Build): Map<string, string> =>
  words(S.drawSeasons(whole(b)));
const said = (b: Build): string => [...wordsAt(b).values()].join("\n");
const of = (b: Build, ...within: readonly string[]): Mark[] =>
  draw(USE, b).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (b: Build, ...within: readonly string[]): Vec[][] =>
  of(b, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const p of ls.flat()) {
    low = Math.min(low, p[d]);
    high = Math.max(high, p[d]);
  }
  return [low, high];
};
const size = (ls: readonly (readonly Vec[])[], d: 0 | 1): number =>
  span(ls, d)[1] - span(ls, d)[0];
const middle = (ls: readonly (readonly Vec[])[]): Vec => {
  const [x, y] = [span(ls, 0), span(ls, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by: number, what = ""): void =>
  assert.ok(Math.abs(a - b) <= by, `${what} ${a}, not ${b}`);
const YEAR = Array.from({ length: 365 }, (_, i) => i + 1);
const STEPS: readonly Build[] = S.SEASON_VIEWS.flatMap((shows) =>
  counts(S.LAST[shows], 1).map((step) => ({ shows, step })),
);

/**
 * The US Naval Observatory for 2026 ("Complete Sun and Moon Data for One
 * Day"; the heights, its celestial navigation data): minutes from sunrise
 * to sunset, and the Sun's height at noon. It gives no sunrise where the
 * Sun doesn't set, and no noon where it doesn't rise.
 */
const ALMANAC: readonly (readonly [
  name: string,
  lat: number,
  day: number,
  minutes: number,
  noon: number | undefined,
])[] = [
  ["Utqiagvik", 71.3, 79, 744, 18.83],
  ["Utqiagvik", 71.3, 172, 1440, 42.14],
  ["Utqiagvik", 71.3, 218, 1258, 35.19],
  ["Utqiagvik", 71.3, 266, 732, 18.34],
  ["Utqiagvik", 71.3, 355, 0, undefined],
  ["45 north", 45, 79, 730, 45.06],
  ["45 north", 45, 172, 937, 68.44],
  ["45 north", 45, 218, 869, 61.54],
  ["45 north", 45, 266, 727, 44.71],
  ["45 north", 45, 355, 526, 21.56],
  ["Singapore", 1.35, 79, 727, 88.49],
  ["Singapore", 1.35, 172, 732, 67.91],
  ["Singapore", 1.35, 355, 723, 65.21],
  ["the equator", 0, 172, 727, 66.56],
  ["the equator", 0, 355, 728, 66.56],
  ["Dunedin", -45.9, 79, 731, 44.33],
  ["Dunedin", -45.9, 172, 519, 20.66],
  ["Dunedin", -45.9, 218, 586, 27.36],
  ["Dunedin", -45.9, 355, 944, 67.53],
  ["Davis", -68.6, 172, 0, undefined],
  ["Davis", -68.6, 218, 349, 4.73],
  ["Davis", -68.6, 355, 1440, 44.84],
];

void suite("where Earth and the Sun are", () => {
  void test("day lengths and noon heights are the almanac's", () => {
    for (const [name, lat, day, minutes, noon] of ALMANAC) {
      const { declination } = E.almanac(day);
      const what = `${name} on day ${day}:`;
      // The almanac's times are whole minutes at each end. Near a pole the
      // Sun crosses the horizon at a slant, and an hour's change of its
      // height moves sunrise by minutes.
      near(
        60 * E.daylight(lat, declination),
        minutes,
        Math.abs(lat) > 60 ? 9 : 1.5,
        what,
      );
      if (noon !== undefined) {
        near(E.noonHeight(lat, declination), noon, 0.25, what);
      }
    }
  });

  void test("the year turns on the almanac's days", () => {
    const most = (f: (day: number) => number): number =>
      YEAR.reduce((a, b) => (f(b) > f(a) ? b : a));
    near(
      most((d) => -E.almanac(d).distance),
      3,
      1,
      "nearest",
    );
    near(
      most((d) => E.almanac(d).distance),
      187,
      2,
      "farthest",
    );
    near(
      most((d) => E.almanac(d).declination),
      S.TURNS.june,
      1,
    );
    near(
      most((d) => -E.almanac(d).declination),
      S.TURNS.december,
      1,
    );
    assert.ok(Math.abs(E.almanac(S.TURNS.march).declination) < 0.4);
    assert.ok(Math.abs(E.almanac(S.TURNS.september).declination) < 0.4);
    near(E.almanac(3).distance * E.AU, 147.095, 0.02);
    near(E.almanac(187).distance * E.AU, 152.1, 0.02);
    assert.equal(S.dated(S.TURNS.june), "June 21");
    assert.equal(S.dated(S.TURNS.december + 365), "December 21");
    assert.equal(S.dated(365), "December 31");
    assert.equal(S.dated(366), "January 1");
  });

  void test("a year's sunlight at five places is the satellites'", () => {
    const days = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    for (const name of S.PLACE_NAMES) {
      const p = S.PLACES[name];
      let day = 1;
      days.forEach((n, i) => {
        let sum = 0;
        for (let k = 0; k < n; k++) {
          sum += E.sunlight(p.lat, E.almanac(day++));
        }
        near(sum / n, p.light[i]!, 0.12, `${p.said}, month ${i + 1}:`);
      });
    }
  });

  void test("sunlight is the Sun's height added up through the day", () => {
    for (const lat of [71.3, 45, 0, -45.9]) {
      for (const day of [20, 172, 300]) {
        const a = E.almanac(day);
        let sum = 0;
        for (let i = 0; i < 2400; i++) {
          const h = E.sunStands(lat, a.declination, (i + 0.5) / 100).altitude;
          sum += Math.max(0, libm.sin((h * Math.PI) / 180)) / 100;
        }
        const whole = (sum * 1.361) / (a.distance * a.distance);
        near(E.sunlight(lat, a), whole, 0.01, `${lat} on ${day}:`);
      }
    }
  });
});

void suite("the globe", () => {
  void test("its axis points one way all year, and its lit side is the Sun's", () => {
    const from = E.onOrbit(E.almanac(1), 17.5);
    for (const day of YEAR) {
      const a = E.almanac(day);
      const g = E.onOrbit(a, 17.5);
      near(g.tilt, from.tilt, 1e-9);
      near(g.latitude, from.latitude, 1e-9);
      near(Math.hypot(...g.sun), 1, 1e-9);
      // The latitude under the Sun is the same however Earth is looked at.
      near(E.declinationOf(g), a.declination, 1e-6);
      near(E.declinationOf(E.besideSun(a)), a.declination, 1e-6);
      near(E.declinationOf(E.onOrbit(a, 90)), a.declination, 1e-6);
      // And the Sun is where the orbit says: back along the way out.
      const [x, y] = E.orbitPoint(E.orbitAngle(a), 1, 17.5);
      near(g.sun[0], -x, 1e-9);
      near(g.sun[1], -y, 1e-9);
    }
    const drawn = YEAR.filter((d) => d % 30 === 1).map((day) => {
      const [l] = loops({ day }, "earth", "axis");
      const [x, y] = [size([l!], 0), size([l!], 1)];
      return x / y;
    });
    assert.ok(Math.max(...drawn) - Math.min(...drawn) < 1e-3);
  });

  void test("the lit part of a place's circle is its day", () => {
    const long = (runs: readonly Vec[][]): number =>
      runs.length === 0 ? 0 : size(runs, 0);
    for (const name of S.PLACE_NAMES) {
      const p = S.PLACES[name];
      for (const day of [172, 355]) {
        const a = E.almanac(day);
        const g = { at: [0, 0] as Vec, r: 1, ...E.besideSun(a) };
        const l = E.latitudeLine(g, p.lat);
        const hours = E.daylight(p.lat, a.declination, 0);
        // At a solstice the circle is seen edge on, from noon to midnight.
        const across = long([...l.day, ...l.night]);
        const half = (hours / 24) * Math.PI;
        near(
          long(l.day) / across,
          (1 - libm.cos(half)) / 2,
          0.01,
          `${name} on ${day}:`,
        );
      }
    }
  });
});

void suite("seasons, drawn", () => {
  void test("the mistake: nearest in January, and the study as it was", () => {
    const people = loops({ shows: "mistake" }, "asked", "people").length;
    const right = loops({ shows: "mistake" }, "asked", "right").length;
    assert.deepEqual([people + right, right], [S.ASKED.all, S.ASKED.right]);
    const far = (day: number): number => {
      const [x, y] = middle(loops({ shows: "mistake", day }, "earth", "ocean"));
      const [u, v] = middle(loops({ shows: "mistake", day }, "sun", "rim"));
      return Math.hypot(x - u, y - v);
    };
    near(far(187) / far(3), 152.1 / 147.095, 0.002);
    assert.match(
      said({ shows: "mistake", day: 3 }),
      /147\u200c\.\u200c1 million km/,
    );
    const light = 152.1 / 147.095;
    near(100 * (light * light - 1), 7, 0.5, "percent of sunlight");
    const [north, south] = [S.PLACES.minneapolis, S.PLACES.dunedin];
    assert.ok(Math.abs(north.lat + south.lat) < 1);
    const [jan, jul] = [15, 196];
    assert.ok(S.onDay(north.warmth, jul) > S.onDay(north.warmth, jan) + 30);
    assert.ok(S.onDay(south.warmth, jan) > S.onDay(south.warmth, jul) + 8);
  });

  void test("the tilt: seasons by the month, opposite, and none without it", () => {
    const at = (day: number): string => said({ day });
    assert.match(at(172), /North: summer\nSouth: winter/);
    assert.match(at(355), /North: winter\nSouth: summer/);
    assert.match(at(100), /North: spring\nSouth: fall/);
    assert.match(at(290), /North: fall\nSouth: spring/);
    assert.doesNotMatch(said({ step: 1 }), /North:/);
    for (const day of [1, 100, 200, 300]) {
      near(E.almanac(day, 0).declination, 0, 1e-9);
      near(E.daylight(45, 0), E.daylight(-45, 0), 1e-9);
    }
  });

  void test("the slant: one beam, and the ground it covers", () => {
    for (const [place, day] of [
      ["minneapolis", 172],
      ["minneapolis", 355],
      ["singapore", 79],
      ["dunedin", 172],
    ] as const) {
      const b: Build = { shows: "slant", place, day };
      const h = E.noonHeight(S.PLACES[place].lat, E.almanac(day).declination);
      const patch = size(loops(b, "patch"), 0);
      // The beam's own width is the patch's, seen from the Sun.
      near(patch * libm.sin((h * Math.PI) / 180), 1.1, 0.01);
      assert.ok(said(b).includes(`Sun ${h.toFixed(0)}° high`));
      const times = E.spread(h).toFixed(1).replace(".", "\u200c.\u200c");
      assert.ok(said(b).includes(`covers ${times} square meters`));
    }
    assert.match(
      said({ shows: "slant", place: "utqiagvik", day: 355 }),
      /doesn't rise today/,
    );
    assert.equal(
      of({ shows: "slant", place: "davis", day: 172 }, "rays").length,
      0,
    );
  });

  void test("the day: its length in words and on the chart", () => {
    const long = (b: Build): string =>
      wordsAt({ shows: "daylight", ...b }).get("longSaid")!;
    assert.match(long({ day: 172 }), /15 h 37 min/);
    assert.match(long({ day: 355 }), /8 h 46 min/);
    assert.match(long({ place: "utqiagvik" }), /doesn't set today/);
    assert.match(long({ place: "davis" }), /doesn't rise today/);
    const tall = (day: number): number =>
      size(loops({ shows: "daylight", day }, "todayLight"), 1);
    near(tall(172) / tall(355), 937 / 526, 0.03);
  });

  void test("the warmth: a box as big as the day's sunlight", () => {
    const area = (place: S.PlaceName, day: number): number => {
      const l = loops({ shows: "warmth", place, day }, "todayBox");
      return size(l, 0) * size(l, 1);
    };
    const light = (place: S.PlaceName, day: number): number =>
      E.sunlight(S.PLACES[place].lat, E.almanac(day));
    const unit = area("minneapolis", 172) / light("minneapolis", 172);
    for (const place of S.PLACE_NAMES) {
      for (const day of [60, 172, 355]) {
        near(area(place, day) / unit, light(place, day), 0.03, place);
      }
    }
    // What the words say of the year.
    near(light("minneapolis", 172) / light("minneapolis", 355), 4, 0.2);
    near(light("dunedin", 355) / light("dunedin", 172), 5, 0.2);
    assert.ok(light("utqiagvik", 172) > light("singapore", 172));
    assert.ok(light("davis", 355) > light("singapore", 355));
    assert.equal(light("utqiagvik", 355), 0);
    const all = YEAR.map((d) => light("singapore", d));
    assert.ok(Math.max(...all) / Math.min(...all) < 1.13);
  });

  void test("the sky: the path's ends, its top, and the midnight Sun", () => {
    const rows = (b: Build): string => said({ shows: "sky", ...b });
    assert.match(rows({}), /4:11 am, in the northeast/);
    assert.match(rows({}), /68° high, in the south/);
    assert.match(rows({ day: 355 }), /in the southeast/);
    assert.match(rows({ day: 79 }), /, in the east\n/);
    assert.match(
      rows({ place: "dunedin", day: 355 }),
      /68° high, in the north/,
    );
    assert.match(rows({ place: "utqiagvik", hour: 0 }), /midnight Sun/);
    assert.match(rows({ place: "utqiagvik", day: 355 }), /polar night/);
    // Up at midnight where it doesn't set, and gone at night elsewhere.
    const up = (b: Build): number => of({ shows: "sky", ...b }, "sun").length;
    assert.ok(up({ place: "utqiagvik", hour: 0 }) > 0);
    assert.equal(up({ hour: 0 }), 0);
    assert.ok(up({ hour: 12 }) > 0);
  });

  void test("the lag: sunlight turns in June, and warmth in July", () => {
    const top = (f: (d: number) => number): number =>
      YEAR.reduce((a, b) => (f(b) > f(a) ? b : a));
    const warmest = top(S.dailyAt);
    near(warmest, S.HOTTEST, 6);
    near((S.HOTTEST - S.TURNS.june) / 7, 3.5, 0.5, "weeks");
    // Still warming after the longest day, and cooling by September.
    assert.ok(S.warming(180) > 0.03 && S.warming(250) < -0.03);
    const wide = (day: number, k: string): number =>
      size(loops({ shows: "lag", day }, k), 0);
    assert.ok(wide(180, "heatIn") > wide(180, "heatOut"));
    assert.ok(wide(270, "heatIn") < wide(270, "heatOut"));
    // The days agree with the months they are averaged into.
    near(S.dailyAt(196), S.PLACES.minneapolis.warmth[6]!, 0.5);
    near(S.dailyAt(15), S.PLACES.minneapolis.warmth[0]!, 0.5);
  });

  void test("wet and dry: the belt is over each place in its wet month", () => {
    for (const q of Object.values(S.RAIN)) {
      const rain: readonly number[] = q.rain;
      const wettest = rain.indexOf(Math.max(...rain));
      near(S.beltAt(15 + 30.4 * wettest), q.lat, 4.5, q.said);
    }
    const tall = (k: string): number =>
      size(loops({ shows: "wet", day: 20 }, k), 1);
    near(tall("darwinNow") / tall("bamakoRain"), 465.5 / 290.2, 0.02);
  });

  void test("the scale: one scale above, and one below", () => {
    const b: Build = { shows: "scale" };
    const sun = loops(b, "sun");
    const earth = loops(b, "earth");
    const apart = middle(earth)[0] - middle(sun)[0];
    near(size(sun, 0) / apart, (2 * 0.6957) / 149.598, 1e-4);
    near(size(sun, 0) / size(earth, 0), 109.2, 0.5);
    near(8 / size(loops(b, "smallEarth"), 0), 109.2, 0.5);
    near(149.598e6 / 299_792 / 60, 8.3, 0.05, "minutes");
  });

  void test("each picture is clean, at every season", () => {
    for (const b of STEPS) {
      for (const day of [3, 79, 130, 172, 220, 266, 310, 355]) {
        assert.deepEqual(
          issues(draw(USE, { ...b, day })),
          [],
          `${b.shows} ${day}`,
        );
      }
    }
    for (const place of S.PLACE_NAMES) {
      for (const shows of ["slant", "daylight", "warmth", "sky"] as const) {
        for (const day of [79, 172, 300, 355]) {
          const b = { shows, place, day, hour: 9 };
          assert.deepEqual(
            issues(draw(USE, b)),
            [],
            `${shows} ${place} ${day}`,
          );
        }
      }
    }
  });

  void test("words are large enough, and stay inside", () => {
    const small: string[] = [];
    const look = (els: readonly Element[]): void => {
      for (const e of els) {
        if (e.kind === "group") {
          look(e.children);
        } else if (e.kind === "text" && (e.size ?? 1) < 0.24) {
          small.push(e.text);
        }
      }
    };
    for (const b of STEPS) {
      look(S.drawSeasons(whole(b)));
      const l = of(b).flatMap(outlines);
      const [x, y] = [span(l, 0), span(l, 1)];
      const [x0, y0, x1, y1] = S.SEASONS_BOUNDS;
      assert.ok(
        x[0] >= x0 && x[1] <= x1,
        `${b.shows} ${b.step}: ${x.join(" ")}`,
      );
      assert.ok(
        y[0] >= y0 && y[1] <= y1,
        `${b.shows} ${b.step}: ${y.join(" ")}`,
      );
    }
    assert.deepEqual(small, []);
  });

  void test("a day moves each picture a little, and the year joins up", () => {
    for (const shows of ["tilt", "mistake"] as const) {
      const at = (day: number): Vec =>
        middle(loops({ shows, day }, "earth", "ocean"));
      for (const day of [1, 80, 172, 260, 364, 365, 366]) {
        const [a, b] = [at(day), at(day + 1)];
        assert.ok(
          Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1,
          `${shows} ${day}`,
        );
      }
    }
  });

  void test("a step or a day that isn't there is turned away in words", () => {
    const errors = (b: Record<string, unknown>): string =>
      draw(USE, b)
        .issues.map((i) => i.message)
        .join("\n");
    assert.match(errors({ shows: "sky", step: 1 }), /one picture.*move "day"/);
    assert.match(errors({ shows: "mistake", step: 3 }), /goes from 0 to 2/);
  });
});
