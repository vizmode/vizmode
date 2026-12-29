/**
 * Draws an anatomy figure from BodyParts3D's meshes (notebooks/anatomy.md):
 *
 *     node packages/scene/scripts/anatomy.ts <figure> [--data <dir>]
 *
 * reads anatomy/specs/<figure>.json and writes anatomy/figures/<figure>.json,
 * an asset object (src/catalog.ts, scripts/figure-asset.ts) that
 * the catalog publishes (packages/mcp's scripts/catalog.ts); its version
 * is a digest of its bytes, and a figure redrawn the same keeps it.
 * The meshes stay outside the repository, in --data (by default
 * ~/.vizmode/data/anatomy): BodyParts3D's is-a OBJ archive, unpacked into
 * bp3d-isa/isa_BP3D_4.0_obj_99/, and its concept list,
 * bp3d-lists/isa_element_parts.txt, from
 * https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html.
 * A part from another body names its own file there (PartSpec's `mesh`):
 * thyroid-totalsegmentator/s0974.ply is one mesh from the archive at
 * https://zenodo.org/records/15100852. Once taken out of the archive it
 * stays there, as BodyParts3D's files do, since every redraw needs it;
 * the archive itself need not.
 *
 * A figure is one view of a set of named parts. Each part is the meshes
 * of the concepts its spec names: a concept names its meshes, and a
 * mesh's own name is its most specific concept, the one with the fewest
 * meshes. The parts' triangles are drawn, depth-tested, into one label
 * image, so each pixel holds the frontmost part; the image is cut to a
 * box around the parts the spec's clip names, so a vessel that runs on
 * ends square. Each part's visible region is traced into loops, then
 * simplified and smoothed into closed paths. Its surface's light, from
 * the depth image's slope, lit from the upper left and front and
 * smoothed within the part, is banded into shadow and light, each traced
 * into a path of its own within the part.
 *
 * A figure of a paired part, a knee or a hip, is drawn for each side,
 * each from that side's own meshes, never one mirrored. A joint, which
 * BodyParts3D has no mesh for, is what shows of its bones' surfaces
 * where they face each other across the gap its cartilage fills.
 *
 * Coordinates are the image's pixels, y down; the component maps them
 * into the scene.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Course, JoinedRun } from "./course.ts";
import { joined, stopped, tubeOf } from "./course.ts";
import { coreOf, gapIn, partedAt, rimOf, sleeveOf } from "./bounded.ts";
import { recordDrawn } from "./drawn.ts";
import type { Layer, MotionName } from "./motion.ts";
import { motionOf } from "./motion.ts";
import { figureAsset } from "./figure-asset.ts";
import {
  artCells,
  type Cell,
  cellsOf,
  findById,
  labelSvg,
  parseSvg,
  rasterLabels,
  viewBoxOf,
} from "./illustration.ts";
import { successor, writeSuccessor } from "./published.ts";
import { LEAST_SHARE } from "./shown.ts";
import type { FigureMotion } from "../src/figure.ts";

/** One part of a figure, as its spec names it. */
export interface PartSpec {
  /** Its key, the part a story names: "left_ventricle". Never changes. */
  readonly key: string;
  /** What a patient calls it: "Left ventricle". */
  readonly name: string;
  /** How it is colored: muscle, artery, vein, and so on (anatomy.ts). */
  readonly system: string;
  /**
   * BodyParts3D concepts, by their exact English names. In a figure
   * drawn for each side, "{side}" in a name is "right" or "left":
   * "{side} femur".
   */
  readonly concepts?: readonly string[];
  /**
   * BodyParts3D meshes by their file ids ("FJ3211"), for a mesh its
   * lists name only by its class ("intervertebral disk"), or a part
   * made of chosen meshes: its FMA concepts are then given (`fma`). By
   * side, `{"right": […], "left": […]}`, in a figure drawn for each.
   */
  readonly elements?:
    | readonly string[]
    | { readonly right: readonly string[]; readonly left: readonly string[] };
  /**
   * Drawn only where no other part is, behind them all: the skeleton,
   * faint, behind an organ system, to place its organs by, never in
   * front of them as the ribs would be.
   */
  readonly behind?: boolean;
  /**
   * For a figure drawn from a glTF model (FigureSpec's `glb`), the
   * model's nodes this part is, each with every mesh beneath it; by
   * side, `{"right": […], "left": […]}`, in a figure drawn for each
   * from each side's own model.
   */
  readonly nodes?: Sided<readonly string[]>;
  /**
   * One piece of its meshes, where they are pieces apart: the one
   * nearest the body's midline (FigureSpec's `midline`), or farthest
   * from it. The Atlas's knee holds both menisci as one mesh of two
   * pieces, the medial and the lateral.
   */
  readonly piece?: "medial" | "lateral";
  /**
   * Only its triangles whose middle lies above this height (mm, the
   * source's z): a bone's end, as the tibia's top is seen from above
   * without its shaft, which a leg leaning in the model would show
   * beyond it. By side, in a figure drawn for each.
   */
  readonly above?: Sided<number>;
  /**
   * One strand of a mesh that parts into several: of its triangles below
   * this height (mm, the source's z), the connected piece nearest `by`.
   * A deep flexor of the fingers is one mesh from the forearm to four
   * fingertips, and a finger's figure draws its own tendon alone.
   */
  readonly strand?: {
    readonly below: number;
    readonly by: readonly [number, number, number];
  };
  /**
   * Its meshes lifted this far (mm) off the surface they lie on, outward
   * from their middle: the Atlas's femoral cartilage is a patch cut from
   * its femur's own surface, which the femur's mesh also holds, and
   * drawn where it lies the two would fight for each pixel.
   */
  readonly lift?: number;
  /**
   * Its meshes moved by this much (mm, the source's frame), after any
   * lift and before a lining of it is found: a correction to the
   * source, where a part lies where an illustration must not have it,
   * as the Atlas's kneecap stands off its femur's groove. Said in the
   * notebook wherever used. By side, in a figure drawn for each.
   */
  readonly shift?: Sided<readonly [number, number, number]>;
  /**
   * BodyParts3D's meshes drawn this many times their size, about a point
   * (mm, the source's frame): the pituitary gland is a centimeter across,
   * and in a figure from the head to the kidneys what passes through it
   * would be too small to see. The part's name says so, and its
   * asset (src/catalog.ts's `enlarged`). A part laid by landmark is laid
   * at that size already, and this only says it is.
   */
  readonly enlarged?: {
    readonly by: number;
    readonly about: readonly [number, number, number];
  };
  /**
   * A band the source has no mesh for, swept along `path` (mm, the
   * source's frame, as the meshes are read): an ellipse `width` across
   * along `across`, `thickness` through, closed at its ends. A
   * ligament or tendon the Atlas marks only where it attaches is drawn
   * this way between its attachments (scripts/body/knee.ts says how
   * each is found). By side, in a figure drawn for each.
   */
  readonly band?: Sided<Band>;
  /**
   * A structure the source has no mesh for, laid through landmarks of
   * the meshes it has, as anatomy texts describe its course
   * (scripts/course.ts): a nerve, a vessel, a ligament. Its asset says
   * it is laid.
   */
  readonly course?: Course;
  /**
   * Laid bare: drawn over whatever is in front of it, for what runs
   * inside the walls a figure cuts, as a textbook draws the heart's
   * conduction system on the cut heart.
   */
  readonly bare?: boolean;
  /**
   * False for a part drawn and not offered (src/catalog.ts's AssetPart),
   * beyond those a reader can't see, which figure-asset.ts finds.
   */
  readonly offered?: false;
  /**
   * A sheet over part `of`'s surface where it lies within `within` mm
   * of `nodes`' meshes, or where it faces `toward` (a direction, the
   * source's frame): an articular cartilage the source does not model,
   * on the surface that faces the joint. The model's nodes are read
   * whether drawn or not, so a tibia's facing the femur is found in a
   * figure that leaves the femur out. Lifted half a millimeter off its
   * bone so it shows in front of it.
   */
  readonly lines?: {
    readonly of: string;
    readonly nodes?: Sided<readonly string[]>;
    readonly within?: number;
    readonly toward?: readonly [number, number, number];
    /** How square to `toward` the surface faces: the cosine, 0.5 unless said. */
    readonly cos?: number;
  };
  /**
   * Only the half of its meshes on this side of the body's midline
   * (FigureSpec's `midline`), triangle by triangle: for one mesh that
   * holds both sides, as BodyParts3D's outer ears are one mesh.
   */
  readonly half?: "right" | "left";
  /**
   * FMA concepts given, for a part no mesh is (a joint), or by side,
   * `{"right": […], "left": […]}`, in a figure drawn for each.
   */
  readonly fma?:
    | readonly string[]
    | { readonly right: readonly string[]; readonly left: readonly string[] };
  /**
   * A mesh from another body, for a part BodyParts3D has none of: a
   * binary PLY file in the data directory, from a source in SOURCES,
   * set into BodyParts3D's body. `axes` says which of the file's axes
   * each of BodyParts3D's x, y and z is ("-y": the file's y, reversed),
   * `scale` how many millimeters one of the file's units is, and `at`
   * where the file's origin goes. How each was fitted is the notebook's.
   */
  readonly mesh?: {
    readonly file: string;
    readonly source: string;
    readonly axes: readonly [string, string, string];
    readonly scale: number;
    readonly at: readonly [number, number, number];
  };
  /**
   * A joint, where the parts it names meet: what shows of each one's
   * surface within `within` millimeters of another's. BodyParts3D has
   * no joint's cartilage, capsule or ligaments, but its bones keep the
   * gap the cartilage fills, a few millimeters, so where they face
   * across it is where the joint is.
   */
  readonly meet?: {
    readonly parts: readonly string[];
    readonly within: number;
    /**
     * Only these pairs of its parts meet here, where its parts touch
     * elsewhere too: the ankle is the talus against the tibia and the
     * fibula, not the two against each other. Every pair unless said.
     */
    readonly pairs?: readonly (readonly [string, string])[];
  };
  /**
   * The space the part it names closes round, seen down it: the widest
   * gap that part's drawing leaves, as a vertebra's canal is the hole in
   * its ring. No mesh is of a space, and its edge is the bone's own.
   * Whatever else the figure draws there lies in it, and covers it.
   */
  readonly ringed?: string;
  /**
   * The middle of the part `of`, as the figure shows it: `share` of it,
   * the farthest in from its edge, so what is left is a ring as thick on
   * every side. A disk's soft center has no mesh in a source whose disks
   * are each one solid, and its edge follows the ring's.
   */
  readonly inside?: {
    readonly of: string;
    readonly share: number;
    /** The texts it is taken from, as a course's are. */
    readonly after: readonly string[];
  };
  /**
   * What lies close round the outside of the parts `of`, `by` mm thick,
   * wherever nothing else is drawn: the pleura round a lung, which has
   * the lung's own shape.
   */
  readonly round?: {
    readonly of: readonly string[];
    readonly by: number;
    readonly after: readonly string[];
    /**
     * Parts it is drawn over too, round the whole of `of` as drawn behind
     * them: a joint's capsule, round the fluid it holds, seen where it
     * fastens across the bones, which show within it.
     */
    readonly over?: readonly string[];
  };
  /**
   * A sheet from one edge to another, as a joint's capsule runs from the
   * socket's rim to the neck of the bone in it: rings of points, each as
   * many, from the first edge to the last, every one found on the bones
   * or over them.
   */
  readonly sleeve?: {
    readonly rings: Sided<
      readonly (readonly (readonly [number, number, number])[])[]
    >;
    readonly after: readonly string[];
  };
  /**
   * What of its meshes lies above this height (mm, the source's z), or
   * below it, cut straight across: the rectum and the anal canal are one
   * mesh, and the pelvic floor's sling is where the one becomes the other.
   */
  readonly parted?: {
    readonly at: number;
    readonly keep: "above" | "below";
    /** The texts its height is from, when no mesh gives it. */
    readonly after?: readonly string[];
  };
  /**
   * For a figure drawn from an illustration (FigureSpec's `svg`), the
   * ids of its `Crosswalk` groups or shapes this part is, as the Atlas's
   * catalog names them (`svg_group_id`, `svg_id`; "_x5F_" read as "_").
   */
  readonly groups?: readonly string[];
  /**
   * For a figure drawn from an illustration, the art's shapes this part
   * is, by their fill, lower case ("#f7edef"): a structure the catalog
   * maps no group to, as the blood in a capillary or the space inside
   * Bowman's capsule. Drawn behind every part that names `groups`.
   */
  readonly fills?: readonly string[];
  /**
   * Only the art inside this box of the illustration, in its own units:
   * [left, top, right, bottom].
   */
  readonly box?: readonly [number, number, number, number];
  /** A cell type's Cell Ontology ids ("CL:0000182"). */
  readonly cl?: readonly string[];
  /**
   * The UBERON ids the Atlas's catalog maps the part's groups to, which
   * `fma` is checked against: UBERON's cross-reference to FMA.
   */
  readonly uberon?: readonly string[];
}

/** A value given once, or for each side of a figure drawn for each. */
export type Sided<T> = T | { readonly right: T; readonly left: T };

/** A band swept along a path (PartSpec's `band`). */
export interface Band {
  readonly path: readonly (readonly [number, number, number])[];
  readonly width: number;
  /** Its width at the path's end, narrowing toward it; `width` unless said. */
  readonly end?: number;
  readonly thickness: number;
  readonly across: readonly [number, number, number];
  /**
   * The part it attaches to at its path's start and at its end, by key,
   * each followed by the parts that lie on it there (its cartilage),
   * which it may meet instead; empty where it runs on past the figure (a
   * tendon into its muscle). Every figure that draws it is checked to
   * show it meeting each, where the attachment is in view (drawSide).
   */
  readonly ends?: readonly [readonly string[], readonly string[]];
}

/** How near (mm) a band, as drawn, must come to each part it attaches to. */
export const ATTACH = 2.5;

/** One side's value of a sided one. */
export function onSide<T>(v: Sided<T>, side: "right" | "left"): T {
  return typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    "right" in v &&
    "left" in v
    ? (v as { right: T; left: T })[side]
    : v;
}

/** Whether a sided value is given by side. */
export function bySide<T>(v: Sided<T> | undefined): boolean {
  return (
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    "right" in v &&
    "left" in v
  );
}

/** The views a figure is drawn from (FigureSpec's view). */
export type View =
  | "front"
  | "back"
  | "left"
  | "right"
  | "top"
  | "bottom"
  | "lateral"
  | "medial"
  | "illustration";

/** An edge of a figure's frame, as it is seen. */
export type Edge = "left" | "right" | "top" | "bottom";

/** The room left past what an edge is cleared of, at most (mm). */
const CLEAR_GAP = 15;

/** How near an edge a part reads as cut by it (mm). */
const CLEAR_TOUCH = 3;

