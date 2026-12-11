/**
 * A checked beat committed without sending it again (#156): scene_beat
 * with "checked": true commits the beat the story's latest check sent,
 * "edits" beside it changing it first, and scene_check takes the same to
 * check it again. It is refused, saying why and what to send instead,
 * whenever it would not commit what was checked: no check is held, the
 * scene changed after it, it was committed already, its check found
 * errors, or a rejected beat changed the pending components since. And
 * where what came beside it, "edits", "library" or "story", brings a
 * warning the check did not give, the changed beat is held as checked
 * and not committed, so "checked" alone commits it once it is seen.
 *
 * Here a check is held in memory; a host whose session leaves memory
 * keeps it in its store, as the Durable Object does (the last suite,
 * and packages/mcp's worker test). The readouts' sizes are the
 * readouts suite's.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import type { CheckedBeat, SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-checked-"));
let counter = 0;

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

async function session(id = `c${++counter}`): Promise<Session> {
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

function errorsOf(r: { ok: boolean; errors?: readonly string[] }): string {
  assert.equal(r.ok, false, "expected a refusal");
  return (r.errors ?? []).join("\n");
}

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

const DISC = `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive() }),
  render: (p) => circle(p.r, { key: "c", fill: "teal" }),
});`;

const dot = (id: string, x: number) => ({
  add: { id, use: "Dot", props: { at: [x, 0] } },
});

const BEAT = {
  script: [{ say: "Two dots, side by side." }, dot("a", -1), dot("b", 1)],
};

void suite('"params" beside "checked"', () => {
  void test("join the checked beat's params, a named one replaced and null removing one", async () => {
    const s = await session();
    const checked = await s.check({
      params: { k: { value: 1, min: 0, max: 5 }, gone: { value: 0 } },
      script: [
        { say: "A dot." },
        { add: { id: "d", use: "Dot", props: { at: { $: "[k, 0]" } } } },
      ],
    });
    assert.ok(checked.ok);
    ok(
      await s.submit({
        checked: true,
        params: { k: { value: 3, min: 0, max: 5 }, gone: null },
      }),
    );
    const beat = s.record.beats[0]!.beat;
    assert.deepEqual(beat.params, {
      k: { value: 3, min: 0, max: 5 },
      gone: null,
    });
    assert.deepEqual(s.scene().params["k"], { value: 3, min: 0, max: 5 });
    assert.equal(s.scene().params["gone"], undefined);
  });
});

void suite('scene_beat with "checked": true', () => {
  void test("commits exactly the beat the latest check sent, and says so", async () => {
    const s = await session();
    const checked = await s.check({
      story: { title: "Dots" },
      ...BEAT,
      at: "side",
    });
    assert.ok(checked.ok);
    const r = ok(await s.submit({ checked: true }));
    assert.equal(r.beat, "b1");
    assert.deepEqual(r.fromCheck, { edits: 0 });
    assert.deepEqual(s.record.beats[0]!.beat.script, BEAT.script);
    // The story the check carried comes with it; what it only drew
    // ("at") does not.
    assert.equal(s.record.title, "Dots");
    assert.equal("at" in s.record.beats[0]!.beat, false);
  });

  void test("edits change the checked beat first, and scene_check takes them too", async () => {
    const s = await session();
    assert.ok((await s.check(BEAT)).ok);
    const again = await s.check({
      checked: true,
      edits: [{ old: '"at":[1,0]', new: '"at":[2,0]' }],
    });
    assert.ok(again.ok, again.ok ? "" : again.errors.join("\n"));
    assert.deepEqual(again.fromCheck, { edits: 1 });
    // The edited check is now the latest, and edits stack on it.
    const r = ok(
      await s.submit({
        checked: true,
        edits: [{ old: "side by side", new: "apart" }],
      }),
    );
    assert.deepEqual(r.fromCheck, { edits: 1 });
    assert.deepEqual(s.record.beats[0]!.beat.script, [
      { say: "Two dots, apart." },
      dot("a", -1),
      dot("b", 2),
    ]);
  });

  void test("commits the components the check sent, edits to them applied once", async () => {
    const s = await session();
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    assert.ok((await s.check({ library: { Disc: DISC }, script: [disc] })).ok);
    // A second check edits the pending Disc; committing it as checked
    // must not apply that edit again.
    assert.ok(
      (
        await s.check({
          library: {
            Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
          },
          script: [disc],
        })
      ).ok,
    );
    const r = ok(await s.submit({ checked: true }));
    assert.deepEqual(r.pending, ["Disc"]);
    assert.match(s.record.libraries[0]!.sources.Disc!, /fill: "gold"/);
    // "library" beside "checked" edits it before it commits. The edit
    // changes a component b1 drew, which the check never warned of, so
    // the edited beat is held, not committed, and "checked" alone then
    // commits it as held.
    assert.ok(
      (
        await s.check({
          scene: { name: "two" },
          script: [{ say: "Again." }, disc],
        })
      ).ok,
    );
    const held = await s.submit({
      checked: true,
      library: {
        Disc: { edits: [{ old: 'fill: "gold"', new: 'fill: "red"' }] },
      },
    });
    assert.match(
      errorsOf(held),
      /^checked: what this call changed brings a warning the last scene_check did not give, so nothing was committed: "Disc changes in b2: b1 keeps the Disc it was committed with.*The changed beat, this call's edits applied, is held now as the checked beat, in place of the one checked before: further "edits" beside "checked" change it as it now stands, so never send these edits again\. Send \{"checked": true\} alone to commit it as it is/,
    );
    assert.equal(s.record.beats.length, 1);
    const again = ok(await s.submit({ checked: true }));
    assert.match(again.warnings.join("\n"), /Disc changes in b2/);
    assert.match(s.record.libraries[1]!.sources.Disc!, /fill: "red"/);
  });

  void test("edits that bring a warning the check did not give hold the edited beat, and checked alone commits it", async () => {
    const word = (id: string, text: string, x: number) => ({
      add: { id, use: "Text", props: { text }, place: { center: [x, 0] } },
    });
    const apart = {
      script: [
        { say: "Two words, apart." },
        word("a", "Alpha", -3),
        word("b", "Beta", 3),
      ],
    };
    const s = await session();
    const checked = await s.check(apart);
    assert.ok(checked.ok);
    assert.deepEqual(checked.warnings, []);
    // An edit that brings no warning commits as it always has.
    const quiet = await session();
    assert.ok((await quiet.check(apart)).ok);
    ok(
      await quiet.submit({
        checked: true,
        edits: [{ old: "Beta", new: "Gamma" }],
      }),
    );
    // One that lays one word over the other is held, not committed.
    const edits = [{ old: '"center":[3,0]', new: '"center":[-2.9,0]' }];
    const held = await s.submit({ checked: true, edits });
    assert.match(
      errorsOf(held),
      /^checked: what this call changed brings a warning the last scene_check did not give, so nothing was committed: "node "(a|b)": its text "(Alpha|Beta)" overlaps/,
    );
    assert.match(
      errorsOf(held),
      /send \{"checked": true\} alone to commit it/i,
    );
    assert.match(
      errorsOf(held),
      /further "edits" beside "checked" change it as it now stands, so never send these edits again/,
    );
    assert.equal(s.record.beats.length, 0);
    // Sent again, the same edits miss, as the refusal says: the held
    // beat has them.
    assert.match(
      errorsOf(await s.check({ checked: true, edits })),
      /^edits\[0\]: "old" is not in the checked beat's JSON/,
    );
    const r = ok(await s.submit({ checked: true }));
    assert.equal(r.beat, "b1");
    assert.match(r.warnings.join("\n"), /overlaps/);
    assert.match(JSON.stringify(s.record.beats[0]!.beat), /\[-2\.9,0\]/);
    // A beat sent whole, unchecked, commits with its warnings, as ever.
    const whole = await session();
    const w = ok(
      await whole.submit({
        script: [
          { say: "Two words, together." },
          word("a", "Alpha", -3),
          word("b", "Beta", -2.9),
        ],
      }),
    );
    assert.match(w.warnings.join("\n"), /overlaps/);
  });

  void test("an anchor said twice is a note of the check, which neither its warnings nor the commit count", async () => {
    const s = await session();
    const beat = {
      script: [
        { say: "The cell divides, and then the cell splits again." },
        dot("a", -1),
        { ...dot("b", 1), at: "cell" },
      ],
    };
    const checked = await s.check(beat);
    assert.ok(checked.ok);
    assert.deepEqual(checked.warnings, []);
    assert.deepEqual(checked.notes, [
      'step 3 (add "b"): "at": "cell" bound to its first of 2 in line l1, "…The cell divides, and…"; "cell#2" for "…then the cell splits again…" name the others',
    ]);
    // A change beside "checked" is held only for new warnings, and a
    // note is none; the commit's own answer does not repeat it.
    const r = ok(
      await s.submit({
        checked: true,
        edits: [{ old: "splits again", new: "splits once more" }],
      }),
    );
    assert.deepEqual(r.warnings, []);
  });

  void test("a checked replacement replaces the beat it was checked in place of", async () => {
    const s = await session();
    ok(await s.submit(BEAT));
    ok(await s.submit({ script: [{ say: "And that is all." }] }));
    assert.ok(
      (
        await s.check({
          replace: "b1",
          edits: [{ old: "side by side", new: "far apart" }],
        })
      ).ok,
    );
    const r = ok(await s.submit({ checked: true, replace: "b1" }));
    assert.equal(r.beat, "b1");
    assert.deepEqual(r.replaced?.later, ["b2"]);
    assert.equal(
      (s.record.beats[0]!.beat.script[0] as { say: string }).say,
      "Two dots, far apart.",
    );
  });

  void test("refused with no check held, naming why a check may be gone", async () => {
    const s = await session();
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: no scene_check of this story is held to commit \(this server holds a check in memory only, so one from before it started, or before this story was last opened, is gone; a check of another story never counts\): check the beat first, or send it whole$/,
    );
    // A check of another story never counts.
    const other = await session();
    assert.ok((await other.check(BEAT)).ok);
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: no scene_check of this story is held/,
    );
    // Nor one from before the server restarted: the session opened
    // again from disk holds none.
    const restarted = await Session.open(other.record.id, other.host);
    assert.match(
      errorsOf(await restarted.check({ checked: true })),
      /^checked: no scene_check of this story is held to check again/,
    );
    assert.equal(other.record.beats.length, 0);
  });

  void test("refused once committed, and when the scene changed after the check", async () => {
    const s = await session();
    assert.ok((await s.check(BEAT)).ok);
    ok(await s.submit({ checked: true }));
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: the beat the last scene_check sent is committed already, as b1; check the next beat, or send it whole$/,
    );
    // Something committed after the check.
    assert.ok((await s.check({ script: [{ say: "Next." }, dot("c", 3)] })).ok);
    ok(await s.submit({ script: [{ say: "Something else." }] }));
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: b2 was committed after the last scene_check, so the scene it was checked against is gone: check the beat again, or send it whole$/,
    );
    // A beat removed.
    assert.ok((await s.check({ script: [{ say: "Third." }] })).ok);
    assert.ok((await s.remove("b2")).ok);
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: b2 was removed after the last scene_check/,
    );
    // A reset forgets it.
    assert.ok((await s.check({ script: [{ say: "Third." }] })).ok);
    await s.reset();
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: no scene_check of this story is held/,
    );
  });

  void test("a check that found errors is refused bare, and committed once edits fix it", async () => {
    const s = await session();
    const bad = await s.check({
      script: [{ say: "A dot." }, { add: { id: "a", use: "Dott" } }],
    });
    assert.equal(bad.ok, false);
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: the last scene_check found errors in its beat, so it would not commit: fix them with "edits" beside "checked"/,
    );
    const r = ok(
      await s.submit({
        checked: true,
        edits: [{ old: '"Dott"', new: '"Dot"' }],
      }),
    );
    assert.deepEqual(r.fromCheck, { edits: 1 });
    assert.equal(s.scene().nodes[0]!.use, "Dot");
  });

  void test("a rejected beat after the check keeps nothing, so the checked beat still commits", async () => {
    const s = await session();
    assert.ok((await s.check(BEAT)).ok);
    // Its component compiles, but the beat fails, so nothing is kept.
    const rejected = await s.submit({
      library: { Disc: DISC },
      script: [{ add: { id: "a", use: "Dott" } }],
    });
    assert.equal(rejected.ok, false);
    assert.deepEqual(s.pending(), []);
    ok(await s.submit({ checked: true }));
  });

  void test("a replacement checks the held beat again over the new history, and keeps it held if it passes", async () => {
    const s = await session();
    ok(await s.submit(BEAT));
    assert.ok((await s.check({ script: [{ say: "Next." }, dot("c", 3)] })).ok);
    const r = ok(
      await s.submit({
        replace: "b1",
        edits: [{ old: "Two dots", new: "Both dots" }],
      }),
    );
    assert.match(
      (r.notes ?? []).join("\n"),
      /the last scene_check's beat still passes over b1 as it now is, and stays held: commit it with scene_beat \{"checked": true\}/,
    );
    assert.equal(ok(await s.submit({ checked: true })).beat, "b2");
    // One that no longer passes stays held, for edits to fix, and says why.
    assert.ok((await s.check({ script: [{ say: "Again." }, dot("e", 1)] })).ok);
    const broke = ok(
      await s.submit({
        replace: "b2",
        script: [{ say: "Next." }, dot("e", 3)],
      }),
    );
    assert.match(
      (broke.notes ?? []).join("\n"),
      /no longer passes over b2 as it now is: .*"e"/,
    );
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      /^checked: the last scene_check found errors in its beat/,
    );
    const fixed = ok(
      await s.submit({
        checked: true,
        edits: [{ old: '"id":"e"', new: '"id":"f"' }],
      }),
    );
    assert.equal(fixed.beat, "b3");
  });

  void test("a rejected check or beat with edits keeps nothing: the held beat and the pending components are as they were", async () => {
    const s = await session();
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    assert.ok(
      (
        await s.check({
          library: { Disc: DISC },
          script: [{ say: "A disc." }, disc],
        })
      ).ok,
    );
    const gold = {
      Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
    };
    const said = { old: "A disc.", new: "A gold disc." };
    // Every edit applies and the component compiles, but the beat fails:
    // a prop out of range, or an expression that cannot be computed.
    for (const call of [s.check.bind(s), s.submit.bind(s)]) {
      for (const [failing, error] of [
        [{ old: '"r":0.5', new: '"r":-1' }, /prop "r"/],
        [
          { old: '"r":0.5', new: '"r":{"$":"\'a\' * 2"}' },
          /expression "'a' \* 2": "\*" cannot combine "a" and 2/,
        ],
      ] as const) {
        const r = await call({
          checked: true,
          library: gold,
          edits: [said, failing],
        });
        assert.match(errorsOf(r), error);
      }
    }
    // So the same edits, the failing one fixed, apply as they would have.
    const fixed = {
      checked: true,
      library: gold,
      edits: [said, { old: '"r":0.5', new: '"r":0.6' }],
    };
    const again = await s.check(fixed);
    assert.ok(again.ok, again.ok ? "" : again.errors.join("\n"));
    ok(await s.submit({ checked: true }));
    assert.match(s.record.libraries[0]!.sources.Disc!, /fill: "gold"/);
    assert.deepEqual(s.record.beats[0]!.beat.script, [
      { say: "A gold disc." },
      { add: { id: "d", use: "Disc", props: { r: 0.6 } } },
    ]);
  });

  void test("names what may not come beside it, and keeps the check when an edit misses", async () => {
    const s = await session();
    assert.ok((await s.check(BEAT)).ok);
    assert.match(
      errorsOf(await s.submit({ checked: true, replace: "b1", script: [] })),
      /^replace: the beat the last scene_check sent goes after the latest, and "checked" puts it there; to put a beat elsewhere, send it whole\nscript: with "checked", change the beat the last scene_check sent with "edits" to its JSON, not "script"; or send the whole beat without "checked"$/,
    );
    assert.match(
      errorsOf(
        await s.submit({
          checked: true,
          edits: [{ old: "no such words", new: "x" }],
        }),
      ),
      /^edits\[0\]: .*the checked beat's JSON/,
    );
    assert.match(
      errorsOf(await s.submit({ checked: "yes" })),
      /^checked: true for the beat the last scene_check sent, or leave it out$/,
    );
    // None of that was a check, so the latest check still commits.
    ok(await s.submit({ checked: true }));
    // false is the same as leaving it out.
    ok(await s.submit({ checked: false, script: [{ say: "On." }] }));
  });

  void test("an edit whose keys the beat holds in another order applies, as it is written", async () => {
    const s = await session();
    // The beat as it arrived: each object's keys sorted, as a client that
    // sorts the keys of what it sends would send them.
    assert.ok(
      (
        await s.check({
          script: [
            { say: "A dot, labeled." },
            dot("a", 0),
            {
              add: {
                id: "c",
                props: { labels: [{ side: "left", text: "Dot", to: "a" }] },
                use: "Callouts",
              },
            },
          ],
        })
      ).ok,
    );
    // Members, and a whole step, each copied in the author's own order.
    const fixed = await s.check({
      checked: true,
      edits: [
        {
          old: '"text": "Dot", "side": "left"',
          new: '"text": "Point", "side": "left"',
        },
        {
          old: '{"add": {"id": "a", "use": "Dot", "props": {"at": [0, 0]}}}',
          new: '{"add": {"id": "a", "use": "Dot", "props": {"at": [0.5, 0]}}}',
        },
      ],
    });
    assert.ok(fixed.ok, fixed.ok ? "" : fixed.errors.join("\n"));
    ok(await s.submit({ checked: true }));
    const beat = JSON.stringify(s.record.beats[0]!.beat);
    assert.match(beat, /"text":"Point"/);
    assert.match(beat, /"at":\[0\.5,0\]/);
  });

  void test("an edit that is in the beat twice, in any order, is refused with both places", async () => {
    const s = await session();
    assert.ok(
      (
        await s.check({
          script: [
            { say: "Two dots, labeled." },
            dot("a", -1),
            dot("b", 1),
            {
              add: {
                id: "c",
                use: "Callouts",
                props: {
                  labels: [
                    { side: "left", text: "Dot", to: "a" },
                    { text: "Dot", to: "b", side: "left" },
                  ],
                },
              },
            },
          ],
        })
      ).ok,
    );
    const refused = errorsOf(
      await s.check({
        checked: true,
        edits: [{ old: '"text": "Dot", "side": "left"', new: '"text": "X"' }],
      }),
    );
    assert.match(
      refused,
      /^edits\[0\]: "old" occurs 2 times in the checked beat's JSON: in step 4 \(node "c", props\.labels\[0\]\.side\); step 4 \(node "c", props\.labels\[1\]\.text\); include more of the text around it/,
    );
    // A real miss still quotes the nearest text there is.
    assert.match(
      errorsOf(
        await s.check({
          checked: true,
          edits: [{ old: '"text": "Dott", "to": "b"', new: '"text": "X"' }],
        }),
      ),
      /^edits\[0\]: "old" is not in the checked beat's JSON\. The nearest text there, in step 4 \(node "c", props\.labels\[1\]\.text\), is "\\"text\\":\\"Dot\\",\\"to\\":\\"b\\""/,
    );
  });
});

void suite("a checked beat kept where the store keeps it", () => {
  void test("survives the session leaving memory, as a Durable Object's does", async () => {
    const id = `c${++counter}`;
    const base = localHost({ session: id, shaper, tts: null, root });
    const held: { kept: CheckedBeat | null } = { kept: null };
    let pending: Record<string, string> = {};
    const host = {
      ...base,
      store: Object.assign(Object.create(base.store) as typeof base.store, {
        loadPending: () => Promise.resolve({ ...pending }),
        savePending: (p: Readonly<Record<string, string>>) => {
          pending = { ...p };
          return Promise.resolve();
        },
        loadChecked: () => Promise.resolve(held.kept),
        saveChecked: (c: CheckedBeat | null) => {
          held.kept = c === null ? null : structuredClone(c);
          return Promise.resolve();
        },
      }),
    };
    const s = await Session.open(id, host);
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    assert.ok((await s.check({ library: { Disc: DISC }, script: [disc] })).ok);
    assert.equal(held.kept?.ok, true);
    // Opened again from storage alone, as after an eviction.
    const evicted = await Session.open(id, host);
    const r = ok(await evicted.submit({ checked: true }));
    assert.deepEqual(r.fromCheck, { edits: 0 });
    assert.deepEqual(r.pending, ["Disc"]);
    assert.equal(held.kept?.committed, "b1");
    // And the refusal outlasts it too, without the memory-only note.
    const again = await Session.open(id, host);
    assert.match(
      errorsOf(await again.submit({ checked: true })),
      /committed already, as b1/,
    );
    await again.reset();
    assert.equal(held.kept, null);
    assert.equal(
      errorsOf(await again.submit({ checked: true })),
      "checked: no scene_check of this story is held to commit (a check of another story never counts): check the beat first, or send it whole",
    );
  });
});
