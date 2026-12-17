/**
 * The organ systems' figures, generated from BodyParts3D's own trees
 * (notebooks/anatomy.md, 2026-12-14): the heart and vessels, the lungs
 * and airways, the kidneys and urinary tract, the digestive tract and
 * liver.
 *
 *     node packages/scene/scripts/systems.ts [--data <dir>] [--census | --draw [figure…] | --check]
 *
 * writes anatomy/specs/<figure>.json for every figure here; with --draw
 * it draws them too (scripts/anatomy.ts), all or the ones named, and
 * writes the figures and the index. --census prints what each system's
 * trees name; --check looks every part's FMA term up in FMA, checks each
 * left structure's meshes lie on the body's left and mirror no right's,
 * and that every structure of a system is drawn in some figure.
 *
 * What a system holds is the source's, not a hand list: every mesh
 * beneath the system's part-of regions and is-a classes. A mesh's
 * structure is its own concept, the most specific one the lists give it
 * (anatomy.ts's rule), and a structure belongs to a whole: its nearest
 * part-of whole of the same tissue, or, where the part-of tree has none
 * (most veins), the whole its is-a class names ("tributary of femoral
 * vein" makes the femoral vein the great saphenous vein's whole).
 *
 * A figure draws every structure of the regions it names, and keys what
 * a story can point at in it: a structure is a part of its own where it
 * shows large enough in that view to label, and is otherwise drawn as
 * part of its whole. So the whole body's arteries key the femoral artery
 * and fold its small branches into it, and the leg's arteries key them.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodeLoop } from "../src/atlas.ts";
import type { FigureFile, FigureSpec, PartSpec, View } from "./anatomy.ts";
import type { Mesh } from "./anatomy.ts";
import {
  MISPLACED,
  drawFigure,
  partsOf,
  sideOf as oneSide,
  unseen,
  writeFigure,
} from "./anatomy.ts";
import type { Bone, Lists } from "./skeleton.ts";
import { bounds, census as bones, checkTerms, readLists } from "./skeleton.ts";

type Side = "right" | "left";

/**
 * The body's side a term names, and the term without it: its first
 * word ("right femoral artery"), or the paired thing it is part of
 * ("lateral branch of right superior cerebellar artery"). A side that
 * names a part of one organ, the heart's left coronary artery or the
 * liver's right lobe, is part of the name, not the body's side: the
 * left coronary artery's branches reach the heart's right side.
 */
export function sided(term: string): { side: Side | null; kind: string } {
  const organ =
    /^(coronary|conus|marginal|atri|ventric|hepatic|portal|lobe|posterior interventricular|anterior interventricular|segmental hepatic|superior segmental vein|lingular|gastr)/;
  const first = /^(right|left) (.*)$/.exec(term);
  if (first !== null && !organ.test(first[2]!)) {
    return { side: first[1] as Side, kind: first[2]! };
  }
  const of = /\bof (right|left) /.exec(term);
  if (of !== null && !organ.test(term.slice(of.index + of[0].length))) {
    return { side: of[1] as Side, kind: term.replace(`${of[1]} `, "") };
  }
  return { side: null, kind: term };
}

// ----- What each mesh is ---------------------------------------------------------

/**
 * Each mesh's own concept, by its file id: the most specific concept the
 * is-a list gives it, the one with the fewest meshes (anatomy.ts's
 * rule), else the part-of list's.
 */
export function owners(lists: Lists): Map<string, string> {
  const out = new Map<string, string>();
  for (const list of [lists.isa, lists.partof]) {
    const best = new Map<string, [string, number]>();
    for (const [fma, els] of list) {
      for (const el of els) {
        const b = best.get(el);
        // On a tie, the longer term, which names the more specific
        // concept: "parenchyma of pancreas" over "parenchyma".
        if (
          b === undefined ||
          els.size < b[1] ||
          (els.size === b[1] &&
            (lists.name.get(fma) ?? "").length >
              (lists.name.get(b[0]) ?? "").length)
        ) {
          best.set(el, [fma, els.size]);
        }
      }
    }
    for (const [el, [fma]] of best) {
      if (!out.has(el)) {
        out.set(el, fma);
      }
    }
  }
  return out;
}

/**
 * What a structure is made of, from its term: FMA's terms say what a
 * thing is ("artery", "vein", "bronchial tree") more reliably than
 * BodyParts3D's is-a tree, which leaves many vessels unclassed. A whole
 * is of its part's tissue (wholeOf).
 */
export type Tissue =
  | "artery"
  | "vein"
  | "coronary"
  | "cardiac_vein"
  | "heart"
  | "valve"
  | "airway"
  | "cartilage"
  | "kidney"
  | "urinary"
  | "gland"
  | "gut"
  | "colon"
  | "liver"
  | "bile"
  | "spleen"
  | "mesentery"
  | "muscle";

/**
 * A term's tissue; undefined for one no rule knows, or for a space (a
 * chamber's cavity, the blood in it), which the census reports.
 */
export function tissueOf(term: string): Tissue | undefined {
  const t = term.toLowerCase();
  const rules: [RegExp, Tissue | undefined][] = [
    [/^cavity of /, undefined],
    [/hepatovenous segment|lobe of liver|^liver$/, "liver"],
    [
      /coronary sinus|cardiac vein|marginal vein|vein of left ventricle|interventricular vein/,
      "cardiac_vein",
    ],
    [
      /coronary artery|interventricular (branch|artery)|right conus artery|branch of (right|left) coronary/,
      "coronary",
    ],
    [/valve|leaflet|cusp|chorda/, "valve"],
    [
      /atrium|ventricle|myocardium|papillary muscle|septum|wall of heart/,
      "heart",
    ],
    [/\bveins?\b|vena cava|venous|sinus|plexus/, "vein"],
    [
      /arter(y|ies|ial|ia)|aorta|arch|(celiac|brachiocephalic|costocervical|thyrocervical|pulmonary) trunk/,
      "artery",
    ],
    [/trachea|bronch/, "airway"],
    [/cartilage|epiglottis/, "cartilage"],
    [/diaphragm/, "muscle"],
    [/kidney/, "kidney"],
    [/ureter|urinary bladder|urethra/, "urinary"],
    [/adrenal|suprarenal gland|pancrea(s|tic)/, "gland"],
    [/hepatic duct|bile|biliary|cystic duct|gallbladder/, "bile"],
    [/spleen/, "spleen"],
    [/mesentery|mesocolon|mesoappendix/, "mesentery"],
    [/colon|cecum|appendix|rectum|taenia|large intestine/, "colon"],
    [/esophagus|stomach|duodenum|jejunum|ileum|ileocecal|intestine/, "gut"],
  ];
  for (const [re, tissue] of rules) {
    if (re.test(t)) {
      return tissue;
    }
  }
  return undefined;
}

/**
 * How a structure is colored (atlas.ts's SYSTEMS). Blood's color is what
 * it carries: the arteries and the lungs' veins carry blood with oxygen,
 * red; the veins and the lungs' arteries blood without, blue. The
 * heart's own vessels take the heart figure's colors.
 */
export function colorOf(tissue: Tissue, pulmonary: boolean): string {
  switch (tissue) {
    case "artery":
      return pulmonary ? "deoxygenated" : "oxygenated";
    case "vein":
      return pulmonary ? "oxygenated" : "deoxygenated";
    case "cardiac_vein":
      return "vein";
    case "heart":
      return "muscle";
    case "mesentery":
      return "fat";
    default:
      return tissue;
  }
}

/**
 * One structure the source names: a concept that is some mesh's own,
 * on one side. A concept the source names once for both sides ("lumbar
 * artery"), with meshes on each, is a structure for each side its
 * meshes lie on; one it names once with its meshes on one side only
 * (the splenic artery) is one structure, unpaired.
 */
export interface Structure {
  /** Its FMA id, and its side where its term names none ("FMA14754@left"). */
  readonly id: string;
  readonly fma: string;
  readonly term: string;
  readonly side: Side | null;
  /**
   * The side it lies on, its own or, for one unpaired off the middle,
   * where its meshes are: the side its whole is found on.
   */
  readonly lies: Side | null;
  /** Its term without the side. */
  readonly kind: string;
  readonly tissue: Tissue;
  /** Its color (colorOf). */
  readonly system: string;
  /** Its own meshes, by file id. */
  readonly els: readonly string[];
}

/** One of the body's systems, as the trees hold it. */
export interface SystemDef {
  readonly name: string;
  /** Part-of regions, each with every mesh beneath it. */
  readonly regions: readonly string[];
  /** Is-a classes, each with every mesh beneath it. */
  readonly classes: readonly string[];
  /** Concepts beside the system's own, drawn as its neighbors. */
  readonly neighbors?: readonly string[];
  /**
   * The tissues that are the system's own: a liver segment named under
   * the hepatic veins belongs to the digestive system, not the vessels.
   */
  readonly tissues: readonly Tissue[];
}

export const SYSTEMS: readonly SystemDef[] = [
  {
    name: "heart and vessels",
    regions: ["heart", "cardiovascular system", "vasculature of body"],
    classes: [
      "artery",
      "vein",
      "segment of artery",
      "arterial trunk",
      "venous trunk",
      "vascular tree",
      // The ventricles' wall, one mesh no part-of whole of the heart holds.
      "wall of cardiac chamber",
    ],
    tissues: ["artery", "vein", "coronary", "cardiac_vein", "heart", "valve"],
  },
  {
    name: "lungs and airways",
    regions: ["respiratory system"],
    classes: ["laryngeal cartilage", "epiglottis", "diaphragm"],
    tissues: ["airway", "cartilage", "muscle", "artery", "vein"],
  },
  {
    name: "kidneys and urinary tract",
    regions: ["urinary system"],
    classes: [],
    neighbors: ["adrenal gland"],
    tissues: ["kidney", "urinary", "gland"],
  },
  {
    name: "digestive tract and liver",
    regions: ["gastrointestinal tract"],
    classes: [],
    neighbors: ["spleen"],
    tissues: [
      "gut",
      "colon",
      "liver",
      "bile",
      "gland",
      "spleen",
      "mesentery",
      "artery",
      "vein",
    ],
  },
];

/** A concept's FMA id by its term, or a thrown error naming it. */
function idOf(lists: Lists, term: string): string {
  const fma = lists.id.get(term);
  if (fma === undefined) {
    throw new Error(`BodyParts3D's lists name no "${term}"`);
  }
  return fma;
}

/** Every mesh beneath a concept: its part-of meshes and its is-a ones. */
function meshesOf(lists: Lists, term: string): ReadonlySet<string> {
  const fma = idOf(lists, term);
  return new Set([
    ...(lists.partof.get(fma) ?? []),
    ...(lists.isa.get(fma) ?? []),
  ]);
}

