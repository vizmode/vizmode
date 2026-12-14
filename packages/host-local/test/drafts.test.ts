/**
 * Drafts on scene_beat (#209): `"draft": true` checks a beat and keeps
 * it as a draft under an id, which the user does not see; `"draft":
 * "<id>"` with "edits" revises that draft in place; `"commit": "<id>"`
 * publishes exactly that draft, "edits" beside it changing it first. A
 * draft's components are its own until it commits. A draft the story
 * changed under is checked again at its commit, and refused with the
 * reasons when it no longer holds, or when its commit would bring a
 * warning it did not show. Nothing refers to a draft but its id: no
 * call means "the latest", so calls sent together in one batch commit
 * exactly what they name (#185).
 *
 * The sessions here keep their drafts on disk, as the local server does;
 * the store suite opens one again as after a restart, and with a store
 * of its own as after a Durable Object's eviction (packages/mcp's worker
 * test does it on the real object). The last suite reads the answers
 * over MCP, as a model reads them.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { Draft, DraftResult, SubmitResult } from "@vizmode/core";
import { DRAFTS_KEPT, Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-drafts-");
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let counter = 0;

async function session(id = `d${++counter}`): Promise<Session> {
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

/** A draft that passed, and its id. */
function drafted(r: DraftResult): string {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  const id = r.draft?.id;
  assert.ok(id !== undefined && /^d[0-9a-f]{6}$/.test(id), String(id));
  return id;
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

const firstLines = (s: Session) =>
  s.record.beats.map((b) => (b.beat.script[0] as { say: string }).say);

void suite("drafts by id", () => {
  void test("a draft is kept, shows nothing, and its commit publishes exactly it, story fields and all", async () => {
    const s = await session();
    const r = await s.draft({
      story: { title: "Dots" },
      ...BEAT,
      draft: true,
    });
    const id = drafted(r);
    assert.deepEqual(r.basis, { after: null });
    assert.equal(r.draft?.line, "Two dots, side by side.");
    // Nothing of the story changed: no beat, no title.
    assert.equal(s.record.beats.length, 0);
    assert.equal(s.record.title, undefined);
    const c = ok(await s.submit({ commit: id }));
    assert.equal(c.beat, "b1");
    assert.deepEqual(c.draft, {
      id,
      edits: 0,
      line: "Two dots, side by side.",
    });
    assert.deepEqual(s.record.beats[0]!.beat.script, BEAT.script);
    // The story it held comes with it.
    assert.equal(s.record.title, "Dots");
    assert.equal("at" in s.record.beats[0]!.beat, false);
    assert.equal(s.drafts()[0]?.committed, "b1");
  });

  void test('"draft": "true", as models often write it, drafts as true does', async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BEAT, draft: "true" }));
    assert.equal(s.record.beats.length, 0);
    ok(await s.submit({ commit: id }));
    assert.deepEqual(firstLines(s), ["Two dots, side by side."]);
  });

  void test("a draft is revised in place: its id stays, and edits stack on it", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BEAT, draft: true }));
    const again = await s.draft({
      draft: id,
      edits: [{ old: '"at":[1,0]', new: '"at":[2,0]' }],
    });
    assert.equal(drafted(again), id);
    assert.deepEqual(again.draft, {
      id,
      edits: 1,
      line: "Two dots, side by side.",
    });
    assert.equal(s.drafts().length, 1);
    // Edits beside "commit" go on the draft as revised.
    const r = ok(
      await s.submit({
        commit: id,
        edits: [{ old: "side by side", new: "apart" }],
      }),
    );
    assert.deepEqual(r.draft, {
      id,
      edits: 1,
      line: "Two dots, side by side.",
    });
    assert.deepEqual(s.record.beats[0]!.beat.script, [
      { say: "Two dots, apart." },
      dot("a", -1),
      dot("b", 2),
    ]);
  });

  void test('"params" beside its id join the draft\'s own, a named one replaced and null removing one', async () => {
    const s = await session();
    const id = drafted(
      await s.draft({
        params: { k: { value: 1, min: 0, max: 5 }, gone: { value: 0 } },
        script: [
          { say: "A dot." },
          { add: { id: "d", use: "Dot", props: { at: { $: "[k, 0]" } } } },
        ],
        draft: true,
      }),
    );
    ok(
      await s.submit({
        commit: id,
        params: { k: { value: 3, min: 0, max: 5 }, gone: null },
      }),
    );
    assert.deepEqual(s.record.beats[0]!.beat.params, {
      k: { value: 3, min: 0, max: 5 },
      gone: null,
    });
    assert.deepEqual(s.scene().params["k"], { value: 3, min: 0, max: 5 });
    assert.equal(s.scene().params["gone"], undefined);
  });

  void test("a draft's components are its own: edits go to its copy, nothing else has them, and its commit commits them", async () => {
    const s = await session();
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    const id = drafted(
      await s.draft({
        library: { Disc: DISC },
        script: [{ say: "A disc." }, disc],
        draft: true,
      }),
    );
    // Edits beside its id go to the draft's own Disc, once.
    drafted(
      await s.draft({
        draft: id,
        library: {
          Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
      }),
    );
    assert.match(
      String((s.drafts()[0]!.beat.library as Record<string, unknown>).Disc),
      /fill: "gold"/,
    );
    // Another draft, or a beat, does not have it, and is told where it is.
    const other = await s.draft({
      script: [{ say: "Another disc." }, disc],
      draft: true,
    });
    assert.match(
      errorsOf(other),
      new RegExp(
        `uses unknown component "Disc".*Disc is draft ${id}'s own, and a draft's components commit only with it`,
      ),
    );
    assert.match(
      errorsOf(
        await s.submit({
          library: {
            Disc: { edits: [{ old: 'fill: "gold"', new: 'fill: "red"' }] },
          },
          script: [{ say: "A disc." }, disc],
        }),
      ),
      new RegExp(
        `library\\.Disc: edits change a committed component.*draft ${id} holds a Disc of its own`,
      ),
    );
    assert.equal(s.record.beats.length, 0);
    const r = ok(await s.submit({ commit: id }));
    assert.equal(r.beat, "b1");
    assert.match(s.record.libraries[0]!.sources.Disc!, /fill: "gold"/);
    // Committed, it is the story's, and edits go to the committed one.
    const next = drafted(
      await s.draft({
        scene: { name: "two" },
        script: [{ say: "Again." }, disc],
        draft: true,
      }),
    );
    const noted = ok(
      await s.submit({
        commit: next,
        library: {
          Disc: { edits: [{ old: 'fill: "gold"', new: 'fill: "red"' }] },
        },
      }),
    );
    assert.equal(s.record.beats.length, 2);
    assert.deepEqual(noted.warnings, []);
    assert.match(
      (noted.notes ?? []).join("\n"),
      /^Disc changes in b2, and b1 would look different with the new one, so it keeps the Disc it was committed with/,
    );
    assert.match(
      s.record.libraries[s.record.beats[1]!.library - 1]!.sources.Disc!,
      /fill: "red"/,
    );
  });

  void test("a commit that brings a warning its draft did not show is refused, the draft keeps its edits, and its id alone commits it", async () => {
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
    const drawn = await s.draft({ ...apart, draft: true });
    const id = drafted(drawn);
    assert.deepEqual(drawn.warnings, []);
    // An edit that brings no warning commits as it always has.
    const quiet = await session();
    const q = drafted(await quiet.draft({ ...apart, draft: true }));
    ok(
      await quiet.submit({ commit: q, edits: [{ old: "Beta", new: "Gamma" }] }),
    );
    // One that lays one word over the other is refused, and kept.
    const edits = [{ old: '"center":[3,0]', new: '"center":[-2.9,0]' }];
    const held = await s.submit({ commit: id, edits });
    assert.match(
      errorsOf(held),
      new RegExp(
        `^commit: what this call changed brings a warning draft ${id} did not show, so nothing was committed: "node "(a|b)": its text "(Alpha|Beta)" overlaps`,
      ),
    );
    assert.ok(
      errorsOf(held).includes(
        `{"commit": "${id}"} alone commits it with this warning`,
      ),
    );
    assert.deepEqual(held.ok ? undefined : held.draft, {
      id,
      edits: 1,
      line: "Two words, apart.",
    });
    assert.equal(s.record.beats.length, 0);
    // Sent again, the same edits miss: the draft has them.
    assert.match(
      errorsOf(await s.draft({ draft: id, edits })),
      new RegExp(`^edits\\[0\\]: "old" is not in draft ${id}'s JSON`),
    );
    const r = ok(await s.submit({ commit: id }));
    assert.equal(r.beat, "b1");
    assert.match(r.warnings.join("\n"), /overlaps/);
    assert.match(JSON.stringify(s.record.beats[0]!.beat), /\[-2\.9,0\]/);
  });

  void test("an anchor said twice is a note of the draft, which neither its warnings nor its commit count", async () => {
    const s = await session();
    const r = await s.draft({
      script: [
        { say: "The cell divides, and then the cell splits again." },
        dot("a", -1),
        { ...dot("b", 1), at: "cell" },
      ],
      draft: true,
    });
    const id = drafted(r);
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.ok ? r.notes : [], [
      'step 3 (add "b"): "at": "cell" bound to its first of 2 in line l1, "…The cell divides, and…"; "cell#2" for "…then the cell splits again…" name the others',
    ]);
    const c = ok(
      await s.submit({
        commit: id,
        edits: [{ old: "splits again", new: "splits once more" }],
      }),
    );
    assert.deepEqual(c.warnings, []);
  });

  void test("a draft of a replacement replaces the beat it was drafted in place of, and stays there", async () => {
    const s = await session();
    ok(await s.submit(BEAT));
    ok(await s.submit({ script: [{ say: "And that is all." }] }));
    const r = await s.draft({
      replace: "b1",
      edits: [{ old: "side by side", new: "far apart" }],
      draft: true,
    });
    const id = drafted(r);
    assert.deepEqual(r.basis, { after: null, replacing: "b1" });
    assert.equal(
      errorsOf(await s.submit({ commit: id, replace: "b2" })),
      `replace: draft ${id} goes in place of b1, and stays there; to put a beat elsewhere, send it whole, with "draft": true for a new draft`,
    );
    const c = ok(await s.submit({ commit: id, replace: "b1" }));
    assert.equal(c.beat, "b1");
    assert.deepEqual(c.replaced?.later, ["b2"]);
    assert.equal(firstLines(s)[0], "Two dots, far apart.");
  });

  void test("a draft with errors is kept, its bare commit refused with them, and edits that fix it commit it", async () => {
    const s = await session();
    const bad = await s.draft({
      script: [{ say: "A dot." }, { add: { id: "a", use: "Dott" } }],
      draft: true,
    });
    assert.equal(bad.ok, false);
    const id = bad.draft?.id;
    assert.ok(id !== undefined);
    assert.equal(s.drafts()[0]?.ok, false);
    const refused = await s.submit({ commit: id });
    assert.match(errorsOf(refused), /Dott/);
    assert.equal(refused.ok ? undefined : refused.draft?.id, id);
    const r = ok(
      await s.submit({ commit: id, edits: [{ old: '"Dott"', new: '"Dot"' }] }),
    );
    assert.equal(r.draft?.edits, 1);
    assert.equal(s.scene().nodes[0]!.use, "Dot");
  });

  void test("a refused beat keeps nothing, so a draft beside it still commits as drafted", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BEAT, draft: true }));
    const refused = await s.submit({
      library: { Disc: DISC },
      script: [{ add: { id: "a", use: "Dott" } }],
    });
    assert.equal(refused.ok, false);
    assert.deepEqual(s.carried(), []);
    ok(await s.submit({ commit: id }));
    assert.deepEqual(firstLines(s), ["Two dots, side by side."]);
  });

  void test("edits that do not apply leave the draft as it was, and what may not come beside its id is named", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BEAT, draft: true }));
    assert.equal(
      errorsOf(await s.submit({ commit: id, replace: "b1", script: [] })),
      `replace: draft ${id} goes after the latest beat, and stays there; to put a beat elsewhere, send it whole, with "draft": true for a new draft\nscript: beside "commit": "${id}", change draft ${id}'s beat with "edits" to its JSON, not "script"; or send a whole beat with "draft": true for a new draft`,
    );
    const missed = await s.draft({
      draft: id,
      edits: [{ old: "no such words", new: "x" }],
    });
    assert.match(errorsOf(missed), /^edits\[0\]: .*draft d[0-9a-f]{6}'s JSON/);
    assert.deepEqual(missed.draft, {
      id,
      edits: 0,
      line: "Two dots, side by side.",
      unchanged: true,
    });
    assert.equal(
      errorsOf(await s.draft({ ...BEAT, draft: false })),
      `draft: true keeps this beat as a new draft, which the user does not see; a draft's id, such as "d3f9a2b", revises that draft. To commit a beat at once, leave "draft" out`,
    );
    assert.equal(
      errorsOf(await s.submit({ commit: 1 })),
      `commit: the id of a draft, as its answer gives it, such as "d3f9a2b"`,
    );
    assert.match(
      errorsOf(await s.submit({ commit: id, draft: true })),
      /^draft: a call drafts or commits, not both/,
    );
    assert.match(
      errorsOf(await s.draft({ draft: id, commit: id })),
      /^commit: a call drafts or commits, not both/,
    );
    // None of that changed the draft, which still commits as drafted.
    ok(await s.submit({ commit: id }));
    assert.deepEqual(s.record.beats[0]!.beat.script, BEAT.script);
  });

  void test("what scene_frame draws is no key of a beat, and beside a draft's id it points to scene_frame", async () => {
    const s = await session();
    for (const extra of [
      { sweep: { k: [1, 2] } },
      { at: "side" },
      { parts: "a" },
    ]) {
      const k = Object.keys(extra)[0]!;
      assert.match(
        errorsOf(await s.submit({ ...BEAT, ...extra })),
        new RegExp(`unknown key "${k}".*"${k}" goes to scene_frame`),
      );
    }
    const id = drafted(await s.draft({ ...BEAT, draft: true }));
    assert.match(
      errorsOf(await s.draft({ draft: id, at: "side" })),
      new RegExp(
        `^at: scene_frame draws a draft at words, values or parts, with "beat": "${id}"`,
      ),
    );
    // scene_frame draws it, and nothing is committed.
    const looked = await s.frame({ beat: id, at: "side", parts: ["a"] });
    assert.match(looked.label, new RegExp(`^draft ${id}: b1 at "side"`));
    assert.equal(s.record.beats.length, 0);
  });

  void test("a draft that names its beat draws, and commits under that name", async () => {
    const s = await session();
    const id = drafted(await s.draft({ id: "pair", ...BEAT, draft: true }));
    const looked = await s.frame({ beat: id });
    assert.match(looked.label, new RegExp(`^draft ${id}: `));
    assert.equal(ok(await s.submit({ commit: id })).beat, "pair");
  });

  void test("an edit whose keys the beat holds in another order applies, and one in the beat twice is refused with both places", async () => {
    const s = await session();
    const id = drafted(
      await s.draft({
        script: [
          { say: "A dot, labeled." },
          dot("a", 0),
          dot("b", 1),
          {
            add: {
              id: "c",
              props: {
                labels: [
                  { side: "left", text: "Dot", to: "a" },
                  { text: "Dot", to: "b", side: "left" },
                ],
              },
              use: "Callouts",
            },
          },
        ],
        draft: true,
      }),
    );
    assert.match(
      errorsOf(
        await s.draft({
          draft: id,
          edits: [{ old: '"text": "Dot", "side": "left"', new: '"text": "X"' }],
        }),
      ),
      new RegExp(
        `^edits\\[0\\]: "old" occurs 2 times in draft ${id}'s JSON: in step 4 \\(node "c", props\\.labels\\[0\\]\\.side\\); step 4 \\(node "c", props\\.labels\\[1\\]\\.text\\); include more of the text around it`,
      ),
    );
    const fixed = await s.draft({
      draft: id,
      edits: [
        {
          old: '"text": "Dot", "side": "left", "to": "a"',
          new: '"text": "Point", "side": "left", "to": "a"',
        },
        {
          old: '{"add": {"id": "a", "use": "Dot", "props": {"at": [0, 0]}}}',
          new: '{"add": {"id": "a", "use": "Dot", "props": {"at": [0.5, 0]}}}',
        },
      ],
    });
    assert.ok(fixed.ok, fixed.ok ? "" : fixed.errors.join("\n"));
    ok(await s.submit({ commit: id }));
    const beat = JSON.stringify(s.record.beats[0]!.beat);
    assert.match(beat, /"text":"Point"/);
    assert.match(beat, /"at":\[0\.5,0\]/);
  });
});

