/**
 * Lays out species with every part labeled, one after another in the
 * order named, in this process, and prints for each what it drew:
 *
 *     node packages/scene/test/layout-order.ts rice,common_wheat
 *
 * layout-order.test.ts runs it in fresh processes in two orders, since
 * what one layout leaves behind in a module could only show in the
 * layouts after it.
 */

import fs from "node:fs";
import { createHash } from "node:crypto";
import { testShaper } from "./fixtures.ts";
import { versionOf } from "../scripts/figure-asset.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const DIR = new URL("../rigs/species/", import.meta.url);
const names = (process.argv[2] ?? "").split(",").filter((n) => n !== "");

type Species = Asset & {
  parts: { key: string; name: string }[];
  body: { plan: string };
};
const texts = new Map(
  names.map((n) => [n, fs.readFileSync(new URL(`${n}.json`, DIR), "utf8")]),
);
const assets: AssetTable = Object.fromEntries(
  [...texts].map(([n, t]) => [
    n,
    {
      version: versionOf(t),
      sources: (JSON.parse(t) as Asset).sources.map((s) => s.id),
    },
  ]),
);
setAssetLoader((n, version) => {
  const t = texts.get(n);
  return t !== undefined && versionOf(t) === version
    ? (JSON.parse(t) as Asset)
    : undefined;
});

const shaper = await testShaper();

/**
 * The species at rest with every part labeled that it draws at rest,
 * drawn once all it waits for has come.
 */
async function laidOut(name: string): Promise<Frame> {
  let parts = (JSON.parse(texts.get(name)!) as Species).parts;
  for (;;) {
    const f = await drawnWith(name, parts);
    // A label to a part not drawn at rest, a snake's tongue, is an
    // error that leaves every label out: drop it and lay out the rest.
    const wrong = new Set(
      f.issues
        .flatMap((i) =>
          i.severity === "error" && i.node === "c"
            ? [Number(/^labels\[(\d+)\]/.exec(i.prop ?? "")?.[1])]
            : [],
        )
        .filter((n) => Number.isInteger(n)),
    );
    if (wrong.size === 0) {
      return f;
    }
    parts = parts.filter((_, i) => !wrong.has(i));
  }
}

async function drawnWith(
  name: string,
  parts: Species["parts"],
): Promise<Frame> {
  const asset = JSON.parse(texts.get(name)!) as Species;
  const scene: Scene = {
    name,
    params: {},
    camera: {},
    nodes: [
      {
        id: "f",
        use: asset.body.plan,
        props: { asset: name },
        place: [{ center: [0, 0.4] }, { width: 6 }],
      },
      {
        id: "c",
        use: "Callouts",
        props: {
          around: "f",
          labels: parts.map((p) => ({ to: `f.${p.key}`, text: p.name })),
        },
      },
    ],
  };
  const run = () =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets });
  let f = run();
  for (let i = 0; i < 5 && f.pending !== undefined; i++) {
    await f.pending;
    f = run();
  }
  return f;
}

const drawn: Record<string, { marks: string; issues: string[] }> = {};
for (const name of names) {
  const f = await laidOut(name);
  if (f.issues.some((i) => i.severity === "error")) {
    throw new Error(`${name}: ${f.issues.map(formatIssue).join("; ")}`);
  }
  drawn[name] = {
    marks: createHash("sha256")
      .update(JSON.stringify([f.view, f.marks]))
      .digest("hex"),
    issues: f.issues.map(formatIssue),
  };
}
process.stdout.write(JSON.stringify(drawn));