/**
 * The side a mesh lies on, from the box its header gives: BodyParts3D's
 * +x is the body's left. Null for one that crosses the middle.
 */
function lyingSide(data: string, el: string): Side | null {
  const [lo, hi] = bounds(data, el);
  return lo[0]! > 1 ? "left" : hi[0]! < -1 ? "right" : null;
}

/** A system's census: each structure its regions and classes hold. */
export interface Census {
  readonly structures: Structure[];
  /** Concepts with meshes in the system that no tissue rule knows. */
  readonly untyped: string[];
  /** Concepts with meshes in the system, of another system's tissue. */
  readonly elsewhere: string[];
  /** Every concept its part-of regions name, with a mesh or not. */
  readonly named: number;
  readonly meshes: number;
}

export function censusOf(
  lists: Lists,
  sys: SystemDef,
  data: string,
  own: ReadonlyMap<string, string> = owners(lists),
): Census {
  const els = new Set<string>();
  for (const t of [...sys.regions, ...sys.classes, ...(sys.neighbors ?? [])]) {
    for (const el of meshesOf(lists, t)) {
      els.add(el);
    }
  }
  const byConcept = new Map<string, string[]>();
  for (const el of [...els].sort()) {
    if (el in MISPLACED) {
      continue;
    }
    const c = own.get(el);
    if (c !== undefined) {
      byConcept.set(c, [...(byConcept.get(c) ?? []), el]);
    }
  }
  // The lungs' own circulation, whose blood is the other color.
  const lungs = new Set([
    ...meshesOf(lists, "pulmonary vascular system"),
    ...meshesOf(lists, "pulmonary arterial tree"),
    ...meshesOf(lists, "right lung"),
    ...meshesOf(lists, "left lung"),
  ]);
  const structures: Structure[] = [];
  const untyped: string[] = [];
  const elsewhere: string[] = [];
  for (const [fma, list] of byConcept) {
    const term = lists.name.get(fma)!;
    const tissue = tissueOf(term);
    if (tissue === undefined) {
      untyped.push(term);
      continue;
    }
    if (!sys.tissues.includes(tissue)) {
      elsewhere.push(term);
      continue;
    }
    const system = colorOf(
      tissue,
      list.some((el) => lungs.has(el)),
    );
    const named = sided(term);
    // A term with no side, its meshes split by the side each lies on.
    const groups = new Map<Side | null, string[]>();
    for (const el of list) {
      const side = named.side ?? lyingSide(data, el);
      groups.set(side, [...(groups.get(side) ?? []), el]);
    }
    // Paired: meshes on both sides, none across the middle.
    const paired =
      named.side === null && groups.size === 2 && !groups.has(null);
    if (named.side === null && !paired) {
      // Unpaired: where it lies, if all on one side, else the middle.
      const one = groups.size === 1 ? [...groups.keys()][0]! : null;
      groups.clear();
      groups.set(one, list);
    }
    for (const [side, mine] of groups) {
      structures.push({
        id: nodeId(fma, paired ? side : null),
        fma,
        term,
        side: named.side ?? (paired ? side : null),
        lies: side,
        kind: named.kind,
        tissue,
        system,
        els: mine,
      });
    }
  }
  // Every concept the system's part-of regions name.
  const named = new Set<string>();
  const stack = sys.regions.map((r) => idOf(lists, r));
  const kids = new Map<string, string[]>();
  for (const [c, ws] of lists.wholes) {
    for (const w of ws) {
      kids.set(w, [...(kids.get(w) ?? []), c]);
    }
  }
  while (true) {
    const c = stack.pop();
    if (c === undefined) {
      break;
    }
    if (!named.has(c)) {
      named.add(c);
      stack.push(...(kids.get(c) ?? []));
    }
  }
  structures.sort((a, b) => a.id.localeCompare(b.id));
  return {
    structures,
    untyped: untyped.sort(),
    elsewhere: elsewhere.sort(),
    named: named.size,
    meshes: structures.reduce((a, s) => a + s.els.length, 0),
  };
}

// ----- Wholes --------------------------------------------------------------------

/**
 * A node of the wholes' tree: a concept, and the side it is taken on
 * where its term names none ("FMA50542@right").
 */
function nodeId(fma: string, side: Side | null): string {
  return side === null ? fma : `${fma}@${side}`;
}

function fmaOf(node: string): string {
  return node.split("@")[0]!;
}

/** Each concept's is-a parents, by FMA id. */
function isaParents(lists: Lists): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const [p, cs] of lists.kids) {
    for (const c of cs) {
      out.set(c, [...(out.get(c) ?? []), p]);
    }
  }
  return out;
}

/**
 * A concept's whole of the same tissue: its nearest part-of ancestor of
 * that tissue, or, where there is none, the one its is-a class names,
 * of its side ("tributary of popliteal vein" makes the right popliteal
 * vein the right genicular vein's whole). A whole is never a class
 * ("artery", "femoral artery", with is-a children of its own), nor a
 * tree or system every vessel is part of. Null for a concept that is
 * no part of anything of its tissue.
 */
export function wholeOf(
  lists: Lists,
  fma: string,
  side: Side | null,
  parents: ReadonlyMap<string, readonly string[]> = isaParents(lists),
): string | null {
  const tissue = tissueOf(lists.name.get(fma)!);
  const same = (c: string) => {
    const n = lists.name.get(c) ?? "";
    return (
      tissueOf(n) === tissue &&
      (lists.kids.get(c) ?? []).length === 0 &&
      !/(tree|system|organ)$/.test(n)
    );
  };
  // Breadth first up the part-of tree.
  let level = [...(lists.wholes.get(fma) ?? [])];
  const seen = new Set<string>();
  while (level.length > 0) {
    // A whole on the other side is not this one's; one in the middle
    // may have a whole on either.
    const hit = level.find(
      (c) =>
        same(c) &&
        (side === null ||
          [null, side].includes(sided(lists.name.get(c)!).side)),
    );
    if (hit !== undefined) {
      return hit;
    }
    const next: string[] = [];
    for (const c of level) {
      if (!seen.has(c)) {
        seen.add(c);
        next.push(...(lists.wholes.get(c) ?? []));
      }
    }
    level = next;
  }
  // Up the is-a tree, for a class that names a whole.
  let classes = [...(parents.get(fma) ?? [])];
  const asked = new Set<string>();
  while (classes.length > 0) {
    const next: string[] = [];
    for (const c of classes) {
      if (asked.has(c)) {
        continue;
      }
      asked.add(c);
      const m =
        /^(?:(?:tributary|subdivision|segment|branch|trunk|part|zone|region) of (?:the )?)+(.+)$/.exec(
          lists.name.get(c) ?? "",
        );
      if (m !== null) {
        for (const t of side === null ? [m[1]!] : [`${side} ${m[1]}`, m[1]!]) {
          const w = lists.id.get(t);
          if (w !== undefined && w !== fma && same(w)) {
            return w;
          }
        }
      }
      next.push(...(parents.get(c) ?? []));
    }
    classes = next;
  }
  return null;
}

/**
 * Every structure's whole, and its whole's, up to a top (wholeOf), by
 * node; a top's whole is null. A vessel the trees give no whole, a
 * genicular artery or an intercostal, is a top of its own. A whole whose
 * term names no side but whose meshes lie on both (the sphenoid part of
 * the middle cerebral artery) is a node for each side, taken on the
 * side of the part it is reached from.
 */
export function wholes(
  lists: Lists,
  structures: readonly Structure[],
  data: string,
): Map<string, string | null> {
  const parents = isaParents(lists);
  const places = new Map<string, { paired: boolean; lies: Side | null }>();
  const place = (fma: string) => {
    let p = places.get(fma);
    if (p === undefined) {
      const sides = new Set(
        [...(lists.partof.get(fma) ?? []), ...(lists.isa.get(fma) ?? [])].map(
          (el) => lyingSide(data, el),
        ),
      );
      p = {
        paired: sides.has("right") && sides.has("left") && !sides.has(null),
        lies: sides.size === 1 ? [...sides][0]! : null,
      };
      places.set(fma, p);
    }
    return p;
  };
  const out = new Map<string, string | null>();
  for (const s of structures) {
    let fma = s.fma;
    let node = s.id;
    let carry: Side | null = s.side;
    while (!out.has(node)) {
      const side = sided(lists.name.get(fma)!).side ?? carry ?? place(fma).lies;
      const w = wholeOf(lists, fma, side, parents);
      if (w === null) {
        out.set(node, null);
        break;
      }
      const own = sided(lists.name.get(w)!).side;
      const paired = own === null && place(w).paired;
      const next = nodeId(w, paired ? side : null);
      out.set(node, next);
      fma = w;
      node = next;
      carry = own ?? (paired ? side : null);
    }
  }
  return out;
}

// ----- Keys and names ----------------------------------------------------------

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const snake = (s: string) =>
  s.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/**
 * Lay names, where FMA's term isn't what a patient or a doctor says, or
 * could be misread: each a pattern over the whole term and its name.
 * Every other structure is named by its term, which for a vessel or an
 * airway is what a doctor says too.
 */
export const LAY: readonly (
  | readonly [RegExp, string]
  | readonly [RegExp, string, string]
)[] = [
  [/^wall of ventricle$/, "Ventricles"],
  [/^wall of (right|left) atrium$/, "$1 atrium"],
  [/^(right|left) main bronchus proper$/, "$1 main bronchus"],
  [/^(.*) bronchial tree$/, "$1 bronchus"],
  [/^pulmonary arterial trunk$/, "Pulmonary trunk"],
  [/^arch of aorta$/, "Aortic arch"],
  [/^celiac artery$/, "Celiac trunk"],
  [/^hepatic portal vein$/, "Portal vein"],
  [/^urinary bladder$/, "Bladder"],
  // A man's (BodyParts3D's body is a man's): it runs on through the
  // penis, which no figure draws, a line from the bladder down and
  // forward that reads as nothing unless its name says where it goes.
  [/^urethra$/, "Urethra, through the penis", "urethra"],
  [/^caudate lobe of liver$/, "Caudate lobe (segment I)"],
  [/^hepatovenous segment (\w+)$/, "Liver segment $1"],
  [/^trunk of left coronary artery$/, "Left main coronary artery"],
  [/^trunk of right coronary artery$/, "Right coronary artery"],
  [
    /^anterior interventricular branch of left coronary artery$/,
    "Left anterior descending artery",
  ],
  [
    /^trunk of anterior interventricular branch of left coronary artery$/,
    "Left anterior descending artery",
  ],
  [/^circumflex branch of left coronary artery$/, "Circumflex artery"],
  [
    /^posterior interventricular branch of right coronary artery$/,
    "Posterior descending artery",
  ],
  [
    /^diagonal branch of anterior descending branch of left coronary artery$/,
    "Diagonal arteries",
  ],
  [/^marginal branch of right coronary artery$/, "Right marginal artery"],
  [/^parenchyma of pancreas$/, "Pancreas"],
  [/^cerebral arterial circle$/, "Circle of Willis"],
  [
    /^(first|second|third) right anterior branch of anterior interventricular branch of left coronary artery$/,
    "Branches of the left anterior descending artery to the right ventricle",
    // A key is at most 64 characters (src/catalog.ts).
    "lad_right_ventricular_branches",
  ],
  [
    /^conus branch of anterior interventricular branch of left coronary artery$/,
    "Conus branch of the left anterior descending artery",
  ],
  [/^right conus artery$/, "Conus branch of the right coronary artery"],
  [
    /^first (anterior|posterior) ventricular branch of right coronary artery$/,
    "$1 ventricular branch of the right coronary artery",
  ],
  [/^arteria princeps pollicis$/, "Main artery of the thumb"],
  [/^arteria radialis indicis$/, "Radial artery of the index finger"],
];