export interface FigureSpec {
  readonly title: string;
  /**
   * front, back, left (the body's left toward the viewer), right, or
   * top, from above with the body's front up the image, as a skull or a
   * vertebra is drawn from above, and its right on the viewer's right;
   * bottom, from below, front up, its right on the viewer's left, as the
   * skull's base is drawn; or, in a figure drawn for each side, lateral, that side's outer
   * face toward the viewer (right for the right knee, left for the
   * left), or medial, its inner face.
   */
  readonly view: View;
  /** The body's regions it shows, for search: "thorax", "lower limb". */
  readonly regions?: readonly string[];
  /** The body's systems it shows, for search: "cardiovascular". */
  readonly systems?: readonly string[];
  /**
   * The parts the figure is of, by key, where it draws others only to
   * show where these lie: the thyroid gland, on the windpipe and the
   * larynx. The rest are its setting, and a search for them finds the
   * figures that are of them (src/catalog.ts). Left out, the figure is
   * of all it draws.
   */
  readonly subject?: readonly string[];
  /**
   * What a reader may look for in the figure and not find, as its source
   * has no mesh for it, or it was left out to show the rest: each a noun
   * phrase, "the parotid gland" (src/catalog.ts).
   */
  readonly lacks?: readonly string[];
  /**
   * What was read for how the figure moves, by its ids in
   * src/sources.ts, credited after the meshes' own sources.
   */
  readonly cites?: readonly string[];
  /**
   * Who checked the figure, when and how, as its asset's provenance
   * says (src/catalog.ts); a figure no one has checked is a draft.
   */
  readonly checked?: readonly {
    readonly by: string;
    readonly at: string;
    readonly how: string;
  }[];
  /**
   * Why the figure is no longer offered, and since when: its asset
   * stands "retired", so search and a new story's names pass it by,
   * while a story that drew it keeps its version (notebooks/assets.md).
   */
  readonly retired?: { readonly at: string; readonly why: string };
  /**
   * Drawn twice, the body's right and its left, each from that side's
   * own meshes ("{side}" in a concept's name), never one mirrored: a
   * body is not symmetric, and a mirror would draw one side's bone as
   * the other's. The right is the figure's own, the left its `left`.
   */
  readonly sides?: boolean;
  readonly parts: readonly PartSpec[];
  /**
   * The meshes of the parts a generator asked for and the drawing found
   * hidden behind others, which it left out: the census's reason
   * (scripts/body.ts). Drawing ignores it.
   */
  readonly hidden?: readonly string[];
  /**
   * Cut the figure to the box round these parts, widened by margin (mm).
   * A joint's part (`meet`) frames where its parts meet; `concepts`
   * frame the box by meshes the figure doesn't draw, as the eye frames
   * its socket. `window` keeps a piece of that box, as fractions of it
   * from its left and its top ([left, top, right, bottom]), to show a
   * detail of a ring, as the eye's drainage angle at its top.
   *
   * An edge of `clear` cuts through nothing: where the box would cut a
   * part there, it moves out past all of the parts that lie between its
   * other edges. So a limb's bone that runs on past the figure is cut
   * across, by the edge its length meets, never down its length.
   */
  readonly clip?: {
    readonly parts?: readonly string[];
    readonly concepts?: readonly string[];
    /** Meshes that frame it, by file id; by side in a figure drawn for each. */
    readonly elements?:
      | readonly string[]
      | { readonly right: readonly string[]; readonly left: readonly string[] };
    readonly margin: number;
    readonly clear?: readonly Edge[];
    readonly window?: readonly [number, number, number, number];
    /**
     * Room past the margin (mm), for what moves there, in a view from a
     * side; less than 0 cuts in.
     */
    readonly room?: Readonly<
      Partial<Record<"top" | "bottom" | "front" | "back", number>>
    >;
    /**
     * How far short of the frame a part it would cut stops (mm): a bone
     * that turns needs the room, as its cut end's corners swing past where
     * the cut was.
     */
    readonly inset?: number;
  };
  /** How it moves, if it does, by its motion's name (motion.ts). */
  readonly motion?: MotionName;
  /**
   * What its motion takes through it that is no part of the body, as a
   * mouthful of food: drawn as a part is, and filed with the motion.
   */
  readonly carries?: readonly PartSpec[];
  /** The image's width in pixels; 1000 unless said. */
  readonly width?: number;
  /**
   * The image's height in pixels, in place of its width, for a figure
   * much taller than it is wide, as a skeleton from the side.
   */
  readonly height?: number;
  /**
   * A Human Reference Atlas glTF model to draw from instead of
   * BodyParts3D, by its path under the data directory
   * ("hra-lung/3d-vh-m-lung.glb"), or several of one body's models,
   * which the Atlas places in that body's one frame (the uterus, the
   * tubes and the ovaries); its parts name `nodes`.
   */
  readonly glb?: Sided<string | readonly string[]>;
  /**
   * A cutaway: these parts are cut by a plane square to the view, `at`
   * of the way into them from the front (0.5, halfway), and what lies in
   * front of it is taken away. Where the plane passes through a part's
   * solid, its cut face shows (FigureFile's `section`).
   */
  readonly cut?: {
    readonly parts: readonly string[];
    readonly at: number;
    /**
     * The plane's depth in millimeters, in place of `at`: along the
     * view's axis toward the viewer, in the source's frame (for a view
     * from the left, BodyParts3D's x, toward the body's left), as a cut
     * down the body's midline needs.
     */
    readonly plane?: Sided<number>;
    /**
     * A part's own plane, by its key, in place of the figure's: the
     * lumbar spine curves, so no one plane takes the arch off every
     * vertebra and leaves its body.
     */
    readonly planes?: Readonly<Record<string, number>>;
    /**
     * Parts whose half in front of the plane is taken away with no cut
     * face: a mesh that isn't closed, as a nerve the model ends short,
     * has no inside to show, and asking for one paints across the
     * figure.
     */
    readonly drop?: readonly string[];
    /**
     * Cut parts that show only their cut face: a shell, as the skin,
     * whose inside, seen beyond the plane, would fill the spaces it
     * holds.
     */
    readonly edge?: readonly string[];
    /**
     * A dropped part that is a vessel's whole, by what it holds: within
     * it nothing else is drawn, though the source's meshes overlap.
     */
    readonly holds?: Readonly<Record<string, readonly string[]>>;
  };
  /**
   * A section's own view, in place of `view`: square to the plane
   * through the centers of `through`'s first two parts and the point of
   * the third farthest from them (the apex), its front toward the
   * body's front, up from that point toward the other two. A cut then
   * lies in that plane, `at` millimeters toward the viewer.
   */
  readonly section?: {
    readonly through: readonly [string, string, string];
    /** The one mesh of a part whose center stands for it, by its place. */
    readonly mesh?: Readonly<Record<string, number>>;
  };
  /**
   * Where the body's midline lies across (mm, the source's x), which
   * parts' `half` keeps to one side of: BodyParts3D's halves meet at
   * about −0.66 mm. 0 unless said.
   */
  readonly midline?: number;
  /**
   * A Human Reference Atlas 2D illustration (a functional tissue unit)
   * to draw from instead of a 3D model, by its path under the data
   * directory ("hra-ftu/2d-ftu-kidney-nephron.svg"); its parts name
   * `groups` and `fills`, and its view is "illustration". Its `clip`
   * margin is in the illustration's own units.
   */
  readonly svg?: string;
  /** The unit's id in the Atlas's catalog, which its parts are checked against. */
  readonly unit?: string;
  /**
   * The piece of an illustration drawn, in its own units, [left, top,
   * right, bottom], in place of the box round the parts: one inset of
   * several, as the liver lobule's.
   */
  readonly frame?: readonly [number, number, number, number];
  /**
   * The art's fills that are left empty, as a tubule's lumen or the
   * labels' text. Every other fill no part claims (outlines, nuclei,
   * shading) goes to the part beside it, as far as SEAM_REACH, so
   * neighbors meet with no gap where the illustration drew a line.
   */
  readonly holes?: readonly string[];
}

/** A figure as the component draws it. */
export interface FigureFile extends FigureSide {
  readonly name: string;
  readonly title: string;
  readonly view: string;
  /** Where its meshes came from, which says whom a story credits. */
  readonly source: Source;
  /**
   * A figure drawn for each side: the left, with the same parts by key.
   * The figure's own size and parts are the right's.
   */
  readonly left?: FigureSide;
}

/** One side's drawing of a figure. */
export interface FigureSide {
  readonly width: number;
  readonly height: number;
  /** How long a pixel is, in millimeters, where the source says. */
  readonly unit?: number;
  /** How it moves, for one that does. */
  readonly motion?: FigureMotion;
  readonly parts: readonly {
    readonly key: string;
    readonly name: string;
    readonly system: string;
    readonly fma: readonly string[];
    /** Its outline's loops, encoded (encode); holes are loops too. */
    readonly d: readonly string[];
    readonly shadow: readonly string[];
    readonly light: readonly string[];
    /** Where a cutaway's plane cuts it, its cut face's loops. */
    readonly section?: readonly string[];
    /** A cell type's Cell Ontology ids, for an illustration's part. */
    readonly cl?: readonly string[];
  }[];
}

type Pt = [number, number];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "anatomy");

// ----- Meshes ----------------------------------------------------------------

/** Each mesh's own concept, by its file id, from the is-a list. */
function meshNames(
  listFile: string,
): Map<string, { fma: string; name: string }> {
  const rows = fs
    .readFileSync(listFile, "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((l) => l.split("\t") as [string, string, string]);
  const size = new Map<string, number>();
  for (const [c] of rows) {
    size.set(c, (size.get(c) ?? 0) + 1);
  }
  const best = new Map<string, { fma: string; name: string; n: number }>();
  for (const [c, name, el] of rows) {
    const n = size.get(c)!;
    const b = best.get(el);
    if (b === undefined || n < b.n) {
      best.set(el, { fma: c, name, n });
    }
  }
  return best;
}

export interface Mesh {
  readonly pos: Float64Array;
  readonly idx: Uint32Array;
}

/**
 * Every concept BodyParts3D's element lists name, is-a and part-of
 * (bp3d-lists/partof_element_parts.txt, where it has been downloaded),
 * with its FMA id and every mesh it has. Every part-of mesh is also in
 * the is-a archive.
 */
let concepts: Map<string, { fma: string; els: string[] }> | null = null;

/**
 * BodyParts3D's meshes that lie where their concept is not, by file id:
 * drawn, each would be named for a place it isn't. No figure draws them.
 * Found by body.ts's `--strays`, each checked by where its box lies.
 */
export const MISPLACED: Readonly<Record<string, string>> = {
  // The right anterior segmental (pulmonary) artery's two meshes lie
  // beside the right kidney, 20 cm below the lung.
  FJ2041: "right anterior segmental artery",
  FJ2044: "right anterior segmental artery",
  // One of the right fibular vein's three meshes lies in the left thigh,
  // 30 cm from the others, which run down the right calf.
  FJ2190: "right fibular vein",
  // Named for the hand's deep palmar venous arch, these two lie in the
  // soles of the feet, one in each.
  FJ2186: "tributary of deep palmar venous arch",
  FJ2199: "tributary of deep palmar venous arch",
  // The right ascending lumbar vein's mesh lies on the body's left and
  // the left's on its right.
  FJ3589: "right ascending lumbar vein",
  FJ3493: "left ascending lumbar vein",
};

function listed(data: string): Map<string, { fma: string; els: string[] }> {
  if (concepts !== null) {
    return concepts;
  }
  concepts = new Map();
  for (const list of ["isa_element_parts.txt", "partof_element_parts.txt"]) {
    const file = path.join(data, "bp3d-lists", list);
    if (!fs.existsSync(file)) {
      continue;
    }
    for (const line of fs
      .readFileSync(file, "utf8")
      .trim()
      .split("\n")
      .slice(1)) {
      const [fma, name, el] = line.split("\t") as [string, string, string];
      if (el in MISPLACED) {
        continue;
      }
      const c = concepts.get(name) ?? { fma, els: [] };
      if (!c.els.includes(el)) {
        c.els.push(el);
      }
      concepts.set(name, c);
    }
  }
  return concepts;
}

/** Every BodyParts3D mesh by the English name in its header, lowercase. */
let headers: Map<string, { file: string; fma: string }[]> | null = null;

function byHeader(data: string): Map<string, { file: string; fma: string }[]> {
  if (headers !== null) {
    return headers;
  }
  headers = new Map();
  for (const sub of [
    path.join("bp3d-isa", "isa_BP3D_4.0_obj_99"),
    path.join("bp3d-partof", "partof_BP3D_4.0_obj_99"),
  ]) {
    const dir = path.join(data, sub);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".obj"))) {
      const file = path.join(dir, f);
      // The header is the file's first lines; read only so far.
      const fd = fs.openSync(file, "r");
      const head = Buffer.alloc(1024);
      fs.readSync(fd, head, 0, 1024, 0);
      fs.closeSync(fd);
      const text = head.toString("utf8");
      const name = /^# English name : (.+)$/m.exec(text)?.[1]?.trim();
      const fma = /^# Concept ID : (\S+)$/m.exec(text)?.[1] ?? "";
      if (name === undefined) {
        continue;
      }
      const key = name.toLowerCase();
      headers.set(key, [...(headers.get(key) ?? []), { file, fma }]);
    }
  }
  return headers;
}

/** Whose meshes a figure is drawn from: BodyParts3D or the Human Reference Atlas. */
export type Source = "bodyparts3d" | "hra" | "hra_ftu";

/**
 * A glTF binary's meshes, by node name, each node's with every mesh
 * beneath it, in BodyParts3D's frame and millimeters: the Atlas's
 * models are in meters, y up and the body facing +z, its left +x
 * (checked: the left lung at +x, the heart in front of the lungs at
 * +z), where BodyParts3D has z up and y toward the back.
 */
interface Gltf {
  readonly scene?: number;
  readonly scenes: readonly { readonly nodes: readonly number[] }[];
  readonly nodes: readonly {
    readonly name?: string;
    readonly mesh?: number;
    readonly children?: readonly number[];
    readonly matrix?: unknown;
    readonly translation?: unknown;
    readonly rotation?: unknown;
    readonly scale?: unknown;
  }[];
  readonly meshes: readonly {
    readonly primitives: readonly {
      readonly attributes: { readonly POSITION: number };
      readonly indices?: number;
    }[];
  }[];
  readonly accessors: readonly {
    readonly bufferView: number;
    readonly byteOffset?: number;
    readonly componentType: number;
    readonly count: number;
    readonly type: string;
  }[];
  readonly bufferViews: readonly {
    readonly byteOffset?: number;
    readonly byteStride?: number;
  }[];
}

