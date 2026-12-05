/**
 * Renders a scene file to PNG and prints what evaluation reported.
 *
 *     node test/render.ts scene.json out.png [param=value ...]
 */

import fs from "node:fs";
import { Resvg } from "@resvg/resvg-js";
import {
  STANDARD_COMPONENTS,
  evaluateScene,
  formatIssue,
  frameToSvg,
} from "../src/index.ts";
import type { Scene } from "../src/index.ts";
import { testShaper } from "./fixtures.ts";

const [input, output, ...overrides] = process.argv.slice(2);
if (input === undefined || output === undefined) {
  console.error(
    "usage: node test/render.ts scene.json out.png [param=value ...]",
  );
  process.exit(2);
}
const scene = JSON.parse(fs.readFileSync(input, "utf8")) as Scene;
const params: Record<string, number | boolean> = {};
for (const o of overrides) {
  const [k = "", v = ""] = o.split("=");
  params[k] = v === "true" ? true : v === "false" ? false : Number(v);
}
const shaper = await testShaper();
const t0 = performance.now();
let frame = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params });
while (frame.pending !== undefined) {
  await frame.pending;
  frame = evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params });
}
const ms = performance.now() - t0;
const t1 = performance.now();
evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params });
console.log(
  `evaluated in ${ms.toFixed(1)} ms (warm ${(performance.now() - t1).toFixed(1)} ms), ${frame.marks.length} marks`,
);
for (const issue of frame.issues) {
  console.log(`${issue.severity}: ${formatIssue(issue)}`);
}
fs.writeFileSync(output, new Resvg(frameToSvg(frame)).render().asPng());
