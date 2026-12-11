/**
 * The rasterizer isolate: resvg's WebAssembly build, alone in a Dynamic
 * Worker, turning SVG into PNG. It is kept apart from the engine for
 * the reason the local host keeps resvg in a child process: a failure
 * in it, or the memory a large picture takes, costs only this isolate.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "./resvg.wasm";

/** Text arrives as outlines, so resvg needs no fonts; see host-local. */
const OPTIONS = { font: { loadSystemFonts: false } };

/**
 * resvg's linear memory. A WebAssembly memory only ever grows, and the
 * isolate's limit counts it, yet the inspector's heap figures leave it
 * out; resvg's glue does not export it, so it is caught as resvg is
 * instantiated, to be reported.
 */
let memory: WebAssembly.Memory | undefined;
const instantiate = WebAssembly.instantiate.bind(WebAssembly);
WebAssembly.instantiate = async (
  module: WebAssembly.Module,
  imports?: WebAssembly.Imports,
) => {
  const instance = await instantiate(module, imports);
  memory = instance.exports["memory"] as WebAssembly.Memory;
  return instance;
};

let ready: Promise<void> | undefined;

export default class Rasterizer extends WorkerEntrypoint {
  async png(svg: string): Promise<Uint8Array> {
    ready ??= initWasm(wasm);
    await ready;
    // A panic traps here, and this isolate is given no more pictures
    // (IsolateRasterizer): freeing what it held would only throw again.
    const resvg = new Resvg(svg, OPTIONS);
    const image = resvg.render();
    resvg.free();
    try {
      return image.asPng();
    } finally {
      image.free();
    }
  }

  /** The bytes of resvg's linear memory, 0 before the first picture. */
  memory(): number {
    return memory?.buffer.byteLength ?? 0;
  }
}
