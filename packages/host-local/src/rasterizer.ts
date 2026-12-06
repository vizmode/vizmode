/**
 * Rasterizes SVG with resvg, in a child process. Text arrives as paths,
 * so no fonts are needed.
 *
 * resvg is native code: a panic in it aborts the process it runs in, and
 * a picture of one unlucky scene once took the whole MCP server down
 * with it. In a child process, a panic costs only that picture: it is
 * reported as an error, and the next picture starts a fresh child.
 */

import { fork } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Rasterizer } from "@vizmode/core";

const CHILD = fileURLToPath(new URL("./rasterizer-child.ts", import.meta.url));

interface Pending {
  resolve(png: Uint8Array): void;
  reject(err: Error): void;
}

export class ResvgRasterizer implements Rasterizer {
  #child: ChildProcess | null = null;
  readonly #pending = new Map<number, Pending>();
  #next = 0;

  png(svg: string): Promise<Uint8Array> {
    const child = this.#spawn();
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      // Only work in hand keeps the process alive, so a CLI still exits:
      // the child and its message channel each hold it open.
      hold(child, true);
      child.send({ id, svg });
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
      (m: { id: number; png?: Uint8Array; error?: string }) => {
        const p = this.#pending.get(m.id);
        this.#pending.delete(m.id);
        if (this.#pending.size === 0) {
          hold(child, false);
        }
        if (p === undefined) {
          return;
        }
        if (m.png !== undefined) {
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
      this.#child = null;
      const why =
        /panicked at ([^\n]*)/.exec(stderr)?.[0] ?? `exit ${signal ?? code}`;
      const err = new Error(
        `the picture could not be drawn: the renderer failed on this scene (${why}). Nothing was lost; try a different moment, or tell VizMode with scene_feedback`,
      );
      for (const p of this.#pending.values()) {
        p.reject(err);
      }
      this.#pending.clear();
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
