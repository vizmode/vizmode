/**
 * Dropping a committed component: `"library": {"Boundary": null}` takes
 * it out of the library from that beat on, when nothing on screen or in
 * another component still draws with it; otherwise it is refused, naming
 * what does. Earlier beats keep the version they were committed with, so
 * they replay and scrub as they did, after a reopen too.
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
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-drop-"));
let counter = 0;

const host = (id: string) =>
  localHost({
    session: id,
    shaper,
    channel: new NullChannel(),
    tts: null,
    root,
    inProcess: true,
  });

const BOUNDARY = `import { component, z, rect } from "vizmode";
export default component({ props: z.object({}), render: () => rect(2, 1, { key: "edge" }) });`;

const FENCE = `import { component, z, use } from "vizmode";
export default component({ props: z.object({}), render: () => [use("Boundary", {})] });`;

void suite("dropping a committed component", () => {
  void test("is refused while a node uses it, naming the node, and taken once none does", async () => {
    const id = `d${++counter}`;
    const s = await Session.open(id, host(id));
    const first = await s.submit({
      library: { Boundary: BOUNDARY },
      script: [
        { say: "A wall." },
        { add: { id: "wall", use: "Boundary", place: { at: "center" } } },
      ],
    });
    assert.equal(first.ok, true, first.ok ? "" : first.errors.join("\n"));

    const refused = await s.submit({
      library: { Boundary: null },
      script: [{ say: "Still there." }],
    });
    assert.equal(refused.ok, false);
    assert.deepEqual(refused.ok ? [] : refused.errors, [
      'library.Boundary: null drops a committed component from this beat on, but node "wall" still uses it; remove that first, in this beat or an earlier one, or keep Boundary',
    ]);

    const dropped = await s.submit({
      library: { Boundary: null },
      script: [{ say: "Gone." }, { remove: "wall", at: "Gone" }],
    });
    assert.equal(dropped.ok, false, "the wall is on screen as the beat starts");

    const removed = await s.submit({
      script: [{ say: "The wall goes." }, { remove: "wall" }],
    });
    assert.equal(removed.ok, true);
    const gone = await s.submit({
      library: { Boundary: null },
      script: [{ say: "And its drawing with it." }],
    });
    assert.equal(gone.ok, true, gone.ok ? "" : gone.errors.join("\n"));
    assert.equal(s.library().has("Boundary"), false, "gone from this beat on");
    assert.equal(s.library(s.record.beats[0]!.library).has("Boundary"), true);
    assert.equal(s.record.beats.length, 3);

    // The earlier beats draw as they did: the end of b1, and b1 mid-play.
    const p = s.player();
    assert.ok(p.end(0).nodes.has("wall"));
    const t = p.schedule(0).duration / 2;
    assert.ok(p.frame(0, t, "alone").marks.some((m) => m.node === "wall"));
    assert.ok(p.frame(0, t, "sequence").marks.some((m) => m.node === "wall"));

    // And still after the story is opened again.
    const again = await Session.open(id, host(id));
    assert.ok(again.player().end(0).nodes.has("wall"));
    assert.equal(again.library().has("Boundary"), false);

    // A later beat that adds one is told the component is gone.
    const late = await again.submit({
      script: [{ say: "Back?" }, { add: { id: "w2", use: "Boundary" } }],
    });
    assert.equal(late.ok, false);
    assert.match(late.ok ? "" : late.errors.join("\n"), /Boundary/);
  });

  void test("is refused while another component draws it, and for a name the story has not got", async () => {
    const id = `d${++counter}`;
    const s = await Session.open(id, host(id));
    const first = await s.submit({
      library: { Boundary: BOUNDARY, Fence: FENCE },
      script: [{ say: "Nothing yet." }],
    });
    assert.equal(first.ok, true, first.ok ? "" : first.errors.join("\n"));
    const refused = await s.check({
      library: { Boundary: null },
      script: [{ say: "Try." }],
    });
    assert.equal(refused.ok, false);
    assert.match(
      refused.ok ? "" : refused.errors.join("\n"),
      /^library\.Boundary: null drops a committed component from this beat on, but Fence draws it with use\(\); remove that first/,
    );
    // Both at once is fine: nothing else draws either.
    const both = await s.submit({
      library: { Boundary: null, Fence: null },
      script: [{ say: "Both go." }],
    });
    assert.equal(both.ok, true, both.ok ? "" : both.errors.join("\n"));
    assert.equal(s.library().has("Fence"), false);
    const none = await s.submit({
      library: { Nope: null },
      script: [{ say: "No." }],
    });
    assert.equal(none.ok, false);
    assert.match(
      none.ok ? "" : none.errors.join("\n"),
      /^library\.Nope: null drops a committed component, or one an earlier check left pending, and there is no Nope/,
    );
  });
});
