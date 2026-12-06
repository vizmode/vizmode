import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-test-"));
let counter = 0;

async function session(tts: TTSProvider | null = null) {
  const channel = new NullChannel();
  const id = `s${++counter}`;
  const s = await Session.open(
    id,
    localHost({ session: id, shaper, channel, tts, root }),
  );
  return { s, channel };
}

function errorsOf(r: Awaited<ReturnType<Session["submit"]>>): string[] {
  assert.equal(r.ok, false, "expected the beat to be rejected");
  return r.ok ? [] : [...r.errors];
}

const COMPONENT = `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive() }),
  render: (p) => circle(p.r, { key: "c", fill: "teal" }),
  anchors: (p) => ({ rim: [p.r, 0] }),
});`;

void suite("Session", () => {
  void test("commits a beat, folds it, and persists the log", async () => {
    const { s, channel } = await session();
    const r = await s.submit({
      script: [
        { say: "A dot." },
        { add: { id: "d", use: "Dot", props: { at: [1, 1] } } },
      ],
    });
    assert.equal(r.ok, true);
    assert.equal(s.scene().nodes.length, 1);
    assert.equal(channel.sent[0]?.type, "beat");
    const reopened = await Session.open(s.record.id, s.host);
    assert.equal(reopened.record.beats.length, 1);
  });

  void test("compiles session components and versions the library", async () => {
    const { s } = await session();
    const r = await s.submit({
      library: { Disc: COMPONENT },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.equal(s.libraryVersion, 1);
    // A second beat that does not touch the library keeps the version.
    await s.submit({
      script: [{ add: { id: "b", use: "Disc", props: { r: 0.2 } } }],
    });
    assert.equal(s.libraryVersion, 1);
    assert.equal(s.record.beats[1]!.library, 1);
  });

  void test("reports compile errors with the component, line and column", async () => {
    const { s } = await session();
    const errors = errorsOf(
      await s.submit({
        library: {
          Broken:
            "export default component({ props: z.object({}) render() {} });",
        },
        script: [],
      }),
    );
    assert.match(errors[0]!, /^library Broken: line 1:\d+: Expected/);
  });

  void test("rejects modules that import anything but vizmode, or export no component", async () => {
    const { s } = await session();
    assert.match(
      errorsOf(
        await s.submit({
          library: { A: `import fs from "fs"; export default fs;` },
          script: [],
        }),
      )[0]!,
      /library A: imports "fs", but components can import only from "vizmode"/,
    );
    assert.match(
      errorsOf(
        await s.submit({ library: { B: `export default {};` }, script: [] }),
      )[0]!,
      /library B: the module must "export default component/,
    );
  });

  void test("keeps components deterministic: no Math.random, no clock", async () => {
    const { s } = await session();
    const errors = errorsOf(
      await s.submit({
        library: {
          Noisy: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => circle(Math.random()) });`,
        },
        script: [{ add: { id: "n", use: "Noisy" } }],
      }),
    );
    assert.match(
      errors.join("\n"),
      /Math\.random is not allowed in a component; use ctx\.random\(seed\)/,
    );
  });

  void test("refuses to shadow a standard component", async () => {
    const { s } = await session();
    assert.match(
      errorsOf(
        await s.submit({ library: { Text: COMPONENT }, script: [] }),
      )[0]!,
      /"Text" is a standard component/,
    );
  });

  void test("checks every state a beat passes through, not only its end", async () => {
    const { s } = await session();
    await s.submit({
      script: [
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
        {
          add: {
            id: "b",
            use: "Dot",
            props: { at: { $: "@a.center + [1, 0]" } },
          },
        },
      ],
    });
    // Removing a and then b leaves a clean end state, but the state
    // in between has b reading a node that is gone.
    const errors = errorsOf(
      await s.submit({ script: [{ remove: "a" }, { remove: "b" }] }),
    );
    assert.deepEqual(errors, [
      'after step 1 (remove "a"): node "b": prop "at": reads @a, but there is no node "a"',
    ]);
    assert.equal(s.record.beats.length, 1);
  });

  void test("lints an animated param on the way, and says when a warning happens", async () => {
    // A corner that swings down as "a" turns and back up: clear of the
    // captions at 0 and 180, 0.5 from the bottom at 90. Its bounds()
    // never move, as a 3D component's do not.
    const swing = `
import { component, z, circle, polygon } from "vizmode";
export default component({
  props: z.object({ a: z.number() }),
  render: (p) => {
    const down = 2 + 2 * Math.sin((p.a * Math.PI) / 180);
    return [
      circle(0.5, { key: "body", fill: "teal" }),
      polygon([[-0.2, 0], [0.2, 0], [0, -down]], { key: "corner", fill: "teal" }),
    ];
  },
  bounds: () => [-0.5, -0.5, 0.5, 0.5],
});`;
    const { s } = await session();
    const beat = (to: number, extra: object[] = []) => ({
      library: { Swing: swing },
      params: { a: { value: 0 }, b: { value: 0 } },
      script: [
        { say: "It turns." },
        { add: { id: "s", use: "Swing", props: { a: { $: "a" } } } },
        { animate: "a", to },
        ...extra,
      ],
    });
    const r = await s.check(beat(180));
    assert.equal(r.ok, true);
    assert.deepEqual(r.warnings, [
      'while a animates to 180 (step 3): node "s": sits 0.5 from the bottom of the view, where the captions cover it; leave at least 1.1',
    ]);
    // Seen at the end too, it is reported once, from where it is worst,
    // and without "while" when the end is as bad as the way there.
    const end = await s.check(beat(90));
    assert.deepEqual(end.warnings, [
      'node "s": sits 0.5 from the bottom of the view, where the captions cover it; leave at least 1.1',
    ]);
    // Steps that run together are sampled together, as the viewer
    // shows them.
    const both = await s.check(beat(180, [{ animate: "b", to: 1 }]));
    assert.deepEqual(both.warnings, [
      'while a animates to 180 and b to 1 (steps 3, 4): node "s": sits 0.5 from the bottom of the view, where the captions cover it; leave at least 1.1',
    ]);
  });

  void test("speaks each line with its neighbors as context and tells viewers", async () => {
    const calls: { text: string; previous?: string; next?: string }[] = [];
    const fake: TTSProvider = {
      voiceKey: "fake",
      speak: (text, context): Promise<Speech> => {
        calls.push({ text, ...context });
        return Promise.resolve({
          audio: new Uint8Array([1, 2, 3]),
          type: "audio/mpeg",
          alignment: {
            chars: [...text],
            starts: [...text].map((_, i) => i / 10),
            ends: [...text].map((_, i) => (i + 1) / 10),
          },
        });
      },
    };
    const { s, channel } = await session(fake);
    const r1 = await s.submit({ script: [{ say: "One." }, { say: "Two." }] });
    await s.speech(r1.ok ? r1.beat : "");
    const r2 = await s.submit({ script: [{ say: "Three." }] });
    await s.speech(r2.ok ? r2.beat : "");
    // Lines are spoken in parallel, so they reach the service in any order.
    const byText = (x: { text: string }, y: { text: string }) =>
      x.text.localeCompare(y.text);
    assert.deepEqual(
      [...calls].sort(byText),
      [
        { text: "One.", next: "Two." },
        { text: "Two.", previous: "One." },
        // A beat's first line continues from the last line of the beat before.
        { text: "Three.", previous: "Two." },
      ].sort(byText),
    );
    assert.equal(channel.sent.filter((m) => m.type === "line").length, 3);
    assert.ok(s.record.beats[0]!.lines.every((l) => l.audio !== undefined));
  });

  void test("shows Claude what the viewer did, once", async () => {
    const { s } = await session();
    await s.submit({
      params: { lr: { value: 0.1, min: 0, max: 2 } },
      script: [
        { add: { id: "t", use: "Text", props: { text: { $: '"lr " + lr' } } } },
      ],
    });
    for (const value of [0.4, 0.9, 1.3]) {
      await s.receive({
        kind: "param",
        beat: "b1",
        param: "lr",
        value,
        at: new Date().toISOString(),
      });
    }
    const first = await s.snapshot();
    assert.match(
      first,
      /the viewer, since you last looked:\n {2}set lr 1\.3 \(on b1, 3 moves\)/,
    );
    assert.doesNotMatch(await s.snapshot(), /since you last looked/);
  });

  void test("renders a frame of any step of any beat", async () => {
    const { s } = await session();
    await s.submit({
      script: [
        { add: { id: "a", use: "Text", props: { text: "first" } } },
        {
          add: {
            id: "b",
            use: "Text",
            props: { text: "second" },
            place: { beside: "a" },
          },
        },
      ],
    });
    const png = await s.frame({ beat: "b1", step: 1, width: 320 });
    assert.deepEqual([...png.subarray(1, 4)], [...Buffer.from("PNG")]);
    await assert.rejects(
      () => s.frame({ beat: "b9" }),
      /there is no beat "b9"/,
    );
  });

  void test("draws a beat at a word, and films it over time", async () => {
    const { s } = await session();
    await s.submit({
      params: { x: { value: 0, min: -4, max: 4 } },
      script: [
        { say: "A dot rolls along." },
        { add: { id: "dot", use: "Dot", props: { at: { $: "[x, 0]" } } } },
        { say: "It rolls on, slowly, to the right." },
        { animate: "x", to: 3, at: "rolls", over: "right" },
      ],
    });
    const at = (word: string) => s.frame({ at: word, width: 320 });
    const same = (a: Uint8Array, b: Uint8Array) =>
      Buffer.from(a).equals(Buffer.from(b));
    // A bare word is found through the whole beat, so "rolls#2" and
    // "l2:rolls" are the same moment, as the animation begins.
    assert.ok(same(await at("rolls#2"), await at("l2:rolls")));
    assert.ok(!same(await at("l2:rolls"), await at("slowly")));
    assert.ok(same(await at("end"), await s.frame({ width: 320 })));
    assert.ok(
      !same(
        await s.frame({ width: 320 }),
        await s.frame({ width: 320, params: { x: -2 } }),
      ),
    );
    await assert.rejects(
      () => at("rols"),
      /^Error: at: "rols" is not a word of the beat's narration \(did you mean "rolls"\?\)\. Its words: a, dot, rolls, along, it, on,/,
    );
    await assert.rejects(
      () => s.frame({ params: { x: 9 } }),
      /^Error: params: "x" ranges from -4 to 4, so 9 is out of its range$/,
    );

    const film = await s.film({ frames: 5 });
    const duration = s.player().duration(0, "alone");
    assert.deepEqual(
      film.times.map((t) => t.toFixed(3)),
      [0, 0.25, 0.5, 0.75, 1].map((k) => (k * duration).toFixed(3)),
    );
    assert.equal(film.spoken, false);
    const line = s.player().schedule(0).lines[1]!;
    const narrowed = await s.film({ from: "l2:rolls", to: "right", frames: 3 });
    assert.deepEqual(
      narrowed.times.map((t) => t.toFixed(6)),
      [
        line.words[1]!,
        (line.words[1]! + line.words[6]!) / 2,
        line.words[6]!,
      ].map((t) => t.toFixed(6)),
    );
    await assert.rejects(
      () => s.film({ from: "right", to: "slowly" }),
      /"from" must come before "to"/,
    );
  });

  void test("reads out a clock, and refuses a Slider on one", async () => {
    const { s } = await session();
    const r = await s.submit({
      params: { t: { value: 0, clock: true } },
      script: [
        { say: "The moon keeps going round." },
        {
          add: {
            id: "moon",
            use: "Dot",
            props: { at: { $: "[2 * cos(2 * t), 2 * sin(2 * t)]" } },
          },
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.match(await s.snapshot(), /params: t=0 \(clock\)/);
    const png = await s.frame({ width: 320 });
    assert.deepEqual([...png.subarray(1, 4)], [...Buffer.from("PNG")]);
    const errors = errorsOf(
      await s.submit({
        script: [{ add: { id: "s", use: "Slider", props: { param: "t" } } }],
      }),
    );
    assert.match(
      errors.join("\n"),
      /after step 1 \(add "s"\): node "s": prop "param": param "t" is a clock: it counts playback seconds by itself, so a Slider cannot set it/,
    );
  });

  void test("draws a frame with a translucent mark far off the canvas", async () => {
    // resvg panics on a translucent shape that misses its canvas, and the
    // panic takes the whole process down, so such marks are left out.
    const { s } = await session();
    const r = await s.submit({
      script: [
        { say: "Something far below, half faded." },
        {
          add: {
            id: "far",
            use: "Dot",
            props: { at: [0, -60], r: 0.3 },
            opacity: 0.5,
          },
        },
        { add: { id: "near", use: "Dot", props: { r: 0.3 } } },
      ],
    });
    assert.equal(r.ok, true);
    const png = await s.frame();
    assert.ok(png.length > 0);
  });

  void test("rejects a component whose loop never ends, and names it", async () => {
    const { s } = await session();
    const t0 = performance.now();
    const errors = errorsOf(
      await s.submit({
        library: {
          Forever: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => { let r = 0; while (true) { r += 1; } return circle(r); } });`,
        },
        script: [{ add: { id: "f", use: "Forever" } }],
      }),
    );
    assert.match(
      errors.join("\n"),
      /node "f": Forever threw while rendering: ran more than 5,000,000 loop iterations/,
    );
    assert.ok(performance.now() - t0 < 5000, "the verdict comes quickly");
  });

  void test("lets a heavy but finite loop through", async () => {
    const { s } = await session();
    const r = await s.submit({
      library: {
        Busy: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => { let r = 0; for (let i = 0; i < 200000; i++) r += i % 3; return circle(1 + r * 0); } });`,
      },
      script: [{ add: { id: "b", use: "Busy" } }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
  });

  void test("commits what it checked: a component with top-level constants loads twice", async () => {
    const { s } = await session();
    const beat = {
      library: {
        Consts: `import { component, z, circle } from "vizmode";
const X0 = 0.5;
let scale = 2;
export default component({ props: z.object({}), render: () => circle(X0 * scale) });`,
      },
      script: [{ add: { id: "c", use: "Consts" } }],
    };
    const checked = await s.check(beat);
    assert.equal(checked.ok, true, checked.ok ? "" : checked.errors.join("\n"));
    const committed = await s.submit(beat);
    assert.deepEqual(committed.ok ? [] : committed.errors, []);
  });

  void test("names the story, keeps the name, and shows it in the readout", async () => {
    const { s } = await session();
    const first = await s.submit({
      story: {
        title: "How a cell works",
        description: "A tour of the organelles.",
      },
      script: [{ say: "A cell." }, { add: { id: "d", use: "Dot" } }],
    });
    assert.equal(first.ok, true, first.ok ? "" : first.errors.join("\n"));
    assert.equal(s.record.title, "How a cell works");
    assert.equal(s.record.description, "A tour of the organelles.");
    // The story names the session; the stored beat is only the beat.
    assert.equal("story" in s.record.beats[0]!.beat, false);
    await s.submit({ script: [{ say: "More." }] });
    assert.equal(s.record.title, "How a cell works");
    assert.match(
      await s.snapshot(),
      /^session: .*\nstory: "How a cell works" · A tour of the organelles\./,
    );
    const renamed = await s.submit({
      story: { title: "Inside a cell" },
      script: [{ say: "Renamed." }],
    });
    assert.equal(renamed.ok, true);
    assert.equal(s.record.title, "Inside a cell");
    assert.equal(s.record.description, "A tour of the organelles.");
    const bad = await s.submit({
      story: { name: "x" },
      script: [{ say: "x" }],
    });
    assert.equal(bad.ok, false);
    assert.match(bad.ok ? "" : bad.errors.join("\n"), /story: \{"title"\?/);
  });
});
