/**
 * Telomere: the end of a chromosome, why it shortens each time a cell
 * divides, and how telomerase makes it longer (notebooks/assets.md,
 * "The end of a chromosome").
 */

import { component, z } from "./component.ts";
import { BASE_COLORS, RNA_COLOR } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { TelomereBuild, TelomereColors } from "./telomere-draw.ts";
import {
  COPY_MOST,
  DIVISIONS_MOST,
  EXTEND_MOST,
  ROOM,
  drawTelomere,
} from "./telomere-draw.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE: TelomereColors = {
  chromosome: "#7f8fc4",
  telomeres: "#e3b23c",
  dna: "#5b6fb5",
  newStrands: "#c9772e",
  primers: RNA_COLOR,
  telomerase: "#8fb39a",
  templateRna: RNA_COLOR,
  adenine: BASE_COLORS.adenine,
  thymine: BASE_COLORS.thymine,
  uracil: BASE_COLORS.uracil,
  guanine: BASE_COLORS.guanine,
  cytosine: BASE_COLORS.cytosine,
};

const props = z.object({
  /** A telomere by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  copy: z.number().default(0),
  extend: z.number().default(0),
  divisions: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof TelomereColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

const COUNTS = {
  copy: [
    COPY_MOST,
    "the steps of copying the end (both strands copied, primers replaced, the end trimmed)",
  ],
  extend: [
    EXTEND_MOST,
    "what telomerase does (two repeats added, one each, and then the other strand filled in)",
  ],
  divisions: [
    DIVISIONS_MOST,
    "how many times the cell's line has divided, which is how short its telomeres are",
  ],
} as const;

function buildOf(p: Props): TelomereBuild {
  for (const [k, [most, what]] of Object.entries(COUNTS) as [
    keyof typeof COUNTS,
    readonly [number, string],
  ][]) {
    if (p[k] < 0 || p[k] > most) {
      throw new RenderError(
        `"${k}" counts ${what}, from 0 to ${most}, not ${p[k]}`,
        k,
      );
    }
  }
  if (p.copy > 0 && p.extend > 0) {
    throw new RenderError(
      `"copy" and "extend" are shown one at a time: take "copy" back to 0 to show telomerase at work`,
      "extend",
    );
  }
  return {
    copy: p.copy,
    extend: p.extend,
    divisions: p.divisions,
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

/** The build a telomere's props make, for its tests. */
export const telomereBuild = (given: Record<string, unknown>): TelomereBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the prop that draws it. */
function absentOf(b: TelomereBuild): Record<string, string> {
  const here = drawnKeys(drawTelomere(b).els);
  const out: Record<string, string> = {};
  for (const [k, why] of [
    ["newStrands", `they are built as the end is copied: give "copy" 1`],
    [
      "primers",
      `they begin each new piece as the end is copied: give "copy" 1`,
    ],
    ["gap", `it is the last primer's place, once that is gone: give "copy" 2`],
    [
      "lost",
      `it is what the copy lacks once its end is trimmed: give "copy" 3`,
    ],
    ["telomerase", `it comes to the end to lengthen it: give "extend" 1`],
    [
      "templateRna",
      `telomerase carries it, and comes to the end to lengthen it: give "extend" 1`,
    ],
  ] as const) {
    if (!here.has(k)) {
      out[k] = why;
    }
  }
  return out;
}

export const Telomere = component({
  describe:
    "The end of a chromosome: its repeats, why they shorten at each division, and telomerase.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "end", trueColor: true, scaleWidth: true },
      drawTelomere(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawTelomere(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => ROOM,
});
