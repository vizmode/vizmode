/**
 * The muscles (scripts/body.ts).
 *
 * BodyParts3D's muscles are its is-a tree's "muscle organ", with the
 * zones and heads it files apart ("zone of muscle organ", "head of
 * muscle organ"). Its left muscles are its right's mirrors: each left
 * mesh is a right one's file with an M, mirrored about x = 0, so the
 * muscles are drawn from the right alone, on the right's bones, and the
 * figures say so. The pelvic floor's are drawn on both sides, as they
 * are a floor only together, and its figures say the left is a mirror. A muscle the source has only as heads or parts (the
 * biceps, the deltoid, the gastrocnemius …) is one part, as a patient
 * names it; the named muscles of a group (the quadriceps' four, the
 * levator ani's three) stay their own.
 *
 * A muscle's region is the one FMA's is-a tree files it under ("muscle
 * of forearm"); the source files a head or a zone under no region, so
 * those few take theirs from a table (UNFILED).
 */

import type { Edge, PartSpec, View } from "../anatomy.ts";
import { capital, fmaByLabel, snake } from "../bodyparts3d.ts";
import type { Bone } from "../skeleton.ts";
import { census as skeletonCensus, naming } from "../skeleton.ts";
import type { Context, Figure, Structure, System } from "./common.ts";
import {
  MIDLINE,
  classesOf,
  gutEnd,
  lyingSide,
  partOf,
  structuresUnder,
} from "./common.ts";

/** The roots of the source's muscles: organs, and the zones and heads it files apart. */
const ROOTS = [
  "muscle organ",
  "zone of muscle organ",
  "head of muscle organ",
  // Filed as organ zones only.
  "ascending part of trapezius",
  "descending part of trapezius",
];

/** A part of a muscle, by its term: "long head of biceps brachii". */
const PIECE =
  /^(?:(?:long|short|lateral|medial|oblique|transverse|humeral|ulnar|superficial|deep) head|(?:acromial|clavicular|spinal|sternocostal|abdominal|transverse|ascending|descending|oblique|straight) part) of (.+)$/;

/** The muscle a piece is part of, or the muscle itself. */
export function wholeOf(kind: string): string {
  return PIECE.exec(kind)?.[1] ?? kind;
}

/** Names a patient reads correctly, where the anatomical name alone is opaque. */
const LAY: Readonly<Record<string, string>> = {
  "biceps brachii": "Biceps",
  "triceps brachii": "Triceps",
  deltoid: "Deltoid (the shoulder's cap)",
  trapezius: "Trapezius",
  "pectoralis major": "Pectoralis major (the chest muscle)",
  gastrocnemius: "Gastrocnemius (calf muscle)",
  soleus: "Soleus (deep calf muscle)",
  "biceps femoris": "Biceps femoris (outer hamstring)",
  semitendinosus: "Semitendinosus (inner hamstring)",
  semimembranosus: "Semimembranosus (inner hamstring)",
  "rectus femoris": "Rectus femoris (quadriceps)",
  "vastus lateralis": "Vastus lateralis (quadriceps)",
  "vastus medialis": "Vastus medialis (quadriceps)",
  "vastus intermedius": "Vastus intermedius (quadriceps)",
  "gluteus maximus": "Gluteus maximus (buttock)",
  "gluteus medius": "Gluteus medius",
  "gluteus minimus": "Gluteus minimus",
  "tensor fasciae latae": "Tensor fasciae latae",
  supraspinatus: "Supraspinatus (rotator cuff)",
  infraspinatus: "Infraspinatus (rotator cuff)",
  "infraspinatus muscle": "Infraspinatus (rotator cuff)",
  "teres minor": "Teres minor (rotator cuff)",
  subscapularis: "Subscapularis (rotator cuff)",
  sternocleidomastoid: "Sternocleidomastoid",
  "external oblique": "External oblique (side of the belly)",
  diaphragm: "Diaphragm (the breathing muscle)",
  "tibialis anterior": "Tibialis anterior (shin muscle)",
  "psoas major": "Psoas major (hip flexor)",
  iliacus: "Iliacus (hip flexor)",
  "adductor longus": "Adductor longus (groin muscle)",
  "adductor magnus": "Adductor magnus (inner thigh)",
  "adductor brevis": "Adductor brevis (inner thigh)",
  "external intercostal muscle":
    "External intercostal muscles (between the ribs)",
  "internal intercostal muscle":
    "Internal intercostal muscles (between the ribs)",
  "innermost intercostal muscle":
    "Innermost intercostal muscles (between the ribs)",
  "levator scapulae": "Levator scapulae",
  "serratus anterior": "Serratus anterior",
  brachioradialis: "Brachioradialis",
  "external anal sphincter": "External anal sphincter (closes the anus)",
};

