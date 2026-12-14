/**
 * The brain, the spinal cord and the nerves (scripts/body.ts).
 *
 * BodyParts3D models the brain as two halves that meet at its midline,
 * each gyrus, nucleus and ventricle its own mesh, and the midline's
 * structures (the cerebellum, the brainstem) as a half on each side. Its
 * two hemispheres are each other's mirror, remeshed, so the brain is
 * drawn from one side, the left, and its figures of both halves show
 * both as the model has them. It has no spinal cord but the central
 * canal's top, and of the nerves only the eye's and its pathway to the
 * brain: the spinal cord is the Human Reference Atlas's, by segment,
 * with the disks of its spine for the levels.
 */

import type { FigureSpec, PartSpec, View } from "../anatomy.ts";
import { naming } from "../skeleton.ts";
import type { Context, Figure, Side, Structure, System } from "./common.ts";
import {
  MIDLINE,
  classesOf,
  fmaByLabel,
  modelStructures,
  partOf,
  structuresUnder,
  wholesOf,
} from "./common.ts";

const CORD = "hra-spinal-cord-male/3d-vh-m-spinal-cord.glb";
const DISKS = "hra-intervertebral-disk-male/3d-vh-m-intervertebral-disk.glb";

/** The classes and wholes beneath which BodyParts3D's nervous system lies. */
const ROOTS = [
  "nervous system",
  "segment of neuraxis",
  "cell part cluster of neuraxis",
  "organ component of neuraxis",
  "region of ventricular system of neuraxis",
  "region of wall of ventricular system of neuraxis",
  "circumventricular organ of neuraxis",
  "region of cerebral cortex",
  "region of dura mater",
  "neural tree organ",
  "segment of neural tree organ",
  "subdivision of nervous system",
  // The brain's two spaces the model has: between the ventricles, and
  // between the midbrain's peduncles.
  "anatomical conduit space",
  "subdivision of subarachnoid space",
  // The endocrine system's, hanging from the hypothalamus.
  "pituitary gland",
];

type Lobe =
  | "frontal"
  | "parietal"
  | "temporal"
  | "occipital"
  | "insula"
  | "limbic";

/**
 * A cortex structure's lobe, by the part-of tree ("left precentral
 * gyrus" is part of the left frontal lobe), where it says: it leaves
 * out the orbital gyri and the superior temporal gyrus's two parts,
 * which FMA puts in the frontal and temporal lobes, and it puts the left
 * parahippocampal gyrus in the temporal lobe and the right in the limbic
 * lobe, where FMA puts both.
 */
export function lobeOf(ctx: Context, s: Structure): Lobe | null {
  if (s.kind === "orbital gyrus") return "frontal";
  if (s.kind === "parahippocampal gyrus") return "limbic";
  if (s.fma === null) return null;
  if (
    classesOf(ctx.lists, s.fma).includes(
      "subdivision of superior temporal gyrus",
    )
  ) {
    return "temporal";
  }
  const wholes = wholesOf(ctx.lists, s.fma);
  for (const lobe of [
    "frontal",
    "parietal",
    "temporal",
    "occipital",
    "limbic",
  ] as const) {
    if (wholes.some((w) => w.endsWith(` ${lobe} lobe`))) {
      return lobe;
    }
  }
  if (s.kind === "occipital lobe") return "occipital";
  if (s.kind === "insula") return "insula";
  return null;
}

const LOBES: Readonly<Record<Lobe, string>> = {
  frontal: "Frontal lobe",
  parietal: "Parietal lobe",
  temporal: "Temporal lobe",
  occipital: "Occipital lobe",
  insula: "Insula",
  limbic: "Limbic lobe",
};

