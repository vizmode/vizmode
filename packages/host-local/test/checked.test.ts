/**
 * A checked beat committed without sending it again (#156): scene_beat
 * with "checked" and a check's id commits the beat that check sent, and
 * "checked": true the latest check's, "edits" beside it changing it
 * first; scene_check takes the same to check it again. It is refused,
 * saying why and what to send instead, whenever it would not commit what
 * was checked: no such check is held, the scene changed after it, it was
 * committed already, its check found errors, or a rejected beat changed
 * the pending components since; and true, when a check ran after the
 * call arrived (#185). Where what came beside it, "edits", "library" or
 * "story", brings a warning the check did not give, the changed beat is
 * held as a check of its own and not committed, so "checked" with that
 * id alone commits it once it is seen.
 *
 * Here checks are held in memory; a host whose session leaves memory
 * keeps them in its store, as the Durable Object does (the store suite,
 * and packages/mcp's worker test). The readouts' sizes are the readouts
 * suite's; the last suite reads them over MCP (#186).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { CheckedBeat, SubmitResult } from "@vizmode/core";
import { HELD_CHECKS, Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-checked-");
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let counter = 0;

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
    assert.deepEqual(r.fromCheck, {
      id: checked.check,
      edits: 0,
      line: "Two dots, side by side.",
    });
    assert.deepEqual(s.record.beats[0]!.beat.script, BEAT.script);
    // The story the check carried comes with it; what it only drew
    // ("at") does not.
    assert.equal(s.record.title, "Dots");
    assert.equal("at" in s.record.beats[0]!.beat, false);
  });

  void test("edits change the checked beat first, and scene_check takes them too", async () => {
    const s = await session();
    const first = await s.check(BEAT);
    assert.ok(first.ok);
    const again = await s.check({
      checked: true,
      edits: [{ old: '"at":[1,0]', new: '"at":[2,0]' }],
    });
    assert.ok(again.ok, again.ok ? "" : again.errors.join("\n"));
    assert.deepEqual(again.fromCheck, {
      id: first.check,
      edits: 1,
      line: "Two dots, side by side.",
    });
    // A new check, held beside the one it changed.
    assert.notEqual(again.check, first.check);
    // The edited check is now the latest, and edits stack on it.
    const r = ok(
      await s.submit({
        checked: true,
        edits: [{ old: "side by side", new: "apart" }],
      }),
    );
    assert.deepEqual(r.fromCheck, {
      id: again.check,
      edits: 1,
      line: "Two dots, apart.",
    });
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
      /^checked: what this call changed brings a warning check c[0-9a-f]{6} did not give, so nothing was committed: "Disc changes in b2: b1 keeps the Disc it was committed with.*The changed beat, this call's edits applied, is held now as check (c[0-9a-f]{6}), and c[0-9a-f]{6} as it was: "edits" beside "checked": "\1" change it as it now stands, so never send these edits again\. Send \{"checked": "\1"\} alone to commit it as it is/,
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
      /^checked: what this call changed brings a warning check c[0-9a-f]{6} did not give, so nothing was committed: "node "(a|b)": its text "(Alpha|Beta)" overlaps/,
    );
    const kept = /is held now as check (c[0-9a-f]{6})/.exec(
      errorsOf(held),
    )?.[1];
    assert.ok(kept !== undefined);
    assert.ok(
      errorsOf(held).includes(
        `Send {"checked": "${kept}"} alone to commit it as it is`,
      ),
    );
    assert.ok(
      errorsOf(held).includes(
        `"edits" beside "checked": "${kept}" change it as it now stands, so never send these edits again`,
      ),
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
      /^checked: no scene_check of this story is held to commit \(this server holds checks in memory only, so one from before it started, or before this story was last opened, is gone; a check of another story never counts\): check the beat first, or send it whole$/,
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
    const first = await s.check(BEAT);
    assert.ok(first.ok);
    ok(await s.submit({ checked: true }));
    assert.equal(
      errorsOf(await s.submit({ checked: true })),
      `checked: check ${first.check} is committed already, as b1; check the next beat, or send it whole`,
    );
    // Something committed after the check: by its id, the same.
    const next = await s.check({ script: [{ say: "Next." }, dot("c", 3)] });
    assert.ok(next.ok);
    ok(await s.submit({ script: [{ say: "Something else." }] }));
    for (const checked of [true, next.check]) {
      assert.equal(
        errorsOf(await s.submit({ checked })),
        `checked: b2 was committed after check ${next.check}, so the scene it was checked against is gone: check the beat again, or send it whole`,
      );
    }
    // A beat removed.
    const third = await s.check({ script: [{ say: "Third." }] });
    assert.ok(third.ok);
    assert.ok((await s.remove("b2")).ok);
    assert.match(
      errorsOf(await s.submit({ checked: true })),
      new RegExp(`^checked: b2 was removed after check ${third.check}`),
    );
    // The check made after b1 stands again, the beats being as they
    // were, but it predates b2's commit: by its id only, never by true.
    assert.equal(ok(await s.submit({ checked: next.check })).beat, "b2");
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
      /^checked: check c[0-9a-f]{6} found errors in its beat, so it would not commit: fix them with "edits" beside "checked"/,
    );
    const r = ok(
      await s.submit({
        checked: true,
        edits: [{ old: '"Dott"', new: '"Dot"' }],
      }),
    );
    assert.equal(r.fromCheck?.edits, 1);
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
    const next = await s.check({ script: [{ say: "Next." }, dot("c", 3)] });
    assert.ok(next.ok);
    const r = ok(
      await s.submit({
        replace: "b1",
        edits: [{ old: "Two dots", new: "Both dots" }],
      }),
    );
    assert.deepEqual(r.notes, [
      `check ${next.check} ("Next.", after b1) still passes over b1 as it now is, and stays held: scene_beat {"checked": "${next.check}"} commits it`,
    ]);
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
      /^checked: check c[0-9a-f]{6} found errors in its beat/,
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
    const checked = await s.check(BEAT);
    assert.ok(checked.ok);
    assert.equal(
      errorsOf(await s.submit({ checked: true, replace: "b1", script: [] })),
      `replace: the beat check ${checked.check} checked goes after the latest, and "checked" puts it there; to put a beat elsewhere, send it whole\nscript: with "checked", change the beat check ${checked.check} checked with "edits" to its JSON, not "script"; or send the whole beat without "checked"`,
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
    assert.equal(
      errorsOf(await s.submit({ checked: "yes" })),
      `checked: no scene_check "yes" is held (this server holds checks in memory only, so one from before it started, or before this story was last opened, is gone; a check of another story never counts); the one held is ${checked.check} ("Two dots, side by side.", as the first beat): send its id, or the beat whole`,
    );
    assert.equal(
      errorsOf(await s.submit({ checked: 1 })),
      `checked: the id of a check, as its scene_check answer gives it ("checked": "c3f9a2b"), or true for the one check held since the latest commit; or leave it out`,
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

void suite("calls sent together (#185)", () => {
  const december = {
    script: [{ say: "In December the north leans away." }, dot("d", -1)],
  };
  const days = {
    script: [{ say: "The tilt changes day length too." }, dot("e", 1)],
  };
  const firstLines = (s: Session) =>
    s.record.beats.map((b) => (b.beat.script[0] as { say: string }).say);
  const bothHeld = (dec?: string, day?: string) =>
    `checked: true stands for the one check held since the latest commit, and 2 are held: ${dec} ("In December the north leans away.", as the first beat), ${day} ("The tilt changes day length too.", as the first beat). Send the id of the one to commit, as "checked": "${day}"`;

  void test("a check that runs before a checked commit sent beside it never takes its place", async () => {
    const s = await session();
    const dec = await s.check(december);
    assert.ok(dec.ok);
    // One batch: the next beat's check and the commit of the one just
    // checked, the check arriving first, as "Why Earth Has Seasons"
    // sent them (feedback 17602f30). Before check ids, the commit took
    // the day-length beat, and the December one was lost.
    const [next, commit] = await Promise.all([
      s.check(days),
      s.submit({ checked: true }),
    ]);
    assert.ok(next.ok);
    assert.deepEqual(next.behind, ["scene_beat"]);
    assert.deepEqual(firstLines(s), []);
    // true is refused, naming both checks: it never guesses.
    assert.equal(errorsOf(commit), bothHeld(dec.check, next.check));
    // Each is still held: the id commits exactly the one it names...
    const r = ok(await s.submit({ checked: dec.check }));
    assert.equal(r.fromCheck?.line, "In December the north leans away.");
    assert.deepEqual(firstLines(s), ["In December the north leans away."]);
    // ...and the other, checked before that commit, is stale.
    assert.equal(
      errorsOf(await s.submit({ checked: next.check })),
      `checked: b1 was committed after check ${next.check}, so the scene it was checked against is gone: check the beat again, or send it whole`,
    );
  });

  void test("an id commits exactly its check, whichever order the batch runs in", async () => {
    for (const commitFirst of [false, true]) {
      const s = await session();
      const dec = await s.check(december);
      assert.ok(dec.ok);
      const commit = () => s.submit({ checked: dec.check });
      const check = () => s.check(days);
      const [r, next] = commitFirst
        ? await Promise.all([commit(), check()])
        : await Promise.all([check(), commit()]).then(
            ([c, b]) => [b, c] as const,
          );
      const done = ok(r);
      assert.equal(done.beat, "b1");
      assert.equal(done.fromCheck?.id, dec.check);
      assert.deepEqual(firstLines(s), ["In December the north leans away."]);
      // The check says where it ran: before the commit, it is stale.
      assert.ok(next.ok);
      assert.equal(next.basis?.after, commitFirst ? "b1" : null);
      assert.deepEqual(next.behind, commitFirst ? undefined : ["scene_beat"]);
      assert.deepEqual(done.behind, commitFirst ? ["scene_check"] : undefined);
      const again = await s.submit({ checked: next.check });
      assert.equal(again.ok, commitFirst, `commit first: ${commitFirst}`);
    }
  });

  void test("an id no check has, or had, is refused, naming the checks held", async () => {
    const s = await session();
    assert.equal(
      errorsOf(await s.submit({ checked: "c000000" })),
      `checked: no scene_check "c000000" is held, and none of this story's is (this server holds checks in memory only, so one from before it started, or before this story was last opened, is gone; a check of another story never counts): check the beat first, or send it whole`,
    );
    const a = await s.check(december);
    const b = await s.check(days);
    assert.equal(
      errorsOf(await s.submit({ checked: "c000000" })),
      `checked: no scene_check "c000000" is held (this server holds checks in memory only, so one from before it started, or before this story was last opened, is gone; a check of another story never counts); those held are ${a.check} ("In December the north leans away.", as the first beat), ${b.check} ("The tilt changes day length too.", as the first beat): send the id of the one to use, or the beat whole`,
    );
    assert.equal(s.record.beats.length, 0);
  });

  void test("true is refused with two checks held, even when both answered before it arrived", async () => {
    // The third order of the batch, which CI ran: the day-length check
    // answered before the commit arrived, so nothing tells the two
    // apart but that two are held.
    const s = await session();
    const dec = await s.check(december);
    const day = await s.check(days);
    assert.equal(
      errorsOf(await s.submit({ checked: true })),
      bothHeld(dec.check, day.check),
    );
    assert.deepEqual(firstLines(s), []);
    // scene_check with true is refused the same way.
    assert.match(
      errorsOf(await s.check({ checked: true })),
      /^checked: true stands for the one check held since the latest commit, and 2 are held: .*Send the id of the one to check again/,
    );
    ok(await s.submit({ checked: dec.check }));
    // The other is stale now, so one check stands: a new one.
    const next = await s.check({
      script: [{ say: "Then March." }, dot("m", 2)],
    });
    const r = ok(await s.submit({ checked: true }));
    assert.equal(r.fromCheck?.id, next.check);
    assert.equal(r.behind, undefined);
  });

  void test("a check of a held check's beat takes its place, so true commits it", async () => {
    const s = await session();
    const dec = await s.check(december);
    // Checked again with edits, by true or by id, then again bare.
    const fixed = await s.check({
      checked: true,
      edits: [{ old: "leans away", new: "tilts away" }],
    });
    assert.ok(fixed.ok, fixed.ok ? "" : fixed.errors.join("\n"));
    const again = await s.check({ checked: fixed.check, sweep: undefined });
    assert.ok(again.ok);
    const r = ok(await s.submit({ checked: true }));
    assert.equal(r.fromCheck?.id, again.check);
    assert.deepEqual(firstLines(s), ["In December the north tilts away."]);
    // The ones it took the place of are still held, by id.
    assert.match(
      errorsOf(await s.submit({ checked: dec.check })),
      /^checked: b1 was committed after check /,
    );
  });

  void test("true is refused when the one check held ran after it arrived", async () => {
    const s = await session();
    // Nothing held when the commit was sent: the check beside it is the
    // only one, but its answer was never read.
    const [check, commit] = await Promise.all([
      s.check(december),
      s.submit({ checked: true }),
    ]);
    assert.equal(
      errorsOf(commit),
      `checked: true stands for the one check held since the latest commit, and that one, ${check.check} ("In December the north leans away.", as the first beat), ran after this call arrived, so its answer cannot have been read when it was sent. Send "checked": "${check.check}" to commit it once its answer shows it is the beat meant`,
    );
    assert.deepEqual(firstLines(s), []);
  });

  void test(`the latest ${HELD_CHECKS} checks are held, and an older id is refused`, async () => {
    const s = await session();
    const ids: string[] = [];
    for (let i = 0; i <= HELD_CHECKS; i++) {
      const c = await s.check({ script: [{ say: `Take ${i}.` }, dot("a", i)] });
      assert.ok(c.ok);
      ids.push(c.check!);
    }
    assert.equal(new Set(ids).size, ids.length);
    assert.match(
      errorsOf(await s.submit({ checked: ids[0] })),
      new RegExp(`^checked: no scene_check "${ids[0]}" is held`),
    );
    const r = ok(await s.submit({ checked: ids[1] }));
    assert.deepEqual(firstLines(s), ["Take 1."]);
    assert.equal(r.fromCheck?.id, ids[1]);
  });
});

void suite("a checked beat kept where the store keeps it", () => {
  void test("survives the session leaving memory, as a Durable Object's does", async () => {
    const id = `c${++counter}`;
    const base = localHost({ session: id, shaper, tts: null, root });
    const held: { kept: readonly CheckedBeat[] } = { kept: [] };
    let pending: Record<string, string> = {};
    const host = {
      ...base,
      store: Object.assign(Object.create(base.store) as typeof base.store, {
        loadPending: () => Promise.resolve({ ...pending }),
        savePending: (p: Readonly<Record<string, string>>) => {
          pending = { ...p };
          return Promise.resolve();
        },
        loadChecks: () => Promise.resolve(held.kept),
        saveChecks: (c: readonly CheckedBeat[]) => {
          held.kept = structuredClone(c);
          return Promise.resolve();
        },
      }),
    };
    const s = await Session.open(id, host);
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    const checked = await s.check({ library: { Disc: DISC }, script: [disc] });
    assert.ok(checked.ok);
    assert.equal(held.kept[0]?.ok, true);
    assert.equal(held.kept[0]?.id, checked.check);
    // Opened again from storage alone, as after an eviction: true is the
    // latest check, whose answer was the latest given.
    const evicted = await Session.open(id, host);
    const r = ok(await evicted.submit({ checked: true }));
    assert.deepEqual(r.fromCheck, { id: checked.check, edits: 0 });
    assert.deepEqual(r.pending, ["Disc"]);
    assert.equal(held.kept[0]?.committed, "b1");
    // And the refusal outlasts it too, without the memory-only note.
    const again = await Session.open(id, host);
    assert.match(
      errorsOf(await again.submit({ checked: true })),
      /committed already, as b1/,
    );
    await again.reset();
    assert.deepEqual(held.kept, []);
    assert.equal(
      errorsOf(await again.submit({ checked: true })),
      "checked: no scene_check of this story is held to commit (a check of another story never counts): check the beat first, or send it whole",
    );
    // A check stored before checks had ids, as the migration to held
    // checks brings it, takes one as the story opens, and true commits it.
    assert.ok((await again.check({ script: [{ say: "Old." }] })).ok);
    const legacy = Object.fromEntries(
      Object.entries(held.kept[0] ?? {}).filter(([k]) => k !== "id"),
    );
    held.kept = [legacy as unknown as CheckedBeat];
    const migrated = await Session.open(id, host);
    const old = ok(await migrated.submit({ checked: true }));
    assert.match(old.fromCheck?.id ?? "", /^c[0-9a-f]{6}$/);
    assert.equal(old.fromCheck?.line, "Old.");
  });
});

/**
 * The readouts over MCP, as a model reads them: a checked commit says
 * which check and which beat it took, a replacement says where the
 * whole story stands and offers only a check that still stands (#186),
 * a check says the "story" fields it came with are not stored yet, and
 * calls sent together say which of them waited behind (#185).
 */