/**
 * One muscle round the middle that the source has as its halves, each
 * wholly on its side, not as a muscle of either: drawn as any across
 * the middle is.
 */
const RING = "external anal sphincter";

/**
 * The key the whole body's figures gave a muscle when their source's
 * empty header was read as its class: the part is the same, its name and
 * concept set right, and a figure's next version keeps every key of the
 * one it follows (notebooks/assets.md).
 */
const BODY_KEYS: Readonly<Record<string, string>> = { [RING]: "perineal" };

function layName(whole: string): string {
  return LAY[whole] ?? capital(whole.replace(/ muscle$/, ""));
}

function keyOf(whole: string): string {
  return snake(whole.replace(/ muscle$/, ""));
}

/** The body's regions, each by FMA's is-a classes or the bones a muscle lies along. */
type Region =
  | "shoulder"
  | "arm"
  | "forearm"
  | "hand"
  | "hip"
  | "thigh"
  | "leg"
  | "foot"
  | "neck"
  | "back"
  | "trunk"
  | "pelvic floor"
  | "head";

const BY_CLASS: readonly (readonly [RegExp, Region])[] = [
  [/^muscle of (shoulder|pectoral girdle)$/, "shoulder"],
  [/^muscle of (anterior |posterior )?(compartment of )?arm$/, "arm"],
  [/forearm$/, "forearm"],
  [/^muscle of hand$/, "hand"],
  [/^muscle of pelvic girdle$/, "hip"],
  [/thigh$/, "thigh"],
  [/^muscle of (.* )?leg$/, "leg"],
  [/^muscle of foot$/, "foot"],
  [/^muscle of neck$/, "neck"],
  [/^muscle of vertebral column$/, "back"],
  [/^muscle of pelvis$/, "pelvic floor"],
  [/^muscle of (thorax|abdomen|anterior abdominal wall|trunk)$/, "trunk"],
  [/^muscle of (head|face|pharynx|larynx|palate|tongue)$/, "head"],
];

/**
 * The muscles the source has only as heads or zones, and the named zones
 * of a group, which its is-a tree files under no region: each one's
 * region, as any atlas places it.
 */
const UNFILED: Readonly<Record<string, Region>> = {
  deltoid: "shoulder",
  "biceps brachii": "arm",
  "triceps brachii": "arm",
  trapezius: "back",
  "pectoralis major": "trunk",
  "pronator teres": "forearm",
  "flexor carpi ulnaris": "forearm",
  "adductor pollicis": "hand",
  "flexor pollicis brevis": "hand",
  "rectus femoris": "thigh",
  "vastus lateralis": "thigh",
  "vastus medialis": "thigh",
  "vastus intermedius": "thigh",
  "biceps femoris": "thigh",
  gastrocnemius: "leg",
  "adductor hallucis": "foot",
  "flexor hallucis brevis": "foot",
  iliococcygeus: "pelvic floor",
  pubococcygeus: "pelvic floor",
  puborectalis: "pelvic floor",
  cricothyroid: "head",
  "oblique arytenoid": "head",
  aryepiglotticus: "head",
};

interface Muscle {
  readonly whole: string;
  readonly region: Region;
  readonly pieces: readonly Structure[];
}

