/**
 * The skeleton's figures, generated from BodyParts3D's own trees
 * (notebooks/anatomy.md, 2026-12-14):
 *
 *     node packages/scene/scripts/skeleton.ts [--data <dir>] [--draw [figure…] | --check]
 *
 * writes anatomy/specs/<figure>.json for every figure of the skeleton.
 * With --draw it draws them as well (scripts/anatomy.ts), all or the
 * ones named, leaves out of each spec the parts that show nowhere in it,
 * and writes the figures and the index. --check looks every term up in
 * FMA (EBI's OLS, cached in --data), checks each left mesh lies on the
 * body's left and mirrors no right, and that every bone is drawn in
 * some figure.
 *
 * It reads BodyParts3D's lists in --data's bp3d-lists/: the is-a and
 * part-of element lists (each concept with every mesh it has) and the
 * is-a inclusion list (each concept's children), from
 * https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html.
 *
 * The bones are the source's, not a hand list: every leaf of the is-a
 * tree under "bone organ", and every part-of whole made of a bone's
 * zones (the sternum, whose manubrium, body and xiphoid process are
 * meshes of their own). Beside them, the skeleton's cartilage (the
 * intervertebral disks and costal cartilages) and the teeth. A figure's
 * bones are those of the part-of regions it names ("{side} forearm"),
 * with their neighbors where its frame takes them in.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FigureSpec, PartSpec, View } from "./anatomy.ts";
import { drawFigure, unseen, writeFigure } from "./anatomy.ts";

type Side = "right" | "left";

/** BodyParts3D's lists, as read from bp3d-lists/. */
export interface Lists {
  /** Each concept's name, by its FMA id. */
  readonly name: ReadonlyMap<string, string>;
  /** Each concept's FMA id, by its name. */
  readonly id: ReadonlyMap<string, string>;
  /** Each concept's is-a children, by FMA id. */
  readonly kids: ReadonlyMap<string, readonly string[]>;
  /** Each concept's part-of parents, by FMA id. */
  readonly wholes: ReadonlyMap<string, readonly string[]>;
  /** Each concept's meshes, by FMA id: is-a, then part-of. */
  readonly isa: ReadonlyMap<string, ReadonlySet<string>>;
  readonly partof: ReadonlyMap<string, ReadonlySet<string>>;
}

export function readLists(data: string): Lists {
  const rows = (file: string) =>
    fs
      .readFileSync(path.join(data, "bp3d-lists", file), "utf8")
      .trim()
      .split("\n")
      .slice(1)
      .map((l) => l.split("\t"));
  const name = new Map<string, string>();
  const id = new Map<string, string>();
  const named = (fma: string, n: string) => {
    name.set(fma, n);
    id.set(n, fma);
  };
  const elements = (file: string) => {
    const out = new Map<string, Set<string>>();
    for (const [fma, n, el] of rows(file) as [string, string, string][]) {
      named(fma, n);
      const set = out.get(fma) ?? new Set();
      set.add(el);
      out.set(fma, set);
    }
    return out;
  };
  const isa = elements("isa_element_parts.txt");
  const partof = elements("partof_element_parts.txt");
  const kids = new Map<string, string[]>();
  for (const [p, pn, c, cn] of rows("isa_inclusion_relation_list.txt") as [
    string,
    string,
    string,
    string,
  ][]) {
    named(p, pn);
    named(c, cn);
    kids.set(p, [...(kids.get(p) ?? []), c]);
  }
  const wholes = new Map<string, string[]>();
  for (const [p, pn, c, cn] of rows("partof_inclusion_relation_list.txt") as [
    string,
    string,
    string,
    string,
  ][]) {
    named(p, pn);
    named(c, cn);
    wholes.set(c, [...(wholes.get(c) ?? []), p]);
  }
  return { name, id, kids, wholes, isa, partof };
}

// ----- The census -------------------------------------------------------------------

/** One bone, cartilage or tooth the source names, with its meshes. */
export interface Bone {
  /** BodyParts3D's concept: its FMA id and its term. */
  readonly fma: string;
  readonly term: string;
  /** The body's side, for a paired one; null for one in the middle. */
  readonly side: Side | null;
  /** Its term without the side: "femur", "proximal phalanx of index finger". */
  readonly kind: string;
  readonly tissue: "bone" | "cartilage" | "tooth";
  /** Its meshes, by file id. */
  readonly els: readonly string[];
  /** How the trees name it, for the census. */
  readonly found: string;
  /**
   * A bone with no mesh of its own, drawn as its parts' meshes, each a
   * part of the figure: the sternum's manubrium, body and xiphoid
   * process, each pointed at in its own right.
   */
  readonly zones?: readonly Bone[];
}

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

/** A term's side, and the term without it. */
export function sided(term: string): { side: Side | null; kind: string } {
  const m = /\b(right|left) /.exec(term);
  return m === null
    ? { side: null, kind: term }
    : { side: m[1] as Side, kind: term.replace(m[0], "") };
}

/** Every leaf of the is-a tree beneath a concept, by FMA id. */
export function leaves(lists: Lists, root: string): string[] {
  const out: string[] = [];
  const stack = [root];
  const seen = new Set<string>();
  while (true) {
    const c = stack.pop();
    if (c === undefined) {
      break;
    }
    if (seen.has(c)) {
      continue;
    }
    seen.add(c);
    const kids = lists.kids.get(c) ?? [];
    if (kids.length === 0) {
      out.push(c);
    }
    stack.push(...kids);
  }
  return out;
}

function idOf(lists: Lists, term: string): string {
  const fma = lists.id.get(term);
  if (fma === undefined) {
    throw new Error(`BodyParts3D's lists name no "${term}"`);
  }
  return fma;
}

