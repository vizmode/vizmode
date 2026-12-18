/**
 * Ribosome: a messenger RNA read into a protein, codon by codon
 * (notebooks/assets.md, "DNA, and what is done with it").
 *
 * It is drawn from the RNA's letters: which transfer RNA answers each
 * codon and which amino acid it brings follow by the standard genetic
 * code (genetics.ts), so a letter changed may change the protein, or end
 * it early, as a mutation does.
 */

import { component, z } from "./component.ts";
import { BASE_COLORS, RNA_COLOR } from "./dna.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { basesOf } from "./genetics.ts";
import type { RibosomeBuild, RibosomeColors } from "./ribosome-draw.ts";
import { countOf, drawRibosome, readAll, roomOf } from "./ribosome-draw.ts";
import { drawnKeys } from "./unseen.ts";

const PALETTE: RibosomeColors = {
  messengerRna: RNA_COLOR,
  transferRna: "#4a8f8a",
  largeSubunit: "#c3b3da",
  smallSubunit: "#a3b6d6",
  releaseFactor: "#b5563c",
  adenine: BASE_COLORS.adenine,
  uracil: BASE_COLORS.uracil,
  guanine: BASE_COLORS.guanine,
  cytosine: BASE_COLORS.cytosine,
  letters: "#ffffff",
  codons: "#8a8f98",
  startCodon: "#2f9e5b",
  stopCodon: "#c92a2a",
  oily: "#a6702c",
  polar: "#2f8f6b",
  acidic: "#c0453f",
  basic: "#3b6fc0",
};

const CODONS_LEAST = 3;
const CODONS_MOST = 14;

/** The first eight codons of hemoglobin's beta chain (HBB), and a stop. */
const SEQUENCE = "AUG GUG CAU CUG ACU CCU GAG GAG UAA";

const props = z.object({
  /** A ribosome by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  sequence: z.string().default(SEQUENCE),
  translate: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof RibosomeColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

const refuse = (message: string, prop: string): never => {
  throw new RenderError(message, prop);
};

function buildOf(p: Props): RibosomeBuild {
  const bases = basesOf(p.sequence, "RNA", "sequence").join("");
  if (bases.length % 3 !== 0) {
    refuse(
      `"sequence" is read three letters at a time, and has ${bases.length}: add or take away ${bases.length % 3 === 1 ? "two or one" : "one or two"}`,
      "sequence",
    );
  }
  const codons = bases.match(/.../g) ?? [];
  if (codons.length < CODONS_LEAST || codons.length > CODONS_MOST) {
    refuse(
      `"sequence" has ${codons.length} codons; give from ${CODONS_LEAST} to ${CODONS_MOST}`,
      "sequence",
    );
  }
  if (codons[0] !== "AUG") {
    refuse(
      `reading begins at the start codon, AUG, and "sequence" begins with ${codons[0]}`,
      "sequence",
    );
  }
  const read = readAll(codons);
  const stop = read.indexOf("*");
  const protein = stop < 0 ? read : read.slice(0, stop);
  const made = { protein, stops: stop >= 0 };
  const last = countOf(made);
  if (p.translate < 0 || p.translate > last) {
    refuse(
      `"translate" counts the codons read, from 0 to ${last}${made.stops ? `, the last the stop codon` : ""}, not ${p.translate}`,
      "translate",
    );
  }
  return {
    codons,
    ...made,
    at: p.translate,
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

/** The build a ribosome's props make, for its tests. */
export const ribosomeBuild = (given: Record<string, unknown>): RibosomeBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the moment that draws it. */
function absentOf(b: RibosomeBuild): Record<string, string> {
  const here = drawnKeys(drawRibosome(b).els);
  const last = countOf(b);
  const out: Record<string, string> = {};
  for (const [keys, why] of [
    [
      ["transferRna", "anticodons"],
      `transfer RNAs are drawn from the first codon to the last: give "translate", from 1 to ${last - 1}`,
    ],
    [
      ["aminoAcids"],
      `an amino acid not yet joined comes in on its transfer RNA: give "translate" a little past a whole number, as 2.3`,
    ],
    [
      ["protein"],
      `the protein is drawn once its first amino acid is in: give "translate", from 1`,
    ],
    [
      ["releaseFactor"],
      b.stops
        ? `it comes at the stop codon: give "translate" ${last - 1}.5`
        : `it comes at a stop codon, and "sequence" has none: UAA, UAG or UGA`,
    ],
    [
      ["stopCodon"],
      `"sequence" has no stop codon: end it with UAA, UAG or UGA`,
    ],
  ] as const) {
    for (const k of keys) {
      if (!here.has(k)) {
        out[k] = why;
      }
    }
  }
  for (const k of ["adenine", "uracil", "guanine", "cytosine"]) {
    if (!here.has(k)) {
      out[k] = `the RNA has none`;
    }
  }
  return out;
}

export const Ribosome = component({
  describe: "A messenger RNA read into a protein, codon by codon.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "ribosome", trueColor: true, scaleWidth: true },
      drawRibosome(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawRibosome(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => roomOf(buildOf(p)),
});
