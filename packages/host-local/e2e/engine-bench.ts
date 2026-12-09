/**
 * Measures what a check and a beat cost through the local host as
 * `vizmode serve` assembles it: the session opened, a story with its
 * own components committed, then a check of a further beat and a commit
 * of it, each run `--runs` times. Prints the first (cold) and the median
 * of the rest, in milliseconds.
 *
 *     node packages/host-local/e2e/engine-bench.ts [--runs 7] [--in-process]
 *
 * `--in-process` runs the components in this process, as the local host
 * did before its engine had a process of its own (child-engine.ts).
 *
 * No voice: narration is off, as in every test.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localEngineProcess, localHost } from "../src/host.ts";

const { values } = parseArgs({
  options: { runs: { type: "string" }, "in-process": { type: "boolean" } },
});
const runs = Number(values.runs ?? 7);

const COMPONENT = `import { component, z, axes, fn, circle } from "vizmode";
export default component({
  props: z.object({ lr: z.number() }),
  render(p, ctx) {
    const a = axes({ x: [-3, 3], y: [-0.5, 9], width: 6, height: 4 });
    const f = fn("x^2", ctx.params);
    const dots = [];
    let x = 2.5;
    for (let i = 0; i < 12; i++) {
      dots.push(circle(0.08, { key: "d" + i, at: a.map(x, f(x)), fill: "yellow", stroke: null }));
      x = x - p.lr * 2 * x;
    }
    return [a.el, a.plot(f, { key: "curve", color: "blue" }), ...dots];
  },
});`;

const first = {
  library: { Steps: COMPONENT },
  params: { lr: { value: 0.3, min: 0, max: 1.2 } },
  script: [
    { say: "A loss curve, and the steps of descent." },
    { add: { id: "steps", use: "Steps", props: { lr: { $: "lr" } } } },
  ],
};
const next = {
  script: [
    { say: "A larger step overshoots." },
    { animate: "lr", to: 0.9 },
    {
      add: {
        id: "note",
        use: "Box",
        props: { label: "overshoot" },
        place: { at: "topRight" },
      },
    },
  ],
};

const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-bench-"));
const shaper = await loadShaper();
// As `vizmode serve` does as it starts: the engine process, warmed.
const tw = performance.now();
if (values["in-process"] !== true) {
  await localEngineProcess().warm();
}
const warmed = performance.now() - tw;
const t0 = performance.now();
const host = localHost({
  session: "bench",
  shaper,
  tts: null,
  root,
  // As before the engine had a process of its own, for comparison.
  ...(values["in-process"] === true ? { inProcess: true as const } : {}),
});
const s = await Session.open("bench", host);
const opened = performance.now() - t0;
const t1 = performance.now();
const ok = await s.submit(first);
const firstBeat = performance.now() - t1;
if (!ok.ok) {
  throw new Error(ok.errors.join("\n"));
}

async function time(what: () => Promise<{ ok: boolean }>): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    const r = await what();
    if (!r.ok) {
      throw new Error(JSON.stringify(r));
    }
    out.push(performance.now() - t);
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};
const checks = await time(() => s.check(next));
const beats = await time(async () => {
  const r = await s.submit(next);
  if (r.ok) {
    await s.remove(s.record.beats.at(-1)!.id);
  }
  return r;
});
console.log(`engine process started and warmed: ${warmed.toFixed(0)} ms`);
console.log(
  `open: ${opened.toFixed(0)} ms; first beat, with its components: ${firstBeat.toFixed(0)} ms`,
);
console.log(
  `check: first ${checks[0]!.toFixed(0)} ms, median of the rest ${median(checks.slice(1)).toFixed(0)} ms`,
);
console.log(
  `beat:  first ${beats[0]!.toFixed(0)} ms, median of the rest ${median(beats.slice(1)).toFixed(0)} ms`,
);
await localEngineProcess().close();
await fs.rm(root, { recursive: true, force: true });