void suite("readouts of checks and commits, over MCP", () => {
  async function serve(name: string) {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", name, "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: root, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    const call = async (tool: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name: tool, arguments: args });
      return {
        isError: r.isError === true,
        text: ((r.content ?? []) as { type: string; text?: string }[])
          .filter((c) => c.type === "text")
          .map((c) => c.text ?? "")
          .join("\n"),
      };
    };
    return { client, call };
  }
  const said = (say: string, id: string, x: number) => ({
    script: [{ say }, dot(id, x)],
  });
  const idIn = (text: string): string => {
    const id = /Commit it: scene_beat \{"checked": "(c[0-9a-f]{6})"\}\./.exec(
      text,
    )?.[1];
    assert.ok(id !== undefined, text);
    return id;
  };

  void test("a replacement gives the whole story, and offers only a check that still stands (#186)", async () => {
    const { client, call } = await serve("checked-replace");
    try {
      assert.equal(
        (await call("scene_beat", said("The first dot.", "a", -3))).isError,
        false,
      );
      assert.equal(
        (await call("scene_beat", said("The second dot.", "b", -1))).isError,
        false,
      );
      // Checked, then committed whole rather than by its id: the check
      // is stale, its beat committed as b3.
      const third = said("The third dot.", "c", 1);
      idIn((await call("scene_check", third)).text);
      assert.equal((await call("scene_beat", third)).isError, false);
      const replaced = await call("scene_beat", {
        replace: "b1",
        edits: [{ old: "first", new: "very first" }],
      });
      assert.equal(replaced.isError, false, replaced.text);
      assert.match(
        replaced.text,
        /^ok: replaced b1, which keeps its id\. b2 to b3 were checked again after it and still work\. The story is b1 to b3, and b3 is the latest\. /,
      );
      assert.match(replaced.text, /^scene "main" after b3 \(3 beats\)$/m);
      // Before, it said the check "no longer passes over b1", held for
      // edits, though its beat was b3 already.
      assert.doesNotMatch(replaced.text, /^note: /m);

      // Committed by its id: the readout names the check and its first
      // line, and a replacement after it offers nothing either.
      const fourth = await call(
        "scene_check",
        said("The fourth dot, in December.", "d", 2),
      );
      const id = idIn(fourth.text);
      const committed = await call("scene_beat", { checked: id });
      assert.match(
        committed.text,
        new RegExp(
          `^ok: committed b4\\. It is check ${id}'s beat, which begins "The fourth dot, in December\\."\\. `,
        ),
      );
      const again = await call("scene_beat", {
        replace: "b2",
        edits: [{ old: "second", new: "next" }],
      });
      assert.match(
        again.text,
        /^ok: replaced b2, which keeps its id\. b3 to b4 were checked again after it and still work\. The story is b1 to b4, and b4 is the latest\. /,
      );
      assert.doesNotMatch(again.text, /^note: /m);

      // A check that still stands is checked again, and offered by id.
      const fifth = idIn(
        (await call("scene_check", said("The fifth dot.", "e", 3))).text,
      );
      const offered = await call("scene_beat", {
        replace: "b1",
        edits: [{ old: "very first", new: "first" }],
      });
      assert.match(
        offered.text,
        new RegExp(
          `^note: check ${fifth} \\("The fifth dot\\.", after b4\\) still passes over b1 as it now is, and stays held: scene_beat \\{"checked": "${fifth}"\\} commits it$`,
          "m",
        ),
      );
      assert.match(
        (await call("scene_beat", { checked: fifth })).text,
        /^ok: committed b5\. /,
      );
      // A one-beat story says so.
      await call("scene_new");
      await call("scene_beat", said("Alone.", "a", 0));
      assert.match(
        (
          await call("scene_beat", {
            replace: "b1",
            edits: [{ old: "Alone", new: "Solo" }],
          })
        ).text,
        /^ok: replaced b1, which keeps its id\. b1 is the story's only beat\. /,
      );
    } finally {
      await client.close();
    }
  });

  void test("a check with story fields says they are not stored until a beat commits (#186)", async () => {
    const { client, call } = await serve("checked-story");
    try {
      const checked = await call("scene_check", {
        story: { title: "Hearts", category: "science" },
        ...said("The heart has four chambers.", "a", 0),
      });
      const id = idIn(checked.text);
      assert.match(
        checked.text,
        new RegExp(
          `^note: a check stores nothing, so the story's "title", "category" are not stored yet: held with check ${id}'s beat, they are stored when scene_beat \\{"checked": "${id}"\\} commits it\\. A beat sent whole instead keeps them only if it carries them again$`,
          "m",
        ),
      );
      // A check without them says nothing of the story.
      assert.doesNotMatch(
        (await call("scene_check", said("Two dots.", "b", 1))).text,
        /^note: /m,
      );
      // Committed by its id, the story has them.
      const committed = await call("scene_beat", { checked: id });
      assert.match(committed.text, /^story: "Hearts"/m);
    } finally {
      await client.close();
    }
  });

  void test("calls sent together say which waited behind them (#185)", async () => {
    const { client, call } = await serve("checked-batch");
    try {
      const id = idIn(
        (await call("scene_check", said("In December.", "d", -1))).text,
      );
      const [check, commit] = await Promise.all([
        call("scene_check", said("Day length.", "e", 1)),
        call("scene_beat", { checked: id }),
      ]);
      assert.match(
        commit.text,
        new RegExp(
          `^ok: committed b1\\. It is check ${id}'s beat, which begins "In December\\."`,
        ),
      );
      // Whichever ran first says the other waited behind it.
      const note = (tool: string) =>
        new RegExp(
          `^note: a ${tool} sent with this call was still waiting when it ended, and runs after it, in the order it arrived: this answer is the story before it$`,
          "m",
        );
      const first = note("scene_beat").test(check.text)
        ? "check"
        : note("scene_check").test(commit.text)
          ? "commit"
          : undefined;
      assert.ok(first !== undefined, `${check.text}\n---\n${commit.text}`);
      assert.match(
        check.text,
        first === "check"
          ? /\(checked as the first beat\)/
          : /\(checked after b1, the latest committed\)/,
      );
    } finally {
      await client.close();
    }
  });
});
