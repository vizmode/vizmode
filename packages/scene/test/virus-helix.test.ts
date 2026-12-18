import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { WHOLE, layersOf } from "../src/virus-draw.ts";
import type { Layer } from "../src/virus-draw.ts";
import { virusBounds, virusBuild } from "../src/virus.ts";

const shaper = await testShaper();

const asset = JSON.parse(
  fs.readFileSync(
    new URL("../rigs/species/tobacco_mosaic_virus.json", import.meta.url),
    "utf8",
  ),
) as { body: { build: Record<string, unknown> }; parts: { key: string }[] };

const buildOf = (props: Record<string, unknown> = {}) =>
  virusBuild({ ...asset.body.build, ...props });
const layers = (props: Record<string, unknown> = {}): Layer[] => {
  const b = buildOf(props);
  return layersOf(b, WHOLE, !b.whole);
};
const of = (key: string, props: Record<string, unknown> = {}): Layer[] =>
  layers(props).filter((l) => l.key === key);

function draw(props: Record<string, unknown>): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        {
          id: "v",
          use: "Virus",
          props: { ...asset.body.build, ...props },
          place: [{ center: [0, 0] }],
        },
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}

/** Every moment of its assembly, by hundredths. */
const MOMENTS = Array.from({ length: 101 }, (_, i) => i / 100);