/** A term's key and lay name: the name in snake case, and the name. */
export function naming(term: string): { key: string; name: string } {
  let name = term;
  let key: string | undefined;
  for (const [re, lay, k] of LAY) {
    if (re.test(term)) {
      name = term.replace(re, lay);
      key = k;
      break;
    }
  }
  name = name.replace(/\b(i|ii|iii|iv|v|vi|vii|viii)$/, (r) => r.toUpperCase());
  key ??= snake(name.toLowerCase());
  if (key.length > 64) {
    throw new Error(
      `"${term}" makes the key ${key}, past 64 characters: give it a shorter one in LAY`,
    );
  }
  return { key, name: capital(name) };
}

// ----- The figures ---------------------------------------------------------------

/** A figure of a system, before its structures are found. */
export interface FigureDef {
  readonly name: string;
  readonly title: string;
  readonly view: View;
  /** The body's regions it shows, for search: "thorax", "lower limb". */
  readonly regions: readonly string[];
  /** Drawn for each side, from that side's meshes ("{side}"). */
  readonly sides?: true;
  /** The systems whose structures it draws (SYSTEMS's names). */
  readonly systems: readonly string[];
  /**
   * What it draws: structures that are these concepts, parts of them, or
   * whose meshes lie wholly within them; "*" for the whole system.
   */
  readonly include: readonly string[];
  /** What it leaves out, the same way. */
  readonly exclude?: readonly string[];
  /**
   * Concepts keyed as one part however large their structures show: each
   * structure that is one, part of one, or lies within one's meshes, as
   * the liver in a figure of the whole digestive tract. A fold that
   * names the place its structures lie in, not what they are (the bronchi
   * of a lung's upper lobe), gives the part's key and name.
   */
  readonly fold?: readonly Fold[];
  /** Only these tissues. */
  readonly tissues?: readonly Tissue[];
  /**
   * Only structures whose middle lies in the box round one of these
   * concepts' meshes, as the arm's vessels, which FMA makes no part of
   * the limb.
   */
  readonly inside?: readonly string[];
  /**
   * Not structures whose middle lies in the box round one of these: the
   * hand's veins, which hang beside the thigh.
   */
  readonly outside?: readonly string[];
  /** Only these colors, as the arteries without the lungs' own. */
  readonly colors?: readonly string[];
  /** What frames it, the same way, unless all it draws. */
  readonly frame?: readonly string[];
  readonly margin: number;
  readonly width?: number;
  readonly height?: number;
  /**
   * The smallest a structure shows to be keyed on its own, as a share
   * of what the figure shows; a smaller one is drawn as part of its
   * whole, and one with no whole is left out.
   */
  readonly keyed: number;
  /**
   * The skeleton behind it, faint, to place it by: "*" for every bone,
   * or the part-of regions whose bones.
   */
  readonly context?: readonly string[];
}

/** A concept keyed as one part (FigureDef's fold). */
export type Fold =
  | string
  | {
      /**
       * The concept, or, where the source has none that holds them all
       * (the middle cerebral artery's branches, which FMA names but
       * BodyParts3D doesn't part), a pattern over their terms.
       */
      readonly of: string | RegExp;
      readonly key: string;
      readonly name: string;
      /** Only structures of these tissues, as a lobe's arteries. */
      readonly tissues?: readonly Tissue[];
    };

const foldOf = (f: Fold) => (typeof f === "string" ? f : f.of);

/** A pattern fold's node, which no concept of the source is. */
const PATTERN = "pattern:";

/** Everything a figure is made from, read once. */
export interface Source {
  readonly lists: Lists;
  readonly data: string;
  readonly census: ReadonlyMap<string, Census>;
  readonly wholes: ReadonlyMap<string, string | null>;
  readonly bones: readonly Bone[];
}

export function sourceOf(data: string): Source {
  const lists = readLists(data);
  const own = owners(lists);
  const census = new Map<string, Census>();
  const all = new Map<string, Structure>();
  for (const sys of SYSTEMS) {
    const c = censusOf(lists, sys, data, own);
    census.set(sys.name, c);
    for (const s of c.structures) {
      all.set(s.id, s);
    }
  }
  return {
    lists,
    data,
    census,
    wholes: wholes(lists, [...all.values()], data),
    bones: bones(lists, data),
  };
}

/** A structure's chain of wholes, itself first, by node. */
function chainOf(src: Source, id: string): string[] {
  const out = [id];
  for (let w = src.wholes.get(id); w != null; w = src.wholes.get(w)) {
    out.push(w);
  }
  return out;
}

/** A node's term. */
function termOf(src: Source, node: string): string {
  // A pattern fold's node is its key.
  return src.lists.name.get(fmaOf(node)) ?? node.slice(PATTERN.length);
}

/** A node's side: its term's, or the one it is taken on. */
function sideOf(src: Source, node: string): Side | null {
  return (
    sided(termOf(src, node)).side ??
    (node.split("@")[1] as Side | undefined) ??
    null
  );
}

/** A node's kind, its term without its side. */
function kindOf(src: Source, node: string): string {
  return sided(termOf(src, node)).kind;
}

/** Whether a structure is one of these concepts, part of one, or within one's meshes. */
function within(
  src: Source,
  s: Structure,
  terms: readonly string[],
  side: Side | null,
): boolean {
  const chain = chainOf(src, s.id).map((c) => termOf(src, c));
  return terms
    .flatMap((t0) => onSide(t0, side, src.lists))
    .some((t) => {
      if (t === "*") {
        return true;
      }
      if (chain.includes(t)) {
        return true;
      }
      const els = meshesOf(src.lists, t);
      return s.els.every((el) => els.has(el));
    });
}

/** The structures a figure draws on one side (null: a figure of both). */
function drawnOn(src: Source, def: FigureDef, side: Side | null): Structure[] {
  const pool = new Map<string, Structure>();
  for (const name of def.systems) {
    const c = src.census.get(name);
    if (c === undefined) {
      throw new Error(`${def.name}: no system is "${name}"`);
    }
    for (const s of c.structures) {
      pool.set(s.id, s);
    }
  }
  // A figure of both sides seen from one side draws that side's paired
  // structures and the middle's, never the far side's, which would be
  // named beside the near one's as if both faced the viewer.
  const far =
    def.sides !== true && (def.view === "right" || def.view === "left")
      ? def.view === "right"
        ? "left"
        : "right"
      : null;
  return [...pool.values()].filter(
    (s) =>
      (side === null || s.lies === null || s.lies === side) &&
      (far === null || s.lies !== far) &&
      (def.tissues === undefined || def.tissues.includes(s.tissue)) &&
      (def.colors === undefined || def.colors.includes(s.system)) &&
      within(src, s, def.include, side) &&
      !within(src, s, def.exclude ?? [], side) &&
      (def.inside === undefined ||
        def.inside.some((t) => lodged(src, s, t, side))) &&
      !(def.outside ?? []).some((t) => lodged(src, s, t, side)),
  );
}

/**
 * A term on one side: "{side}" in it named as that side, or, in a figure
 * of both, as each.
 */
function onSide(term: string, side: Side | null, lists?: Lists): string[] {
  if (!term.includes("{side}")) {
    return [term];
  }
  // A side the source doesn't name, as the left internal thoracic vein,
  // is no structure to draw.
  return (side === null ? (["right", "left"] as const) : [side])
    .map((s) => term.replaceAll("{side}", s))
    .filter((t) => lists === undefined || lists.id.has(t));
}

/** A box round meshes, [low, high], in BodyParts3D's millimeters. */
type Box = [number[], number[]];

const boxes = new Map<string, Box>();

function boxOf(data: string, els: Iterable<string>): Box {
  const out: Box = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  for (const el of els) {
    let b = boxes.get(el);
    if (b === undefined) {
      b = bounds(data, el);
      boxes.set(el, b);
    }
    for (let i = 0; i < 3; i++) {
      out[0][i] = Math.min(out[0][i]!, b[0][i]!);
      out[1][i] = Math.max(out[1][i]!, b[1][i]!);
    }
  }
  return out;
}

/**
 * Whether a structure's middle lies in the box round a concept's
 * meshes: a vessel of the arm, which FMA makes no part of the limb.
 */
function lodged(
  src: Source,
  s: Structure,
  term: string,
  side: Side | null,
): boolean {
  const own = boxOf(src.data, s.els);
  return onSide(term, side, src.lists).some((t) => {
    const region = boxOf(src.data, meshesOf(src.lists, t));
    return [0, 1, 2].every((i) => {
      const mid = (own[0][i]! + own[1][i]!) / 2;
      return mid >= region[0][i]! && mid <= region[1][i]!;
    });
  });
}

/**
 * A part's structures that lie together with its own: they are linked
 * where their boxes come within STRAY of each other, and the part keeps
 * the linked set that holds its own concept, or the largest. A branch
 * whose link to the part's own is a vessel the source lacks, as the
 * left superior epigastric vein with no left internal thoracic vein to
 * join it to the brachiocephalic, is left out: drawn, it would be a
 * piece of the part far from the rest of it.
 */
