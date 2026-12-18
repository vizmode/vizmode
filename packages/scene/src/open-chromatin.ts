/**
 * OpenChromatin: chromatin closed and open (notebooks/assets.md, "closed
 * and open chromatin"). Chromatin packs DNA through the sizes; this is
 * one size, and what packing does there: a gene is read where its
 * nucleosomes are let apart, and is silent where they lie close.
 */

import { component, z } from "./component.ts";
import { RNA_COLOR } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type {
  OpenChromatinBuild,
  OpenChromatinColors,
} from "./open-chromatin-draw.ts";
import { OPEN_MOST, ROOM, drawOpenChromatin } from "./open-chromatin-draw.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE: OpenChromatinColors = {
  nucleus: "#e4dcf0",
  envelope: "#8471a8",
  heterochromatin: "#5d4a91",
  euchromatin: "#b39ad6",
  dna: "#6a90cf",
  gene: "#d79a2b",
  histoneTails: "#9a8fb5",
  acetylGroups: "#3f9b57",
  rnaPolymerase: "#9db59a",
  messengerRna: RNA_COLOR,
};

const props = z.object({
  /** Chromatin by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  open: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof OpenChromatinColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): OpenChromatinBuild {
  if (p.open < 0 || p.open > OPEN_MOST) {
    throw new RenderError(
      `"open" counts the steps that open a gene (tagged, let apart, read), from 0 to ${OPEN_MOST}, not ${p.open}`,
      "open",
    );
  }
  return {
    open: p.open,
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

/** The build open chromatin's props make, for its tests. */
export const openChromatinBuild = (
  given: Record<string, unknown>,
): OpenChromatinBuild => buildOf(props.parse(given));

/** What isn't drawn now, and the step that draws it. */
function absentOf(b: OpenChromatinBuild): Record<string, string> {
  const here = drawnKeys(drawOpenChromatin(b).els);
  const out: Record<string, string> = {};
  for (const [k, why] of [
    ["acetylGroups", `they are put on as the gene is opened: give "open" 1`],
    [
      "rnaPolymerase",
      `it can't reach the gene until that is open: give "open" 3`,
    ],
    ["messengerRna", `it is built as the gene is read: give "open" 3`],
  ] as const) {
    if (!here.has(k)) {
      out[k] = why;
    }
  }
  return out;
}

export const OpenChromatin = component({
  describe:
    "Chromatin closed and open: a gene silent where it is packed close, and read once it is let apart.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "chromatin", trueColor: true, scaleWidth: true },
      drawOpenChromatin(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawOpenChromatin(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => ROOM,
});
