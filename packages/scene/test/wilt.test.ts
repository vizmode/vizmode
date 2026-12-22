import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { apply } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

/** Every species drawn by Plant, as the catalog has them. */
const PLANTS = fs
  .readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.slice(0, -5))
  .filter(
    (n) =>
      (JSON.parse(text(n)) as Asset<{ plan?: string }>).body.plan === "Plant",
  )
  .sort();

const PINS: AssetTable = Object.fromEntries(
  PLANTS.map((n) => [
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

async function drawn(props: Record<string, unknown>): Promise<Frame> {
  const scene = {
    name: "t",
    nodes: [{ id: "n", use: "Plant", props }],
    params: {},
    camera: {},
  };
  const draw = () =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
  await draw().pending;
  return draw();
}

/**
 * A leaf's blade, by its keys: a herb's or a scapose herb's lamina, a
 * pseudostem's strips, a grass's or an epiphyte's or a vine's leaf, a
 * rosette's faces; not what a leaf carries (its stalk, veins, teeth,
 * spots, a trap or a pitcher).
 */
const BLADE = /^(lamina|leaf\d+|blade\d+|rosetteLeaf\d+)$/;
const NOT_BLADE =
  /^(flowers?|buds|pitcher\d*|lowerPitcher\d*|upperPitchers|lowerPitchers|tendrils|spots|stipules|petiole|veins|midrib|trap|trapFace|lobe|cilia|prey)$/;
const blades = (f: Frame): Mark[] =>
  f.marks.filter((m) => {
    const ks = m.key.split("/");
    return (
      m.fill !== null &&
      ks.some((k) => BLADE.test(k)) &&
      !ks.some((k) => NOT_BLADE.test(k))
    );
  });

/** A subpath's outline in the scene, each cubic as eight chords. */
function outline(m: Mark, pts: readonly number[]): [number, number][] {
  const at = (x: number, y: number) =>
    apply(m.matrix, x, y) as [number, number];
  const out: [number, number][] = [at(pts[0]!, pts[1]!)];
  for (let i = 2; i + 5 < pts.length; i += 6) {
    const [x0, y0] = [pts[i - 2]!, pts[i - 1]!];
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const u = 1 - t;
      const [a, b, c, d] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
      out.push(
        at(
          a * x0 + b * pts[i]! + c * pts[i + 2]! + d * pts[i + 4]!,
          a * y0 + b * pts[i + 1]! + c * pts[i + 3]! + d * pts[i + 5]!,
        ),
      );
    }
  }
  return out;
}

/**
 * Where a closed outline crosses itself, by more than a twentieth of a
 * pixel at a plant's story size (finer, a blade seen edge-on as a
 * sliver, the eye can't tell), as the indexes of the two edges.
 */
function crossing(q: readonly [number, number][]): [number, number] | null {
  const n = q.length;
  const side = (a: number[], b: number[], p: number[]) =>
    (b[0]! - a[0]!) * (p[1]! - a[1]!) - (b[1]! - a[1]!) * (p[0]! - a[0]!);
  for (let i = 0; i < n; i++) {
    const [a, b] = [q[i]!, q[(i + 1) % n]!];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) {
        continue;
      }
      const [c, d] = [q[j]!, q[(j + 1) % n]!];
      const [d1, d2, d3, d4] = [
        side(a, b, c),
        side(a, b, d),
        side(c, d, a),
        side(c, d, b),
      ];
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cd = Math.hypot(d[0] - c[0], d[1] - c[1]);
      const off = Math.min(
        Math.max(Math.abs(d1), Math.abs(d2)) / ab,
        Math.max(Math.abs(d3), Math.abs(d4)) / cd,
      );
      if (off > 0.0006 && d1 * d2 < 0 && d3 * d4 < 0) {
        return [i, j];
      }
    }
  }
  return null;
}

void suite("a wilted leaf hangs as one shape", () => {
  for (const asset of PLANTS) {
    void test(`${asset}'s blades neither cross themselves nor come apart as it wilts`, async () => {
      for (const wilt of [0.25, 0.5, 0.75, 1]) {
        const f = await drawn({ asset, wilt });
        if (f.issues.some((i) => i.severity === "error")) {
          // One that neither sways nor wilts refuses it, by name.
          assert.ok(
            f.issues.some((i) => /wilt/.test(i.message)),
            `${asset} at wilt ${wilt}`,
          );
          return;
        }
        for (const m of blades(f)) {
          // A blade's outline is one closed shape: a herb's lamina, or
          // each of a pseudostem's strips. A rosette's leaf is drawn as
          // the faces of its solid, each its own.
          const lamina = m.key.split("/").includes("lamina");
          if (lamina) {
            assert.equal(m.path.length, 1, `${m.key} at wilt ${wilt}`);
          }
          for (const sub of m.path) {
            assert.ok(sub.closed, `${m.key} at wilt ${wilt}`);
            const at = crossing(outline(m, sub.pts));
            assert.equal(
              at,
              null,
              `${m.key} at wilt ${wilt}: edges ${String(at)}`,
            );
          }
        }
      }
    });
  }
});
