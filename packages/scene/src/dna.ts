/**
 * Dna: a stretch of DNA and what is done with it (notebooks/assets.md,
 * "DNA, and what is done with it"): the double helix to its measured
 * proportions, unwound to a ladder, copied, and read into RNA.
 *
 * It winds as Helix does, and is a component of its own because it is
 * drawn from a sequence: the second strand, its copies and the RNA all
 * follow from the letters of the first (genetics.ts), so none of them can
 * be drawn wrong, and a letter changed is changed in all of them.
 */

import { component, z } from "./component.ts";
import { named } from "./draw.ts";
import type { Element } from "./draw.ts";
import { group } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { basesOf } from "./genetics.ts";
import type { DnaBuild, DnaColors } from "./dna-draw.ts";
import { drawDna, roomOf } from "./dna-draw.ts";
import { drawnKeys } from "./unseen.ts";

/** The bases alike wherever they are drawn: here and in Ribosome. */
export const BASE_COLORS = {
  adenine: "#3f9b57",
  thymine: "#d6453d",
  uracil: "#c2418f",
  guanine: "#e0a11b",
  cytosine: "#3b78c9",
} as const;
export const RNA_COLOR = "#d0568f";

const PALETTE: DnaColors = {
  codingStrand: "#5b6fb5",
  templateStrand: "#2f8f93",
  newStrands: "#c9772e",
  rna: RNA_COLOR,
  ...BASE_COLORS,
  letters: "#ffffff",
  hydrogenBonds: "#8a8f98",
  gene: "#b9a36a",
  helicase: "#8c6bb8",
  primase: "#a88b3f",
  polymerase: "#7fa3b8",
  ligase: "#b06a5a",
  rnaPolymerase: "#9db59a",
};

/** The fewest and most pairs of one drawing. */
export const PAIRS_LEAST = 12;
export const PAIRS_MOST = 60;

/**
 * The start of the gene for one of hemoglobin's chains (HBB), from seven
 * letters before its first codon.
 */
export const SEQUENCE = "AGACACCATGGTGCATCTGACTCCTGAGGAGAAGTCTGC";
const GENE = [7, 37] as const;

const props = z.object({
  /** DNA by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  sequence: z.string().default(SEQUENCE),
  gene: z.tuple([z.number().int(), z.number().int()]).optional(),
  unwind: z.number().default(0),
  copy: z.number().optional(),
  read: z.number().optional(),
  grooves: z.boolean().default(false),
  spin: z.number().default(0),
  colors: z
    .strictObject(
      Object.fromEntries(
        Object.keys(PALETTE).map((k) => [k, z.string().optional()]),
      ) as Record<keyof DnaColors, z.ZodOptional<z.ZodString>>,
    )
    .prefault({}),
});
type Props = z.infer<typeof props>;

const refuse = (message: string, prop: string): never => {
  throw new RenderError(message, prop);
};

const SAID = {
  unwind: "how far the helix is unwound to a ladder",
  copy: "how far it is copied",
  read: "how far its gene is read into RNA",
} as const;

function buildOf(p: Props): DnaBuild {
  const bases = basesOf(p.sequence, "DNA", "sequence");
  const n = bases.length;
  if (n < PAIRS_LEAST || n > PAIRS_MOST) {
    refuse(
      `"sequence" is ${n} letters long; give from ${PAIRS_LEAST} to ${PAIRS_MOST}, enough for the helix to turn and few enough to read`,
      "sequence",
    );
  }
  for (const k of ["unwind", "copy", "read"] as const) {
    const t = p[k];
    if (t !== undefined && (t < 0 || t > 1)) {
      refuse(`"${k}" is ${SAID[k]}, from 0 to 1, not ${t}`, k);
    }
  }
  if (p.copy !== undefined && p.read !== undefined) {
    refuse(
      `one stretch is copied or read, not both at once: give "copy" or "read"`,
      "read",
    );
  }
  for (const k of ["copy", "read"] as const) {
    if (p[k] !== undefined && p.unwind !== 0) {
      refuse(
        `"${k}" unwinds the helix itself, where its proteins are: leave out "unwind"`,
        "unwind",
      );
    }
    if (p[k] !== undefined && p.grooves) {
      refuse(
        `the grooves are marked on the helix at rest: leave out "grooves" while "${k}" is given`,
        "grooves",
      );
    }
  }
  if (p.grooves && p.unwind !== 0) {
    refuse(
      `a ladder has no grooves: give "grooves" or "unwind", not both`,
      "grooves",
    );
  }
  const gene = p.gene ?? [
    Math.min(GENE[0], Math.floor(n / 4)),
    Math.max(n - 2, Math.ceil((3 * n) / 4)),
  ];
  if (!(gene[0] >= 0 && gene[1] <= n && gene[1] - gene[0] >= 6)) {
    refuse(
      `"gene" is the stretch that is read, from one letter up to another, at least 6 on, within the sequence's ${n}: such as [${Math.min(GENE[0], Math.floor(n / 4))}, ${n - 2}]`,
      "gene",
    );
  }
  return {
    bases,
    gene: [gene[0], gene[1]],
    unwind: p.unwind,
    ...(p.copy === undefined ? {} : { copy: p.copy }),
    ...(p.read === undefined ? {} : { read: p.read }),
    grooves: p.grooves,
    spin: p.spin,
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

/** The build some DNA's props make, for its tests. */
export const dnaBuild = (given: Record<string, unknown>): DnaBuild =>
  buildOf(props.parse(given));

/** What isn't drawn now, and the count that draws it. */
function absentOf(b: DnaBuild): Record<string, string> {
  const here = drawnKeys(drawDna(b).els);
  const out: Record<string, string> = {};
  for (const [keys, why] of [
    [
      ["helicase", "polymerase", "leadingStrand"],
      `it is drawn as the DNA is copied: give "copy", from about 0.1 to 0.7`,
    ],
    [
      ["laggingStrand", "okazakiFragments", "primers"],
      `it is drawn as the DNA is copied: give "copy", from about 0.3 to 0.8`,
    ],
    [
      ["primase", "ligase"],
      `it is drawn at its moments as the DNA is copied, once for each piece of the lagging strand: give "copy", and look from 0.25 to 0.85`,
    ],
    [
      ["gene", "rnaPolymerase", "messengerRna"],
      `it is drawn as the gene is read: give "read", from about 0.1 to 0.9`,
    ],
    [
      ["uracil"],
      `RNA has it in place of thymine: give "read", or "copy", whose primers are RNA`,
    ],
    [
      ["majorGroove", "minorGroove"],
      `it is marked on the helix at rest: "grooves": true`,
    ],
    [
      ["hydrogenBonds"],
      `they show between two bases that face the viewer: give "unwind"`,
    ],
  ] as const) {
    for (const k of keys) {
      if (!here.has(k)) {
        out[k] = why;
      }
    }
  }
  for (const k of ["adenine", "thymine", "guanine", "cytosine"]) {
    if (!here.has(k)) {
      out[k] = `the sequence has none`;
    }
  }
  return out;
}

export const Dna = component({
  describe: "DNA, and what is done with it.",
  props,
  presets: "asset",
  render: (p: Props): Element[] => [
    group(
      { key: "dna", trueColor: true, scaleWidth: true },
      drawDna(buildOf(p)).els,
    ),
  ],
  anchors: (p: Props) => ({ ...drawDna(buildOf(p)).anchors }),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: (p: Props) => roomOf(buildOf(p)),
});