/** A mesh's box, from its header: BodyParts3D writes each file's bounds. */
export function bounds(data: string, el: string): [number[], number[]] {
  const file = path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99", `${el}.obj`);
  const fd = fs.openSync(file, "r");
  const head = Buffer.alloc(1024);
  fs.readSync(fd, head, 0, 1024, 0);
  fs.closeSync(fd);
  const m = /^# Bounds\(mm\): \(([^)]+)\)-\(([^)]+)\)/m.exec(head.toString());
  if (m === null) {
    throw new Error(`${el} has no bounds in its header`);
  }
  return [m[1]!.split(",").map(Number), m[2]!.split(",").map(Number)];
}

/** The vertebrae, top to bottom, by kind; a disk is named by the one above it. */
const SPINE = [
  "atlas",
  "axis",
  ...[3, 4, 5, 6, 7].map((n) => `${ORDINALS[n - 1]} cervical vertebra`),
  ...ORDINALS.map((o) => `${o} thoracic vertebra`),
  ...[1, 2, 3, 4, 5].map((n) => `${ORDINALS[n - 1]} lumbar vertebra`),
  "sacrum",
];

/** A disk's term, by the vertebra above it: "intervertebral disk of axis". */
function diskOf(vertebra: string): string {
  return `intervertebral disk of ${vertebra}`;
}

/**
 * FMA concepts the source has no mesh named for, each checked against
 * FMA itself (notebooks/anatomy.md): a disk the source names only by its
 * class, and the joints, drawn where their bones meet.
 */
const FMA_GIVEN: Readonly<Record<string, string>> = {
  "intervertebral disk of twelfth thoracic vertebra": "FMA13509",
  "right glenohumeral joint": "FMA25927",
  "left glenohumeral joint": "FMA25929",
  "right elbow joint": "FMA35294",
  "left elbow joint": "FMA35295",
  "right wrist joint": "FMA35298",
  "left wrist joint": "FMA35299",
  "right ankle joint": "FMA35196",
  "left ankle joint": "FMA35197",
  "right temporomandibular joint": "FMA54833",
  "left temporomandibular joint": "FMA54834",
};

/**
 * Every bone the source names, with its cartilage and teeth. A mesh the
 * lists name only by a class (one intervertebral disk) is named by where
 * it lies, between the two vertebrae whose disk the lists lack.
 */
export function census(lists: Lists, data: string): Bone[] {
  const out: Bone[] = [];
  const add = (fma: string, tissue: Bone["tissue"], found: string) => {
    const term = lists.name.get(fma)!;
    const els = [...(lists.isa.get(fma) ?? lists.partof.get(fma) ?? [])];
    out.push({ fma, term, ...sided(term), tissue, els, found });
  };
  for (const c of leaves(lists, idOf(lists, "bone organ"))) {
    add(c, "bone", "is-a, under bone organ");
  }
  // A bone with no mesh of its own, whose zones have them: the sternum.
  const bones = new Set(out.map((b) => b.fma));
  for (const z of leaves(lists, idOf(lists, "zone of bone organ"))) {
    for (const whole of lists.wholes.get(z) ?? []) {
      if (!bones.has(whole)) {
        bones.add(whole);
        add(whole, "bone", `part-of, the whole of ${lists.name.get(z)}`);
        const zones = [...lists.wholes]
          .filter(([, of]) => of.includes(whole))
          .map(([c]) => c)
          .filter((c) => lists.isa.has(c))
          .sort((a, b) => lists.name.get(a)!.localeCompare(lists.name.get(b)!))
          .map((c): Bone => {
            const term = lists.name.get(c)!;
            const els = [...lists.isa.get(c)!];
            return {
              fma: c,
              term,
              ...sided(term),
              tissue: "bone",
              els,
              found: `part-of, a part of ${lists.name.get(whole)}`,
            };
          });
        out[out.length - 1] = { ...out[out.length - 1]!, zones };
      }
    }
  }
  for (const cls of ["intervertebral disk", "costal cartilage"]) {
    for (const c of leaves(lists, idOf(lists, cls))) {
      add(c, "cartilage", `is-a, under ${cls}`);
    }
  }
  // The disk the lists know only as "intervertebral disk".
  const named = new Set(out.flatMap((b) => b.els));
  const loose = [
    ...(lists.isa.get(idOf(lists, "intervertebral disk")) ?? []),
  ].filter((el) => !named.has(el));
  const center = (els: readonly string[]) => {
    const boxes = els.map((el) => bounds(data, el));
    const lo = Math.min(...boxes.map((b) => b[0][2]!));
    const hi = Math.max(...boxes.map((b) => b[1][2]!));
    return (lo + hi) / 2;
  };
  for (const el of loose) {
    const z = center([el]);
    const gap = SPINE.slice(1, -1).find((v, i) => {
      const above = out.find((b) => b.term === v)!;
      const below = out.find((b) => b.term === SPINE[i + 2])!;
      return (
        !out.some((b) => b.term === diskOf(v)) &&
        center(above.els) > z &&
        z > center(below.els)
      );
    });
    if (gap === undefined) {
      throw new Error(`the intervertebral disk ${el} lies in no gap`);
    }
    const term = diskOf(gap);
    const fma = FMA_GIVEN[term];
    if (fma === undefined) {
      throw new Error(`no FMA concept is given for "${term}"`);
    }
    out.push({
      fma,
      term,
      side: null,
      kind: term,
      tissue: "cartilage",
      els: [el],
      found: `by where it lies: the lists name ${el} only "intervertebral disk"`,
    });
  }
  for (const c of leaves(lists, idOf(lists, "tooth"))) {
    add(c, "tooth", "is-a, under tooth");
  }
  return out;
}

