/**
 * Figures keyed by what shows (scripts/body.ts): the vessels, airways
 * and organs, whose names and wholes are the source's own trees'.
 *
 * A structure belongs to a whole: its nearest part-of whole of the same
 * tissue, or, where the part-of tree has none (most veins), the whole
 * its is-a class names ("tributary of femoral vein" makes the femoral
 * vein the great saphenous vein's whole).
 *
 * A figure draws every structure of the regions it names, and keys what
 * a story can point at in it: a structure is a part of its own where it
 * shows large enough in that view to label, and is otherwise drawn as
 * part of its whole. So the whole body's arteries key the femoral artery
 * and fold its small branches into it, and the leg's arteries key them.
 */

import { decodeLoop } from "../../src/atlas.ts";
import type {
  Edge,
  FigureFile,
  FigureSpec,
  PartSpec,
  View,
} from "../anatomy.ts";
import { drawFigure } from "../anatomy.ts";
import type { Lists, Side } from "../bodyparts3d.ts";
import { capital, idOf, meshesOf, sided, snake } from "../bodyparts3d.ts";
import { census as bones } from "../skeleton.ts";
import type { Context, Figure, Structure } from "./common.ts";
import { isaParents, lyingSide } from "./common.ts";
import { boxOf, together } from "./strays.ts";

// ----- What a structure is made of --------------------------------------------------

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

/** A structure as these figures draw it. */
export interface Piece extends Structure {
  /** Its node in the wholes' tree (nodeId). */
  readonly id: string;
  readonly fma: string;
  readonly tissue: Tissue;
  /** Its color (colorOf). */
  readonly color: string;
}

/**
 * The structures of these systems that are of some tissue, by their
 * nodes: a chamber's cavity is a space, and none.
 */
