import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "@vizmode/scene";
import { Player, SCENE_TRANSITION, STANDARD_COMPONENTS } from "@vizmode/scene";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { BeatEntry, LineEntry } from "../src/session.ts";
import { locate, storyTimeline } from "../src/timeline.ts";
import {
  CaptionPainter,
  frameMoment,
  planVideo,
  srt,
  videoOptions,
} from "../src/video.ts";

const shaper = await testShaper();

/** Even character timing over `seconds`, as a speech service gives it. */
function alignment(text: string, seconds: number) {
  const n = text.length;
  return {
    chars: Array.from({ length: text.length }, (_, i) => text.charAt(i)),
    starts: Array.from({ length: text.length }, (_, i) => (i / n) * seconds),
    ends: Array.from(
      { length: text.length },
      (_, i) => ((i + 1) / n) * seconds,
    ),
  };
}

/**
 * A story of three turns: two lines, the first voiced; a line; then a
 * turn that opens a new scene, voiced. The player has the voiced lines'
 * timing, as a session's does.
 */
function story() {
  const beats: { id: string; beat: Beat; lines: LineEntry[] }[] = [
    {
      id: "b1",
      beat: {
        script: [
          { say: "A dot appears." },
          { add: { id: "dot", use: "Dot", props: { at: [0, 0] } } },
          { say: "It sits there." },
        ],
      },
      lines: [
        {
          id: "l1",
          text: "A dot appears.",
          audio: "audio/one",
          alignment: alignment("A dot appears.", 1.5),
        },
        { id: "l2", text: "It sits there." },
      ],
    },
    {
      id: "b2",
      beat: {
        script: [
          { say: "Then it moves." },
          { set: "dot", props: { at: [2, 0] } },
        ],
      },
      lines: [{ id: "l1", text: "Then it moves." }],
    },
    {
      id: "b3",
      beat: {
        scene: { name: "next" },
        script: [{ say: "A new scene." }],
      },
      lines: [
        {
          id: "l1",
          text: "A new scene.",
          audio: "audio/three",
          alignment: alignment("A new scene.", 1.2),
        },
      ],
    },
  ];
  const player = new Player(shaper);
  const entries: BeatEntry[] = beats.map((b) => ({
    id: b.id,
    beat: b.beat,
    library: 0,
    scene: "main",
    committed: "2026-12-01T00:00:00.000Z",
    lines: b.lines,
  }));
  for (const e of entries) {
    player.push({ id: e.id, beat: e.beat, library: STANDARD_COMPONENTS });
    for (const l of e.lines) {
      if (l.alignment !== undefined) {
        player.setTiming(e.id, l.id, {
          starts: l.alignment.starts,
          duration: l.alignment.ends.at(-1)!,
        });
      }
    }
  }
  return { player, entries };
}

void suite("a video's plan", () => {
  void test("lays the turns out as the story's timeline does", () => {
    const { player, entries } = story();
    const plan = planVideo(player, entries, 30);
    assert.deepEqual(plan.timeline, storyTimeline(player));
    const [one, two, three] = plan.timeline.spans;
    assert.equal(two!.start, player.duration(0, "sequence"));
    assert.ok(Math.abs(three!.cut - SCENE_TRANSITION) < 1e-9);
    assert.ok(
      Math.abs(
        three!.end -
          three!.start -
          (player.duration(2, "alone") + SCENE_TRANSITION),
      ) < 1e-9,
    );
    assert.equal(one!.cut, 0);
    assert.equal(plan.frames, Math.ceil(plan.timeline.total * 30));
    assert.equal(plan.duration, plan.frames / 30);
  });

  void test("shows each frame's moment in sequence, and ends on the story's end", () => {
    const { player, entries } = story();
    const plan = planVideo(player, entries, 30);
    const tl = plan.timeline;
    for (let k = 0; k < plan.frames - 1; k++) {
      const { index, offset } = locate(tl, k / 30);
      assert.deepEqual(frameMoment(plan, k), { index, t: offset });
    }
    // A frame inside the scene cut belongs to the turn that opens the
    // scene, before its own clock starts.
    const cut = tl.spans[2]!;
    const inCut = Math.ceil(cut.start * 30) + 1;
    const moment = frameMoment(plan, inCut);
    assert.equal(moment.index, 2);
    assert.ok(moment.t > 0 && moment.t < SCENE_TRANSITION);
    // The last frame is the settled end, where the viewer comes to rest.
    assert.deepEqual(frameMoment(plan, plan.frames - 1), {
      index: 2,
      t: cut.end - cut.start,
    });
  });

  void test("places each voiced line where the viewer plays it, after any cut", () => {
    const { player, entries } = story();
    const plan = planVideo(player, entries, 30);
    const tl = plan.timeline;
    const first = player.schedule(0).lines[0]!;
    const opening = player.schedule(2).lines[0]!;
    assert.deepEqual(plan.narration, [
      {
        beat: "b1",
        line: "l1",
        audio: "audio/one",
        at: first.start,
        end: first.end,
      },
      {
        beat: "b3",
        line: "l1",
        audio: "audio/three",
        at: tl.spans[2]!.start + SCENE_TRANSITION + opening.start,
        end: tl.spans[2]!.start + SCENE_TRANSITION + opening.end,
      },
    ]);
    assert.deepEqual(plan.unvoiced, [
      { beat: "b1", line: "l2" },
      { beat: "b2", line: "l1" },
    ]);
  });

  void test("captions every line, voiced or not, while it is spoken", () => {
    const { player, entries } = story();
    const plan = planVideo(player, entries, 30);
    const tl = plan.timeline;
    const expected = entries.flatMap((e, i) =>
      player.schedule(i).lines.map((l) => ({
        beat: e.id,
        line: l.id,
        text: l.text,
        start: tl.spans[i]!.start + tl.spans[i]!.cut + l.start,
        end: tl.spans[i]!.start + tl.spans[i]!.cut + l.end,
      })),
    );
    assert.deepEqual(plan.cues, expected);
    // The voiced line lasts as long as its audio.
    assert.equal(plan.cues[0]!.end - plan.cues[0]!.start, 1.5);
  });
});