// ----- Keys and names ----------------------------------------------------------------

/** Lay names, by kind: what a patient calls a bone, then its own name. */
const LAY: Readonly<Record<string, string>> = {
  femur: "Thigh bone (femur)",
  patella: "Kneecap (patella)",
  tibia: "Shin bone (tibia)",
  fibula: "Fibula",
  "hip bone": "Hip bone (one half of the pelvis)",
  sacrum: "Sacrum",
  humerus: "Upper arm bone (humerus)",
  radius: "Radius (forearm bone, thumb side)",
  ulna: "Ulna (forearm bone, little-finger side)",
  clavicle: "Collarbone (clavicle)",
  scapula: "Shoulder blade (scapula)",
  manubrium: "Top of the breastbone (manubrium)",
  "body of sternum": "Main part of the breastbone (body of the sternum)",
  "xiphoid process": "Tip of the breastbone (xiphoid process)",
  "frontal bone": "Forehead bone (frontal bone)",
  "parietal bone": "Parietal bone (side and top of the skull)",
  "occipital bone": "Back of the skull (occipital bone)",
  "temporal bone": "Temporal bone (around the ear)",
  "sphenoid bone": "Sphenoid bone",
  ethmoid: "Ethmoid bone",
  mandible: "Lower jaw (mandible)",
  maxilla: "Upper jaw (maxilla)",
  "zygomatic bone": "Cheekbone (zygomatic bone)",
  "nasal bone": "Nasal bone",
  "lacrimal bone": "Lacrimal bone",
  "palatine bone": "Palatine bone",
  vomer: "Vomer",
  "inferior nasal concha": "Inferior nasal concha",
  "hyoid bone": "Hyoid bone",
  scaphoid: "Scaphoid",
  lunate: "Lunate",
  triquetral: "Triquetrum (triquetral bone)",
  pisiform: "Pisiform",
  trapezium: "Trapezium",
  trapezoid: "Trapezoid",
  capitate: "Capitate",
  hamate: "Hamate",
  // Not "ankle bone", which a patient may take for the bumps either
  // side of the ankle, the ends of the tibia and fibula.
  talus: "Talus (the foot's top bone, in the ankle joint)",
  calcaneus: "Heel bone (calcaneus)",
  "navicular bone of foot": "Navicular",
  "cuboid bone": "Cuboid",
  "medial cuneiform bone": "Medial cuneiform",
  "intermediate cuneiform bone": "Intermediate cuneiform",
  "lateral cuneiform bone": "Lateral cuneiform",
  "sesamoid bone of foot": "Sesamoid bones of the big toe",
};

const FINGERS = [
  "thumb",
  "index finger",
  "middle finger",
  "ring finger",
  "little finger",
];
const TOES = ["big toe", "second toe", "third toe", "fourth toe", "little toe"];
const REGIONS: Readonly<Record<string, string>> = {
  cervical: "C",
  thoracic: "T",
  lumbar: "L",
};

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const snake = (s: string) => s.replace(/[^a-z0-9]+/g, "_");

/** A vertebra's short name, as clinicians say it: "C2", "T12", "S1" for the sacrum. */
function short(vertebra: string): string {
  if (vertebra === "atlas") return "C1";
  if (vertebra === "axis") return "C2";
  if (vertebra === "sacrum") return "S1";
  const m = /^(\w+) (cervical|thoracic|lumbar) vertebra$/.exec(vertebra);
  if (m === null) {
    throw new Error(`"${vertebra}" is not a vertebra`);
  }
  return `${REGIONS[m[2]!]}${ORDINALS.indexOf(m[1]!) + 1}`;
}

/**
 * A kind's key and lay name. A key is its FMA term in snake case
 * ("hip_bone", "proximal_phalanx_of_index_finger"), but a numbered series
 * is keyed as clinicians number it: vertebrae c1 to l5, disks by the
 * vertebrae either side ("disk_l4_l5"), ribs and their cartilages,
 * metacarpals and metatarsals by number.
 */
export function naming(kind: string): { key: string; name: string } {
  let m = /^(\w+) (cervical|thoracic|lumbar) vertebra$/.exec(kind);
  if (m !== null || kind === "atlas" || kind === "axis") {
    const s = short(kind);
    const name =
      kind === "atlas"
        ? "Atlas, the first cervical vertebra (C1)"
        : kind === "axis"
          ? "Axis, the second cervical vertebra (C2)"
          : `${capital(kind)} (${s})`;
    return { key: s.toLowerCase(), name };
  }
  m = /^intervertebral disk of (.+)$/.exec(kind);
  if (m !== null) {
    const above = m[1]!;
    const below = SPINE[SPINE.indexOf(above) + 1];
    if (below === undefined) {
      throw new Error(`"${kind}": no vertebra lies below ${above}`);
    }
    const [a, b] = [short(above), short(below)];
    return {
      key: `disk_${a}_${b}`.toLowerCase(),
      name: `Disk between ${a} and ${b}`,
    };
  }
  m = /^(\w+) rib$/.exec(kind);
  if (m !== null) {
    return { key: `rib_${ORDINALS.indexOf(m[1]!) + 1}`, name: capital(kind) };
  }
  m = /^(\w+) costal cartilage$/.exec(kind);
  if (m !== null) {
    return {
      key: `costal_cartilage_${ORDINALS.indexOf(m[1]!) + 1}`,
      name: `Cartilage of the ${m[1]} rib`,
    };
  }
  m = /^(\w+) (metacarpal|metatarsal) bone$/.exec(kind);
  if (m !== null) {
    const n = ORDINALS.indexOf(m[1]!);
    const hand = m[2] === "metacarpal";
    const digit = (hand ? FINGERS : TOES)[n]!;
    return {
      key: `${m[2]}_${n + 1}`,
      name: `${capital(digit)}'s ${hand ? "hand" : "foot"} bone (${m[1]} ${m[2]})`,
    };
  }
  m = /^(proximal|middle|distal) phalanx of (.+)$/.exec(kind);
  if (m !== null) {
    // By where it sits: "base bone of the thumb" would read as the
    // thumb's base, its joint at the wrist.
    const toe = m[2]!.endsWith("toe");
    const which = {
      proximal: `bone nearest the ${toe ? "foot" : "hand"}`,
      middle: "middle bone",
      distal: "tip bone",
    }[m[1] as "proximal"];
    return {
      key: snake(kind),
      name: `${capital(m[2]!)}'s ${which} (${m[1]} phalanx)`,
    };
  }
  const name = LAY[kind];
  if (name === undefined) {
    throw new Error(`no lay name for "${kind}"`);
  }
  return { key: snake(kind), name };
}