function attached(
  src: Source,
  node: string,
  structures: readonly Structure[],
): Structure[] {
  const boxes = structures.map((s) => boxOf(src.data, s.els));
  const set = structures.map((_, i) => i);
  const root = (i: number): number => {
    while (true) {
      if (set[i] === i) {
        return i;
      }
      i = set[i]!;
    }
  };
  for (let i = 0; i < structures.length; i++) {
    for (let j = i + 1; j < structures.length; j++) {
      if (gap(boxes[i]!, boxes[j]!) <= STRAY) {
        set[root(j)] = root(i);
      }
    }
  }
  const sets = new Map<number, Structure[]>();
  structures.forEach((s, i) => {
    sets.set(root(i), [...(sets.get(root(i)) ?? []), s]);
  });
  const all = [...sets.values()];
  if (all.length === 0) {
    return [];
  }
  const own = all.find((g) => g.some((s) => s.id === node));
  const size = (g: readonly Structure[]) =>
    g.reduce((n, s) => n + s.els.length, 0);
  return own ?? all.reduce((a, b) => (size(b) > size(a) ? b : a));
}

/** What a part shows: its area and its box, in its figure's pixels. */
interface Shown {
  readonly area: number;
  readonly box: readonly [number, number, number, number];
}

function shownOf(part: FigureFile["parts"][number]): Shown {
  let a = 0;
  const box: [number, number, number, number] = [
    Infinity,
    Infinity,
    -Infinity,
    -Infinity,
  ];
  for (const enc of part.d) {
    const q = decodeLoop(enc);
    for (let i = 0; i < q.length; i++) {
      const u = q[i]!;
      const v = q[(i + 1) % q.length]!;
      // Holes wind the other way, and take away.
      a += (u[0] * v[1] - v[0] * u[1]) / 2;
      box[0] = Math.min(box[0], u[0]);
      box[1] = Math.min(box[1], u[1]);
      box[2] = Math.max(box[2], u[0]);
      box[3] = Math.max(box[3], u[1]);
    }
  }
  return { area: Math.abs(a), box };
}

/** Two shown regions together. */
function joined(a: Shown | undefined, b: Shown | undefined): Shown | undefined {
  if (a === undefined || b === undefined) {
    return a ?? b;
  }
  return {
    area: a.area + b.area,
    box: [
      Math.min(a.box[0], b.box[0]),
      Math.min(a.box[1], b.box[1]),
      Math.max(a.box[2], b.box[2]),
      Math.max(a.box[3], b.box[3]),
    ],
  };
}

/** How far a shown region reaches, its box's longer side. */
const reachOf = (s: Shown | undefined) =>
  s === undefined ? 0 : Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]);

/** A figure's view on one side: a side's outer view is that side's. */
function viewOn(view: View, side: Side | null): View {
  if (side === null) {
    return view;
  }
  return view === "lateral"
    ? side
    : view === "medial"
      ? side === "right"
        ? "left"
        : "right"
      : view;
}

/** FMA's skeletal system, the context part's concept. */
const SKELETON = "FMA23881";

/** The context part: the bones of these regions, drawn faint behind. */
function contextPart(
  src: Source,
  regions: readonly string[],
  side: Side | null,
): PartSpec | null {
  const els = new Set<string>();
  for (const r of regions.flatMap((r0) => onSide(r0, side))) {
    const region = r === "*" ? null : meshesOf(src.lists, r);
    for (const b of src.bones) {
      for (const z of b.zones ?? [b]) {
        if (
          b.tissue !== "tooth" &&
          (region === null || z.els.every((el) => region.has(el)))
        ) {
          z.els.forEach((el) => els.add(el));
        }
      }
    }
  }
  if (els.size === 0) {
    return null;
  }
  return {
    key: "skeleton",
    name: "Skeleton",
    system: "context",
    behind: true,
    elements: [...els].sort(),
    fma: [SKELETON],
  };
}

/** One side's structures, each drawn as a part of its own, to measure. */
async function measure(
  def: FigureDef,
  src: Source,
  side: Side | null,
): Promise<{
  side: Side | null;
  drawn: Structure[];
  shown: Map<string, Shown>;
  size: number;
}> {
  const drawn = drawnOn(src, def, side);
  const frame =
    def.frame === undefined
      ? drawn
      : drawn.filter((s) => within(src, s, def.frame!, side));
  const context =
    def.context === undefined ? null : contextPart(src, def.context, side);
  const spec: FigureSpec = {
    title: def.title,
    view: viewOn(def.view, side),
    ...(def.width === undefined ? {} : { width: def.width }),
    ...(def.height === undefined ? {} : { height: def.height }),
    clip: { elements: frame.flatMap((s) => s.els), margin: def.margin },
    parts: [
      ...drawn.map((s): PartSpec => ({
        key: s.id,
        name: s.term,
        system: s.system,
        elements: s.els,
        fma: [s.fma],
      })),
      ...(context === null ? [] : [context]),
    ],
  };
  const figure = await drawFigure(def.name, spec, src.data);
  const shown = new Map(figure.parts.map((p) => [p.key, shownOf(p)]));
  return {
    side,
    drawn,
    shown,
    size: Math.max(figure.width, figure.height),
  };
}

/**
 * The fold a structure is keyed by on one side, if any, and its node:
 * the folded concept's, taken on that side where its term names none.
 */
function foldFor(
  def: FigureDef,
  src: Source,
  s: Structure,
  side: Side | null,
): { fold: Fold; node: string } | null {
  for (const f of def.fold ?? []) {
    if (typeof f !== "string" && f.tissues?.includes(s.tissue) === false) {
      continue;
    }
    const of = foldOf(f);
    if (of instanceof RegExp) {
      // A term split by side is read with its side.
      const term = s.id.includes("@") ? `${s.side} ${s.term}` : s.term;
      if (of.test(term) && typeof f !== "string") {
        return { fold: f, node: `${PATTERN}${f.key}` };
      }
      continue;
    }
    for (const t of onSide(of, side, src.lists)) {
      if (within(src, s, [t], side)) {
        return { fold: f, node: idOf(src.lists, t) };
      }
    }
  }
  return null;
}

/**
 * What each drawn structure is keyed as on one side, by its id: itself
 * where it shows at least `min` with the small parts folded into it,
 * else the nearest whole within the figure that does; null for one left
 * out. With `fixed`, the kinds keyed are given instead.
 */
function keying(
  def: FigureDef,
  src: Source,
  side: Side | null,
  drawn: readonly Structure[],
  shown: ReadonlyMap<string, Shown>,
  min: { readonly area: number; readonly reach: number },
  fixed?: ReadonlySet<string>,
): Map<string, string | null> {
  const include = def.include.flatMap((t) => onSide(t, side));
  // Each node's whole within the figure: its chain up to the concept the
  // figure includes it by.
  const parent = new Map<string, string | null>();
  // A structure folded into a concept is held by it, a top of its own.
  const heldBy = new Map<string, string>();
  for (const s of drawn) {
    const f = foldFor(def, src, s, side);
    if (f !== null) {
      heldBy.set(s.id, f.node);
      parent.set(f.node, null);
      continue;
    }
    const chain = chainOf(src, s.id);
    const stop = chain.findIndex((c) => include.includes(termOf(src, c)));
    const mine = stop < 0 ? chain : chain.slice(0, stop + 1);
    mine.forEach((c, i) => parent.set(c, mine[i + 1] ?? null));
  }
  const kids = new Map<string, string[]>();
  for (const [c, up] of parent) {
    if (up !== null) {
      kids.set(up, [...(kids.get(up) ?? []), c]);
    }
  }
  const own = new Set([...drawn.map((s) => s.id), ...heldBy.values()]);
  const depth = (c: string) => {
    let d = 0;
    for (let w = parent.get(c); w != null; w = parent.get(w)) d++;
    return d;
  };
  // Large enough to point at: its area, or how far it reaches, as a
  // long thin vessel does.
  const large = (t: Shown | undefined) =>
    t !== undefined && (t.area >= min.area || reachOf(t) >= min.reach);
  const total = new Map<string, Shown | undefined>();
  for (const s of drawn) {
    const at = heldBy.get(s.id) ?? s.id;
    total.set(at, joined(total.get(at), shown.get(s.id)));
  }
  const kept = new Set<string>();
  const into = new Map<string, string>();
  for (const c of [...parent.keys()].sort((a, b) => depth(b) - depth(a))) {
    const t = total.get(c);
    const up = parent.get(c) ?? null;
    const keep =
      fixed === undefined
        ? up === null || large(t)
        : fixed.has(kindOf(src, c)) || up === null;
    if (keep) {
      kept.add(c);
    } else {
      into.set(c, up!);
      total.set(up!, joined(total.get(up!), t));
    }
  }
  // A whole with no meshes of its own is keyed only as all of itself:
  // where some of its parts are keyed, so are the rest, as the aorta's
  // arch beside its descending part.
  while (true) {
    let changed = false;
    for (const n of [...kept]) {
      const ks = kids.get(n) ?? [];
      if (!own.has(n) && ks.some((k) => kept.has(k))) {
        for (const k of ks.filter((k) => into.get(k) === n)) {
          into.delete(k);
          kept.add(k);
          changed = true;
        }
      }
    }
    if (!changed) {
      break;
    }
  }
  const out = new Map<string, string | null>();
  const held = new Map<string, Shown | undefined>();
  for (const s of drawn) {
    let c: string | null | undefined = heldBy.get(s.id) ?? s.id;
    while (c != null && !kept.has(c)) c = parent.get(c);
    out.set(s.id, c ?? null);
    if (c != null) {
      held.set(c, joined(held.get(c), shown.get(s.id)));
    }
  }
  // A top too small to point at, which has no whole to fold into and
  // no part keyed beneath it, is left out: a figure of the whole body
  // has no room for a genicular artery, which the leg's figures key.
  const trunks = new Set<string>();
  for (const n of kept) {
    for (let w = parent.get(n); w != null; w = parent.get(w)) {
      trunks.add(w);
    }
  }
  for (const [id, node] of out) {
    if (
      node !== null &&
      parent.get(node) === null &&
      !trunks.has(node) &&
      (fixed === undefined
        ? !large(held.get(node))
        : !fixed.has(kindOf(src, node)))
    ) {
      out.set(id, null);
    }
  }
  return out;
}

/**
 * A figure's spec: every structure it draws, keyed where it shows large
 * enough to point at, else part of its whole; and the skeleton behind it
 * where it asks for one.
 */