export function readGlb(file: string): Map<string, Mesh[]> {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`${file} is not a glTF binary`);
  }
  const jsonLength = buf.readUInt32LE(12);
  const json = JSON.parse(
    buf.subarray(20, 20 + jsonLength).toString("utf8"),
  ) as Gltf;
  const binAt = 20 + jsonLength;
  const bin = buf.subarray(binAt + 8, binAt + 8 + buf.readUInt32LE(binAt));
  const read = (index: number, kind: "position" | "index"): number[] => {
    const a = json.accessors[index];
    const view = a === undefined ? undefined : json.bufferViews[a.bufferView];
    if (a === undefined || view === undefined) {
      throw new Error(`${file}: no accessor ${index}`);
    }
    const width = ({ SCALAR: 1, VEC3: 3 } as Record<string, number>)[a.type];
    const size = (
      { 5121: 1, 5123: 2, 5125: 4, 5126: 4 } as Record<number, number>
    )[a.componentType];
    if (width === undefined || size === undefined) {
      throw new Error(`${file}: an accessor this reader can't read`);
    }
    const stride = view.byteStride ?? width * size;
    const base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out: number[] = [];
    for (let i = 0; i < a.count; i++) {
      for (let c = 0; c < width; c++) {
        const at = base + i * stride + c * size;
        out.push(
          a.componentType === 5126
            ? bin.readFloatLE(at)
            : a.componentType === 5125
              ? bin.readUInt32LE(at)
              : a.componentType === 5123
                ? bin.readUInt16LE(at)
                : bin.readUInt8(at),
        );
      }
    }
    if (kind === "position" && width !== 3) {
      throw new Error(`${file}: a position accessor is not VEC3`);
    }
    return out;
  };
  // A node's place in the model, its transform composed with its
  // parents': column-major, as glTF writes it. Most nodes have none.
  const meshOf = (index: number, m: readonly number[] | null): Mesh[] =>
    (json.meshes[index]?.primitives ?? []).map((pr) => {
      const g = read(pr.attributes.POSITION, "position");
      if (m !== null) {
        for (let i = 0; i < g.length; i += 3) {
          const [x, y, z] = [g[i]!, g[i + 1]!, g[i + 2]!];
          g[i] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
          g[i + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
          g[i + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
        }
      }
      const pos = new Float64Array(g.length);
      for (let i = 0; i < g.length; i += 3) {
        pos[i] = g[i]! * 1000;
        pos[i + 1] = -g[i + 2]! * 1000;
        pos[i + 2] = g[i + 1]! * 1000;
      }
      const idx =
        pr.indices === undefined
          ? Uint32Array.from({ length: g.length / 3 }, (_, i) => i)
          : Uint32Array.from(read(pr.indices, "index"));
      return { pos, idx };
    });
  const out = new Map<string, Mesh[]>();
  const walk = (i: number, parent: readonly number[] | null): Mesh[] => {
    const node = json.nodes[i];
    if (node === undefined) {
      throw new Error(`${file}: no node ${i}`);
    }
    const own = transformOf(node);
    const m =
      own === null ? parent : parent === null ? own : multiply(parent, own);
    const mine = [
      ...(node.mesh === undefined ? [] : meshOf(node.mesh, m)),
      ...((node.children ?? []) as number[]).flatMap((c) => walk(c, m)),
    ];
    if (typeof node.name === "string") {
      out.set(node.name, mine);
    }
    return mine;
  };
  for (const root of json.scenes[json.scene ?? 0]?.nodes ?? []) {
    walk(root, null);
  }
  return out;
}

/** Two 4×4 matrices' product, column-major. */
function multiply(a: readonly number[], b: readonly number[]): number[] {
  const out = Array.from({ length: 16 }, () => 0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) {
        out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
      }
    }
  }
  return out;
}

/**
 * A glTF node's own transform as a column-major 4×4 matrix: its
 * `matrix`, or translation × rotation × scale; null for none.
 */
export function transformOf(node: {
  readonly matrix?: unknown;
  readonly translation?: unknown;
  readonly rotation?: unknown;
  readonly scale?: unknown;
}): number[] | null {
  if (Array.isArray(node.matrix)) {
    return node.matrix as number[];
  }
  if (
    node.translation === undefined &&
    node.rotation === undefined &&
    node.scale === undefined
  ) {
    return null;
  }
  const [tx, ty, tz] = (node.translation as number[] | undefined) ?? [0, 0, 0];
  const [x, y, z, w] = (node.rotation as number[] | undefined) ?? [0, 0, 0, 1];
  const [sx, sy, sz] = (node.scale as number[] | undefined) ?? [1, 1, 1];
  // The rotation's matrix, each column scaled.
  return [
    (1 - 2 * (y! * y! + z! * z!)) * sx!,
    2 * (x! * y! + z! * w!) * sx!,
    2 * (x! * z! - y! * w!) * sx!,
    0,
    2 * (x! * y! - z! * w!) * sy!,
    (1 - 2 * (x! * x! + z! * z!)) * sy!,
    2 * (y! * z! + x! * w!) * sy!,
    0,
    2 * (x! * z! + y! * w!) * sz!,
    2 * (y! * z! - x! * w!) * sz!,
    (1 - 2 * (x! * x! + y! * y!)) * sz!,
    0,
    tx!,
    ty!,
    tz!,
    1,
  ];
}

/**
 * Every mesh read so far, by its file: a skeleton's figures draw the
 * same bones many times over, and a mesh never changes.
 */
const meshes = new Map<string, Mesh>();

/** An OBJ file's vertices and triangles. Its faces may come before its vertices. */
function readObj(file: string): Mesh {
  let mesh = meshes.get(file);
  if (mesh === undefined) {
    mesh = parseObj(file);
    meshes.set(file, mesh);
  }
  return mesh;
}

/** A binary PLY file's vertices and triangles: x, y and z as floats. */
function readPly(file: string): Mesh {
  const b = fs.readFileSync(file);
  const end = b.indexOf("end_header\n") + "end_header\n".length;
  const head = b.subarray(0, end).toString("latin1");
  const count = (what: string): number =>
    Number(new RegExp(`element ${what} (\\d+)`).exec(head)?.[1] ?? 0);
  if (!head.includes("binary_little_endian")) {
    throw new Error(`${file}: only a binary PLY is read`);
  }
  const [nv, nf] = [count("vertex"), count("face")];
  const pos = new Float64Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) {
    pos[i] = b.readFloatLE(end + i * 4);
  }
  const idx: number[] = [];
  let at = end + nv * 12;
  for (let f = 0; f < nf; f++) {
    const n = b.readUInt8(at);
    const v = Array.from({ length: n }, (_, k) =>
      b.readInt32LE(at + 1 + 4 * k),
    );
    for (let k = 1; k + 1 < n; k++) {
      idx.push(v[0]!, v[k]!, v[k + 1]!);
    }
    at += 1 + 4 * n;
  }
  return { pos, idx: Uint32Array.from(idx) };
}

/** A mesh from another body, set into BodyParts3D's (PartSpec's `mesh`). */
function placed(m: Mesh, how: NonNullable<PartSpec["mesh"]>): Mesh {
  const pick = how.axes.map((a) => {
    const k = "xyz".indexOf(a.replace("-", ""));
    if (k < 0) {
      throw new Error(`${how.file}: no axis is "${a}"`);
    }
    return [k, a.startsWith("-") ? -1 : 1] as const;
  });
  const pos = new Float64Array(m.pos.length);
  for (let i = 0; i < m.pos.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const [k, sign] = pick[j]!;
      pos[i + j] = how.at[j]! + sign * how.scale * m.pos[i + k]!;
    }
  }
  return { pos, idx: m.idx };
}

function parseObj(file: string): Mesh {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  const pos: number[] = [];
  for (const line of lines) {
    if (line.startsWith("v ")) {
      const [, x, y, z] = line.trim().split(/\s+/);
      pos.push(Number(x), Number(y), Number(z));
    }
  }
  const idx: number[] = [];
  for (const line of lines) {
    if (line.startsWith("f ")) {
      const v = line
        .trim()
        .split(/\s+/)
        .slice(1)
        .map((t) => Number(t.split("/")[0]) - 1);
      for (let k = 1; k + 1 < v.length; k++) {
        idx.push(v[0]!, v[k]!, v[k + 1]!);
      }
    }
  }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}

/**
 * A mesh's triangles on one side of the body's midline, x = at: the
 * body's right is BodyParts3D's −x. A triangle goes by its middle.
 */
export function halfOf(m: Mesh, side: "right" | "left", at: number): Mesh {
  const idx: number[] = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const x =
      (m.pos[m.idx[t]! * 3]! +
        m.pos[m.idx[t + 1]! * 3]! +
        m.pos[m.idx[t + 2]! * 3]!) /
      3;
    if (x < at === (side === "right")) {
      idx.push(m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!);
    }
  }
  return { pos: m.pos, idx: Uint32Array.from(idx) };
}

/**
 * A mesh of the vertices its triangles use, alone: a mesh cut down to
 * some of its triangles frames the figure by what it keeps.
 */
function compact(pos: ArrayLike<number>, idx: readonly number[]): Mesh {
  const at = new Map<number, number>();
  const out: number[] = [];
  const kept = idx.map((i) => {
    let j = at.get(i);
    if (j === undefined) {
      j = out.length / 3;
      at.set(i, j);
      out.push(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    }
    return j;
  });
  return { pos: Float64Array.from(out), idx: Uint32Array.from(kept) };
}

/** A mesh moved by `by` (mm). */
export function shifted(m: Mesh, by: readonly number[]): Mesh {
  return {
    pos: Float64Array.from(m.pos, (x, i) => x + by[i % 3]!),
    idx: m.idx,
  };
}

/** A mesh so many times its size about a point (mm). */
export function enlargedOf(
  m: Mesh,
  { by, about }: NonNullable<PartSpec["enlarged"]>,
): Mesh {
  return {
    pos: Float64Array.from(
      m.pos,
      (x, i) => about[i % 3]! + by * (x - about[i % 3]!),
    ),
    idx: m.idx,
  };
}

/** A mesh's triangles whose middle lies above z = at. */
export function aboveOf(m: Mesh, at: number): Mesh {
  const idx: number[] = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const z =
      (m.pos[m.idx[t]! * 3 + 2]! +
        m.pos[m.idx[t + 1]! * 3 + 2]! +
        m.pos[m.idx[t + 2]! * 3 + 2]!) /
      3;
    if (z > at) {
      idx.push(m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!);
    }
  }
  return compact(m.pos, idx);
}

/**
 * The pieces meshes lie in: their vertices welded where they meet, their
 * triangles joined, each piece with the sum of its corners' x and their
 * count.
 */
function piecesOf(ms: readonly Mesh[]): {
  pos: number[];
  pieces: { x: number; n: number; tris: number[] }[];
} {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const m of ms) {
    const base = pos.length / 3;
    pos.push(...m.pos);
    for (const i of m.idx) {
      idx.push(base + i);
    }
  }
  const weld = new Map<string, number>();
  const id = Array.from({ length: pos.length / 3 }, (_, i) => {
    const k = `${pos[i * 3]!.toFixed(4)},${pos[i * 3 + 1]!.toFixed(4)},${pos[i * 3 + 2]!.toFixed(4)}`;
    if (!weld.has(k)) {
      weld.set(k, weld.size);
    }
    return weld.get(k)!;
  });
  const up = Array.from({ length: weld.size }, (_, i) => i);
  const root = (x: number): number => {
    while (up[x] !== x) {
      up[x] = up[up[x]!]!;
      x = up[x]!;
    }
    return x;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const a = root(id[idx[t]!]!);
    up[root(id[idx[t + 1]!]!)] = a;
    up[root(id[idx[t + 2]!]!)] = a;
  }
  const pieces = new Map<number, { x: number; n: number; tris: number[] }>();
  for (let t = 0; t < idx.length; t += 3) {
    const r = root(id[idx[t]!]!);
    const piece = pieces.get(r) ?? { x: 0, n: 0, tris: [] };
    for (let k = 0; k < 3; k++) {
      piece.x += pos[idx[t + k]! * 3]!;
      piece.n++;
    }
    piece.tris.push(idx[t]!, idx[t + 1]!, idx[t + 2]!);
    pieces.set(r, piece);
  }
  return { pos, pieces: [...pieces.values()] };
}

/**
 * One piece of meshes that lie in pieces apart (PartSpec's `piece`): the
 * piece whose middle lies nearest the midline, x = at (medial), or
 * farthest from it (lateral).
 */
export function pieceOf(
  ms: readonly Mesh[],
  which: "medial" | "lateral",
  at: number,
): Mesh {
  const { pos, pieces } = piecesOf(ms);
  const ranked = pieces.sort(
    (a, b) => Math.abs(a.x / a.n - at) - Math.abs(b.x / b.n - at),
  );
  if (ranked.length < 2) {
    throw new Error(`a part's ${which} piece: its meshes are one piece`);
  }
  const chosen = which === "medial" ? ranked[0]! : ranked[ranked.length - 1]!;
  return compact(pos, chosen.tris);
}

/** One strand of a mesh that parts into several (PartSpec's `strand`). */
export function strandOf(
  m: Mesh,
  { below, by }: { below: number; by: readonly [number, number, number] },
): Mesh {
  const { pos, pieces } = piecesOf([
    {
      pos: m.pos,
      idx: m.idx.filter((_, i) => {
        const t = i - (i % 3);
        const z = [0, 1, 2].reduce(
          (s, k) => s + m.pos[m.idx[t + k]! * 3 + 2]!,
          0,
        );
        return z / 3 < below;
      }),
    },
  ]);
  const far = (tris: readonly number[]) =>
    tris.reduce(
      (d, i) =>
        Math.min(d, Math.hypot(...by.map((c, k) => pos[i * 3 + k]! - c))),
      Infinity,
    );
  const [nearest] = pieces
    .map(({ tris }) => ({ tris, d: far(tris) }))
    .sort((a, b) => a.d - b.d);
  if (nearest === undefined) {
    throw new Error(`a strand: its mesh has nothing below ${below}`);
  }
  return compact(pos, nearest.tris);
}

/**
 * A band along its path (PartSpec's `band`), in the one shape a laid
 * ligament has (course.ts's `tubeOf`): flat, and spread on the bone at
 * each end it attaches by.
 */
export function bandMesh(band: Band): Mesh {
  const held = (end: 0 | 1) => (band.ends?.[end].length ?? 0) > 0;
  return tubeOf({
    through: band.path.map((at) => ({ is: "", at })),
    width: band.width,
    ...(band.end === undefined ? {} : { end: band.end }),
    flat: band.thickness / band.width,
    across: band.across,
    band: true,
    stops: { start: held(0), finish: held(1) },
  });
}

/**
 * The sheet lining a mesh (PartSpec's `lines`): its triangles within
 * `within` of `near`'s surface, or facing `toward`, or all of them
 * where neither is given, each vertex lifted `by` mm off it, outward,
 * away from the mesh's middle.
 */