// ----- The figures -------------------------------------------------------------------

/** A joint drawn where its bones meet (scripts/anatomy.ts's meet). */
interface Joint {
  readonly name: string;
  /** Its FMA term, "{side}" for the side's. */
  readonly term: string;
  /** Its bones, by kind. */
  readonly bones: readonly string[];
  readonly pairs?: readonly (readonly [string, string])[];
  readonly within: number;
}

/** A figure of the skeleton, before its bones are found. */
export interface FigureDef {
  readonly name: string;
  readonly title: string;
  readonly view: View;
  /** Drawn for each side: that side's bones and the middle's. */
  readonly sides?: true;
  /**
   * The part-of regions whose bones it shows ("{side} forearm"), or
   * kinds ("humerus"); "*" for every bone.
   */
  readonly regions: readonly string[];
  /** Regions or kinds whose bones it shows where its frame takes them in. */
  readonly context?: readonly string[];
  /** What frames it: its regions' bones, unless these regions or kinds. */
  readonly frame?: readonly string[];
  /** Framed round its joint, where its bones meet. */
  readonly frameJoint?: true;
  readonly margin: number;
  readonly width?: number;
  readonly height?: number;
  /** The disks and costal cartilages beside its bones. */
  readonly cartilage?: true;
  /** The teeth, upper and lower, or the upper only. */
  readonly teeth?: true | "upper";
  /** Kinds left out: the skull's base is drawn without the lower jaw. */
  readonly omit?: readonly string[];
  readonly joint?: Joint;
}

const LIMB_UP = "{side} upper limb";
const LIMB_DOWN = "{side} lower limb";

