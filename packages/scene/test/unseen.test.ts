import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);

const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

/**
 * Each case: a plan and a build, a part its drawing leaves out in one
 * view, and a view that draws it; a keyed part that is no anchor is
 * marked so.
 */
const CASES: readonly {
  readonly use: string;
  readonly props: Record<string, unknown>;
  readonly part: string;
  readonly hidden: string;
  readonly shown: string;
  readonly keyed?: true;
}[] = [
  {
    use: "Serpent",
    props: { asset: "king_cobra" },
    part: "mouth",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Serpent",
    props: { asset: "ball_python" },
    part: "belly",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Reptile",
    props: { asset: "green_iguana" },
    part: "belly",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Anuran",
    props: { asset: "american_bullfrog" },
    part: "mouth",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Salamander",
    props: { asset: "fire_salamander" },
    part: "mouth",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Chelonian",
    props: { asset: "green_sea_turtle" },
    part: "mouth",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Cetacean",
    props: { asset: "blue_whale" },
    part: "eye",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Cetacean",
    props: { asset: "blue_whale" },
    part: "belly",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Cetacean",
    props: { asset: "sperm_whale" },
    part: "blowhole",
    hidden: "side",
    shown: "above",
  },
  {
    use: "Cephalopod",
    props: { asset: "chambered_nautilus" },
    part: "siphon",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Cephalopod",
    props: { asset: "common_octopus" },
    part: "siphon",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Monotreme",
    props: { asset: "platypus" },
    part: "belly",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Monotreme",
    props: { asset: "platypus" },
    part: "mouth",
    hidden: "above",
    shown: "side",
    keyed: true,
  },
  {
    use: "Echinoderm",
    props: { asset: "purple_sea_urchin" },
    part: "mouth",
    hidden: "above",
    shown: "below",
  },
  {
    use: "Echinoderm",
    props: { asset: "japanese_sea_cucumber" },
    part: "sole",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Annelid",
    props: { asset: "common_earthworm" },
    part: "mouth",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Crustacean",
    props: { asset: "blue_crab" },
    part: "mouth",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Fish",
    props: { asset: "southern_stingray" },
    part: "mouth",
    hidden: "above",
    shown: "below",
  },
  {
    use: "Fish",
    props: { asset: "southern_stingray" },
    part: "spiracle",
    hidden: "below",
    shown: "above",
  },
  {
    use: "Cnidarian",
    props: { asset: "beadlet_anemone" },
    part: "foot",
    hidden: "above",
    shown: "side",
  },
  {
    use: "Gastropod",
    props: { asset: "common_whelk", mood: "withdrawn" },
    part: "operculum",
    hidden: "side",
    shown: "aperture",
  },
  {
    use: "Bat",
    props: { asset: "little_brown_bat" },
    part: "eye",
    hidden: "below",
    shown: "above",
  },
];

const SAID: Readonly<Record<string, string>> = {
  side: "from the side",
  above: "from above",
  below: "from below",
  aperture: "facing its aperture",
};

const names = [
  ...new Set(CASES.map((c) => c.props["asset"] as string)),
  "seven_spot_ladybird",
];

const PINS: AssetTable = Object.fromEntries(
  names.map((n) => [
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

/** A build drawn with a label on one of its parts. */
function labeled(
  use: string,
  props: Record<string, unknown>,
  part: string,
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "n", use, props },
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
}

async function settled(
  use: string,
  props: Record<string, unknown>,
  part: string,
): Promise<Frame> {
  await labeled(use, props, part).pending;
  return labeled(use, props, part);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

void suite("a part the view hides", () => {
  void test("has no anchor, and a label on it is refused naming the view that draws it", async () => {
    for (const { use, props, part, hidden, shown, keyed } of CASES) {
      const at = `${use} ${JSON.stringify(props)} ${part}`;
      const seen = await settled(use, { ...props, view: shown }, part);
      assert.deepEqual(errors(seen), [], `${at} ${shown}`);
      assert.ok(
        keyed || seen.nodes.get("n")!.anchors[part] !== undefined,
        `${at} ${shown}`,
      );
      const unseen = await settled(use, { ...props, view: hidden }, part);
      assert.equal(
        unseen.nodes.get("n")!.anchors[part],
        undefined,
        `${at} ${hidden}`,
      );
      const e = errors(unseen);
      assert.equal(e.length, 1, `${at} ${hidden}: ${e.join(" ")}`);
      assert.match(e[0]!, new RegExp(`"n\\.${part}" is not drawn now`), at);
      assert.ok(
        e[0]!.includes(`seen ${SAID[hidden]!}`) &&
          e[0]!.includes(`it shows ${SAID[shown]!}`) &&
          e[0]!.includes(`give "view": "${shown}"`),
        `${at}: ${e[0]}`,
      );
    }
  });
});

void suite("a beetle's wing, its elytra shut", () => {
  void test("is named on the elytra, from the side and from above", async () => {
    for (const view of ["side", "above"]) {
      const f = await settled(
        "Insect",
        { asset: "seven_spot_ladybird", view },
        "wing",
      );
      assert.deepEqual(errors(f), [], view);
      const [x, y] = f.nodes.get("n")!.anchors["wing"]!;
      // The anchor lies inside the drawn elytra's box.
      const elytra = f.marks.filter((m) => m.key.split("/").includes("elytra"));
      assert.ok(elytra.length > 0, view);
      const boxes = elytra.map(markBox);
      const xs = boxes.flatMap((b) => [b.x0, b.x1]);
      const ys = boxes.flatMap((b) => [b.y0, b.y1]);
      assert.ok(x >= Math.min(...xs) && x <= Math.max(...xs), `${view} x`);
      assert.ok(y >= Math.min(...ys) && y <= Math.max(...ys), `${view} y`);
    }
  });
});
