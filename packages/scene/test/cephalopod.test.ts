import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { ASSET_PROPS, assetNames, encodeAsset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import {
  CEPHALOPOD_MOODS,
  JET_SQUEEZE,
  STRIKE_STRETCH,
  cephalopodBuild,
  shellOf,
  solve,
} from "../src/cephalopod.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue, markBox } from "../src/mark.ts";
import { transformPath } from "../src/path.ts";
import type { Scene } from "../src/scene.ts";
import type { Strand } from "../src/strand.ts";
import { blendCurves, curveLength } from "../src/strand.ts";
import type { SpeciesBody } from "../src/species.ts";
import {
  BUILD_PROPS,
  PLAN_PARTS,
  overBuild,
  speciesProblems,
} from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA } from "../src/taxa.ts";
import { insidePolygon, lerp3 } from "../src/tube.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const OCTOPUSES = ["common_octopus", "california_two_spot_octopus"];
const FINNED = ["longfin_inshore_squid", "common_cuttlefish"];
const COLEOIDS = [...OCTOPUSES, ...FINNED];
const SQUIDS = ["longfin_inshore_squid", "giant_squid"];
const SPECIES = [...COLEOIDS, "chambered_nautilus"];

const PINS: AssetTable = Object.fromEntries(
  [...SPECIES, "giant_squid", "orca"].map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

setAssetLoader((name, version) => {
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Cephalopod", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
}

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  await draw(props).pending;
  return draw(props);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** Every key a drawing holds, at any depth. */
function keys(f: Frame): Set<string> {
  return new Set(f.marks.flatMap((m) => m.key.split("/")));
}

function anchor(f: Frame, name: string): Vec {
  return f.nodes.get("n")!.anchors[name]!;
}

const box = (f: Frame): readonly number[] => {
  const b = f.nodes.get("n")!.box;
  return [b.x0, b.y0, b.x1, b.y1];
};

/** Whether a point lies in the box of the marks under a keyed part. */
function within(f: Frame, part: string, p: Vec, pad = 0): boolean {
  return f.marks
    .filter((m) => m.key.split("/").includes(part))
    .map(markBox)
    .some(
      (b) =>
        p[0] >= b.x0 - pad &&
        p[0] <= b.x1 + pad &&
        p[1] >= b.y0 - pad &&
        p[1] <= b.y1 + pad,
    );
}

/** The outlines a mark draws, each as a polygon in the scene, its curves sampled. */
function outlines(m: Mark): Vec[][] {
  return transformPath(m.path, m.matrix).map(({ pts }) => {
    const out: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        const on = (d: 0 | 1): number =>
          (1 - t) ** 3 * pts[i + d]! +
          3 * t * (1 - t) ** 2 * pts[i + 2 + d]! +
          3 * t * t * (1 - t) * pts[i + 4 + d]! +
          t ** 3 * pts[i + 6 + d]!;
        out.push([on(0), on(1)]);
      }
    }
    return out;
  });
}

/** The marks whose key path holds every one of these keys. */
function marksOf(f: Frame, ...part: string[]): Mark[] {
  return f.marks.filter((m) => {
    const path = m.key.split("/");
    return part.every((k) => path.includes(k));
  });
}

/** Whether two parts' filled outlines overlap anywhere. */
function overlap(a: readonly Mark[], b: readonly Mark[]): boolean {
  const pa = a.flatMap(outlines);
  const pb = b.flatMap(outlines);
  return pa.some((x) =>
    pb.some(
      (y) =>
        x.some((p) => insidePolygon(y, p)) ||
        y.some((p) => insidePolygon(x, p)),
    ),
  );
}

/** How far a point is from a line drawn through points. */
function offLine(line: readonly Vec[], p: Vec): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, c] = [line[i]!, line[i + 1]!];
    const [dx, dy] = [c[0] - a[0], c[1] - a[1]];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    best = Math.min(
      best,
      Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy),
    );
  }
  return best;
}

/** A species' build, under props given beside it. */
function buildOf(name: string, props: Record<string, unknown> = {}) {
  const s = JSON.parse(text(name)) as Asset<SpeciesBody>;
  return cephalopodBuild(overBuild(s.body.build, props));
}

/** A tube's volume along a curve: the sum of each step's π r² ds. */
function volume(c: Strand): number {
  let v = 0;
  for (let i = 1; i < c.pts.length; i++) {
    const r = (c.r[i]! + c.r[i - 1]!) / 2;
    const [a, b] = [c.pts[i - 1]!, c.pts[i]!];
    v += Math.PI * r * r * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  }
  return v;
}