/** The right's muscles, each a whole with its region. */
function musclesOf(ctx: Context, right: readonly Structure[]): Muscle[] {
  const groups = new Map<string, Structure[]>();
  for (const s of right) {
    const w = wholeOf(s.kind);
    groups.set(w, [...(groups.get(w) ?? []), s]);
  }
  return [...groups].map(([whole, pieces]) => {
    const classes = pieces.flatMap((p) => classesOf(ctx.lists, p.fma!));
    const byClass = BY_CLASS.find(([re]) => classes.some((c) => re.test(c)));
    const region = byClass?.[1] ?? UNFILED[whole];
    if (region === undefined) {
      throw new Error(
        `${whole}: FMA's is-a tree files it under no region, and UNFILED has none`,
      );
    }
    return { whole, region, pieces };
  });
}

/** The skeleton's bones by where they are, by kind, for a region's context. */
const SKULL =
  /^(inferior nasal concha|hyoid bone|mandible|zygomatic bone|palatine bone|lacrimal bone|vomer|ethmoid|temporal bone|sphenoid bone|maxilla|nasal bone|occipital bone|frontal bone|parietal bone)$/;
const CERVICAL = /(cervical vertebra|^axis$|^atlas$|disk of axis)/;
const THORACIC = /thoracic vertebra/;
const LUMBAR = /lumbar vertebra/;
const CHEST = /( rib|costal cartilage|sternum|manubrium|xiphoid process)$/;
const GIRDLE = /^(scapula|clavicle)$/;
const ARM = /^humerus$/;
const FOREARM = /^(radius|ulna)$/;
const HAND =
  /^(hamate|capitate|trapezoid|trapezium|pisiform|triquetral|lunate|scaphoid|.* metacarpal bone|.* phalanx of (thumb|.* finger))$/;
const PELVIS = /^(hip bone|sacrum)$/;
const THIGH = /^(femur|patella)$/;
const LEG = /^(tibia|fibula)$/;
const FOOT =
  /^(sesamoid bone of foot|cuboid bone|.* cuneiform bone|navicular bone of foot|calcaneus|talus|.* metatarsal bone|.* phalanx of (big toe|.* toe))$/;

/** A tendon or band the source models apart from the muscles it serves. */
interface Band {
  readonly key: string;
  readonly name: string;
  readonly term: string;
}

const ACHILLES: Band = {
  key: "achilles_tendon",
  name: "Achilles tendon (calcaneal tendon)",
  term: "right calcaneal tendon",
};

const IT_BAND: Band = {
  key: "iliotibial_tract",
  name: "Iliotibial (IT) band",
  term: "right iliotibial tract",
};

const WRIST_BAND: Band = {
  key: "flexor_retinaculum",
  name: "Roof of the carpal tunnel (flexor retinaculum)",
  term: "flexor retinaculum of right wrist",
};