/** Every figure of the skeleton, by region. */
export const FIGURES: readonly FigureDef[] = [
  // The whole skeleton.
  ...(
    [
      ["", "front", "from the front", { width: 1000 }],
      ["_side", "left", "from the left side", { height: 2600 }],
      ["_back", "back", "from behind", { width: 1000 }],
    ] as const
  ).map(([suffix, view, how, size]): FigureDef => ({
    name: `skeleton${suffix}`,
    title: `The skeleton, ${how}`,
    view,
    regions: ["*"],
    margin: 10,
    cartilage: true,
    teeth: true,
    ...size,
  })),
  // The skull.
  ...(
    [
      ["", "front", "from the front"],
      ["_side", "left", "from the left side"],
      ["_top", "top", "from above"],
      ["_base", "bottom", "from below, without the lower jaw"],
    ] as const
  ).map(([suffix, view, how]): FigureDef => ({
    name: `skull${suffix}`,
    title: `The skull, ${how}`,
    view,
    regions: ["skull"],
    margin: 6,
    width: 1000,
    // The base is drawn as anatomy plates draw it, the jaw taken away.
    ...(view === "bottom"
      ? { teeth: "upper", omit: ["mandible", "hyoid bone"] }
      : { teeth: true }),
  })),
  {
    name: "jaw",
    title: "The jaw and its joint (TMJ), from the outer side",
    view: "lateral",
    sides: true,
    // The whole skull, as a crop round the joint cuts the cranium square.
    regions: ["skull"],
    margin: 8,
    teeth: true,
    width: 1000,
    joint: {
      name: "Jaw joint (temporomandibular joint)",
      term: "{side} temporomandibular joint",
      bones: ["mandible", "temporal bone"],
      within: 3,
    },
  },
  // The spine, whole and by part.
  ...(
    [
      ["", "front", "from the front"],
      ["_side", "left", "from the left side"],
      ["_back", "back", "from behind"],
    ] as const
  ).map(([suffix, view, how]): FigureDef => ({
    name: `spine${suffix}`,
    title: `The spine, ${how}`,
    view,
    regions: ["vertebral column"],
    margin: 8,
    cartilage: true,
    height: 2000,
  })),
  ...(
    [
      ["cervical", "C1 to C7", ["first thoracic vertebra"]],
      [
        "thoracic",
        "T1 to T12",
        ["seventh cervical vertebra", "first lumbar vertebra"],
      ],
      ["lumbar", "L1 to L5", ["twelfth thoracic vertebra", "sacrum"]],
    ] as const
  ).flatMap(([part, range, next]) =>
    (
      [
        ["", "front", "from the front"],
        ["_side", "left", "from the left side"],
      ] as const
    ).map(([suffix, view, how]): FigureDef => ({
      name: `${part}_spine${suffix}`,
      title: `The ${part} spine (${range}), ${how}`,
      view,
      regions: [`${part} vertebral column`],
      context: next,
      margin: 8,
      cartilage: true,
      height: 1400,
    })),
  ),
  // A vertebra of each kind, from above with the disk on it, and from
  // the side with the one above and the disk between.
  ...(
    [
      ["cervical", "fifth cervical vertebra", "fourth cervical vertebra"],
      ["thoracic", "seventh thoracic vertebra", "sixth thoracic vertebra"],
      ["lumbar", "fifth lumbar vertebra", "fourth lumbar vertebra"],
    ] as const
  ).flatMap(([part, lower, upper]): FigureDef[] => {
    const [lo, up] = [short(lower), short(upper)];
    return [
      {
        name: `${part}_vertebra`,
        title: `A ${part} vertebra (${lo}) and the disk on it, from above`,
        view: "top",
        regions: [lower, diskOf(upper)],
        frame: [lower],
        margin: 6,
        width: 1000,
      },
      {
        name: `${part}_vertebra_side`,
        title: `Two ${part} vertebrae (${up} and ${lo}) and the disk between, from the left side`,
        view: "left",
        regions: [upper, diskOf(upper), lower],
        margin: 6,
        width: 1000,
      },
    ];
  }),
  ...(
    [
      ["", "top", "from above"],
      ["_side", "left", "from the left side"],
    ] as const
  ).map(([suffix, view, how]): FigureDef => ({
    name: `atlas_axis${suffix}`,
    title: `The top two vertebrae, atlas (C1) and axis (C2), ${how}`,
    view,
    regions: ["atlas", "axis"],
    margin: 6,
    width: 1000,
  })),
  // The chest.
  ...(
    [
      ["", "front", "from the front"],
      ["_side", "left", "from the left side"],
      ["_back", "back", "from behind"],
    ] as const
  ).map(([suffix, view, how]): FigureDef => ({
    name: `thorax${suffix}`,
    title: `The chest's bones (rib cage), ${how}`,
    view,
    regions: ["rib cage", "thoracic vertebral column"],
    margin: 8,
    cartilage: true,
    width: 1000,
  })),
  // The pelvis.
  ...(
    [
      ["", "front", "from the front"],
      ["_side", "left", "from the left side"],
      ["_top", "top", "from above"],
    ] as const
  ).map(([suffix, view, how]): FigureDef => ({
    name: `pelvis${suffix}`,
    title: `The pelvis, ${how}`,
    view,
    regions: ["bony pelvis"],
    margin: 8,
    width: 1000,
  })),
  // The arm, by region.
  ...(
    [
      ["", "front", "from the front"],
      ["_side", "lateral", "from the outer side"],
    ] as const
  ).flatMap(([suffix, view, how]): FigureDef[] => [
    {
      name: `upper_limb${suffix}`,
      title: `The arm's bones, shoulder to fingertips, ${how}`,
      view,
      sides: true,
      regions: [LIMB_UP],
      margin: 8,
      height: 2000,
    },
    {
      name: `shoulder${suffix}`,
      title: `The shoulder's bones, ${how}`,
      view,
      sides: true,
      regions: ["{side} pectoral girdle"],
      context: [LIMB_UP],
      margin: 15,
      width: 1000,
      joint: {
        name: "Shoulder joint",
        term: "{side} glenohumeral joint",
        bones: ["scapula", "humerus"],
        within: 6,
      },
    },
    {
      name: `upper_arm${suffix}`,
      title: `The upper arm's bone (humerus), ${how}`,
      view,
      sides: true,
      regions: ["humerus"],
      context: [LIMB_UP],
      margin: 15,
      height: 1600,
    },
    {
      name: `elbow${suffix}`,
      title: `The elbow's bones, ${how}`,
      view,
      sides: true,
      regions: ["humerus", "radius", "ulna"],
      context: [LIMB_UP],
      frameJoint: true,
      margin: 30,
      width: 1000,
      joint: {
        name: "Elbow joint",
        term: "{side} elbow joint",
        bones: ["humerus", "radius", "ulna"],
        // The radius meets the ulna at the wrist too.
        pairs: [
          ["humerus", "radius"],
          ["humerus", "ulna"],
        ],
        within: 6,
      },
    },
    {
      name: `forearm${suffix}`,
      title: `The forearm's bones, ${how}`,
      view,
      sides: true,
      regions: ["{side} forearm"],
      context: [LIMB_UP],
      margin: 15,
      height: 1600,
    },
    {
      name: `wrist${suffix}`,
      title: `The wrist's bones, ${how}`,
      view,
      sides: true,
      regions: ["{side} wrist"],
      context: [LIMB_UP],
      margin: 12,
      width: 1000,
      joint: {
        name: "Wrist joint",
        term: "{side} wrist joint",
        bones: ["radius", "scaphoid", "lunate"],
        pairs: [
          ["radius", "scaphoid"],
          ["radius", "lunate"],
        ],
        within: 6,
      },
    },
    {
      name: `hand${suffix}`,
      title: `The wrist's and hand's bones, ${how}`,
      view,
      sides: true,
      regions: ["{side} wrist", "{side} hand"],
      context: [LIMB_UP],
      margin: 10,
      width: 1000,
    },
  ]),
  // The shoulder blade is read from behind.
  {
    name: "shoulder_back",
    title: "The shoulder's bones, from behind",
    view: "back",
    sides: true,
    regions: ["{side} pectoral girdle"],
    context: [LIMB_UP],
    margin: 15,
    width: 1000,
    joint: {
      name: "Shoulder joint",
      term: "{side} glenohumeral joint",
      bones: ["scapula", "humerus"],
      within: 6,
    },
  },
  // The leg, by region.
  ...(
    [
      ["", "front", "from the front"],
      ["_side", "lateral", "from the outer side"],
    ] as const
  ).flatMap(([suffix, view, how]): FigureDef[] => [
    {
      name: `lower_limb${suffix}`,
      title: `The leg's bones, hip to toes, ${how}`,
      view,
      sides: true,
      regions: [LIMB_DOWN, "sesamoid bone of foot"],
      margin: 8,
      height: 2400,
    },
    {
      name: `thigh${suffix}`,
      title: `The thigh's bone (femur), ${how}`,
      view,
      sides: true,
      regions: ["femur"],
      context: [LIMB_DOWN],
      margin: 15,
      height: 1600,
    },
    {
      name: `lower_leg${suffix}`,
      title: `The lower leg's bones, ${how}`,
      view,
      sides: true,
      regions: ["{side} leg"],
      context: [LIMB_DOWN],
      margin: 15,
      height: 1600,
    },
    {
      name: `ankle${suffix}`,
      title: `The ankle's bones, ${how}`,
      view,
      sides: true,
      regions: ["tibia", "fibula", "talus"],
      // From the front, the forefoot runs at the viewer and hides the
      // joint's lower half: the ankle is read there as its mortise.
      context: view === "front" ? ["calcaneus"] : [LIMB_DOWN],
      frameJoint: true,
      margin: 35,
      width: 1000,
      joint: {
        name: "Ankle joint",
        term: "{side} ankle joint",
        bones: ["tibia", "fibula", "talus"],
        pairs: [
          ["tibia", "talus"],
          ["fibula", "talus"],
        ],
        within: 5,
      },
    },
  ]),
  ...(
    [
      ["", "top", "from above", false],
      ["_side", "lateral", "from the outer side", true],
      ["_inner", "medial", "from the inner side", true],
    ] as const
  ).map(([suffix, view, how, leg]): FigureDef => ({
    name: `foot${suffix}`,
    title: `The foot's bones, ${how}`,
    view,
    sides: true,
    regions: ["{side} foot", "sesamoid bone of foot"],
    // From above, the leg's bones stand over the talus and hide it.
    ...(leg ? { context: [LIMB_DOWN] } : {}),
    margin: 10,
    width: 1000,
  })),
];