export async function specOf(def: FigureDef, src: Source): Promise<FigureSpec> {
  const sides: (Side | null)[] =
    def.sides === true ? ["right", "left"] : [null];
  const measured: Awaited<ReturnType<typeof measure>>[] = [];
  for (const side of sides) {
    measured.push(await measure(def, src, side));
  }
  // A share of what the figure shows, its parts' area together, or a
  // reach along the figure's longer side of that share's square root, so
  // a long thin vessel is keyed as a broad organ of its area would be.
  const shows = (m: (typeof measured)[number]) =>
    m.drawn.reduce((a, s) => a + (m.shown.get(s.id)?.area ?? 0), 0);
  let keyings = measured.map((m) =>
    keying(def, src, m.side, m.drawn, m.shown, {
      area: def.keyed * shows(m),
      reach: m.size * Math.sqrt(def.keyed),
    }),
  );
  {
    // Both sides key the same kinds: those keyed on either and shown on
    // both, in a figure drawn for each side; and in a figure of both, a
    // paired structure keyed on one side is keyed on the other too.
    const keyed = keyings.map(
      (k) =>
        new Set(
          [...k.values()]
            .filter((c): c is string => c !== null)
            .map((c) => kindOf(src, c)),
        ),
    );
    const shown = measured.map(
      (m) =>
        new Set(
          m.drawn
            .filter((s) => m.shown.has(s.id))
            .flatMap((s) => chainOf(src, s.id))
            .map((c) => kindOf(src, c)),
        ),
    );
    const both = new Set(
      keyed.length === 1
        ? keyed[0]!
        : [...keyed[0]!, ...keyed[1]!].filter(
            (k) => shown[0]!.has(k) && shown[1]!.has(k),
          ),
    );
    keyings = measured.map((m) =>
      keying(def, src, m.side, m.drawn, m.shown, { area: 0, reach: 0 }, both),
    );
  }
  // The parts by key, with each side's meshes and concepts.
  interface Group {
    readonly node: string;
    /** A fold's own name, where it names a place. */
    readonly name?: string;
    readonly system: string;
    readonly named: boolean;
    readonly structures: Map<string, Structure[]>;
  }
  const groups = new Map<string, Group>();
  measured.forEach((m, i) => {
    const which = m.side ?? "both";
    for (const s of m.drawn) {
      const node = keyings[i]!.get(s.id);
      if (node == null) {
        continue;
      }
      const side = sideOf(src, node);
      const fold = foldFor(def, src, s, m.side);
      const named =
        fold?.node === node && typeof fold.fold !== "string" ? fold.fold : null;
      // A figure of both sides names each by its whole term; one drawn
      // for each side by the term without its side, the same on both.
      const term = termOf(src, node);
      const split = node.includes("@") ? `${side} ` : "";
      const { key: k0 } = naming(
        def.sides === true ? kindOf(src, node) : `${split}${term}`,
      );
      const key = named !== null ? named.key : k0;
      const g: Group = groups.get(key) ?? {
        node,
        ...(named === null ? {} : { name: named.name }),
        system: s.system,
        named: named !== null,
        structures: new Map(),
      };
      g.structures.set(which, [...(g.structures.get(which) ?? []), s]);
      groups.set(key, g);
    }
  });
  // Each part's meshes and concepts, on each side: only those that lie
  // together with the part's own (attached).
  const els = (g: Group, which: string) =>
    attached(src, g.node, g.structures.get(which) ?? []).flatMap((s) => s.els);
  const fmas = (g: Group, which: string) => {
    // A place's concept is not what the part is: its structures are.
    const f = g.named ? [] : [fmaOf(g.node)];
    for (const s of attached(src, g.node, g.structures.get(which) ?? [])) {
      if (!f.includes(s.fma)) f.push(s.fma);
    }
    return f;
  };
  const parts: PartSpec[] = [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([key, g]): PartSpec[] => {
      const split = g.node.includes("@") ? `${sideOf(src, g.node)} ` : "";
      const { name: n0 } = naming(
        def.sides === true
          ? kindOf(src, g.node)
          : `${split}${termOf(src, g.node)}`,
      );
      const name = g.name ?? n0;
      if (def.sides === true) {
        const right = els(g, "right");
        const left = els(g, "left");
        if (right.length === 0 || left.length === 0) {
          return [];
        }
        return [
          {
            key,
            name,
            system: g.system,
            elements: { right: right.sort(), left: left.sort() },
            fma: { right: fmas(g, "right"), left: fmas(g, "left") },
          },
        ];
      }
      return [
        {
          key,
          name,
          system: g.system,
          elements: els(g, "both").sort(),
          fma: fmas(g, "both"),
        },
      ];
    });
  const frames = measured.map((m) =>
    (def.frame === undefined
      ? m.drawn
      : m.drawn.filter((s) => within(src, s, def.frame!, m.side))
    )
      .flatMap((s) => s.els)
      .sort(),
  );
  const contexts = sides.map((side) =>
    def.context === undefined ? null : contextPart(src, def.context, side),
  );
  const context: PartSpec | null =
    contexts[0] == null
      ? null
      : def.sides === true
        ? {
            ...contexts[0],
            elements: {
              right: contexts[0].elements as string[],
              left: (contexts[1]?.elements ?? []) as string[],
            },
          }
        : contexts[0];
  return {
    title: def.title,
    view: def.view,
    regions: def.regions,
    systems: [...new Set(def.systems.map((n) => FILED[n]!))],
    ...(def.sides === true ? { sides: true } : {}),
    ...(def.width === undefined ? {} : { width: def.width }),
    ...(def.height === undefined ? {} : { height: def.height }),
    clip: {
      elements:
        def.sides === true
          ? { right: frames[0]!, left: frames[1]! }
          : frames[0]!,
      margin: def.margin,
    },
    parts: [...parts, ...(context === null ? [] : [context])],
  };
}

/** The word search files each system under (core's catalog.ts). */
const FILED: Readonly<Record<string, string>> = {
  "heart and vessels": "cardiovascular",
  "lungs and airways": "respiratory",
  "kidneys and urinary tract": "urinary",
  "digestive tract and liver": "digestive",
};

/** The heart itself: its walls, valves and own vessels. */
const HEART = ["heart", "wall of cardiac chamber"];

/** The vessels of the chest wall and shoulder, off the great vessels. */
const CHEST_WALL = [
  "{side} axillary artery",
  "{side} axillary vein",
  "{side} thoraco-acromial artery",
  "{side} dorsal scapular artery",
  "{side} suprascapular artery",
  "{side} suprascapular vein",
  "{side} internal thoracic artery",
  "{side} internal thoracic vein",
  "{side} lateral thoracic artery",
  "{side} superior intercostal vein",
];

/** The papillary muscles, inside the ventricles. */
const PAPILLARY = [
  "region of papillary muscle",
  "papillary muscle of left ventricle",
  "papillary muscle of right ventricle",
];

/** The great vessels where they meet the heart. */
const GREAT_VESSELS = [
  "ascending aorta",
  "arch of aorta",
  "descending thoracic aorta",
  "pulmonary arterial trunk",
  "{side} pulmonary artery",
  "superior vena cava",
  "inferior vena cava",
  "{side} brachiocephalic vein",
  "{side} superior pulmonary vein",
  "{side} inferior pulmonary vein",
  "brachiocephalic artery",
  "left common carotid artery",
  "left subclavian artery",
];

/**
 * Where the great vessels meet the heart: a branch whose middle lies
 * beyond these, an artery of the shoulder, is another figure's.
 */
const NEAR_HEART = [
  "wall of cardiac chamber",
  "arch of aorta",
  "superior vena cava",
  "{side} brachiocephalic vein",
  "brachiocephalic artery",
  "pulmonary arterial trunk",
  "{side} pulmonary artery",
];

/** The lungs' lobes: FMA's term, a key and a name. */
const LOBES: readonly (readonly [string, string, string])[] = [
  ["upper lobe of right lung", "right_upper_lobe", "right upper lobe"],
  ["middle lobe of lung", "right_middle_lobe", "right middle lobe"],
  ["lower lobe of right lung", "right_lower_lobe", "right lower lobe"],
  ["upper lobe of left lung", "left_upper_lobe", "left upper lobe"],
  ["lower lobe of left lung", "left_lower_lobe", "left lower lobe"],
];

/**
 * The brain's arteries by the territory each feeds, as a patient's
 * stroke is told: FMA names each branch, BodyParts3D parts few of them.
 */
const BRAIN: readonly Fold[] = [
  {
    of: /^(?!.*anterior cerebral)(.*\bright middle cerebral artery|right (anterior|posterior) parietal artery|right prefrontal artery|right lateral frontobasal artery|(artery of )?right (artery of )?(pre|post)?central sulcus|right artery of central sulcus|right (anterior|polar) temporal artery)$/,
    key: "right_middle_cerebral_artery",
    name: "Right middle cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bright (anterior cerebral|callosomarginal|pericallosal) artery|right medial frontobasal artery)$/,
    key: "right_anterior_cerebral_artery",
    name: "Right anterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bright posterior cerebral artery|.*\bright (lateral|medial) occipital artery|right (splenial|thalamogeniculate|thalamoperforating|posterior medial choroidal) artery)$/,
    key: "right_posterior_cerebral_artery",
    name: "Right posterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bright (superior cerebellar|pontine) artery)$/,
    key: "right_superior_cerebellar_artery",
    name: "Right superior cerebellar artery",
    tissues: ["artery"],
  },
  {
    of: /^((.* of )?right (internal carotid|ophthalmic|anterior choroidal) artery|branch of right anterior choroidal artery.*)$/,
    key: "right_internal_carotid_artery",
    name: "Right internal carotid artery",
    tissues: ["artery"],
  },
  {
    of: /^(?!.*anterior cerebral)(.*\bleft middle cerebral artery|left (anterior|posterior) parietal artery|left prefrontal artery|left lateral frontobasal artery|(artery of )?left (artery of )?(pre|post)?central sulcus|left artery of central sulcus|left (anterior|polar) temporal artery)$/,
    key: "left_middle_cerebral_artery",
    name: "Left middle cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bleft (anterior cerebral|callosomarginal|pericallosal) artery|left medial frontobasal artery)$/,
    key: "left_anterior_cerebral_artery",
    name: "Left anterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bleft posterior cerebral artery|.*\bleft (lateral|medial) occipital artery|left (splenial|thalamogeniculate|thalamoperforating|posterior medial choroidal) artery)$/,
    key: "left_posterior_cerebral_artery",
    name: "Left posterior cerebral artery",
    tissues: ["artery"],
  },
  {
    of: /^(.*\bleft (superior cerebellar|pontine) artery)$/,
    key: "left_superior_cerebellar_artery",
    name: "Left superior cerebellar artery",
    tissues: ["artery"],
  },
  {
    of: /^((.* of )?left (internal carotid|ophthalmic|anterior choroidal) artery|branch of left anterior choroidal artery.*)$/,
    key: "left_internal_carotid_artery",
    name: "Left internal carotid artery",
    tissues: ["artery"],
  },
];