/** Lay names, by the source's term without its side. */
const LAY: Readonly<Record<string, string>> = {
  cerebellum: "Cerebellum",
  midbrain: "Midbrain",
  pons: "Pons",
  "medulla oblongata": "Medulla oblongata (lowest part of the brainstem)",
  "cingulate gyrus": "Cingulate gyrus",
  "parahippocampal gyrus": "Parahippocampal gyrus",
  "corpus callosum": "Corpus callosum (bridge between the halves)",
  "fornix of forebrain": "Fornix",
  "septum of telencephalon": "Septum pellucidum",
  thalamus: "Thalamus",
  hypothalamus: "Hypothalamus",
  "mammillary body": "Mammillary body",
  "pituitary gland": "Pituitary gland",
  "pineal body": "Pineal gland",
  "third ventricle": "Third ventricle",
  "fourth ventricle": "Fourth ventricle",
  "lateral ventricle": "Lateral ventricle",
  "cerebral aqueduct": "Cerebral aqueduct",
  "central canal of spinal cord": "Central canal (top of the spinal cord's)",
  "interventricular foramen": "Interventricular foramen",
  "choroid plexus of cerebral hemisphere":
    "Choroid plexus (makes the brain's fluid)",
  "anterior commissure": "Anterior commissure",
  "posterior commissure": "Posterior commissure",
  "optic chiasm": "Optic chiasm (where the optic nerves cross)",
  "optic nerve": "Optic nerve",
  "optic tract": "Optic tract",
  "lateral geniculate body":
    "Lateral geniculate body (relay to the visual cortex)",
  "caudate nucleus": "Caudate nucleus",
  putamen: "Putamen",
  "globus pallidus": "Globus pallidus",
  hippocampus: "Hippocampus",
  amygdala: "Amygdala",
  "internal capsule": "Internal capsule",
  "white matter of cerebral hemisphere": "White matter",
};

function lay(kind: string): string {
  const n = LAY[kind];
  if (n === undefined) {
    throw new Error(`no lay name for "${kind}"`);
  }
  return n;
}

const snake = (s: string) =>
  s.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** How a part is colored, by what it is. */
function colorOf(kind: string): string {
  const deep: Readonly<Record<string, string>> = {
    "caudate nucleus": "caudate",
    putamen: "putamen",
    "globus pallidus": "pallidus",
    thalamus: "thalamus",
    hippocampus: "hippocampus",
    amygdala: "amygdala",
  };
  if (deep[kind] !== undefined) return deep[kind];
  if (/ventricle|aqueduct|canal|foramen/.test(kind)) return "csf";
  if (/choroid plexus/.test(kind)) return "choroid_plexus";
  if (/optic|nerve/.test(kind)) return "nerve";
  if (/pituitary|pineal/.test(kind)) return "gland";
  if (
    /corpus callosum|commissure|fornix|capsule|white matter|septum/.test(kind)
  ) {
    return "white_matter";
  }
  if (/cerebellum/.test(kind)) return "cerebellum";
  if (/midbrain|pons|medulla|peduncle|colliculus/.test(kind))
    return "brainstem";
  return "gray_matter";
}

/** The brainstem's three parts, and what the model puts with each. */
const BRAINSTEM: Readonly<Record<string, readonly string[]>> = {
  midbrain: [
    "midbrain",
    "peduncle of midbrain",
    "superior colliculus",
    "inferior colliculus",
    "brachium of superior colliculus",
    "brachium of inferior colliculus",
  ],
  pons: ["pons"],
  medulla_oblongata: ["medulla oblongata"],
};

interface Brain {
  readonly ctx: Context;
  readonly all: readonly Structure[];
}

/** A brain's structures of these kinds, on these sides (null: the midline's). */
function of(
  b: Brain,
  kinds: readonly string[],
  sides: readonly (Side | null)[],
): Structure[] {
  return b.all.filter((s) => kinds.includes(s.kind) && sides.includes(s.side));
}

/** The cortex of a hemisphere by lobe, each lobe a part. */
function lobes(
  b: Brain,
  side: Side,
  keyed: (k: string) => string,
  name: (n: string) => string,
  which: readonly Lobe[],
): PartSpec[] {
  return which.flatMap((lobe) => {
    const s = b.all.filter((x) => x.side === side && lobeOf(b.ctx, x) === lobe);
    return s.length === 0
      ? []
      : [
          partOf(
            keyed(lobe === "insula" ? "insula" : `${lobe}_lobe`),
            name(LOBES[lobe]),
            lobe === "insula" || lobe === "limbic" ? "gray_matter" : lobe,
            s,
          ),
        ];
  });
}

/** A part of each kind, both halves of a midline structure as one. */
function each(
  b: Brain,
  kinds: readonly string[],
  sides: readonly (Side | null)[],
  both: boolean,
): PartSpec[] {
  const out: PartSpec[] = [];
  for (const kind of kinds) {
    const found = of(b, [kind], sides);
    const sidedKind = found.some(
      (s) => s.term.includes("right ") || s.term.includes("left "),
    );
    if (found.length === 0) continue;
    if (both && sidedKind) {
      for (const side of ["right", "left"] as const) {
        const s = found.filter((x) => x.side === side);
        if (s.length > 0) {
          out.push(
            partOf(
              `${side}_${snake(kind)}`,
              `${capital(side)} ${lay(kind)[0]!.toLowerCase()}${lay(kind).slice(1)}`,
              colorOf(kind),
              s,
            ),
          );
        }
      }
    } else {
      out.push(partOf(snake(kind), lay(kind), colorOf(kind), found));
    }
  }
  return out;
}

