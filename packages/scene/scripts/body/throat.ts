/**
 * The mouth and throat (scripts/body.ts), BodyParts3D's: what a swallow
 * passes, and what shuts the airway from it.
 *
 * Swallowing is followed from the side, in the body's midline: the
 * tongue, the palate, the epiglottis and the two ways down, the larynx's
 * before the esophagus. So the first figure is that section. The muscles
 * that do the work lie round it, and need the throat from outside: its
 * side, with the tongue's muscles and the salivary glands, and its back,
 * the three constrictors. Opened from behind, it shows where food and
 * air part; and only from above do the vocal folds show, that shut the
 * airway. The floor of the mouth lifts the hyoid bone and the larynx
 * with it, seen from above and below.
 *
 * The source has no lining for any of it, so the walls are their
 * muscles, and each figure says what else it lacks (`lacks`).
 */

import type { FigureSpec, PartSpec } from "../anatomy.ts";
import type { Side } from "../bodyparts3d.ts";
import type { Context, Figure, Structure, System } from "./common.ts";
import { MIDLINE, partOf, structuresUnder } from "./common.ts";

/** What the system draws, and the census counts. */
const ROOTS = [
  "tongue",
  "extrinsic muscle of tongue",
  "gingiva",
  "lip",
  "soft palate",
  "major salivary gland",
  "suprahyoid muscle",
  "stylohyoid ligament",
  "pterygomandibular raphe",
  "pharyngeal raphe",
  "muscle of pharynx",
  "thyrohyoid",
  "intrinsic muscle of larynx",
  "zone of cricothyroid",
  "aryepiglotticus",
  "ligament of larynx",
  "thyrohyoid membrane",
  "thyrohyoid ligament",
  "cricothyroid ligament",
  "conus elasticus",
  "vocal ligament",
  "laryngeal cartilage",
  "epiglottis",
];

/** What its neighbors in other systems add: bones, teeth, tubes, skin. */
const BESIDE = [
  "mandible",
  "maxilla",
  "palatine bone",
  "inferior nasal concha",
  "sphenoid bone",
  "occipital bone",
  "temporal bone",
  "cervical vertebra",
  "intervertebral disk of cervical vertebra",
  "hyoid bone",
  "tooth",
  "trachea",
  "esophagus",
  "skin",
];

/** A part: its name, its color, and the kinds of structure it is. */
interface Def {
  readonly name: string;
  readonly system: string;
  /** Terms without their side, whole, or a pattern over them. */
  readonly of: readonly (string | RegExp)[];
}