/** Every figure of the organ systems, by system. */
export const FIGURES: readonly FigureDef[] = [
  // ----- The heart and vessels -----
  {
    name: "heart_back",
    title: "The heart, from behind",
    view: "back",
    regions: ["thorax"],
    systems: ["heart and vessels"],
    include: [...HEART, ...GREAT_VESSELS.slice(0, 10)],
    tissues: ["heart", "artery", "vein", "coronary", "cardiac_vein"],
    exclude: [...PAPILLARY, "right lung", "left lung"],
    inside: NEAR_HEART,
    fold: ["left coronary artery", "right coronary artery"],
    frame: ["wall of cardiac chamber"],
    margin: 25,
    keyed: 0.004,
  },
  {
    name: "coronary_arteries",
    title: "The heart's own arteries, from the front",
    view: "front",
    regions: ["thorax"],
    systems: ["heart and vessels"],
    include: [...HEART, "ascending aorta"],
    tissues: ["heart", "coronary", "artery"],
    exclude: PAPILLARY,
    frame: ["wall of cardiac chamber"],
    margin: 12,
    keyed: 0.0015,
  },
  {
    name: "coronary_arteries_back",
    title: "The heart's own arteries, from behind",
    view: "back",
    regions: ["thorax"],
    systems: ["heart and vessels"],
    include: [...HEART, "ascending aorta"],
    tissues: ["heart", "coronary", "artery"],
    exclude: PAPILLARY,
    frame: ["wall of cardiac chamber"],
    margin: 12,
    keyed: 0.0015,
  },
  {
    name: "cardiac_veins",
    title: "The heart's own veins, from behind",
    view: "back",
    regions: ["thorax"],
    systems: ["heart and vessels"],
    include: [...HEART],
    tissues: ["heart", "cardiac_vein"],
    exclude: PAPILLARY,
    frame: ["wall of cardiac chamber"],
    margin: 12,
    keyed: 0.0015,
  },
  {
    name: "great_vessels",
    title: "The heart and the great vessels, from the front",
    view: "front",
    regions: ["thorax"],
    systems: ["heart and vessels"],
    include: [...HEART, ...GREAT_VESSELS],
    tissues: ["heart", "artery", "vein"],
    inside: NEAR_HEART,
    exclude: [...PAPILLARY, "right lung", "left lung", ...CHEST_WALL],
    fold: [
      { of: "wall of cardiac chamber", key: "heart", name: "Heart" },
      "heart",
    ],
    frame: ["wall of cardiac chamber", "arch of aorta", "superior vena cava"],
    margin: 30,
    keyed: 0.004,
  },
  {
    name: "arteries",
    title: "The body's arteries, from the front",
    view: "front",
    regions: [
      "head",
      "neck",
      "thorax",
      "abdomen",
      "pelvis",
      "upper limb",
      "lower limb",
    ],
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["artery"],
    colors: ["oxygenated"],
    margin: 10,
    height: 2600,
    keyed: 0.006,
    context: ["*"],
  },
  {
    name: "veins",
    title: "The body's veins, from the front",
    view: "front",
    regions: [
      "head",
      "neck",
      "thorax",
      "abdomen",
      "pelvis",
      "upper limb",
      "lower limb",
    ],
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["vein"],
    colors: ["deoxygenated"],

    margin: 10,
    height: 2600,
    keyed: 0.006,
    context: ["*"],
  },
  {
    name: "neck_arteries",
    title: "The arteries of the neck and head, from the right",
    view: "right",
    regions: ["neck", "head"],
    systems: ["heart and vessels"],
    include: [
      "brachiocephalic artery",
      "right common carotid artery",
      "right subclavian artery",
      "arch of aorta",
    ],
    tissues: ["artery"],
    fold: BRAIN,
    inside: ["skull", "cervical vertebral column"],
    margin: 10,
    keyed: 0.015,
    context: ["skull", "cervical vertebral column", "hyoid bone"],
  },
  {
    name: "brain_arteries",
    title: "The arteries of the brain, from below",
    view: "bottom",
    regions: ["head"],
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["artery"],
    fold: BRAIN,
    inside: ["skull"],
    frame: ["cerebral arterial circle"],
    margin: 75,
    keyed: 0.012,
  },
  {
    name: "arm_arteries",
    title: "The arteries of the arm, from the front",
    view: "front",
    regions: ["upper limb"],
    sides: true,
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["artery"],
    inside: ["{side} free upper limb"],
    margin: 10,
    height: 1600,
    keyed: 0.006,
    context: ["{side} upper limb"],
  },
  {
    name: "arm_veins",
    title: "The veins of the arm, from the front",
    view: "front",
    regions: ["upper limb"],
    sides: true,
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["vein"],
    inside: ["{side} free upper limb"],
    margin: 10,
    height: 1600,
    keyed: 0.006,
    context: ["{side} upper limb"],
  },
  {
    name: "leg_arteries",
    title: "The arteries of the leg, from the front",
    view: "front",
    regions: ["lower limb"],
    sides: true,
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["artery"],
    inside: ["{side} free lower limb"],
    outside: ["{side} hand"],
    margin: 10,
    height: 1800,
    keyed: 0.006,
    context: ["{side} lower limb"],
  },
  {
    name: "leg_arteries_back",
    title: "The arteries of the leg, from behind",
    view: "back",
    regions: ["lower limb"],
    sides: true,
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["artery"],
    inside: ["{side} free lower limb"],
    outside: ["{side} hand"],
    margin: 10,
    height: 1800,
    keyed: 0.006,
    context: ["{side} lower limb"],
  },
  {
    name: "leg_veins",
    title: "The veins of the leg, from the front",
    view: "front",
    regions: ["lower limb"],
    sides: true,
    systems: ["heart and vessels"],
    include: ["*"],
    tissues: ["vein"],
    inside: ["{side} free lower limb"],
    outside: ["{side} hand"],
    margin: 10,
    height: 1800,
    keyed: 0.006,
    context: ["{side} lower limb"],
  },
  {
    name: "abdominal_arteries",
    title: "The aorta in the abdomen and its branches, from the front",
    view: "front",
    regions: ["abdomen", "pelvis"],
    systems: ["heart and vessels"],
    include: [
      "abdominal aorta",
      "celiac artery",
      "superior mesenteric artery",
      "inferior mesenteric artery",
      "{side} renal artery",
      "{side} common iliac artery",
      "{side} inferior phrenic artery",
      "{side} testicular artery",
    ],
    tissues: ["artery"],
    fold: [
      "{side} renal artery",
      "right hepatic artery",
      "left hepatic artery",
    ],
    exclude: ["{side} external iliac artery", "{side} internal iliac artery"],
    margin: 15,
    keyed: 0.01,
    context: ["lumbar vertebral column", "bony pelvis"],
  },
  {
    name: "portal_vein",
    title: "The portal vein and the veins that feed it, from the front",
    view: "front",
    regions: ["abdomen"],
    systems: ["heart and vessels", "digestive tract and liver"],
    include: [
      "hepatic portal vein",
      "splenic vein",
      "superior mesenteric vein",
      "inferior mesenteric vein",
    ],
    tissues: ["vein"],
    fold: ["right portal vein", "left portal vein"],
    margin: 15,
    keyed: 0.012,
    context: ["lumbar vertebral column"],
  },
  // ----- The lungs and airways -----
  {
    name: "bronchial_tree",
    title: "The windpipe and the bronchi, from the front",
    view: "front",
    regions: ["thorax", "neck"],
    systems: ["lungs and airways"],
    include: ["*"],
    tissues: ["airway", "cartilage"],
    fold: [
      {
        of: "laryngeal cartilage",
        key: "larynx",
        name: "Larynx (voice box)",
      },
      ...LOBES.map(([of, key, name]) => ({
        of,
        key: `${key}_bronchi`,
        name: `Bronchi of the ${name}`,
      })),
    ],
    margin: 10,
    keyed: 0.004,
  },
  {
    name: "segmental_bronchi",
    title: "The bronchi of each lung segment, from the front",
    view: "front",
    regions: ["thorax"],
    systems: ["lungs and airways"],
    include: ["*"],
    tissues: ["airway"],
    margin: 10,
    keyed: 0,
  },
  {
    name: "pulmonary_vessels",
    title: "The lungs' blood vessels, their arteries and veins, from the front",
    view: "front",
    regions: ["thorax"],
    systems: ["lungs and airways", "heart and vessels"],
    include: [
      "pulmonary arterial trunk",
      "{side} pulmonary artery",
      "{side} superior pulmonary vein",
      "{side} inferior pulmonary vein",
      "right lung",
      "left lung",
    ],
    tissues: ["artery", "vein"],
    fold: LOBES.flatMap(([of, key, name]) => [
      {
        of,
        key: `${key}_arteries`,
        name: `Arteries of the ${name}`,
        tissues: ["artery"],
      },
      {
        of,
        key: `${key}_veins`,
        name: `Veins of the ${name}`,
        tissues: ["vein"],
      },
    ]),
    margin: 10,
    keyed: 0.006,
  },
  {
    name: "larynx",
    title: "The larynx (voice box), from the front",
    view: "front",
    regions: ["neck"],
    systems: ["lungs and airways"],
    include: ["laryngeal cartilage", "epiglottis", "trachea"],
    tissues: ["cartilage", "airway"],
    frame: ["laryngeal cartilage"],
    margin: 8,
    keyed: 0,
    context: ["hyoid bone"],
  },
  {
    name: "larynx_back",
    title: "The larynx (voice box), from behind",
    view: "back",
    regions: ["neck"],
    systems: ["lungs and airways"],
    include: ["laryngeal cartilage", "epiglottis", "trachea"],
    tissues: ["cartilage", "airway"],
    frame: ["laryngeal cartilage"],
    margin: 8,
    keyed: 0,
    context: ["hyoid bone"],
  },
  {
    name: "diaphragm",
    title: "The diaphragm and what passes through it, from the front",
    view: "front",
    regions: ["thorax", "abdomen"],
    systems: [
      "lungs and airways",
      "digestive tract and liver",
      "heart and vessels",
    ],
    include: [
      "diaphragm",
      "esophagus",
      "stomach",
      "descending thoracic aorta",
      "abdominal aorta",
      "inferior vena cava",
    ],
    tissues: ["muscle", "gut", "artery", "vein"],
    frame: ["diaphragm"],
    margin: 30,
    keyed: 0,
    context: ["rib cage", "vertebral column"],
  },
  // ----- The kidneys and urinary tract -----
  {
    name: "urinary_tract_side",
    title: "A man's right kidney and urinary tract, from the right",
    view: "right",
    regions: ["abdomen", "pelvis"],
    systems: ["kidneys and urinary tract"],
    include: ["*"],
    margin: 20,
    keyed: 0,
    context: ["vertebral column", "bony pelvis", "rib cage"],
  },
  {
    name: "kidneys_back",
    title: "The kidneys from behind, under the lowest ribs",
    view: "back",
    regions: ["abdomen"],
    systems: ["kidneys and urinary tract"],
    include: ["*"],
    exclude: ["urinary bladder", "urethra"],
    margin: 40,
    keyed: 0,
    context: ["vertebral column", "bony pelvis", "rib cage"],
  },
  {
    name: "kidney_vessels",
    title: "The kidneys and their blood vessels, from the front",
    view: "front",
    regions: ["abdomen"],
    systems: ["kidneys and urinary tract", "heart and vessels"],
    include: [
      "{side} kidney",
      "{side} adrenal gland",
      "{side} ureter",
      "{side} renal artery",
      "{side} renal vein",
      "abdominal aorta",
      "inferior vena cava",
    ],
    frame: ["{side} kidney", "{side} adrenal gland"],
    fold: ["{side} renal artery"],
    margin: 20,
    keyed: 0.02,
  },
  // ----- The digestive tract and liver -----
  {
    name: "digestive_system",
    title: "The digestive system with the liver, from the front",
    view: "front",
    regions: ["abdomen", "thorax", "pelvis"],
    systems: ["digestive tract and liver"],
    include: ["*"],
    tissues: ["gut", "colon", "liver", "bile", "gland", "spleen"],
    exclude: ["muscle layer of large intestine"],
    fold: ["liver", "pancreas", "jejunum", "ileum"],
    margin: 20,
    keyed: 0,
    context: ["rib cage", "vertebral column", "bony pelvis"],
  },
  {
    name: "intestines",
    title: "The small and large intestines, from the front",
    view: "front",
    regions: ["abdomen", "pelvis"],
    systems: ["digestive tract and liver"],
    include: ["small intestine", "large intestine", "appendix"],
    tissues: ["gut", "colon"],
    exclude: ["muscle layer of large intestine"],
    fold: ["jejunum", "ileum"],
    margin: 15,
    keyed: 0,
  },
  {
    name: "liver_segments",
    title: "The liver's eight segments, from the front",
    view: "front",
    regions: ["abdomen"],
    systems: ["digestive tract and liver"],
    include: ["liver"],
    tissues: ["liver"],
    margin: 10,
    keyed: 0,
  },
  {
    name: "liver_segments_back",
    title: "The liver's eight segments, from behind",
    view: "back",
    regions: ["abdomen"],
    systems: ["digestive tract and liver"],
    include: ["liver"],
    tissues: ["liver"],
    margin: 10,
    keyed: 0,
  },
  {
    name: "liver_vessels",
    title: "Inside the liver: its vessels and bile ducts, from the front",
    view: "front",
    regions: ["abdomen"],
    systems: ["digestive tract and liver"],
    include: ["liver", "biliary tree", "hepatic portal vein", "gallbladder"],
    tissues: ["artery", "vein", "bile"],
    fold: [
      "right portal vein",
      "left portal vein",
      "right hepatic artery",
      "left hepatic artery",
      {
        of: "right hepatic biliary tree",
        key: "right_hepatic_bile_ducts",
        name: "Bile ducts of the liver's right half",
      },
      {
        of: "left hepatic biliary tree",
        key: "left_hepatic_bile_ducts",
        name: "Bile ducts of the liver's left half",
      },
    ],
    margin: 10,
    keyed: 0.03,
  },
  {
    name: "bile_ducts",
    title: "The gallbladder and bile ducts, from the front",
    view: "front",
    regions: ["abdomen"],
    systems: ["digestive tract and liver"],
    include: ["biliary tree", "gallbladder", "duodenum", "pancreas"],
    tissues: ["bile", "gut", "gland"],
    fold: [
      {
        of: "intrahepatic biliary tree",
        key: "bile_ducts_in_liver",
        name: "Bile ducts inside the liver",
      },
    ],
    margin: 10,
    keyed: 0,
  },
  {
    name: "pancreas",
    title: "The pancreas, with the duodenum and spleen, from the front",
    view: "front",
    regions: ["abdomen"],
    systems: ["digestive tract and liver", "heart and vessels"],
    include: [
      "pancreas",
      "duodenum",
      "spleen",
      "splenic artery",
      "splenic vein",
    ],
    exclude: ["inferior mesenteric vein"],
    tissues: ["gland", "gut", "spleen", "artery", "vein"],
    margin: 10,
    keyed: 0.01,
  },
];