function brainstem(
  b: Brain,
  sides: readonly (Side | null)[],
  split: boolean,
): PartSpec[] {
  if (!split) {
    return [
      partOf(
        "brainstem",
        "Brainstem",
        "brainstem",
        Object.values(BRAINSTEM).flatMap((k) => of(b, k, sides)),
      ),
    ];
  }
  return Object.entries(BRAINSTEM).map(([key, kinds]) =>
    partOf(key, lay(kinds[0]!), "brainstem", of(b, kinds, sides)),
  );
}

function spec(
  title: string,
  view: View,
  parts: PartSpec[],
  more: Partial<FigureSpec> = {},
): FigureSpec {
  return {
    title,
    view,
    width: 1000,
    clip: { parts: parts.map((p) => p.key), margin: 6 },
    ...more,
    parts,
  };
}

const SIDES: readonly (Side | null)[] = ["right", "left", null];

function brainFigures(b: Brain): Figure[] {
  const L = (k: string) => k;
  const keepName = (n: string) => n;
  const lr = (side: Side) => (k: string) => `${side}_${k}`;
  const lrName = (side: Side) => (n: string) =>
    `${capital(side)} ${n[0]!.toLowerCase()}${n.slice(1)}`;
  const outer: Lobe[] = ["frontal", "parietal", "temporal", "occipital"];
  const both = (which: Lobe[]) =>
    (["right", "left"] as const).flatMap((s) =>
      lobes(b, s, lr(s), lrName(s), which),
    );
  const figures: Figure[] = [];
  // The left hemisphere from its side, by lobe. The first figure of it,
  // "brain", drew the superior parietal lobule's place as white matter,
  // as the lobule was missed; the lobe is whole here, so the figure has
  // no white_matter part, and a figure's next version keeps every key of
  // the one it follows. So it is an asset of its own, and "brain" is
  // retired (its spec says why); stories that drew it keep its version.
  figures.push({
    name: "brain_lobes",
    spec: spec(
      "The brain from the left side, by lobe",
      "left",
      [
        ...lobes(b, "left", L, keepName, [...outer, "insula"]),
        partOf(
          "cerebellum",
          "Cerebellum",
          "cerebellum",
          of(b, ["cerebellum"], ["left"]),
        ),
        ...brainstem(b, ["left"], false),
        partOf(
          "white_matter",
          "White matter",
          "white_matter",
          of(b, ["white matter of cerebral hemisphere"], ["left"]),
        ),
      ],
      {
        clip: {
          parts: [
            "frontal_lobe",
            "parietal_lobe",
            "temporal_lobe",
            "occipital_lobe",
            "cerebellum",
          ],
          margin: 8,
        },
      },
    ),
  });
  figures.push({
    name: "brain_top",
    spec: spec("The brain from above, by lobe", "top", [
      ...both(outer),
      partOf(
        "cerebellum",
        "Cerebellum",
        "cerebellum",
        of(b, ["cerebellum"], SIDES),
      ),
      ...each(
        b,
        ["white matter of cerebral hemisphere"],
        ["right", "left"],
        true,
      ),
    ]),
  });
  figures.push({
    name: "brain_base",
    spec: spec("The brain from below", "bottom", [
      ...both([...outer, "limbic"]),
      partOf(
        "cerebellum",
        "Cerebellum",
        "cerebellum",
        of(b, ["cerebellum"], SIDES),
      ),
      ...brainstem(b, SIDES, true),
      ...each(
        b,
        [
          "optic nerve",
          "optic tract",
          "optic chiasm",
          "pituitary gland",
          "mammillary body",
          "hypothalamus",
        ],
        SIDES,
        true,
      ),
      ...each(
        b,
        ["white matter of cerebral hemisphere"],
        ["right", "left"],
        true,
      ),
    ]),
  });
  // Down the middle: the right half seen from the left, as the midline
  // cuts it. Each half the model cut flat at the midline shows its cut
  // face, as does each structure that crosses it.
  const inside: PartSpec[] = [
    ...lobes(b, "right", L, keepName, outer),
    ...each(
      b,
      [
        "cingulate gyrus",
        "parahippocampal gyrus",
        "corpus callosum",
        "septum of telencephalon",
        "thalamus",
        "hypothalamus",
        "mammillary body",
        "pituitary gland",
        "pineal body",
        "anterior commissure",
        "posterior commissure",
        "optic chiasm",
        "third ventricle",
        "cerebral aqueduct",
        "fourth ventricle",
        "central canal of spinal cord",
        "interventricular foramen",
      ],
      ["right", null],
      false,
    ),
    partOf("fornix", lay("fornix of forebrain"), "white_matter", [
      ...of(b, ["fornix of forebrain"], ["right"]),
      ...b.all.filter((s) => s.kind === "commissure of fornix of forebrain"),
    ]),
    partOf(
      "cerebellum",
      "Cerebellum",
      "cerebellum",
      of(b, ["cerebellum"], ["right"]),
    ),
    ...brainstem(b, ["right", null], true),
    ...each(b, ["white matter of cerebral hemisphere"], ["right"], false),
  ];
  figures.push({
    name: "brain_inside",
    spec: spec(
      "Inside the brain: cut down the middle, seen from the left",
      "left",
      inside,
      {
        cut: {
          parts: inside.map((p) => p.key),
          at: 0,
          // Just behind the midline, so each half the model cut flat there
          // shows its cut face.
          plane: MIDLINE - 0.4,
        },
        clip: {
          parts: [
            "frontal_lobe",
            "occipital_lobe",
            "cerebellum",
            "medulla_oblongata",
          ],
          margin: 6,
        },
      },
    ),
  });
  // The deep structures, the hemisphere taken away round them.
  // The ventricles and the internal capsule wrap round them and hide
  // them; the ventricles have figures of their own.
  const deepKinds = [
    "caudate nucleus",
    "putamen",
    "globus pallidus",
    "thalamus",
    "hippocampus",
    "amygdala",
  ];
  figures.push({
    name: "brain_deep",
    spec: spec(
      "Deep inside the brain: the basal ganglia, thalamus and hippocampus, from the left side",
      "left",
      [
        ...each(b, deepKinds, ["left"], false),
        ...brainstem(b, ["left"], false),
      ],
      {
        clip: {
          parts: [
            ...each(b, deepKinds, ["left"], false).map((p) => p.key),
            "brainstem",
          ],
          margin: 8,
        },
      },
    ),
  });
  figures.push({
    name: "brain_deep_top",
    spec: spec(
      "Deep inside the brain, from above: the basal ganglia, thalamus and hippocampus",
      "top",
      [
        ...each(b, deepKinds, ["right", "left"], true),
        ...brainstem(b, SIDES, false),
      ],
    ),
  });
  // The ventricles, and the choroid plexus that makes their fluid.
  const vents = [
    "lateral ventricle",
    "interventricular foramen",
    "third ventricle",
    "cerebral aqueduct",
    "fourth ventricle",
    "central canal of spinal cord",
    "choroid plexus of cerebral hemisphere",
  ];
  for (const [suffix, view, how] of [
    ["", "left", "from the left side"],
    ["_top", "top", "from above"],
    ["_front", "front", "from the front"],
  ] as const) {
    figures.push({
      name: `ventricles${suffix}`,
      spec: spec(
        `The brain's ventricles, ${how}`,
        view,
        each(b, vents, SIDES, view !== "left"),
      ),
    });
  }
  // From the eyes to the back of the brain, from above.
  figures.push({
    name: "visual_pathway",
    spec: spec(
      "From the eyes to the brain: the visual pathway, from above",
      "top",
      [
        ...(["right", "left"] as const).map((side) =>
          partOf(
            `${side}_eye`,
            `${capital(side)} eye`,
            "sclera",
            structuresUnder(b.ctx, [`${side} eyeball`]).filter((s) =>
              /^(sclera|cornea)$/.test(s.kind),
            ),
          ),
        ),
        ...each(
          b,
          [
            "optic nerve",
            "optic chiasm",
            "optic tract",
            "lateral geniculate body",
          ],
          SIDES,
          true,
        ),
        ...(["right", "left"] as const).map((side) =>
          partOf(
            `${side}_occipital_lobe`,
            `${capital(side)} occipital lobe (where seeing happens)`,
            "occipital",
            of(b, ["occipital lobe"], [side]),
          ),
        ),
      ],
      { systems: ["nervous", "sensory"] },
    ),
  });
  return figures;
}

