/**
 * Words a beat's timing reserves, and a layout added before its items:
 * each refusal or warning says what was meant and how to write it.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-reserved-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `w${++counter}`;
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

const text = (id: string, words: string) => ({
  id,
  use: "Text",
  props: { text: words },
});

void suite("reserved timing words", () => {
  void test('"start#1" is the spoken word "start", and "start#2" past it says so', async () => {
    const s = await session();
    const said = { say: "We start here, and then we wait for it." };
    const r = await s.draft({
      draft: true,
      script: [said, { add: text("a", "Go"), at: "start#1" }],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    const again = await s.draft({
      draft: true,
      script: [said, { add: text("a", "Go"), at: "start#2" }],
    });
    assert.equal(again.ok, false);
    assert.match(
      again.ok ? "" : again.errors.join("\n"),
      /"start#2": line l1 has "start" only 1 time\. "start" alone is the line's start, not the word; the spoken "start" is "start#1", counted from 1/,
    );
    // From another line, and for "end" and "after" too.
    const other = await s.draft({
      draft: true,
      script: [
        { say: "To the end we go, and after." },
        { say: "Then more." },
        { add: text("a", "Go"), at: "l1:end#3" },
      ],
    });
    assert.match(
      other.ok ? "" : other.errors.join("\n"),
      /the spoken "end" is "l1:end#1", counted from 1/,
    );
    const ok = await s.draft({
      draft: true,
      script: [
        { say: "To the end we go, and after." },
        { say: "Then more." },
        { add: text("a", "Go"), at: "l1:after#1", over: "l2:more" },
      ],
    });
    assert.ok(ok.ok, ok.ok ? "" : ok.errors.join("\n"));
  });

  void test('"at": "end" in a line that says "end" names the clash in the warning that it runs too quick', async () => {
    const s = await session();
    assert.ok(
      (
        await s.submit({
          params: { x: { value: 0, min: 0, max: 1 } },
          script: [
            { say: "A dot." },
            {
              add: { id: "d", use: "Dot", props: { at: [{ $: "x * 4" }, 0] } },
            },
          ],
        })
      ).ok,
    );
    const r = await s.draft({
      draft: true,
      script: [
        { say: "It slides all the way to the end, and stops." },
        { animate: "x", to: 1, at: "end", over: "end" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.match(
      r.warnings.join("\n"),
      /step 2 \(animate "x"\) in line l1 runs 0\.\d s over "end", too quick to follow; "at": "end" is the line's end, not the word "end" the line says, so to start on that word write "at": "end#1"; and "over": "end" is the word "end" the line says, since it says one, so to run to the line's end write "over": "line"/,
    );
  });
});

void suite("a layout added before its items", () => {
  void test("is refused once, with the one-step add and a word per item across the lines", async () => {
    const s = await session();
    const r = await s.draft({
      draft: true,
      script: [
        { say: "Two numbers." },
        { add: { id: "row", use: "Row", props: { items: ["a", "b"] } } },
        { say: "Ten comes first." },
        { add: text("a", "10") },
        { say: "Twenty comes next." },
        { add: text("b", "20") },
      ],
    });
    assert.equal(r.ok, false);
    const errors = r.ok ? [] : r.errors;
    assert.equal(
      errors.filter((e) => /node "row"/.test(e)).length,
      1,
      errors.join("\n"),
    );
    assert.match(
      errors.join("\n"),
      /node "row": prop "items": arranges "a" and "b", which step 4 \(add "a"\) and step 6 \(add "b"\) add later in this beat, but a layout comes in with its items, never before them\. To bring them in on different lines, add the layout and all its items in one step, one word per item across the lines and none for the layout, which arrives with its first: \{"add": \[\{"id": "a", …\}, \{"id": "b", …\}, \{"id": "row", …\}\], "at": \["l2:ten", "l3:twenty"\]\}/,
    );
    // Written so, it passes.
    const fixed = await s.draft({
      draft: true,
      script: [
        { say: "Two numbers." },
        { say: "Ten comes first." },
        { say: "Twenty comes next." },
        {
          add: [
            text("a", "10"),
            text("b", "20"),
            { id: "row", use: "Row", props: { items: ["a", "b"] } },
          ],
          at: ["l2:ten", "l3:twenty"],
        },
      ],
    });
    assert.ok(fixed.ok, fixed.ok ? "" : fixed.errors.join("\n"));
  });
});

void suite("a draft answers every problem it can find at once", () => {
  void test("words to draw at, the beat's own errors, component edits and its shape", async () => {
    const s = await session();
    const r = await s.draft({
      draft: true,
      at: [3],
      script: [{ say: "A dot." }, { add: { id: "d", use: "Dott" } }],
    });
    const errors = r.ok ? "" : r.errors.join("\n");
    assert.match(errors, /Dott/);
    // What it could not draw is a note beside the errors, never one (#188).
    assert.match((r.notes ?? []).join("\n"), /^at: .*got \[3\]/m);
    assert.ok(
      (
        await s.submit({
          library: {
            Disc: 'import { component, z, circle } from "vizmode"; export default component({ props: z.object({}), render: () => circle(1, { key: "c", fill: "teal" }) });',
          },
          script: [{ say: "A disc." }, { add: { id: "c", use: "Disc" } }],
        })
      ).ok,
    );
    const both = await s.draft({
      draft: true,
      library: {
        Disc: {
          edits: [
            { old: "purple", new: "red" },
            { old: "violet", new: "red" },
          ],
        },
      },
      script: [{ say: "More." }, { sett: "c" }],
    });
    const all = both.ok ? [] : both.errors;
    assert.ok(
      all.some((e) => /edits\[0\]/.test(e)),
      all.join("\n"),
    );
    assert.ok(
      all.some((e) => /edits\[1\]/.test(e)),
      all.join("\n"),
    );
    assert.ok(
      all.some((e) => /sett/.test(e)),
      all.join("\n"),
    );
  });
});