/** A list given once, or by side: every item of both sides. */
function bothSides<T>(
  v:
    | readonly T[]
    | { readonly right: readonly T[]; readonly left: readonly T[] },
): readonly T[] {
  return "right" in v ? [...v.right, ...v.left] : v;
}

/** How far apart two boxes are, in millimeters: 0 where they meet. */
function gap(a: Box, b: Box): number {
  let d = 0;
  for (let i = 0; i < 3; i++) {
    const g = Math.max(0, a[0][i]! - b[1][i]!, b[0][i]! - a[1][i]!);
    d += g * g;
  }
  return Math.sqrt(d);
}

/** Two boxes' union. */
function joinBoxes(a: Box, b: Box): Box {
  return [
    [0, 1, 2].map((i) => Math.min(a[0][i]!, b[0][i]!)),
    [0, 1, 2].map((i) => Math.max(a[1][i]!, b[1][i]!)),
  ];
}

/**
 * How far a mesh may lie from the rest of what it is drawn with before
 * it is taken for one in the wrong place: farther than any gap between
 * the parts of one structure, as the arm's arteries from the hand's.
 */
const STRAY = 75;

/**
 * Every figure's meshes that lie far from the rest, in
 * words: a mesh of a part farther than STRAY from the part's other
 * meshes, and a part farther than STRAY from the rest of its figure. A
 * misplaced mesh, as the source's right anterior segmental pulmonary
 * artery beside the right kidney, is drawn where it lies, named as what
 * it is not; this finds it in any figure, the skeleton's too.
 */
export function strays(src: Source): string[] {
  const out: string[] = [];
  const dir = path.join(ROOT, "specs");
  for (const file of fs.readdirSync(dir).sort()) {
    const spec = JSON.parse(
      fs.readFileSync(path.join(dir, file), "utf8"),
    ) as FigureSpec;
    const name = file.replace(/\.json$/, "");
    if (spec.glb !== undefined) {
      out.push(...atlasStrays(name, spec, src.data));
      continue;
    }
    for (const side of spec.sides === true
      ? (["right", "left"] as const)
      : [null]) {
      const parts = spec.parts
        .filter((p) => p.system !== "context")
        .map((p) => {
          const els =
            p.elements === undefined
              ? (p.concepts ?? []).flatMap((c) => [
                  ...meshesOfName(
                    src.lists,
                    side === null ? c : c.replaceAll("{side}", side),
                  ),
                ])
              : "right" in p.elements
                ? p.elements[side ?? "right"]
                : p.elements;
          return { key: p.key, els: [...new Set(els)] };
        })
        .filter((p) => p.els.length > 0);
      const where = `${name}${side === null ? "" : ` (${side})`}`;
      // A part's meshes in sets that lie together; all but the largest
      // set are strays, however many meshes lie together in one.
      for (const p of parts) {
        const sets = together(p.els.map((el) => boxOf(src.data, [el])));
        for (const set of sets.slice(1)) {
          out.push(
            `${where}.${p.key}: its meshes ${set.map((k) => p.els[k]).join(", ")} lie ${set.distance.toFixed(0)} mm from the part's others`,
          );
        }
      }
      // The figure's parts the same way.
      const sets = together(parts.map((p) => boxOf(src.data, p.els)));
      for (const set of sets.slice(1)) {
        out.push(
          `${where}: its parts ${set.map((k) => parts[k]!.key).join(", ")} lie ${set.distance.toFixed(0)} mm from the rest of the figure`,
        );
      }
    }
  }
  return out;
}

/** A mesh's box. */
function meshBox(m: Mesh): Box {
  const out: Box = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ];
  for (let t = 0; t < m.idx.length; t++) {
    const v = m.idx[t]! * 3;
    for (let i = 0; i < 3; i++) {
      out[0][i] = Math.min(out[0][i]!, m.pos[v + i]!);
      out[1][i] = Math.max(out[1][i]!, m.pos[v + i]!);
    }
  }
  return out;
}

/**
 * An Atlas figure's strays, as `strays` finds a BodyParts3D figure's:
 * each part's meshes (as drawn: its nodes', its piece, its band, its
 * lining) by their boxes, and the figure's parts, each side's.
 */
function atlasStrays(name: string, spec: FigureSpec, data: string): string[] {
  const out: string[] = [];
  for (const side of spec.sides === true
    ? (["right", "left"] as const)
    : [null]) {
    const one = side === null ? spec : oneSide(spec, side);
    const where = `${name}${side === null ? "" : ` (${side})`}`;
    const parts = partsOf(name, one, data)
      .parts.filter((p) => p.spec.system !== "context")
      .map((p) => ({
        key: p.spec.key,
        boxes: p.meshes.filter((m) => m.idx.length > 0).map(meshBox),
      }))
      .filter((p) => p.boxes.length > 0);
    for (const p of parts) {
      for (const set of together(p.boxes).slice(1)) {
        out.push(
          `${where}.${p.key}: ${set.length} of its meshes lie ${set.distance.toFixed(0)} mm from the part's others`,
        );
      }
    }
    const merged = parts.map((p): Box => [
      [0, 1, 2].map((i) => Math.min(...p.boxes.map((b) => b[0][i]!))),
      [0, 1, 2].map((i) => Math.max(...p.boxes.map((b) => b[1][i]!))),
    ]);
    for (const set of together(merged).slice(1)) {
      out.push(
        `${where}: its parts ${set.map((k) => parts[k]!.key).join(", ")} lie ${set.distance.toFixed(0)} mm from the rest of the figure`,
      );
    }
  }
  return out;
}

/**
 * Boxes in sets that lie together, linked where two come within STRAY,
 * the largest set first; each other set with its distance from the
 * largest.
 */
export function together(
  boxes: readonly Box[],
): (number[] & { distance: number })[] {
  const set = boxes.map((_, i) => i);
  const root = (i: number): number => {
    while (true) {
      if (set[i] === i) {
        return i;
      }
      i = set[i]!;
    }
  };
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (gap(boxes[i]!, boxes[j]!) <= STRAY) {
        set[root(j)] = root(i);
      }
    }
  }
  const sets = new Map<number, number[]>();
  boxes.forEach((_, i) => {
    sets.set(root(i), [...(sets.get(root(i)) ?? []), i]);
  });
  const all = [...sets.values()].sort((a, b) => b.length - a.length);
  const boxOfSet = (s: readonly number[]) =>
    s.map((i) => boxes[i]!).reduce(joinBoxes);
  return all.map((s, i) =>
    Object.assign(s, {
      distance: i === 0 ? 0 : gap(boxOfSet(s), boxOfSet(all[0]!)),
    }),
  );
}

