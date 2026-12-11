/**
 * One current source for each component in a story: the pending one a
 * check left, else the latest beat's. Edits go to it, whichever beat
 * they come with; a commit takes every pending one; a replacement's
 * change holds from its beat on, later beats' older copies giving way;
 * and a call that is refused keeps nothing it sent. Each runs with the
 * components in a child process, as a local session does, and in this
 * one.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import type { SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-current-"));
let counter = 0;

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

function errorsOf(r: { ok: boolean; errors?: readonly string[] }): string {
  assert.equal(r.ok, false, "expected a refusal");
  return (r.errors ?? []).join("\n");
}

const pipe = (fill: string) => `
import { component, z, rect } from "vizmode";
export default component({
  props: z.object({ w: z.number().default(2) }),
  render: (p) => rect(p.w, 1, { key: "r", fill: "${fill}" }),
});`;

const recolor = (from: string, to: string) => ({
  Pipeline: { edits: [{ old: `fill: "${from}"`, new: `fill: "${to}"` }] },
});

/** The fill each beat's Pipeline has, as "b1:teal b2:gold". */
function fills(s: Session): string {
  return s.record.beats
    .map((b) => {
      const src = s.record.libraries[b.library - 1]?.sources.Pipeline;
      return `${b.id}:${/fill: "(\w+)"/.exec(src ?? "")?.[1] ?? "-"}`;
    })
    .join(" ");
}

const B1 = {
  library: { Pipeline: pipe("teal") },
  script: [{ say: "A pipeline." }, { add: { id: "p", use: "Pipeline" } }],
};
/** A later beat that committed a copy of its own. */
const B2 = {
  library: { Pipeline: pipe("gold") },
  script: [
    { say: "It turns gold." },
    { add: { id: "q", use: "Dot", props: { at: [3, 0] } } },
  ],
};
const NEXT = { script: [{ say: "And on." }] };

