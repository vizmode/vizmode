/**
 * A beat sent again as it is, `{"replace": "b1"}` with no edits, to
 * draw it with the components as they stand now: a later beat's, or a
 * check's pending ones. It commits only when a component it draws
 * changed since it was committed, and is refused, saying nothing would
 * change, otherwise.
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
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-refresh-"));
let counter = 0;

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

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
    assert.match(second.warnings.join("\n"), /b1 keeps the Disc/);
    for (const refresh of [{ replace: "b1" }, { replace: "b1", edits: [] }]) {
      const checked = await s.check(refresh);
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
      /^replace: b1 would commit as it is: no component it draws changed since it was committed, so nothing would change/,
    );
  });

  void test("takes a component a check left pending", async () => {
    const s = await session();
    ok(await s.submit(B1));
    const pending = await s.check({
      library: {
        Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "red"' }] },
      },
      script: [{ say: "Red now." }],
    });
    assert.ok(pending.ok, pending.ok ? "" : pending.errors.join("\n"));
    ok(await s.submit({ replace: "b1", edits: [] }));
    const b1 = s.record.beats[0]!;
    assert.match(s.record.libraries[b1.library - 1]!.sources.Disc!, /red/);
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
      /^replace: b1 would commit as it is: .*nothing would change; to change it, send "edits" to it or the whole beat$/,
    );
    assert.match(
      errorsOf(await s.check({ replace: "b1", edits: [] })),
      /nothing would change/,
    );
  });
});
