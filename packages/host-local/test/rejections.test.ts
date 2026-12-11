/**
 * A beat with a mistake in it is rejected with errors written for the
 * model, naming the step and what to write instead, and never as an
 * internal error with stack frames: the author's mistakes are never
 * VizMode's bugs (CLAUDE.md).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-rejections-");
let counter = 0;

/** A session holding two boxes joined, a dot and a param. */
async function session(): Promise<Session> {
  const id = `r${++counter}`;
  const s = await Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
    }),
  );
  const first = await s.submit({
    params: { k: { value: 0, min: 0, max: 2 } },
    script: [
      { say: "Two boxes joined, and a dot." },
      {
        add: [
          { id: "a", use: "Box", props: { label: "a" }, place: { at: "left" } },
          {
            id: "b",
            use: "Box",
            props: { label: "b" },
            place: { at: "right" },
          },
          { id: "c", use: "Connector", props: { from: "a", to: "b" } },
          { id: "d", use: "Dot", props: { at: [0, 2] } },
        ],
      },
    ],
  });
  assert.equal(first.ok, true, JSON.stringify(first));
  return s;
}

/** A beat of one line, then `step`. */
function beat(step: unknown): Record<string, unknown> {
  return { script: [{ say: "The dot sounds a note." }, step] };
}

/** Errors as the model reads them: none internal, none with frames. */
function clean(errors: readonly string[]): void {
  for (const e of errors) {
    assert.doesNotMatch(e, /a fault in VizMode|internal error/, e);
    assert.doesNotMatch(e, /\n\s+at |\.(ts|js):\d+/, e);
  }
}

async function rejected(
  s: Session,
  input: Record<string, unknown>,
  how: "draft" | "submit",
): Promise<string[]> {
  const r =
    how === "draft"
      ? await s.draft({ ...input, draft: true })
      : await s.submit(input);
  assert.equal(r.ok, false, `expected ${JSON.stringify(input)} rejected`);
  const errors = r.ok ? [] : [...r.errors];
  clean(errors);
  return errors;
}

void suite("rejections are written for the model", () => {
  void test("a play step's wrong wave names the step and the waves there are", async () => {
    const s = await session();
    for (const how of ["draft", "submit"] as const) {
      assert.deepEqual(
        await rejected(
          s,
          beat({ play: { notes: ["C4"], wave: "triangle" } }),
          how,
        ),
        [
          'step 2 (play C4): play: "wave" is "triangle"; give "sine" (pure), "harmonic" (with overtones), "pluck" (a plucked string) or "square" (hollow and buzzing)',
        ],
      );
    }
    assert.equal(s.record.beats.length, 1);
  });

  void test("every wrong value in a play step is an ordinary rejection", async () => {
    const s = await session();
    const BAD = ["zzz", 42, -1, null, [], {}, true, ["zzz"], [1], ["a", 3]];
    for (const key of [
      "notes",
      "wave",
      "partials",
      "gain",
      "tuning",
      "root",
      "pulse",
    ]) {
      for (const value of BAD) {
        const play = { notes: ["C4"], [key]: value };
        const r = await s.draft({ ...beat({ play }), draft: true });
        if (!r.ok) {
          clean(r.errors);
        }
      }
    }
    for (const play of [{}, "C4", ["C4"], { $: "x" }]) {
      const errors = await rejected(s, beat({ play }), "draft");
      assert.ok(errors.length > 0);
    }
  });

  void test("a camera the scene cannot hold is refused before it is committed", async () => {
    const s = await session();
    const cases: [unknown, RegExp][] = [
      [{ center: "a" }, /camera\.center: a point, \[x, y\]/],
      [{ center: [1, "x"] }, /camera\.center: a point, \[x, y\]/],
      [{ focus: 42 }, /camera\.focus: a node id/],
      [{ focus: [1] }, /camera\.focus: a node id/],
      [{ zoom: 0 }, /camera\.zoom: a number above 0/],
      [{ pad: -1 }, /camera\.pad: a number, 0 or more/],
      [{ rotate: "x" }, /camera\.rotate: a number of degrees/],
      [{ spin: 1 }, /a camera has no "spin"/],
      ["x", /camera: \{"focus"\?/],
    ];
    for (const [camera, message] of cases) {
      for (const how of ["draft", "submit"] as const) {
        const errors = await rejected(s, beat({ camera }), how);
        assert.match(errors.join("\n"), message);
      }
    }
    // Nothing was committed, and the scene still reads out.
    assert.equal(s.record.beats.length, 1);
    assert.match(await s.snapshot(), /session: /);
    const fine = await s.submit(beat({ camera: { focus: "a", pad: 1 } }));
    assert.equal(fine.ok, true, JSON.stringify(fine));
  });
});