export function liningOf(
  m: Mesh,
  near: ((p: readonly number[]) => number) | null,
  within: number,
  toward: readonly [number, number, number] | undefined,
  cos: number,
  by = 0.5,
): Mesh {
  const n = m.pos.length / 3;
  const c = [0, 1, 2].map((k) => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      s += m.pos[i * 3 + k]!;
    }
    return s / n;
  });
  const idx: number[] = [];
  const lift = new Float64Array(n * 3);
  for (let t = 0; t < m.idx.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = m.idx[t + k]!;
      return [m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!];
    });
    const e1 = [0, 1, 2].map((k) => v[1]![k]! - v[0]![k]!);
    const e2 = [0, 1, 2].map((k) => v[2]![k]! - v[0]![k]!);
    let nn = [
      e1[1]! * e2[2]! - e1[2]! * e2[1]!,
      e1[2]! * e2[0]! - e1[0]! * e2[2]!,
      e1[0]! * e2[1]! - e1[1]! * e2[0]!,
    ];
    const len = Math.hypot(...nn) || 1;
    nn = nn.map((x) => x / len);
    const mid = [0, 1, 2].map((k) => (v[0]![k]! + v[1]![k]! + v[2]![k]!) / 3);
    // Outward, away from the mesh's middle.
    if (nn.reduce((s, x, k) => s + x * (mid[k]! - c[k]!), 0) < 0) {
      nn = nn.map((x) => -x);
    }
    const keep =
      near !== null
        ? near(mid) <= within
        : toward === undefined ||
          nn.reduce((s, x, k) => s + x * toward[k]!, 0) /
            (Math.hypot(...toward) || 1) >=
            cos;
    if (keep) {
      idx.push(m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!);
      for (let k = 0; k < 3; k++) {
        for (let q = 0; q < 3; q++) {
          lift[m.idx[t + k]! * 3 + q]! += nn[q]!;
        }
      }
    }
  }
  // Each vertex along the mean of its kept triangles' normals.
  for (let i = 0; i < n; i++) {
    const len = Math.hypot(lift[i * 3]!, lift[i * 3 + 1]!, lift[i * 3 + 2]!);
    for (let q = 0; q < 3 && len > 0; q++) {
      lift[i * 3 + q]! /= len;
    }
  }
  return compact(
    Float64Array.from(m.pos, (x, i) => x + lift[i]! * by),
    idx,
  );
}

// ----- Tracing ----------------------------------------------------------------

/**
 * Closed contours of a mask: the boundary edges of its pixels, oriented
 * with the inside on the left, chained into loops. Where pixels touch
 * only at a corner, two edges leave the same point; the walk takes the
 * left turn first, so corner-touching pixels make separate loops.
 */
export function contours(mask: Uint8Array, W: number, H: number): Pt[][] {
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= W || y >= H ? 0 : mask[y * W + x]!;
  const key = (x: number, y: number) => y * (W + 1) + x;
  const out = new Map<number, Pt[]>();
  const add = (a: Pt, b: Pt) => {
    const k = key(a[0], a[1]);
    const list = out.get(k);
    if (list === undefined) {
      out.set(k, [b]);
    } else {
      list.push(b);
    }
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!at(x, y)) {
        continue;
      }
      if (!at(x, y - 1)) add([x + 1, y], [x, y]);
      if (!at(x - 1, y)) add([x, y], [x, y + 1]);
      if (!at(x, y + 1)) add([x, y + 1], [x + 1, y + 1]);
      if (!at(x + 1, y)) add([x + 1, y + 1], [x + 1, y]);
    }
  }
  const take = (from: Pt, dir: Pt | null): Pt | undefined => {
    const k = key(from[0], from[1]);
    const list = out.get(k);
    if (list === undefined || list.length === 0) {
      return undefined;
    }
    let i = 0;
    if (list.length > 1 && dir !== null) {
      // y runs down: a left turn of (dx, dy) is (dy, -dx).
      const turn = (p: Pt) => {
        const d = [p[0] - from[0], p[1] - from[1]];
        if (d[0] === dir[1] && d[1] === -dir[0]) return 0;
        if (d[0] === dir[0] && d[1] === dir[1]) return 1;
        return 2;
      };
      i = list.reduce((b, p, j) => (turn(p) < turn(list[b]!) ? j : b), 0);
    }
    const [p] = list.splice(i, 1);
    if (list.length === 0) {
      out.delete(k);
    }
    return p;
  };
  const loops: Pt[][] = [];
  while (true) {
    const first = out.keys().next();
    if (first.done === true) {
      break;
    }
    const k0 = first.value;
    const start: Pt = [k0 % (W + 1), Math.floor(k0 / (W + 1))];
    const loop: Pt[] = [start];
    let prev = start;
    let cur = take(start, null)!;
    while (!(cur[0] === start[0] && cur[1] === start[1])) {
      loop.push(cur);
      const next = take(cur, [cur[0] - prev[0], cur[1] - prev[1]]);
      if (next === undefined) {
        break;
      }
      prev = cur;
      cur = next;
    }
    loops.push(loop);
  }
  return loops;
}

/** Douglas–Peucker, on an open run of points. */
export function simplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) {
    return pts;
  }
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [i, j] = stack.pop()!;
    const [ax, ay] = pts[i]!;
    const [bx, by] = pts[j]!;
    const len = Math.hypot(bx - ax, by - ay) || 1;
    let best = -1;
    let far = 0;
    for (let k = i + 1; k < j; k++) {
      const [px, py] = pts[k]!;
      const dist =
        Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (dist > far) {
        far = dist;
        best = k;
      }
    }
    if (far > eps && best > 0) {
      keep[best] = 1;
      stack.push([i, best], [best, j]);
    }
  }
  return pts.filter((_, k) => keep[k] === 1);
}

/**
 * Douglas–Peucker on a closed loop: split where it is farthest from its
 * first point, and each half simplified, since a run whose two ends are
 * one point measures nothing against the line between them.
 */
export function simplifyClosed(loop: Pt[], eps: number): Pt[] {
  if (loop.length < 4) {
    return loop;
  }
  const [sx, sy] = loop[0]!;
  let far = 0;
  for (let i = 1; i < loop.length; i++) {
    if (
      Math.hypot(loop[i]![0] - sx, loop[i]![1] - sy) >
      Math.hypot(loop[far]![0] - sx, loop[far]![1] - sy)
    ) {
      far = i;
    }
  }
  const a = simplify(loop.slice(0, far + 1), eps);
  const b = simplify([...loop.slice(far), loop[0]!], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** Chaikin's corner cutting on a closed polygon. */
export function smooth(pts: Pt[], rounds = 2): Pt[] {
  let p = pts;
  for (let r = 0; r < rounds; r++) {
    const q: Pt[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i]!;
      const b = p[(i + 1) % p.length]!;
      q.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]]);
      q.push([0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
    }
    p = q;
  }
  return p;
}

function area(l: Pt[]): number {
  let a = 0;
  for (let i = 0; i < l.length; i++) {
    const p = l[i]!;
    const q = l[(i + 1) % l.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a / 2);
}

/**
 * A loop in Google's polyline encoding, in half pixels: deltas, zigzag,
 * five bits a character. The component decodes it (anatomy.ts).
 */
export function encode(loop: readonly Pt[]): string {
  let out = "";
  let px = 0;
  let py = 0;
  const put = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (const [x, y] of loop) {
    const ix = Math.round(x * 2);
    const iy = Math.round(y * 2);
    put(ix - px);
    put(iy - py);
    px = ix;
    py = iy;
  }
  return out;
}

/** A figure's picture: what shows at each pixel, how deep, and whether cut. */
interface Raster {
  readonly label: Int16Array;
  readonly depth: Float64Array;
  readonly face: Uint8Array;
}

/**
 * A mask's loops of at least `minArea` pixels, simplified and encoded;
 * the component smooths them as it draws. The mask is a box of the
 * image whose corner is `at`.
 */
function traced(
  mask: Uint8Array,
  W: number,
  H: number,
  minArea: number,
  at: Pt,
  corners?: number | ((loop: Pt[]) => Pt[]),
): string[] {
  return contours(mask, W, H)
    .map((l) => (typeof corners === "function" ? midways(l) : l))
    .map((l) => l.map(([x, y]): Pt => [x + at[0], y + at[1]]))
    .filter((l) => area(l) >= minArea)
    .map((l) => simplifyClosed(l, 1.2))
    .filter((l) => l.length >= 3)
    .map((l) =>
      corners === undefined
        ? l
        : typeof corners === "number"
          ? cornered(l, corners)
          : corners(l),
    )
    .map(encode);
}

/**
 * A contour through the middle of each pixel's edge, not its corners:
 * along a slanting edge the corners stand in and out by up to a pixel,
 * and simplifying keeps one now and then, a notch in a smooth line.
 */
const midways = (loop: readonly Pt[]): Pt[] =>
  loop.map(([x, y], i) => {
    const [u, v] = loop[(i + 1) % loop.length]!;
    return [(x + u) / 2, (y + v) / 2];
  });

/**
 * The least a piece of a part may show and be drawn, in a figure with
 * nerves laid by landmark: a share of the picture, or a fifth of all
 * that shows of the part, whichever is less. A nerve winds behind bones
 * and out again, and a chip of it through a hole says nothing of what
 * it is.
 */
const LEAST_PIECE = { ofPicture: LEAST_SHARE, ofPart: 0.2 };

/**
 * Gives each piece of a part too small to be made out (LEAST_PIECE) to
 * what it lies against most, its surface drawn over the place. A part's
 * largest piece is never one, nor is a piece of what is drawn `behind`
 * the rest: that is the gap between two nerves, which tells them apart.
 * What a thin laid part crosses goes on past it, so its pieces on the two
 * sides are measured as one.
 */
function withoutChips(
  { label, depth, face }: Raster,
  W: number,
  H: number,
  { behind, laid }: Record<"behind" | "laid", ReadonlySet<number>>,
): void {
  const piece = new Int32Array(W * H).fill(-1);
  const pieces: number[][] = [];
  const shows = new Map<number, number>();
  const beside = (k: number): number[] => {
    const x = k % W;
    return [
      ...(x > 0 ? [k - 1] : []),
      ...(x < W - 1 ? [k + 1] : []),
      ...(k >= W ? [k - W] : []),
      ...(k < W * (H - 1) ? [k + W] : []),
    ];
  };
  for (let k = 0; k < W * H; k++) {
    const id = label[k]!;
    if (id < 0) {
      continue;
    }
    shows.set(id, (shows.get(id) ?? 0) + 1);
    if (piece[k] !== -1) {
      continue;
    }
    const all = [k];
    piece[k] = pieces.length;
    for (const at of all) {
      for (const j of beside(at)) {
        if (label[j] === id && piece[j] === -1) {
          piece[j] = pieces.length;
          all.push(j);
        }
      }
    }
    pieces.push(all);
  }
  // Across a laid part no wider than the least piece is, if it is square.
  const least = W * H * LEAST_PIECE.ofPicture;
  const one = pieces.map((_, i) => i);
  const root = (i: number): number => (one[i] === i ? i : root(one[i]!));
  const across = Math.sqrt(least);
  for (let k = 0; k < W * H; k++) {
    const own = label[k]!;
    if (own < 0 || behind.has(own)) {
      continue;
    }
    // Right, down, and the two ways aslant: each pair is met from one side.
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const over = label[k + dy * W + dx];
      if (over === undefined || over === own || !laid.has(over)) {
        continue;
      }
      let [x, y] = [(k % W) + dx, Math.floor(k / W) + dy];
      let far = 0;
      while (
        x >= 0 &&
        x < W &&
        y < H &&
        label[y * W + x] === over &&
        far <= across
      ) {
        x += dx;
        y += dy;
        far += Math.hypot(dx, dy);
      }
      if (x >= 0 && x < W && y < H && label[y * W + x] === own) {
        one[root(piece[y * W + x]!)] = root(piece[k]!);
      }
    }
  }
  const sizes = new Map<number, number>();
  for (const [i, all] of pieces.entries()) {
    sizes.set(root(i), (sizes.get(root(i)) ?? 0) + all.length);
  }
  const chips = pieces
    .filter((all, i) => {
      const id = label[all[0]!]!;
      const size = sizes.get(root(i))!;
      return (
        !behind.has(id) &&
        size < least &&
        size < shows.get(id)! * LEAST_PIECE.ofPart
      );
    })
    .sort((a, b) => a.length - b.length);
  for (const chip of chips) {
    const own = label[chip[0]!]!;
    const touch = new Map<number, number>();
    for (const k of chip) {
      for (const j of beside(k)) {
        if (label[j] !== own) {
          touch.set(label[j]!, (touch.get(label[j]!) ?? 0) + 1);
        }
      }
    }
    const [to] = [...touch].sort((a, b) => b[1] - a[1])[0]!;
    // From its edge inward, each pixel as deep as those just given.
    let left = chip;
    while (left.length > 0) {
      const next = left.flatMap((k) => {
        const from = beside(k).filter((j) => label[j] === to);
        return from.length === 0
          ? []
          : [
              {
                k,
                deep: from.reduce((sum, j) => sum + depth[j]!, 0) / from.length,
                cut: face[from[0]!]!,
              },
            ];
      });
      for (const { k, deep, cut } of next) {
        label[k] = to;
        depth[k] = deep;
        face[k] = cut;
      }
      left = left.filter((k) => label[k] === own);
    }
  }
  // One given away may have held another of its own apart from the rest.
  if (chips.length > 0) {
    withoutChips({ label, depth, face }, W, H, { behind, laid });
  }
}

/** How far a loop turns at a point (radians) to have a corner there. */
const SHARP = Math.PI / 3.6;

/**
 * A loop with a point `d` pixels either side of each corner it has: where
 * it turns by more than SHARP, as a bone's edge does where a nerve
 * crosses in front of it, or meets the picture's edge. The component's
 * smoothing then rounds the corner by about `d`, not by a quarter of
 * each edge it lies between, and leaves the curves as they were.
 */
function crisp(loop: readonly Pt[], W: number, H: number, d: number): Pt[] {
  const toward = (a: Pt, b: Pt): Pt[] => {
    const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return far < 2 * d
      ? []
      : [[a[0] + ((b[0] - a[0]) * d) / far, a[1] + ((b[1] - a[1]) * d) / far]];
  };
  return loop.flatMap((p, i) => {
    const a = loop[(i + loop.length - 1) % loop.length]!;
    const b = loop[(i + 1) % loop.length]!;
    const [ux, uy] = [p[0] - a[0], p[1] - a[1]];
    const [vx, vy] = [b[0] - p[0], b[1] - p[1]];
    const turn = Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
    const onEdge = p[0] <= 1 || p[1] <= 1 || p[0] >= W - 1 || p[1] >= H - 1;
    return onEdge || turn > SHARP ? [...toward(p, a), p, ...toward(p, b)] : [p];
  });
}

/**
 * A loop with a point `d` pixels in from each end of every edge longer
 * than three times that, so the component's smoothing rounds its
 * corners by about `d` and no more. A loop simplified to a few long
 * straight edges, as a drawn tubule's is, would otherwise lose a
 * quarter of each edge at every corner, and a rectangle would come out
 * a lozenge.
 */