/** The cord's segments, top to bottom: "C5", "T12", "S3". */
const ORDINALS = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
];

/** A spinal cord segment's level from its node's term, "C5" or "T12". */
export function cordLevel(kind: string): string {
  let m = /^C(\d) segment of cervical spinal cord$/.exec(kind);
  if (m !== null) return `C${m[1]}`;
  m = /^(\w+) (thoracic|lumbar|sacral) spinal cord segment$/.exec(kind);
  if (m === null) {
    throw new Error(`"${kind}" is not a segment of the spinal cord`);
  }
  return `${m[2]![0]!.toUpperCase()}${ORDINALS.indexOf(m[1]!) + 1}`;
}

async function cordFigures(
  ctx: Context,
  cord: readonly Structure[],
  disks: readonly Structure[],
): Promise<Figure[]> {
  const segs = cord.map((s) => ({ s, level: cordLevel(s.kind) }));
  const labels = segs.map(({ level }) => `${level} segment`);
  const ids = await fmaByLabel(ctx.data, [
    ...labels,
    ...disks.map((d) => capital(d.kind)),
  ]);
  const region: Readonly<Record<string, string>> = {
    C: "neck",
    T: "chest",
    L: "lower back",
    S: "base of the spine",
  };
  const parts: PartSpec[] = segs.map(({ s, level }) =>
    partOf(
      `${level.toLowerCase()}_segment`,
      `${level} segment of the spinal cord (${region[level[0]!]})`,
      "nerve",
      [s],
      {
        fma: [ids.get(`${level} segment`)].filter(
          (x): x is string => typeof x === "string",
        ),
      },
    ),
  );
  const diskParts: PartSpec[] = disks.map((d) => {
    const { key, name } = naming(d.kind);
    return partOf(key, name, "cartilage", [d], {
      fma: [ids.get(capital(d.kind))].filter(
        (x): x is string => typeof x === "string",
      ),
    });
  });
  const out: Figure[] = [];
  for (const [suffix, view, how] of [
    // From behind, as a surgeon reaches it, the disks behind it marking
    // the levels; from the front they would hide it.
    ["", "back", "from behind"],
    ["_side", "left", "from the left side"],
  ] as const) {
    out.push({
      name: `spinal_cord${suffix}`,
      spec: {
        title: `The spinal cord by segment, with the disks of the spine, ${how}`,
        view,
        height: 2000,
        glb: [CORD, DISKS],
        regions: ["neck", "back"],
        clip: { parts: parts.map((p) => p.key), margin: 10 },
        parts: [...parts, ...diskParts],
      },
    });
  }
  return out;
}