void suite("Cephalopod", () => {
  void test("its eye, siphon, arm, fin and tentacle anchors sit on the near side, where they are drawn", async () => {
    for (const asset of SPECIES) {
      for (const facing of ["right", "left"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({ asset, facing, view });
          const what = `${asset} ${facing} ${view}`;
          assert.deepEqual(errors(f), [], what);
          assert.ok(within(f, "eye", anchor(f, "eye"), 0.03), `${what} eye`);
          if (asset === "chambered_nautilus") {
            assert.ok(within(f, "shell", anchor(f, "shell"), 0.03), what);
            assert.ok(within(f, "hood", anchor(f, "hood"), 0.03), what);
            assert.ok(
              within(f, "tentacles", anchor(f, "tentacles"), 0.03),
              what,
            );
            continue;
          }
          assert.ok(within(f, "mantle", anchor(f, "mantle"), 0.03), what);
          assert.ok(within(f, "arm2", anchor(f, "arm"), 0.03), `${what} arm`);
          if (view === "side") {
            assert.ok(
              within(f, "siphon", anchor(f, "siphon"), 0.03),
              `${what} siphon`,
            );
          }
          if (FINNED.includes(asset)) {
            assert.ok(within(f, "fin", anchor(f, "fin"), 0.03), `${what} fin`);
            assert.ok(
              within(f, "club", anchor(f, "tentacle"), 0.03),
              `${what} tentacle`,
            );
          }
          // The beak is hidden at the center of the arms, where they meet.
          assert.ok(
            ["arm1", "arm2", "arm3", "arm4", "head", "web"].some((k) =>
              within(f, k, anchor(f, "beak"), 0.05),
            ),
            `${what} beak`,
          );
        }
      }
    }
  });

  void test("draws each form's parts in its moods and counts, each keyed by its plain name", async () => {
    const parts = new Set(PLAN_PARTS.Cephalopod!.map(([key]) => key));
    const has = async (
      props: Record<string, unknown>,
      want: readonly string[],
    ): Promise<void> => {
      const f = await drawn(props);
      assert.deepEqual(errors(f), [], JSON.stringify(props));
      const k = keys(f);
      for (const w of want) {
        assert.ok(parts.has(w), `${w} has a plain name`);
        assert.ok(k.has(w), `${JSON.stringify(props)} draws ${w}`);
      }
    };
    const body = ["mantle", "head", "eye", "siphon", "arm1", "arm2", "arm3"];
    await has({ asset: "common_octopus" }, [...body, "arm4", "web", "suckers"]);
    await has({ asset: "common_octopus", mood: "camouflaged" }, [
      "pattern",
      "papillae",
    ]);
    await has({ asset: "common_octopus", mood: "threatened" }, ["ink"]);
    await has({ asset: "common_octopus", jet: 0.45 }, ["jet"]);
    await has({ asset: "california_two_spot_octopus" }, ["eyespot"]);
    await has({ asset: "longfin_inshore_squid" }, [
      ...body,
      "tentacle",
      "club",
      "fin",
      "belly",
    ]);
    await has({ asset: "longfin_inshore_squid", mood: "hunting" }, ["suckers"]);
    await has({ asset: "common_cuttlefish" }, [...body, "club", "fin"]);
    await has({ asset: "common_cuttlefish", mood: "display" }, ["display"]);
    await has({ asset: "chambered_nautilus" }, [
      "shell",
      "stripes",
      "umbilicus",
      "hood",
      "head",
      "eye",
      "tentacles",
      "siphon",
    ]);
    await has({ asset: "chambered_nautilus", section: true }, [
      "whorls",
      "septa",
      "siphuncle",
      "bodyChamber",
    ]);
    await has({ asset: "chambered_nautilus", jet: 0.45 }, ["jet"]);
  });

  void test("names what a nautilus's hood closes over only while it is out", async () => {
    const label = (props: Record<string, unknown>, part: string): Frame =>
      evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "n", use: "Cephalopod", props },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${part}`, text: part }] },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
    const named = async (props: Record<string, unknown>, part: string) => {
      await label(props, part).pending;
      return errors(label(props, part));
    };
    const refused = async (
      props: Record<string, unknown>,
      part: string,
      says: RegExp,
    ) => {
      const e = await named(props, part);
      assert.equal(
        e.length,
        1,
        `${part} ${JSON.stringify(props)} ${e.join(" ")}`,
      );
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`));
      assert.match(e[0]!, says);
      // A part not drawn has no anchor for a label to end on.
      assert.equal(
        (await drawn(props)).nodes.get("n")!.anchors[part],
        undefined,
      );
    };
    const nautilus = { asset: "chambered_nautilus" };
    for (const part of ["eye", "head", "siphon", "tentacles"]) {
      await refused(
        { ...nautilus, mood: "threatened" },
        part,
        /closed its hood over the aperture.*"curl" under 0\.9/,
      );
      assert.deepEqual(await named(nautilus, part), []);
    }
    await refused(
      { ...nautilus, curl: 0.8, jet: 0.5 },
      "eye",
      /whole counts of "jet"/,
    );
    // Cut open, the head drawn in shows in the body chamber.
    assert.deepEqual(
      await named({ ...nautilus, mood: "resting", section: true }, "head"),
      [],
    );
    await refused(
      { ...nautilus, mood: "resting", section: true },
      "tentacles",
      /out of sight/,
    );
  });

  void test("its options draw what varies across cephalopods", async () => {
    const count = (f: Frame, re: RegExp): number =>
      f.marks.filter((m) => re.test(m.key)).length;
    // Rows of suckers: a cuttlefish's four draw more than two.
    const four = await drawn({ form: "cuttlefish", rows: 4 });
    const two = await drawn({ form: "cuttlefish", rows: 2 });
    const rims = (f: Frame): number =>
      f.marks
        .filter((m) => /\/rims$/.test(m.key))
        .reduce((s, m) => s + JSON.stringify(m).length, 0);
    assert.ok(rims(four) > rims(two));
    // Mottling draws patches; none draws none.
    assert.ok(
      count(
        await drawn({ form: "octopus", markings: "mottled" }),
        /\/pattern\//,
      ) > 0,
    );
    assert.equal(count(await drawn({ form: "octopus" }), /\/pattern\//), 0);
    // A nautilus's cirri, counted.
    const cirri = (n: number): number =>
      new Set(
        draw({ form: "nautilus", cirri: n })
          .marks.map((m) => /\/(t\d+)$/.exec(m.key)?.[1])
          .filter((x) => x !== undefined),
      ).size;
    assert.equal(cirri(90), 90);
    assert.equal(cirri(40), 40);
    // Each pupil its own shape.
    const pupils = new Set(
      ["bar", "round", "w", "pinhole"].map((pupil) =>
        JSON.stringify(
          draw({ form: "cuttlefish", pupil }).marks.filter((m) =>
            m.key.endsWith("/eye/pupil"),
          ),
        ),
      ),
    );
    assert.equal(pupils.size, 4);
    // Proportions: the arms as long as they are given, in mantle lengths.
    const s = solve(
      cephalopodBuild({ form: "octopus", proportions: { arms: 2.5 } }),
    );
    const longest = Math.max(...s.arms.map((a) => curveLength(a.curve.pts)));
    assert.ok(Math.abs(longest - 2.5) < 1e-9, `${longest}`);
    // A nautilus's coil: its shell widens by "coil" every quarter turn.
    for (const coil of [1.24, 1.33, 1.43]) {
      const sh = shellOf(
        cephalopodBuild({ form: "nautilus", proportions: { coil } }),
      );
      const ratio = sh.rOut(sh.end) / sh.rOut(sh.end - Math.PI / 2);
      assert.ok(Math.abs(ratio - coil) < 1e-9, `${coil}: ${ratio}`);
    }
  });

  void test("its arms keep their length however they bend, and a curvature blend keeps it where a point blend does not", () => {
    for (const asset of COLEOIDS) {
      const want = new Map<string, number>();
      for (const mood of CEPHALOPOD_MOODS) {
        for (const counts of [
          {},
          { jet: 0.5 },
          { crawl: 0.25 },
          { swim: 0.3 },
        ]) {
          let b;
          try {
            b = buildOf(asset, { mood, ...counts });
          } catch {
            continue;
          }
          for (const arm of solve(b).arms) {
            if (arm.tentacle) {
              continue;
            }
            const L = curveLength(arm.curve.pts);
            const was = want.get(arm.key) ?? L;
            want.set(arm.key, was);
            assert.ok(Math.abs(L - was) < 1e-9, `${asset} ${mood} ${arm.key}`);
          }
        }
      }
      assert.ok(want.size === 8, asset);
    }
    // Calm to resting: points blended halfway shorten an arm by more
    // than a fifth; its curvature blended keeps every bit of it.
    const a = solve(buildOf("common_octopus")).arms[1]!.curve;
    const c = solve(buildOf("common_octopus", { mood: "resting" })).arms[1]!
      .curve;
    const L = curveLength(a.pts);
    const mid = a.pts.map((p, i) => lerp3(p, c.pts[i]!, 0.5));
    assert.ok(curveLength(mid) < 0.8 * L, `${curveLength(mid) / L}`);
    const blended = blendCurves(a, c, 0.5);
    assert.ok(Math.abs(curveLength(blended.pts) - L) < 1e-9);
  });

  void test("a strike lengthens a tentacle by its stretch and thins it, keeping its volume", () => {
    for (const asset of FINNED) {
      const rest = solve(buildOf(asset)).arms.find(
        (a) => a.key === "tentacle",
      )!;
      const out = solve(buildOf(asset, { strike: 0.3 })).arms.find(
        (a) => a.key === "tentacle",
      )!;
      const ratio = curveLength(out.curve.pts) / curveLength(rest.curve.pts);
      assert.ok(Math.abs(ratio - STRIKE_STRETCH) < 1e-6, `${asset} ${ratio}`);
      const v = volume(out.curve) / volume(rest.curve);
      assert.ok(Math.abs(v - 1) < 0.01, `${asset} volume ${v}`);
    }
  });

  void test("a jet narrows the mantle and keeps its length, so its volume falls as the square of its girth", () => {
    const mantle = (asset: string, jet: number) => {
      const { body } = solve(buildOf(asset, { jet }));
      let v = 0;
      for (let i = body.HEAD; i + 1 < body.st.length; i++) {
        const [s, t] = [body.st[i]!, body.st[i + 1]!];
        v +=
          (Math.PI *
            (s.rx * s.ry + t.rx * t.ry) *
            (body.d[i + 1]! - body.d[i]!)) /
          2;
      }
      const ends = [body.st[body.HEAD]!.p, body.st[body.st.length - 1]!.p];
      return {
        v,
        length: Math.hypot(
          ends[1]![0] - ends[0]![0],
          ends[1]![2] - ends[0]![2],
        ),
      };
    };
    for (const asset of COLEOIDS) {
      const rest = mantle(asset, 0);
      const squeezed = mantle(asset, 0.55);
      assert.ok(Math.abs(squeezed.length - rest.length) < 0.02, asset);
      const v = squeezed.v / rest.v;
      // Not quite the square: the mantle's opening, by the head, narrows less.
      assert.ok(
        v > JET_SQUEEZE ** 2 - 0.02 && v < JET_SQUEEZE ** 2 + 0.05,
        `${asset} ${v}`,
      );
      assert.ok(v > JET_SQUEEZE ** 3 + 0.1, asset);
    }
  });

  void test("it jets, crawls, swims, strikes and passes clouds by counts, at rest on whole counts", () => {
    const same = (a: Frame, b: Frame): boolean =>
      JSON.stringify(a.marks) === JSON.stringify(b.marks);
    const cases: [string, string][] = [
      ["common_octopus", "jet"],
      ["common_octopus", "crawl"],
      ["common_octopus", "clouds"],
      ["longfin_inshore_squid", "swim"],
      ["longfin_inshore_squid", "strike"],
      ["common_cuttlefish", "jet"],
      ["common_cuttlefish", "swim"],
      ["common_cuttlefish", "strike"],
      ["common_cuttlefish", "clouds"],
      ["chambered_nautilus", "jet"],
    ];
    for (const [asset, count] of cases) {
      const rest = draw({ asset });
      for (const n of [1, 2, 3]) {
        assert.ok(
          same(draw({ asset, [count]: n }), rest),
          `${asset} ${count} ${n}`,
        );
      }
      assert.ok(
        !same(draw({ asset, [count]: 0.4 }), rest),
        `${asset} ${count} moves`,
      );
    }
    // A strike thins the tentacles, and never loses the clubs' suckers.
    for (const asset of ["longfin_inshore_squid", "common_cuttlefish"]) {
      for (const strike of [0, 0.15, 0.25, 0.5]) {
        assert.ok(keys(draw({ asset, strike })).has("suckers"), asset);
      }
    }
  });

  void test("each mood changes the body as a cephalopod's does, and a number given wins", async () => {
    const width = (f: Frame): number => {
      const xs = f.marks.flatMap((m) => {
        const x = exactMarkBox(m);
        return [x.x0, x.x1];
      });
      return Math.max(...xs) - Math.min(...xs);
    };
    const calm = await drawn({ asset: "common_octopus" });
    // Resting curls the arms in, close to the body.
    assert.ok(
      width(await drawn({ asset: "common_octopus", mood: "resting" })) <
        0.8 * width(calm),
    );
    // Alert raises the head and its eyes.
    assert.ok(
      anchor(
        await drawn({ asset: "common_octopus", mood: "alert" }),
        "eye",
      )[1] > anchor(calm, "eye")[1],
    );
    // Hunting spreads the arms.
    assert.ok(
      width(await drawn({ asset: "common_octopus", mood: "hunting" })) >
        width(calm),
    );
    // Camouflaged opens the chromatophores and raises papillae.
    assert.ok(
      keys(await drawn({ asset: "common_octopus", mood: "camouflaged" })).has(
        "papillae",
      ),
    );
    assert.ok(!keys(calm).has("papillae"));
    // A squid changes color, and has no papillae to raise.
    const squid = keys(
      await drawn({ asset: "longfin_inshore_squid", mood: "camouflaged" }),
    );
    assert.ok(squid.has("pattern") && !squid.has("papillae"));
    // Threatened pales and lets out ink; display bluffs without it.
    assert.ok(
      keys(await drawn({ asset: "common_cuttlefish", mood: "threatened" })).has(
        "ink",
      ),
    );
    const display = await drawn({
      asset: "common_cuttlefish",
      mood: "display",
    });
    assert.ok(keys(display).has("display") && !keys(display).has("ink"));
    // A nautilus threatened withdraws, only its hood left at the aperture.
    const shut = keys(
      await drawn({ asset: "chambered_nautilus", mood: "threatened" }),
    );
    assert.ok(shut.has("hood") && !shut.has("eye") && !shut.has("tentacles"));
    const out = keys(await drawn({ asset: "chambered_nautilus" }));
    assert.ok(out.has("hood") && out.has("eye") && out.has("tentacles"));
    // A number given wins over the mood.
    assert.ok(
      keys(await drawn({ asset: "common_octopus", ink: 1 })).has("ink"),
    );
    assert.ok(
      !keys(
        await drawn({ asset: "common_octopus", mood: "threatened", ink: 0 }),
      ).has("ink"),
    );
  });

  void test("its ink leaves the funnel behind it and billows clear of the head and the eyes", async () => {
    for (const asset of COLEOIDS) {
      for (const facing of ["right", "left"]) {
        for (const view of ["side", "above"]) {
          const f = await drawn({ asset, facing, view, mood: "threatened" });
          const what = `${asset} ${facing} ${view}`;
          const ink = marksOf(f, "ink");
          assert.ok(ink.length > 0, what);
          const face = [
            ...marksOf(f, "eye"),
            ...marksOf(f, "eyeFar"),
            ...marksOf(f, "head"),
          ];
          assert.ok(marksOf(f, "eye").length > 0, what);
          assert.ok(marksOf(f, "head").length > 0, what);
          for (const key of ["cloud", "core"]) {
            assert.ok(!overlap(marksOf(f, "ink", key), face), `${what} ${key}`);
          }
          // The stream starts at the funnel's mouth, under the animal,
          // so no part of the face is ever beneath it.
          const last = Math.max(...ink.map((m) => f.marks.indexOf(m)));
          const first = Math.min(...face.map((m) => f.marks.indexOf(m)));
          assert.ok(last < first, `${what} order`);
          // From the side, at the funnel's mouth as drawn; from above
          // the funnel is under the mantle, not drawn and not named.
          const mouth = f.nodes.get("n")!.anchors["siphon"];
          assert.equal(mouth !== undefined, view === "side", what);
          if (mouth !== undefined) {
            const stream = marksOf(f, "ink", "stream").flatMap(outlines);
            assert.ok(
              Math.min(...stream.map((l) => offLine(l, mouth))) < 0.03,
              `${what} stream`,
            );
          }
        }
      }
    }
  });

  void test("its funnel lies below its eye at rest and through a jet, and an octopus's water leaves under its arms", async () => {
    for (const asset of COLEOIDS) {
      for (let i = 0; i < 10; i++) {
        const f = await drawn({ asset, jet: i / 10 });
        const what = `${asset} jet ${i / 10}`;
        const funnel = marksOf(f, "siphon");
        assert.ok(funnel.length > 0, what);
        for (const part of ["iris", "pupil"]) {
          assert.ok(!overlap(funnel, marksOf(f, "eye", part)), what);
        }
        const jet = marksOf(f, "jet");
        if (jet.length > 0) {
          assert.ok(!overlap(jet, marksOf(f, "eye")), `${what} water`);
          const water = Math.max(...jet.map((m) => f.marks.indexOf(m)));
          for (const arm of ["arm1", "arm2", "arm3", "arm4"]) {
            for (const m of marksOf(f, arm)) {
              assert.ok(f.marks.indexOf(m) > water, `${what} ${arm}`);
            }
          }
        }
      }
    }
  });

  void test("a nautilus's hood and body chamber are named where they show, drawn in or out", async () => {
    for (const view of ["side", "above"]) {
      for (const mood of ["calm", "resting", "threatened"]) {
        const f = await drawn({ asset: "chambered_nautilus", view, mood });
        const hood = marksOf(f, "hood").flatMap(outlines);
        const shell = marksOf(f, "shell", "shape").flatMap(outlines);
        const p = anchor(f, "hood");
        const what = `${view} ${mood}`;
        assert.ok(
          hood.some((o) => insidePolygon(o, p)),
          what,
        );
        assert.ok(!shell.some((o) => insidePolygon(o, p)), what);
      }
    }
    const cut = await drawn({ asset: "chambered_nautilus", section: true });
    const p = anchor(cut, "bodyChamber");
    const on = (key: string): boolean =>
      marksOf(cut, key)
        .flatMap(outlines)
        .some((o) => insidePolygon(o, p));
    assert.ok(on("bodyChamber") && !on("whorls"));
  });

  void test("a nautilus's siphuncle runs through every septum to the body, which lies against the last", async () => {
    for (const facing of ["right", "left"]) {
      for (const chambers of [8, 30]) {
        const f = await drawn({
          asset: "chambered_nautilus",
          section: true,
          facing,
          chambers,
        });
        const septa = marksOf(f, "septa").flatMap(outlines);
        const [cord] = marksOf(f, "siphuncle").flatMap(outlines);
        const [body] = marksOf(f, "bodyChamber").flatMap(outlines);
        assert.ok(septa.length >= Math.min(chambers, 8));
        septa.forEach((line, i) => {
          const near = Math.min(...cord!.map((p) => offLine(line, p)));
          assert.ok(near < 0.02, `septum ${i}: ${near}`);
        });
        assert.ok(insidePolygon(body!, cord![0]!), "it starts in the body");
        // The body's back is the last septum's curve.
        for (const p of septa[0]!) {
          assert.ok(offLine([...body!, body![0]!], p) < 0.005);
        }
      }
    }
  });

  void test("a nautilus's pinhole stands out from its iris, and its outline turns by little at each step", async () => {
    const f = await drawn({ asset: "chambered_nautilus" });
    const light = (m: Mark): number => {
      const [r, g, b] = m.fill!;
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [iris] = marksOf(f, "eye", "iris");
    const [pupil] = marksOf(f, "eye", "pupil");
    assert.ok(light(iris!) - light(pupil!) > 0.5);
    const coil = marksOf(f, "shell", "shape").flatMap(outlines)[0]!;
    const turns = coil.slice(1, -1).map((p, i) => {
      const [a, c] = [coil[i]!, coil[i + 2]!];
      const d =
        Math.atan2(c[1] - p[1], c[0] - p[0]) -
        Math.atan2(p[1] - a[1], p[0] - a[0]);
      return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    });
    const sharp = turns.filter((t) => t > 0.2).length;
    assert.ok(sharp <= 4, `${sharp} corners`);
  });

  void test("facing left mirrors it, anchors and box", async () => {
    for (const asset of SPECIES) {
      for (const view of ["side", "above"]) {
        const r = await drawn({ asset, view });
        const l = await drawn({ asset, view, facing: "left" });
        const [x0, y0, x1, y1] = box(r);
        const [lx0, ly0, lx1, ly1] = box(l);
        const what = `${asset} ${view}`;
        // Placed in the frame by its box, so mirrored about the box's middle.
        const mid = (x0! + x1!) / 2;
        const lmid = (lx0! + lx1!) / 2;
        assert.ok(Math.abs(x1! - x0! - (lx1! - lx0!)) < 1e-6, what);
        assert.ok(
          Math.abs(y0! - ly0!) < 1e-6 && Math.abs(y1! - ly1!) < 1e-6,
          what,
        );
        // Its own anchors, not the box's left and right, which swap.
        for (const k of ["eye", "head", "siphon", "beak"]) {
          // Named facing either way, or neither: the funnel from above.
          const a = r.nodes.get("n")!.anchors[k];
          const b = l.nodes.get("n")!.anchors[k];
          assert.equal(a === undefined, b === undefined, `${what} ${k}`);
          if (a === undefined || b === undefined) {
            continue;
          }
          assert.ok(
            Math.abs(a[0] - mid + (b[0] - lmid)) < 1e-6,
            `${what} ${k}`,
          );
          assert.ok(Math.abs(a[1] - b[1]) < 1e-6, `${what} ${k}`);
        }
      }
    }
  });

  void test("every species stays inside its box in every mood, count and view, and an octopus's arms stay on the bottom", async () => {
    for (const asset of SPECIES) {
      await drawn({ asset });
      const counts =
        asset === "chambered_nautilus"
          ? [{}, { jet: 0.45 }]
          : OCTOPUSES.includes(asset)
            ? [
                {},
                { jet: 0.42 },
                { jet: 0.9 },
                { crawl: 0.25 },
                { crawl: 0.95 },
              ]
            : [{}, { jet: 0.5 }, { swim: 0.25 }, { strike: 0.3 }];
      for (const view of ["side", "above"]) {
        for (const facing of ["right", "left"]) {
          for (const mood of CEPHALOPOD_MOODS) {
            for (const c of counts) {
              const props = { asset, view, facing, mood, ...c };
              const f = draw(props);
              if (errors(f).length > 0) {
                continue;
              }
              const [x0, y0, x1, y1] = box(f);
              for (const m of f.marks) {
                const b = exactMarkBox(m);
                assert.ok(
                  b.x0 >= x0! - 1e-6 &&
                    b.x1 <= x1! + 1e-6 &&
                    b.y0 >= y0! - 1e-6 &&
                    b.y1 <= y1! + 1e-6,
                  `${JSON.stringify(props)} ${m.key} leaves the box`,
                );
              }
            }
          }
        }
      }
      if (OCTOPUSES.includes(asset)) {
        for (const mood of CEPHALOPOD_MOODS) {
          for (const crawl of [0, 0.25, 0.5, 0.75]) {
            for (const arm of solve(buildOf(asset, { mood, crawl })).arms) {
              const low = Math.min(...arm.curve.pts.map((p) => p[2]));
              assert.ok(
                low > -0.02,
                `${asset} ${mood} ${crawl} ${arm.key} ${low}`,
              );
            }
          }
        }
      }
    }
  });

  void test("refuses in words, naming the prop", () => {
    const e = (props: Record<string, unknown>): string =>
      errors(draw(props))[0] ?? "";
    assert.match(
      e({ mood: "angry" }),
      /^node "n": prop "mood": there is no mood "angry".*a Cephalopod's moods are calm, resting, alert, camouflaged, threatened, display, hunting/,
    );
    assert.match(
      e({ form: "nautilus", mood: "camouflaged" }),
      /prop "mood": a nautilus has no chromatophores/,
    );
    assert.match(
      e({ form: "nautilus", mood: "display" }),
      /prop "mood": "display" is a startle display .* a nautilus has none: it withdraws into its shell/,
    );
    assert.match(
      e({ form: "squid", display: 1 }),
      /prop "display": .*a squid's is not drawn/,
    );
    assert.match(
      e({ form: "nautilus", ink: 1 }),
      /prop "ink": a nautilus has no ink sac/,
    );
    assert.match(
      e({ form: "squid", clouds: 1 }),
      /prop "clouds": .*a squid's are not drawn/,
    );
    assert.match(
      e({ form: "nautilus", clouds: 1 }),
      /prop "clouds": a nautilus has no chromatophores/,
    );
    assert.match(
      e({ form: "squid", crawl: 1 }),
      /prop "crawl": "crawl" counts an octopus's steps on its arms, and a squid swims with its fins and its jet/,
    );
    assert.match(
      e({ form: "octopus", swim: 1 }),
      /prop "swim": .*an octopus has none: count jets with "jet", or steps with "crawl"/,
    );
    assert.match(
      e({ form: "octopus", strike: 1 }),
      /prop "strike": .*an octopus has eight arms and no tentacles/,
    );
    assert.match(
      e({ form: "cuttlefish", section: true }),
      /prop "section": .*a cuttlefish's insides are not drawn/,
    );
    assert.match(
      e({ form: "nautilus", section: true, view: "above" }),
      /prop "section": .*give "view": "side"/,
    );
    assert.match(
      e({ form: "squid", cirri: 30 }),
      /prop "cirri": .*a squid has eight arms and two tentacles/,
    );
    assert.match(
      e({ form: "nautilus", chambers: 20 }),
      /prop "chambers": .*give "section": true too/,
    );
    assert.match(
      e({ marks: 20 }),
      /prop "marks": .*give "markings": "mottled" too/,
    );
    assert.match(
      e({ form: "nautilus", eyespots: true }),
      /prop "eyespots": a nautilus has no eyespots/,
    );
  });

  void test("its species round-trip: pinned, drawn by Cephalopod alone, and the node's props over the build", async () => {
    assert.equal(ASSET_PROPS.Cephalopod, "asset");
    assert.deepEqual(
      assetNames({
        add: [
          { id: "a", use: "Cephalopod", props: { asset: "common_octopus" } },
        ],
      }),
      ["common_octopus"],
    );
    for (const name of SPECIES) {
      const t = text(name);
      const s = JSON.parse(t) as Asset<SpeciesBody>;
      assert.equal(s.body.plan, "Cephalopod");
      // A squid can be cut open; the others can't.
      assert.deepEqual(
        s.views,
        s.body.build.form === "squid"
          ? ["lateral", "top", "section"]
          : ["lateral", "top"],
      );
      assert.equal(encodeAsset(s), t, name);
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      const taxon = s.terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      assert.ok(TAXA[taxon] !== undefined, name);
      for (const mood of CEPHALOPOD_MOODS) {
        const f = await drawn({ asset: name, mood });
        // Every refusal names the prop it is about; the rest draw.
        for (const r of errors(f)) {
          assert.match(r, /prop "mood"/, `${name} ${mood}`);
        }
      }
      // What the species says it has, it draws, in some mood or count.
      const k = new Set(
        (
          await Promise.all(
            [
              {},
              { mood: "threatened" },
              { mood: "display" },
              { mood: "hunting" },
              { mood: "camouflaged" },
              { jet: 0.45 },
              { section: true },
              { close: "skin" },
            ].map((p) => drawn({ asset: name, ...p })),
          )
        ).flatMap((f) => (errors(f).length > 0 ? [] : [...keys(f)])),
      );
      for (const p of s.parts) {
        assert.ok(k.has(p.key), `${name}.${p.key}`);
      }
    }
    const octopus = (JSON.parse(text("common_octopus")) as Asset<SpeciesBody>)
      .body.build;
    const shorter = await drawn({
      asset: "common_octopus",
      proportions: { arms: 3 },
    });
    assert.deepEqual(
      shorter.marks,
      draw(overBuild(octopus, { proportions: { arms: 3 } })).marks,
    );
    const [e] = errors(await drawn({ asset: "orca" }));
    assert.match(
      e!,
      /prop "asset": "orca" is drawn by Cetacean, not Cephalopod/,
    );
    // A build holds what the animal is, never what it does.
    for (const k of [
      "mood",
      "jet",
      "crawl",
      "swim",
      "strike",
      "clouds",
      "section",
      "chambers",
      "rise",
      "curl",
      "spread",
      "raise",
      "paling",
      "camouflage",
      "ink",
      "display",
      "flat",
      "view",
      "facing",
    ]) {
      assert.ok(!BUILD_PROPS.Cephalopod!.includes(k), k);
    }
  });

  void test("a squid cut open lies on its back, each organ where a dissection finds it", async () => {
    for (const name of SQUIDS) {
      const f = await drawn({ asset: name, section: true });
      assert.deepEqual(errors(f), [], name);
      const box = (part: string) => {
        const bs = f.marks
          .filter((m) => m.key.split("/").includes(part))
          .map((m) => exactMarkBox(m));
        assert.ok(bs.length > 0, `${name}.${part}`);
        const x0 = Math.min(...bs.map((b) => b.x0));
        const x1 = Math.max(...bs.map((b) => b.x1));
        const y0 = Math.min(...bs.map((b) => b.y0));
        const y1 = Math.max(...bs.map((b) => b.y1));
        return { x0, x1, y0, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      };
      // It faces right on its back, so its left is the lower side.
      const middle = box("pen").y;
      const heart = box("systemicHeart");
      for (const [right, left] of [
        ["gill", "gill2"],
        ["branchialHeart", "branchialHeart2"],
        ["renalSac", "renalSac2"],
        ["stomach", "cecum"],
      ] as const) {
        assert.ok(box(right).y > middle, `${name}.${right}`);
        assert.ok(box(left).y < middle, `${name}.${left}`);
      }
      for (const side of ["", "2"]) {
        // A heart at each gill's base, the third between them.
        const own = box(`branchialHeart${side}`);
        assert.ok(Math.abs(own.x - box(`gill${side}`).x0) < own.x1 - own.x0);
        assert.ok(Math.abs(own.x - heart.x) < heart.x1 - heart.x0, name);
      }
      // Forward from the tip: testis, stomach, heart, gland, anus.
      const order = ["testis", "stomach", "systemicHeart", "digestiveGland"];
      order.reduce((a, b) => {
        assert.ok(box(a).x < box(b).x, `${name}: ${a} behind ${b}`);
        return b;
      });
      assert.ok(box("anus").x > box("inkSac").x, name);
      // The ink sac lies beside the rectum.
      assert.ok(box("inkSac").x0 < box("rectum").x1, name);
      // Framed on the cut: the arms run only a little way past the head
      // and out of the frame, so the opened mantle takes most of it.
      const wall = box("mantleWall");
      const all = box("cephalopod");
      const length = wall.x1 - wall.x0;
      assert.ok(all.x1 - box("head").x1 < 0.4 * length, name);
      assert.ok(length > 0.6 * (all.x1 - all.x0), name);
      assert.ok(!keys(f).has("club") && !keys(f).has("suckers"), name);
    }
    const squid = { asset: "longfin_inshore_squid" };
    const e = async (props: Record<string, unknown>) =>
      errors(await drawn({ ...squid, ...props }))[0]!;
    assert.match(
      await e({ section: true, view: "above" }),
      /prop "view": .*from below/,
    );
    assert.match(
      await e({ section: true, jet: 0.5 }),
      /prop "jet": a squid cut open lies still/,
    );
    assert.match(
      await e({ section: true, mood: "hunting" }),
      /prop "mood": a squid cut open lies still/,
    );
    const named = evaluateScene(
      {
        name: "t",
        nodes: [
          { id: "n", use: "Cephalopod", props: squid },
          {
            id: "c",
            use: "Callouts",
            props: { labels: [{ to: "n.inkSac", text: "ink sac" }] },
          },
        ],
        params: {},
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
      { assets: PINS },
    );
    assert.match(
      errors(named)[0]!,
      /"n\.inkSac" is not drawn now: .*give "section": true/,
    );
    for (const part of ["club", "suckers"]) {
      const cut = evaluateScene(
        {
          name: "t",
          nodes: [
            {
              id: "n",
              use: "Cephalopod",
              props: { ...squid, section: true },
            },
            {
              id: "c",
              use: "Callouts",
              props: { labels: [{ to: `n.${part}`, text: part }] },
            },
          ],
          params: {},
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
        { assets: PINS },
      );
      assert.match(
        errors(cut)[0] ?? "",
        new RegExp(`"n\\.${part}" is not drawn now: .*leave "section" out`),
        part,
      );
    }
  });

  void test("up close, its chromatophores open with camouflage and shut with paling", () => {
    const widest = (f: Frame): number =>
      Math.max(
        ...f.marks
          .filter((m) => /chromatophores\/s\d+$/.test(m.key))
          .map((m) => {
            const b = exactMarkBox(m);
            return b.x1 - b.x0;
          }),
      );
    for (const asset of [
      "common_octopus",
      "longfin_inshore_squid",
      "common_cuttlefish",
    ]) {
      const at = (more: Record<string, unknown>) =>
        draw({ asset, close: "skin", ...more });
      const shut = at({ paling: 1 });
      const rest = at({});
      const open = at({ camouflage: 1 });
      for (const f of [shut, rest, open]) {
        assert.deepEqual(errors(f), [], asset);
        for (const k of [
          "chromatophores",
          "radialMuscles",
          "iridophores",
          "leucophores",
          "epidermis",
          "dermis",
        ]) {
          assert.ok(keys(f).has(k), `${asset} ${k}`);
        }
        assert.ok(!keys(f).has("mantle"), asset);
        // One box however open they are.
        assert.deepEqual(box(f), box(rest), asset);
      }
      // From a dot to a disc many times as wide.
      assert.ok(widest(shut) < widest(rest), asset);
      assert.ok(widest(rest) < widest(open), asset);
      assert.ok(widest(open) > 8 * widest(shut), asset);
      // The muscles pull it open: shorter and thicker as it opens.
      const muscle = (f: Frame) =>
        f.marks.find((m) => m.key.endsWith("radialMuscles"))!;
      assert.ok(muscle(open).width > muscle(shut).width, asset);
      // Each label's end on what it names, however open the sacs are.
      const shapes = (f: Frame, k: RegExp): Vec[][] =>
        f.marks.filter((m) => k.test(m.key)).flatMap(outlines);
      const inside = (f: Frame, k: RegExp, p: Vec): boolean =>
        shapes(f, k).some((o) => insidePolygon(o, p));
      const near = (f: Frame, k: RegExp, p: Vec, by: number): boolean =>
        shapes(f, k).some((o) =>
          o.slice(1).some((q, i) => {
            const a = o[i]!;
            const [dx, dy] = [q[0] - a[0], q[1] - a[1]];
            const t = Math.max(
              0,
              Math.min(
                1,
                ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) /
                  (dx * dx + dy * dy || 1),
              ),
            );
            return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]) <= by;
          }),
        );
      const sacs = /chromatophores\/s\d+$/;
      for (const f of [shut, rest, open]) {
        const says = `${asset} ${widest(f)}`;
        assert.ok(inside(f, sacs, anchor(f, "chromatophores")), says);
        const pull = anchor(f, "radialMuscles");
        assert.ok(near(f, /radialMuscles$/, pull, 0.01), says);
        assert.ok(!inside(f, sacs, pull), says);
        assert.ok(
          near(f, /iridophores\/plates$/, anchor(f, "iridophores"), 0.02),
          says,
        );
        assert.ok(
          inside(f, /leucophores\/w\d+$/, anchor(f, "leucophores")),
          says,
        );
        assert.ok(inside(f, /cut\/epidermis$/, anchor(f, "epidermis")), says);
        assert.ok(inside(f, /dermis\/body$/, anchor(f, "dermis")), says);
      }
    }
    for (const [props, prop, words] of [
      [
        { asset: "chambered_nautilus", close: "skin" },
        "close",
        /a nautilus has none/,
      ],
      [
        { form: "squid", close: "skin", section: true },
        "section",
        /leave "section" out/,
      ],
      [
        { form: "octopus", close: "skin", crawl: 1 },
        "crawl",
        /leave "crawl" out/,
      ],
      [
        { form: "octopus", close: "skin", view: "above" },
        "view",
        /leave "view" out/,
      ],
      [{ form: "cuttlefish", close: "skin", ink: 1 }, "ink", /leave "ink" out/],
    ] as const) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });
});