export function cornered(loop: readonly Pt[], d: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!;
    const b = loop[(i + 1) % loop.length]!;
    out.push(a);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len > 3 * d) {
      const t = d / len;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      out.push([b[0] - (b[0] - a[0]) * t, b[1] - (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// ----- Drawing a figure ---------------------------------------------------------

/** A figure drawn for each side, as one side's spec: its concepts and view. */
export function sideOf(spec: FigureSpec, side: "right" | "left"): FigureSpec {
  const other = side === "right" ? "left" : "right";
  return {
    ...spec,
    sides: false,
    view:
      spec.view === "lateral"
        ? side
        : spec.view === "medial"
          ? other
          : spec.view,
    ...(spec.clip === undefined
      ? {}
      : {
          clip: {
            ...spec.clip,
            ...(spec.clip.concepts === undefined
              ? {}
              : {
                  concepts: spec.clip.concepts.map((c) =>
                    c.replaceAll("{side}", side),
                  ),
                }),
            ...(spec.clip.elements === undefined ||
            Array.isArray(spec.clip.elements)
              ? {}
              : {
                  elements: (
                    spec.clip.elements as { right: string[]; left: string[] }
                  )[side],
                }),
          },
        }),
    ...(spec.glb === undefined ? {} : { glb: onSide(spec.glb, side) }),
    ...(spec.cut?.plane === undefined
      ? {}
      : { cut: { ...spec.cut, plane: onSide(spec.cut.plane, side) } }),
    parts: spec.parts.map((p) => ({
      ...p,
      ...(p.nodes === undefined ? {} : { nodes: onSide(p.nodes, side) }),
      ...(p.band === undefined ? {} : { band: onSide(p.band, side) }),
      ...(p.sleeve === undefined
        ? {}
        : {
            sleeve: {
              ...p.sleeve,
              rings: onSide(p.sleeve.rings, side),
            },
          }),
      ...(p.above === undefined ? {} : { above: onSide(p.above, side) }),
      ...(p.shift === undefined ? {} : { shift: onSide(p.shift, side) }),
      ...(p.lines?.nodes === undefined
        ? {}
        : { lines: { ...p.lines, nodes: onSide(p.lines.nodes, side) } }),
      ...(p.fma === undefined || Array.isArray(p.fma)
        ? {}
        : { fma: (p.fma as { right: string[]; left: string[] })[side] }),
      ...(p.elements === undefined || Array.isArray(p.elements)
        ? {}
        : {
            elements: (p.elements as { right: string[]; left: string[] })[side],
          }),
      ...(p.concepts === undefined
        ? {}
        : { concepts: p.concepts.map((c) => c.replaceAll("{side}", side)) }),
    })),
  };
}

/**
 * One drawing, with how it moves where its spec has it move. What the
 * motion carries is drawn with the parts, and then filed with the motion.
 */
function drawMoving(
  name: string,
  spec: FigureSpec,
  data: string,
  side?: "right" | "left",
): FigureFile {
  if (spec.motion === undefined) {
    return drawSide(name, spec, data);
  }
  const whole = { ...spec, parts: [...(spec.carries ?? []), ...spec.parts] };
  const fig = drawSide(name, whole, data);
  const motion = motionOf(spec.motion, {
    fig,
    draw: (layer) => drawSide(name, whole, data, layer),
    ...(side === undefined ? {} : { side }),
  });
  const carried = new Set(spec.carries?.map((p) => p.key));
  const carries = fig.parts
    .filter((p) => carried.has(p.key))
    .map(({ key, system, d, shadow, light }) => ({
      key,
      system,
      d,
      shadow,
      light,
    }));
  return {
    ...fig,
    parts: fig.parts.filter((p) => !carried.has(p.key)),
    motion: carries.length === 0 ? motion : { ...motion, carries },
  };
}

/**
 * A figure, from its spec; one drawn for each side is drawn twice, the
 * right as the figure's own and the left as its `left`, and the two
 * must have the same parts.
 */
export async function drawFigure(
  name: string,
  spec: FigureSpec,
  data: string,
): Promise<FigureFile> {
  if (spec.svg !== undefined) {
    if (spec.sides === true || spec.view !== "illustration") {
      throw new Error(
        `${name}: an illustration is drawn once, its view "illustration"`,
      );
    }
    const fig = await drawIllustration(name, spec, data);
    return spec.motion === undefined
      ? fig
      : {
          ...fig,
          motion: motionOf(spec.motion, {
            fig,
            draw: () => {
              throw new Error(`${name}: an illustration has no layers`);
            },
          }),
        };
  }
  if (spec.sides !== true) {
    if (spec.view === "lateral" || spec.view === "medial") {
      throw new Error(
        `${name}: a ${spec.view} view is a side's, and needs "sides"`,
      );
    }
    for (const p of spec.parts) {
      if ((p.concepts ?? []).some((c) => c.includes("{side}"))) {
        throw new Error(`${name}: ${p.key} names {side}, and needs "sides"`);
      }
      if (
        bySide(p.nodes) ||
        bySide(p.band) ||
        bySide(p.sleeve?.rings) ||
        bySide(p.lines?.nodes) ||
        bySide(p.above) ||
        bySide(p.shift)
      ) {
        throw new Error(
          `${name}: ${p.key} is given by side, and needs "sides"`,
        );
      }
    }
    if (bySide(spec.glb) || bySide(spec.cut?.plane)) {
      throw new Error(
        `${name}: its model or cut is given by side, and needs "sides"`,
      );
    }
    return drawMoving(name, spec, data);
  }
  const [right, left] = (["right", "left"] as const).map((side) =>
    drawMoving(name, sideOf(spec, side), data, side),
  ) as [FigureFile, FigureFile];
  const keys = (f: FigureSide) => f.parts.map((p) => p.key).join(", ");
  if (keys(left) !== keys(right)) {
    throw new Error(
      `${name}: the sides drew different parts: right ${keys(right)}, left ${keys(left)}`,
    );
  }
  return {
    ...right,
    view: spec.view,
    left: {
      width: left.width,
      height: left.height,
      parts: left.parts,
      ...(left.motion === undefined ? {} : { motion: left.motion }),
    },
  };
}

/** The distance from p to the triangle abc (Ericson, Real-Time Collision Detection, 5.1.5). */
export function toTriangle(
  p: readonly number[],
  a: readonly number[],
  b: readonly number[],
  c: readonly number[],
): number {
  const sub = (u: readonly number[], v: readonly number[]) => [
    u[0]! - v[0]!,
    u[1]! - v[1]!,
    u[2]! - v[2]!,
  ];
  const dot = (u: number[], v: number[]) =>
    u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
  const at = (
    o: readonly number[],
    u: number[],
    s: number,
    v: number[],
    t: number,
  ) =>
    Math.hypot(
      p[0]! - (o[0]! + u[0]! * s + v[0]! * t),
      p[1]! - (o[1]! + u[1]! * s + v[1]! * t),
      p[2]! - (o[2]! + u[2]! * s + v[2]! * t),
    );
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ap = sub(p, a);
  const d1 = dot(ab, ap);
  const d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return at(a, ab, 0, ac, 0);
  const bp = sub(p, b);
  const d3 = dot(ab, bp);
  const d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return at(a, ab, 1, ac, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(a, ab, d1 / (d1 - d3), ac, 0);
  const cp = sub(p, c);
  const d5 = dot(ab, cp);
  const d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return at(a, ab, 0, ac, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(a, ab, 0, ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return at(a, ab, 1 - w, ac, w);
  }
  const den = 1 / (va + vb + vc);
  return at(a, ab, vb * den, ac, vc * den);
}

/**
 * How far a point is from a part's surface, up to `within`: Infinity
 * past it. Its triangles are kept in cells `within` wide, so a point
 * asks only its own cell's.
 */
function nearness(
  meshes: readonly Mesh[],
  within: number,
): (p: readonly number[]) => number {
  const cell = (x: number) => Math.floor(x / within);
  const grid = new Map<string, number[][][]>();
  for (const m of meshes) {
    for (let t = 0; t < m.idx.length; t += 3) {
      const tri = [0, 1, 2].map((k) => {
        const v = m.idx[t + k]! * 3;
        return [m.pos[v]!, m.pos[v + 1]!, m.pos[v + 2]!];
      });
      const lo = [0, 1, 2].map((c) =>
        cell(Math.min(...tri.map((q) => q[c]!)) - within),
      );
      const hi = [0, 1, 2].map((c) =>
        cell(Math.max(...tri.map((q) => q[c]!)) + within),
      );
      for (let x = lo[0]!; x <= hi[0]!; x++) {
        for (let y = lo[1]!; y <= hi[1]!; y++) {
          for (let z = lo[2]!; z <= hi[2]!; z++) {
            const k = `${x},${y},${z}`;
            const list = grid.get(k) ?? [];
            list.push(tri);
            grid.set(k, list);
          }
        }
      }
    }
  }
  return (p) => {
    let best = Infinity;
    for (const [a, b, c] of grid.get(
      `${cell(p[0]!)},${cell(p[1]!)},${cell(p[2]!)}`,
    ) ?? []) {
      best = Math.min(best, toTriangle(p, a!, b!, c!));
    }
    return best <= within ? best : Infinity;
  };
}

/** A part as drawn: its spec, its meshes, and its FMA concepts. */
export interface PartMeshes {
  readonly spec: PartSpec;
  readonly meshes: readonly Mesh[];
  readonly fma: string[];
  /** A laid course's runs, which its meshes are drawn round (course.ts). */
  readonly runs?: readonly JoinedRun[];
}

/**
 * Each part's meshes, for one side's spec (sideOf): its concepts', its
 * model nodes', its band, its lining, as drawSide draws them.
 */
export function partsOf(
  name: string,
  spec: FigureSpec,
  data: string,
): { parts: PartMeshes[]; framing: string[] } {
  const dir = path.join(data, "bp3d-isa", "isa_BP3D_4.0_obj_99");
  const names = meshNames(
    path.join(data, "bp3d-lists", "isa_element_parts.txt"),
  );
  const byConcept = new Map<string, string[]>();
  for (const [el, n] of names) {
    const list = byConcept.get(n.name) ?? [];
    list.push(el);
    byConcept.set(n.name, list);
  }
  const glb = spec.glb as string | readonly string[] | undefined;
  const model =
    glb === undefined
      ? null
      : new Map(
          (typeof glb === "string" ? [glb] : glb).flatMap((g) => [
            ...readGlb(path.join(data, g)),
          ]),
        );
  const nodesOf = (key: string, nodes: readonly string[]): Mesh[] =>
    nodes.flatMap((n) => {
      const found = model?.get(n);
      if (found === undefined) {
        throw new Error(`${name}: ${key}: the model has no node "${n}"`);
      }
      return found;
    });
  // A concept is found among the is-a meshes by its most specific
  // name; or else as a concept either list names, every mesh it has
  // (the manubrium is a mesh whose most specific name is "zone of
  // sternum"); or else, by the English name in its header, among
  // either archive's (the optic nerve and the choroid are part-of
  // meshes).
  const find = (c: string, what: string): { file: string; fma: string }[] =>
    anywhere(c, what).filter(
      (m) => !(path.basename(m.file, ".obj") in MISPLACED),
    );
  const anywhere = (
    c: string,
    what: string,
  ): { file: string; fma: string }[] => {
    const els = byConcept.get(c);
    if (els !== undefined) {
      return els.map((f) => ({
        file: path.join(dir, `${f}.obj`),
        fma: names.get(f)!.fma,
      }));
    }
    const concept = listed(data).get(c);
    if (concept !== undefined) {
      return concept.els.map((f) => ({
        file: path.join(dir, `${f}.obj`),
        fma: concept.fma,
      }));
    }
    const named = byHeader(data).get(c.toLowerCase());
    if (named === undefined) {
      throw new Error(`${name}: ${what}: no mesh is "${c}"`);
    }
    return named;
  };
  // A model's node holds every mesh beneath it, so a part that names a
  // node and another that names a node beneath it share meshes: each
  // goes to the part that holds the fewest, the more particular.
  const held = spec.parts.map((p) =>
    model === null ? [] : nodesOf(p.key, (p.nodes ?? []) as string[]),
  );
  const claim = new Map<Mesh, number>();
  for (const [i, meshes] of held.entries()) {
    for (const m of meshes) {
      const other = claim.get(m);
      if (other === undefined || held[other]!.length > meshes.length) {
        claim.set(m, i);
      }
    }
  }
  // Nerves meet where they are drawn together: a run whose other isn't
  // in the figure meets nothing there (course.ts).
  const runs = joined(
    spec.parts.map((p) => p.course ?? { after: [], runs: [] }),
  );
  const drawn = spec.parts.map((p, i) => {
    if (p.band !== undefined) {
      return {
        spec: p,
        meshes: [bandMesh(p.band as Band)],
        fma: [...((p.fma ?? []) as string[])],
      };
    }
    if (p.sleeve !== undefined) {
      return {
        spec: p,
        meshes: [sleeveOf(onSide(p.sleeve.rings, "right"))],
        fma: [...((p.fma ?? []) as string[])],
      };
    }
    if (p.course !== undefined) {
      return {
        spec: p,
        meshes: runs[i]!.map(tubeOf),
        runs: runs[i]!,
        fma: [...((p.fma ?? []) as string[])],
      };
    }
    if (p.mesh !== undefined) {
      return {
        spec: p,
        meshes: [placed(readPly(path.join(data, p.mesh.file)), p.mesh)],
        fma: [...((p.fma ?? []) as string[])],
      };
    }
    if (model !== null) {
      // Pieces of one node share its meshes, each keeping its own piece.
      const meshes = held[i]!.filter((m) => {
        const c = claim.get(m)!;
        return (
          c === i ||
          (p.piece !== undefined && spec.parts[c]!.piece !== undefined)
        );
      });
      // The atlas names its nodes by UBERON: their FMA concepts are
      // given, each UBERON term's FMA cross-reference checked against
      // FMA's label (body.ts --check).
      const whole =
        p.piece !== undefined
          ? [pieceOf(meshes, p.piece, spec.midline ?? 0)]
          : p.half === undefined
            ? meshes
            : meshes.map((m) => halfOf(m, p.half!, spec.midline ?? 0));
      const trimmed =
        p.above === undefined
          ? whole
          : whole.map((m) => aboveOf(m, p.above as number));
      const lifted =
        p.lift === undefined
          ? trimmed
          : trimmed.map((m) => liningOf(m, null, 0, undefined, 0, p.lift));
      return {
        spec: p,
        meshes:
          p.shift === undefined
            ? lifted
            : lifted.map((m) => shifted(m, p.shift as readonly number[])),
        fma: [...((p.fma ?? []) as string[])],
      };
    }
    const found = [
      ...(p.concepts ?? []).flatMap((c) => find(c, p.key)),
      ...((p.elements ?? []) as readonly string[]).map((el) => {
        const file = path.join(dir, `${el}.obj`);
        if (!fs.existsSync(file)) {
          throw new Error(`${name}: ${p.key}: no mesh is ${el}`);
        }
        // Its concept is the one the spec gives.
        return { file, fma: (p.fma as string[] | undefined)?.[0] ?? "" };
      }),
    ];
    const meshes = found
      .map((f) => readObj(f.file))
      .map((m) =>
        p.half === undefined ? m : halfOf(m, p.half, spec.midline ?? 0),
      )
      .map((m) => (p.above === undefined ? m : aboveOf(m, p.above as number)))
      .map((m) => (p.strand === undefined ? m : strandOf(m, p.strand)))
      .map((m) =>
        p.parted === undefined ? m : partedAt(m, p.parted.at, p.parted.keep),
      )
      .map((m) => (p.enlarged === undefined ? m : enlargedOf(m, p.enlarged)));
    if (
      (p.fma !== undefined && !Array.isArray(p.fma)) ||
      (p.elements !== undefined && !Array.isArray(p.elements))
    ) {
      throw new Error(
        `${name}: ${p.key} gives its concepts or meshes by side, and needs "sides"`,
      );
    }
    // The concepts the spec gives first: a part's own concept, then
    // those of the meshes that make it.
    const fma = [
      ...new Set([...((p.fma ?? []) as string[]), ...found.map((f) => f.fma)]),
    ].filter((f) => f !== "");
    return { spec: p, meshes, fma };
  });
  // A lining's sheet, from the part it lines, once every part is read.
  const parts = drawn.map((part) => {
    const l = part.spec.lines;
    if (l === undefined) {
      return part;
    }
    const of = drawn.find((q) => q.spec.key === l.of);
    if (of === undefined) {
      throw new Error(
        `${name}: ${part.spec.key} lines "${l.of}", which it has no part for`,
      );
    }
    const near =
      l.nodes === undefined
        ? null
        : nearness(nodesOf(part.spec.key, l.nodes as string[]), l.within ?? 5);
    return {
      ...part,
      meshes: of.meshes.map((m) =>
        liningOf(m, near, l.within ?? 5, l.toward, l.cos ?? 0.5),
      ),
    };
  });

  // The meshes that frame it without being drawn.
  const framing = [
    ...(spec.clip?.concepts ?? []).flatMap((c) =>
      find(c, "clip").map((f) => f.file),
    ),
    ...((spec.clip?.elements ?? []) as readonly string[]).map((el) =>
      path.join(dir, `${el}.obj`),
    ),
  ];
  return { parts, framing };
}

function drawSide(
  name: string,
  spec: FigureSpec,
  data: string,
  layer?: Layer,
): FigureFile {
  const { parts: found, framing } = partsOf(name, spec, data);
  let parts: readonly PartMeshes[] = found;

  // A section's view: its plane's frame, from the meshes themselves.
  type V = [number, number, number];
  const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: V, b: V): V => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  const unitV = (a: V): V => {
    const n = Math.hypot(...a);
    return [a[0] / n, a[1] / n, a[2] / n];
  };
  const centerOf = (key: string): V => {
    const s: V = [0, 0, 0];
    let n = 0;
    const one = spec.section?.mesh?.[key];
    const { meshes } = parts.find((q) => q.spec.key === key)!;
    for (const m of one === undefined ? meshes : [meshes[one]!]) {
      for (let i = 0; i < m.pos.length; i += 3) {
        s[0] += m.pos[i]!;
        s[1] += m.pos[i + 1]!;
        s[2] += m.pos[i + 2]!;
        n++;
      }
    }
    return [s[0] / n, s[1] / n, s[2] / n];
  };
  let frame: { o: V; right: V; up: V; n: V } | null = null;
  if (spec.section !== undefined) {
    const [ka, kb, kc] = spec.section.through;
    const a = centerOf(ka);
    const b = centerOf(kb);
    const mid: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    let apex: V = mid;
    let far = -1;
    for (const m of parts.find((q) => q.spec.key === kc)!.meshes) {
      for (let i = 0; i < m.pos.length; i += 3) {
        const v: V = [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!];
        const d = Math.hypot(...sub(v, mid));
        if (d > far) {
          far = d;
          apex = v;
        }
      }
    }
    let n = unitV(cross(sub(b, a), sub(apex, a)));
    // Toward the body's front, which is -y.
    if (n[1] > 0) {
      n = [-n[0], -n[1], -n[2]];
    }
    const toBase = sub(mid, apex);
    const up = unitV(
      sub(toBase, [
        n[0] * dot(toBase, n),
        n[1] * dot(toBase, n),
        n[2] * dot(toBase, n),
      ]),
    );
    const right = cross(up, n);
    frame = { o: mid, right, up, n };
  }

  // BodyParts3D: z up, x toward the body's left, y toward its back.
  const project = (
    x: number,
    y: number,
    z: number,
  ): [number, number, number] => {
    if (frame !== null) {
      const v = sub([x, y, z], frame.o);
      return [dot(v, frame.right), dot(v, frame.up), dot(v, frame.n)];
    }
    switch (spec.view) {
      case "back":
        return [-x, z, y];
      case "left":
        return [y, z, x];
      case "right":
        return [-y, z, -x];
      case "top":
        return [-x, -y, z];
      case "bottom":
        return [x, -y, -z];
      default:
        return [x, z, -y];
    }
  };

  // A joint's parts, and which pairs of them meet there.
  const meeting = (meet: NonNullable<PartSpec["meet"]>, key: string) => {
    const ids = meet.parts.map((k) => {
      const at = parts.findIndex((q) => q.spec.key === k);
      if (at < 0) {
        throw new Error(
          `${name}: ${key} meets "${k}", which it has no part for`,
        );
      }
      return at;
    });
    const pairs = (meet.pairs ?? []).map(
      ([a, b]) =>
        new Set([ids[meet.parts.indexOf(a)], ids[meet.parts.indexOf(b)]]),
    );
    for (const [i, pair] of (meet.pairs ?? []).entries()) {
      if (pair.some((k) => !meet.parts.includes(k)) || pairs[i]!.size !== 2) {
        throw new Error(
          `${name}: ${key} pairs ${pair.join(" and ")}, which are not two of its parts`,
        );
      }
    }
    const meets = (a: number, b: number) =>
      a !== b &&
      (meet.pairs === undefined || pairs.some((s) => s.has(a) && s.has(b)));
    return { ids, meets };
  };

  // The frame: the clip parts' outline as projected, widened by the
  // margin (mm). A joint's part frames the points of its parts that lie
  // within its distance of each other; concepts frame by their meshes.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const widen = (x: number, y: number, z: number) => {
    const [u, v] = project(x, y, z);
    minX = Math.min(minX, u);
    maxX = Math.max(maxX, u);
    minY = Math.min(minY, v);
    maxY = Math.max(maxY, v);
  };
  const boxOf =
    spec.clip?.parts ??
    (spec.clip?.concepts === undefined && spec.clip?.elements === undefined
      ? spec.parts.map((p) => p.key)
      : []);
  for (const part of parts) {
    if (!boxOf.includes(part.spec.key)) {
      continue;
    }
    const meet = part.spec.meet;
    if (meet !== undefined) {
      const { ids, meets } = meeting(meet, part.spec.key);
      const near = ids.map((i) => nearness(parts[i]!.meshes, meet.within));
      for (const i of ids) {
        for (const m of parts[i]!.meshes) {
          for (let k = 0; k < m.pos.length; k += 3) {
            const p = [m.pos[k]!, m.pos[k + 1]!, m.pos[k + 2]!];
            if (ids.some((j, b) => meets(i, j) && near[b]!(p) <= meet.within)) {
              widen(p[0]!, p[1]!, p[2]!);
            }
          }
        }
      }
      continue;
    }
    for (const m of part.meshes) {
      for (let i = 0; i < m.pos.length; i += 3) {
        widen(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!);
      }
    }
  }
  for (const file of framing) {
    const m = readObj(file);
    for (let i = 0; i < m.pos.length; i += 3) {
      widen(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!);
    }
  }
  if (minX === Infinity) {
    throw new Error(`${name}: nothing frames the figure`);
  }
  const margin = spec.clip?.margin ?? 0;
  const room = spec.clip?.room ?? {};
  // Seen from its right, the body faces the viewer's right.
  const [toLeft = 0, toRight = 0] =
    spec.view === "right" ? [room.back, room.front] : [room.front, room.back];
  minX -= margin + toLeft;
  maxX += margin + toRight;
  minY -= margin + (room.bottom ?? 0);
  maxY += margin + (room.top ?? 0);
  // Each edge to clear, out past what it would cut. Moving one can bring
  // more within the next, so round again until none moves.
  const clear = spec.clip?.clear ?? [];
  const gap = Math.min(margin, CLEAR_GAP);
  for (let moved = clear.length > 0; moved;) {
    moved = false;
    for (const edge of clear) {
      const sideways = edge === "left" || edge === "right";
      const [lo, hi] = sideways ? [minY, maxY] : [minX, maxX];
      const sign = edge === "left" || edge === "bottom" ? -1 : 1;
      let far = -Infinity;
      for (const part of parts) {
        for (const m of part.meshes) {
          const at = (k: number): [number, number] => {
            const [u, v] = project(
              m.pos[k * 3]!,
              m.pos[k * 3 + 1]!,
              m.pos[k * 3 + 2]!,
            );
            return sideways ? [v, sign * u] : [u, sign * v];
          };
          for (let t = 0; t < m.idx.length; t += 3) {
            for (let e = 0; e < 3; e++) {
              // A long triangle reaches past its corners within the
              // frame, as far as where it crosses out of it.
              const [a0, b0] = at(m.idx[t + e]!);
              const [a1, b1] = at(m.idx[t + ((e + 1) % 3)]!);
              if (a0 >= lo && a0 <= hi) {
                far = Math.max(far, b0);
              }
              for (const line of [lo, hi]) {
                if (a0 < line !== a1 < line) {
                  far = Math.max(
                    far,
                    b0 + ((b1 - b0) * (line - a0)) / (a1 - a0),
                  );
                }
              }
            }
          }
        }
      }
      const now =
        edge === "left"
          ? -minX
          : edge === "right"
            ? maxX
            : edge === "bottom"
              ? -minY
              : maxY;
      if (far <= now - CLEAR_TOUCH) {
        continue;
      }
      moved = true;
      const to = sign * (far + gap);
      if (edge === "left") {
        minX = to;
      } else if (edge === "right") {
        maxX = to;
      } else if (edge === "bottom") {
        minY = to;
      } else {
        maxY = to;
      }
    }
  }
  const window = spec.clip?.window;
  if (window !== undefined) {
    const [l, t, r, b] = window;
    const w = maxX - minX;
    const h = maxY - minY;
    [minX, maxX, minY, maxY] = [
      minX + l * w,
      minX + r * w,
      maxY - b * h,
      maxY - t * h,
    ];
  }
  const unit =
    spec.height === undefined
      ? (maxX - minX) / (spec.width ?? 1000)
      : (maxY - minY) / spec.height;
  const W =
    spec.height === undefined
      ? (spec.width ?? 1000)
      : Math.round((maxX - minX) / unit);
  const H = Math.round((maxY - minY) / unit);
  const inset = Math.round((spec.clip?.inset ?? 0) / unit);
  const toPx = (u: number, v: number): [number, number] => [
    (u - minX) / unit,
    (maxY - v) / unit,
  ];

  // Now the frame is known, so is which of a laid course's ends it cuts,
  // and which stop in the picture.
  const shows = (p: readonly [number, number, number]) => {
    const [u, v] = project(...p);
    return u > minX && u < maxX && v > minY && v < maxY;
  };
  parts = parts.map((part) =>
    part.runs === undefined
      ? part
      : { ...part, meshes: part.runs.map((r) => tubeOf(stopped(r, shows))) },
  );

  // The cutaway's plane, as a depth: `at` of the way from the front of
  // the cut parts to their back.
  const cutKeys = new Set(spec.cut?.parts ?? []);
  const dropKeys = new Set(spec.cut?.drop ?? []);
  const edgeKeys = new Set(spec.cut?.edge ?? []);
  let cutD = Infinity;
  if (spec.cut !== undefined) {
    let near = -Infinity;
    let far = Infinity;
    for (const part of parts) {
      if (!cutKeys.has(part.spec.key)) {
        continue;
      }
      for (const m of part.meshes) {
        for (let i = 0; i < m.pos.length; i += 3) {
          const d = project(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!)[2];
          near = Math.max(near, d);
          far = Math.min(far, d);
        }
      }
    }
    cutD =
      (spec.cut.plane as number | undefined) ??
      (frame !== null ? spec.cut.at : near - spec.cut.at * (near - far));
  }

  // The label image, depth-tested. A cut part draws only what is behind
  // the plane; a pixel where an odd number of its surfaces lie in front
  // of the plane is inside its solid there, and shows its cut face.
  const depth = new Float64Array(W * H).fill(-Infinity);
  const label = new Int16Array(W * H).fill(-1);
  const face = new Uint8Array(W * H);
  // Parts drawn behind the rest are depth-tested among themselves, then
  // laid where nothing else is.
  const backDepth = new Float64Array(W * H).fill(-Infinity);
  const backLabel = new Int16Array(W * H).fill(-1);
  // And those laid bare among themselves, then over all the rest.
  const bareDepth = new Float64Array(W * H).fill(-Infinity);
  const bareLabel = new Int16Array(W * H).fill(-1);
  // What each part another is found in covers, whatever covers it.
  const whole = new Map(
    parts.flatMap(({ spec: { ringed, inside } }) => {
      const of = ringed ?? inside?.of;
      return of === undefined ? [] : [[of, new Uint8Array(W * H)] as const];
    }),
  );
  // Where the plane passes through a vessel, and how deep its far wall is.
  const vessels = new Map(
    Object.entries(spec.cut?.holds ?? {}).map(([key, holds]) => [
      key,
      {
        holds,
        in: new Uint8Array(W * H),
        far: new Float64Array(W * H).fill(-Infinity),
      },
    ]),
  );
  parts.forEach((part, id) => {
    if (layer !== undefined && !layer.parts.includes(part.spec.key)) {
      return;
    }
    const back = part.spec.behind === true;
    const bare = part.spec.bare === true;
    const covers = whole.get(part.spec.key);
    const depth_ = back ? backDepth : bare ? bareDepth : depth;
    const label_ = back ? backLabel : bare ? bareLabel : label;
    const cut = cutKeys.has(part.spec.key);
    const dropped = dropKeys.has(part.spec.key);
    const vessel = vessels.get(part.spec.key);
    const edged = edgeKeys.has(part.spec.key);
    const cutAt = spec.cut?.planes?.[part.spec.key] ?? cutD;
    // Inside is asked of each mesh alone: a part made of several
    // closed meshes, a lobe of its segments, shares faces between them,
    // which would cancel out a count taken over the whole part.
    const inside = cut ? new Uint8Array(W * H) : null;
    const parity = cut ? new Uint8Array(W * H) : null;
    const one = layer?.mesh?.[part.spec.key];
    for (const m of one === undefined ? part.meshes : [part.meshes[one]!]) {
      if (parity !== null) {
        parity.fill(0);
      }
      const P: [number, number, number][] = [];
      for (let i = 0; i < m.pos.length; i += 3) {
        const [u, v, d] = project(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!);
        const [x, y] = toPx(u, v);
        P.push([x, y, d]);
      }
      for (let t = 0; t < m.idx.length; t += 3) {
        const a = P[m.idx[t]!]!;
        const b = P[m.idx[t + 1]!]!;
        const c = P[m.idx[t + 2]!]!;
        const x0 = Math.max(inset, Math.floor(Math.min(a[0], b[0], c[0])));
        const x1 = Math.min(
          W - 1 - inset,
          Math.ceil(Math.max(a[0], b[0], c[0])),
        );
        const y0 = Math.max(inset, Math.floor(Math.min(a[1], b[1], c[1])));
        const y1 = Math.min(
          H - 1 - inset,
          Math.ceil(Math.max(a[1], b[1], c[1])),
        );
        const det =
          (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
        if (Math.abs(det) < 1e-9) {
          continue;
        }
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const w0 =
              ((b[0] - px) * (c[1] - py) - (c[0] - px) * (b[1] - py)) / det;
            const w1 =
              ((c[0] - px) * (a[1] - py) - (a[0] - px) * (c[1] - py)) / det;
            const w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) {
              continue;
            }
            const dz = w0 * a[2] + w1 * b[2] + w2 * c[2];
            const k = y * W + x;
            if (covers !== undefined) {
              covers[k] = 1;
            }
            // In a section, nothing in front of its plane is drawn; a cut
            // part shows its cut face there.
            if (
              !bare &&
              !back &&
              (parity !== null || dropped || frame !== null) &&
              dz > cutAt
            ) {
              if (parity !== null) {
                parity[k] = parity[k]! ^ 1;
              }
              if (vessel !== undefined) {
                vessel.in[k] = vessel.in[k]! ^ 1;
              }
              continue;
            }
            if (vessel !== undefined) {
              vessel.far[k] = Math.max(vessel.far[k]!, dz);
            }
            if (!edged && dz > depth_[k]!) {
              depth_[k] = dz;
              label_[k] = id;
              if (!back && !bare) {
                face[k] = 0;
              }
            }
          }
        }
      }
      if (parity !== null && inside !== null) {
        for (let k = 0; k < W * H; k++) {
          inside[k] = inside[k]! | parity[k]!;
        }
      }
    }
    if (inside !== null && back) {
      throw new Error(
        `${name}: ${part.spec.key} is drawn behind, and can't be cut`,
      );
    }
    if (inside !== null) {
      for (let k = 0; k < W * H; k++) {
        if (inside[k] === 1 && cutAt > depth[k]!) {
          depth[k] = cutAt;
          label[k] = id;
          face[k] = 1;
        }
      }
    }
  });

  for (const [key, vessel] of vessels) {
    const id = parts.findIndex((q) => q.spec.key === key);
    const held = new Set(
      vessel.holds.map((k) => parts.findIndex((q) => q.spec.key === k)),
    );
    for (let k = 0; k < W * H; k++) {
      const is = label[k]!;
      if (vessel.in[k] === 1 && is !== id && !held.has(is)) {
        label[k] = id;
        depth[k] = vessel.far[k]!;
        face[k] = 0;
      }
    }
  }
  for (let k = 0; k < W * H; k++) {
    if (bareLabel[k] !== -1) {
      label[k] = bareLabel[k]!;
      depth[k] = bareDepth[k]!;
      face[k] = 0;
    }
    if (label[k] === -1 && backLabel[k] !== -1) {
      label[k] = backLabel[k]!;
      depth[k] = backDepth[k]!;
    }
  }

  // The parts whose shape is what bounds them, each where it may lie: a
  // space and a lining where nothing is drawn, a middle on its own whole.
  // Each is flat, so its light is even.
  const idOf = (key: string, of: string) => {
    const i = parts.findIndex((q) => q.spec.key === of);
    if (i < 0) {
      throw new Error(`${name}: ${key}: the figure has no "${of}"`);
    }
    return i;
  };
  parts.forEach(({ spec: { key, ringed, inside, round } }, id) => {
    let found: readonly number[];
    let on = -1;
    let over = new Set<number>();
    if (ringed !== undefined) {
      idOf(key, ringed);
      found = gapIn(whole.get(ringed)!, W, H);
    } else if (inside !== undefined) {
      on = idOf(key, inside.of);
      found = coreOf(whole.get(inside.of)!, W, H, inside.share);
    } else if (round !== undefined) {
      const ids = new Set(round.of.map((k) => idOf(key, k)));
      over = new Set((round.over ?? []).map((k) => idOf(key, k)));
      if (
        over.size > 0 &&
        round.of.some((k) => parts[idOf(key, k)]!.spec.behind !== true)
      ) {
        throw new Error(
          `${name}: ${key}: a rim drawn over parts goes round parts drawn behind them`,
        );
      }
      const mask = Uint8Array.from(label, (l, k) =>
        ids.has(l) || (over.size > 0 && ids.has(backLabel[k]!)) ? 1 : 0,
      );
      found = rimOf(mask, W, H, round.by / unit);
    } else {
      return;
    }
    if (found.length === 0) {
      throw new Error(`${name}: ${key}: what bounds it leaves it no room`);
    }
    for (const k of found) {
      if (label[k] === on || over.has(label[k]!)) {
        label[k] = id;
        depth[k] = 0;
        face[k] = 0;
      }
    }
  });

  // A joint: where a part it names faces another across the gap the
  // cartilage fills, each pixel of the one whose surface there lies
  // within the joint's distance of the other's is the joint's. Asked
  // of the surface point each pixel shows, so its edge follows the
  // gap, not the meshes' triangles.
  const axes: { right: V; up: V; n: V; o: V } =
    frame ??
    ({
      o: [0, 0, 0],
      ...({
        back: { right: [-1, 0, 0], up: [0, 0, 1], n: [0, 1, 0] },
        left: { right: [0, 1, 0], up: [0, 0, 1], n: [1, 0, 0] },
        right: { right: [0, -1, 0], up: [0, 0, 1], n: [-1, 0, 0] },
        top: { right: [-1, 0, 0], up: [0, -1, 0], n: [0, 0, 1] },
        bottom: { right: [1, 0, 0], up: [0, -1, 0], n: [0, 0, -1] },
      }[spec.view as string] ?? {
        right: [1, 0, 0],
        up: [0, 0, 1],
        n: [0, -1, 0],
      }),
    } as { right: V; up: V; n: V; o: V });
  parts.forEach((part, id) => {
    const meet = part.spec.meet;
    if (meet === undefined) {
      return;
    }
    const { ids, meets } = meeting(meet, part.spec.key);
    const near = ids.map((i) => nearness(parts[i]!.meshes, meet.within));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = y * W + x;
        const which = ids.indexOf(label[k]!);
        if (which < 0 || face[k] === 1) {
          continue;
        }
        const u = minX + (x + 0.5) * unit;
        const v = maxY - (y + 0.5) * unit;
        const d = depth[k]!;
        const p = [0, 1, 2].map(
          (c) =>
            axes.o[c]! + u * axes.right[c]! + v * axes.up[c]! + d * axes.n[c]!,
        );
        if (
          near.some(
            (f, j) => meets(ids[which]!, ids[j]!) && f(p) <= meet.within,
          )
        ) {
          label[k] = id;
        }
      }
    }
  });

  // Figures without a laid nerve keep their bytes: published versions are
  // drawn again exactly.
  const laid = spec.parts.some((p) => p.course !== undefined);
  if (laid) {
    const where = (is: (p: PartSpec) => boolean) =>
      new Set(spec.parts.flatMap((p, i) => (is(p) ? [i] : [])));
    withoutChips({ label, depth, face }, W, H, {
      behind: where((p) => p.behind === true),
      laid: where((p) => p.course !== undefined),
    });
  }
  const edge = laid ? (l: Pt[]) => crisp(l, W, H, CORNER) : undefined;

  // The light: the depth image's slope, within each part, lit from the
  // upper left and front, smoothed within the part, then banded.
  const L = (() => {
    const v = [-0.45, 0.55, 0.7];
    const n = Math.hypot(...v);
    return v.map((c) => c / n);
  })();
  const lit = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const id = label[k]!;
      if (id < 0) {
        continue;
      }
      const s = (dx: number, dy: number) => {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) {
          return depth[k]!;
        }
        const j = yy * W + xx;
        return label[j] === id && face[j] === face[k] ? depth[j]! : depth[k]!;
      };
      const gx = (s(1, 0) - s(-1, 0)) / (2 * unit);
      const gy = -(s(0, 1) - s(0, -1)) / (2 * unit);
      lit[k] = (-gx * L[0]! - gy * L[1]! + L[2]!) / Math.hypot(gx, gy, 1);
    }
  }
  const R = Math.max(2, Math.round(W / 160));
  for (let pass = 0; pass < 2; pass++) {
    for (const horizontal of [true, false]) {
      const tmp = new Float64Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          const id = label[k]!;
          if (id < 0) {
            continue;
          }
          let sum = 0;
          let n = 0;
          for (let d = -R; d <= R; d++) {
            const xx = horizontal ? x + d : x;
            const yy = horizontal ? y : y + d;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) {
              continue;
            }
            const j = yy * W + xx;
            if (label[j] === id && face[j] === face[k]) {
              sum += lit[j]!;
              n++;
            }
          }
          tmp[k] = sum / n;
        }
      }
      lit.set(tmp);
    }
  }

  // Each part is traced within the box round its pixels: a skeleton's
  // two hundred parts each scanned the whole image four times over.
  const box = parts.map(() => [W, H, -1, -1]);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const id = label[y * W + x]!;
      if (id < 0) {
        continue;
      }
      const b = box[id]!;
      b[0] = Math.min(b[0]!, x);
      b[1] = Math.min(b[1]!, y);
      b[2] = Math.max(b[2]!, x);
      b[3] = Math.max(b[3]!, y);
    }
  }
  const out = parts.map((part, id) => {
    const [x0, y0, x1, y1] = box[id]! as [number, number, number, number];
    const bw = Math.max(0, x1 - x0 + 1);
    const bh = Math.max(0, y1 - y0 + 1);
    const mask = new Uint8Array(bw * bh);
    const shadow = new Uint8Array(bw * bh);
    const light = new Uint8Array(bw * bh);
    const section = new Uint8Array(bw * bh);
    const uncut = layer?.uncut?.includes(part.spec.key) === true;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * W + x;
        if (label[k] !== id || (uncut && face[k] === 1)) {
          continue;
        }
        const j = (y - y0) * bw + (x - x0);
        mask[j] = 1;
        if (face[k] === 1) {
          section[j] = 1;
        } else if (lit[k]! < 0.45) {
          shadow[j] = 1;
        } else if (lit[k]! > 0.88) {
          light[j] = 1;
        }
      }
    }
    const at: Pt = [x0, y0];
    return {
      key: part.spec.key,
      name: part.spec.name,
      system: part.spec.system,
      fma: part.fma,
      d: traced(mask, bw, bh, 25, at, edge),
      shadow: traced(shadow, bw, bh, 60, at, edge),
      light: traced(light, bw, bh, 60, at, edge),
      ...(cutKeys.has(part.spec.key)
        ? { section: traced(section, bw, bh, 25, at, edge) }
        : {}),
    };
  });
  // Every band meets the parts it attaches to, as drawn, so none stops
  // short of its bone. At each end:
  // - the end lies on its part, within ATTACH of it, where it shows: not
  //   where another part covers it or the cut took it away, and where
  //   the band, seen end on, covers it itself;
  // - the half of the band nearer that end, so much of it as shows,
  //   touches the part within ATTACH, or the part that covers the end,
  //   which it goes behind.
  // A part the figure leaves out, or too little of which shows to be
  // traced, is not asked of.
  const failed: string[] = [];
  const r = Math.max(1, Math.ceil(ATTACH / unit));
  const near = (x: number, y: number, id: number): boolean => {
    for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r); yy++) {
      for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r); xx++) {
        if (Math.hypot(xx - x, yy - y) <= r && label[yy * W + xx] === id) {
          return true;
        }
      }
    }
    return false;
  };
  parts.forEach((part, id) => {
    const band = part.spec.band as Band | undefined;
    if (band?.ends === undefined || out[id]!.d.length === 0) {
      return;
    }
    const ends = [band.path[0]!, band.path[band.path.length - 1]!].map(
      ([px, py, pz]) => {
        const [u, v, d] = project(px, py, pz);
        const [x, y] = toPx(u, v);
        return { x: Math.floor(x), y: Math.floor(y), d };
      },
    );
    const sliced = dropKeys.has(part.spec.key) || cutKeys.has(part.spec.key);
    band.ends.forEach((keys, e) => {
      const key = keys[0];
      const index = (k: string) => parts.findIndex((q) => q.spec.key === k);
      const tos = keys.map(index).filter((i) => i >= 0 && out[i]!.d.length > 0);
      if (key === undefined || !tos.includes(index(key))) {
        return;
      }
      const { x, y, d } = ends[e]!;
      const other = ends[1 - e]!;
      const inView = x >= 0 && y >= 0 && x < W && y < H;
      const at = inView ? label[y * W + x]! : -1;
      const cover =
        at !== -1 && at !== id && !tos.includes(at) && depth[y * W + x]! > d
          ? at
          : -1;
      const lies =
        !inView ||
        (sliced && d > cutD) ||
        cover !== -1 ||
        at === id ||
        tos.some((to) => near(x, y, to));
      const meets = cover === -1 ? tos : [...tos, cover];
      let shows = false;
      let touches = false;
      for (let k = 0; k < W * H && !touches; k++) {
        if (label[k] !== id) {
          continue;
        }
        const qx = k % W;
        const qy = (k - qx) / W;
        if (
          Math.hypot(qx - x, qy - y) <= Math.hypot(qx - other.x, qy - other.y)
        ) {
          shows = true;
          touches = meets.some((to) => near(qx, qy, to));
        }
      }
      touches ||= !shows;
      if (!lies || !touches) {
        failed.push(
          `${part.spec.key}'s ${e === 0 ? "start" : "end"}, at ${key}: ${[
            ...(lies ? [] : [`it lies more than ${ATTACH} mm off ${key}`]),
            ...(touches ? [] : [`the band stops short of ${key}`]),
          ].join(", and ")}`,
        );
      }
    });
  });
  if (failed.length > 0) {
    throw new Error(
      `${name} (${spec.view}): a band misses what it attaches to:\n  ${failed.join("\n  ")}`,
    );
  }

  return {
    name,
    title: spec.title,
    view: spec.view,
    width: W,
    height: H,
    source: spec.glb === undefined ? "bodyparts3d" : "hra",
    unit,
    parts: out.filter((p) => p.d.length > 0),
  };
}

