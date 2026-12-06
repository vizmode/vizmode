/**
 * Engine jobs: the work that needs the scene evaluator and a library
 * version, done whole. A host runs them where it can afford to load
 * the evaluator, with its fonts and MathJax: the local host in its own
 * process, the hosted service in a Dynamic Worker per set of library
 * versions, so that the Durable Objects that keep sessions never load
 * them. The session decides what to check and what to draw; a job only
 * evaluates.
 *
 * A job is plain data, so it can cross an RPC boundary by structured
 * clone, and it names library versions by number rather than holding
 * them. The engine that runs it resolves each number to components:
 * from the session's loaded libraries in this process, or from the
 * compiled modules a remote engine was loaded with.
 *
 * Why these two jobs, and not one per evaluation. A remote engine can
 * only be called asynchronously, and `evaluateScene` is synchronous and
 * called many times per answer: once per step of a beat, per sampled
 * value of an animated param, per tile of a film. So the boundary is
 * drawn around everything one answer needs, the check of a beat or a
 * picture, and each crossing carries the whole of it.
 */

import type {
  Beat,
  Folded,
  Frame,
  ImageTable,
  Issue,
  Library,
  PlayMode,
  Scene,
  Shaper,
} from "@vizmode/scene";
import { Player, frameToSvg, timingFromAlignment } from "@vizmode/scene";
import type { Tile } from "./film.ts";
import { contactSheet, tileLabel } from "./film.ts";
import type { Alignment } from "./host.ts";
import { settle, validateStates } from "./validate.ts";

/** Checks every state a folded beat passes through; see validateStates. */
export interface ValidateJob {
  readonly folded: Folded;
  /** The library version the beat was folded with. */
  readonly library: number;
  readonly playOrder?: "error" | "warning";
  /** The session's pictures, for Image nodes. */
  readonly images?: ImageTable;
}

/** What validating a beat found. */
export interface Checked {
  readonly errors: string[];
  readonly warnings: string[];
}

/** One committed beat, as a player needs it to place a moment. */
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
   * The session's pictures, for Image nodes. The drawing refers to each
   * by `ASSET_HREF` and its key rather than carrying its bytes, which
   * the session puts in before rasterizing: a job and its drawing stay
   * small enough to cross to an engine elsewhere and back.
   */
  readonly images?: ImageTable;
}

/** How a drawing refers to a picture it shows, by asset key. */
export const ASSET_HREF = "vizmode-asset:";

/** A drawing, and what evaluating each tile found, in tile order. */
export interface Drawing {
  readonly svg: string;
  readonly issues: readonly (readonly Issue[])[];
}

/**
 * The library versions a job may name. An engine in this process takes
 * the loaded components; one elsewhere takes the compiled modules, to
 * load them where it runs.
 */
export interface Libraries {
  library(version: number): Library;
  compiled(version: number): Readonly<Record<string, string>>;
}

/** Runs engine jobs, here or elsewhere. */
export interface Engine {
  validate(job: ValidateJob, libraries: Libraries): Promise<Checked>;
  draw(job: DrawJob, libraries: Libraries): Promise<Drawing>;
}

/** The library versions a job names, in ascending order. */
export function jobVersions(job: ValidateJob | DrawJob): number[] {
  const out = new Set<number>();
  if ("folded" in job) {
    out.add(job.library);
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

/** Runs jobs in this process, with the session's own libraries. */
export function inProcessEngine(shaper: Shaper): Engine {
  return {
    validate: (job, libraries) =>
      runValidate(job, (v) => libraries.library(v), shaper),
    draw: (job, libraries) => runDraw(job, (v) => libraries.library(v), shaper),
  };
}

/** A validate job's work, wherever it runs. */
export function runValidate(
  job: ValidateJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<Checked> {
  return validateStates(job.folded, library(job.library), shaper, {
    ...(job.playOrder === undefined ? {} : { playOrder: job.playOrder }),
    ...(job.images === undefined ? {} : { images: job.images }),
  });
}

/** A draw job's work, wherever it runs. */
export async function runDraw(
  job: DrawJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<Drawing> {
  // Built only when a tile needs it: placing a moment folds every
  // chapter before it, which a still of a state does not need.
  let player: Player | undefined;
  const tiles: Tile[] = [];
  const issues: (readonly Issue[])[] = [];
  for (const tile of job.tiles) {
    let frame: Pick<Frame, "marks" | "view" | "issues">;
    let label: string;
    if ("state" in tile) {
      frame = await settle(tile.state, library(tile.library), shaper, {
        params: tile.params ?? {},
        ...(job.images === undefined ? {} : { images: job.images }),
      });
      label = tile.label ?? "";
    } else {
      player ??= playerOf(job.chapters ?? [], library, shaper, job.images);
      const p = player;
      const played = await drawn(() =>
        p.frame(
          tile.chapter,
          tile.t,
          tile.mode,
          tile.params,
          undefined,
          tile.readings,
        ),
      );
      frame = played;
      label = tile.label ?? tileLabel(tile.t, played);
    }
    tiles.push({ frame, label });
    issues.push(frame.issues);
  }
  const held = job.images ?? {};
  const known = new Set(Object.values(held).map((i) => i.key));
  const images = (key: string) =>
    known.has(key) ? `${ASSET_HREF}${key}` : undefined;
  const svg =
    job.columns === undefined && tiles.length === 1
      ? frameToSvg(tiles[0]!.frame, { width: job.width, images })
      : contactSheet(
          tiles,
          { width: job.width, columns: job.columns ?? tiles.length, images },
          shaper,
        );
  return { svg, issues };
}

/**
 * A player loaded with chapters and the narration timing known for
 * them, as the session plays its committed beats.
 */
export function playerOf(
  chapters: readonly JobChapter[],
  library: (version: number) => Library,
  shaper: Shaper,
  images: ImageTable = {},
): Player {
  const player = new Player(shaper);
  player.images = images;
  for (const c of chapters) {
    player.push({ id: c.id, beat: c.beat, library: library(c.library) });
    for (const line of c.lines) {
      if (line.alignment !== undefined) {
        player.setTiming(
          c.id,
          line.id,
          timingFromAlignment(line.text, line.alignment),
        );
      }
    }
  }
  return player;
}

/**
 * Draws until the fonts and math a frame needs have loaded, so a
 * picture never lacks a glyph that was still on its way.
 */
export async function drawn<F extends { readonly pending?: Promise<unknown> }>(
  draw: () => F,
): Promise<F> {
  let frame = draw();
  for (let tries = 0; frame.pending !== undefined && tries < 5; tries++) {
    await frame.pending;
    frame = draw();
  }
  return frame;
}