/** Which regions each figure draws. */
const REGIONS: readonly {
  readonly name: string;
  readonly title: string;
  readonly views: readonly (readonly [string, View, string])[];
  readonly draws: readonly Region[];
  readonly filed: readonly string[];
  /** The bones it draws its muscles on; any other would stand in front of them. */
  readonly on: readonly RegExp[];
  /**
   * Of those, the ones its frame cuts to an end and no muscle here reaches:
   * drawn, and not offered as parts, so that naming every part names what
   * a reader can see.
   */
  readonly ends?: readonly string[];
  /**
   * The tendons and bands of its muscles that the source models apart.
   * None where one would hide a part the figure had, as it would in the
   * whole body's and the forearm's: a figure's next version keeps every
   * key of the one it follows.
   */
  readonly bands?: readonly Band[];
  /**
   * The frame's edges that cut through nothing (anatomy.ts's `clear`):
   * those a bone it draws on runs along.
   */
  readonly clear?: readonly Edge[];
  /** What a reader may look for and not find (anatomy.ts's `lacks`). */
  readonly lacks?: readonly string[];
  /** The image's width in pixels, unless 1000. */
  readonly width?: number;
}[] = [
  {
    name: "shoulder_muscles",
    title: "The right shoulder's muscles",
    views: [
      ["", "front", "from the front"],
      ["_back", "back", "from behind"],
    ],
    draws: ["shoulder"],
    on: [GIRDLE, ARM, CHEST, CERVICAL, THORACIC],
    filed: ["upper limb", "thorax"],
  },
  {
    name: "arm_muscles",
    title: "The right upper arm's muscles",
    views: [
      ["", "front", "from the front"],
      ["_back", "back", "from behind"],
    ],
    draws: ["arm"],
    on: [GIRDLE, ARM, FOREARM],
    // Wide enough to show the coracobrachialis beside the shoulder blade.
    width: 1600,
    clear: ["left", "right"],
    filed: ["upper limb"],
  },
  {
    name: "forearm_muscles",
    title: "The right forearm's muscles",
    views: [
      ["", "front", "from the front, palm forward"],
      ["_back", "back", "from behind"],
    ],
    draws: ["forearm"],
    on: [ARM, FOREARM, HAND],
    filed: ["upper limb"],
  },
  {
    name: "hand_muscles",
    title: "The right hand's muscles",
    views: [["", "front", "from the palm"]],
    draws: ["hand"],
    on: [FOREARM, HAND],
    ends: [
      "proximal_phalanx_of_index_finger",
      "proximal_phalanx_of_middle_finger",
      "proximal_phalanx_of_ring_finger",
    ],
    bands: [WRIST_BAND],
    clear: ["left", "right"],
    filed: ["upper limb"],
  },
  {
    name: "hip_muscles",
    title: "The right hip's and buttock's muscles",
    views: [
      ["", "back", "from behind"],
      ["_side", "right", "from the right side"],
    ],
    draws: ["hip"],
    on: [PELVIS, THIGH, LUMBAR],
    filed: ["pelvis", "lower limb"],
  },
  {
    name: "thigh_muscles",
    title: "The right thigh's muscles",
    views: [
      ["", "front", "from the front"],
      ["_back", "back", "from behind"],
    ],
    draws: ["thigh"],
    on: [PELVIS, THIGH, LEG],
    bands: [IT_BAND],
    clear: ["left", "right"],
    filed: ["lower limb"],
  },
  {
    name: "leg_muscles",
    title: "The right lower leg's muscles",
    views: [
      ["", "front", "from the front"],
      ["_back", "back", "from behind"],
    ],
    draws: ["leg"],
    on: [THIGH, LEG, FOOT],
    bands: [ACHILLES],
    filed: ["lower limb"],
  },
  {
    name: "foot_muscles",
    title: "The right foot's muscles",
    views: [["", "bottom", "from the sole"]],
    draws: ["foot"],
    lacks: [
      "the plantar fascia, which lies over them along the sole (foot_sole draws it)",
    ],
    on: [LEG, FOOT],
    clear: ["left", "right", "top", "bottom"],
    filed: ["lower limb"],
  },
  {
    name: "neck_muscles",
    title: "The neck's muscles, its right side",
    views: [["", "right", "from the right"]],
    draws: ["neck"],
    on: [SKULL, CERVICAL, THORACIC, GIRDLE, CHEST],
    filed: ["neck"],
  },
  {
    name: "back_muscles",
    title: "The back's muscles, its right side",
    views: [["", "back", "from behind"]],
    draws: ["back"],
    on: [SKULL, CERVICAL, THORACIC, LUMBAR, CHEST, GIRDLE, PELVIS],
    filed: ["back"],
  },
  {
    // "trunk_muscles", retired, keyed the sphincter twice, once as the
    // perineal muscles: one part had to go, and a figure's next version
    // keeps every key of the one it follows, so this is an asset of its
    // own.
    name: "torso_muscles",
    title: "The chest's and belly's muscles, the right side",
    views: [["", "front", "from the front"]],
    draws: ["trunk"],
    lacks: [
      "the rectus abdominis, the belly's front muscle (abdominal_muscles draws it)",
      "the transversus abdominis and the inguinal canal",
    ],
    on: [CHEST, GIRDLE, CERVICAL, THORACIC, LUMBAR, PELVIS],
    filed: ["thorax", "abdomen"],
  },
];

/**
 * The pelvic floor, both sides: from below, where the puborectalis loops
 * behind the rectum, and from above, where the rest is spread from bone to
 * bone. The sacrum would cover the half of it from above, so the bones are
 * cut across over it, and the rectum where it goes through.
 */
