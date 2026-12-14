/**
 * Engine jobs: the work that needs the scene evaluator and a library
 * version, done whole. A host runs them where it can afford to load
 * the evaluator, with its fonts and MathJax: the local host in its own
 * process, the hosted service in a Dynamic Worker per session, so that
 * the Durable Objects that keep sessions never load them. The session
 * decides what to check and what to draw; a job only evaluates.
 *
 * A job is plain data, so it can cross an RPC boundary by structured
 * clone, and it names library versions by number rather than holding
 * them. The engine that runs it resolves each number to components:
 * from the session's loaded libraries in this process, or from the
 * compiled modules a remote engine was loaded with.
 *
 * Why whole jobs, and not one call per evaluation. A remote engine can
 * only be called asynchronously, and `evaluateScene` is synchronous and
 * called many times per answer: once per step of a beat, per sampled
 * value of an animated param, per tile of a film. So the boundary is
 * drawn around everything one answer needs, the check of a beat, a
 * picture or a readout, and each crossing carries the whole of it.
 *
 * This module holds only the shapes of jobs, and so loads without the
 * evaluator; engine.ts runs them in this process.
 */

import type {
  Audience,
  Beat,
  Folded,
  ImageTable,
  Issue,
  Library,
  PlayMode,
  Scene,
} from "@vizmode/scene/fold";
// Types only: a player and a frame exist where the engine runs here.
import type { Frame, Player } from "@vizmode/scene";
import type { AssetTable } from "@vizmode/scene/catalog";
import type { Alignment } from "./host.ts";
import type { Region } from "./region.ts";
import type { StoryVideo, VideoOptions } from "./video.ts";
import type { HookAnswer, HookCall, LibraryManifest } from "./manifest.ts";
import type {
  BeatEntry,
  EditEntry,
  LibraryVersion,
  ViewerEvent,
} from "./session.ts";

/** Checks every state a folded beat passes through; see validateStates. */
export interface ValidateJob {
  readonly folded: Folded;
  /** The library version the beat was folded with. */
  readonly library: number;
  readonly inMotion?: "error" | "warning";
  /** The session's pictures, for Image nodes. */
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
  /** Who the story is told to: its pace, text size and line length. */
  readonly audience?: Audience;
}

/** What validating a beat found. */
export interface Checked {
  readonly errors: string[];
  readonly warnings: string[];
  /**
   * The standard components the beat uses and the props it gives each
   * that this build knows (scene's standardProps), which the beat's
   * entry keeps for views of other builds.
   */
  readonly standard?: Readonly<Record<string, readonly string[]>>;
}

/**
 * The layout warnings of states as they stand, each with the library
 * version it is drawn with, as an edit to an earlier beat compares a
 * later beat's end before and after it.
 */
export interface WarningsJob {
  readonly states: readonly {
    readonly scene: Scene;
    readonly library: number;
  }[];
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
}

/**
 * States drawn twice, each with the library version it was drawn with
 * and with `library`, to find whether a changed component changes what
 * they show: a beat that would look the same with the new version needs
 * no warning that it keeps the old one.
 */
export interface DiffersJob {
  readonly states: readonly {
    readonly scene: Scene;
    readonly library: number;
    /**
     * With `exact`, the state is compared too at the values the viewer
     * can move its params to: each param a control, a drag, a click or
     * an orbit sets, across its range, and each clock, as time passes.
     */
    readonly reach?: true;
  }[];
  readonly library: number;
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
  /**
   * Compares the frames as structure rather than as a small picture:
   * every mark by its key path, with its geometry and paint, the
   * camera, and each node's box, anchors and handles. Two versions
   * equal by it draw the same thing under the same names, so a beat
   * can move from one to the other with nothing to see and no part
   * renamed (session.ts's silent upgrade).
   */
  readonly exact?: true;
}

/**
 * Where an animated param must stop for the node riding a path by it to
 * come nearest a named point, `"to": "@owl.prov"`: the scene as it
 * stands when the animation starts, drawn to find the path and point.
 */
