import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { airOf, LIFT_PARTS, strokeOf } from "../src/avian-lift.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { SpeciesBody } from "../src/species.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

/** The birds that fly: those whose wing a lens can cut across. */
const FLIERS = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -".json".length))
  .filter((n) => {
    const { body, parts } = JSON.parse(text(n)) as Asset<SpeciesBody>;
    return body.plan === "Avian" && parts.some((p) => p.key === "lens");
  });
const SPECIES = [...FLIERS, "emperor_penguin"];
const PINS: AssetTable = Object.fromEntries(
  SPECIES.map((n) => [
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

async function drawn(
  props: Record<string, unknown>,
  labels: readonly string[] = [],
): Promise<Frame> {
  const scene = {
    name: "t",
    nodes: [
      { id: "n", use: "Avian", props },
      ...(labels.length === 0
        ? []
        : [
            {
              id: "c",
              use: "Callouts",
              props: { labels: labels.map((k) => ({ to: `n.${k}`, text: k })) },
            },
          ]),
    ],
    params: {},
    camera: {},
  };
  const draw = () =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
  await draw().pending;
  return draw();
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

/** The parcels' marks, each as where it is drawn. */
const parcels = (f: Frame): [number, number][] =>
  f.marks
    .filter(
      (m) => m.key.split("/").includes("parcels") && /\/p\d+$/.test(m.key),
    )
    .map((m) => [m.matrix[4], m.matrix[5]]);

const FLYING = { asset: "bald_eagle", pose: "fly" };

void suite(
  "a flying bird's wing cut across in a lens: the air it turns down, the pressure lower above it, and its lift",
  () => {
    void test("parcels let go together pass over the top first and never meet those below again", () => {
      for (const stroke of [0, 1]) {
        const air = airOf(stroke);
        // The two rows either side of the line of air that meets the
        // leading edge, one over the top and one under.
        const over = (t: number) => air.parcel(0.2, t);
        const under = (t: number) => air.parcel(-0.9, t);
        const reach = (at: (t: number) => readonly [number, number]) => {
          let t = 0;
          while (at(t)[0] < 2 && t < 20) {
            t += 0.05;
          }
          return t;
        };
        const first = reach(over);
        const second = reach(under);
        assert.ok(first < second - 1, `${first} ${second}`);
        // Long after, the one over the top is still ahead.
        assert.ok(over(12)[0] > under(12)[0] + 1);
      }
    });

    void test("the pressure is lower above the wing than below it, and lower than the free stream's", () => {
      const air = airOf(0);
      const mid = (air.leading + 2) / 2;
      const above = air.pressure([mid, 0.6]);
      const below = air.pressure([mid, -0.35]);
      assert.ok(above < 0, `${above}`);
      assert.ok(below > above + 0.5, `${below} ${above}`);
    });

    void test("the air leaves the trailing edge turned down, and the lift points up, square to the air", async () => {
      const f = await drawn({ ...FLYING, lift: 0.5 });
      assert.deepEqual(errors(f), []);
      for (const k of LIFT_PARTS) {
        assert.ok(keys(f).has(k), k);
      }
      const a = f.nodes.get("n")!.anchors;
      const at = (k: string) => a[k];
      const te = at("trailingEdge")!;
      const wash = at("downwash")!;
      // The bird faces right, so the air goes left past it.
      assert.ok(
        wash[0] < te[0] && wash[1] < te[1],
        `${wash.join()} ${te.join()}`,
      );
      const lift = at("lift")!;
      const section = at("wingSection")!;
      assert.ok(lift[1] > section[1]);
      // Gliding, it stands over the wing, between its edges.
      const le = at("leadingEdge")!;
      assert.ok(
        lift[0] < le[0] && lift[0] > te[0],
        `${lift.join()} ${le.join()} ${te.join()}`,
      );
    });

    void test("on the downstroke its lift is larger and tilts forward, the thrust; on the upstroke it gives little", () => {
      const glide = strokeOf(0);
      const down = strokeOf(1);
      const up = strokeOf(-1);
      assert.ok(Math.abs(glide.lift - 1) < 1e-9);
      assert.ok(down.lift > 1.2 && down.meets > 0);
      assert.ok(up.lift < 0.35 && up.lift > 0);
      // A kind whose upstroke carries a quarter of a wingbeat's lift,
      // as a hummingbird's does, gives a third of its downstroke's then.
      const hum = strokeOf(-1, 0.25).lift / strokeOf(1, 0.25).lift;
      assert.ok(Math.abs(hum - 1 / 3) < 1e-9, `${hum}`);
      // Wherever it is in the stroke, the angle stays one a wing flies at.
      for (let s = -1; s <= 1; s += 0.125) {
        for (const share of [0.1, 0.25]) {
          const a = (strokeOf(s, share).attack * 180) / Math.PI;
          assert.ok(a > -12 && a < 10, `${s} ${share} ${a}`);
        }
      }
    });

    void test("at rest on a whole count, a line has come off the wing in the lens, its upper half ahead", async () => {
      for (const props of [
        { ...FLYING, lift: 1 },
        { ...FLYING, lift: 2, wings: 0.2 },
        { ...FLYING, lift: 2, flap: 2 },
      ]) {
        const f = await drawn(props);
        const a = f.nodes.get("n")!.anchors;
        const te = a["trailingEdge"]!;
        const at = a["lens"]!;
        const glass = f.marks.find((m) => /\/lens\/glass$/.test(m.key))!;
        const { x0, x1 } = markBox(glass);
        const radius = (x1 - x0) / 2;
        // Each line's parcels, under the section first, over it after.
        const lines = new Map<string, [number, number, number][]>();
        for (const m of f.marks) {
          const k = /\/parcels\/(line\d+)\/p(\d+)$/.exec(m.key);
          if (k !== null) {
            lines.set(k[1]!, [
              ...(lines.get(k[1]!) ?? []),
              [Number(k[2]), m.matrix[4], m.matrix[5]],
            ]);
          }
        }
        const off = [...lines.values()].filter((all) => {
          // The rows that pass nearest the section, over it and under it.
          const ps = all.filter(([i]) => i >= 2 && i <= 8);
          const inLens = ps.every(
            ([, x, y]) => Math.hypot(x - at[0], y - at[1]) < radius,
          );
          // The air goes left past a bird facing right.
          const behind = ps.every(([, x]) => x < te[0]);
          const mean = (over: boolean) => {
            const half = ps.filter(([i]) => i >= 5 === over);
            return half.reduce((s, [, x]) => s + x, 0) / half.length;
          };
          return inLens && behind && mean(false) - mean(true) > 0.1 * radius;
        });
        assert.ok(off.length > 0, JSON.stringify(props));
      }
    });

    void test("a line is broken at the wing, and stays broken in its wake", async () => {
      for (const lift of [0, 0.3, 0.6, 1]) {
        const f = await drawn({ ...FLYING, lift, flap: 1.5 });
        const le = f.nodes.get("n")!.anchors["leadingEdge"]!;
        const by = new Map<string, Frame["marks"][number][]>();
        for (const m of f.marks) {
          const k = /\/parcels\/(line\d+)\//.exec(m.key);
          if (k !== null) {
            by.set(k[1]!, [...(by.get(k[1]!) ?? []), m]);
          }
        }
        for (const [line, ms] of by) {
          const keyOf = (m: Frame["marks"][number]) => m.key.split("/").at(-1)!;
          const joined = ms.some((m) => keyOf(m) === "join");
          const middle = ms
            .filter((m) => ["p4", "p5"].includes(keyOf(m)))
            .map((m) => m.matrix[4]);
          // Whole only while it is still ahead of the leading edge.
          if (middle.some((x) => x < le[0])) {
            assert.ok(!joined, `${lift} ${line}`);
          }
          if (!joined) {
            assert.ok(ms.some((m) => keyOf(m) === "over"));
            assert.ok(ms.some((m) => keyOf(m) === "under"));
          }
        }
      }
    });

    void test("a wingbeat goes down, then up with the wing partly folded, and a whole count rests as it began", async () => {
      const wing = async (flap: number) => {
        const f = await drawn({ ...FLYING, flap });
        const shape = f.marks.find((m) => /\/wing\/shape$/.test(m.key));
        assert.ok(shape !== undefined);
        const box = markBox(shape);
        return {
          reach: Math.hypot(box.x1 - box.x0, box.y1 - box.y0),
          // Seen from the side, the wing is level at the bottom of its
          // stroke and stands highest at the top.
          tall: box.y1 - box.y0,
          marks: f.marks,
        };
      };
      const rest = await wing(0);
      const bottom = await wing(1.25);
      const up = await wing(1.5);
      const top = await wing(1.75);
      const again = await wing(2);
      assert.ok(up.reach < 0.85 * rest.reach, `${up.reach} ${rest.reach}`);
      assert.ok(bottom.tall < rest.tall && rest.tall < top.tall);
      assert.deepEqual(again.marks, rest.marks);
    });

    void test("its box holds the bird and its lens at every point of the beat, and stays the same", async () => {
      assert.ok(FLIERS.length >= 20);
      for (const asset of FLIERS) {
        for (const facing of ["right", "left"]) {
          let first: ReturnType<typeof markBox> | undefined;
          // A whole count is the downstroke at its fastest, its arrow
          // longest; at 0 the bird glides, and has none. Facing left is
          // the mirror of it, seen where the wings and arrow reach most.
          const flaps =
            facing === "right" ? [0, 0.25, 0.5, 0.75, 1] : [0.75, 1];
          for (const wings of [0.2, 1]) {
            for (const flap of flaps) {
              const at = `${asset} ${facing} wings ${wings} flap ${flap}`;
              const f = await drawn({
                asset,
                pose: "fly",
                facing,
                wings,
                flap,
                lift: 1,
              });
              const box = f.nodes.get("n")!.box;
              first ??= box;
              assert.deepEqual(box, first, at);
              const eps = 1e-6 * (box.x1 - box.x0);
              for (const m of f.marks) {
                const b = markBox(m);
                assert.ok(
                  b.x0 >= box.x0 - eps &&
                    b.y0 >= box.y0 - eps &&
                    b.x1 <= box.x1 + eps &&
                    b.y1 <= box.y1 + eps,
                  `${at}: ${m.key}`,
                );
              }
              // The arrows under the lens and the air meeting it are
              // among them.
              for (const part of [
                "flight",
                "oncoming",
                "lift",
                ...(flap === 0 ? [] : ["wingMotion"]),
              ]) {
                assert.ok(
                  f.marks.some((m) => m.key.split("/").includes(part)),
                  `${at}: ${part}`,
                );
              }
            }
          }
        }
      }
    });

    void test("its count moves the air on, a line of parcels a count, and the picture keeps its marks", async () => {
      const at = (lift: number, flap = 0) =>
        drawn({ ...FLYING, lift, flap }).then(parcels);
      const [a, b, c] = await Promise.all([at(0), at(0.5), at(1)]);
      assert.equal(a.length, b.length);
      assert.ok(a.length >= 40);
      assert.notDeepEqual(a, b);
      // A whole count brings every line to where the next one was.
      for (const [i, p] of a.entries()) {
        assert.ok(Math.hypot(p[0] - c[i]![0], p[1] - c[i]![1]) < 1e-6);
      }
      const flapping = await at(0.5, 1.5);
      assert.equal(flapping.length, a.length);
    });

    void test("draws no key inside the lens that names a part of the bird", async () => {
      const bird = keys(await drawn({ ...FLYING, flap: 1.5 }));
      const lens = keys(await drawn({ ...FLYING, flap: 1.5, lift: 1 }));
      const named = new Set(PLAN_PARTS["Avian"]!.map(([k]) => k));
      const lifted = new Set<string>(LIFT_PARTS);
      for (const k of lens) {
        if (!bird.has(k) && !lifted.has(k)) {
          assert.ok(!named.has(k), k);
        }
      }
      // A part the bird has is drawn by it alone, not inside the lens too.
      const inside = (await drawn({ ...FLYING, flap: 1.5, lift: 1 })).marks
        .map((m) => m.key.split("/"))
        .filter((p) => p.some((k) => lifted.has(k)));
      for (const p of inside) {
        for (const k of p) {
          assert.ok(lifted.has(k) || !named.has(k), p.join("/"));
        }
      }
    });

    void test("facing left, the lens is mirrored under the bird", async () => {
      const right = await drawn({ ...FLYING, lift: 0.5 });
      const left = await drawn({ ...FLYING, lift: 0.5, facing: "left" });
      const anchors = (f: Frame) => f.nodes.get("n")!.anchors;
      const [r, l] = [anchors(right), anchors(left)];
      // The same height, and each on its own bird's side of the middle
      // as its beak is.
      assert.ok(Math.abs(r["lens"]![1] - l["lens"]![1]) < 1e-6);
      const side = (a: Readonly<Record<string, readonly number[]>>) =>
        Math.sign(a["trailingEdge"]![0]! - a["leadingEdge"]![0]!);
      assert.equal(side(r), -1);
      assert.equal(side(l), 1);
    });

    void test("names its parts only with lift, the stroke's only flapping, and refuses lift where no wing turns air", async () => {
      const said = async (props: Record<string, unknown>, to: string) =>
        errors(await drawn(props, [to])).join(" ");
      assert.match(await said(FLYING, "lift"), /give "pose": "fly" and "lift"/);
      assert.equal(await said({ ...FLYING, lift: 1 }, "lowPressure"), "");
      // Gliding, the wing has no stroke to show; flapping, it has.
      assert.match(
        await said({ ...FLYING, lift: 1 }, "wingMotion"),
        /stroke is drawn only while the bird flaps: give "flap"/,
      );
      assert.equal(
        await said({ ...FLYING, lift: 1, flap: 1.5 }, "wingMotion"),
        "",
      );
      assert.equal(await said({ ...FLYING, lift: 1 }, "oncoming"), "");
      for (const [props, says] of [
        [{ asset: "bald_eagle", lift: 1 }, /give "pose": "fly"/],
        [
          { asset: "american_robin", pose: "peck", lift: 1 },
          /give "pose": "fly"/,
        ],
        [
          { asset: "emperor_penguin", pose: "swim", lift: 1 },
          /give "pose": "fly"/,
        ],
        [{ ...FLYING, lift: -1 }, /lift/],
      ] as const) {
        const e = errors(await drawn(props));
        assert.equal(e.length, 1, JSON.stringify(props));
        assert.match(e[0]!, /"lift"|lift/);
        assert.match(e[0]!, says);
      }
    });
  },
);