void suite("captions as SubRip", () => {
  void test("numbers the cues and writes their times to the millisecond", () => {
    assert.equal(
      srt([
        { beat: "b1", line: "l1", text: "One,\n two.", start: 0.2, end: 1.5 },
        { beat: "b1", line: "l2", text: "Gone.", start: 2, end: 2 },
        {
          beat: "b2",
          line: "l1",
          text: "Three.",
          start: 61.25,
          end: 3725.0004,
        },
      ]),
      "1\n00:00:00,200 --> 00:00:01,500\nOne, two.\n\n2\n00:01:01,250 --> 01:02:05,000\nThree.\n",
    );
  });
});

void suite("video options", () => {
  void test("default to 1920 wide at 30 fps with a captions track", () => {
    assert.deepEqual(videoOptions(), {
      width: 1920,
      fps: 30,
      captions: "soft",
    });
    assert.deepEqual(videoOptions({ width: 1280, fps: 24, captions: "burn" }), {
      width: 1280,
      fps: 24,
      captions: "burn",
    });
  });

  void test("refuse what an encoder can't take, naming the option", () => {
    // 1000 wide is 562.5 high: yuv420p needs both even.
    assert.throws(() => videoOptions({ width: 1000 }), /^Error: width: 1000/);
    assert.throws(() => videoOptions({ width: 1921 }), /^Error: width: 1921/);
    assert.throws(() => videoOptions({ width: 200 }), /from 320 to 3840/);
    assert.throws(() => videoOptions({ width: Number.NaN }), /width: NaN/);
    assert.throws(() => videoOptions({ fps: 0 }), /^Error: fps: 0/);
    assert.throws(() => videoOptions({ fps: 29.97 }), /whole number/);
    assert.throws(
      () => videoOptions({ captions: "maybe" as "soft" }),
      /^Error: captions: "maybe" won't do; give "soft"/,
    );
  });
});

void suite("burned-in captions", () => {
  const painter = new CaptionPainter(shaper, 1280);
  /** The outlines drawn lit and dim. */
  const parts = (svg: string) => ({
    lit: /<path d="([^"]*)" fill="#ececec"\/>/.exec(svg)?.[1] ?? "",
    dim:
      /<path d="([^"]*)" fill="#ececec" fill-opacity="0.62"\/>/.exec(
        svg,
      )?.[1] ?? "",
  });

  void test("draw nothing between lines", () => {
    assert.equal(painter.draw(null), "");
  });

  void test("light each piece of the line once its first word is said", () => {
    const text = "One — two three";
    const at = (word: number) =>
      parts(painter.draw({ line: "l1", text, word }));
    const [first, second, last] = [at(0), at(1), at(2)];
    assert.ok(first.lit.length > 0 && first.dim.length > 0);
    // The dash lights with the word after it, not before.
    assert.ok(second.lit.length > first.lit.length);
    assert.ok(second.dim.length < first.dim.length);
    assert.equal(last.dim, "");
    assert.equal(last.lit.length, first.lit.length + first.dim.length);
  });

  void test("sit centered near the bottom, wrapping a long line", () => {
    const box = (svg: string) => {
      const m =
        /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(
          svg,
        )!;
      const [x, y, w, h] = m.slice(1).map(Number) as [
        number,
        number,
        number,
        number,
      ];
      return { x, y, w, h };
    };
    const short = box(painter.draw({ line: "l1", text: "Short.", word: 0 }));
    const long = box(
      painter.draw({
        line: "l1",
        text: "A much longer line of narration that runs on well past what one row of the caption band can hold at this width.",
        word: 0,
      }),
    );
    for (const b of [short, long]) {
      assert.ok(Math.abs(b.x + b.w / 2 - 640) < 0.02, "centered");
      assert.ok(
        Math.abs(b.y + b.h - 720 * 0.955) < 0.02,
        "4.5% from the bottom",
      );
    }
    // A row is 17 × 1.4 px, and the band has 4 px above and below.
    const rows = (h: number) => Math.round((h - 8) / (17 * 1.4));
    assert.equal(rows(short.h), 1);
    assert.ok(rows(long.h) >= 2, "wrapped");
    assert.ok(long.w <= 860 + 1e-6, "no wider than the viewer's band");
  });
});
