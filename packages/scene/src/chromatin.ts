/**
 * Chromatin: how DNA is packed, from the bare double helix to a
 * chromosome (notebooks/assets.md, "how DNA fits in a nucleus"). One
 * count goes through it, each stop to its own scale.
 */

import type { ChromatinBuild, ChromatinColors } from "./chromatin-draw.ts";
import { LAST, drawChromatin, roomOf } from "./chromatin-draw.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE: ChromatinColors = {
  dna: "#7fa6dd",
  strands: "#3f69ad",
  h2a: "#e0a13c",
  h2b: "#cf6f4c",
  h3: "#8f6cc0",
  h4: "#4f9e83",
  linkerHistone: "#d4577f",
  chromatin: "#6a90cf",
  cohesin: "#e0872f",
  condensin: "#d4577f",
  nucleus: "#cfc3e2",
  envelope: "#8471a8",
  centromere: "#e0a13c",
  field: "#7f97b5",
  scaleBar: "#8a8f98",
};

const props = z.object({
  /** A packing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  pack: z.number().default(0),
  scaleBar: z.boolean().default(true),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof ChromatinColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ChromatinBuild {
  if (p.pack < 0 || p.pack > LAST) {
    throw new RenderError(
      `"pack" counts the stops from bare DNA to a chromosome, from 0 to ${LAST}, not ${p.pack}`,
      "pack",
    );
  }
  return {
    at: p.pack,
    scaleBar: p.scaleBar,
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

/** The build a packing's props make, for its tests. */
export const chromatinBuild = (
  given: Record<string, unknown>,
): ChromatinBuild => buildOf(props.parse(given));

/** Each part, the stop that draws it, and what it is there. */
const WHEN: Readonly<Record<string, readonly [number, string]>> = {
  dna: [1, "the double helix is drawn up close"],
  histones: [1, "the histones are drawn one by one up close"],
  linkerHistone: [1, "it comes once the DNA is wound"],
  nucleosomes: [2, "they are strung like beads"],
  linkerDna: [2, "it runs from one nucleosome to the next"],
  chain: [3, "the string is folded up close"],
  loops: [4, "the chain is held in loops"],
  cohesin: [4, "it holds each loop by its foot"],
  nucleus: [5, "the whole nucleus is in view"],
  territories: [5, "each chromosome has its place in the nucleus"],
  scaffoldLoops: [6, "the loops are drawn up on a scaffold"],
  condensin: [6, "it is the scaffold"],
  chromatids: [7, "the whole chromosome is in view"],
  centromere: [7, "it holds the two chromatids together"],
};

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: ChromatinBuild): Record<string, string> {
  const here = drawnKeys(drawChromatin(b).els);
  return Object.fromEntries([
    ...Object.entries(WHEN).flatMap(([k, [stop, why]]) =>
      here.has(k) ? [] : [[k, `${why} at "pack" ${stop}`]],
    ),
    ...(b.scaleBar
      ? []
      : [["scaleBar", `it is left out: give "scaleBar": true`]]),
  ]) as Record<string, string>;
}

export const Chromatin = component({
  describe: "DNA packed by stages, from a double helix to a chromosome.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "chromatin", trueColor: true, scaleWidth: true },
      drawChromatin(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawChromatin(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => roomOf(buildOf(p)),
});