export const SYSTEM: System = {
  name: "nervous",
  title: "The brain, spinal cord and nerves",
  regions: ["head"],
  systems: ["nervous"],
  census(ctx) {
    return [
      ...structuresUnder(ctx, ROOTS),
      ...modelStructures(ctx.data, CORD),
      ...modelStructures(ctx.data, DISKS),
    ];
  },
  async figures(ctx, all) {
    const b: Brain = {
      ctx,
      all: all.filter((s) => s.source === "bodyparts3d"),
    };
    const cord = all.filter((s) => s.model === CORD);
    const disks = all.filter(
      (s) => s.model === DISKS && /^intervertebral disk of /.test(s.kind),
    );
    return [...brainFigures(b), ...(await cordFigures(ctx, cord, disks))];
  },
  leftOut: [
    [/nucleus pulposus/, "inside its disk, hidden in every view"],
    [
      /intervertebral disk of (third|fourth) lumbar vertebra/,
      "below where the cord ends, outside the frame drawn round the cord",
    ],
    [/nerve|ganglion|ciliary|trochlea/, "the eye's nerves, drawn with the eye"],
    [
      /^((right|left) )?(habenula|lamina terminalis|tuber cinereum|interpeduncular fossa|stria terminalis|stria medullaris of thalamus|medial geniculate body)( \((right|left)\))?$/,
      "too small to point at in a figure of the whole brain",
    ],
    [
      /^(right|left) internal capsule$/,
      "white matter that wraps the deep structures and hides them; the brain's white matter is drawn whole",
    ],
    [
      /^(right|left) insula$/,
      "hidden beneath the frontal, parietal and temporal lobes in every view of the whole brain",
    ],
    [
      /^left fornix of forebrain$/,
      "the brain cut down the middle shows the right half's; the model's halves mirror each other",
    ],
    [
      /tentorium cerebelli/,
      "the dura's fold over the cerebellum, a sheet that hides what a patient asks about",
    ],
  ],
};