// ----- Drawing an illustration -------------------------------------------------

/** How much (pixels) an illustration's corners are rounded (cornered). */
const CORNER = 3;

/** How far (pixels) an outline's pixels reach to find the part beside them. */
const SEAM_REACH = 4;

/**
 * An illustration's label image (drawIllustration): its size, each
 * pixel's cell (an index into `cells`, or -1), and the cells, each a
 * shape of a part.
 */
export async function illustrationImage(
  name: string,
  spec: FigureSpec,
  data: string,
): Promise<{
  W: number;
  H: number;
  cell: Int32Array;
  cells: Cell[];
  box: readonly [number, number, number, number];
}> {
  const svg = parseSvg(fs.readFileSync(path.join(data, spec.svg!), "utf8"));
  const crosswalk = findById(svg, "Crosswalk");
  if (crosswalk === undefined) {
    throw new Error(`${name}: the illustration has no Crosswalk group`);
  }
  const grouped = spec.parts.flatMap((p, i) =>
    p.groups === undefined ? [] : [{ i, groups: p.groups }],
  );
  const SEAM = spec.parts.length;
  const HOLE = SEAM + 1;
  // The parts that claim each fill of the art, in the spec's order: a
  // shape goes to the first whose box (if it gives one) holds it.
  const claims = new Map<string, number[]>();
  spec.parts.forEach((p, i) => {
    for (const f of p.fills ?? []) {
      claims.set(f, [...(claims.get(f) ?? []), i]);
    }
    if (p.fills === undefined && p.groups === undefined) {
      throw new Error(`${name}: ${p.key} names no groups and no fills`);
    }
  });
  const holes = new Set(spec.holes ?? []);
  for (const f of holes) {
    if (claims.has(f)) {
      throw new Error(`${name}: the fill ${f} is a part's and a hole`);
    }
  }
  let found: Cell[];
  try {
    found = cellsOf(
      crosswalk,
      grouped.map((g) => g.groups),
    ).map((c) => ({ ...c, part: grouped[c.part]!.i }));
  } catch (e) {
    throw new Error(`${name}: ${(e as Error).message}`);
  }
  const art = artCells(svg, (f) =>
    f.startsWith("~")
      ? (claims.get(f.slice(1))?.[0] ?? SEAM)
      : f === "url"
        ? undefined
        : (claims.get(f)?.[0] ?? (holes.has(f) ? HOLE : SEAM)),
  );
  // A tint ("~") no part claims hides nothing: it goes beneath the
  // rest, a seam only where nothing else is drawn.
  const loose = (c: Cell) => c.fill!.startsWith("~") && c.part === SEAM;
  const cells: Cell[] = [
    ...art.filter(loose),
    ...art.filter((c) => !loose(c)),
    ...found,
  ];
  for (const p of spec.parts) {
    for (const f of p.fills ?? []) {
      if (!cells.some((c) => c.fill === f || c.fill === `~${f}`)) {
        throw new Error(`${name}: ${p.key}: no shape is filled ${f}`);
      }
    }
  }

  // The frame: the box round the parts the clip names (every part's
  // unless said), in the illustration's units, from a first drawing.
  const vb = viewBoxOf(svg);
  const probeW = 1600;
  const probeH = Math.round((probeW * vb[3]) / vb[2]);
  const probe = await rasterLabels(
    labelSvg(cells, vb, probeW, probeH),
    probeW,
    probeH,
  );
  const framing = new Set(
    (spec.clip?.parts ?? spec.parts.map((p) => p.key)).map((k) => {
      const i = spec.parts.findIndex((p) => p.key === k);
      if (i < 0) {
        throw new Error(`${name}: the clip names no part "${k}"`);
      }
      return i;
    }),
  );
  let [bx0, by0, bx1, by1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let y = 0; y < probeH; y++) {
    for (let x = 0; x < probeW; x++) {
      const c = probe[y * probeW + x]!;
      if (c >= 0 && framing.has(cells[c]!.part)) {
        bx0 = Math.min(bx0, x);
        by0 = Math.min(by0, y);
        bx1 = Math.max(bx1, x + 1);
        by1 = Math.max(by1, y + 1);
      }
    }
  }
  const ps = vb[2] / probeW;
  const margin = spec.clip?.margin ?? 0;
  const f = spec.frame;
  const box: [number, number, number, number] =
    f !== undefined
      ? [f[0], f[1], f[2] - f[0], f[3] - f[1]]
      : [
          vb[0] + bx0 * ps - margin,
          vb[1] + by0 * ps - margin,
          (bx1 - bx0) * ps + 2 * margin,
          (by1 - by0) * ps + 2 * margin,
        ];
  const W =
    spec.height !== undefined
      ? Math.round((spec.height * box[2]) / box[3])
      : (spec.width ?? 1000);
  const H =
    spec.height !== undefined ? spec.height : Math.round((W * box[3]) / box[2]);
  const unit = box[2] / W;

  // The label image: each pixel the cell it shows. A shape of the art
  // two parts claim goes to the first whose box holds its middle.
  const cell = await rasterLabels(labelSvg(cells, box, W, H), W, H);
  const sums = new Map<number, [number, number, number]>();
  for (let k = 0; k < W * H; k++) {
    const c = cell[k]!;
    if (c >= 0 && cells[c]!.fill !== undefined) {
      const t = sums.get(c) ?? [0, 0, 0];
      t[0] += k % W;
      t[1] += Math.floor(k / W);
      t[2]++;
      sums.set(c, t);
    }
  }
  const owner = new Map<number, number>();
  for (const [c, [sx, sy, n]] of sums) {
    const ux = box[0] + (sx / n + 0.5) * unit;
    const uy = box[1] + (sy / n + 0.5) * unit;
    const claimants = claims.get(cells[c]!.fill!.replace(/^~/, ""));
    if (claimants === undefined) {
      continue;
    }
    const part = claimants.find((i) => {
      const b = spec.parts[i]?.box;
      return (
        b === undefined ||
        (ux >= b[0] && uy >= b[1] && ux <= b[2] && uy <= b[3])
      );
    });
    owner.set(c, part ?? -1);
  }
  for (let k = 0; k < W * H; k++) {
    const c = cell[k]!;
    if (c >= 0 && (owner.get(c) === -1 || cells[c]!.part === HOLE)) {
      cell[k] = -1;
    }
  }
  const at = cells.map((c, i) => ({ ...c, part: owner.get(i) ?? c.part }));
  cells.splice(0, cells.length, ...at);
  // The art no part claims (an outline, a nucleus, a highlight) goes to
  // the nearest cell beside it, out to SEAM_REACH.
  {
    let front: number[] = [];
    for (let k = 0; k < W * H; k++) {
      const c = cell[k]!;
      if (c >= 0 && cells[c]!.part !== SEAM) {
        front.push(k);
      }
    }
    const isSeam = (k: number) =>
      cell[k]! >= 0 && cells[cell[k]!]!.part === SEAM;
    const reach = Math.max(SEAM_REACH, Math.round((SEAM_REACH * W) / 1000));
    for (let step = 0; step < reach && front.length > 0; step++) {
      const next: number[] = [];
      for (const k of front) {
        const x = k % W;
        for (const j of [
          k - W,
          k + W,
          x > 0 ? k - 1 : -1,
          x < W - 1 ? k + 1 : -1,
        ]) {
          if (j >= 0 && j < W * H && isSeam(j)) {
            cell[j] = cell[k]!;
            next.push(j);
          }
        }
      }
      front = next;
    }
    // Past that, a shape of it as wide as a cell shows what it covers,
    // as though it were not drawn.
    const kept = cells.flatMap((c, i) => (c.part === SEAM ? [] : [i]));
    let under: Int32Array | undefined;
    for (let k = 0; k < W * H; k++) {
      if (isSeam(k)) {
        under ??= await rasterLabels(
          labelSvg(
            kept.map((i) => cells[i]!),
            box,
            W,
            H,
          ),
          W,
          H,
        );
        const u = under[k]!;
        const c = u < 0 ? -1 : kept[u]!;
        cell[k] =
          c >= 0 && owner.get(c) !== -1 && cells[c]!.part !== HOLE ? c : -1;
      }
    }
  }
  return { W, H, cell, cells, box };
}

