/**
 * Nodes carried into a new scene keep what still holds of their
 * placement: their own size in a layout (#117), and nothing that reads
 * a node left behind, which a step before the first line re-places
 * (#119).
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-carry-"));
let counter = 0;

async function session(): Promise<Session> {
  const id = `c${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
      // In this process: these tests evaluate the scene themselves.
      inProcess: true,
    }),
  );
}

async function commit(s: Session, beat: unknown): Promise<void> {
  const r = await s.submit(beat);
  assert.equal(r.ok, true, JSON.stringify(r));
}

/** The scale each node draws at where the session's latest beat ends. */
function scales(s: Session): Record<string, number> {
  const frame = s.evaluate(s.scene());
  return Object.fromEntries([...frame.nodes].map(([id, n]) => [id, n.scale]));
}

void suite("carried nodes", () => {
  void test("keep their own scale in a Row, as the new nodes beside them do", async () => {
    const s = await session();
    await commit(s, {
      script: [
        { say: "Two people by a tree." },
        { add: { id: "tree", use: "Box", props: { label: "tree" } } },
        {
          add: [
            {
              id: "ann",
              use: "Person",
              place: [{ beside: "tree", side: "left" }, { scale: 0.8 }],
            },
            {
              id: "bo",
              use: "Person",
              place: [{ beside: "tree", side: "right" }, { scale: 0.8 }],
            },
          ],
        },
      ],
    });
    await commit(s, {
      scene: { name: "four", carry: ["ann", "bo"] },
      script: [
        { say: "Four people in a row." },
        {
          add: [
            { id: "cy", use: "Person", place: { scale: 0.8 } },
            { id: "di", use: "Person", place: { scale: 0.8 } },
            {
              id: "row",
              use: "Row",
              props: { items: ["ann", "bo", "cy", "di"] },
            },
          ],
        },
      ],
    });
    const drawn = scales(s);
    for (const id of ["ann", "bo", "cy", "di"]) {
      assert.equal(drawn[id], 0.8, `${id} draws at ${drawn[id]}`);
    }
  });

  void test("placed by a node left behind, one is re-placed by the first set", async () => {
    const s = await session();
    await commit(s, {
      script: [
        { say: "A plot and its marker." },
        { add: { id: "plot", use: "Box", props: { label: "plot" } } },
        {
          add: {
            id: "marker",
            use: "Dot",
            props: { label: "here" },
            place: { origin: { $: "@plot.top + [0, 0.5]" } },
          },
        },
      ],
    });
    const beat = {
      scene: { name: "alone", carry: ["marker"] },
      script: [
        { set: "marker", place: { at: "top", margin: 1 } },
        { say: "The marker, alone." },
      ],
    };
    const checked = await s.check(beat);
    assert.equal(checked.ok, true, JSON.stringify(checked));
    await commit(s, beat);
    const frame = s.evaluate(s.scene());
    const box = frame.nodes.get("marker")!.box;
    assert.ok(
      box.y1 > 2.5,
      `the marker sits at the top: ${JSON.stringify(box)}`,
    );
  });
});
