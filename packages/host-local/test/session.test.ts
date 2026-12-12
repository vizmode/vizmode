import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Draft, Speech, TTSProvider } from "@vizmode/core";
import {
  Session,
  SpeechError,
  SpeechQueue,
  playedBeats,
  queuedSpeech,
  sharedTransport,
  sidesThatJump,
} from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-test-");
let counter = 0;

/**
 * A session on the local host, its components in the engine's process,
 * or with `inProcess`, in this one, for a test that reads the player.
 */
async function session(
  tts: TTSProvider | null = null,
  o: { inProcess?: true } = {},
) {
  const channel = new NullChannel();
  const id = `s${++counter}`;
  const s = await Session.open(
    id,
    localHost({ session: id, shaper, channel, tts, root, ...o }),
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

  void test("a changed component reaches the earlier beats that draw the same with it, and notes those that would not", async () => {
    const { s } = await session(null, { inProcess: true });
    const staged = (rule: string) => `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ s: z.number() }),
  render: (p) => circle(${rule}, { key: "c", fill: "teal" }),
});`;
    await s.submit({
      library: { Staged: staged("p.s > 2 ? 2 : 0.5") },
      params: { s: { value: 0, min: 0, max: 3 } },
      script: [
        { add: { id: "a", use: "Staged", props: { s: { $: "s" } } } },
        { say: "It grows." },
        { animate: "s", to: 1, over: "line" },
      ],
    });
    await s.submit({ script: [{ say: "And rests." }] });
    // How a stage past 2 draws, which neither beat reaches: no note, and
    // b1 and b2 take the new Staged, their ids and keys as they were.
    const keys = () =>
      s.record.beats.map((_, i) => {
        const f = s.player().end(i);
        return [...f.nodes.keys(), ...f.marks.map((m) => m.key)].join(" ");
      });
    const before = keys();
    const unseen = await s.submit({
      library: { Staged: staged("p.s > 2 ? 3 : 0.5") },
      script: [{ say: "Nothing to see." }],
    });
    assert.ok(unseen.ok);
    assert.deepEqual(unseen.warnings, []);
    assert.equal(unseen.notes, undefined);
    const [b1, b2, b3] = s.record.beats;
    assert.equal(b1!.library, b3!.library);
    assert.equal(b2!.library, b3!.library);
    assert.deepEqual(keys().slice(0, 2), before);
    assert.doesNotMatch(unseen.snapshot, /\nversions:/);
    // A stage b1 passes through while it animates, and b2 never shows:
    // b1 would look different, so none of them moves, and a note says
    // so; nothing on screen switches.
    const passing = await s.submit({
      library: { Staged: staged("p.s > 0.4 && p.s < 0.6 ? 1 : 0.5") },
      script: [{ say: "A swell on the way." }],
    });
    assert.ok(passing.ok);
    assert.deepEqual(passing.warnings, []);
    assert.deepEqual(passing.notes, [
      `Staged changes in b4, and b1 would look different with the new one, so it keeps the Staged it was committed with. To bring every beat from Staged's first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`,
    ]);
    assert.equal(s.record.beats[0]!.library, b3!.library);
  });

  void test("an animate to a named point stops the rider nearest it, stored as the number", async () => {
    const { s } = await session();
    const beat = (to: string) => ({
      params: { s: { value: 0, min: 0, max: 1 } },
      script: [
        {
          add: [
            { id: "track", use: "Line", props: { from: [-3, 0], to: [3, 0] } },
            { id: "stop", use: "Dot", props: { at: [1.5, 0.4] } },
            { id: "cart", use: "Dot", place: { along: "track", param: "s" } },
          ],
        },
        { say: "The cart rolls to the stop." },
        { animate: "s", to, over: "line" },
      ],
    });
    const missing = await s.draft({ ...beat("@depot"), draft: true });
    assert.deepEqual(missing.ok ? [] : missing.errors, [
      'step 3 (animate "s"): "to": "@depot" names no point of the drawing; name an anchor, a part or a keyed element, such as "owl.prov"',
    ]);
    const r = await s.submit(beat("@stop"));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    const step = s.record.beats[0]!.beat.script[2] as { to: unknown };
    assert.equal(step.to, 0.75);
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

  void test("a changed component leaves earlier beats as committed, and says so", async () => {
    const { s } = await session(null, { inProcess: true });
    await s.submit({
      library: { Disc: COMPONENT },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    await s.submit({ script: [{ say: "Still a disc." }] });
    const bigger = COMPONENT.replace("circle(p.r", "circle(2 * p.r");
    const r = await s.submit({
      library: { Disc: bigger },
      script: [{ say: "A bigger disc." }],
    });
    assert.ok(r.ok);
    assert.deepEqual(r.warnings, []);
    assert.equal(
      r.notes?.[0],
      `Disc changes in b3, and b1–b2 would look different with the new one, so they keep the Disc they were committed with, and "a", on screen as b3 begins, switches to the new Disc at its start, with no transition. To bring every beat from Disc's first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`,
    );
    // They do: b1's end draws the disc at its old size, b3's at the new.
    const width = async (beat: string) => {
      const f = s.player().end(Number(beat.slice(1)) - 1);
      return f.nodes.get("a")!.box.x1 - f.nodes.get("a")!.box.x0;
    };
    assert.equal(await width("b1"), 1);
    assert.equal(await width("b2"), 1);
    assert.equal(await width("b3"), 2);
    // Played straight through, b3 opens on the new drawing.
    const open = s.player().frame(2, 0, "sequence").nodes.get("a")!.box;
    assert.equal(open.x1 - open.x0, 2);
    // A beat that only adds a component says nothing.
    const quiet = await s.submit({
      library: { Ring: COMPONENT },
      script: [{ add: { id: "ring", use: "Ring", props: { r: 0.2 } } }],
    });
    assert.ok(quiet.ok);
    assert.equal(quiet.notes, undefined);
  });

  void test("a component reworked beat after beat names each earlier beat once", async () => {
    const { s } = await session();
    const disc = (k: number) =>
      COMPONENT.replace("circle(p.r", `circle(${k} * p.r`);
    await s.submit({
      library: { Disc: disc(1) },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    // The disc leaves before the component changes: b1 shows it, and
    // b2 as it goes.
    await s.submit({ script: [{ remove: "a" }] });
    const notes = async (k: number) => {
      const r = await s.submit({
        library: { Disc: disc(k) },
        script: [{ say: `Disc ${k}.` }],
      });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      assert.deepEqual(r.warnings, []);
      return r.notes ?? [];
    };
    const told = (beat: string) =>
      `Disc changes in ${beat}, and b1–b2 would look different with the new one, so they keep the Disc they were committed with. To bring every beat from Disc's first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`;
    assert.deepEqual(await notes(2), [told("b3")]);
    // b1 and b2 were out of step already, and were told so; the beats
    // since, which draw no disc, take each new Disc without a word.
    assert.deepEqual(await notes(3), []);
    assert.deepEqual(await notes(4), []);
    const [, , b3, b4, b5] = s.record.beats;
    assert.equal(b3!.library, b5!.library);
    assert.equal(b4!.library, b5!.library);
    // Brought onto the latest Disc, b1 and b2 after it are in step, and
    // are told again when the Disc changes.
    const replaced = await s.submit({
      replace: "b1",
      library: { Disc: disc(4) },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    assert.ok(replaced.ok);
    assert.deepEqual(await notes(5), [told("b6")]);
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
    // hold the whole swing and never move, as a 3D component's do not.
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
  bounds: () => [-0.5, -4, 0.5, 0.5],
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
    const r = await s.draft({ ...beat(180), draft: true });
    assert.equal(r.ok, true);
    // Named with the value it happens at: the corner reaches lowest
    // halfway, at 90.
    assert.deepEqual(r.warnings, [
      'while a animates to 180 (step 3), at a = 90: node "s": sits 0.5 from the bottom of the view, where the captions cover it; leave at least 1.1',
    ]);
    // Seen at the end too, it is reported once, from where it is worst,
    // and without "while" when the end is as bad as the way there.
    const end = await s.draft({ ...beat(90), draft: true });
    assert.deepEqual(end.warnings, [
      'node "s": sits 0.5 from the bottom of the view, where the captions cover it; leave at least 1.1',
    ]);
    // Steps that run together are sampled together, as the viewer
    // shows them.
    const both = await s.draft({
      ...beat(180, [{ animate: "b", to: 1 }]),
      draft: true,
    });
    assert.deepEqual(both.warnings, [
      'while a animates to 180 and b to 1 (steps 3, 4), at a = 90, b = 0.5: node "s": sits 0.5 from the bottom of the view, where the captions cover it; leave at least 1.1',
    ]);
  });

  void test("speaks each line with its neighbors as context and tells viewers", async () => {
    const calls: { text: string; previous?: string; next?: string }[] = [];
    const fake: TTSProvider = {
      speak: (text, context): Promise<Speech> => {
        const { voice: _, ...around } = context;
        calls.push({ text, ...around });
        const chars = Array.from(text);
        return Promise.resolve({
          audio: new Uint8Array([1, 2, 3]),
          type: "audio/mpeg",
          alignment: {
            chars,
            starts: chars.map((_, i) => i / 10),
            ends: chars.map((_, i) => (i + 1) / 10),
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

  void test("a line the service refuses as one too many is spoken late, not dropped", async () => {
    // The service allows two requests open at once and refuses the rest
    // with 429, as ElevenLabs does past its limit; this process's queue
    // lets three through, so it is refused and has to retry.
    let open = 0;
    let refused = 0;
    const strict: TTSProvider = {
      async speak(text): Promise<Speech> {
        if (open >= 2) {
          refused++;
          throw new SpeechError(
            "ElevenLabs answered 429: concurrent_limit_exceeded",
            429,
          );
        }
        open++;
        await new Promise((r) => setTimeout(r, 10));
        open--;
        return {
          audio: new Uint8Array([1]),
          type: "audio/mpeg",
          alignment: { chars: Array.from(text), starts: [], ends: [] },
        };
      },
    };
    const tts = queuedSpeech(strict, new SpeechQueue(3), {
      delay: 5,
      random: () => 0.5,
    });
    const { s } = await session(tts);
    const r = await s.submit({
      script: ["One.", "Two.", "Three.", "Four.", "Five."].map((say) => ({
        say,
      })),
    });
    await s.speech(r.ok ? r.beat : "");
    assert.ok(refused > 0, "the service refused some");
    assert.ok(s.record.beats[0]!.lines.every((l) => l.audio !== undefined));
    const log = await s.host.store.readEvents();
    assert.deepEqual(
      log.filter((e) => e.kind === "error"),
      [],
    );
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

  void test("reads out a param that drains, and the clicks and presses on it", async () => {
    const { s } = await session();
    const r = await s.submit({
      params: {
        a: { value: 1, min: 0, max: 1, relax: { to: 0, rate: 0.2 } },
        swing: { value: 99, clock: true },
      },
      script: [
        { say: "Admiration leaks away, until praise tops it up." },
        {
          add: [
            {
              id: "praise",
              use: "Box",
              props: { label: "praise" },
              click: { param: "a", add: 0.3 },
            },
            {
              id: "go",
              use: "Button",
              props: { param: "swing", label: "Swing!" },
              place: { at: "top", margin: 1 },
            },
          ],
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    const read = await s.snapshot();
    assert.match(read, /params: a=1 \(0\.\.1, relaxes to 0 at 0\.2\/s\)/);
    assert.match(read, /\n {2}praise +Box label:"praise" · click a \+0\.3/);
    // The Button's label sits within its face, as the lint sees it.
    assert.doesNotMatch(read, /issues:/);
    const at = () => new Date().toISOString();
    for (const value of [0.5, 0.8, 0.9]) {
      await s.receive({
        kind: "click",
        beat: "b1",
        node: "praise",
        param: "a",
        value,
        at: at(),
      });
    }
    await s.receive({
      kind: "click",
      beat: "b1",
      node: "go",
      param: "swing",
      at: at(),
    });
    assert.match(
      await s.snapshot(),
      /the viewer, since you last looked:\n {2}clicked praise 3 times, leaving a at 0\.9 \(on b1\)\n {2}pressed go, restarting swing \(on b1\)$/,
    );
  });

  void test("reads out a param that integrates a rate, and a Toggle that throws a number (#197)", async () => {
    const { s } = await session();
    const r = await s.submit({
      params: {
        closed: { value: 0, min: 0, max: 1, label: "switch" },
        pos: { integrate: "2 * closed" },
      },
      script: [
        { say: "Close the switch, and the electrons run." },
        {
          add: [
            {
              id: "e",
              use: "Dot",
              props: { at: { $: "[2 * cos(pos), 2 * sin(pos)]" } },
            },
            {
              id: "sw",
              use: "Toggle",
              props: { param: "closed", glide: 0.6 },
              place: { at: "bottom", margin: 1.5 },
            },
          ],
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    const read = await s.snapshot();
    assert.doesNotMatch(read, /issues:/);
    assert.match(
      read,
      /params: closed=0 \(0\.\.1, "switch"\) · pos=0 \(integrates 2 \* closed\)/,
    );
    const refused = await s.submit({
      script: [{ say: "Faster." }, { animate: "pos", to: 3 }],
    });
    assert.match(
      refused.ok ? "" : refused.errors.join("\n"),
      /param "pos" integrates "2 \* closed" over playback by itself, so animate cannot set it\. To change how fast it moves, give animate "closed", the param its rate reads/,
    );
  });

  void test("tells Claude what the user played, a tune on a node as one line", async () => {
    const { s } = await session();
    const r = await s.submit({
      script: [
        { say: "Play it yourself." },
        {
          add: {
            id: "kb",
            use: "Keyboard",
            props: { from: "C4", to: "B4" },
            click: { play: true },
          },
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.match(await s.snapshot(), /\n {2}kb +Keyboard .*· click plays/);
    const at = () => new Date().toISOString();
    const notes = ["C4", "E4", "G4", "C4", "E4", "G4", "C4", "E4", "G4"];
    for (const n of [...notes, ...notes]) {
      await s.receive({
        kind: "click",
        beat: "b1",
        node: "kb",
        notes: n,
        at: at(),
      });
    }
    await s.receive({
      kind: "click",
      beat: "b1",
      node: "kb",
      notes: "B4",
      at: at(),
    });
    assert.match(
      await s.snapshot(),
      /the viewer, since you last looked:\n {2}played C4 E4 G4 C4 E4 G4 C4 E4 G4 C4 E4 G4 … \(19 in all\) on kb \(on b1\)$/,
    );
  });

  void test("tells Claude when a turn played without sound, and why", async () => {
    const { s } = await session();
    await s.submit({
      script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
    });
    const at = () => new Date().toISOString();
    // A play that sounded, and one with nothing to say about sound, are
    // the ordinary case and go unmentioned.
    await s.receive({ kind: "play", beat: "b1", sound: "on", at: at() });
    await s.receive({ kind: "play", beat: "b1", at: at() });
    await s.receive({
      kind: "play",
      beat: "b1",
      sound: "off",
      message: "the browser's audio is suspended, waiting for a click",
      at: at(),
    });
    assert.match(
      await s.snapshot(),
      /the viewer, since you last looked:\n {2}b1 played without sound: the browser's audio is suspended, waiting for a click$/,
    );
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
    const still = await s.frame({ beat: "b1", step: 1, width: 320 });
    assert.deepEqual([...still.png.subarray(1, 4)], [...Buffer.from("PNG")]);
    await assert.rejects(
      () => s.frame({ beat: "b9" }),
      /there is no beat "b9"/,
    );
  });

  void test("draws a beat at a word, and films it over time", async () => {
    const { s } = await session(null, { inProcess: true });
    await s.submit({
      params: { x: { value: 0, min: -4, max: 4 } },
      script: [
        { say: "A dot rolls along." },
        { add: { id: "dot", use: "Dot", props: { at: { $: "[x, 0]" } } } },
        { say: "It rolls on, slowly, to the right." },
        { animate: "x", to: 3, at: "rolls", over: "right" },
      ],
    });
    const at = async (word: string) =>
      (await s.frame({ at: word, width: 320 })).png;
    const end = async (params?: Record<string, number>) =>
      (
        await s.frame({
          width: 320,
          ...(params === undefined ? {} : { params }),
        })
      ).png;
    const same = (a: Uint8Array, b: Uint8Array) =>
      Buffer.from(a).equals(Buffer.from(b));
    // A bare word is found through the whole beat, so "rolls#2" and
    // "l2:rolls" are the same moment, as the animation begins.
    assert.ok(same(await at("rolls#2"), await at("l2:rolls")));
    assert.ok(!same(await at("l2:rolls"), await at("slowly")));
    assert.ok(same(await at("end"), await end()));
    assert.ok(!same(await end(), await end({ x: -2 })));
    // Each still says which moment it is, counting says as steps.
    const label = async (o: Parameters<typeof s.frame>[0]) =>
      (await s.frame({ width: 160, ...o })).label;
    assert.equal(
      await label({ step: 4 }),
      'b1 after step 4 of 4 (animate "x")',
    );
    assert.equal(
      await label({ step: 3, params: { x: 1 } }),
      'b1 after step 3 of 4 (say "It rolls on, slowly, to the right."), with x = 1',
    );
    assert.equal(await label({}), "b1 at its end, after all 4 steps");
    assert.match(
      await label({ at: "l2:rolls" }),
      /^b1 at "l2:rolls" \((\d+\.\d\d) s of (\d+\.\d\d) s, timed by an estimate until its narration has audio\)$/,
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
    // The first beat opens on an empty frame, so its film starts a third
    // of the way into the dot's entrance, where it shows.
    const entrance = s
      .player()
      .schedule(0)
      .changes.find((c) => c.cue.nodes.includes("dot"))!;
    const opens = entrance.start + (entrance.end - entrance.start) / 3;
    assert.ok(opens > 0);
    assert.equal(film.opens?.toFixed(6), opens.toFixed(6));
    assert.deepEqual(
      film.times.map((t) => t.toFixed(3)),
      [0, 0.25, 0.5, 0.75, 1].map((k) =>
        (opens + k * (duration - opens)).toFixed(3),
      ),
    );
    // "from": "start" films from 0 all the same.
    const whole = await s.film({ frames: 2, from: "start" });
    assert.deepEqual(whole.times, [0, duration]);
    assert.equal(whole.opens, undefined);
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

  void test("reads out a derived param and computed placement, and refuses to set it", async () => {
    const { s } = await session();
    const r = await s.submit({
      params: {
        day: { value: 2, min: 0, max: 10 },
        temp: { value: 60, min: 40, max: 90 },
        g: { $: "max(0, day * (temp - 50))" },
      },
      script: [
        { say: "Growth follows warmth and time." },
        {
          add: {
            id: "sprout",
            use: "Dot",
            props: { r: 0.2 },
            opacity: { $: "g > 0 ? 1 : 0.3" },
            place: { origin: { $: "[g / 10, 0]" } },
          },
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    const read = await s.snapshot();
    assert.match(read, /g=20 \(derived: max\(0, day \* \(temp - 50\)\)\)/);
    assert.match(
      read,
      /sprout\s+Dot r:0.2 · origin at =\[g \/ 10, 0\] · opacity =g > 0 \? 1 : 0.3 · box /,
    );
    await assert.rejects(
      () => s.frame({ params: { g: 5 } }),
      /params: param "g" is derived, \{"\$": "max\(0, day \* \(temp - 50\)\)"\}: it follows the params it reads, so a frame cannot set it/,
    );
    const { png } = await s.frame({ params: { temp: 45 }, width: 320 });
    assert.deepEqual([...png.subarray(1, 4)], [...Buffer.from("PNG")]);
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
    const { png } = await s.frame({ width: 320 });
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

  void test("a frame of a committed beat takes a sweep, as a draft does", async () => {
    const { s } = await session();
    const r = await s.submit({
      params: { k: { value: 3, min: 0, max: 12 }, on: { value: true } },
      script: [
        { say: "The dot moves as k grows." },
        {
          add: {
            id: "d",
            use: "Dot",
            props: { at: { $: "[k / 4, 0]" }, label: { $: "str(k)" } },
          },
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    const sheet = await s.frame({
      at: "grows",
      sweep: { k: [3, 7, 12], on: [true, false] },
    });
    assert.deepEqual([...sheet.png.subarray(1, 4)], [...Buffer.from("PNG")]);
    assert.match(
      sheet.label,
      /^b1 at "grows" \(.*\), at each of k = 3, on = true; k = 3, on = false; k = 7, on = true; .*k = 12, on = false$/,
    );
    await assert.rejects(
      () => s.frame({ sweep: { k: [3, 40] } }),
      /sweep\.k: 40 is not numbers from 0 to 12, the range of "k"/,
    );
  });

  void test("a frame or film given a clock's reading draws at that reading", async () => {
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
    const at = async (t: number) =>
      (await s.frame({ width: 160, params: { t } })).png;
    assert.deepEqual(await at(0.5), await at(0.5));
    assert.notDeepEqual(await at(0.5), await at(1.2));
    // Its reading wins over where the clock would be at that moment.
    const still = await s.frame({
      width: 160,
      at: "round",
      params: { t: 0.5 },
    });
    assert.deepEqual(still.png, await at(0.5));
    const film = await s.film({ frames: 2, width: 320, params: { t: 0.5 } });
    assert.equal(film.times.length, 2);
    await assert.rejects(
      () => s.frame({ params: { t: "soon" } }),
      /"t" is a number param, so "soon" cannot set it/,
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
    const { png } = await s.frame();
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

  void test("rejects a component that recurses or calls back for ever without a loop, and names it", async () => {
    for (const [name, body] of [
      [
        "Doubling",
        "function f(n) { return n <= 0 ? 1 : f(n - 1) + f(n - 1); } return circle(f(60));",
      ],
      [
        "Mapping",
        "const a = Array.from({ length: 2000 }, (_, i) => i); return circle(a.map(() => a.map(() => a.map(() => 1).length).length).length);",
      ],
    ] as const) {
      const { s } = await session();
      const t0 = performance.now();
      const errors = errorsOf(
        await s.submit({
          library: {
            [name]: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => { ${body} } });`,
          },
          script: [{ add: { id: "f", use: name } }],
        }),
      );
      assert.match(
        errors.join("\n"),
        new RegExp(
          `node "f": ${name} threw while rendering: ran more than 5,000,000 loop iterations and calls`,
        ),
      );
      assert.ok(
        performance.now() - t0 < 10000,
        `${name}: the verdict comes quickly`,
      );
    }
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
    const checked = await s.draft({ ...beat, draft: true });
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
      await s.snapshot({ full: true }),
      /^session: .*\nstory: "How a cell works" · A tour of the organelles\./,
    );
    // A readout after the story's first names it without the
    // description the model wrote (#157).
    assert.match(
      await s.snapshot(),
      /^session: .*\nstory: "How a cell works"\n/,
    );
    const renamed = await s.submit({
      story: { title: "Inside a cell" },
      script: [{ say: "Renamed." }],
    });
    assert.equal(renamed.ok, true);
    // The beat's own readout already shows the new name, not the old.
    assert.match(
      renamed.ok ? renamed.snapshot : "",
      /\nstory: "Inside a cell"\n/,
    );
    assert.equal(s.record.title, "Inside a cell");
    assert.equal(s.record.description, "A tour of the organelles.");
    const bad = await s.submit({
      story: { name: "x" },
      script: [{ say: "x" }],
    });
    assert.equal(bad.ok, false);
    assert.match(bad.ok ? "" : bad.errors.join("\n"), /story: \{"title"\?/);
  });

  void test("a story's poster is a moment it names, and falls back when edits take it away", async () => {
    const { s } = await session();
    await s.submit({
      story: { title: "A dot" },
      script: [{ say: "A dot appears." }, { add: { id: "d", use: "Dot" } }],
    });
    // Until a beat chooses one, the poster is the latest beat's end.
    assert.deepEqual(s.poster(), { beat: "b1", at: "end", chosen: false });
    assert.match(
      await s.snapshot({ full: true }),
      /\nposter: b1's end, the latest beat's; choose one/,
    );
    assert.match(
      await s.snapshot(),
      /\nposter: b1's end, the latest beat's, until one is chosen\n/,
    );

    // A poster without a beat is the beat that names it.
    const named = await s.submit({
      story: { poster: { at: "glows" } },
      script: [
        { say: "Now it glows, and grows." },
        { set: "d", props: { r: 0.6 }, at: "glows" },
      ],
    });
    assert.equal(named.ok, true, named.ok ? "" : named.errors.join("\n"));
    assert.deepEqual(s.record.poster, { beat: "b2", at: "glows" });
    assert.deepEqual(s.poster(), { beat: "b2", at: "glows", chosen: true });
    assert.match(await s.snapshot(), /\nposter: b2 at "glows"\n/);
    const still = await s.posterFrame(320);
    assert.match(still.label, /b2 at "glows"/);

    // A beat or word that isn't there is refused before anything commits.
    for (const [poster, error] of [
      [
        { beat: "b9" },
        /story\.poster\.beat: there is no beat "b9"; name a committed beat \(b1, b2\)/,
      ],
      [
        { beat: "b1", at: "glows" },
        /story\.poster\.at: "glows" is not a word of the beat's narration/,
      ],
    ] as const) {
      const r = await s.draft({
        draft: true,
        story: { poster },
        script: [{ say: "More." }],
      });
      assert.equal(r.ok, false);
      assert.match(r.ok ? "" : r.errors.join("\n"), error);
    }
    assert.deepEqual(s.record.poster, { beat: "b2", at: "glows" });

    // A replacement that no longer says the word keeps the beat, at its end.
    await s.submit({ replace: "b2", script: [{ say: "Now it grows." }] });
    assert.deepEqual(s.poster(), { beat: "b2", at: "end", chosen: true });
    // A poster whose beat is taken back is the latest beat's end again.
    await s.remove("b2");
    assert.deepEqual(s.poster(), { beat: "b1", at: "end", chosen: false });
  });
});

/** A dot, then a beat that colors it, then a beat that sets a label beside it. */
async function threeBeats(tts: TTSProvider | null = null) {
  const made = await session(tts);
  const { s } = made;
  for (const beat of [
    {
      script: [
        { say: "One dot." },
        { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
      ],
    },
    {
      script: [{ say: "It turns red." }, { set: "a", props: { color: "red" } }],
    },
    {
      script: [
        { say: "And it gets a name." },
        {
          add: {
            id: "name",
            use: "Text",
            props: { text: "a" },
            place: { beside: "a" },
          },
        },
      ],
    },
  ]) {
    const r = await s.submit(beat);
    assert.deepEqual(r.ok ? [] : r.errors, []);
  }
  return made;
}

/** A speech service that records what it is asked to say. */
function recordingTts() {
  const calls: { text: string; previous?: string; next?: string }[] = [];
  const tts: TTSProvider = {
    speak: (text, context): Promise<Speech> => {
      const { voice: _, ...around } = context;
      calls.push({ text, ...around });
      const n = text.length;
      return Promise.resolve({
        audio: new TextEncoder().encode(text),
        type: "audio/mpeg",
        alignment: {
          chars: Array.from({ length: n }, (_, i) => text.charAt(i)),
          starts: Array.from({ length: n }, (_, i) => i / 10),
          ends: Array.from({ length: n }, (_, i) => (i + 1) / 10),
        },
      });
    },
  };
  return { tts, calls };
}

void suite("Editing committed beats", () => {
  void test("replaces a beat in place, keeping its id, and checks the beats after it again", async () => {
    const { s, channel } = await threeBeats();
    const was = s.record.beats[0]!;
    const sent = channel.sent.length;
    const r = await s.submit({
      replace: "b1",
      script: [
        { say: "One dot, up and to the left." },
        { add: { id: "a", use: "Dot", props: { at: [-3, 2] } } },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.ok(r.ok);
    assert.equal(r.beat, "b1");
    assert.deepEqual(r.replaced, {
      later: ["b2", "b3"],
      carried: false,
      beats: ["b1", "b2", "b3"],
    });
    assert.deepEqual(
      s.record.beats.map((b) => b.id),
      ["b1", "b2", "b3"],
    );
    const now = s.record.beats[0]!;
    assert.notEqual(now.committed, was.committed);
    assert.equal(now.lines[0]!.text, "One dot, up and to the left.");
    assert.deepEqual(s.record.edits, [
      { beat: "b1", kind: "replace", at: now.committed },
    ]);
    // The later beats build on the new one: the name still sits beside
    // the dot, wherever it went.
    assert.match(r.snapshot, /a +Dot at:\[-3,2\] color:"red"/);
    assert.match(r.snapshot, /name +Text .* right of a/);
    // Viewers get the new version in place; nothing about b2 or b3
    // changed but where they start.
    const message = channel.sent[sent];
    assert.equal(message?.type, "replace");
    assert.deepEqual(
      message?.type === "replace" ? message.entries.map((e) => e.id) : [],
      ["b1"],
    );
    // It is stored.
    const reopened = await Session.open(s.record.id, s.host);
    assert.equal(
      reopened.record.beats[0]!.lines[0]!.text,
      "One dot, up and to the left.",
    );
  });

  void test("rejects an edit a later beat cannot follow, names that beat, and changes nothing", async () => {
    const { s, channel } = await threeBeats();
    const before = JSON.stringify(s.record);
    const sent = channel.sent.length;
    const beat = {
      replace: "b1",
      script: [
        { say: "A square instead." },
        { add: { id: "sq", use: "Box", props: { width: 1, height: 1 } } },
      ],
    };
    const errors = errorsOf(await s.submit(beat));
    assert.match(
      errors[0]!,
      /^b2, as committed: step 2 \(set "a"\): there is no node "a"/,
    );
    assert.ok(
      errors.some((e) => /^b3, as committed: .*"a"/.test(e)),
      errors.join("\n"),
    );
    assert.match(
      errors.at(-1)!,
      /^the beats after b1 stay as they were committed and must still work after it\. Keep in b1 what they use .* remove them from the latest back with scene_remove_beat, replace b1, and commit them again$/,
    );
    // A draft says the same, and commits nothing.
    const checked = await s.draft({ ...beat, draft: true });
    assert.deepEqual(checked.ok ? [] : checked.errors, errors);
    assert.equal(JSON.stringify(s.record), before);
    assert.equal(channel.sent.length, sent);
    const stored = await Session.open(s.record.id, s.host);
    assert.equal(JSON.stringify(stored.record), before);

    assert.deepEqual(errorsOf(await s.submit({ replace: "b9", script: [] })), [
      'replace: there is no beat "b9"; the beats are b1 to b3',
    ]);
    assert.match(
      errorsOf(await s.submit({ replace: 6, script: [] }))[0]!,
      /^replace: give the id of a committed beat, such as "b6"/,
    );
  });

  void test("drafts a replacement in place, with a picture of where it would end", async () => {
    const { s } = await threeBeats();
    const r = await s.draft({
      draft: true,
      replace: "b2",
      script: [
        { say: "It turns teal." },
        { set: "a", props: { color: "teal" } },
      ],
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.ok ? [...r.png.subarray(1, 4)] : [], [
      ...Buffer.from("PNG"),
    ]);
    assert.equal(s.record.beats[1]!.lines[0]!.text, "It turns red.");
  });

  void test("patches a beat with edits to its JSON, as if the whole beat had been sent", async () => {
    const { s, channel } = await threeBeats();
    const sent = channel.sent.length;
    const patch = {
      replace: "b1",
      // Written with spacing the stored JSON does not have.
      edits: [{ old: '"at": [0, 0]', new: '"at": [-3, 2]' }],
    };
    // A draft tries it and commits nothing.
    const checked = await s.draft({ ...patch, draft: true });
    assert.equal(checked.ok, true, checked.ok ? "" : checked.errors.join("\n"));
    assert.deepEqual(s.record.beats[0]!.beat.script[1], {
      add: { id: "a", use: "Dot", props: { at: [0, 0] } },
    });
    const r = await s.submit(patch);
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.ok(r.ok);
    assert.equal(r.beat, "b1");
    assert.deepEqual(r.replaced, {
      later: ["b2", "b3"],
      carried: false,
      beats: ["b1", "b2", "b3"],
    });
    // The same beat as one sent whole, its ids and lines as they were.
    const whole = await threeBeats();
    const sentWhole = await whole.s.submit({
      replace: "b1",
      script: [
        { say: "One dot." },
        { add: { id: "a", use: "Dot", props: { at: [-3, 2] } } },
      ],
    });
    assert.ok(sentWhole.ok);
    assert.deepEqual(s.record.beats[0]!.beat, whole.s.record.beats[0]!.beat);
    assert.deepEqual(
      s.record.beats[0]!.lines.map((l) => [l.id, l.text]),
      [["l1", "One dot."]],
    );
    assert.match(r.snapshot, /a +Dot at:\[-3,2\] color:"red"/);
    assert.equal(channel.sent[sent]?.type, "replace");
  });

  void test("refuses a patch whole, changing nothing, with errors that name the edit", async () => {
    const { s, channel } = await threeBeats();
    const before = JSON.stringify(s.record);
    const sent = channel.sent.length;
    // An old text that is not there quotes the nearest that is.
    assert.deepEqual(
      errorsOf(
        await s.submit({
          replace: "b2",
          edits: [{ old: '"color": "blue"', new: '"color": "teal"' }],
        }),
      ),
      [
        `edits[0]: "old" is not in b2's JSON. The nearest text there, in step 2 (props.color), is "\\"color\\":\\"red\\"". scene_get with "beat": "b2" shows it as committed`,
      ],
    );
    // A patch is checked as the whole beat is: one that renames a node
    // the later beats use fails on them.
    const renamed = errorsOf(
      await s.submit({
        replace: "b1",
        edits: [{ old: '"id":"a"', new: '"id":"z"' }],
      }),
    );
    assert.match(
      renamed[0]!,
      /^b2, as committed: step 2 \(set "a"\): there is no node "a"/,
    );
    const checked = await s.draft({
      draft: true,
      replace: "b1",
      edits: [{ old: '"id":"a"', new: '"id":"z"' }],
    });
    assert.deepEqual(checked.ok ? [] : checked.errors, renamed);
    // A beat left broken by its edits names the edit.
    assert.match(
      errorsOf(
        await s.submit({
          replace: "b1",
          edits: [{ old: '"use":"Dot"', new: '"use":"Dot",' }],
        }),
      )[0]!,
      /^edits\[0\]: after it, b1's JSON no longer parses near /,
    );
    assert.deepEqual(
      errorsOf(await s.submit({ edits: [{ old: "a", new: "b" }] })),
      [
        `edits: they change a committed beat, so give "replace" with them, such as "replace": "b2"; to add a beat after the latest, send its whole "script" instead`,
      ],
    );
    assert.deepEqual(
      errorsOf(
        await s.submit({ replace: "b9", edits: [{ old: "a", new: "b" }] }),
      ),
      ['replace: there is no beat "b9"; the beats are b1 to b3'],
    );
    assert.equal(JSON.stringify(s.record), before);
    assert.equal(channel.sent.length, sent);
  });

  void test("a patch keeps the beat's components, and library edits beside it change them", async () => {
    const { s } = await session();
    await s.submit({
      library: { Disc: COMPONENT },
      script: [
        { say: "A disc." },
        { add: { id: "d", use: "Disc", props: { r: 0.5 } } },
      ],
    });
    await s.submit({ script: [{ say: "It waits." }] });
    const version = s.record.beats[0]!.library;
    const kept = await s.submit({
      replace: "b1",
      edits: [{ old: '"r":0.5', new: '"r":0.8' }],
    });
    assert.deepEqual(kept.ok ? [] : kept.errors, []);
    assert.equal(s.record.beats[0]!.library, version, "the same components");
    const changed = await s.submit({
      replace: "b1",
      edits: [{ old: '"say":"A disc."', new: '"say":"A red disc."' }],
      library: { Disc: { edits: [{ old: '"teal"', new: '"red"' }] } },
    });
    assert.deepEqual(changed.ok ? [] : changed.errors, []);
    const now = s.record.beats[0]!;
    assert.match(s.record.libraries[now.library - 1]!.sources.Disc!, /"red"/);
    assert.equal(now.lines[0]!.text, "A red disc.");
    assert.deepEqual(now.beat.script[1], {
      add: { id: "d", use: "Disc", props: { r: 0.8 } },
    });
  });

  void test("keeps the narration of lines whose text did not change", async () => {
    const { tts, calls } = recordingTts();
    const { s, channel } = await session(tts);
    await s.submit({ script: [{ say: "One." }, { say: "Two." }] });
    await s.submit({ script: [{ say: "Three." }] });
    await s.speech("b1");
    await s.speech("b2");
    const audio = (beat: number) =>
      s.record.beats[beat]!.lines.map((l) => l.audio);
    const [one, two] = audio(0);
    const [three] = audio(1);
    calls.length = 0;
    const lines = channel.sent.filter((m) => m.type === "line").length;
    const r = await s.submit({
      replace: "b1",
      script: [{ say: "Zero." }, { say: "One." }, { say: "Two, again." }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    await s.speech("b1");
    // Only the new lines are spoken. The last speaks into b2's first,
    // which is now known.
    assert.deepEqual(
      calls.sort((x, y) => x.text.localeCompare(y.text)),
      [
        { text: "Two, again.", previous: "One.", next: "Three." },
        { text: "Zero.", next: "One." },
      ],
    );
    // "One." moved from l1 to l2 and keeps its audio, though its
    // neighbors changed; "Two." is gone, and b2 is spoken as it was.
    const [zero, oneAgain, twoAgain] = audio(0);
    assert.equal(oneAgain, one);
    assert.ok(zero !== undefined && twoAgain !== undefined);
    assert.ok(![one, two].includes(zero) && ![one, two].includes(twoAgain));
    assert.deepEqual(audio(1), [three]);
    assert.equal(
      channel.sent.filter((m) => m.type === "line").length - lines,
      2,
    );
  });

  void test("carries a replaced beat's component changes on into later beats, in new versions", async () => {
    const { s, channel } = await session();
    const disc = (fill: string) => COMPONENT.replace('"teal"', `"${fill}"`);
    const ring = `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => circle(0.4, { key: "r", stroke: "white" }) });`;
    for (const beat of [
      {
        library: { Disc: disc("teal") },
        script: [{ add: { id: "d1", use: "Disc", props: { r: 0.5 } } }],
      },
      {
        library: { Ring: ring },
        script: [{ add: { id: "r1", use: "Ring", place: { at: "left" } } }],
      },
      {
        script: [
          {
            add: {
              id: "d2",
              use: "Disc",
              props: { r: 0.2 },
              place: { at: "right" },
            },
          },
        ],
      },
    ]) {
      const r = await s.submit(beat);
      assert.deepEqual(r.ok ? [] : r.errors, []);
    }
    assert.deepEqual(
      s.record.beats.map((b) => b.library),
      [1, 2, 2],
    );
    const versions = JSON.stringify(s.record.libraries);

    // Fixing only the script keeps the beat's components and versions.
    const scriptOnly = await s.submit({
      replace: "b1",
      script: [
        { say: "A disc." },
        { add: { id: "d1", use: "Disc", props: { r: 0.6 } } },
      ],
    });
    assert.deepEqual(scriptOnly.ok ? scriptOnly.replaced : null, {
      later: ["b2", "b3"],
      carried: false,
      beats: ["b1", "b2", "b3"],
    });
    assert.deepEqual(s.record.beats[0]!.beat.library, { Disc: disc("teal") });
    assert.deepEqual(
      s.record.beats.map((b) => b.library),
      [1, 2, 2],
    );

    // Changing Disc in b1 holds from b1 on, as if committed that way:
    // b2's version is its Ring over the new Disc, and b3 shares it.
    const r = await s.submit({
      replace: "b1",
      library: { Disc: disc("orange") },
      script: [{ add: { id: "d1", use: "Disc", props: { r: 0.6 } } }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.deepEqual(r.ok ? r.replaced : null, {
      later: ["b2", "b3"],
      carried: true,
      beats: ["b1", "b2", "b3"],
    });
    assert.deepEqual(
      s.record.beats.map((b) => b.library),
      [3, 4, 4],
    );
    // Versions are appended, never altered.
    assert.equal(JSON.stringify(s.record.libraries.slice(0, 2)), versions);
    const v4 = s.record.libraries[3]!;
    assert.equal(v4.sources.Disc, disc("orange"));
    assert.equal(v4.sources.Ring, ring);
    const message = channel.sent.at(-1);
    assert.equal(message?.type, "replace");
    if (message?.type === "replace") {
      assert.deepEqual(
        message.entries.map((e) => `${e.id}@${e.library}`),
        ["b1@3", "b2@4", "b3@4"],
      );
      assert.deepEqual(
        message.libraries.map((v) => v.version),
        [3, 4],
      );
    }
    assert.match(
      await s.snapshot(),
      /library v4: Disc #[0-9a-f]{8} \(\d+ lines\), Ring #[0-9a-f]{8} \(\d+ lines\)/,
    );
  });

  void test("removes only the latest beat, and the next beat takes its id", async () => {
    const { s, channel } = await threeBeats();
    assert.deepEqual(await s.remove("b2"), {
      ok: false,
      errors: [
        'b2 is not the latest beat, and only the latest can be removed: b3 builds on it. To fix b2, replace it: scene_beat with "replace": "b2" and the whole beat, or "edits" to it. To take beats back, remove them one at a time from the latest, b3.',
      ],
    });
    const first = await s.remove("b1");
    assert.match(first.ok ? "" : first.errors[0]!, /: b2 to b3 build on it\./);
    const missing = await s.remove("b7");
    assert.deepEqual(missing.ok ? [] : missing.errors, [
      'there is no beat "b7"; the latest is b3, and only the latest can be removed',
    ]);
    const r = await s.remove("b3");
    assert.ok(r.ok);
    // Then the story's narration, which the removal changed.
    assert.deepEqual(channel.sent.filter((m) => m.type !== "voice").at(-1), {
      type: "remove",
      beat: "b3",
    });
    assert.deepEqual(
      s.record.beats.map((b) => b.id),
      ["b1", "b2"],
    );
    assert.doesNotMatch(r.snapshot, /name +Text/);
    const next = await s.submit({
      script: [{ add: { id: "b", use: "Dot", props: { at: [1, 0] } } }],
    });
    assert.equal(next.ok ? next.beat : null, "b3");
  });

  void test("a removed beat's components are left behind, and the next beat builds on the latest", async () => {
    const { s } = await session();
    await s.submit({
      library: { Disc: COMPONENT },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    await s.submit({
      library: { Disc: COMPONENT.replace('"teal"', '"red"') },
      script: [{ say: "Red now." }],
    });
    assert.equal(s.libraryVersion, 2);
    assert.ok((await s.remove("b2")).ok);
    assert.equal(s.libraryVersion, 1);
    const r = await s.submit({
      library: { Ring: COMPONENT },
      script: [{ add: { id: "r", use: "Ring", props: { r: 0.2 } } }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    // Version 2 stays, unused; the new one builds on version 1.
    assert.equal(s.record.beats[1]!.library, 3);
    assert.equal(
      s.record.libraries[2]!.sources.Disc,
      COMPONENT,
      "the removed beat's Disc is not in it",
    );
    const empty = await session();
    assert.deepEqual(await empty.s.remove("b1"), {
      ok: false,
      errors: ["nothing has been committed yet, so there is no beat to remove"],
    });
  });

  void test("keeps what the user did on a replaced beat, and says it came before the edit", async () => {
    const { s } = await session();
    await s.submit({
      params: { lr: { value: 0.1, min: 0, max: 2 } },
      script: [
        { say: "A rate." },
        { add: { id: "t", use: "Text", props: { text: { $: '"lr " + lr' } } } },
      ],
    });
    const at = () => new Date().toISOString();
    await s.receive({ kind: "play", beat: "b1", at: at() });
    await s.receive({
      kind: "param",
      beat: "b1",
      param: "lr",
      value: 0.4,
      at: at(),
    });
    await s.receive({ kind: "replay", beat: "b1", at: at() });
    await new Promise((r) => setTimeout(r, 5));
    const r = await s.submit({
      replace: "b1",
      params: { lr: { value: 0.2, min: 0, max: 2 } },
      script: [
        { say: "A rate, again." },
        { add: { id: "t", use: "Text", props: { text: { $: '"lr " + lr' } } } },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    await new Promise((r) => setTimeout(r, 5));
    await s.receive({
      kind: "param",
      beat: "b1",
      param: "lr",
      value: 0.9,
      at: at(),
    });
    const readout = r.ok ? r.snapshot : "";
    assert.match(
      readout,
      /the viewer, since you last looked:\n {2}set lr 0\.4 \(on b1, before b1 was replaced\)\n {2}replayed b1 \(before b1 was replaced\)$/,
    );
    assert.match(await s.snapshot(), /\n {2}set lr 0\.9 \(on b1\)$/);
    // A play of the old version is not a play of the new one, so a view
    // opened now plays it.
    const events = await s.host.store.readEvents();
    assert.equal(events.length, 4);
    assert.deepEqual(playedBeats(events, s.record.beats), []);
  });

  void test("keeps where the user is for the next view, and tells Claude nothing of it", async () => {
    const { s } = await session();
    await s.submit({ script: [{ say: "One." }] });
    await s.submit({ script: [{ say: "Two." }] });
    const word = (beat: string, intent: "play" | "pause", t = 0) =>
      s.receive({
        kind: "transport",
        beat,
        t,
        end: false,
        intent,
        view: "v1",
        at: new Date().toISOString(),
      });
    await word("b1", "play");
    await word("b2", "pause", 1.5);
    const events = await s.host.store.readEvents();
    assert.deepEqual(
      { ...sharedTransport(events, s.record.beats), at: "" },
      { beat: "b2", t: 1.5, end: false, intent: "pause", view: "v1", at: "" },
    );
    // It is the viewer's own bookkeeping, not something the user did.
    assert.doesNotMatch(await s.snapshot(), /since you last looked/);
    // A place in a turn taken back is no place to open at.
    assert.ok((await s.remove("b2")).ok);
    assert.equal(
      sharedTransport(await s.host.store.readEvents(), s.record.beats),
      undefined,
    );
  });
});

void suite("Editing components in place", () => {
  const recolor = (from: string, to: string) => ({
    Disc: {
      edits: [{ old: `fill: "${from}"`, new: `fill: "${to}"` }],
    },
  });

  void test("commits edits as the whole edited source, in a new version", async () => {
    const { s } = await session();
    await s.submit({
      library: { Disc: COMPONENT },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    const r = await s.submit({
      library: recolor("teal", "orange"),
      script: [{ say: "It turns orange." }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.equal(s.libraryVersion, 2);
    const stored = s.record.beats[1]!.beat.library!.Disc!;
    assert.equal(stored, COMPONENT.replace('fill: "teal"', 'fill: "orange"'));
    assert.equal(s.record.libraries[1]!.sources.Disc, stored);
  });

  void test("edits with a replaced beat go to the current source, and the change holds from that beat on", async () => {
    const { s } = await session();
    await s.submit({
      library: { Disc: COMPONENT },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    await s.submit({ library: recolor("teal", "orange"), script: [] });
    // b1 had a teal Disc; the current one, b2's, is orange, so an edit
    // written against b1's is refused, saying which source it went to.
    const missed = errorsOf(
      await s.submit({
        replace: "b1",
        library: recolor("teal", "red"),
        script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
      }),
    ).join("\n");
    assert.match(
      missed,
      /library\.Disc\.edits\[0\]: "old" is not in Disc's source\b.*Edits go to the committed source, as b2 has it, whichever beat they come with/,
    );
    const r = await s.submit({
      replace: "b1",
      library: recolor("orange", "red"),
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.match(s.record.beats[0]!.beat.library!.Disc!, /fill: "red"/);
    // b2's own older copy gave way: every beat from b1 on draws it.
    assert.equal(s.record.beats[1]!.beat.library, undefined);
    const latest = s.record.libraries[s.libraryVersion - 1]!;
    assert.match(latest.sources.Disc!, /fill: "red"/);
    assert.match(
      r.ok ? (r.notes ?? []).join("\n") : "",
      /Disc: b2 had a copy of Disc of its own, older than this one; from b1 on every beat draws this Disc, and it was checked again with it/,
    );
  });

  void test("refuses an edit that misses, and counts an edited source's lines as edited", async () => {
    const { s } = await session();
    await s.submit({
      library: { Disc: COMPONENT },
      script: [{ add: { id: "a", use: "Disc", props: { r: 0.5 } } }],
    });
    const missed = errorsOf(
      await s.submit({ library: recolor("purple", "red"), script: [] }),
    );
    assert.match(
      missed.join("\n"),
      /library\.Disc\.edits\[0\]: "old" is not in Disc's source/,
    );
    const broken = errorsOf(
      await s.submit({
        library: {
          Disc: { edits: [{ old: 'fill: "teal" })', new: 'fill: "teal" ' }] },
        },
        script: [],
      }),
    );
    assert.match(
      broken.join("\n"),
      /library Disc: line \d+:\d+: .*\(lines count in Disc's source after your edits\)/,
    );
    assert.equal(s.libraryVersion, 1, "nothing was committed");
  });
});

void suite("Pronouncing words the voice would guess at", () => {
  void test("speaks the story's spoken forms, keeps the caption, and times its words", async () => {
    const { tts, calls } = recordingTts();
    const { s, channel } = await session(tts);
    const r = await s.submit({
      story: { pronounce: { Vercingetorix: "ver-sin-jet-or-ix" } },
      script: [
        { say: "Vercingetorix rallied Gaul." },
        { add: { id: "d", use: "Dot" }, at: "rallied" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    await s.speech("b1");
    assert.deepEqual(
      calls.map((c) => c.text),
      ["ver-sin-jet-or-ix rallied Gaul."],
    );
    // Once voiced, the next readout says its words are timed by the
    // audio now, once: the commit's own, when the voice was that quick.
    const readouts = [r.snapshot, await s.snapshot(), await s.snapshot()];
    const said = readouts.filter((t) =>
      /\ntiming: b1 has narration audio now, so its words are timed by it, not the estimate; an estimated line runs from about a twentieth longer to about a quarter shorter than the voiced one/.test(
        t,
      ),
    );
    assert.equal(said.length, 1, readouts.join("\n---\n"));
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.text, "Vercingetorix rallied Gaul.");
    assert.equal(line.alignment!.chars.join(""), line.text);
    // "rallied" starts as the voice says it: after eighteen characters
    // of the spoken name and a space, a tenth of a second each.
    const rallied = line.text.indexOf("rallied");
    assert.equal(line.alignment!.starts[rallied], 1.8);
    const told = channel.sent.find((m) => m.type === "line");
    assert.equal(
      told?.type === "line" ? told.alignment.chars.join("") : "",
      line.text,
    );
    assert.match(
      r.snapshot,
      /\npronounced: Vercingetorix as "ver-sin-jet-or-ix"\n/,
    );
  });

  void test("a change to the lexicon speaks again only the lines it changes", async () => {
    const { tts, calls } = recordingTts();
    const { s } = await session(tts);
    await s.submit({
      script: [{ say: "Caesar marched." }, { say: "Gaul rose." }],
    });
    await s.speech("b1");
    const kept = s.record.beats[0]!.lines[0]!.audio;
    calls.length = 0;
    // A draft shows how the beat's lines will be said, and stores nothing of the story.
    const checked = await s.draft({
      draft: true,
      story: { pronounce: { Gaul: "Gawl" } },
      script: [{ say: "Gaul fell." }],
    });
    assert.ok(checked.ok);
    assert.deepEqual(checked.spoken, ['l1: "Gawl fell."']);
    assert.equal(s.record.pronounce, undefined);
    // Numbers the voice reads its own way are named, with the line as
    // sent, until "pronounce" settles them; a small count is not.
    const numbers = await s.draft({
      draft: true,
      story: { pronounce: { gaul: "Gawl", "52": "fifty-two" } },
      script: [
        { say: "In 1956, Gaul fell at 3.5 km an hour, 40% of the time." },
        { say: "Then 52 BC, and 3 more." },
      ],
    });
    assert.ok(numbers.ok);
    assert.deepEqual(numbers.spoken, [
      'l1: "In 1956, Gawl fell at 3.5 km an hour, 40% of the time." · the voice reads as it judges: 1956, 3.5, 40%',
      'l2: "Then fifty-two BC, and 3 more."',
    ]);
    const r = await s.submit({
      story: { pronounce: { Gaul: "Gawl" } },
      script: [{ say: "Gaul fell." }],
    });
    assert.ok(r.ok);
    await s.narrate();
    assert.deepEqual(calls.map((c) => c.text).sort(), [
      "Gawl fell.",
      "Gawl rose.",
    ]);
    // The untouched line keeps its audio; the changed one has new audio
    // timed on its caption.
    const [caesar, gaul] = s.record.beats[0]!.lines;
    assert.equal(caesar!.audio, kept);
    assert.equal(gaul!.alignment!.chars.join(""), "Gaul rose.");
    // Dropping the entry speaks those lines as written again.
    calls.length = 0;
    await s.submit({
      story: { pronounce: { Gaul: null } },
      script: [{ say: "The end." }],
    });
    await s.narrate();
    assert.deepEqual(calls.map((c) => c.text).sort(), [
      "Gaul fell.",
      "Gaul rose.",
      "The end.",
    ]);
  });

  void test("refuses a lexicon the voice cannot use", async () => {
    const { s } = await session();
    assert.deepEqual(
      errorsOf(
        await s.submit({
          story: { pronounce: { Gaul: 3 } },
          script: [{ say: "Gaul." }],
        }),
      ),
      [
        'story.pronounce["Gaul"]: how the voice should say it, as plain words or a respelling such as "ver-sin-jet-or-ix"; null drops the entry',
      ],
    );
  });
});

void suite("Bringing back a node from an earlier scene", () => {
  void test("the readout lists earlier scenes' nodes, and carry brings one back", async () => {
    const { s } = await session();
    await s.submit({
      scene: { name: "overview" },
      script: [
        { say: "The hourglass." },
        { add: { id: "glass", use: "Box", props: { label: "hourglass" } } },
      ],
    });
    const r = await s.submit({
      scene: { name: "abstract" },
      script: [
        { say: "The abstract." },
        { add: { id: "s1", use: "Text", props: { text: "Question." } } },
      ],
    });
    assert.ok(r.ok);
    assert.match(
      r.snapshot,
      /\nearlier scenes, whose nodes "carry" can bring back: overview: glass$/,
    );
    const back = await s.submit({
      scene: { name: "miniature", carry: ["s1", "glass"] },
      script: [
        { say: "The hourglass in miniature." },
        { set: "s1", place: { inside: "glass" }, over: "line" },
      ],
    });
    assert.ok(back.ok, back.ok ? "" : back.errors.join("\n"));
    assert.deepEqual(
      s.scene().nodes.map((n) => n.id),
      ["s1", "glass"],
    );
    // Both are on screen again, so no earlier scene has more to give.
    assert.doesNotMatch(back.ok ? back.snapshot : "", /earlier scenes/);
  });
});

void suite("Modules components share", () => {
  // The guide's own example, as Claude would send it.
  const PALETTE =
    "import { mix } from 'vizmode'; export const SKY = '#4a90d9'; export const shade = (t: number) => mix('#1d2e33', SKY, t);";
  const CLOUD =
    "import { component, z, blob } from 'vizmode'; import { shade } from './palette'; export default component({ props: z.object({ t: z.number().default(0.5) }), render: (p) => blob(1.2, 0.6, { key: 'body', fill: shade(p.t) }) });";

  void test("a component imports a module of the session, versioned with the library", async () => {
    const { s } = await session(null, { inProcess: true });
    const r = await s.submit({
      library: { palette: PALETTE, Cloud: CLOUD },
      script: [
        { say: "A cloud." },
        { add: { id: "c", use: "Cloud", props: { t: 1 } } },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.match(
      r.snapshot,
      /\nlibrary v1: Cloud #[0-9a-f]{8} \(\d+ lines?\) · modules: palette #[0-9a-f]{8} \(\d+ lines?\) · /,
    );
    assert.deepEqual([...s.library().keys()].slice(-1), ["Cloud"]);
    const fill = () => {
      const rgba = s
        .player()
        .end(s.record.beats.length - 1)
        .marks.find((m) => m.node === "c")!.fill as readonly number[];
      return `#${rgba
        .slice(0, 3)
        .map((c) =>
          Math.round(c * 255)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")}`;
    };
    assert.equal(fill(), "#4a90d9");
    // Changing the module alone changes the component from that beat on,
    // and says so as for a changed component.
    const changed = await s.submit({
      library: {
        palette: { edits: [{ old: "'#4a90d9'", new: "'#d94a4a'" }] },
      },
      script: [{ say: "It reddens." }],
    });
    assert.ok(changed.ok, changed.ok ? "" : changed.errors.join("\n"));
    assert.equal(s.libraryVersion, 2);
    assert.equal(fill(), "#d94a4a");
    assert.match(
      changed.notes?.[0] ?? "",
      /^Cloud, through its import of palette, changes in b2, and b1 would look different with the new one, so it keeps the Cloud it was committed with/,
    );
  });

  void test("refuses a module used as a node, and an import of one that is not there", async () => {
    const { s } = await session();
    assert.match(
      errorsOf(
        await s.submit({
          library: { Cloud: CLOUD },
          script: [{ add: { id: "c", use: "Cloud" } }],
        }),
      ).join("\n"),
      /library Cloud: imports "\.\/palette", but there is no module "palette" in the library \(this session has none\)/,
    );
    assert.match(
      errorsOf(
        await s.submit({
          library: { palette: PALETTE },
          script: [{ add: { id: "p", use: "palette" } }],
        }),
      ).join("\n"),
      /"palette"/,
    );
    assert.match(
      errorsOf(
        await s.submit({ library: { "my-kit": PALETTE }, script: [] }),
      )[0]!,
      /^library: "my-kit" is not a component name; use PascalCase for a component, like "LossBowl", or camelCase for a module of code your components share, like "palette"$/,
    );
  });
});

void suite("A draft's own components, and carried ones", () => {
  const disc = (id: string) => ({
    add: { id, use: "Disc", props: { r: 0.5 } },
  });

  /** The id of a draft that would commit. */
  function drafted(r: Awaited<ReturnType<Session["draft"]>>): string {
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.match(r.draft?.id ?? "", /^d[0-9a-f]{6}$/);
    return r.draft!.id;
  }

  void test("a draft keeps its components, so its revision sends edits and its commit sends none", async () => {
    const { s } = await session();
    const id = drafted(
      await s.draft({
        draft: true,
        library: { Disc: COMPONENT },
        script: [disc("a")],
      }),
    );
    assert.deepEqual(s.carried(), []);
    assert.equal(
      s.componentStates(),
      `components: Disc draft ${id}'s own, which commits with it`,
    );
    // Edits beside its id apply to its own source, which nothing has
    // committed.
    const second = await s.draft({
      draft: id,
      library: {
        Disc: { edits: [{ old: 'fill: "teal"', new: 'fill: "orange"' }] },
      },
    });
    assert.ok(second.ok, second.ok ? "" : second.errors.join("\n"));
    assert.equal(second.draft?.id, id);
    const r = await s.submit({ commit: id });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.equal(r.carried, undefined);
    assert.equal(r.draft?.id, id);
    assert.equal(
      s.record.libraries[0]!.sources.Disc,
      COMPONENT.replace('fill: "teal"', 'fill: "orange"'),
    );
    assert.equal(s.componentStates(), "components: Disc committed");
    // The next beat takes nothing it was not sent.
    const next = await s.submit({ script: [{ say: "Still orange." }] });
    assert.ok(next.ok);
    assert.equal(next.carried, undefined);
    assert.equal(s.libraryVersion, 1);
  });

  void test("no other draft or beat can use a component only a draft holds, and each is told whose it is", async () => {
    const { s } = await session();
    const id = drafted(
      await s.draft({
        draft: true,
        library: { Disc: COMPONENT },
        script: [disc("a")],
      }),
    );
    const told = new RegExp(
      `node "b": uses unknown component "Disc": Disc is draft ${id}'s own, and a draft's components commit only with it, so no other beat has it; commit ${id} with \\{"commit": "${id}"\\}, or send Disc's whole source in "library"`,
    );
    const other = await s.draft({
      draft: true,
      script: [disc("b"), { say: "Another disc." }],
    });
    assert.equal(other.ok, false);
    assert.match(other.ok ? "" : other.errors.join("\n"), told);
    assert.match(
      errorsOf(
        await s.submit({ script: [disc("b"), { say: "Another disc." }] }),
      ).join("\n"),
      told,
    );
    assert.equal(s.record.beats.length, 0);
  });

  void test("a draft whose component no longer compiles keeps it, errors and all, so a fix edits what it holds", async () => {
    const { s } = await session();
    const id = drafted(
      await s.draft({
        draft: true,
        library: { Disc: COMPONENT },
        script: [{ say: "A disc." }, disc("a")],
      }),
    );
    const broken = await s.draft({
      draft: id,
      library: {
        Disc: { edits: [{ old: 'fill: "teal" })', new: 'fill: "teal" ' }] },
      },
    });
    assert.equal(broken.ok, false);
    assert.equal(broken.draft?.id, id);
    assert.equal(broken.draft?.unchanged, undefined);
    // The edit that fixes it is written against the broken source.
    const fixed = await s.submit({
      commit: id,
      library: {
        Disc: { edits: [{ old: 'fill: "teal" ', new: 'fill: "red" })' }] },
      },
    });
    assert.ok(fixed.ok, fixed.ok ? "" : fixed.errors.join("\n"));
    assert.match(s.record.libraries[0]!.sources.Disc!, /fill: "red" \}\)/);
  });

  void test("a new component a refused beat sent is not kept, and a beat that uses it says why it is unknown", async () => {
    const { s } = await session();
    const broken = await s.submit({
      library: { Disc: COMPONENT.replace("circle(p.r", "circle(p.r,,") },
      script: [disc("a")],
    });
    assert.equal(broken.ok, false);
    assert.deepEqual(s.carried(), []);
    assert.equal(
      s.componentStates(),
      "components: Disc not kept (the call that sent it was refused, and a refused call keeps nothing; send its whole source again)",
    );
    const r = await s.submit({ script: [{ say: "A disc." }, disc("a")] });
    assert.match(
      errorsOf(r).join("\n"),
      /node "a": uses unknown component "Disc": the call that sent Disc was refused, and a refused call keeps nothing, so Disc was not kept; it is neither committed nor carried, so send its whole source in "library"/,
    );
    // Sent whole again in a draft, it is the draft's, then committed.
    const id = drafted(
      await s.draft({
        draft: true,
        library: { Disc: COMPONENT },
        script: [{ say: "A disc." }, disc("a")],
      }),
    );
    assert.equal(
      s.componentStates(),
      `components: Disc draft ${id}'s own, which commits with it`,
    );
    assert.ok((await s.submit({ commit: id })).ok);
    assert.equal(s.componentStates(), "components: Disc committed");
  });

  void test("a refused draft keeps a new component that compiled, so a fix beside its id needs no source, and a beat sent whole is told so", async () => {
    const { s } = await session();
    // Disc compiles; the beat is refused for a prop out of range.
    const refused = await s.draft({
      draft: true,
      library: { Disc: COMPONENT },
      script: [
        { say: "A disc." },
        { add: { id: "a", use: "Disc", props: { r: -1 } } },
      ],
    });
    assert.equal(refused.ok, false);
    const id = refused.draft?.id;
    assert.match(id ?? "", /^d[0-9a-f]{6}$/);
    assert.deepEqual(s.carried(), []);
    const held = `components: Disc draft ${id}'s own, which commits with it`;
    assert.equal(s.componentStates(), held);
    // A beat sent whole is told where Disc is.
    assert.match(
      errorsOf(
        await s.submit({ script: [{ say: "A disc." }, disc("a")] }),
      ).join("\n"),
      new RegExp(
        `Disc is draft ${id}'s own, .*commit ${id} with \\{"commit": "${id}"\\}, or send Disc's whole source in "library"`,
      ),
    );
    assert.equal(s.componentStates(), held);
    // As it says, the fix keeps Disc without its source.
    const fixed = await s.draft({
      draft: id,
      edits: [{ old: '"r": -1', new: '"r": 0.5' }],
    });
    assert.ok(fixed.ok, fixed.ok ? "" : fixed.errors.join("\n"));
    assert.equal(s.componentStates(), held);
    assert.ok((await s.submit({ commit: id })).ok);
    assert.equal(s.componentStates(), "components: Disc committed");
  });

  void test("a draft holds its components whatever commits before it, and its commit then checks it again", async () => {
    const { s } = await session();
    const refused = await s.draft({
      draft: true,
      library: { Disc: COMPONENT },
      script: [
        { say: "A disc." },
        { add: { id: "a", use: "Disc", props: { r: -1 } } },
      ],
    });
    const id = refused.draft!.id;
    const held = `components: Disc draft ${id}'s own, which commits with it`;
    assert.equal(s.componentStates(), held);
    // Another draft and a committed beat leave it held.
    drafted(await s.draft({ draft: true, script: [{ say: "Nothing." }] }));
    assert.equal(s.componentStates(), held);
    assert.ok((await s.submit({ script: [{ say: "Nothing." }] })).ok);
    assert.equal(s.componentStates(), held);
    const r = await s.submit({
      commit: id,
      edits: [{ old: '"r": -1', new: '"r": 0.5' }],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.equal(r.beat, "b2");
    assert.equal(r.draft?.since, "b1 was committed");
    assert.equal(s.componentStates(), "components: Disc committed");
  });

  void test("the components line states each one: committed, carried, a draft's own, not kept", async () => {
    const { s } = await session();
    assert.equal(s.componentStates(), "components: none of the session's own");
    await s.submit({ library: { Disc: COMPONENT }, script: [disc("a")] });
    await s.carry({ Ring: COMPONENT });
    const id = drafted(
      await s.draft({
        draft: true,
        library: {
          Disc: COMPONENT.replace('fill: "teal"', 'fill: "red"'),
          Square: COMPONENT,
        },
        script: [disc("b")],
      }),
    );
    await s.submit({
      library: { Bad: "export default nope(" },
      script: [disc("b")],
    });
    assert.equal(
      s.componentStates(),
      `components: Disc committed; Ring carried from the story before; Square draft ${id}'s own, which commits with it; Bad not kept (the call that sent it was refused, and a refused call keeps nothing; send its whole source again). The next beat or draft takes what is carried unless it names it`,
    );
    await s.reset();
    assert.equal(s.componentStates(), "components: none of the session's own");
  });

  void test("carried components read as carried until a beat commits them, whatever drafts do, and errors that name one are told apart", async () => {
    const { s } = await session();
    assert.equal(s.componentsUnsettled(), false);
    await s.carry({ Disc: COMPONENT, Ring: COMPONENT });
    assert.equal(s.componentsUnsettled(), true);
    const carried =
      "components: Disc, Ring carried from the story before. The next beat or draft takes what is carried unless it names it";
    assert.equal(s.componentStates(), carried);
    // A draft that draws with them, or edits one, leaves them carried.
    drafted(await s.draft({ draft: true, script: [disc("a")] }));
    drafted(
      await s.draft({
        draft: true,
        library: {
          Ring: { edits: [{ old: 'fill: "teal"', new: 'fill: "red"' }] },
        },
        script: [disc("a")],
      }),
    );
    assert.equal(s.componentStates(), carried);
    assert.deepEqual(s.carried(), ["Disc", "Ring"]);
    assert.equal(s.namesComponent('node "a" (Disc): prop "r": bad'), true);
    assert.equal(s.namesComponent("library.Ring: edits found nothing"), true);
    assert.equal(s.namesComponent('uses unknown component "Dsc"'), true);
    assert.equal(s.namesComponent('node "Discs": no such node'), false);
    assert.equal(s.namesComponent('step 2 (set "a"): bad'), false);
    assert.ok((await s.submit({ script: [{ say: "A disc." }, disc("a")] })).ok);
    assert.equal(s.componentsUnsettled(), false);
    assert.equal(s.componentStates(), "components: Disc, Ring committed");
  });

  void test("null drops a carried component, and names what is carried when none was", async () => {
    const { s } = await session();
    await s.carry({ Disc: COMPONENT });
    assert.match(
      errorsOf(await s.submit({ library: { Ring: null }, script: [] }))[0]!,
      /^library\.Ring: null drops a committed component, or one scene_new carried in, and there is no Ring \(carried: Disc\)/,
    );
    const r = await s.submit({
      library: { Disc: null },
      script: [{ say: "Nothing drawn." }],
    });
    assert.ok(r.ok);
    assert.equal(s.libraryVersion, 0, "Disc was left out");
    assert.deepEqual(s.carried(), []);
  });

  void test("a draft that resends an earlier beat's components unchanged commits nothing new of them", async () => {
    const { s } = await session();
    await s.submit({ library: { Disc: COMPONENT }, script: [disc("a")] });
    const orange = COMPONENT.replace('fill: "teal"', 'fill: "orange"');
    await s.submit({ library: { Disc: orange }, script: [] });
    // b1 resent whole, as committed, to fix its script.
    const id = drafted(
      await s.draft({
        draft: true,
        replace: "b1",
        library: { Disc: COMPONENT },
        script: [disc("a"), { say: "A disc." }],
      }),
    );
    const done = await s.submit({ commit: id });
    assert.ok(done.ok, done.ok ? "" : done.errors.join("\n"));
    assert.deepEqual(s.carried(), []);
    // So the next beat keeps b2's orange Disc rather than b1's.
    const next = await s.submit({ script: [{ say: "Still orange." }] });
    assert.ok(next.ok);
    assert.equal(next.carried, undefined);
    assert.equal(
      s.record.libraries[s.libraryVersion - 1]!.sources.Disc,
      orange,
    );
  });

  void test("a reset forgets drafts and carried components", async () => {
    const { s } = await session();
    await s.carry({ Ring: COMPONENT });
    drafted(
      await s.draft({
        draft: true,
        library: { Disc: COMPONENT },
        script: [disc("a")],
      }),
    );
    assert.notEqual(s.draftsLine(), "");
    await s.reset();
    assert.deepEqual(s.carried(), []);
    assert.deepEqual(s.drafts(), []);
    assert.equal(s.draftsLine(), "");
  });

  void test("the local store keeps them, so a session opened again commits a draft and takes what was carried", async () => {
    const { s } = await session();
    await s.carry({ Ring: COMPONENT });
    const id = drafted(
      await s.draft({
        draft: true,
        library: { Disc: COMPONENT },
        script: [disc("a")],
      }),
    );
    const reopened = await Session.open(s.record.id, s.host);
    assert.deepEqual(reopened.carried(), ["Ring"]);
    assert.deepEqual(
      reopened.drafts().map((d) => d.id),
      [id],
    );
    const r = await reopened.submit({ commit: id });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.carried, ["Ring"]);
    assert.equal(
      reopened.componentStates(),
      "components: Disc, Ring committed",
    );
  });

  void test("survive the session leaving memory where the store keeps them", async () => {
    // A store that keeps them, as a Durable Object's does: the session
    // is opened again from storage alone, as after an eviction.
    const id = `s${++counter}`;
    const base = localHost({ session: id, shaper, tts: null, root });
    let carried: Record<string, string> = {};
    let drafts: readonly Draft[] = [];
    const writes: string[][] = [];
    const host = {
      ...base,
      store: Object.assign(Object.create(base.store) as typeof base.store, {
        loadCarried: () => Promise.resolve({ ...carried }),
        saveCarried: (p: Readonly<Record<string, string>>) => {
          carried = { ...p };
          writes.push(Object.keys(p));
          return Promise.resolve();
        },
        loadDrafts: () => Promise.resolve([...drafts]),
        saveDrafts: (d: readonly Draft[]) => {
          drafts = [...d];
          return Promise.resolve();
        },
      }),
    };
    const s = await Session.open(id, host);
    await s.carry({ Disc: COMPONENT });
    assert.deepEqual(writes, [["Disc"]]);
    // A draft changes nothing carried, and writes nothing of it.
    const kept = drafted(await s.draft({ draft: true, script: [disc("a")] }));
    assert.equal(writes.length, 1);
    assert.deepEqual(
      drafts.map((d) => d.id),
      [kept],
    );

    const evicted = await Session.open(id, host);
    assert.deepEqual(evicted.carried(), ["Disc"]);
    const r = await evicted.submit({ commit: kept });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.carried, ["Disc"], "the commit took the carried one");
    assert.equal(evicted.record.libraries[0]!.sources.Disc, COMPONENT);
    assert.deepEqual(carried, {}, "and nothing is carried after it");
    assert.equal(drafts[0]?.committed, "b1");
  });
});

void suite("Drafting a beat over several param values", () => {
  const beat = {
    params: { st: { value: 0, min: 0, max: 1 } },
    script: [
      { say: "A dot that moves along." },
      {
        add: {
          id: "d",
          use: "Dot",
          props: { at: { $: "[st * 12 - 4, 0]" } },
        },
      },
    ],
  };

  void test("draws the end at each value, and names warnings only some show", async () => {
    const { s } = await session();
    const r = await s.draft({
      ...beat,
      draft: true,
      sweep: { st: [0, 0.5, 1] },
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    if (!r.ok) {
      return;
    }
    assert.deepEqual(r.sweep, ["st = 0", "st = 0.5", "st = 1"]);
    assert.deepEqual([...r.png.subarray(1, 4)], [...Buffer.from("PNG")]);
    // At 1 the dot sits at x = 8, on the frame's right edge; at 0 and
    // 0.5, and at the beat's own end, it is well inside.
    const swept = r.warnings.filter((w) => w.startsWith("at "));
    assert.equal(swept.length, 1, r.warnings.join("\n"));
    assert.match(swept[0]!, /^at st = 1: node "d": .*right edge/);
    assert.equal(s.record.beats.length, 0, "nothing is committed");
  });

  void test("notes a sweep of what the beat does not have, or of values it cannot take, and draws the rest", async () => {
    const { s } = await session();
    const alone = "; so the picture is the beat's end alone";
    const check = async (sweep: unknown) => {
      const r = await s.draft({ ...beat, draft: true, sweep });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      assert.equal(r.sweep, undefined);
      assert.deepEqual(r.warnings, []);
      return r.notes ?? [];
    };
    assert.deepEqual(await check({ sr: [1] }), [
      `sweep: the beat has no param "sr"; its params: st${alone}`,
    ]);
    assert.deepEqual(await check({ st: [0.5, 2, "x"] }), [
      `sweep.st: 2, "x" are not numbers from 0 to 1, the range of "st"${alone}`,
    ]);
    assert.deepEqual(await check({ st: [] }), [
      `sweep.st: a list of values, such as [1, 1.5, 2]${alone}`,
    ]);
    assert.deepEqual(
      await check({ st: Array.from({ length: 25 }, (_, i) => i / 25) }),
      [`sweep: 25 = 25 pictures; ask for at most 24${alone}`],
    );
    assert.match(
      (await check([1, 2])).join(""),
      /^sweep: \{"param": \[value, …\]\}/,
    );
    // A param it has is swept, and the one it lacks left out.
    const some = await s.draft({
      ...beat,
      draft: true,
      sweep: { st: [0, 0.5], sr: [1] },
    });
    assert.ok(some.ok);
    assert.deepEqual(some.sweep, ["st = 0", "st = 0.5"]);
    assert.deepEqual(some.notes, [
      `sweep: the beat has no param "sr"; its params: st; so the sheet leaves it out`,
    ]);
    // A commit draws no picture, so it takes no sweep.
    assert.match(
      errorsOf(await s.submit({ ...beat, sweep: { st: [1] } })).join("\n"),
      /^sweep: draws a draft's picture, and a commit draws none; send it beside "draft": true to draft this beat/,
    );
  });

  // A tub whose water a clock carries round past its filter, labeled
  // with an "auto" side, as the hot tub report drew it (#167).
  const TUB = `
import { component, z, rect, circle } from "vizmode";
export default component({
  props: z.object({ t: z.number().default(0) }),
  render: (p) => [
    rect(6, 3, { key: "body", fill: "#1d3344", color: "blue", width: 0.06 }),
    rect(0.5, 0.9, { key: "filter", at: [1.9, 0], fill: "#556070" }),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = p.t * 0.8 + (i * Math.PI * 2) / 8;
      return circle(0.13, { key: "dot" + i, at: [2.2 * Math.cos(a), Math.sin(a)], fill: "teal", stroke: null });
    }),
  ],
  bounds: () => [-3, -1.5, 3, 1.5],
});`;
  const tub = {
    params: { t: { value: 0, clock: true } },
    library: { Tub: TUB },
    script: [
      { say: "The water circulates past the filter." },
      { add: { id: "tub", use: "Tub", props: { t: { $: "t" } } } },
      {
        add: {
          id: "names",
          use: "Callouts",
          props: { labels: [{ to: "tub.filter", text: "filter" }] },
        },
      },
    ],
  };

  void test("a label's auto side holds across a sweep of the clock", async () => {
    const { s } = await session();
    const r = await s.draft({
      ...tub,
      draft: true,
      sweep: { t: [0, 1.3, 2.8, 4, 7] },
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    if (!r.ok) {
      return;
    }
    assert.deepEqual(
      r.warnings.filter((w) => w.includes("side to side")),
      [],
    );
  });

  void test("a label that jumps side across the clock alone is named, with where", () => {
    const defs = {
      t: { value: 0, clock: true as const },
      k: { value: 1, min: 0, max: 2 },
    };
    const tiles = [
      { label: "k = 0, t = 0", params: { k: 0, t: 0 } },
      { label: "k = 0, t = 2", params: { k: 0, t: 2 } },
      { label: "k = 2, t = 0", params: { k: 2, t: 0 } },
      { label: "k = 2, t = 2", params: { k: 2, t: 2 } },
    ];
    const sides = [
      { "names.filter": "right", "names.jet": "left" },
      { "names.filter": "above", "names.jet": "left" },
      { "names.filter": "left", "names.jet": "left" },
      { "names.filter": "left", "names.jet": "left" },
    ];
    assert.deepEqual(sidesThatJump(tiles, sides, defs), [
      'node "names": its label "filter" stands on the right at k = 0, t = 0, above at k = 0, t = 2, so as the clock runs it would jump from side to side; give it a "side"',
    ]);
    // A side that changes with a slider is the slider's doing.
    assert.deepEqual(
      sidesThatJump(tiles.slice(1, 3), sides.slice(1, 3), defs),
      [],
    );
  });
});

void suite("a placement relation's keys", () => {
  void test("one its kind does not take is warned of by a draft and a commit, which still place the node", async () => {
    const { s } = await session();
    const beat = {
      script: [
        { say: "A tablet." },
        {
          add: {
            id: "tab",
            use: "Box",
            place: [
              { at: "left", margin: 0.5 },
              { centerY: true, at: "centerY" },
            ],
          },
        },
      ],
    };
    const warned =
      /^step 2 \(add "tab"\): node "tab": "place"\[1\] \{"centerY":true,"at":"centerY"\}: "centerY" is not a key of an "at" relation, so it is ignored .*; an "at" relation takes "at", "margin" and "offset"$/;
    const checked = await s.draft({ ...beat, draft: true });
    assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
    assert.equal(checked.warnings.filter((w) => warned.test(w)).length, 1);
    const r = await s.submit(beat);
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.equal(r.warnings.filter((w) => warned.test(w)).length, 1);
  });
});