/**
 * A figure from a 2D illustration (FigureSpec's `svg`): each part's
 * shapes drawn flat into a label image, the art's (`fills`) first, then
 * the catalog's groups over them, each in document order; the art no
 * part claims, its outlines, given to the part beside it. Each cell (one
 * shape: a cell, a segment) is traced as a loop of its part, so a part
 * of many cells keeps their borders, and shaded as a cushion, its edge
 * falling away, lit as a mesh is, from the upper left: the illustration
 * has no depth, and its own shading is not the house's.
 */
export async function drawIllustration(
  name: string,
  spec: FigureSpec,
  data: string,
): Promise<FigureFile> {
  const image = await illustrationImage(name, spec, data);
  const { W, H, cells } = image;
  const partAt = (k: number) =>
    image.cell[k]! < 0 ? -1 : cells[image.cell[k]!]!.part;
  // What is shaded and outlined as one: a cell of the catalog's groups
  // on its own, and each part's art as a whole, which the illustration
  // drew in pieces of one color and another.
  const cell = image.cell.map((c) =>
    c < 0
      ? -1
      : cells[c]!.fill === undefined
        ? c
        : cells.length + cells[c]!.part,
  );

  // Each cell a cushion: its height rises from its edge over RISE
  // pixels, then is flat; lit from the upper left and front, smoothed
  // within the cell, then banded as a mesh's light is.
  const RISE = Math.max(3, Math.round(W / 125));
  const dist = new Float64Array(W * H);
  for (let k = 0; k < W * H; k++) {
    const c = cell[k]!;
    if (c < 0) {
      continue;
    }
    const x = k % W;
    const y = (k - x) / W;
    const edge =
      x === 0 ||
      y === 0 ||
      x === W - 1 ||
      y === H - 1 ||
      cell[k - 1] !== c ||
      cell[k + 1] !== c ||
      cell[k - W] !== c ||
      cell[k + W] !== c;
    dist[k] = edge ? 0.5 : Infinity;
  }
  // Two passes of a chamfer distance, within each cell.
  const D = Math.SQRT2;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      if (cell[k]! < 0) continue;
      let d = dist[k]!;
      if (x > 0 && cell[k - 1] === cell[k]) d = Math.min(d, dist[k - 1]! + 1);
      if (y > 0 && cell[k - W] === cell[k]) d = Math.min(d, dist[k - W]! + 1);
      if (x > 0 && y > 0 && cell[k - W - 1] === cell[k])
        d = Math.min(d, dist[k - W - 1]! + D);
      if (x < W - 1 && y > 0 && cell[k - W + 1] === cell[k])
        d = Math.min(d, dist[k - W + 1]! + D);
      dist[k] = d;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const k = y * W + x;
      if (cell[k]! < 0) continue;
      let d = dist[k]!;
      if (x < W - 1 && cell[k + 1] === cell[k])
        d = Math.min(d, dist[k + 1]! + 1);
      if (y < H - 1 && cell[k + W] === cell[k])
        d = Math.min(d, dist[k + W]! + 1);
      if (x < W - 1 && y < H - 1 && cell[k + W + 1] === cell[k])
        d = Math.min(d, dist[k + W + 1]! + D);
      if (x > 0 && y < H - 1 && cell[k + W - 1] === cell[k])
        d = Math.min(d, dist[k + W - 1]! + D);
      dist[k] = d;
    }
  }
  const height = new Float64Array(W * H);
  for (let k = 0; k < W * H; k++) {
    const t = Math.min(dist[k]!, RISE) / RISE;
    height[k] = RISE * (1 - (1 - t) * (1 - t));
  }
  const L = (() => {
    const v = [-0.45, 0.55, 0.7];
    const n = Math.hypot(...v);
    return v.map((c) => c / n);
  })();
  const lit = new Float64Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      if (cell[k]! < 0) continue;
      const h = (dx: number, dy: number) => {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) return height[k]!;
        const j = yy * W + xx;
        return cell[j] === cell[k] ? height[j]! : height[k]!;
      };
      const gx = (h(1, 0) - h(-1, 0)) / 2;
      const gy = -(h(0, 1) - h(0, -1)) / 2;
      lit[k] = (-gx * L[0]! - gy * L[1]! + L[2]!) / Math.hypot(gx, gy, 1);
    }
  }
  const blur = Math.max(1, Math.round(W / 500));
  for (let pass = 0; pass < 2; pass++) {
    for (const horizontal of [true, false]) {
      const tmp = new Float64Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const k = y * W + x;
          if (cell[k]! < 0) continue;
          let sum = 0;
          let n = 0;
          for (let d = -blur; d <= blur; d++) {
            const xx = horizontal ? x + d : x;
            const yy = horizontal ? y : y + d;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = yy * W + xx;
            if (cell[j] === cell[k]) {
              sum += lit[j]!;
              n++;
            }
          }
          tmp[k] = sum / n;
        }
      }
      lit.set(tmp);
    }
  }

  // Each part traced within the box round its pixels: its outline cell
  // by cell, its shadow and light as a whole.
  const parts = spec.parts.map((p, i) => {
    let [x0, y0, x1, y1] = [W, H, -1, -1];
    for (let k = 0; k < W * H; k++) {
      if (partAt(k) === i) {
        const x = k % W;
        const y = (k - x) / W;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    const bw = Math.max(0, x1 - x0 + 1);
    const bh = Math.max(0, y1 - y0 + 1);
    const at: Pt = [x0, y0];
    const shadow = new Uint8Array(bw * bh);
    const light = new Uint8Array(bw * bh);
    const own = new Map<number, Uint8Array>();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const k = y * W + x;
        if (partAt(k) !== i) continue;
        const j = (y - y0) * bw + (x - x0);
        let mask = own.get(cell[k]!);
        if (mask === undefined) {
          mask = new Uint8Array(bw * bh);
          own.set(cell[k]!, mask);
        }
        mask[j] = 1;
        if (lit[k]! < 0.45) {
          shadow[j] = 1;
        } else if (lit[k]! > 0.88) {
          light[j] = 1;
        }
      }
    }
    return {
      key: p.key,
      name: p.name,
      system: p.system,
      fma: (p.fma ?? []) as readonly string[],
      ...(p.cl === undefined ? {} : { cl: p.cl }),
      d: [...own.keys()]
        .sort((a, b) => a - b)
        .flatMap((c) => traced(own.get(c)!, bw, bh, 25, at, CORNER)),
      shadow: traced(shadow, bw, bh, 40, at, CORNER),
      light: traced(light, bw, bh, 40, at, CORNER),
    };
  });
  return {
    name,
    title: spec.title,
    view: spec.view,
    width: W,
    height: H,
    source: "hra_ftu",
    parts: parts.filter((p) => p.d.length > 0),
  };
}