function piecesOf(
  ctx: Context,
  systems: readonly (readonly Structure[])[],
): Map<string, Piece> {
  // The lungs' own circulation, whose blood is the other color.
  const lungs = new Set(
    [
      "pulmonary vascular system",
      "pulmonary arterial tree",
      "right lung",
      "left lung",
    ].flatMap((t) => [...meshesOf(ctx.lists, t)]),
  );
  const out = new Map<string, Piece>();
  for (const structures of systems) {
    const found = structures.flatMap((s): Piece[] => {
      const tissue = tissueOf(s.term);
      if (tissue === undefined || s.fma === null) {
        return [];
      }
      const paired = sided(s.term).side === null ? s.side : null;
      return [
        {
          ...s,
          id: nodeId(s.fma, paired),
          fma: s.fma,
          tissue,
          color: colorOf(
            tissue,
            s.els.some((el) => lungs.has(el)),
          ),
        },
      ];
    });
    for (const p of found.sort((a, b) => a.id.localeCompare(b.id))) {
      out.set(p.id, p);
    }
  }
  return out;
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
): string | null {
  const parents = isaParents(lists);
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
function wholes(
  { lists, data }: Context,
  structures: Iterable<Piece>,
): Map<string, string | null> {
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
      const w = wholeOf(lists, fma, side);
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

/**
 * Lay names, where FMA's term isn't what a patient or a doctor says, or
 * could be misread: each a pattern over the whole term and its name.
 * Every other structure is named by its term, which for a vessel or an
 * airway is what a doctor says too.
 */
const LAY: readonly (
  | readonly [RegExp, string]
  | readonly [RegExp, string, string]
)[] = [
  [/^wall of ventricle$/, "Ventricles"],
  [/^wall of (right|left) atrium$/, "$1 atrium"],
  [/^(right|left) main bronchus proper$/, "$1 main bronchus"],
  [/^(.*) bronchial tree$/, "$1 bronchus"],
  [/^epiglottis$/, "Epiglottis (the airway's lid)", "epiglottis"],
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
  /**
   * The systems beside its own whose structures it draws, by name; it is
   * filed for search under theirs too.
   */
  readonly beside?: readonly string[];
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
  /** Bones that are its anatomy, not its backdrop. */
  readonly bones?: readonly BonesDef[];
  /** The frame's edges that cut through nothing (anatomy.ts's `clear`). */
  readonly clear?: readonly Edge[];
  /** What a reader may look for and not find (anatomy.ts's `lacks`). */
  readonly lacks?: readonly string[];
  /** How it moves, if it does (anatomy.ts's `motion`). */
  readonly motion?: FigureSpec["motion"];
}

/**
 * Bones drawn as one part like any other, in bone's color, at their true
 * depth among the rest: those a figure is about, as the hyoid the larynx
 * hangs from, or the ribs the kidneys lie under.
 */
interface BonesDef {
  /** The part-of regions whose bones. */
  readonly of: readonly string[];
  readonly key: string;
  readonly name: string;
  /** Its concept, by its term. */
  readonly term: string;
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

/** What a system's figures are made from: the structures they may draw, and their wholes. */
interface Source {
  readonly ctx: Context;
  readonly pieces: ReadonlyMap<string, Piece>;
  readonly wholes: ReadonlyMap<string, string | null>;
  /** The systems the figure is filed under for search. */
  readonly filed: readonly string[];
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
  return src.ctx.lists.name.get(fmaOf(node)) ?? node.slice(PATTERN.length);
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
  s: Piece,
  terms: readonly string[],
  side: Side | null,
): boolean {
  const chain = chainOf(src, s.id).map((c) => termOf(src, c));
  return terms
    .flatMap((t0) => onSide(t0, side, src.ctx.lists))
    .some((t) => {
      if (t === "*") {
        return true;
      }
      if (chain.includes(t)) {
        return true;
      }
      const els = meshesOf(src.ctx.lists, t);
      return s.els.every((el) => els.has(el));
    });
}

/** The structures a figure draws on one side (null: a figure of both). */
function drawnOn(src: Source, def: FigureDef, side: Side | null): Piece[] {
  // A figure of both sides seen from one side draws that side's paired
  // structures and the middle's, never the far side's, which would be
  // named beside the near one's as if both faced the viewer.
  const far =
    def.sides !== true && (def.view === "right" || def.view === "left")
      ? def.view === "right"
        ? "left"
        : "right"
      : null;
  return [...src.pieces.values()].filter(
    (s) =>
      (side === null || s.lies === null || s.lies === side) &&
      (far === null || s.lies !== far) &&
      (def.tissues === undefined || def.tissues.includes(s.tissue)) &&
      (def.colors === undefined || def.colors.includes(s.color)) &&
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

/**
 * Whether a structure's middle lies in the box round a concept's
 * meshes: a vessel of the arm, which FMA makes no part of the limb.
 */
function lodged(
  src: Source,
  s: Piece,
  term: string,
  side: Side | null,
): boolean {
  const own = boxOf(src.ctx.data, s.els);
  return onSide(term, side, src.ctx.lists).some((t) => {
    const region = boxOf(src.ctx.data, meshesOf(src.ctx.lists, t));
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
  structures: readonly Piece[],
): Piece[] {
  const sets = together(structures.map((s) => boxOf(src.ctx.data, s.els))).map(
    (set) => set.map((i) => structures[i]!),
  );
  const size = (g: readonly Piece[]) => g.reduce((n, s) => n + s.els.length, 0);
  return (
    sets.find((g) => g.some((s) => s.id === node)) ??
    sets.reduce((a, b) => (size(b) > size(a) ? b : a), [])
  );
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

/** The meshes of these regions' bones. */
function bonesIn(
  src: Source,
  regions: readonly string[],
  side: Side | null,
): string[] {
  const els = new Set<string>();
  const skeleton = bones(src.ctx.lists, src.ctx.data);
  for (const r of regions.flatMap((r0) => onSide(r0, side))) {
    const region = r === "*" ? null : meshesOf(src.ctx.lists, r);
    for (const b of skeleton) {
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
  return [...els].sort();
}

/**
 * A figure's bones on one side: those drawn faint behind it all, to
 * place it by, and those that are its anatomy.
 */
function boneParts(
  src: Source,
  def: FigureDef,
  side: Side | null,
): (PartSpec & { readonly elements: readonly string[] })[] {
  return [
    ...(def.context === undefined
      ? []
      : [
          {
            key: "skeleton",
            name: "Skeleton",
            system: "context",
            behind: true,
            elements: bonesIn(src, def.context, side),
            fma: [SKELETON],
          },
        ]),
    ...(def.bones ?? []).map(({ of, key, name, term }) => {
      const fma = src.ctx.lists.id.get(term);
      if (fma === undefined) {
        throw new Error(`${def.name}: no concept is "${term}"`);
      }
      return {
        key,
        name,
        system: "bone",
        elements: bonesIn(src, of, side),
        fma: [fma],
      };
    }),
  ].filter((p) => p.elements.length > 0);
}

/** One side's structures, each drawn as a part of its own, to measure. */
async function measure(
  def: FigureDef,
  src: Source,
  side: Side | null,
): Promise<{
  side: Side | null;
  drawn: Piece[];
  shown: Map<string, Shown>;
  size: number;
}> {
  const drawn = drawnOn(src, def, side);
  const frame =
    def.frame === undefined
      ? drawn
      : drawn.filter((s) => within(src, s, def.frame!, side));
  const spec: FigureSpec = {
    title: def.title,
    view: viewOn(def.view, side),
    ...(def.width === undefined ? {} : { width: def.width }),
    ...(def.height === undefined ? {} : { height: def.height }),
    clip: {
      elements: frame.flatMap((s) => s.els),
      margin: def.margin,
      ...(def.clear === undefined ? {} : { clear: def.clear }),
    },
    parts: [
      ...drawn.map((s): PartSpec => ({
        key: s.id,
        name: s.term,
        system: s.color,
        elements: s.els,
        fma: [s.fma],
      })),
      ...boneParts(src, def, side),
    ],
  };
  const figure = await drawFigure(def.name, spec, src.ctx.data);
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
  s: Piece,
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
    for (const t of onSide(of, side, src.ctx.lists)) {
      if (within(src, s, [t], side)) {
        return { fold: f, node: idOf(src.ctx.lists, t) };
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
  drawn: readonly Piece[],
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
async function specOf(def: FigureDef, src: Source): Promise<FigureSpec> {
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
    readonly structures: Map<string, Piece[]>;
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
        system: s.color,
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
  const [near, far] = sides.map((side) => boneParts(src, def, side));
  const ossa = near!.map((p): PartSpec => ({
    ...p,
    ...(def.sides === true
      ? {
          elements: {
            right: p.elements,
            left: far!.find((q) => q.key === p.key)?.elements ?? [],
          },
        }
      : {}),
  }));
  return {
    title: def.title,
    view: def.view,
    regions: def.regions,
    systems: src.filed,
    ...(def.sides === true ? { sides: true } : {}),
    ...(def.width === undefined ? {} : { width: def.width }),
    ...(def.height === undefined ? {} : { height: def.height }),
    clip: {
      elements:
        def.sides === true
          ? { right: frames[0]!, left: frames[1]! }
          : frames[0]!,
      margin: def.margin,
      ...(def.clear === undefined ? {} : { clear: def.clear }),
    },
    parts: [...parts, ...ossa],
    ...(def.lacks === undefined ? {} : { lacks: def.lacks }),
    ...(def.motion === undefined ? {} : { motion: def.motion }),
  };
}

/**
 * A system's figures, each made when it is asked for, as it is drawn to
 * measure what shows.
 */
export function keyedFigures(
  ctx: Context,
  system: string,
  defs: readonly FigureDef[],
): Figure[] {
  return defs.map((def) => ({
    name: def.name,
    spec: async () => {
      const drawn = [system, ...(def.beside ?? [])].map((s) => ctx.system(s));
      const pieces = piecesOf(
        ctx,
        drawn.map((s) => s.structures),
      );
      return specOf(def, {
        ctx,
        pieces,
        wholes: wholes(ctx, pieces.values()),
        filed: drawn.flatMap((s) => s.systems),
      });
    },
  }));
}