/** The bones a region or kind names, for one side or both. */
function bonesOf(
  lists: Lists,
  bones: readonly Bone[],
  what: string,
  side: Side | null,
): Bone[] {
  const term = side === null ? what : what.replaceAll("{side}", side);
  if (term === "*") {
    return bones.filter((b) => b.tissue === "bone");
  }
  const fma = lists.id.get(term);
  const region = fma === undefined ? undefined : lists.partof.get(fma);
  const byKind = bones.filter(
    (b) =>
      (b.kind === term || b.term === term) &&
      (side === null || b.side === null || b.side === side),
  );
  if (byKind.length > 0) {
    return byKind;
  }
  if (region === undefined) {
    throw new Error(`no region or bone is "${term}"`);
  }
  return bones.filter(
    (b) => b.tissue === "bone" && b.els.every((el) => region.has(el)),
  );
}

/** A spec's part for a bone: keyed by its kind, or by side too where both sides show. */
function partOf(bone: Bone, both: boolean): PartSpec {
  const { key, name } = naming(bone.kind);
  const side = both && bone.side !== null ? bone.side : null;
  const concept =
    bone.side === null || both
      ? bone.term
      : bone.term.replace(bone.side, "{side}");
  return {
    key: side === null ? key : `${side}_${key}`,
    name:
      side === null
        ? name
        : `${capital(side)} ${name[0]!.toLowerCase()}${name.slice(1)}`,
    system: bone.tissue,
    ...(lookedUp(bone)
      ? { elements: bone.els, fma: [bone.fma] }
      : { concepts: [concept] }),
  };
}

/** A bone found by where it lies has no term the lists know, so its meshes are named. */
function lookedUp(bone: Bone): boolean {
  return bone.found.startsWith("by where");
}

/** A figure's spec: its bones, cartilage, teeth and joint, from the trees. */
/**
 * A spec made again keeps what the generator does not know of a figure
 * from the one already there: the regions and systems it is filed under
 * for search, and who checked it, when and how.
 */
function withFacts(spec: FigureSpec, file: string): FigureSpec {
  if (!fs.existsSync(file)) {
    return spec;
  }
  const had = JSON.parse(fs.readFileSync(file, "utf8")) as FigureSpec;
  return {
    ...spec,
    ...(had.regions === undefined ? {} : { regions: had.regions }),
    ...(had.systems === undefined ? {} : { systems: had.systems }),
    ...(had.checked === undefined ? {} : { checked: had.checked }),
  };
}

