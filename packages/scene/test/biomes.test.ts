/**
 * Ecosystems and biomes (biomes.ts): the land's tiles are one size, each
 * goes from the map to its own warmth and rain, and a biome's share is a
 * count of them; what the words say of beetles, beads, bars and dots is
 * counted from what is drawn; the sea is to scale; and the animals are
 * the library's own.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import * as E from "../src/biomes.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { KIN } from "../src/biomes-kin.ts";
import type { Kin } from "../src/biomes-kin.ts";
import { insidePolygon } from "../src/tube.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Biomes";
type Shown = Partial<E.BiomesBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const last = (p: Shown): number => E.LAST[p.shows ?? "pond"];
/** Every view at rest, and `each` times as often between. */
const steps = (shows: E.BiomeView, each: number): Shown[] =>
  along(0, E.LAST[shows], E.LAST[shows] * each).map((step) => ({
    shows,
    step,
  }));
const STATES = E.BIOME_VIEWS.flatMap((v) => steps(v, 1));
const ALL = E.BIOME_VIEWS.flatMap((v) => steps(v, 4));
const name = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): E.BiomesBuild => ({
  shows: "pond",
  step: last(p),
  ...p,
});
const els = (p: Shown): Element[] => E.drawBiomes(build(p));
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
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

void suite("ecosystems and biomes", { concurrency: false }, () => {
  const count = (p: Shown, ...within: readonly string[]): number =>
    shapes(p, ...within).length;
  const numbers = (said: string): number[] =>
    [
      ...said
        .replace(/(\d),(\d{3})/g, "$1$2")
        .replace(/(\d),(\d{3})/g, "$1$2")
        .replaceAll("−", "-")
        .matchAll(/-?\d+(?:\.\d+)?/g),
    ].map(([n]) => Number(n));
  const wide = (o: readonly Vec[]): number => span(o, 0)[1] - span(o, 0)[0];
  const KEYS = Object.keys(E.BIOMES) as E.BiomeKey[];
  const tilesOf = (p: Shown, k: E.BiomeKey): Vec[][] =>
    shapes(p, `${k === "I" ? "ice" : k}Tiles`);

  void test("the land is 2,932 tiles of one size, and each biome's share is a count of them", () => {
    const p: Shown = { shows: "world", step: 0 };
    assert.equal(E.TILES.length, 2932);
    assert.equal(new Set(E.TILES.map((t) => `${t.col} ${t.row}`)).size, 2932);
    let all = 0;
    for (const k of KEYS) {
      const drawn = tilesOf(p, k);
      all += drawn.length;
      assert.equal(
        drawn.length,
        E.TILES.filter((t) => t.biome === k).length,
        k,
      );
      const size = wide(drawn[0]!);
      assert.ok(drawn.every((o) => near(wide(o), size, 1e-6)));
      assert.deepEqual(numbers(written(p, `${k}Share`)), [
        Math.round((100 * drawn.length) / 2932),
      ]);
    }
    assert.equal(all, 2932);
    // The world's land is about 149 million square kilometers.
    assert.ok(Math.abs((all * E.TILE_AREA) / 1000 - 149) < 4);
    for (const t of E.TILES) {
      assert.equal(t.biome === "I", t.warmth === undefined);
      assert.ok(
        t.biome === "I" ||
          (t.warmth! > -17 &&
            t.warmth! < 31 &&
            t.rain! >= 0 &&
            t.rain! <= 4000),
      );
    }
  });

  void test("the map keeps areas: its rows are as far apart as Equal Earth puts them", () => {
    assert.ok(near(E.northing(90), 1.3173627591574133, 1e-9));
    assert.ok(near(E.northing(-90), -E.northing(90), 1e-12));
    for (const row of [-30, -1, 0, 12, 34]) {
      const side = Math.sqrt(50_000) / 6371.0072;
      assert.ok(near(E.northing(E.latitudeOf(row)), (row + 0.5) * side, 1e-7));
    }
  });

  void test("every tile goes from its place on the map to its own warmth and rain", () => {
    const at = (step: number, k: E.BiomeKey): Vec[] =>
      tilesOf({ shows: "world", step }, k).map(middle);
    for (const k of KEYS.filter((x) => x !== "I")) {
      const tiles = E.TILES.filter((t) => t.biome === k);
      const [a, b, c] = [at(0, k), at(0.5, k), at(1, k)];
      assert.equal(b.length, tiles.length);
      for (const i of [0, Math.floor(tiles.length / 2), tiles.length - 1]) {
        const to = E.plotted(
          { x0: -2.3, x1: 7, y0: -2.3, y1: 2.35 },
          tiles[i]!.warmth!,
          tiles[i]!.rain!,
        );
        assert.ok(apart(c[i]!, to) < 1e-4);
        assert.ok(
          apart(b[i]!, [(a[i]![0] + to[0]) / 2, (a[i]![1] + to[1]) / 2]) < 1e-4,
        );
      }
    }
    // Each biome has its own corner: wet heat for rainforest, and so on.
    const mean = (k: E.BiomeKey, of2: "warmth" | "rain"): number => {
      const l = E.TILES.filter((t) => t.biome === k);
      return l.reduce((n, t) => n + t[of2]!, 0) / l.length;
    };
    assert.ok(
      mean("F", "rain") > mean("S", "rain") &&
        mean("S", "rain") > mean("X", "rain"),
    );
    assert.ok(
      mean("T", "warmth") > mean("B", "warmth") &&
        mean("B", "warmth") > mean("U", "warmth"),
    );
    assert.ok(mean("T", "rain") > mean("G", "rain"));
  });

  void test("the ring stands on each place in turn, and the words give what was measured there", () => {
    const plot = { x0: -6.35, x1: -0.55, y0: -2.3, y1: 2.15 };
    for (const [step, place] of E.PLACES.entries()) {
      const p: Shown = { shows: "chart", step };
      const ring = middle(shapes(p, "marker", "circle")[0]!);
      assert.ok(
        apart(ring, E.plotted(plot, place.warmth, place.rain)) < 1e-3,
        place.where,
      );
      assert.deepEqual(numbers(written(p, "placeSaid")), [
        1991,
        2020,
        place.warmth,
        place.rain,
      ]);
      assert.match(
        written(p, "biomeName"),
        new RegExp(`^${E.BIOMES[place.biome].name}$`),
      );
      const animals = of(p, `scene${step}`).filter((m) =>
        /\/[a-zA-Z]+\d+Here\//.test(m.key),
      );
      assert.ok(animals.length > 0);
    }
    assert.equal(new Set(E.PLACES.map((x) => x.biome)).size, 8);
  });

  void test("rain by latitude is the tiles' own average, most at the equator and least near 30 degrees", () => {
    const bars = shapes({ shows: "bands" }, "rainBars");
    const bands = E.BANDS.filter((b) => b.from >= -60);
    assert.equal(bars.length, bands.length);
    const unit = wide(bars[0]!) / bands[0]!.rain;
    for (const [i, b] of bands.entries()) {
      const tiles = E.TILES.filter(
        (t) =>
          t.biome !== "I" &&
          Math.floor(E.latitudeOf(t.row) / 10) * 10 === b.from,
      );
      assert.equal(tiles.length, b.tiles);
      assert.ok(
        near(
          b.rain,
          tiles.reduce((n, t) => n + t.rain!, 0) / tiles.length,
          1e-6,
        ),
      );
      assert.ok(near(wide(bars[i]!), b.rain * unit, 1e-4));
    }
    const rain = (from: number): number =>
      bands.find((b) => b.from === from)!.rain;
    assert.ok(rain(0) > 2.5 * rain(20) && rain(-10) > 2.5 * rain(-30));
    assert.ok(rain(50) > rain(20));
    assert.ok(
      E.warmthAt(0) > E.warmthAt(30) && E.warmthAt(30) > E.warmthAt(60),
    );
  });

  void test("the mountain's cooling is worked out from its stations, and the way north from the tiles", () => {
    const said = written({ shows: "mountain" });
    assert.ok(near(E.COOLING, ((21.4 - 13.3) * 1000) / 1365, 1e-9));
    assert.match(said, /8\.1 °C colder in 1,365 meters/);
    assert.match(said, /about 6 °C for each kilometer/);
    assert.ok(near(E.AS_FAR, 8.1 / E.COOLING_NORTH, 51));
    assert.match(
      said,
      new RegExp(`about ${E.AS_FAR.toLocaleString("en-US")} kilometers`),
    );
    // One meter up as one kilometer north, give or take a tenth.
    assert.ok(Math.abs(E.AS_FAR / 1365 - 1) < 0.1);
  });

  void test("the sea is to scale, and the room for life is counted in beads", () => {
    const p: Shown = { shows: "sea" };
    const tall = (k: string): number => {
      const [a, b] = span(shapes(p, "zones", k)[0]!, 1);
      return b - a;
    };
    const unit = tall("midnight") / 3000;
    assert.ok(
      near(tall("sunlit"), 200 * unit, 1e-4) &&
        near(tall("twilight"), 800 * unit, 1e-4) &&
        near(tall("abyss"), 2000 * unit, 1e-4),
    );
    const r = E.room();
    assert.ok(near(r.land + r.lit + r.dark, 100));
    const beads = ["landRoom", "litRoom", "darkRoom"].map((k) => count(p, k));
    assert.deepEqual(beads, [
      Math.round(r.land),
      Math.round(r.lit),
      Math.round(r.dark),
    ]);
    assert.deepEqual(numbers(written(p, "KeySaid")), beads);
  });

  void test("with no fish there are more dragonflies, and fewer bees and seeds", () => {
    const p: Shown = { shows: "without" };
    const seen = (side: string): number[] => [
      count(p, side, "fish", "bodies"),
      count(p, side, "dragonflies", "bodies"),
      count(p, side, "bees", "bodies"),
      count(p, side, "seeds") / 2,
    ];
    assert.deepEqual(seen("fishIn"), Object.values(E.WITH_FISH));
    assert.deepEqual(seen("fishOut"), Object.values(E.WITHOUT));
    assert.ok(
      E.WITHOUT.flies > E.WITH_FISH.flies &&
        E.WITHOUT.bees < E.WITH_FISH.bees &&
        E.WITHOUT.seeds < E.WITH_FISH.seeds,
    );
  });

  void test("both places have 20 beetles of four kinds, and two at random differ as often as said", () => {
    const p: Shown = { shows: "measure" };
    for (const [key, kinds] of [
      ["even", E.EVEN],
      ["uneven", E.UNEVEN],
    ] as const) {
      const drawn = [0, 1, 2, 3].map((k) => count(p, key, `kind${k}`, "backs"));
      assert.deepEqual(drawn, [...kinds]);
      const all = drawn.flatMap((n, k) => Array.from({ length: n }, () => k));
      const pairs = all.flatMap((a, i) => all.slice(i + 1).map((b) => a !== b));
      const often = (100 * pairs.filter(Boolean).length) / pairs.length;
      assert.ok(near(E.differ(kinds), often, 1e-9));
      assert.deepEqual(numbers(written(p, `/${key}Said`)), [
        Math.round(often),
        100,
      ]);
    }
  });

  void test("each estimate stands where its numbers are, each mark ten times the last", () => {
    const p: Shown = { shows: "species" };
    const marks = shapes(p, "marks")
      .slice(1)
      .map((l) => l[0]![0]);
    const step = marks[1]! - marks[0]!;
    assert.ok(marks.slice(1).every((x, i) => near(x - marks[i]!, step, 1e-4)));
    const at = (n: number): number => marks[0]! + (Math.log10(n) - 6) * step;
    assert.ok(near(span(shapes(p, "namedBar")[0]!, 0)[1], at(E.NAMED), 1e-3));
    assert.deepEqual(numbers(written(p, "namedSaid")), [E.NAMED]);
    for (const e of E.ESTIMATES) {
      const [a, b] = span(shapes(p, `${e.key}Bar`).flat(), 0);
      assert.ok(near(a, at(e.from), 1e-3), e.key);
      assert.ok(e.key === "most" ? b > a : near(b, at(e.to), 1e-3), e.key);
    }
  });

  void test("each dot is 500 kinds of tree, and each bar as long as what is left", () => {
    for (const [i, { kinds }] of E.TREES.entries()) {
      const dots = count({ shows: "trees" }, `treeDots${i}`);
      assert.ok(Math.abs(dots * E.TREES_EACH - kinds) <= E.TREES_EACH / 2);
      assert.deepEqual(numbers(written({ shows: "trees" }, `treeCount${i}`)), [
        kinds,
      ]);
    }
    assert.ok(E.TREES.reduce((n, t) => n + t.kinds, 0) > E.TREES_IN_ALL);
    const p: Shown = { shows: "change" };
    for (const c of E.CHANGES) {
      const [all, left] = ["before", "left"].map((k) =>
        wide(shapes(p, c.key, k)[0]!),
      );
      assert.ok(near((100 * left!) / all!, c.left, 1e-3), c.key);
      assert.equal(numbers(written(p, `${c.key}/leftSaid`))[0], c.left);
      assert.ok(
        written(p, `${c.key}/whereSaid`).length > 10 &&
          written(p, `${c.key}/sureSaid`).length > 20,
      );
    }
  });

  void test("the living things are the library's own", async () => {
    for (const [key, kin] of Object.entries(KIN) as [string, Kin][]) {
      const file = new URL(
        `../rigs/species/${kin.species}.json`,
        import.meta.url,
      );
      const { body } = JSON.parse(await fs.readFile(file, "utf8")) as {
        body: { build: Record<string, unknown> };
      };
      assert.deepEqual(kin.build, body.build, key);
    }
  });

  void test("nothing is out of place, and every state has words of its own", () => {
    for (const p of ALL) {
      assert.deepEqual(issues(draw(USE, p)), [], name(p));
    }
    for (const shows of E.BIOME_VIEWS) {
      const said = steps(shows, 1).map((p) => written(p));
      assert.equal(new Set(said).size, E.LAST[shows] + 1, shows);
    }
  });

  void test("every state stays in its bounds, with an anchor on each part it has", () => {
    const [x0, y0, x1, y1] = E.BIOMES_BOUNDS;
    for (const p of ALL) {
      const all = marks(p).flatMap((m) => outlines(m).flat());
      assert.ok(all.length > 0, name(p));
      assert.ok(span(all, 0)[0] >= x0 && span(all, 0)[1] <= x1, name(p));
      assert.ok(span(all, 1)[0] >= y0 && span(all, 1)[1] <= y1, name(p));
      const here = drawnKeys(els(p));
      for (const [part, at] of Object.entries(E.biomeAnchors(build(p)))) {
        assert.ok(here.has(part), `${name(p)}: ${part} isn't drawn`);
        // A part can have thousands of points, too many to pass at once.
        const close = shapes(p, part)
          .flat()
          .reduce((n, q) => Math.min(n, apart(at, q)), Infinity);
        assert.ok(
          close < 0.25 || of(p, part).some((m) => inside(m, at)),
          `${name(p)}: ${part} has no ink there`,
        );
      }
    }
  });

  void test("no word touches another, or what it is beside, at any whole step", () => {
    type Box = Readonly<Record<"x" | "y", readonly [number, number]>>;
    const within = ({ x, y }: Box, q: Vec): boolean =>
      q[0] > x[0] && q[0] < x[1] && q[1] > y[0] && q[1] < y[1];
    /** A line's points, no two further apart than a word is high. */
    const walked = (line: readonly Vec[]): Vec[] =>
      line.slice(1).flatMap((q, i) => {
        const from = line[i]!;
        const n = Math.max(1, Math.ceil(apart(from, q) / 0.05));
        return along(0, 1, n).map((u): Vec => [
          from[0] + (q[0] - from[0]) * u,
          from[1] + (q[1] - from[1]) * u,
        ]);
      });
    /** What a word may lie over: a card, the pond and its bank, the mountain and the sea. */
    const GROUND = [
      "paper",
      "paperRim",
      "water",
      "earth",
      "mud",
      "rock",
      "sunlit",
      "twilight",
      "midnight",
      "abyss",
    ];
    for (const p of STATES) {
      const boxes = texts(els(p)).map(([key]) => {
        const ps = marks(p)
          .filter((m) => m.key.startsWith(`n${key}/`))
          .flatMap((m) => outlines(m).flat());
        assert.ok(ps.length > 0, `${name(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      const loose = marks(p)
        .filter((m) => m.glyph === undefined)
        .map((m) => ({ m, keys: m.key.split("/") }))
        .filter(({ keys }) => !GROUND.some((g) => keys.at(-1)!.endsWith(g)))
        .flatMap(({ m, keys }) =>
          outlines(m).map((points) => ({
            key: keys.at(-1)!,
            line: m.fill === null,
            points,
          })),
        );
      for (const [i, a] of boxes.entries()) {
        // On a card, a word keeps clear of its sides.
        for (const card of shapes(p, "paper")) {
          const [x, y] = [span(card, 0), span(card, 1)];
          if (
            a.x[0] > x[0] &&
            a.x[0] < x[1] &&
            a.y[0] > y[0] &&
            a.y[1] < y[1]
          ) {
            assert.ok(
              a.x[1] < x[1] - 0.12,
              `${name(p)}: ${a.key} reaches the edge of its card`,
            );
          }
        }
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
        for (const { key, line, points } of loose) {
          const [x, y] = [span(points, 0), span(points, 1)];
          const over =
            a.x[1] > x[0] && a.x[0] < x[1] && a.y[1] > y[0] && a.y[0] < y[1];
          // A line is on a word where it runs through it, and a shape also where it holds it.
          assert.ok(
            !over ||
              !(line
                ? walked(points).some((q) => within(a, q))
                : points.some((q) => within(a, q)) ||
                  insidePolygon(points, [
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
    for (const shows of E.BIOME_VIEWS) {
      const most = last({ shows });
      for (const n of [-0.1, most + 0.1]) {
        const [why = ""] = issues(draw(USE, { shows, step: n }));
        assert.match(why, /prop "step"/);
        assert.match(why, new RegExp(`to ${most}.*not ${n}`));
      }
    }
    for (const p of STATES) {
      const here = drawnKeys(els(p));
      const absent = E.Biomes.absent!(E.Biomes.props.parse(p), {} as never);
      for (const [part, how] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${name(p)} ${part}`);
        const shows =
          /"(pond|without|sizes|chart|world|bands|mountain|sea|measure|species|trees|change)"/.exec(
            how,
          )![1] as E.BiomeView;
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