export interface NearestJob {
  readonly scene: Scene;
  readonly library: number;
  readonly param: string;
  /** The point, "owl.prov", without its "@". */
  readonly name: string;
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
}

/**
 * What the picking names in some nodes' props pick, "helix.r*" picking
 * one of r0, r1, …: the scene as it stands once the step naming them
 * has happened, drawn to see which part shows most.
 */
export interface PicksJob {
  readonly scene: Scene;
  readonly library: number;
  /** The nodes the step adds or sets. */
  readonly nodes: readonly string[];
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
}

/** Each picking name, and the name it picked. */
export type Picks = Readonly<Record<string, string>>;

/** The value found, and how near the rider comes; or why there is none. */
export type Nearest =
  | { readonly value: number; readonly distance: number }
  | { readonly error: string };

/**
 * The readout Claude reads of a scene (snapshot.ts): its nodes and where
 * they are drawn, which takes evaluating it, then the rest as given.
 */
export interface ReadoutJob {
  readonly scene: Scene;
  /** The library version the scene is drawn with, as stored. */
  readonly library: LibraryVersion;
  readonly beat: string | null;
  readonly beats: number;
  readonly events: readonly ViewerEvent[];
  readonly edits: readonly EditEntry[];
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
  /** Whether to give the fixed parts in full (snapshot.ts). */
  readonly full?: boolean;
  /**
   * The story's end before the call the readout answers, and the
   * library it was drawn with: given, the readout lists what changed
   * against it (snapshot.ts, #179).
   */
  readonly against?: {
    readonly scene: Scene;
    readonly library: LibraryVersion;
  };
  /** What the session's own lines left unchanged, counted (snapshot.ts). */
  readonly unchanged?: readonly string[];
  /** What the session's own lines save by listing what changed (snapshot.ts). */
  readonly saved?: number;
  /** Parts of the readout to fail on purpose: tests only (snapshot.ts). */
  readonly faults?: readonly string[];
}

/** One committed beat, as a player needs it to place a moment. */
/** A story's video, as an engine elsewhere is asked to draw it. */
export interface VideoJob {
  readonly chapters: readonly JobChapter[];
  readonly beats: readonly BeatEntry[];
  readonly images: ImageTable;
  readonly assets?: AssetTable;
  /** Each picture's data: URL by asset key. */
  readonly hrefs: Readonly<Record<string, string>>;
  readonly title?: string;
  readonly description?: string;
  readonly options: VideoOptions;
}

export interface JobChapter {
  readonly id: string;
  readonly beat: Beat;
  readonly library: number;
  /** Its narration lines, with their real timing once spoken. */
  readonly lines: readonly {
    readonly id: string;
    readonly text: string;
    readonly alignment?: Alignment;
  }[];
  /** Who the story is told to, which paces lines not yet spoken. */
  readonly audience?: Audience;
}

/** Param values a picture is drawn at, over the declared ones. */
export type ParamOverrides = Readonly<Record<string, number | boolean>>;

/**
 * One picture of a drawing: a state drawn as it stands, or a moment of
 * a committed beat as the player shows it.
 */
export type DrawTile =
  | {
      readonly state: Scene;
      readonly library: number;
      readonly params?: ParamOverrides;
      readonly label?: string;
    }
  | {
      /** The beat's index in the job's chapters. */
      readonly chapter: number;
      /** Seconds into the beat. */
      readonly t: number;
      readonly mode: PlayMode;
      readonly params?: ParamOverrides;
      /** Clock readings, as a still or film asks for them. */
      readonly readings?: Readonly<Record<string, number>>;
      /** Printed under the tile; by default its time and spoken word. */
      readonly label?: string;
    }
  | {
      /** The beat's index in the job's chapters. */
      readonly chapter: number;
      /**
       * How far into the beat, from 0 at its start to 1 at its end, as
       * the engine that places it times it: for a picture of a story
       * whose timing nothing outside the engine has, as review draws a
       * submission's frozen content (review.ts). A share of 1 is the
       * moment `at: "end"` names.
       */
      readonly share: number;
      readonly mode: PlayMode;
      readonly label?: string;
    }
  | {
      /** The beat's index in the job's chapters. */
      readonly chapter: number;
      /**
       * A moment of the beat as a poster names it: "start", "end", or a
       * word of its narration, on the timing the engine places it by,
       * as a story's poster is drawn from its frozen content (review.ts's
       * posterJob). A word the beat no longer says draws its end, as
       * the player shows such a poster.
       */
      readonly at: string;
      readonly mode: PlayMode;
      readonly label?: string;
    };