export function specOf(
  def: FigureDef,
  lists: Lists,
  bones: readonly Bone[],
): FigureSpec {
  // A figure for each side is found from the right's bones, and draws
  // the left's from "{side}".
  const side: Side | null = def.sides === true ? "right" : null;
  const keep = (b: Bone) =>
    (side === null || b.side === null || b.side === side) &&
    !(def.omit ?? []).includes(b.kind);
  const own = def.regions
    .flatMap((r) => bonesOf(lists, bones, r, side))
    .filter(keep);
  const near = (def.context ?? [])
    .flatMap((r) => bonesOf(lists, bones, r, side))
    .filter(keep);
  const chosen: Bone[] = [];
  for (const b of [...own, ...near]) {
    if (!chosen.includes(b)) {
      chosen.push(b);
    }
  }
  if (def.cartilage === true) {
    const terms = new Set(chosen.map((b) => b.term));
    for (const c of bones.filter((b) => b.tissue === "cartilage")) {
      const disk = /^intervertebral disk of (.+)$/.exec(c.term);
      const rib = /^(\w+) costal cartilage$/.exec(c.kind);
      const above = disk?.[1];
      const below =
        above === undefined ? undefined : SPINE[SPINE.indexOf(above) + 1];
      const beside =
        disk !== null
          ? terms.has(above!) || terms.has(below!)
          : rib !== null &&
            terms.has(
              c.side === null ? `${rib[1]} rib` : `${c.side} ${rib[1]} rib`,
            );
      if (beside && keep(c)) {
        chosen.push(c);
      }
    }
  }
  const both = side === null;
  const parts: PartSpec[] = chosen.flatMap((b) =>
    (b.zones ?? [b]).map((z) => partOf(z, both)),
  );
  if (def.teeth !== undefined) {
    for (const jaw of def.teeth === "upper" ? ["upper"] : ["upper", "lower"]) {
      const teeth = bones.filter(
        (b) => b.tissue === "tooth" && b.kind.startsWith(`${jaw} `),
      );
      if (teeth.length === 0) {
        continue;
      }
      parts.push({
        key: `${jaw}_teeth`,
        name: `${capital(jaw)} teeth`,
        system: "tooth",
        concepts: teeth.map((t) => t.term),
      });
    }
  }
  const joint = def.joint;
  if (joint !== undefined) {
    const keyOf = (kind: string) => {
      const p = parts.find((q) => q.key === naming(kind).key);
      if (p === undefined) {
        throw new Error(
          `${def.name}: its joint's ${kind} is not among its bones`,
        );
      }
      return p.key;
    };
    const fma = (s: Side) => {
      const f = FMA_GIVEN[joint.term.replace("{side}", s)];
      if (f === undefined) {
        throw new Error(
          `${def.name}: no FMA concept is given for ${joint.term}`,
        );
      }
      return [f];
    };
    parts.push({
      key: "joint",
      name: joint.name,
      system: "cartilage",
      fma: { right: fma("right"), left: fma("left") },
      meet: {
        parts: joint.bones.map(keyOf),
        within: joint.within,
        ...(joint.pairs === undefined
          ? {}
          : {
              pairs: joint.pairs.map(
                ([a, b]) => [keyOf(a), keyOf(b)] as [string, string],
              ),
            }),
      },
    });
  }
  // The frame: its own bones' meshes, or the ones it names, or its joint.
  const framing =
    def.frame === undefined
      ? own
      : def.frame.flatMap((r) => bonesOf(lists, bones, r, side)).filter(keep);
  const clip =
    def.frameJoint === true
      ? { parts: ["joint"], margin: def.margin }
      : {
          concepts: framing.map((b) =>
            lookedUp(b)
              ? b.term
              : b.side === null || both
                ? b.term
                : b.term.replace(b.side, "{side}"),
          ),
          margin: def.margin,
        };
  return {
    title: def.title,
    view: def.view,
    ...(def.sides === true ? { sides: true } : {}),
    ...(def.width === undefined ? {} : { width: def.width }),
    ...(def.height === undefined ? {} : { height: def.height }),
    clip,
    parts,
  };
}

const ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "anatomy",
);

// ----- Checks ------------------------------------------------------------------------

/**
 * Each concept's label in FMA itself, by id, from the EBI's Ontology
 * Lookup Service, kept in --data's fma-labels.json so a check asks once.
 */
export async function fmaLabels(
  data: string,
  ids: readonly string[],
): Promise<Map<string, string | null>> {
  const file = path.join(data, "fma-labels.json");
  const kept = new Map<string, string | null>(
    fs.existsSync(file)
      ? Object.entries(
          JSON.parse(fs.readFileSync(file, "utf8")) as Record<
            string,
            string | null
          >,
        )
      : [],
  );
  for (const id of ids) {
    if (kept.has(id)) {
      continue;
    }
    const iri = `http://purl.org/sig/ont/fma/${id.toLowerCase()}`;
    const res = await fetch(
      `https://www.ebi.ac.uk/ols4/api/ontologies/fma/terms?iri=${encodeURIComponent(iri)}`,
    );
    const body = res.ok
      ? ((await res.json()) as { _embedded?: { terms?: { label: string }[] } })
      : {};
    kept.set(id, body._embedded?.terms?.[0]?.label ?? null);
  }
  fs.writeFileSync(
    file,
    `${JSON.stringify(Object.fromEntries(kept), null, 2)}\n`,
  );
  return kept;
}

/**
 * Every concept the skeleton's parts name, checked against FMA: the
 * source's term for each id is FMA's label for it, letter case aside.
 * Returns the ones that differ, in words.
 */
export async function checkNames(
  data: string,
  bones: readonly Bone[],
): Promise<string[]> {
  const terms = new Map<string, string>();
  for (const b of bones) {
    terms.set(b.fma, b.term);
    for (const z of b.zones ?? []) {
      terms.set(z.fma, z.term);
    }
  }
  for (const [term, fma] of Object.entries(FMA_GIVEN)) {
    terms.set(fma, term);
  }
  return checkTerms(data, terms);
}

/**
 * Concepts checked against FMA, by id with the term given for each:
 * the term is FMA's label for the id, letter case aside. Returns the
 * ones that differ, in words.
 */
export async function checkTerms(
  data: string,
  terms: ReadonlyMap<string, string>,
): Promise<string[]> {
  const labels = await fmaLabels(data, [...terms.keys()]);
  const out: string[] = [];
  for (const [fma, term] of terms) {
    const label = labels.get(fma);
    if (label === null || label === undefined) {
      out.push(`${fma} ("${term}") is not in FMA`);
    } else if (
      label.toLowerCase() !== term.toLowerCase() &&
      !relabeled(label, term)
    ) {
      out.push(`${fma} is "${label}" in FMA, "${term}" in BodyParts3D`);
    }
  }
  return out;
}

/**
 * A label FMA has reworded since BodyParts3D took it: its permanent
 * teeth dropped "secondary" and reordered their words ("Right second
 * lower molar tooth", once "right lower second secondary molar tooth"),
 * the concept and its id the same.
 */
