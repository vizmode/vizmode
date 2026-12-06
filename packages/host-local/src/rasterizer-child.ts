/**
 * The rasterizer's own process. resvg is native code, and a panic in it
 * aborts whatever process it runs in; here, that is only this one.
 */

import { Resvg } from "@resvg/resvg-js";

process.on("message", (m: { id: number; svg: string }) => {
  try {
    const png = new Resvg(m.svg).render().asPng();
    process.send!({ id: m.id, png });
  } catch (err) {
    process.send!({
      id: m.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
