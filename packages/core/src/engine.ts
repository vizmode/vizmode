/**
 * Engine jobs run here: the evaluator's side of the seam in jobs.ts. The
 * local host runs them in its own process, with the session's loaded
 * components; the hosted service runs the same functions in a Dynamic
 * Worker loaded with a session's compiled components.
 */

import type {
  Component,
  Frame,
  ImageTable,
  Issue,
  Library,
  Scene,
  Shaper,
} from "@vizmode/scene";
import {
  LIGHT,
  LIGHT_BACKGROUND,
  Player,
  STANDARD_COMPONENTS,
  evaluateScene,
  frameToSvg,
  labelSides,
  listParts,
  nearestAlong,
  picksIn,
  refillLoopBudget,
  standardProps,
  timingFromAlignment,
} from "@vizmode/scene";
import type { Tile } from "./film.ts";
import { contactSheet, tileLabel } from "./film.ts";
import type { ModuleLoader } from "./host.ts";
import type {
  Checked,
  DiffersJob,
  DrawJob,
  Nearest,
  NearestJob,
  Picks,
  PicksJob,
  Drawing,
  Engine,
  EngineAnswers,
  EngineCalls,
  JobChapter,
  Libraries,
  ReadoutJob,
  ValidateJob,
  WarningsJob,
} from "./jobs.ts";
import { ASSET_HREF } from "./jobs.ts";
import { answerHooks, describeLibrary } from "./manifest.ts";
import { snapshot } from "./snapshot.ts";
import { settle, validateStates, warningsAt } from "./validate.ts";

export * from "./jobs.ts";

/**
 * Runs jobs in this process, with the session's own libraries, which
 * `loader` loads from their compiled modules.
 */
export function inProcessEngine(shaper: Shaper, loader: ModuleLoader): Engine {
  const load = (version: number, libraries: Libraries): Library =>
    withStandard(
      version === 0
        ? new Map()
        : loader.load(new Map(Object.entries(libraries.compiled(version)))),
    );
  return {
    library: (version, libraries) => {
      try {
        return Promise.resolve({ library: load(version, libraries) });
      } catch (err) {
        return Promise.resolve({
          errors: [err instanceof Error ? err.message : String(err)],
        });
      }
    },
    libraryNow: load,
    validate: (job, libraries) =>
      runValidate(job, (v) => libraries.library(v), shaper),
    warnings: (job, libraries) =>
      runWarnings(job, (v) => libraries.library(v), shaper),
    differs: (job, libraries) =>
      runDiffers(job, (v) => libraries.library(v), shaper),
    nearest: (job, libraries) =>
      runNearest(job, (v) => libraries.library(v), shaper),
    picks: (job, libraries) =>
      runPicks(job, (v) => libraries.library(v), shaper),
    readout: (job, libraries) =>
      runReadout(job, (v) => libraries.library(v), shaper),
    draw: (job, libraries) => runDraw(job, (v) => libraries.library(v), shaper),
    player: (chapters, library, images) =>
      playerOf(chapters, library, shaper, images),
    evaluate: (scene, library, options) =>
      evaluateScene(scene, library, shaper, options),
  };
}

/** The standard components, then a version's own. */
export function withStandard(own: ReadonlyMap<string, Component>): Library {
  return new Map([...STANDARD_COMPONENTS, ...own]);
}

/**
 * Answers a call an engine elsewhere was sent (remote.ts), with the
 * library versions it was loaded with: what an engine isolate runs.
 * `library` throws an Error naming the component when a version's
 * modules do not load, which a manifest call answers as errors.
 */
export async function runCall<M extends keyof EngineCalls>(
  method: M,
  job: EngineCalls[M],
  library: (version: number) => Library,
  shaper: () => Promise<Shaper>,
): Promise<EngineAnswers[M]> {
  type Answer = EngineAnswers[M];
  const call: EngineCalls[keyof EngineCalls] = job;
  switch (method) {
    case "manifest": {
      const { version } = call as EngineCalls["manifest"];
      try {
        return { manifest: describeLibrary(library(version)) } as Answer;
      } catch (err) {
        return {
          errors: [err instanceof Error ? err.message : String(err)],
        } as Answer;
      }
    }
    case "hooks":
      // Hooks run component code: its loops get a fresh budget, as
      // an evaluation gives them.
      refillLoopBudget();
      return answerHooks(
        (call as EngineCalls["hooks"]).calls,
        library,
      ) as unknown as Answer;
    case "validate":
      return (await runValidate(
        call as ValidateJob,
        library,
        await shaper(),
      )) as Answer;
    case "warnings":
      return (await runWarnings(
        call as WarningsJob,
        library,
        await shaper(),
      )) as Answer;
    case "differs":
      return (await runDiffers(
        call as DiffersJob,
        library,
        await shaper(),
      )) as Answer;
    case "nearest":
      return (await runNearest(
        call as NearestJob,
        library,
        await shaper(),
      )) as Answer;
    case "picks":
      return (await runPicks(
        call as PicksJob,
        library,
        await shaper(),
      )) as Answer;
    case "readout":
      return (await runReadout(
        call as ReadoutJob,
        library,
        await shaper(),
      )) as Answer;
    case "draw":
      return (await runDraw(
        call as DrawJob,
        library,
        await shaper(),
      )) as Answer;
    default:
      throw new Error(`no engine method "${String(method)}"`);
  }
}