function relabeled(label: string, term: string): boolean {
  const words = (s: string) =>
    s
      .toLowerCase()
      .split(" ")
      .filter((w) => w !== "secondary")
      .sort()
      .join(" ");
  return term.endsWith(" tooth") && words(label) === words(term);
}

/** A mesh's vertices, from its OBJ file. */
export function vertices(data: string, el: string): number[][] {
  return fs
    .readFileSync(
      path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99", `${el}.obj`),
      "utf8",
    )
    .split("\n")
    .filter((l) => l.startsWith("v "))
    .map((l) => l.trim().split(/\s+/).slice(1).map(Number));
}

/**
 * Every paired bone's laterality, from its meshes: a left bone lies on
 * the body's left (BodyParts3D's +x) and a right one on its right, and
 * neither is the other mirrored (the share of the left's vertices that
 * are a right vertex with x negated, to a hundredth of a millimeter).
 */
export function checkSides(
  data: string,
  bones: readonly Bone[],
): { kind: string; right: number; left: number; mirrored: number }[] {
  const out = [];
  const paired = bones.filter((b) => b.side === "right");
  for (const r of paired) {
    const l = bones.find((b) => b.side === "left" && b.kind === r.kind);
    if (l === undefined) {
      throw new Error(`the right ${r.kind} has no left`);
    }
    const rv = r.els.flatMap((el) => vertices(data, el));
    const lv = l.els.flatMap((el) => vertices(data, el));
    const mean = (vs: number[][]) =>
      vs.reduce((a, v) => a + v[0]!, 0) / vs.length;
    const key = (v: number[]) => v.map((c) => Math.round(c * 100)).join(",");
    const mirror = new Set(rv.map((v) => key([-v[0]!, v[1]!, v[2]!])));
    out.push({
      kind: r.kind,
      right: mean(rv),
      left: mean(lv),
      mirrored: lv.filter((v) => mirror.has(key(v))).length / lv.length,
    });
  }
  return out;
}

/** The figures each FMA concept is drawn in, from the figures on disk. */
export function drawnIn(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const dir = path.join(ROOT, "figures");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const fig = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as {
      parts: { fma: string[] }[];
      left?: { parts: { fma: string[] }[] };
    };
    for (const p of [...fig.parts, ...(fig.left?.parts ?? [])]) {
      for (const id of p.fma) {
        const list = out.get(id) ?? [];
        if (!list.includes(f)) {
          list.push(f.replace(/\.json$/, ""));
        }
        out.set(id, list);
      }
    }
  }
  return out;
}

// ----- The command -------------------------------------------------------------------

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--data");
  const data =
    at >= 0
      ? args[at + 1]!
      : path.join(os.homedir(), ".vizmode", "data", "anatomy");
  const drawing = args.indexOf("--draw");
  const only =
    drawing < 0
      ? []
      : args.slice(drawing + 1).filter((a) => !a.startsWith("--"));
  const lists = readLists(data);
  const bones = census(lists, data);
  const count = (t: Bone["tissue"]) =>
    bones.filter((b) => b.tissue === t).length;
  console.log(
    `census: ${count("bone")} bones, ${count("cartilage")} cartilages, ${count("tooth")} teeth`,
  );
  if (args.includes("--check")) {
    const names = await checkNames(data, bones);
    console.log(
      names.length === 0
        ? "names: every concept's term is its FMA label"
        : `names that differ from FMA:\n  ${names.join("\n  ")}`,
    );
    const sides = checkSides(data, bones);
    const wrong = sides.filter((s) => !(s.right < 0 && s.left > 0));
    const most = Math.max(...sides.map((s) => s.mirrored));
    console.log(
      `sides: ${sides.length} pairs; ${wrong.length === 0 ? "every left on the body's left" : `on the wrong side: ${wrong.map((s) => s.kind).join(", ")}`}; at most ${(most * 100).toFixed(1)}% of a left's vertices mirror its right's`,
    );
    for (const s of sides.filter((x) => x.mirrored > 0.05)) {
      console.log(`  ${s.kind}: ${(s.mirrored * 100).toFixed(1)}% mirrored`);
    }
    const drawn = drawnIn();
    const nowhere = bones
      .flatMap((b) => b.zones ?? [b])
      .filter((b) => (drawn.get(b.fma) ?? []).length === 0);
    console.log(
      nowhere.length === 0
        ? `drawn: all ${count("bone")} bones (the sternum as its parts), every cartilage and tooth, each in a figure`
        : `drawn nowhere: ${nowhere.map((b) => b.term).join(", ")}`,
    );
    process.exit(
      names.length === 0 && wrong.length === 0 && nowhere.length === 0 ? 0 : 1,
    );
  }
  for (const def of FIGURES) {
    if (only.length > 0 && !only.includes(def.name)) {
      continue;
    }
    const file = path.join(ROOT, "specs", `${def.name}.json`);
    let spec = withFacts(specOf(def, lists, bones), file);
    if (drawing >= 0) {
      const figure = await drawFigure(def.name, spec, data);
      // A part that shows nowhere is left out of the spec: hidden behind
      // others, it hid nothing, so the drawing is the same without it.
      const hidden = unseen(spec, figure);
      if (hidden.length > 0) {
        spec = {
          ...spec,
          parts: spec.parts.filter((p) => !hidden.includes(p.key)),
        };
      }
      const bytes = writeFigure(def.name, figure, spec).text.length;
      console.log(
        `${def.name}: ${figure.parts.length} parts, ${figure.width}×${figure.height}, ${Math.round(bytes / 1024)} KB${hidden.length > 0 ? `; hidden: ${hidden.join(", ")}` : ""}`,
      );
    }
    fs.writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`);
  }
}
