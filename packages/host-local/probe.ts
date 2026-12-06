import { ResvgRasterizer } from "./src/rasterizer.ts";
const r = new ResvgRasterizer();
const t = Date.now();
const png = await Promise.race([
  r.png(
    '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="5" height="5"/></svg>',
  ),
  new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 5000)),
]);
console.log("png", (png as Uint8Array).length, Date.now() - t, "ms");
