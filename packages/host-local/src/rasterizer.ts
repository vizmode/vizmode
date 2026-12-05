/** Rasterizes SVG with resvg. Text arrives as paths, so no fonts are needed. */

import { Resvg } from "@resvg/resvg-js";
import type { Rasterizer } from "@vizmode/core";

export class ResvgRasterizer implements Rasterizer {
  png(svg: string): Promise<Uint8Array> {
    return Promise.resolve(new Resvg(svg).render().asPng());
  }
}
