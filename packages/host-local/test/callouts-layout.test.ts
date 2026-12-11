/**
 * Callouts' search, in the real fonts the viewer measures with: the
 * double slit's story (#191), where "source" moved off its part early
 * to clear "two slits", which then moved inside the figure; the move
 * is undone. And "two slits" and "screen", both set inside on one line,
 * keep the em apart that labels on one side keep, so they never read
 * as one phrase.
 */

import assert from "node:assert/strict";
import { test } from "node:test";
import type { Frame, Mark } from "@vizmode/scene";
import { markBox } from "@vizmode/scene";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-callouts-");

/** A source, waves, a wall with two slits, and a screen with its fringes. */
const SLITS = `
import { component, z, rect, line, polyline, circle, group } from "vizmode";
export default component({
  props: z.object({}),
  render() {
    const wall = "#8a8f99";
    const bands = Array.from({ length: 9 }, (_, i) =>
      rect(0.18, 0.32, { key: "fringe" + i, at: [3.2, -2 + i * 0.5], fill: "#f0d060", opacity: 0.25 + 0.75 * Math.cos((i - 4) * 0.9) ** 2, stroke: null }));
    const waves = Array.from({ length: 4 }, (_, i) =>
      polyline(Array.from({ length: 19 }, (_, k) => {
        const a = -0.6 + (1.2 * k) / 18;
        const r = 0.5 + i * 0.55;
        return [-3 + r * Math.cos(a), r * Math.sin(a)];
      }), { key: "w" + i, width: 0.03, color: "#6a8fc0" }));
    return [
      circle(0.25, { key: "source", at: [-3, 0], fill: "#f0d060", stroke: null }),
      group({ key: "waves" }, waves),
      rect(0.2, 1.6, { key: "top", at: [0, 1.6], fill: wall, stroke: null }),
      rect(0.2, 0.7, { key: "middle", at: [0, 0], fill: wall, stroke: null }),
      rect(0.2, 1.6, { key: "bottom", at: [0, -1.6], fill: wall, stroke: null }),
      rect(0.2, 0.3, { key: "slitA", at: [0, 0.6], fill: null, color: "#ccd", width: 0.015, dash: [0.04, 0.04] }),
      rect(0.2, 0.3, { key: "slitB", at: [0, -0.6], fill: null, color: "#ccd", width: 0.015, dash: [0.04, 0.04] }),
      line([3.0, -2.4], [3.0, 2.4], { key: "screen", width: 0.08, color: "#ddd" }),
      group({ key: "fringes" }, bands),
    ];
  },
  bounds: () => [-3.4, -2.5, 3.4, 2.5],
});`;

const words = (f: Frame, key: string) =>
  f.marks
    .filter(
      (m: Mark) => m.key.startsWith(`names/${key}/`) && m.glyph !== undefined,
    )
    .map(markBox)
    .reduce((a, b) => ({
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1),
    }));

void test("the double slit's labels: no needless move, and an em between labels inside", async () => {
  const s = await Session.open(
    "slits",
    localHost({ session: "slits", shaper, tts: null, root, inProcess: true }),
  );
  const r = await s.submit({
    library: { Slits: SLITS },
    script: [
      { say: "Light from one source passes two slits and lands on a screen." },
      { add: { id: "exp", use: "Slits", place: { center: [0, 0] } } },
      {
        add: {
          id: "names",
          use: "Callouts",
          props: {
            around: "exp",
            labels: [
              { to: "exp.source", text: "source" },
              {
                to: ["exp.slitA", "exp.slitB"],
                text: "two slits",
                key: "slits",
              },
              { to: "exp.screen", text: "screen" },
            ],
          },
        },
      },
    ],
  });
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.warnings, []);
  let f = s.evaluate(s.scene("b1"));
  if (f.pending !== undefined) {
    await f.pending;
    f = s.evaluate(s.scene("b1"));
  }
  // "source" stands level with its part, its leader straight in.
  const leader = f.marks.find((m) => m.key === "names/source/leader")!;
  const pts = leader.path[0]!.pts;
  const ys = [pts[1]!];
  for (let i = 2; i + 5 < pts.length; i += 6) {
    ys.push(pts[i + 5]!);
  }
  for (const y of ys) {
    assert.ok(
      Math.abs(y) < 1e-6,
      `the leader runs level, through ${ys.join(", ")}`,
    );
  }
  // Labels side by side on one line keep an em apart, 0.3 at size 0.3.
  const a = words(f, "slits");
  const b = words(f, "screen");
  if (a.y0 < b.y1 && b.y0 < a.y1) {
    const gap = Math.max(b.x0 - a.x1, a.x0 - b.x1);
    assert.ok(gap >= 0.3, `"two slits" and "screen" are ${gap} apart`);
  }
});