/** Every part, by its key, the same in each figure that has it. */
const PARTS = {
  tongue: { name: "Tongue", system: "organ", of: ["tongue"] },
  genioglossus: {
    name: "Genioglossus (pushes the tongue forward)",
    system: "muscle",
    of: ["genioglossus"],
  },
  hyoglossus: {
    name: "Hyoglossus (pulls the tongue down)",
    system: "muscle",
    of: ["hyoglossus"],
  },
  geniohyoid: {
    name: "Geniohyoid (pulls the hyoid bone forward)",
    system: "muscle",
    of: ["geniohyoid"],
  },
  mylohyoid: {
    name: "Mylohyoid (the mouth's floor)",
    system: "muscle",
    of: ["mylohyoid"],
  },
  digastric: { name: "Digastric", system: "muscle", of: ["digastric"] },
  stylohyoid: { name: "Stylohyoid", system: "muscle", of: ["stylohyoid"] },
  lips: { name: "Lips", system: "skin", of: ["lip"] },
  gums: { name: "Gums", system: "gut", of: [/^gingiva of /] },
  teeth: { name: "Teeth", system: "tooth", of: [/ tooth$/] },
  lower_teeth: {
    name: "Lower teeth",
    system: "tooth",
    of: [/^lower .* tooth$/],
  },
  submandibular_gland: {
    name: "Submandibular gland (salivary)",
    system: "gland",
    of: ["submandibular gland"],
  },
  sublingual_gland: {
    name: "Sublingual gland (salivary)",
    system: "gland",
    of: ["sublingual gland"],
  },
  hard_palate: {
    name: "Hard palate and upper jaw",
    system: "bone",
    of: ["maxilla", "palatine bone", "inferior nasal concha"],
  },
  soft_palate: {
    name: "Soft palate's muscles",
    system: "muscle",
    of: ["levator veli palatini", "tensor veli palatini", "uvular muscle"],
  },
  levator_veli_palatini: {
    name: "Levator veli palatini (lifts the soft palate)",
    system: "muscle",
    of: ["levator veli palatini"],
  },
  tensor_veli_palatini: {
    name: "Tensor veli palatini (tightens the soft palate)",
    system: "muscle",
    of: ["tensor veli palatini"],
  },
  uvular_muscle: {
    name: "Uvular muscle",
    system: "muscle",
    of: ["uvular muscle"],
  },
  superior_pharyngeal_constrictor: {
    name: "Superior constrictor",
    system: "muscle",
    of: ["superior pharyngeal constrictor"],
  },
  middle_pharyngeal_constrictor: {
    name: "Middle constrictor",
    system: "muscle",
    of: ["middle pharyngeal constrictor"],
  },
  inferior_pharyngeal_constrictor: {
    name: "Inferior constrictor",
    system: "muscle",
    of: ["inferior pharyngeal constrictor"],
  },
  pharyngeal_raphe: {
    name: "Pharyngeal raphe (the seam of the two sides)",
    system: "ligament",
    of: ["pharyngeal raphe"],
  },
  // In section the throat's wall is one tube, which the esophagus goes
  // on from, so it takes the gut's color; its muscles have figures.
  pharynx: {
    name: "Throat wall (pharynx)",
    system: "gut",
    of: [/ pharyngeal constrictor$/, /pharyngeus$/, "pharyngeal raphe"],
  },
  palatopharyngeus: {
    name: "Palatopharyngeus",
    system: "muscle",
    of: ["palatopharyngeus"],
  },
  salpingopharyngeus: {
    name: "Salpingopharyngeus",
    system: "muscle",
    of: ["salpingopharyngeus"],
  },
  stylopharyngeus: {
    name: "Stylopharyngeus (lifts the throat)",
    system: "muscle",
    of: ["stylopharyngeus"],
  },
  pterygomandibular_raphe: {
    name: "Pterygomandibular raphe",
    system: "ligament",
    of: ["pterygomandibular raphe"],
  },
  stylohyoid_ligament: {
    name: "Stylohyoid ligament",
    system: "ligament",
    of: ["stylohyoid ligament"],
  },
  epiglottis: {
    name: "Epiglottis (the airway's lid)",
    system: "cartilage",
    of: ["epiglottis"],
  },
  hyoid_bone: { name: "Hyoid bone", system: "bone", of: ["hyoid bone"] },
  thyroid_cartilage: {
    name: "Thyroid cartilage (Adam's apple)",
    system: "cartilage",
    of: ["thyroid cartilage"],
  },
  cricoid_cartilage: {
    name: "Cricoid cartilage",
    system: "cartilage",
    of: ["cricoid cartilage"],
  },
  arytenoid_cartilages: {
    name: "Arytenoid cartilages",
    system: "cartilage",
    of: ["arytenoid cartilage", "corniculate cartilage", "cuneiform cartilage"],
  },
  // Those that draw the larynx's entrance shut, seen as one in section.
  laryngeal_muscles: {
    name: "Muscles that shut the larynx",
    system: "muscle",
    of: [
      "thyro-arytenoid",
      "aryepiglotticus",
      "oblique arytenoid",
      "transverse arytenoid",
    ],
  },
  thyroarytenoid: {
    name: "Thyroarytenoid (relaxes and closes the folds)",
    system: "muscle",
    of: ["thyro-arytenoid"],
  },
  aryepiglotticus: {
    name: "Aryepiglotticus (pulls the epiglottis down)",
    system: "muscle",
    of: ["aryepiglotticus"],
  },
  arytenoid_muscles: {
    name: "Arytenoid muscles (close the folds)",
    system: "muscle",
    of: ["oblique arytenoid", "transverse arytenoid"],
  },
  lateral_cricoarytenoid: {
    name: "Lateral cricoarytenoid (closes the folds)",
    system: "muscle",
    of: ["lateral crico-arytenoid"],
  },
  posterior_cricoarytenoid: {
    name: "Posterior cricoarytenoid (opens the folds)",
    system: "muscle",
    of: ["posterior crico-arytenoid"],
  },
  cricothyroid: {
    name: "Cricothyroid (tightens the folds)",
    system: "muscle",
    of: [/ part of cricothyroid$/],
  },
  thyrohyoid: {
    name: "Thyrohyoid (lifts the larynx)",
    system: "muscle",
    of: ["thyrohyoid"],
  },
  vocal_folds: {
    name: "Vocal folds (vocal cords)",
    system: "tendon",
    of: ["vocal ligament", "vocalis"],
  },
  conus_elasticus: {
    name: "Conus elasticus (the folds' membrane)",
    system: "ligament",
    // Its term keeps its side, FMA's class being the two together.
    of: [/^(right|left) conus elasticus$/, "median cricothyroid ligament"],
  },
  // The sheets and bands that hang the larynx from the hyoid bone and
  // join its cartilages.
  laryngeal_membranes: {
    name: "Larynx's membranes and ligaments",
    system: "ligament",
    of: [
      "thyrohyoid membrane",
      /thyrohyoid ligament$/,
      "median cricothyroid ligament",
      "hyo-epiglottic ligament",
      "thyro-epiglottic ligament",
      /^(right|left) conus elasticus$/,
    ],
  },
  mandible: { name: "Lower jaw (mandible)", system: "bone", of: ["mandible"] },
  skull: {
    name: "Skull base",
    system: "bone",
    of: ["sphenoid bone", "occipital bone", "temporal bone"],
  },
  cervical_spine: {
    name: "Spine (neck vertebrae)",
    system: "bone",
    of: [/cervical vertebra$/, "atlas", "axis"],
  },
  disks: {
    name: "Disks of the spine",
    system: "cartilage",
    of: [/^intervertebral disk of /],
  },
  trachea: { name: "Windpipe (trachea)", system: "airway", of: ["trachea"] },
  esophagus: {
    name: "Esophagus (food pipe)",
    system: "gut",
    of: ["esophagus"],
  },
  skin: { name: "Skin", system: "skin", of: ["skin"] },
} as const satisfies Readonly<Record<string, Def>>;

