/**
 * One current source for each component in a story: the carried one
 * scene_new brought in, else the latest beat's. Edits go to it,
 * whichever beat they come with; a commit takes every carried one; a
 * replacement's change holds from its beat on, later beats' older
 * copies giving way; a draft's components are its own, and commit only
 * with it; and a call that is refused keeps nothing it sent. Each runs
 * with the components in a child process, as a local session does, and
 * in this one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { DraftResult, SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-current-");
let counter = 0;

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

/** A draft that would commit, and its id. */
function drafted(r: DraftResult): string {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  assert.match(r.draft?.id ?? "", /^d[0-9a-f]{6}$/);
  return r.draft!.id;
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

  void suite(`carried components, ${where}`, () => {
    void test("a replacement takes what scene_new carried in, and so does every beat after it, older copies included", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit(B2));
      await s.carry({ Pipeline: pipe("red") });
      assert.deepEqual(s.carried(), ["Pipeline"]);
      const r = ok(
        await s.submit({
          replace: "b1",
          edits: [{ old: "A pipeline.", new: "One pipeline." }],
        }),
      );
      assert.deepEqual(r.carried, ["Pipeline"]);
      assert.equal(fills(s), "b1:red b2:red");
      assert.match(
        (r.notes ?? []).join("\n"),
        /Pipeline: b2 had a copy of Pipeline of its own, older than this one; from b1 on every beat draws this Pipeline/,
      );
      // Nothing was lost: the latest beat has it, so nothing is carried,
      // and the next beat draws it.
      assert.deepEqual(s.carried(), []);
      ok(await s.submit(NEXT));
      assert.equal(fills(s), "b1:red b2:red b3:red");
    });

    void test("a bare replacement takes the carried component", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit({ script: [{ say: "Still." }] }));
      await s.carry({ Pipeline: pipe("red") });
      const r = ok(await s.submit({ replace: "b2" }));
      assert.deepEqual(r.carried, ["Pipeline"]);
      assert.equal(fills(s), "b1:teal b2:red");
      assert.deepEqual(s.carried(), []);
    });

    void test("edits go to the carried source when there is one, else the committed one, and an edit that misses says which", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit(B2));
      await s.carry({ Pipeline: pipe("red") });
      assert.deepEqual(s.currentSource("Pipeline"), {
        source: pipe("red"),
        carried: true,
      });
      // Written against the committed gold, it misses the carried red.
      assert.match(
        errorsOf(
          await s.submit({
            replace: "b1",
            edits: [{ old: "A pipeline.", new: "One pipeline." }],
            library: recolor("gold", "blue"),
          }),
        ),
        /library\.Pipeline\.edits\[0\]: "old" is not in Pipeline's carried source\. The nearest text there.* Edits go to a carried component's source, as scene_new brought it, until a beat commits it; scene_library with "name": "Pipeline" shows it/,
      );
      // Refused, it kept nothing: red is still carried.
      assert.deepEqual(s.carried(), ["Pipeline"]);
      ok(
        await s.submit({
          replace: "b1",
          edits: [{ old: "A pipeline.", new: "One pipeline." }],
          library: recolor("red", "blue"),
        }),
      );
      assert.equal(fills(s), "b1:blue b2:blue");
      // Nothing carried now, so edits go to the committed source.
      assert.equal(s.currentSource("Pipeline")?.carried, false);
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
        /\nversions: Pipeline is older in b1–b2 than the current one \(b3\); each beat draws as it was committed, and \{"replace": "<beat>"\} alone brings that beat and the ones after it to the current ones\n/,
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
      assert.deepEqual(s.carried(), []);
    });
  });

  void suite(`a draft's components are its own, ${where}`, () => {
    void test("a draft's change to a component commits only with it: a beat or replacement between takes nothing of it", async () => {
      const s = await session();
      ok(await s.submit(B1));
      ok(await s.submit(B2));
      // Edits go to the current source, b2's gold, and the draft keeps
      // the result as its own.
      const id = drafted(
        await s.draft({
          draft: true,
          library: recolor("gold", "red"),
          ...NEXT,
        }),
      );
      assert.deepEqual(s.carried(), []);
      assert.deepEqual(s.currentSource("Pipeline"), {
        source: pipe("gold"),
        carried: false,
      });
      const between = ok(
        await s.submit({
          replace: "b1",
          edits: [{ old: "A pipeline.", new: "One pipeline." }],
        }),
      );
      assert.equal(between.carried, undefined);
      assert.equal(fills(s), "b1:teal b2:gold");
      const r = ok(await s.submit({ commit: id }));
      assert.equal(r.beat, "b3");
      assert.equal(r.draft?.id, id);
      assert.equal(fills(s), "b1:teal b2:gold b3:red");
    });

    void test("edits beside a draft's id go to its own copy, and an edit that misses says so", async () => {
      const s = await session();
      ok(await s.submit(B1));
      const id = drafted(
        await s.draft({
          draft: true,
          library: recolor("teal", "red"),
          ...NEXT,
        }),
      );
      // Written against the committed teal, it misses the draft's red,
      // and the draft is as it was.
      const missed = await s.draft({
        draft: id,
        library: recolor("teal", "blue"),
      });
      assert.match(
        errorsOf(missed),
        new RegExp(
          `library\\.Pipeline\\.edits\\[0\\]: "old" is not in draft ${id}'s Pipeline\\b.*Edits beside "draft": "${id}" go to the draft's own Pipeline, as its latest answer had it`,
        ),
      );
      assert.equal(missed.draft?.unchanged, true);
      drafted(await s.draft({ draft: id, library: recolor("red", "blue") }));
      // The committed source never changed.
      assert.equal(s.currentSource("Pipeline")?.source, pipe("teal"));
      ok(await s.submit({ commit: id }));
      assert.equal(fills(s), "b1:teal b2:blue");
    });
  });

  void suite(`a refused call keeps nothing it sent, ${where}`, () => {
    const SHARDS = pipe("purple").replace("rect(p.w, 1", "rect(p.w, 2");

    void test("a refused replacement keeps a carried component it dropped with null, and a draft that drops it drops it when it commits", async () => {
      const s = await session();
      ok(await s.submit(B1));
      await s.carry({ Shards: SHARDS });
      assert.deepEqual(s.carried(), ["Shards"]);
      const r = await s.submit({
        replace: "b1",
        edits: [{ old: '"use":"Pipeline"', new: '"use":"Pipelin"' }],
        library: { Shards: null },
      });
      assert.match(errorsOf(r), /Pipelin/);
      assert.deepEqual(s.carried(), ["Shards"]);
      // A draft refused keeps it too, and so does one that passes, until
      // it commits.
      const refused = await s.draft({
        draft: true,
        library: { Shards: null },
        script: [{ add: { id: "x", use: "Nope" } }],
      });
      assert.equal(refused.ok, false);
      assert.deepEqual(s.carried(), ["Shards"]);
      const id = drafted(
        await s.draft({ draft: true, library: { Shards: null }, ...NEXT }),
      );
      assert.deepEqual(s.carried(), ["Shards"]);
      ok(await s.submit({ commit: id }));
      assert.deepEqual(s.carried(), []);
      assert.equal(
        s.record.libraries[s.record.beats[1]!.library - 1]?.sources.Shards,
        undefined,
      );
    });

    void test("a refused beat or draft keeps neither new components nor edits to carried ones, and a refused draft holds them as its own", async () => {
      const s = await session();
      ok(await s.submit(B1));
      await s.carry({ Pipeline: pipe("red") });
      const carried = s.currentSource("Pipeline");
      const refusal = {
        library: { ...recolor("red", "blue"), Ring: SHARDS },
        script: [{ add: { id: "x", use: "Nope" } }],
      };
      const r = await s.submit(refusal);
      assert.equal(r.ok, false);
      assert.deepEqual(s.currentSource("Pipeline"), carried);
      assert.deepEqual(s.carried(), ["Pipeline"]);
      assert.match(
        s.componentStates(),
        /Ring not kept \(the call that sent it was refused, and a refused call keeps nothing; send its whole source again\)/,
      );
      // A refused draft keeps its beat, errors and all, and Ring with it,
      // as its own: nothing else in the story has it.
      const d = await s.draft({ draft: true, ...refusal });
      assert.equal(d.ok, false);
      const id = d.draft?.id;
      assert.match(id ?? "", /^d[0-9a-f]{6}$/);
      assert.deepEqual(s.currentSource("Pipeline"), carried);
      assert.deepEqual(s.carried(), ["Pipeline"]);
      assert.equal(s.currentSource("Ring"), undefined);
      assert.match(
        s.componentStates(),
        new RegExp(`Ring draft ${id}'s own, which commits with it`),
      );
      // A beat that uses it is told whose it is.
      assert.match(
        errorsOf(
          await s.submit({
            script: [{ say: "A ring." }, { add: { id: "r", use: "Ring" } }],
          }),
        ),
        new RegExp(
          `Ring is draft ${id}'s own, and a draft's components commit only with it, so no other beat has it; commit ${id} with \\{"commit": "${id}"\\}`,
        ),
      );
    });
  });
}