for (const inProcess of [false, true]) {
  const where = inProcess ? "in this process" : "in a child process";
  const session = async (): Promise<Session> => {
    const id = `c${++counter}`;
    return Session.open(
      id,
      localHost({
        session: id,
        shaper,
        tts: null,
        root,
        ...(inProcess ? { inProcess: true as const } : {}),
      }),
    );
  };

  void suite(`pending components, ${where}`, () => {
    void test("a replacement takes what a check left pending, and so does every beat after it, older copies included", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit(B2));
      // Edits go to the current source, b2's gold.
      assert.ok(
        (await s.check({ library: recolor("gold", "red"), ...NEXT })).ok,
      );
      assert.deepEqual(s.pending(), ["Pipeline"]);
      const r = ok(
        await s.submit({
          replace: "b1",
          edits: [{ old: "A pipeline.", new: "One pipeline." }],
        }),
      );
      assert.deepEqual(r.pending, ["Pipeline"]);
      assert.equal(fills(s), "b1:red b2:red");
      assert.match(
        r.warnings.join("\n"),
        /Pipeline: b2 had a copy of Pipeline of its own, older than this one; from b1 on every beat draws this Pipeline/,
      );
      // Nothing was lost: the latest beat has it, so nothing is pending,
      // and the next beat draws it.
      assert.deepEqual(s.pending(), []);
      ok(await s.submit(NEXT));
      assert.equal(fills(s), "b1:red b2:red b3:red");
    });

    void test("a bare replacement takes the pending component", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit({ script: [{ say: "Still." }] }));
      assert.ok(
        (await s.check({ library: recolor("teal", "red"), ...NEXT })).ok,
      );
      const r = ok(await s.submit({ replace: "b2" }));
      assert.deepEqual(r.pending, ["Pipeline"]);
      assert.equal(fills(s), "b1:teal b2:red");
      assert.deepEqual(s.pending(), []);
    });

    void test("edits go to the pending source when there is one, else the committed one, and an edit that misses says which", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit(B2));
      assert.ok(
        (await s.check({ library: recolor("gold", "red"), ...NEXT })).ok,
      );
      // Written against the committed gold, it misses the pending red.
      assert.match(
        errorsOf(
          await s.submit({
            replace: "b1",
            edits: [{ old: "A pipeline.", new: "One pipeline." }],
            library: recolor("gold", "blue"),
          }),
        ),
        /library\.Pipeline\.edits\[0\]: "old" is not in Pipeline's pending source\. The nearest text there.* Edits go to a component's pending source while it has one, as a check left it for the next commit to take; scene_library with "name": "Pipeline" shows it/,
      );
      // Refused, it kept nothing: red is still pending.
      assert.deepEqual(s.pending(), ["Pipeline"]);
      ok(
        await s.submit({
          replace: "b1",
          edits: [{ old: "A pipeline.", new: "One pipeline." }],
          library: recolor("red", "blue"),
        }),
      );
      assert.equal(fills(s), "b1:blue b2:blue");
      // Nothing pending now, so edits go to the committed source.
      ok(await s.submit({ library: recolor("blue", "green"), ...NEXT }));
      assert.equal(fills(s), "b1:blue b2:blue b3:green");
    });

    void test("a component changed from a beat on, in one call, and the readout names the beats on an older one", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit({ script: [{ say: "Still." }] }));
      // b3 commits edits of its own.
      const b3 = ok(
        await s.submit({ library: recolor("teal", "gold"), ...NEXT }),
      );
      assert.match(
        b3.snapshot,
        /\nversions: Pipeline is older in b1–b2 than the current one \(b3\); \{"replace": "b1"\} alone brings a beat to the current one\n/,
      );
      ok(await s.submit({ script: [{ say: "Last." }] }));
      // A fix from b2 on, with no change to b2's script: b3's copy
      // gives way, b1 keeps what it was committed with.
      const r = ok(
        await s.submit({ replace: "b2", library: recolor("gold", "red") }),
      );
      assert.equal(fills(s), "b1:teal b2:red b3:red b4:red");
      assert.equal(s.record.beats[2]!.beat.library, undefined);
      assert.deepEqual(s.record.beats[1]!.beat.script, [{ say: "Still." }]);
      assert.match(
        r.snapshot,
        /\nversions: Pipeline is older in b1 than the current one \(b2–b4\)/,
      );
      // Everywhere: the first beat too, and then no line.
      const all = ok(await s.submit({ replace: "b1" }));
      assert.equal(fills(s), "b1:red b2:red b3:red b4:red");
      assert.doesNotMatch(all.snapshot, /\nversions:/);
    });

    void test("a beat sent whole again with its component as it had it keeps the later beats' copies", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit(B2));
      ok(
        await s.submit({
          replace: "b1",
          library: { Pipeline: pipe("teal") },
          script: [
            { say: "One pipeline." },
            { add: { id: "p", use: "Pipeline" } },
          ],
        }),
      );
      assert.equal(fills(s), "b1:teal b2:gold");
      assert.deepEqual(s.pending(), []);
    });
  });

  void suite(`a refused call keeps nothing it sent, ${where}`, () => {
    const SHARDS = pipe("purple").replace("rect(p.w, 1", "rect(p.w, 2");

    void test("a refused replacement keeps a pending component it dropped with null", async () => {
      const s = await session();
      ok(await s.submit(B1));
      assert.ok((await s.check({ library: { Shards: SHARDS }, ...NEXT })).ok);
      assert.deepEqual(s.pending(), ["Shards"]);
      const r = await s.submit({
        replace: "b1",
        edits: [{ old: '"use":"Pipeline"', new: '"use":"Pipelin"' }],
        library: { Shards: null },
      });
      assert.match(errorsOf(r), /Pipelin/);
      assert.deepEqual(s.pending(), ["Shards"]);
      // A plain check refused keeps it too, and one that passes drops it.
      const refused = await s.check({
        library: { Shards: null },
        script: [{ add: { id: "x", use: "Nope" } }],
      });
      assert.equal(refused.ok, false);
      assert.deepEqual(s.pending(), ["Shards"]);
      assert.ok((await s.check({ library: { Shards: null }, ...NEXT })).ok);
      assert.deepEqual(s.pending(), []);
    });

    void test("a refused check or beat keeps neither new components nor edits to pending ones", async () => {
      const s = await session();
      ok(await s.submit(B1));
      assert.ok(
        (await s.check({ library: recolor("teal", "red"), ...NEXT })).ok,
      );
      const pending = s.currentSource("Pipeline");
      for (const call of [s.check.bind(s), s.submit.bind(s)]) {
        const r = await call({
          library: { ...recolor("red", "blue"), Ring: SHARDS },
          script: [{ add: { id: "x", use: "Nope" } }],
        });
        assert.equal(r.ok, false);
        assert.deepEqual(s.currentSource("Pipeline"), pending);
        assert.deepEqual(s.pending(), ["Pipeline"]);
      }
      // The refused check is still the latest, and its beat holds Ring
      // as sent, for "checked": true; once another check is the latest,
      // nothing holds it.
      assert.match(
        s.componentStates(),
        /Ring kept for "checked": true \(the call that sent it was refused, so it is not pending, but the checked beat holds its source as sent/,
      );
      assert.ok((await s.check(NEXT)).ok);
      assert.match(
        s.componentStates(),
        /Ring not kept \(the call that sent it was refused, and a refused call keeps nothing; send its whole source again\)/,
      );
    });
  });
}