/**
 * The parts a spec names that drew nothing, hidden behind others or
 * outside the frame, which the figure leaves out.
 */
export function unseen(spec: FigureSpec, figure: FigureFile): string[] {
  const drawn = new Set(figure.parts.map((p) => p.key));
  return spec.parts.map((p) => p.key).filter((k) => !drawn.has(k));
}

/**
 * Writes a figure as its asset (figure-asset.ts) into anatomy/figures/.
 * Which version it is, what it follows and where that is kept is
 * published.ts's to say, and drawn.ts records what it was drawn from:
 * the spec as it is on disk.
 */
export function writeFigure(
  name: string,
  figure: FigureFile,
  spec: FigureSpec,
): { readonly text: string; readonly version: string } {
  const file = path.join(ROOT, "figures", `${name}.json`);
  const next = successor(
    file,
    (made) => figureAsset(figure, spec, made),
    "VizMode's scripts/anatomy.ts",
  );
  recordDrawn(name, spec, next.asset.body);
  return writeSuccessor(file, next);
}

// ----- The command ----------------------------------------------------------------

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const name = args[0];
  const at = args.indexOf("--data");
  const data =
    at >= 0
      ? args[at + 1]!
      : path.join(os.homedir(), ".vizmode", "data", "anatomy");
  if (name === undefined) {
    console.error(
      "usage: node packages/scene/scripts/anatomy.ts <figure> [--data <dir>]",
    );
    process.exitCode = 2;
  } else {
    const spec = JSON.parse(
      fs.readFileSync(path.join(ROOT, "specs", `${name}.json`), "utf8"),
    ) as FigureSpec;
    const figure = await drawFigure(name, spec, data);
    const { text, version } = writeFigure(name, figure, spec);
    console.log(
      `${name}: ${figure.parts.length} parts, ${figure.width}×${figure.height}, ${Math.round(text.length / 1024)} KB, version ${version}`,
    );
    const hidden = unseen(spec, figure);
    if (hidden.length > 0) {
      console.log(`  nothing shows of ${hidden.join(", ")}`);
    }
  }
}
