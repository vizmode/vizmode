/**
 * Rasterizes SVG with resvg, in a child process. Text arrives as paths,
 * so no fonts are needed. PNGs, which the model and the pages are
 * given, come from resvg's WebAssembly build, as the hosted service's
 * do, and so are the same picture; a video's raw frames come from its
 * native build (rasterizer-child.ts).
 *
 * A panic in native resvg aborts the process it runs in, and a picture
 * of one unlucky scene once took the whole MCP server down with it; one
 * in its WebAssembly leaves it unusable. In a child process, a panic
 * costs only that picture: it is reported as an error, and the next
 * picture starts a fresh child.
 */

import { fork } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Rasterizer } from "@vizmode/core";

const CHILD = fileURLToPath(new URL("./rasterizer-child.ts", import.meta.url));

/**
 * resvg's WebAssembly memory only grows, so a child that has drawn a
 * large picture is replaced once it holds this much and has nothing in
 * hand, as the hosted service replaces its raster isolate (mcp's
 * RASTER_RECYCLE_BYTES). Frames and films of every story on disk took
 * at most 24 MB.
 */
const RECYCLE_BYTES = 64 * 1024 * 1024;

interface Pending {
  resolve(bytes: Uint8Array): void;
  reject(err: Error): void;
  /** The child drawing it, whose end fails only its own pictures. */
  readonly child: ChildProcess;
}

export class ResvgRasterizer implements Rasterizer {
  #child: ChildProcess | null = null;
  readonly #pending = new Map<number, Pending>();
  #next = 0;

  png(svg: string): Promise<Uint8Array> {
    return this.#draw(svg, false);
  }

  /**
   * The picture as raw pixels, four bytes (RGBA) a pixel, row by row:
   * what a video encoder takes.
   */
  pixels(svg: string): Promise<Uint8Array> {
    return this.#draw(svg, true);
  }

  /** How many pictures are being drawn now. */
  get busy(): number {
    return this.#pending.size;
  }

  /** The child process's id, while there is one. */
  get pid(): number | undefined {
    return this.#child?.pid;
  }

  /** Ends the child process; a later picture starts another. */
  close(): void {
    this.#child?.kill();
    this.#child = null;
  }

  #draw(svg: string, raw: boolean): Promise<Uint8Array> {
    const child = this.#spawn();
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject, child });
      // Only work in hand keeps the process alive, so a CLI still exits:
      // the child and its message channel each hold it open.
      hold(child, true);
      child.send({ id, svg, raw });
    });
  }

  #spawn(): ChildProcess {
    if (this.#child !== null) {
      return this.#child;
    }
    const child = fork(CHILD, [], {
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
    });
    let stderr = "";
    child.stderr?.on("data", (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-2000);
    });
    child.on(
      "message",
      (m: {
        id: number;
        png?: Uint8Array;
        pixels?: Uint8Array;
        held?: number;
        error?: string;
      }) => {
        const p = this.#pending.get(m.id);
        this.#pending.delete(m.id);
        if (this.#pending.size === 0) {
          hold(child, false);
        }
        if (
          (m.held ?? 0) > RECYCLE_BYTES &&
          this.#pending.size === 0 &&
          this.#child === child
        ) {
          this.close();
        }
        if (p === undefined) {
          return;
        }
        if (m.pixels !== undefined) {
          // Already this process's own copy, and large: used as it came.
          p.resolve(m.pixels);
        } else if (m.png !== undefined) {
          p.resolve(new Uint8Array(m.png));
        } else {
          p.reject(
            new Error(
              `the picture could not be drawn: ${m.error ?? "unknown error"}`,
            ),
          );
        }
      },
    );
    child.on("exit", (code, signal) => {
      // A child closed on purpose may exit after its successor started.
      if (this.#child === child) {
        this.#child = null;
      }
      // resvg's own words name its source files, which no model reads:
      // they are the error's cause, for the error log (#214).
      // Native resvg's panic names its place; its WebAssembly traps with
      // no more than "unreachable".
      const why =
        /panicked at ([^\n]*)/.exec(stderr)?.[0] ??
        /RuntimeError: [^\n]*/.exec(stderr)?.[0] ??
        `exit ${signal ?? code}`;
      const err = new Error(
        `the picture could not be drawn: the renderer failed on this scene. Nothing was lost; try a different moment, or tell VizMode with scene_feedback`,
        { cause: new Error(`resvg: ${why}`) },
      );
      for (const [id, p] of this.#pending) {
        if (p.child === child) {
          p.reject(err);
          this.#pending.delete(id);
        }
      }
    });
    hold(child, false);
    this.#child = child;
    return child;
  }
}

/** Whether a child keeps this process alive. */
function hold(child: ChildProcess, on: boolean): void {
  // The child, its message channel and the pipe its errors come back on
  // each hold this process open.
  const channel = child.channel as
    | { ref(): void; unref(): void }
    | null
    | undefined;
  const stderr = child.stderr as { ref?(): void; unref?(): void } | null;
  if (on) {
    child.ref();
    channel?.ref();
    stderr?.ref?.();
  } else {
    child.unref();
    channel?.unref();
    stderr?.unref?.();
  }
}

/**
 * Several rasterizer processes drawing at once, for a video's many
 * frames. Each picture goes to the least busy, and a panic still costs
 * only the pictures in that one process.
 */
export class RasterizerPool {
  readonly #workers: ResvgRasterizer[];

  constructor(size: number) {
    this.#workers = Array.from(
      { length: Math.max(1, size) },
      () => new ResvgRasterizer(),
    );
  }

  pixels(svg: string): Promise<Uint8Array> {
    const idlest = this.#workers.reduce((a, b) => (b.busy < a.busy ? b : a));
    return idlest.pixels(svg);
  }

  close(): void {
    for (const w of this.#workers) {
      w.close();
    }
  }
}