/**
 * Pictures to draw as SVG: one tile alone at `width`, or, given
 * `columns`, a contact sheet of every tile, labeled, `width` wide.
 * Rasterizing is separate, so it can run where resvg does.
 */
export interface DrawJob {
  /** The committed beats a moment tile is placed in, from the first. */
  readonly chapters?: readonly JobChapter[];
  readonly tiles: readonly DrawTile[];
  readonly width: number;
  readonly columns?: number;
  /**
   * Nodes whose keyed elements, parts and anchors to list, where the
   * first tile shows them: see `listParts`.
   */
  readonly parts?: readonly string[];
  /**
   * Draws each tile as the viewer's light theme shows it: on white, its
   * colors restated (scene's `onLight`). A sheet's gutters and labels
   * stay dark.
   */
  readonly light?: boolean;
  /**
   * The session's pictures, for Image nodes. The drawing refers to each
   * by `ASSET_HREF` and its key rather than carrying its bytes, which
   * the session puts in before rasterizing: a job and its drawing stay
   * small enough to cross to an engine elsewhere and back.
   */
  readonly images?: ImageTable;
  /** The versions of the assets the story draws (scene's catalog.ts). */
  readonly assets?: AssetTable;
  /** Reads the side each Callouts label stands on in each tile. */
  readonly sides?: boolean;
  /**
   * Only this part of the frame, enlarged to the picture's width, or to
   * each tile's in a sheet (`frameToSvg`'s `region`).
   */
  readonly region?: Region;
}

/** How many columns a sheet of `count` tiles reads best in. */
export function sheetColumns(count: number): number {
  return count <= 4 ? count : count <= 12 ? 4 : 6;
}

/** How a drawing refers to a picture it shows, by asset key. */
export const ASSET_HREF = "vizmode-asset:";

/** A drawing, and what evaluating each tile found, in tile order. */
export interface Drawing {
  readonly svg: string;
  readonly issues: readonly (readonly Issue[])[];
  /** Each tile's label, as the sheet writes it under the tile. */
  readonly labels?: readonly string[];
  /** The parts the job asked for, listed as the first tile shows them. */
  readonly parts?: string;
  /**
   * When the job asked: the side each Callouts label stands on in each
   * tile, by its node and key, "labels.filter" (scene's `labelSides`).
   */
  readonly sides?: readonly Readonly<Record<string, string>>[];
}

/**
 * The library versions a job may name. An engine in this process takes
 * the loaded components; one elsewhere takes the compiled modules, to
 * load them where it runs.
 */
export interface Libraries {
  library(version: number): Library;
  compiled(version: number): Readonly<Record<string, string>>;
  /**
   * The latest version there is, planned ones included. An engine
   * elsewhere loads every version up to it, whatever a job names, so
   * that one isolate serves all of a session's jobs: films and scene
   * cuts span versions, and versions only grow.
   */
  latest?(): number;
}

/** A library version loaded, or why its modules would not load. */
export type Loaded =
  | { readonly library: Library }
  | { readonly errors: string[] };

/**
 * Runs engine jobs, here or elsewhere, and gives the session the
 * libraries its folds read.
 *
 * A fold reads components: which nodes are layouts, and hooks such as
 * a layout's `addTo`. In this process those are the components
 * themselves. An engine elsewhere gives a library made from a manifest
 * of them instead (manifest.ts), whose hooks answer from what the
 * engine has already been asked; a fold that asks something new leaves
 * it in `missed`, and the session has it answered and folds again.
 */
