/**
 * KillerTCell: how a killer T cell finds an infected cell and kills it
 * (notebooks/assets.md, "a killer T cell and an infected cell"). One
 * count takes it from a healthy cell, which it passes by, to the next
 * infected one.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { KillerBuild, KillerColors } from "./killer-draw.ts";
import { LAST, PAINTED, ROOM, drawKiller } from "./killer-draw.ts";
import { drawnKeys } from "./unseen.ts";

export const PALETTE: KillerColors = {
  killerTCell: "#8fc9d6",
  killerNucleus: "#2c7189",
  cytoplasm: "#f2d6c0",
  membrane: "#c27a5e",
  nucleus: "#b9a6dc",
  chromatin: "#7c62b0",
  mitochondria: "#dc9a7c",
  receptors: "#3f93b0",
  cd8: "#5f9c7a",
  mhc: "#a08465",
  ownPeptides: "#6f86b8",
  viralPeptides: "#d0453d",
  virus: "#6f9a4a",
  granules: "#8c4a9e",
  perforin: "#8e5fd0",
  granzymes: "#f08a00",
};

const props = z.object({
  /** A killer T cell by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  kill: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        PAINTED.map((k) => [k, z.string().optional()]),
      ) as Record<keyof KillerColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): KillerBuild {
  if (p.kill < 0 || p.kill > LAST) {
    throw new RenderError(
      `"kill" counts the steps from a healthy cell passed by to the next infected cell found, from 0 to ${LAST}, not ${p.kill}`,
      "kill",
    );
  }
  return {
    at: p.kill,
    colors: {
      ...PALETTE,
      ...Object.fromEntries(
        Object.entries(p.colors).flatMap(([k, v]) =>
          v === undefined ? [] : [[k, named(v, {})]],
        ),
      ),
    },
  };
}

/** The build a killer T cell's props make, for its tests. */
export const killerBuild = (given: Record<string, unknown>): KillerBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: KillerBuild): Record<string, string> {
  const here = drawnKeys(drawKiller(b).els);
  const out: Record<string, string> = {};
  for (const [k, why] of [
    [
      "perforin",
      `its pores are open only while granzymes go in, and are mended after: give "kill" 2`,
    ],
    ["granzymes", `they are let go at the contact: give "kill" 2 or 3`],
    ["blebs", `the infected cell blebs as it dies: give "kill" 3`],
    [
      "apoptoticBodies",
      `the infected cell breaks into them last: give "kill" 4 or 5`,
    ],
    [
      "infectedCell",
      `it has broken into "apoptoticBodies": give "kill" from 0 to 3, or name "nextCell"`,
    ],
  ] as const) {
    if (!here.has(k)) {
      out[k] = why;
    }
  }
  return out;
}

export const KillerTCell = component({
  describe: "A killer T cell finds an infected cell and kills it.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "scene", trueColor: true, scaleWidth: true },
      drawKiller(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawKiller(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => ROOM,
});
