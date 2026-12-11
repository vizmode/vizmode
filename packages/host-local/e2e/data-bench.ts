/**
 * Measures what a story's data saves the model (#200): a component
 * drawing coastlines from about 20 KB of coordinates, as "Plate
 * tectonics" did, written both ways, the coordinates inline in its
 * source and as the story's data, and committed in a local session
 * each way, so every count is of a beat that holds.
 *
 *     node packages/host-local/e2e/data-bench.ts
 *
 * For each way it prints the characters of scene_beat's arguments, as
 * the model writes them in its call: the first beat, and then a fix to
 * how the component draws (a fill and a stroke), sent as its whole
 * source, as that session sent it, and as edits. A file read on this
 * computer is the third way in, whose data never passes through the
 * model at all.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "../test/temp.ts";

/** Coastlines: closed walks round a few centers, to two decimals, about 20 KB. */
function coastlines(): number[][][] {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const centers = [
    [-100, 45],
    [-60, -15],
    [20, 50],
    [20, 0],
    [90, 40],
    [135, -25],
  ];
  return centers.map(([cx, cy]) => {
    const n = 220;
    let r = 18;
    return Array.from({ length: n }, (_, i) => {
      r = Math.max(8, Math.min(30, r + (random() - 0.5) * 3));
      const a = (i / n) * 2 * Math.PI;
      const x = cx! + r * Math.cos(a) * 1.4;
      const y = cy! + r * Math.sin(a);
      return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    });
  });
}

const COASTS = coastlines();

/** The drawing, with the coastlines from `from`: the data, or inline. */
const drawing = (
  from: string,
  fill: string,
) => `import { component, z, polygon } from "vizmode";
${from}
// Longitude and latitude onto the frame: 16 by 9, 0,0 its middle.
const project = ([lon, lat]: number[]) => [(lon / 180) * 7.6, (lat / 90) * 4.2];
export default component({
  describe: "The continents' coastlines, from their coordinates.",
  props: z.object({ t: z.number().default(0) }),
  render: (p) =>
    COASTS.map((coast, i) =>
      polygon(coast.map((pt) => project([pt[0]! + p.t * (i % 2 === 0 ? 4 : -4), pt[1]!])), {
        key: "land" + i,
        fill: "${fill}",
        color: "ink",
        width: 0.02,
      }),
    ),
});`;

const INLINE = (fill: string) =>
  drawing(`const COASTS: number[][][] = ${JSON.stringify(COASTS)};`, fill);
const AS_DATA = (fill: string) =>
  drawing(`import COASTS from "data:coasts";`, fill);

const SCRIPT = [
  { say: "The continents, as they sit today." },
  { add: { id: "map", use: "Coasts", props: {} } },
];

const FIX = { old: 'fill: "teal"', new: 'fill: "green-dark"' };

const shaper = await loadShaper();
const root = await tempDir("vizmode-data-bench-");
const file = path.join(root, "coasts.json");
await fs.writeFile(file, JSON.stringify(COASTS));

let n = 0;
async function measure(
  name: string,
  first: Record<string, unknown>,
  whole: Record<string, unknown>,
): Promise<void> {
  const id = `bench-${++n}`;
  const s = await Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
    }),
  );
  const sizes: number[] = [];
  for (const args of [
    first,
    { replace: "b1", library: { Coasts: { edits: [FIX] } } },
    whole,
  ]) {
    const r = await s.submit(args);
    if (!r.ok) {
      throw new Error(`${name}: ${r.errors.join("; ")}`);
    }
    sizes.push(JSON.stringify(args).length);
  }
  const [a, c, b] = sizes;
  console.log(
    `${name.padEnd(22)} first beat ${String(a).padStart(6)} · fix, whole source ${String(b).padStart(6)} · fix, as edits ${String(c).padStart(4)}`,
  );
}

console.log(
  `coastlines: ${COASTS.flat().length} points, ${JSON.stringify(COASTS).length} characters as JSON\n`,
);
await measure(
  "inline in the source",
  { script: SCRIPT, library: { Coasts: INLINE("teal") } },
  { replace: "b1", library: { Coasts: INLINE("gold-dark") } },
);
await measure(
  "as data, sent as JSON",
  {
    script: SCRIPT,
    library: { Coasts: AS_DATA("teal") },
    data: { coasts: COASTS },
  },
  { replace: "b1", library: { Coasts: AS_DATA("gold-dark") } },
);
await measure(
  "as data, from a file",
  {
    script: SCRIPT,
    library: { Coasts: AS_DATA("teal") },
    data: { coasts: { file } },
  },
  { replace: "b1", library: { Coasts: AS_DATA("gold-dark") } },
);