void suite("a draft the story changed under", () => {
  void test("is checked again at its commit, and commits when it holds, saying what changed", async () => {
    const s = await session();
    const id = drafted(
      await s.draft({ script: [{ say: "Next." }, dot("c", 3)], draft: true }),
    );
    ok(await s.submit({ script: [{ say: "Something else." }] }));
    assert.match(
      await s.snapshot(),
      new RegExp(
        `^drafts \\(the user sees none\\): ${id} \\("Next\\.", as the first beat; b1 was committed since, so its commit checks it again\\)`,
        "m",
      ),
    );
    const r = ok(await s.submit({ commit: id }));
    assert.equal(r.beat, "b2");
    assert.deepEqual(r.draft, {
      id,
      edits: 0,
      line: "Next.",
      since: "b1 was committed",
    });
    assert.deepEqual(firstLines(s), ["Something else.", "Next."]);
    assert.doesNotMatch(await s.snapshot(), /^drafts/m);
  });

  void test("is refused with the reasons when it no longer holds, and a revision checked over the story as it is commits", async () => {
    const s = await session();
    const id = drafted(
      await s.draft({ script: [{ say: "Dot e." }, dot("e", 1)], draft: true }),
    );
    // A beat committed beside it adds the same node first.
    ok(await s.submit({ script: [{ say: "Dot e, first." }, dot("e", -1)] }));
    const refused = await s.submit({ commit: id });
    assert.match(errorsOf(refused), /"e"/);
    assert.deepEqual(refused.ok ? undefined : refused.draft, {
      id,
      edits: 0,
      line: "Dot e.",
      since: "b1 was committed",
    });
    assert.equal(s.record.beats.length, 1);
    const fixed = await s.draft({
      draft: id,
      edits: [{ old: '"id":"e"', new: '"id":"f"' }],
    });
    // The refused commit was the latest scene_beat, as the basis says.
    assert.deepEqual(fixed.basis, { after: "b1", lastRejected: true });
    assert.equal(drafted(fixed), id);
    assert.equal(ok(await s.submit({ commit: id })).beat, "b2");
  });

  void test("by a removal or a replacement, as by a commit; once committed it is refused, and a reset forgets every draft", async () => {
    const s = await session();
    ok(await s.submit(BEAT));
    ok(await s.submit({ script: [{ say: "Second." }] }));
    const id = drafted(
      await s.draft({ script: [{ say: "Third." }], draft: true }),
    );
    assert.ok((await s.remove("b2")).ok);
    ok(await s.submit({ replace: "b1", edits: [{ old: "Two", new: "Both" }] }));
    const r = ok(await s.submit({ commit: id }));
    assert.equal(r.beat, "b2");
    assert.equal(r.draft?.since, "b1 was replaced and b2 was removed");
    assert.equal(
      errorsOf(await s.submit({ commit: id })),
      `commit: draft ${id} is committed already, as b2; to change b2, send {"replace": "b2", "edits": [...]}, with "draft": true to see the change first`,
    );
    const gone = drafted(
      await s.draft({ script: [{ say: "Fourth." }], draft: true }),
    );
    await s.reset();
    assert.deepEqual(s.drafts(), []);
    assert.match(
      errorsOf(await s.submit({ commit: gone })),
      new RegExp(`^commit: this story has no draft "${gone}"`),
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

  void test("a commit takes exactly the draft it names, whichever order the batch runs in, and no beat is lost", async () => {
    for (const commitFirst of [false, true]) {
      const s = await session();
      const dec = drafted(await s.draft({ ...december, draft: true }));
      // One batch: the next beat's draft and the commit of the one just
      // drafted, as "Why Earth Has Seasons" sent them (feedback
      // 17602f30). With "checked": true, the commit took the day-length
      // beat when its check ran first, and the December one was lost.
      const commit = () => s.submit({ commit: dec });
      const next = () => s.draft({ ...days, draft: true });
      const [r, day] = commitFirst
        ? await Promise.all([commit(), next()])
        : await Promise.all([next(), commit()]).then(
            ([d, c]) => [c, d] as const,
          );
      const done = ok(r);
      assert.equal(done.beat, "b1");
      assert.equal(done.draft?.id, dec);
      assert.equal(done.draft?.line, "In December the north leans away.");
      // Each says where it ran, and which waited behind it.
      const dayId = drafted(day);
      assert.equal(day.basis?.after, commitFirst ? "b1" : null);
      assert.equal(day.behind, commitFirst ? undefined : 1);
      assert.equal(done.behind, commitFirst ? 1 : undefined);
      // The other commits as itself, checked again if it ran first.
      const second = ok(await s.submit({ commit: dayId }));
      assert.equal(second.beat, "b2");
      assert.equal(
        second.draft?.since,
        commitFirst ? undefined : "b1 was committed",
      );
      assert.deepEqual(firstLines(s), [
        "In December the north leans away.",
        "The tilt changes day length too.",
      ]);
    }
  });

  void test("an id the story has no draft by is refused, naming its drafts", async () => {
    const s = await session();
    assert.equal(
      errorsOf(await s.submit({ commit: "d000000" })),
      `commit: this story has no draft "d000000": a story keeps its latest ${DRAFTS_KEPT} drafts, so an older one is gone, as is one discarded, and a draft of another story is never this one's. It has no draft now. Send the beat whole, with "draft": true to draft it again, or without it to commit it`,
    );
    const a = drafted(await s.draft({ ...december, draft: true }));
    const b = drafted(await s.draft({ ...days, draft: true }));
    assert.equal(
      errorsOf(await s.draft({ draft: "d000000", edits: [] })),
      `draft: this story has no draft "d000000": a story keeps its latest ${DRAFTS_KEPT} drafts, so an older one is gone, as is one discarded, and a draft of another story is never this one's. Its drafts now are ${a} ("In December the north leans away.", as the first beat), ${b} ("The tilt changes day length too.", as the first beat). Send the beat whole, with "draft": true to draft it again, or without it to commit it`,
    );
    // A draft of another story is not this one's.
    const other = await session();
    assert.match(
      errorsOf(await other.submit({ commit: a })),
      new RegExp(`^commit: this story has no draft "${a}"`),
    );
    assert.equal(s.record.beats.length, 0);
  });

  void test(`a story keeps its latest ${DRAFTS_KEPT} drafts, the oldest going first`, async () => {
    const s = await session();
    const ids: string[] = [];
    for (let i = 0; i <= DRAFTS_KEPT; i++) {
      ids.push(
        drafted(
          await s.draft({
            script: [{ say: `Take ${i}.` }, dot("a", i)],
            draft: true,
          }),
        ),
      );
    }
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(s.drafts().length, DRAFTS_KEPT);
    assert.match(
      errorsOf(await s.submit({ commit: ids[0] })),
      new RegExp(
        `^commit: this story has no draft "${ids[0]}": a story keeps its latest ${DRAFTS_KEPT} drafts, so an older one is gone`,
      ),
    );
    const r = ok(await s.submit({ commit: ids[1] }));
    assert.deepEqual(firstLines(s), ["Take 1."]);
    assert.equal(r.draft?.id, ids[1]);
  });

  void test('nothing stands for "the latest": "checked" is a key no beat has', async () => {
    const s = await session();
    drafted(await s.draft({ ...BEAT, draft: true }));
    assert.match(errorsOf(await s.submit({ checked: true })), /checked/);
    assert.equal(s.record.beats.length, 0);
  });
});

void suite("a draft read back and discarded (#220)", () => {
  void test("a draft reads back as stored, the text its edits change, with its own components after it", async () => {
    const s = await session();
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    const id = drafted(
      await s.draft({
        id: "disc",
        library: { Disc: DISC },
        script: [{ say: "A disc." }, disc],
        draft: true,
      }),
    );
    const shown = s.draftShown(id)!;
    assert.equal(shown.id, id);
    assert.equal(shown.committed, undefined);
    assert.equal(
      shown.text,
      `{"id": "disc",\n "script": [\n  {"say":"A disc."},\n  {"add":{"id":"d","use":"Disc","props":{"r":0.5}}}\n ]}`,
    );
    assert.deepEqual(shown.components, { Disc: DISC });
    assert.deepEqual(shown.data, []);
    // An edit copied from the text applies.
    drafted(
      await s.draft({
        draft: id,
        edits: [{ old: '"props":{"r":0.5}', new: '"props":{"r":0.8}' }],
      }),
    );
    assert.match(s.draftShown(id)!.text, /"props":\{"r":0\.8\}/);
    // Committed, it names the beat it became.
    ok(await s.submit({ commit: id }));
    assert.equal(s.draftShown(id)?.committed, "disc");
    assert.equal(s.draftShown("d000000"), undefined);
  });

  void test("a draft of a list reads back as each operation, labeled", async () => {
    const s = await session();
    ok(await s.submit(BEAT));
    const id = drafted(
      await s.draft({
        beats: [
          { script: [{ say: "Another." }, dot("c", 3)] },
          { replace: "b1", edits: [{ old: "side by side", new: "apart" }] },
        ],
        draft: true,
      }),
    );
    const text = s.draftShown(id)!.text;
    assert.match(text, /^beats\[0\] \(a new beat\):\n\{"script": \[\n/);
    assert.match(
      text,
      /\n\nbeats\[1\] \("replace": "b1"\):\n\{"replace":"b1",/,
    );
  });

  void test("a discard drops drafts, stored, and nothing else changes", async () => {
    const s = await session();
    ok(await s.submit(BEAT));
    const a = drafted(
      await s.draft({
        script: [{ say: "One more." }, dot("c", 3)],
        draft: true,
      }),
    );
    const b = drafted(
      await s.draft({
        script: [{ say: "Or this." }, dot("c", -3)],
        draft: true,
      }),
    );
    const c = drafted(
      await s.draft({
        script: [{ say: "Or that." }, dot("c", 2)],
        draft: true,
      }),
    );
    const record = JSON.stringify(s.record);
    const r = await s.discard({ discard: a });
    assert.deepEqual(r, {
      ok: true,
      discarded: [`${a} ("One more.", after b1)`],
      drafts: `drafts (the user sees none): ${b} ("Or this.", after b1) · ${c} ("Or that.", after b1); {"commit": "<id>"} commits one, {"draft": "<id>", "edits": [...]} revises one, {"discard": "<id>"} drops one; scene_get "beat": "<id>" reads one`,
    });
    assert.equal(JSON.stringify(s.record), record);
    // Gone for good: a commit or a revision of it is told so.
    assert.match(
      errorsOf(await s.submit({ commit: a })),
      /^commit: this story has no draft "d[0-9a-f]{6}": a story keeps its latest \d+ drafts, so an older one is gone, as is one discarded/,
    );
    // A list goes whole, or not at all.
    const refused = await s.discard({ discard: [b, "d000000"] });
    assert.match(
      errorsOf(refused),
      /^discard: this story has no draft "d000000"/,
    );
    assert.deepEqual(
      s.drafts().map((d) => d.id),
      [b, c],
    );
    const both = await s.discard({ discard: [b, c] });
    assert.ok(both.ok);
    assert.equal(both.drafts, "");
    assert.equal(s.draftsLine(), "");
    // Stored: a restart finds none.
    const restarted = await Session.open(
      s.record.id,
      localHost({ session: s.record.id, shaper, tts: null, root }),
    );
    assert.deepEqual(restarted.drafts(), []);
  });

  void test("a discard is refused for a committed draft, with other keys, and in any other shape", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BEAT, draft: true }));
    ok(await s.submit({ commit: id }));
    assert.equal(
      errorsOf(await s.discard({ discard: id })),
      `discard: draft ${id} is committed already, as b1, so there is no draft to discard; {"remove": "b1"} takes b1 out of the story`,
    );
    const open = drafted(
      await s.draft({ script: [{ say: "More." }, dot("c", 3)], draft: true }),
    );
    assert.match(
      errorsOf(await s.discard({ discard: open, commit: open })),
      /^commit: \{"discard": …\} goes alone/,
    );
    assert.match(
      errorsOf(await s.discard({ discard: [] })),
      /^discard: send \{"discard": "d3f9a2b"\} alone, or a list of drafts' ids/,
    );
    assert.equal(s.drafts().at(-1)?.id, open);
  });
});

void suite("drafts kept where the story is", () => {
  void test("outlive the local server's restart, kept beside the story on disk", async () => {
    const s = await session();
    const id = drafted(await s.draft({ ...BEAT, draft: true }));
    // A new process: the session opened again from disk alone.
    const restarted = await Session.open(
      s.record.id,
      localHost({ session: s.record.id, shaper, tts: null, root }),
    );
    assert.equal(restarted.drafts()[0]?.id, id);
    const r = ok(await restarted.submit({ commit: id }));
    assert.equal(r.draft?.line, "Two dots, side by side.");
  });

  void test("outlive the session leaving memory, as a Durable Object's does, its components with it", async () => {
    const id = `d${++counter}`;
    const base = localHost({ session: id, shaper, tts: null, root });
    const kept: { drafts: readonly Draft[] } = { drafts: [] };
    const host = {
      ...base,
      store: Object.assign(Object.create(base.store) as typeof base.store, {
        loadCarried: () => Promise.resolve({}),
        saveCarried: () => Promise.resolve(),
        loadDrafts: () => Promise.resolve(kept.drafts),
        saveDrafts: (d: readonly Draft[]) => {
          kept.drafts = structuredClone(d);
          return Promise.resolve();
        },
      }),
    };
    const s = await Session.open(id, host);
    const disc = { add: { id: "d", use: "Disc", props: { r: 0.5 } } };
    const draftId = drafted(
      await s.draft({
        library: { Disc: DISC },
        script: [{ say: "A disc." }, disc],
        draft: true,
      }),
    );
    assert.equal(kept.drafts[0]?.id, draftId);
    // Opened again from storage alone, as after an eviction.
    const evicted = await Session.open(id, host);
    drafted(
      await evicted.draft({
        draft: draftId,
        library: {
          Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
      }),
    );
    const again = await Session.open(id, host);
    const r = ok(await again.submit({ commit: draftId }));
    assert.equal(r.beat, "b1");
    assert.match(again.record.libraries[0]!.sources.Disc!, /fill: "gold"/);
    assert.equal(kept.drafts[0]?.committed, "b1");
    await again.reset();
    assert.deepEqual(kept.drafts, []);
  });
});

/**
 * The answers over MCP, as a model reads them: a draft names its id and
 * how to commit it, a commit names the draft and its first line, a
 * replacement says where the whole story stands (#186), the readout
 * names the drafts not committed, a draft says the "story" fields it
 * holds are stored at its commit, and calls sent together say how many
 * waited behind (#185).
 */
void suite("answers of drafts and commits, over MCP", () => {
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
        images: ((r.content ?? []) as { type: string }[]).filter(
          (c) => c.type === "image",
        ).length,
      };
    };
    return { client, call };
  }
  const said = (say: string, id: string, x: number) => ({
    script: [{ say }, dot(id, x)],
  });
  const idIn = (text: string): string => {
    const id = /Commit it: scene_beat \{"commit": "(d[0-9a-f]{6})"\}\./.exec(
      text,
    )?.[1];
    assert.ok(id !== undefined, text);
    return id;
  };

  void test("one tool: no scene_check, and scene_beat takes drafts by id, never an implicit one", async () => {
    const { client } = await serve("drafts-tools");
    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name);
      assert.ok(names.includes("scene_beat"));
      assert.equal(names.includes("scene_check"), false);
      const beat = tools.find((t) => t.name === "scene_beat")!;
      const props = Object.keys(
        (beat.inputSchema as { properties: Record<string, unknown> })
          .properties,
      );
      for (const k of [
        "draft",
        "commit",
        "before",
        "remove",
        "move",
        "undo",
        "beats",
        "id",
      ]) {
        assert.ok(props.includes(k), k);
      }
      // What scene_frame draws of a draft left scene_beat.
      for (const k of ["sweep", "at", "parts", "large", "region", "from"]) {
        assert.equal(props.includes(k), false, k);
      }
      assert.equal(props.includes("checked"), false);
      assert.equal(beat.title, "Write a beat");
      assert.ok((beat.description ?? "").length <= 900);
      assert.doesNotMatch(JSON.stringify(tools), /scene_check|"checked"/);
    } finally {
      await client.close();
    }
  });

  void test("a draft, its revision and its commit, and a replacement after them (#186)", async () => {
    const { client, call } = await serve("drafts-loop");
    try {
      assert.equal(
        (await call("scene_beat", said("The first dot.", "a", -3))).isError,
        false,
      );
      const first = await call("scene_beat", {
        ...said("The second dot.", "b", -1),
        draft: true,
      });
      assert.equal(first.isError, false, first.text);
      assert.equal(first.images, 1);
      const id = idIn(first.text);
      assert.match(
        first.text,
        new RegExp(
          `^ok: draft ${id} would commit with no warnings \\(checked after b1, the latest committed\\)\\. Commit it: scene_beat \\{"commit": "${id}"\\}\\.`,
        ),
      );
      // The readout names it, and the user sees nothing of it.
      const read = await call("scene_get");
      assert.match(
        read.text,
        new RegExp(
          `^drafts \\(the user sees none\\): ${id} \\("The second dot\\.", after b1\\);`,
          "m",
        ),
      );
      assert.match(read.text, /^scene "main" after b1 \(1 beat\)$/m);
      const revised = await call("scene_beat", {
        draft: id,
        edits: [{ old: "second", new: "next" }],
      });
      assert.match(
        revised.text,
        new RegExp(
          `^ok: draft ${id}, with 1 edit, would commit with no warnings`,
        ),
      );
      const committed = await call("scene_beat", { commit: id });
      assert.match(
        committed.text,
        new RegExp(
          `^ok: committed b2 at \\d\\d:\\d\\d:\\d\\d\\. It is draft ${id}, which begins "The next dot\\."\\. `,
        ),
      );
      assert.doesNotMatch(committed.text, /^drafts/m);
      // A replacement after it gives the whole story, and offers nothing.
      const replaced = await call("scene_beat", {
        replace: "b1",
        edits: [{ old: "first", new: "very first" }],
      });
      assert.match(
        replaced.text,
        /^ok: replaced b1 at \d\d:\d\d:\d\d, which keeps its id\. b2 was checked again after it and still works\. beats: b1, b2\. /,
      );
      assert.doesNotMatch(replaced.text, /^note: /m);
      // A refused commit says what its draft holds now: this one adds a
      // node a beat committed beside it adds first.
      const stale = idIn(
        (
          await call("scene_beat", {
            ...said("Dot c.", "c", 2),
            draft: true,
          })
        ).text,
      );
      await call("scene_beat", said("Dot c, first.", "c", 1));
      const refused = await call("scene_beat", { commit: stale });
      assert.equal(refused.isError, true);
      assert.match(
        refused.text,
        new RegExp(
          `^rejected; nothing was committed\\. Draft ${stale}, which begins "Dot c\\.", was not committed\\. b3 was committed since it was checked, so it was checked again over the story as it now is\\. Fix it with \\{"draft": "${stale}", "edits": \\[\\.\\.\\.\\]\\} to see the fix, or \\{"commit": "${stale}", "edits": \\[\\.\\.\\.\\]\\} to commit it\\.`,
        ),
      );
      // What only a draft draws is refused on a commit.
      const drawn = await call("scene_beat", { commit: stale, large: true });
      assert.match(
        drawn.text,
        /^error: large: scene_frame draws a draft at words, values or parts/m,
      );
    } finally {
      await client.close();
    }
  });

  void test("scene_get reads a draft back, and scene_beat discards one (#220)", async () => {
    const { client, call } = await serve("drafts-read-discard");
    try {
      const d = await call("scene_beat", {
        ...said("The first dot.", "a", -3),
        draft: true,
      });
      assert.equal(d.isError, false, d.text);
      const id = idIn(d.text);
      const read = await call("scene_get", { beat: id });
      assert.equal(read.isError, false, read.text);
      assert.equal(
        read.text,
        `draft ${id} ("The first dot.", as the first beat) as stored, one step per line, steps counted from 1; the user has not seen it. To change it, send scene_beat {"draft": "${id}", "edits": [{"old", "new"}]} to this text, or {"commit": "${id}", "edits": [...]} to commit it changed; {"discard": "${id}"} drops it.\n\n{"script": [\n  {"say":"The first dot."},\n  {"add":{"id":"a","use":"Dot","props":{"at":[-3,0]}}}\n ]}`,
      );
      // An edit written from what was read applies.
      const edited = await call("scene_beat", {
        draft: id,
        edits: [{ old: '"at":[-3,0]', new: '"at":[-2,0]' }],
      });
      assert.equal(edited.isError, false, edited.text);
      assert.match(
        (await call("scene_get")).text,
        new RegExp(
          `\ndrafts \\(the user sees none\\): ${id} \\("The first dot\\.", as the first beat\\);`,
        ),
      );
      const gone = await call("scene_beat", { discard: id });
      assert.equal(gone.isError, false, gone.text);
      assert.equal(
        gone.text,
        `ok: discarded draft ${id} ("The first dot.", as the first beat). The story's beats are as they were, and the user saw nothing.\nThe story has no draft now.`,
      );
      assert.doesNotMatch((await call("scene_get")).text, /\ndrafts /);
      const missing = await call("scene_get", { beat: id });
      assert.equal(missing.isError, true);
      assert.equal(
        missing.text,
        `beat: nothing has been committed yet, so there is no beat "${id}"`,
      );
      const again = await call("scene_beat", { discard: id });
      assert.equal(again.isError, true);
      assert.match(
        again.text,
        /^rejected; no draft was discarded\. Fix these and resubmit:\nerror: discard: this story has no draft/,
      );
    } finally {
      await client.close();
    }
  });

  void test("a draft with story fields says they are stored when it commits (#186)", async () => {
    const { client, call } = await serve("drafts-story");
    try {
      const drafted = await call("scene_beat", {
        story: { title: "Hearts", category: "science" },
        ...said("The heart has four chambers.", "a", 0),
        draft: true,
      });
      const id = idIn(drafted.text);
      assert.match(
        drafted.text,
        new RegExp(
          `^note: draft ${id} holds the story's "title", "category", which are stored when it commits; a beat sent whole instead keeps them only if it carries them again$`,
          "m",
        ),
      );
      assert.doesNotMatch(
        (
          await call("scene_beat", {
            ...said("Two dots.", "b", 1),
            draft: true,
          })
        ).text,
        /^note: /m,
      );
      const committed = await call("scene_beat", { commit: id });
      assert.match(committed.text, /^story: "Hearts"/m);
    } finally {
      await client.close();
    }
  });

  void test("calls sent together commit what they name, and say how many waited behind them (#185)", async () => {
    const { client, call } = await serve("drafts-batch");
    try {
      const id = idIn(
        (
          await call("scene_beat", {
            ...said("In December.", "d", -1),
            draft: true,
          })
        ).text,
      );
      const [next, commit] = await Promise.all([
        call("scene_beat", { ...said("Day length.", "e", 1), draft: true }),
        call("scene_beat", { commit: id }),
      ]);
      assert.match(
        commit.text,
        new RegExp(
          `^ok: committed b1 at \\d\\d:\\d\\d:\\d\\d\\. It is draft ${id}, which begins "In December\\."`,
        ),
      );
      const note =
        /^note: a scene_beat sent with this call was still waiting when it ended, and runs after it, in the order it arrived: this answer is the story before it$/m;
      const first = note.test(next.text)
        ? "draft"
        : note.test(commit.text)
          ? "commit"
          : undefined;
      assert.ok(first !== undefined, `${next.text}\n---\n${commit.text}`);
      assert.match(
        next.text,
        first === "draft"
          ? /\(checked as the first beat\)/
          : /\(checked after b1, the latest committed\)/,
      );
      // The day-length draft commits as itself, after the December one.
      const day = idIn(next.text);
      assert.match(
        (await call("scene_beat", { commit: day })).text,
        new RegExp(
          `^ok: committed b2 at \\d\\d:\\d\\d:\\d\\d\\. It is draft ${day}, which begins "Day length\\."`,
        ),
      );
    } finally {
      await client.close();
    }
  });
});