void suite("a virus in a helix", () => {
  void test("its measures give the proteins and the letters it has", () => {
    const { size, helix } = buildOf();
    const proteins = (size / helix.pitch) * helix.perTurn;
    assert.ok(Math.abs(proteins - 2130) < 10, `${proteins}`);
    assert.ok(Math.abs(proteins * helix.letters - 6395) < 20);
  });

  void test("it is drawn to its measures, whole and up close", () => {
    const { size, helix } = buildOf();
    const [rod] = of("rod");
    const xs = rod!.facets![0]!.map((p) => p[0]);
    const ys = rod!.facets![0]!.map((p) => p[1]);
    const wide = Math.max(...xs) - Math.min(...xs);
    const long = Math.max(...ys) - Math.min(...ys);
    assert.ok(Math.abs(long / wide - size / helix.width) < 1e-6);
    // From above, by its wedges: across, and across its hole.
    const above = of("turn")
      .flatMap((l) => l.facets ?? [])
      .flat()
      .map(([x, y]) => Math.hypot(x - 1.24, y));
    const ratio = Math.max(...above) / Math.min(...above);
    assert.ok(Math.abs(ratio - helix.width / helix.channel) < 1e-6);
  });

  void test("its helix is right-handed, and its RNA lies in the protein", () => {
    // Across the front of a right-handed helix, up is to the right.
    const grooves = of("rod").flatMap((l) => l.lines ?? []);
    const coil = of("rna").flatMap((l) => l.lines ?? []);
    assert.ok(grooves.length > 100 && coil.length > 8);
    for (const line of [...grooves, ...coil]) {
      const [a, z] = [line[0]!, line.at(-1)!];
      assert.ok(z[0] > a[0] && z[1] > a[1]);
    }
    const { helix } = buildOf();
    assert.ok(helix.rna > helix.channel / 2 && helix.rna < helix.width / 2);
    // Three letters to a protein, round the turn seen from above.
    const ring = of("rna").find((l) => (l.dots?.length ?? 0) > 20)!;
    assert.equal(ring.dots!.length, 49);
  });

  void test("whole, nothing of its inside shows", () => {
    assert.equal(of("rna", { whole: true }).length, 0);
    assert.equal(of("channel", { whole: true }).length, 0);
    assert.ok(of("capsid", { whole: true }).length > 0);
  });

  void test("it grows, its RNA drawn in from one end, until none is loose", () => {
    let last = -Infinity;
    let loose = Infinity;
    for (const assemble of MOMENTS) {
      const top = Math.max(
        ...of("rod", { assemble }).flatMap((l) =>
          (l.facets ?? []).flat().map((p) => p[1]),
        ),
      );
      assert.ok(top >= last, `${assemble}`);
      last = top;
      const below = of("looseRna", { assemble })
        .flatMap((l) => l.lines ?? [])
        .filter((l) => l.some((p) => p[1] < -1));
      assert.ok(below.length === 2 || below.length === 0, `${assemble}`);
      const length = below
        .flatMap((l) => l.slice(1).map((p, i) => Math.abs(p[0] - l[i]![0])))
        .reduce((a, b) => a + b, 0);
      assert.ok(length <= loose + 1e-9, `${assemble}`);
      loose = length;
    }
    assert.equal(loose, 0);
    // Finished, what is up close is what it is with no count given.
    const still = (props: Record<string, unknown>) =>
      JSON.stringify(layers(props).filter((l) => l.key.startsWith("rna")));
    assert.equal(still({ assemble: 1 }), still({}));
  });

  void test("nothing jumps", () => {
    for (const key of ["rod", "capsid", "channel", "rna", "rnaLoop"]) {
      let was: readonly number[] | undefined;
      for (const assemble of MOMENTS) {
        const all = of(key, { assemble }).flatMap((l) => [
          ...(l.facets ?? []).flat(),
          ...(l.lines ?? []).flat(),
        ]);
        const now =
          all.length === 0
            ? undefined
            : [
                Math.max(...all.map((p) => p[1])),
                Math.min(...all.map((p) => p[0])),
              ];
        if (was !== undefined && now !== undefined) {
          now.forEach((v, i) => {
            assert.ok(Math.abs(v - was![i]!) < 0.14, `${key} at ${assemble}`);
          });
        }
        was = now;
      }
    }
  });

  void test("it stays in its frame, and draws without complaint", () => {
    for (const props of [
      {},
      { whole: true },
      ...MOMENTS.filter((_, i) => i % 5 === 0).map((assemble) => ({
        assemble,
      })),
    ]) {
      const f = draw(props);
      assert.deepEqual(
        f.issues.filter((i) => i.severity === "error").map(formatIssue),
        [],
      );
      const [x0, y0, x1, y1] = virusBounds(buildOf(props));
      const room = [(x1 - x0) / 2, (y1 - y0) / 2];
      const mid = [(x0 + x1) / 2, (y0 + y1) / 2];
      for (const l of layers(props)) {
        for (const p of [
          ...(l.facets ?? []).flat(),
          ...(l.lines ?? []).flat(),
        ]) {
          assert.ok(
            Math.abs(p[0] - mid[0]!) <= room[0]! &&
              Math.abs(p[1] - mid[1]!) <= room[1]!,
            `${JSON.stringify(props)} ${l.key} ${p[0]} ${p[1]}`,
          );
        }
      }
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(Number.isFinite(b.x0 + b.y0 + b.x1 + b.y1));
      }
    }
  });

  void test("every part it lists is drawn", () => {
    const drawn = new Set(
      [layers(), layers({ assemble: 0.5 })].flat().map((l) => l.key),
    );
    for (const { key } of asset.parts) {
      assert.ok(drawn.has(key), key);
    }
  });

  void test("what it can't do is refused in words naming the prop", () => {
    for (const [props, says] of [
      [{ infect: 1 }, /"infect" is for a virus drawn in the cell.*"assemble"/],
      [{ life: { copy: "nucleus" } }, /"life" is for/],
      [{ host: { size: 10 } }, /"host" is for/],
      [{ assemble: 1.2 }, /"assemble" runs from 0.*not 1\.2/],
      [{ assemble: 0.5, whole: true }, /"whole" draws it uncut/],
      [{ tail: "flexible" }, /"tail" is a phage's/],
    ] as const) {
      assert.throws(() => buildOf(props), says);
    }
    assert.throws(
      () => virusBuild({ form: "enveloped", assemble: 0.5 }),
      /"assemble" is a helical capsid's/,
    );
  });
});