/** A concept's meshes by its name, none for a name the source lacks. */
function meshesOfName(lists: Lists, term: string): ReadonlySet<string> {
  // As anatomy.ts draws it: never a misplaced mesh.
  return new Set(
    [...(lists.id.has(term) ? meshesOf(lists, term) : [])].filter(
      (el) => !(el in MISPLACED),
    ),
  );
}

/**
 * Concepts whose BodyParts3D term FMA has since renamed, its id the
 * same, with FMA's label, which the part's lay name follows.
 */
const RENAMED: Readonly<Record<string, string>> = {
  FMA3807: "Conus branch of right coronary artery",
};

/**
 * The FMA concepts given the Human Reference Atlas's parts, by id, each
 * with FMA's label. The atlas names its nodes by UBERON (its crosswalk,
 * node to term); each is the UBERON term's FMA cross-reference, or where
 * UBERON gives none (its lobar bronchi) or the part is more or less than
 * the node, FMA's concept for what the part's name says:
 *
 * - VH_M_bronchus (UBERON "bronchus") draws the windpipe and both main
 *   bronchi, so Trachea and Main bronchus, not Bronchus;
 * - the lobar bronchi, UBERON's of each lung with no cross-reference,
 *   are FMA's Lobar bronchus;
 * - the kidney is the left one, so its pyramids are FMA's of the left
 *   kidney, under UBERON's Renal pyramid;
 * - VH_M_hilum_of_kidney_L (UBERON "hilum of kidney") fills the renal
 *   sinus behind the hilum, so Hilum of kidney and Renal sinus;
 * - the liver's "left lobe" is the classical one, left of the falciform
 *   ligament (UBERON "liver left lateral lobe"), FMA's Lateral segment;
 *   its right lobe holds the medial segment, beside the quadrate lobe.
 */
export const ATLAS_TERMS: Readonly<Record<string, string>> = {
  FMA7393: "Tracheobronchial tree",
  FMA7394: "Trachea",
  FMA7405: "Main bronchus",
  FMA7406: "Lobar bronchus",
  FMA7407: "Segmental bronchus",
  FMA7333: "Upper lobe of right lung",
  FMA7383: "Middle lobe of right lung",
  FMA7337: "Lower lobe of right lung",
  FMA7370: "Upper lobe of left lung",
  FMA7371: "Lower lobe of left lung",
  FMA66610: "Fibrous capsule of kidney",
  FMA74285: "Outer cortex of kidney",
  FMA17633: "Renal column",
  FMA258874: "Renal pyramid of left kidney",
  FMA15622: "Renal papilla",
  FMA15610: "Hilum of kidney",
  FMA284412: "Renal sinus",
  FMA13362: "Right lobe of liver (classical)",
  FMA14500: "Medial segment of left lobe of liver",
  FMA14501: "Lateral segment of left lobe of liver",
  FMA13364: "Quadrate lobe of liver",
  FMA13365: "Caudate lobe of liver",
  FMA15823: "Falciform ligament",
  FMA14079: "Ligamentum teres of liver",
};

/**
 * The Human Reference Atlas's figures, checked: every part has FMA
 * concepts, each one of ATLAS_TERMS, whose labels are FMA's.
 */
async function checkAtlas(src: Source): Promise<string[]> {
  const out: string[] = [];
  const terms = new Map<string, string>();
  const dir = path.join(ROOT, "specs");
  for (const file of fs.readdirSync(dir).sort()) {
    const spec = JSON.parse(
      fs.readFileSync(path.join(dir, file), "utf8"),
    ) as FigureSpec;
    if (spec.glb === undefined) {
      continue;
    }
    for (const part of spec.parts) {
      const fmas = part.fma === undefined ? [] : bothSides(part.fma);
      if (fmas.length === 0) {
        out.push(`${file}: ${part.key} has no FMA concept`);
      }
      for (const fma of fmas) {
        const term = ATLAS_TERMS[fma];
        if (term === undefined) {
          out.push(`${file}: ${part.key}'s ${fma} is not in ATLAS_TERMS`);
        } else {
          terms.set(fma, term);
        }
      }
    }
  }
  out.push(...(await checkTerms(src.data, terms)));
  return out;
}

/**
 * Every figure's spec as drawn, checked: each concept's term is FMA's
 * label for its id; each part a name gives a side lies on that side, by
 * where its meshes are (BodyParts3D's +x is the body's left); and every
 * structure of the census is drawn in some figure. Returns what's wrong,
 * in words.
 */
export async function check(src: Source): Promise<string[]> {
  const out: string[] = [];
  const terms = new Map<string, string>();
  const drawn = new Set<string>();
  for (const def of FIGURES) {
    const spec = JSON.parse(
      fs.readFileSync(path.join(ROOT, "specs", `${def.name}.json`), "utf8"),
    ) as FigureSpec;
    for (const part of spec.parts) {
      if (part.system === "context") {
        continue;
      }
      const fmas = part.fma === undefined ? [] : bothSides(part.fma);
      for (const fma of fmas) {
        terms.set(fma, src.lists.name.get(fma)!);
      }
      const els = part.elements === undefined ? [] : bothSides(part.elements);
      els.forEach((el) => drawn.add(el));
      const one = part.elements !== undefined && !("right" in part.elements);
      // A side that names part of an organ (the right coronary artery,
      // the stomach's right gastric artery) is no side of the body.
      const first = one ? fmas[0] : undefined;
      const bodySide =
        first === undefined ||
        sided(src.lists.name.get(first) ?? "").side !== null;
      const named = bodySide
        ? /^(Right|Left)\b/.exec(part.name)?.[1]?.toLowerCase()
        : undefined;
      if (named !== undefined && one) {
        const box = boxOf(src.data, els);
        const x = (box[0][0]! + box[1][0]!) / 2;
        if ((named === "left") !== x > 0) {
          out.push(
            `${def.name}.${part.key}: "${part.name}" lies at x ${x.toFixed(0)} mm, on the body's ${x > 0 ? "left" : "right"}`,
          );
        }
      }
      if (part.elements !== undefined && "right" in part.elements) {
        for (const side of ["right", "left"] as const) {
          const box = boxOf(src.data, part.elements[side]);
          const x = (box[0][0]! + box[1][0]!) / 2;
          if (Math.abs(x) > 20 && (side === "left") !== x > 0) {
            out.push(
              `${def.name}.${part.key}: its ${side} lies at x ${x.toFixed(0)} mm`,
            );
          }
        }
      }
    }
  }
  for (const fma of Object.keys(RENAMED)) {
    terms.delete(fma);
  }
  out.push(...strays(src));
  out.push(...(await checkAtlas(src)));
  out.push(...(await checkTerms(src.data, terms)));
  for (const [name, c] of src.census) {
    const missed = c.structures.filter((st) =>
      st.els.every((el) => !drawn.has(el)),
    );
    if (missed.length > 0) {
      console.log(
        `${name}: ${missed.length} of ${c.structures.length} structures in no figure (${missed
          .slice(0, process.argv.includes("--all") ? undefined : 12)
          .map((st) => st.term)
          .join(
            ", ",
          )}${missed.length > 12 && !process.argv.includes("--all") ? ", …" : ""})`,
      );
    }
  }
  return out;
}

/**
 * A spec made again keeps what the generator does not know of a figure
 * from the one already there: who checked it, when and how; or is
 * checked now, where it says none.
 */
function withFacts(
  spec: FigureSpec,
  file: string,
  checking?: { by: string; at: string; how: string },
): FigureSpec {
  const had = fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as FigureSpec)
    : undefined;
  const checked =
    had?.checked ?? (checking === undefined ? undefined : [checking]);
  return { ...spec, ...(checked === undefined ? {} : { checked }) };
}

const ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "anatomy",
);

// ----- The command -------------------------------------------------------------------

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--data");
  const data =
    at >= 0
      ? args[at + 1]!
      : path.join(os.homedir(), ".vizmode", "data", "anatomy");
  const drawing = args.indexOf("--draw");
  // Who checked the figures drawn, and how, where they say none yet.
  const checkedAt = args.indexOf("--checked");
  const checking =
    checkedAt < 0
      ? undefined
      : {
          by: "VizMode's maintainers",
          at: new Date().toISOString().slice(0, 10),
          how: args[checkedAt + 1]!,
        };
  const only =
    drawing < 0
      ? []
      : args
          .slice(drawing + 1)
          .filter(
            (a, i, all) => !a.startsWith("--") && all[i - 1] !== "--checked",
          );
  const src = sourceOf(data);
  if (args.includes("--census")) {
    for (const [name, c] of src.census) {
      const tops = c.structures.filter((s) => src.wholes.get(s.id) === null);
      console.log(
        `${name}: ${c.named} concepts in its part-of regions; ${c.structures.length} structures with ${c.meshes} meshes, ${tops.length} of them tops; ${c.untyped.length} untyped (${c.untyped.join(", ")}); ${c.elsewhere.length} of other systems' tissue`,
      );
    }
    process.exit(0);
  }
  if (args.includes("--strays")) {
    const found = strays(src);
    console.log(found.length === 0 ? "no strays" : found.join("\n"));
    process.exit(found.length === 0 ? 0 : 1);
  }
  if (args.includes("--check")) {
    const problems = await check(src);
    console.log(problems.length === 0 ? "clean" : problems.join("\n"));
    process.exit(problems.length === 0 ? 0 : 1);
  }
  for (const def of FIGURES) {
    if (only.length > 0 && !only.includes(def.name)) {
      continue;
    }
    const file = path.join(ROOT, "specs", `${def.name}.json`);
    let spec = withFacts(await specOf(def, src), file, checking);
    if (drawing >= 0) {
      const figure = await drawFigure(def.name, spec, data);
      const hidden = unseen(spec, figure);
      if (hidden.length > 0) {
        spec = {
          ...spec,
          parts: spec.parts.filter((p) => !hidden.includes(p.key)),
        };
      }
      const { text, version } = writeFigure(def.name, figure, spec);
      console.log(
        `${def.name}: ${figure.parts.length} parts, ${figure.width}×${figure.height}, ${Math.round(text.length / 1024)} KB, version ${version}${hidden.length > 0 ? `; hidden: ${hidden.join(", ")}` : ""}`,
      );
    }
    fs.writeFileSync(file, `${JSON.stringify(spec, null, 2)}\n`);
  }
}