function pelvicFloor(ctx: Context, all: readonly Structure[]): Figure[] {
  const of = (
    key: string,
    name: string,
    system: string,
    ...terms: readonly string[]
  ) => partOf(key, name, system, structuresUnder(ctx, terms));
  const floor = ["coccygeus", "iliococcygeus", "pubococcygeus", "puborectalis"];
  const muscles = floor.map((kind) =>
    partOf(
      kind,
      capital(kind),
      "muscle",
      all.filter((s) => s.kind === kind),
    ),
  );
  const bones = [
    // The source's one mesh of it narrows to the tailbone's own shape.
    of("sacrum", "Sacrum, ending in the tailbone", "bone", "sacrum"),
    of("hip_bone", "Hip bones", "bone", "hip bone"),
  ];
  const arch = of(
    "tendinous_arch",
    "Tendinous arch, the floor's edge on the pelvis's wall",
    "tendon",
    "tendinous arch of levator ani",
  );
  const gut = of("rectum", "Rectum", "colon", "rectum");
  const through =
    "what passes through the gap in front of the rectum: the urethra, and in a woman the vagina";
  const mirror =
    "the left side's own muscles: in the model they are the right's, mirrored";
  const filed = { regions: ["pelvis"], systems: ["muscular"] };
  return [
    {
      name: "pelvic_floor_muscles",
      spec: {
        title: "The pelvic floor's muscles, from below",
        view: "bottom",
        width: 1200,
        // Framed on the pelvis: a box round the floor cuts it square.
        clip: { parts: ["hip_bone", "sacrum"], margin: 8 },
        parts: [
          ...muscles,
          of("external_anal_sphincter", LAY[RING]!, "muscle", RING),
          arch,
          ...gutEnd(ctx, gut),
          ...bones,
        ],
        lacks: [through, mirror, "the muscles and skin below the floor"],
        ...filed,
      },
    },
    {
      name: "pelvic_floor_muscles_top",
      spec: {
        title:
          "The pelvic floor's muscles, a sling across the bottom of the pelvis, from above, the bones over it cut away",
        view: "top",
        width: 1200,
        clip: { parts: floor, margin: 52 },
        cut: {
          parts: ["sacrum", "hip_bone", "rectum"],
          at: 0,
          plane: 828,
          planes: { rectum: 786 },
        },
        parts: [...muscles, arch, gut, ...bones],
        lacks: [
          through,
          mirror,
          "the bladder, and the womb or the prostate, which rest on it",
        ],
        ...filed,
      },
    },
  ];
}

/** The right's bones and the midline's right half, keyed as the skeleton keys them. */
function boneParts(bones: readonly Bone[]): PartSpec[] {
  const seen = new Set<string>();
  const out: PartSpec[] = [];
  // A bone drawn as its zones (the sternum) is its zones, as the
  // skeleton's figures draw it.
  for (const b of bones.flatMap((x) => x.zones ?? [x])) {
    if (b.side === "left" || b.tissue === "tooth" || b.els.length === 0) {
      continue;
    }
    const { key, name } = naming(b.kind);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({
      key,
      name,
      system: b.tissue === "cartilage" ? "cartilage" : "bone",
      elements: [...b.els],
      fma: [b.fma],
      ...(b.side === null ? { half: "right" as const } : {}),
    });
  }
  return out;
}

