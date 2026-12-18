/**
 * Pcr: the polymerase chain reaction, how one stretch of DNA is copied
 * many times over in a tube (notebooks/assets.md, "PCR"). One count takes
 * it through three cycles of heating, each with three steps.
 */

import { component, z } from "./component.ts";
import { BASE_COLORS, SEQUENCE } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { basesOf } from "./genetics.ts";
import type { PcrBuild, PcrColors } from "./pcr-draw.ts";
import { LAST, ROOM, drawPcr } from "./pcr-draw.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE: PcrColors = {
  dna: "#5b6fb5",
  newStrands: "#c9772e",
  primers: "#8e4fb0",
  target: "#e3b23c",
  polymerase: "#7fa3b8",
  thermometer: "#d0453d",
  adenine: BASE_COLORS.adenine,
  thymine: BASE_COLORS.thymine,
  guanine: BASE_COLORS.guanine,
  cytosine: BASE_COLORS.cytosine,
};

const props = z.object({
  /** PCR by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  step: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof PcrColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): PcrBuild {
  if (p.step < 0 || p.step > LAST) {
    throw new RenderError(
      `"step" counts the steps of three cycles, three to a cycle (parted by heat, primers on, copied), from 0 to ${LAST}, not ${p.step}`,
      "step",
    );
  }
  return {
    at: p.step,
    bases: basesOf(SEQUENCE, "DNA", "sequence"),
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

/** The build PCR's props make, for its tests. */
export const pcrBuild = (given: Record<string, unknown>): PcrBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the step that draws it. */
function absentOf(b: PcrBuild): Record<string, string> {
  const here = drawnKeys(drawPcr(b).els);
  const out: Record<string, string> = {};
  for (const [k, why] of [
    [
      "primers",
      `they join once the strands are parted and it has cooled: give "step" from 2`,
    ],
    ["newStrands", `the first are built in the third step: give "step" from 3`],
    [
      "copies",
      `the first copies of the target alone come at the end of the third cycle: give "step" 9`,
    ],
  ] as const) {
    if (!here.has(k)) {
      out[k] = why;
    }
  }
  return out;
}

export const Pcr = component({
  describe: "PCR: one stretch of DNA copied over and over by heat and cooling.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "tube", trueColor: true, scaleWidth: true },
      drawPcr(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawPcr(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => ROOM,
});
