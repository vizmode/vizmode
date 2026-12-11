/**
 * A beat sent again as it is, `{"replace": "b1"}` with no edits, to
 * draw it with the components as they stand now: a later beat's, never
 * a draft's, which are its own until it commits. It commits only when a component it draws
 * changed since it was committed, and is refused, saying nothing would
 * change, otherwise. With "story" beside it, the beat commits as it is,
 * its components too, with the story's fields set.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-refresh-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `r${++counter}`;
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

function errorsOf(r: { ok: boolean; errors?: readonly string[] }): string {
  assert.equal(r.ok, false, "expected a refusal");
  return (r.errors ?? []).join("\n");
}

const disc = (fill: string) => `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive() }),
  render: (p) => circle(p.r, { key: "c", fill: "${fill}" }),
});`;

const B1 = {
  library: { Disc: disc("teal") },
  script: [
    { say: "A disc." },
    { add: { id: "d", use: "Disc", props: { r: 0.5 } } },
  ],
};

const B2 = {
  library: { Disc: disc("gold") },
  script: [
    { say: "It turns gold." },
    { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
  ],
};

void suite('scene_beat {"replace": "b1"} with no edits', () => {
  void test("re-commits a beat with a component a later beat changed, and nothing else", async () => {
    const s = await session();
    ok(await s.submit(B1));
    const second = ok(await s.submit(B2));
    assert.match(
      (second.notes ?? []).join("\n"),
      /b1 would look different with the new one, so it keeps the Disc/,
    );
    for (const refresh of [{ replace: "b1" }, { replace: "b1", edits: [] }]) {
      const checked = await s.draft({ ...refresh, draft: true });
      assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
    }
    const r = ok(await s.submit({ replace: "b1" }));
    assert.equal(r.beat, "b1");
    const b1 = s.record.beats[0]!;
    assert.deepEqual(b1.beat.script, B1.script);
    assert.match(s.record.libraries[b1.library - 1]!.sources.Disc!, /gold/);
    // Now nothing it draws has changed, so a second one is refused.
    assert.match(
      errorsOf(await s.submit({ replace: "b1" })),
      /^replace: b1 would commit as it is: the Disc it draws is the current one already .*, so nothing would change/,
    );
  });

  void test("the note names the beats that would look different, and a replace of the earliest carries the new one on to the later ones", async () => {
    // b1 draws the Disc cold and b2 heats it; b3 changes only how a hot
    // one looks, which b1 never shows. So b2 alone looks different, but
    // b1 has the older Disc too, and a bare replace of b1 brings both.
    const hot = (color: string) => `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive(), hot: z.number().default(0) }),
  render: (p) => circle(p.r, { key: "c", fill: p.hot > 0 ? "${color}" : "teal" }),
});`;
    const s = await session();
    ok(
      await s.submit({
        library: { Disc: hot("red") },
        script: [
          { say: "A disc." },
          { add: { id: "d", use: "Disc", props: { r: 0.5 } } },
        ],
      }),
    );
    ok(
      await s.submit({
        script: [{ say: "It heats up." }, { set: "d", props: { hot: 1 } }],
      }),
    );
    const third = ok(
      await s.submit({
        library: { Disc: hot("gold") },
        script: [
          { say: "Gold now." },
          { add: { id: "e", use: "Dot", props: { at: [2, 0] } } },
        ],
      }),
    );
    assert.deepEqual(third.warnings, []);
    assert.deepEqual(third.notes, [
      `Disc changes in b3, and b2 would look different with the new one, so it keeps the Disc it was committed with, and "d", on screen as b3 begins, switches to the new Disc at its start, with no transition. To bring every beat from Disc's first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`,
    ]);
    ok(await s.submit({ replace: "b1" }));
    const gold =
      s.record.libraries[s.record.beats[2]!.library - 1]!.sources.Disc;
    for (const b of s.record.beats) {
      assert.equal(s.record.libraries[b.library - 1]!.sources.Disc, gold, b.id);
    }
    // b2 came along, so it alone would change nothing, and says why.
    assert.match(
      errorsOf(await s.submit({ replace: "b2" })),
      /^replace: b2 would commit as it is: the Disc it draws is the current one already \(a bare replace of an earlier beat carries what it changes on through the beats after it\), so nothing would change/,
    );
  });

  void test("a beat the warning does not name takes the new component alone too", async () => {
    const s = await session();
    ok(await s.submit(B1));
    ok(
      await s.submit({
        script: [
          { say: "Another." },
          { add: { id: "f", use: "Dot", props: { at: [-2, 0] } } },
        ],
      }),
    );
    ok(await s.submit(B2));
    const r = ok(await s.submit({ replace: "b2" }));
    assert.equal(r.beat, "b2");
    const at = (id: string) =>
      s.record.libraries[s.record.beats.find((b) => b.id === id)!.library - 1]!
        .sources.Disc!;
    assert.match(at("b2"), /gold/);
    assert.match(at("b1"), /teal/);
  });

  void test("takes a component a draft changed once the draft commits, never before", async () => {
    const s = await session();
    ok(await s.submit(B1));
    const drafted = await s.draft({
      draft: true,
      library: {
        Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "red"' }] },
      },
      script: [{ say: "Red now." }],
    });
    assert.ok(drafted.ok, drafted.ok ? "" : drafted.errors.join("\n"));
    // The draft's Disc is its own: b1 has nothing new to draw with.
    assert.match(
      errorsOf(await s.submit({ replace: "b1", edits: [] })),
      /nothing would change/,
    );
    ok(await s.submit({ commit: drafted.draft!.id }));
    ok(await s.submit({ replace: "b1", edits: [] }));
    const b1 = s.record.beats[0]!;
    assert.match(s.record.libraries[b1.library - 1]!.sources.Disc!, /red/);
  });

  void test('with "story" alone beside it, keeps the beat as committed and sets the story', async () => {
    const s = await session();
    ok(await s.submit(B1));
    ok(await s.submit(B2));
    const before = s.record.beats.map((b) => ({ ...b }));
    const checked = await s.draft({
      draft: true,
      replace: "b1",
      story: { title: "Discs" },
    });
    assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
    const r = ok(
      await s.submit({
        replace: "b1",
        story: { title: "Discs", poster: { beat: "b2" } },
      }),
    );
    assert.equal(r.beat, "b1");
    assert.equal(s.record.title, "Discs");
    assert.deepEqual(s.poster(), { beat: "b2", at: "end", chosen: true });
    // b1 is as it was, its older Disc and all: a story change draws
    // nothing differently.
    assert.deepEqual(s.record.beats[0]!.beat, before[0]!.beat);
    assert.equal(s.record.beats[0]!.library, before[0]!.library);
    // With "edits" that are none, the same.
    ok(await s.submit({ replace: "b2", edits: [], story: { title: "Gold" } }));
    assert.equal(s.record.title, "Gold");
    assert.deepEqual(s.record.beats[1]!.beat, before[1]!.beat);
    // A story that is wrong is refused as on any beat.
    assert.match(
      errorsOf(
        await s.submit({ replace: "b1", story: { poster: { beat: "b9" } } }),
      ),
      /story\.poster\.beat: there is no beat "b9"/,
    );
  });

  void test("is refused, saying nothing would change, for a beat with no components of its own or none changed", async () => {
    const s = await session();
    ok(
      await s.submit({
        script: [
          { say: "A dot." },
          { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
        ],
      }),
    );
    assert.match(
      errorsOf(await s.submit({ replace: "b1" })),
      /^replace: b1 would commit as it is: it draws none of the story's own components, so nothing would change; to change it, send "edits" to it or the whole beat, or "story" beside "replace" to change the story's fields$/,
    );
    assert.match(
      errorsOf(await s.draft({ replace: "b1", edits: [], draft: true })),
      /nothing would change/,
    );
  });
});