type Key = keyof typeof PARTS;

/** What the source has no mesh for, told in each figure it would be in. */
const LINING = "the mouth's and throat's lining";
const TONSILS = "the tonsils";
const PAROTID = "the parotid gland, the largest salivary gland";
const CHEWING = "the chewing muscles";

/** Its figures, made from the parts. */
function figuresOf(ctx: Context, own: readonly Structure[]): Figure[] {
  const all = [...own, ...structuresUnder(ctx, BESIDE)];
  /** A part, of one side or both, an unpaired structure in either. */
  const part = (key: Key, side?: Side): PartSpec => {
    const def: Def = PARTS[key];
    const of = all.filter(
      (s) =>
        (side === undefined || s.side === null || s.side === side) &&
        def.of.some((t) =>
          typeof t === "string" ? t === s.kind : t.test(s.kind),
        ),
    );
    return partOf(key, def.name, def.system, of);
  };
  const parts = (keys: readonly Key[], side?: Side) =>
    keys.map((k) => part(k, side));
  const figure = (
    name: string,
    spec: Omit<FigureSpec, "regions"> & { readonly regions?: string[] },
  ): Figure => ({ name, spec: { regions: ["head", "neck"], ...spec } });

  // Down the middle, the right half seen from the left. The nasal septum
  // lies in that plane and would hide the way the nose breathes by.
  const inside = parts(
    [
      "skin",
      "lips",
      "gums",
      "teeth",
      "mandible",
      "hard_palate",
      "skull",
      "cervical_spine",
      "disks",
      "tongue",
      "genioglossus",
      "geniohyoid",
      "mylohyoid",
      "digastric",
      "soft_palate",
      "pharynx",
      "hyoid_bone",
      "epiglottis",
      "thyroid_cartilage",
      "cricoid_cartilage",
      "arytenoid_cartilages",
      "laryngeal_muscles",
      "vocal_folds",
      "laryngeal_membranes",
      "trachea",
      "esophagus",
    ],
    "right",
  );
  return [
    figure("throat_inside", {
      title:
        "Inside the mouth and throat, cut down the middle, from the left: where food and air part in swallowing",
      view: "left",
      width: 1600,
      systems: ["digestive", "respiratory"],
      cut: {
        parts: inside.map((p) => p.key).filter((k) => k !== "trachea"),
        at: 0,
        // Just behind the midline, where the source's halves meet.
        plane: MIDLINE - 0.4,
        // A solid in the source, with no bore: what shows is its inside.
        drop: ["trachea"],
        edge: ["skin"],
      },
      clip: {
        parts: ["tongue", "soft_palate", "cricoid_cartilage", "lips"],
        margin: 12,
        clear: ["left", "right"],
      },
      parts: inside,
      lacks: [
        LINING,
        "the soft palate but for its muscles",
        TONSILS,
        "the nasal septum, left out so the nasal passage shows",
      ],
    }),
    figure("throat_side", {
      title:
        "The tongue, the throat's muscles and the salivary glands, from the right",
      view: "right",
      width: 1200,
      midline: MIDLINE,
      systems: ["digestive", "respiratory", "muscular"],
      clip: {
        parts: [
          "superior_pharyngeal_constrictor",
          "stylohyoid_ligament",
          "tongue",
          "cricoid_cartilage",
          "mandible",
        ],
        margin: 12,
      },
      parts: [
        ...parts(
          [
            "superior_pharyngeal_constrictor",
            "middle_pharyngeal_constrictor",
            "inferior_pharyngeal_constrictor",
            "stylopharyngeus",
            "tensor_veli_palatini",
            "levator_veli_palatini",
            "tongue",
            "hyoglossus",
            "genioglossus",
            "geniohyoid",
            "mylohyoid",
            "pterygomandibular_raphe",
            "stylohyoid_ligament",
            "submandibular_gland",
            "sublingual_gland",
            "hyoid_bone",
            "thyroid_cartilage",
            "cricoid_cartilage",
            "cricothyroid",
            "thyrohyoid",
            "laryngeal_membranes",
            "trachea",
            "esophagus",
          ],
          "right",
        ),
        { ...part("mandible"), half: "left" },
      ],
      lacks: [
        PAROTID,
        CHEWING,
        "the styloglossus, which pulls the tongue back",
        "the cheek's muscle",
        "the near half of the jaw, taken away",
      ],
    }),
    figure("throat_back", {
      title:
        "The throat (pharynx) from behind: the muscles that squeeze a swallow down",
      view: "back",
      width: 1200,
      systems: ["digestive", "muscular"],
      clip: {
        parts: [
          "superior_pharyngeal_constrictor",
          "inferior_pharyngeal_constrictor",
          "mandible",
        ],
        margin: 12,
        clear: ["left", "right"],
      },
      parts: parts([
        "superior_pharyngeal_constrictor",
        "middle_pharyngeal_constrictor",
        "inferior_pharyngeal_constrictor",
        "pharyngeal_raphe",
        "stylopharyngeus",
        "digastric",
        "stylohyoid",
        "submandibular_gland",
        "hyoid_bone",
        "thyroid_cartilage",
        "mandible",
        "skull",
        "trachea",
        "esophagus",
      ]),
      lacks: [PAROTID, CHEWING],
    }),
    figure("throat_open", {
      title:
        "The throat opened from behind: the tongue's root, and where food and air part",
      view: "back",
      width: 1200,
      systems: ["digestive", "respiratory", "muscular"],
      clip: {
        parts: [
          "levator_veli_palatini",
          "palatopharyngeus",
          "tongue",
          "cricoid_cartilage",
        ],
        margin: 12,
        clear: ["left", "right"],
      },
      parts: parts([
        "levator_veli_palatini",
        "uvular_muscle",
        "palatopharyngeus",
        "salpingopharyngeus",
        "hard_palate",
        "tongue",
        "epiglottis",
        "aryepiglotticus",
        "arytenoid_muscles",
        "posterior_cricoarytenoid",
        "arytenoid_cartilages",
        "thyroid_cartilage",
        "cricoid_cartilage",
        "hyoid_bone",
        "mandible",
        "trachea",
        "esophagus",
      ]),
      lacks: [LINING, "the soft palate but for its muscles", TONSILS],
    }),
    figure("vocal_folds", {
      title: "The vocal folds that shut the airway, open, from above",
      view: "top",
      width: 1200,
      regions: ["neck"],
      systems: ["respiratory", "muscular"],
      clip: {
        parts: ["thyroid_cartilage", "cricoid_cartilage"],
        margin: 4,
      },
      parts: [
        ...parts([
          "thyroid_cartilage",
          "cricoid_cartilage",
          "arytenoid_cartilages",
          "vocal_folds",
          "conus_elasticus",
          "thyroarytenoid",
          "lateral_cricoarytenoid",
          "posterior_cricoarytenoid",
          "arytenoid_muscles",
          "cricothyroid",
        ]),
        // Its top alone: the neck leans, and from above the rest would
        // show beside the larynx.
        { ...part("trachea"), above: 1386 },
      ],
      lacks: [
        "the lining over the folds",
        "the false vocal folds above them",
        "the epiglottis and hyoid bone, taken away",
      ],
    }),
    figure("mouth_floor", {
      title: "The floor of the mouth and the salivary glands, from above",
      view: "top",
      width: 1200,
      regions: ["head"],
      systems: ["digestive", "muscular"],
      clip: { parts: ["mandible", "hyoid_bone"], margin: 8 },
      parts: parts([
        "mandible",
        "lower_teeth",
        "sublingual_gland",
        "submandibular_gland",
        "genioglossus",
        "hyoglossus",
        "mylohyoid",
        "digastric",
        "stylohyoid",
        "hyoid_bone",
      ]),
      lacks: [PAROTID, LINING, "the glands' ducts", "the tongue, taken away"],
    }),
    figure("mouth_floor_below", {
      title: "The floor of the mouth from below, and the muscles that lift it",
      view: "bottom",
      width: 1200,
      systems: ["digestive", "muscular"],
      clip: { parts: ["mandible", "hyoid_bone"], margin: 8 },
      parts: parts([
        "mandible",
        "digastric",
        "mylohyoid",
        "stylohyoid",
        "geniohyoid",
        "hyoglossus",
        "submandibular_gland",
        "hyoid_bone",
        "tongue",
      ]),
      lacks: [PAROTID, CHEWING],
    }),
  ];
}

export const SYSTEM: System = {
  name: "throat",
  title: "The mouth and throat",
  regions: ["head", "neck"],
  systems: ["digestive", "respiratory"],
  census(ctx) {
    return structuresUnder(ctx, ROOTS);
  },
  figures: figuresOf,
  leftOut: [
    [
      /^left /,
      "shows only from the side, and throat_side is drawn from the right, where its pair is",
    ],
  ],
};