/** A warnings job's work, wherever it runs. */
export async function runWarnings(
  job: WarningsJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<string[][]> {
  const out: string[][] = [];
  for (const s of job.states) {
    out.push(await warningsAt(s.scene, library(s.library), shaper, job.images));
  }
  return out;
}

/**
 * A differs job's work, wherever it runs: each state drawn with its own
 * version and with the job's, until two drawings differ. Drawings are
 * compared as the SVG they write, so a change no pixel shows is none.
 */
export async function runDiffers(
  job: DiffersJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<number> {
  const options = job.images === undefined ? {} : { images: job.images };
  const drawn = async (scene: Scene, version: number): Promise<string> =>
    frameToSvg(await settle(scene, library(version), shaper, options), {
      width: 320,
    });
  for (const [i, s] of job.states.entries()) {
    if (s.library === job.library) {
      continue;
    }
    if (
      (await drawn(s.scene, s.library)) !== (await drawn(s.scene, job.library))
    ) {
      return i;
    }
  }
  return -1;
}

/** A nearest job's work, wherever it runs. */
export async function runNearest(
  job: NearestJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<Nearest> {
  const frame = await settle(
    job.scene,
    library(job.library),
    shaper,
    job.images === undefined ? {} : { images: job.images },
  );
  const found = nearestAlong(job.scene, frame, job.param, job.name);
  return typeof found === "string" ? { error: found } : found;
}

/** A picks job's work, wherever it runs. */
export async function runPicks(
  job: PicksJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<Picks> {
  const lib = library(job.library);
  const frame = await settle(
    job.scene,
    lib,
    shaper,
    job.images === undefined ? {} : { images: job.images },
  );
  return picksIn(job.scene, frame, lib, job.nodes);
}

/** A readout job's work, wherever it runs. */
export async function runReadout(
  job: ReadoutJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<string> {
  // As the session drew it before the seam: evaluated once, without
  // waiting for a font still on its way, which a readout names no glyph
  // of. An evaluation that fails, a fault in VizMode, leaves the readout
  // what needs no drawing.
  let frame: Frame | undefined;
  try {
    if (job.faults?.includes("drawing") === true) {
      throw new Error("a fault made on purpose in drawing");
    }
    frame = evaluateScene(
      job.scene,
      library(job.library.version),
      shaper,
      job.images === undefined ? {} : { images: job.images },
    );
  } catch {
    frame = undefined;
  }
  return snapshot({
    scene: job.scene,
    frame,
    beat: job.beat,
    beats: job.beats,
    library: job.library,
    events: job.events,
    edits: job.edits,
    ...(job.full === true ? { full: true } : {}),
    ...(job.faults === undefined ? {} : { faults: job.faults }),
  });
}

/** A validate job's work, wherever it runs. */
export async function runValidate(
  job: ValidateJob,
  library: (version: number) => Library,
  shaper: Shaper,
): Promise<Checked> {
  const lib = library(job.library);
  const { folded } = job;
  const checked = await validateStates(folded, lib, shaper, {
    ...(job.inMotion === undefined ? {} : { inMotion: job.inMotion }),
    ...(job.images === undefined ? {} : { images: job.images }),
    ...(job.audience === undefined ? {} : { audience: job.audience }),
  });
  return {
    ...checked,
    standard: standardProps([folded.start, ...folded.states], lib),
  };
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
  const sides: Record<string, string>[] = [];
  let parts: string | undefined;
  for (const tile of job.tiles) {
    let frame: Pick<Frame, "marks" | "nodes" | "view" | "issues">;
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
      const t =
        "share" in tile
          ? tile.share * p.duration(tile.chapter, tile.mode)
          : "at" in tile
            ? momentOrEnd(p, tile.chapter, tile.at)
            : tile.t;
      const params = "t" in tile ? tile.params : undefined;
      const readings = "t" in tile ? tile.readings : undefined;
      const played = await drawn(() =>
        p.frame(tile.chapter, t, tile.mode, params, undefined, readings),
      );
      frame = played;
      label = tile.label ?? tileLabel(t, played);
    }
    tiles.push({ frame, label });
    issues.push(frame.issues);
    if (job.sides === true) {
      sides.push(Object.fromEntries(labelSides(frame)));
    }
    if (job.parts !== undefined && parts === undefined) {
      parts = listParts(frame, job.parts);
    }
  }
  const held = job.images ?? {};
  const known = new Set(Object.values(held).map((i) => i.key));
  const images = (key: string) =>
    known.has(key) ? `${ASSET_HREF}${key}` : undefined;
  const svg =
    job.columns === undefined && tiles.length === 1
      ? frameToSvg(tiles[0]!.frame, {
          width: job.width,
          images,
          ...(job.light === true
            ? { look: LIGHT, background: LIGHT_BACKGROUND }
            : {}),
        })
      : contactSheet(
          tiles,
          {
            width: job.width,
            columns: job.columns ?? tiles.length,
            images,
            ...(job.region === undefined ? {} : { region: job.region }),
          },
          shaper,
        );
  return {
    svg,
    issues,
    labels: tiles.map((t) => t.label),
    ...(parts === undefined ? {} : { parts }),
    ...(job.sides === true ? { sides } : {}),
  };
}

/**
 * When a poster's moment comes in its beat: the word's time, or the
 * beat's end where the beat no longer says the word, as the player
 * shows such a poster (viewer.ts's atPoster).
 */
function momentOrEnd(p: Player, chapter: number, at: string): number {
  try {
    return p.moment(chapter, at);
  } catch {
    return p.moment(chapter, "end");
  }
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
    player.push({
      id: c.id,
      beat: c.beat,
      library: library(c.library),
      ...(c.audience === undefined ? {} : { audience: c.audience }),
    });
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