export interface Engine {
  /**
   * Loads a library version, the standard components with its own, as
   * a fold reads them: the load check of a new version, whose errors
   * name the component whose module failed.
   */
  library(version: number, libraries: Libraries): Promise<Loaded>;
  /**
   * The same at once, where loading is synchronous: in this process,
   * where a session loads each version when it first needs it.
   */
  libraryNow?(version: number, libraries: Libraries): Library;
  /** Hook calls folds made that no answer was known for yet; drains. */
  missed?(): readonly HookCall[];
  /** Asks for answers to hook calls, which later folds then read. */
  answer?(calls: readonly HookCall[], libraries: Libraries): Promise<void>;
  validate(job: ValidateJob, libraries: Libraries): Promise<Checked>;
  warnings(job: WarningsJob, libraries: Libraries): Promise<string[][]>;
  /** The first of a job's states drawn differently, or -1 for none. */
  differs(job: DiffersJob, libraries: Libraries): Promise<number>;
  /** Where a rider's param stops it nearest a point. */
  nearest(job: NearestJob, libraries: Libraries): Promise<Nearest>;
  /** What the picking names in nodes' props pick. */
  picks(job: PicksJob, libraries: Libraries): Promise<Picks>;
  readout(job: ReadoutJob, libraries: Libraries): Promise<string>;
  draw(job: DrawJob, libraries: Libraries): Promise<Drawing>;
  /**
   * In this process only, for what is drawn here frame by frame, such
   * as a video: a player loaded with chapters and their timing.
   */
  player?(
    chapters: readonly JobChapter[],
    library: (version: number) => Library,
    images: ImageTable,
    assets?: AssetTable,
  ): Player;
  /**
   * A story's video, drawn where its components run, for an engine in
   * another process of this computer: the host-local engine, whose
   * player cannot be here.
   */
  video?(job: VideoJob, libraries: Libraries): Promise<StoryVideo>;
  /** In this process only: a scene evaluated as it stands. */
  evaluate?(
    scene: Scene,
    library: Library,
    options: {
      params?: ParamOverrides;
      images?: ImageTable;
      assets?: AssetTable;
    },
  ): Frame;
}

/**
 * What an engine elsewhere is asked, by method, as plain data: the
 * isolate that answers is loaded with the session's versions up to the
 * latest a call names, and nothing else.
 */
export interface EngineCalls {
  manifest: { readonly version: number };
  hooks: { readonly calls: readonly HookCall[] };
  validate: ValidateJob;
  warnings: WarningsJob;
  differs: DiffersJob;
  nearest: NearestJob;
  picks: PicksJob;
  readout: ReadoutJob;
  draw: DrawJob;
}

/** What each method answers. */
export interface EngineAnswers {
  manifest:
    | { readonly manifest: LibraryManifest }
    | { readonly errors: string[] };
  hooks: readonly HookAnswer[];
  validate: Checked;
  warnings: string[][];
  differs: number;
  nearest: Nearest;
  picks: Picks;
  readout: string;
  draw: Drawing;
}

/** The library versions a job names, in ascending order. */
export function jobVersions(
  job:
    | ValidateJob
    | DrawJob
    | WarningsJob
    | DiffersJob
    | NearestJob
    | PicksJob
    | ReadoutJob,
): number[] {
  const out = new Set<number>();
  if ("folded" in job || "param" in job || "nodes" in job) {
    out.add(job.library);
  } else if ("states" in job) {
    for (const s of job.states) {
      out.add(s.library);
    }
    if ("library" in job) {
      out.add(job.library);
    }
  } else if ("scene" in job) {
    out.add(job.library.version);
    if (job.against !== undefined) {
      out.add(job.against.library.version);
    }
  } else {
    for (const c of job.chapters ?? []) {
      out.add(c.library);
    }
    for (const tile of job.tiles) {
      if ("state" in tile) {
        out.add(tile.library);
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}