export const SYSTEM: System = {
  name: "muscles",
  title: "The muscles",
  regions: [],
  systems: ["muscular"],
  census(ctx) {
    return structuresUnder(ctx, ROOTS);
  },
  async figures(ctx, all) {
    // The right's, and the right halves of those across the middle, by
    // the meshes that aren't the left's: the spinalis's one on the right
    // reaches past the middle, and its one on the left doesn't.
    const ring = all.filter((s) => s.term === RING);
    const right = [
      ...all.filter((s) => s.term !== RING),
      ...ring.slice(0, 1).map((s) => ({
        ...s,
        side: null,
        lies: null,
        els: ring.flatMap((h) => h.els).sort(),
      })),
    ]
      .filter((s) => s.lies !== "left")
      .map((s) => ({
        ...s,
        els: s.els.filter(
          (el) => s.term === RING || lyingSide(ctx.data, el) !== "left",
        ),
      }));
    const bones = skeletonCensus(ctx.lists, ctx.data);
    const muscles = musclesOf(ctx, right);
    const wholes = muscles.filter(
      (m) => m.pieces.length > 1 || PIECE.test(m.pieces[0]!.kind),
    );
    const ids = await fmaByLabel(
      ctx.data,
      wholes.map((m) => `Right ${m.whole}`),
    );
    const partsOf = (
      ms: readonly Muscle[],
      keys: Readonly<Record<string, string>> = {},
    ): PartSpec[] =>
      ms.map((m) => {
        const merged = m.pieces.length > 1 || PIECE.test(m.pieces[0]!.kind);
        const id = ids.get(`Right ${m.whole}`);
        const unpaired = m.pieces.every((p) => p.lies === null);
        return partOf(
          keys[m.whole] ?? keyOf(m.whole),
          layName(m.whole),
          "muscle",
          m.pieces,
          {
            ...(merged && typeof id === "string" ? { fma: [id] } : {}),
            ...(unpaired ? { half: "right" as const } : {}),
          },
        );
      });
    const skeleton = boneParts(bones);
    const kindOf = new Map(
      bones
        .flatMap((b) => b.zones ?? [b])
        .filter((b) => b.tissue !== "tooth")
        .map((b) => [naming(b.kind).key, b.kind] as const),
    );
    const bandParts = (bands: readonly Band[]): PartSpec[] =>
      bands.map((b) =>
        partOf(b.key, b.name, "tendon", structuresUnder(ctx, [b.term])),
      );
    const figures: Figure[] = [];
    // The whole body's right half.
    const body = muscles.filter((m) => m.region !== "head");
    for (const [suffix, view, how] of [
      ["", "front", "from the front"],
      ["_back", "back", "from behind"],
      ["_side", "right", "from the right side"],
    ] as const) {
      const parts = partsOf(body, BODY_KEYS);
      figures.push({
        name: `muscles${suffix}`,
        spec: {
          title: `The body's muscles, its right side, ${how}`,
          view,
          height: 2000,
          midline: MIDLINE,
          clip: {
            parts: [...parts, ...skeleton].map((p) => p.key),
            margin: 10,
          },
          parts: [...parts, ...skeleton],
          regions: [
            "head",
            "neck",
            "thorax",
            "abdomen",
            "back",
            "pelvis",
            "upper limb",
            "lower limb",
          ],
        },
      });
    }
    for (const r of REGIONS) {
      const ms = muscles.filter((m) => r.draws.includes(m.region));
      if (ms.length === 0) {
        continue;
      }
      const parts = partsOf(ms);
      for (const [suffix, view, how] of r.views) {
        figures.push({
          name: `${r.name}${suffix}`,
          spec: {
            title: `${r.title}, ${how}`,
            view,
            width: r.width ?? 1000,
            midline: MIDLINE,
            clip: {
              parts: parts.map((p) => p.key),
              margin: 8,
              ...(r.clear === undefined ? {} : { clear: r.clear }),
            },
            parts: [
              ...parts,
              ...bandParts(r.bands ?? []),
              ...skeleton
                .filter((b) => r.on.some((re) => re.test(kindOf.get(b.key)!)))
                .map((b) =>
                  r.ends?.includes(b.key) === true
                    ? { ...b, offered: false as const }
                    : b,
                ),
            ],
            regions: r.filed,
            ...(r.lacks === undefined ? {} : { lacks: r.lacks }),
          },
        });
      }
    }
    return [...figures, ...pelvicFloor(ctx, all)];
  },
  leftOut: [
    [
      /(^|of )left |\(left\)$/,
      "the source's left muscles are its right's mirrors (each a right file with an M, mirrored about x = 0); the muscles are drawn from the right",
    ],
    [
      /rectus$|oblique$|levator palpebrae/,
      "the eye's muscles, drawn with the eye",
    ],
  ],
};
