/**
 * Writes a story whose component imports the story's data (#200) into
 * a sessions folder, for the scripts that read stories from disk
 * (parity.ts, measure.ts, export-memory.ts) to be run on one:
 *
 *     node scripts/data-story.ts <home>
 *
 * then `VIZMODE_HOME=<home> node scripts/parity.ts --only data-story`.
 * Two beats: the second sends the data again, so the story holds two
 * versions, each with its own. Captions only; nothing leaves the
 * machine.
 */

import path from "node:path";
import { Session } from "@vizmode/core";
import { NullChannel, loadShaper, localHost } from "@vizmode/host-local";

const home = process.argv[2];
if (home === undefined) {
  throw new Error("usage: node scripts/data-story.ts <home>");
}
const id = "data-story";
const islands = [
  [
    [-3, -1],
    [-1, -1.5],
    [-0.5, 1],
    [-2.5, 1.5],
  ],
  [
    [1, -1],
    [3, -0.5],
    [2, 1.5],
  ],
];
const s = await Session.open(
  id,
  localHost({
    session: id,
    shaper: await loadShaper(),
    channel: new NullChannel(),
    tts: null,
    root: path.join(home, "sessions"),
  }),
);
for (const beat of [
  {
    story: { title: "Islands from data" },
    library: {
      Coast: `import coasts from "data:coasts";
import { component, z, polygon } from "vizmode";
export default component({
  props: z.object({}),
  render: () => coasts.map((c, i) => polygon(c, { key: "c" + i, fill: "teal" })),
});`,
    },
    data: { coasts: islands },
    script: [
      { say: "Two islands." },
      { add: { id: "map", use: "Coast", props: {} } },
    ],
  },
  {
    data: {
      coasts: [
        ...islands,
        [
          [-1, -3],
          [1, -3],
          [0, -2],
        ],
      ],
    },
    script: [{ say: "And a third rises." }],
  },
]) {
  const r = await s.submit(beat);
  if (!r.ok) {
    throw new Error(r.errors.join("; "));
  }
}
console.log(
  `${path.join(home, "sessions", id)}: ${s.record.beats.length} beats, ${s.record.libraries.length} versions`,
);
