import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { promisify } from "node:util";
import type { Speech, TTSProvider } from "@vizmode/core";
import { Session, planVideo, storyVideo } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { LocalServer } from "../src/server.ts";
import { exportVideo, findFfmpeg } from "../src/video.ts";

const run = promisify(execFile);
const ffmpeg = await findFfmpeg().catch(() => null);
const skip = ffmpeg === null ? "ffmpeg is not installed" : false;
const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-video-test-"));

/** Seconds of speech per character, for the fake voice. */
const PACE = 1 / 16;

/**
 * A speech service whose voice is a tone, as real MP3 audio from
 * ffmpeg, as long as the line would take to say, with each character's
 * time spread evenly over it.
 */
const toneTts: TTSProvider = {
  voiceKey: "tone",
  async speak(text): Promise<Speech> {
    const seconds = text.length * PACE;
    const { stdout } = await run(
      ffmpeg!,
      [
        ...["-v", "error", "-f", "lavfi"],
        ...["-i", `sine=frequency=440:sample_rate=44100:duration=${seconds}`],
        ...["-c:a", "libmp3lame", "-b:a", "64k", "-f", "mp3", "pipe:1"],
      ],
      { encoding: "buffer", maxBuffer: 1 << 24 },
    );
    return {
      audio: new Uint8Array(stdout),
      type: "audio/mpeg",
      alignment: {
        chars: Array.from({ length: text.length }, (_, i) => text.charAt(i)),
        starts: Array.from({ length: text.length }, (_, i) => i * PACE),
        ends: Array.from({ length: text.length }, (_, i) => (i + 1) * PACE),
      },
    };
  },
};

let counter = 0;

/**
 * A short story of three turns, the last opening a new scene, committed
 * and spoken.
 */
async function story(tts: TTSProvider | null) {
  const id = `v${++counter}`;
  const s = await Session.open(
    id,
    localHost({ session: id, shaper, tts, root }),
  );
  for (const beat of [
    {
      story: { title: "A dot's day" },
      script: [
        { say: "A dot." },
        { add: { id: "dot", use: "Dot", props: { at: [-3, 0] } } },
        { say: "It waits." },
      ],
    },
    {
      script: [
        { say: "Then it moves." },
        { set: "dot", props: { at: [3, 0] }, at: "moves" },
      ],
    },
    {
      scene: { name: "after" },
      script: [
        { say: "Somewhere else." },
        { add: { id: "box", use: "Box", props: { label: "else" } } },
      ],
    },
  ]) {
    const r = await s.submit(beat);
    assert.deepEqual(r.ok ? [] : r.errors, []);
    await s.speech(r.ok ? r.beat : "");
  }
  return s;
}

interface Probe {
  streams: {
    codec_type: string;
    codec_name: string;
    width?: number;
    height?: number;
    pix_fmt?: string;
    r_frame_rate?: string;
    nb_frames?: string;
    color_space?: string;
  }[];
  format: { duration: string; tags?: { title?: string } };
}

async function probe(file: string): Promise<Probe> {
  const ffprobe = path.join(path.dirname(ffmpeg!), "ffprobe");
  const { stdout } = await run(ffprobe, [
    ...["-v", "error", "-print_format", "json"],
    ...["-show_streams", "-show_format", file],
  ]);
  return JSON.parse(stdout) as Probe;
}

/** Where sound starts after each stretch of silence, in seconds. */
async function onsets(file: string): Promise<number[]> {
  const { stderr } = await run(ffmpeg!, [
    ...["-i", file, "-map", "0:a"],
    ...["-af", "silencedetect=noise=-40dB:d=0.1", "-f", "null", "-"],
  ]);
  return [...stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) =>
    Number(m[1]),
  );
}

void suite("exporting a story as video", { skip }, () => {
  void test("makes an MP4 of every turn, narrated and captioned, that plays everywhere", async () => {
    const s = await story(toneTts);
    const out = path.join(root, "story.mp4");
    const progress: number[] = [];
    const video = await exportVideo(s, {
      out,
      width: 640,
      fps: 12,
      workers: 2,
      progress: (p) => progress.push(p.done),
    });
    const plan = planVideo(s.player(), s.record.beats, 12);
    assert.equal(video.path, out);
    assert.equal(video.frames, plan.frames);
    assert.deepEqual([video.voiced, video.lines], [4, 4]);
    assert.ok(
      progress.every((d, i) => i === 0 || d > progress[i - 1]!),
      "progress only grows",
    );
    assert.equal(progress.at(-1), plan.frames);

    const info = await probe(out);
    const [v, a, sub] = ["video", "audio", "subtitle"].map((t) =>
      info.streams.find((x) => x.codec_type === t),
    );
    assert.equal(v?.codec_name, "h264");
    assert.equal(v.pix_fmt, "yuv420p");
    assert.equal(v.color_space, "bt709");
    assert.deepEqual([v.width, v.height], [640, 360]);
    assert.equal(v.r_frame_rate, "12/1");
    assert.equal(Number(v.nb_frames), plan.frames);
    assert.equal(a?.codec_name, "aac");
    assert.equal(sub?.codec_name, "mov_text");
    assert.ok(
      Math.abs(Number(info.format.duration) - plan.duration) < 0.05,
      `${info.format.duration} s, planned ${plan.duration} s`,
    );
    assert.equal(info.format.tags?.title, "A dot's day");
    // faststart: the index comes before the media, so a player starts
    // before the whole file has arrived.
    const head = (await fs.readFile(out))
      .subarray(0, 1 << 16)
      .toString("latin1");
    assert.ok(head.includes("moov"));
    assert.ok(
      !head.includes("mdat") || head.indexOf("moov") < head.indexOf("mdat"),
    );

    // Each line sounds where the plan puts it: after its silence, the
    // tone starts within a few milliseconds of the line.
    const heard = await onsets(out);
    for (const n of plan.narration) {
      const nearest = heard.reduce((b, x) =>
        Math.abs(x - n.at) < Math.abs(b - n.at) ? x : b,
      );
      assert.ok(
        Math.abs(nearest - n.at) < 0.03,
        `${n.beat} ${n.line} planned at ${n.at.toFixed(3)} s, heard at ${nearest} s`,
      );
    }

    // The captions track has every line, timed as the plan says.
    const { stdout: cues } = await run(ffmpeg!, [
      ...["-v", "error", "-i", out, "-map", "0:s", "-f", "srt", "-"],
    ]);
    assert.deepEqual(
      [...cues.matchAll(/^\d\d:\d\d:\d\d,\d{3} --> .*\n(.*)$/gm)].map(
        (m) => m[1],
      ),
      plan.cues.map((c) => c.text),
    );
  });

  void test("draws captions into the picture, or leaves them out, and is silent without speech", async () => {
    const s = await story(null);
    for (const captions of ["burn", "off"] as const) {
      const out = path.join(root, `${captions}.mp4`);
      const video = await exportVideo(s, { out, width: 640, fps: 8, captions });
      assert.equal(video.voiced, 0);
      const types = (await probe(out)).streams.map((x) => x.codec_type);
      assert.deepEqual(types, ["video"]);
    }
    // A burned caption is drawn while its line is spoken, and not between.
    const burned = await storyVideo(s, {
      width: 640,
      fps: 8,
      captions: "burn",
    });
    const plain = await storyVideo(s, { width: 640, fps: 8, captions: "off" });
    const cue = burned.plan.cues[0]!;
    const during = Math.ceil(cue.start * 8) + 1;
    const scrim = 'fill="#0e0e0e" fill-opacity="0.72"';
    assert.ok((await burned.frame(during)).includes(scrim));
    assert.ok(!(await plain.frame(during)).includes(scrim));
    assert.ok(
      !(await burned.frame(0)).includes(scrim),
      "before the first line",
    );
  });

  void test("speaks what was never spoken before drawing", async () => {
    const s = await story(null);
    assert.ok(
      s.record.beats.every((b) => b.lines.every((l) => l.audio === undefined)),
    );
    // The same session, reopened with a voice.
    const again = await Session.open(
      s.record.id,
      localHost({ session: s.record.id, shaper, tts: toneTts, root }),
    );
    const video = await exportVideo(again, {
      out: path.join(root, "spoken.mp4"),
      width: 640,
      fps: 8,
    });
    assert.deepEqual([video.voiced, video.lines], [4, 4]);
  });

  void test("stops when cancelled, leaving nothing behind", async () => {
    const s = await story(null);
    const out = path.join(root, "cancelled.mp4");
    const stop = new AbortController();
    await assert.rejects(
      exportVideo(s, {
        out,
        width: 640,
        fps: 8,
        signal: stop.signal,
        progress: (p) => {
          if (p.done > 0) {
            stop.abort();
          }
        },
      }),
      /the export was cancelled/,
    );
    await assert.rejects(fs.stat(out), { code: "ENOENT" });
  });

  void test("says how to install ffmpeg when there is none", async () => {
    await assert.rejects(
      findFfmpeg([path.join(root, "no-ffmpeg-here")]),
      /a video needs ffmpeg, and none was found .*brew install ffmpeg/,
    );
  });

  void test("serves a download from the local server", async () => {
    const s = await story(null);
    const server = new LocalServer({ port: 0, root });
    const url = await server.start();
    try {
      const at = `${url}/api/sessions/${s.record.id}/export.mp4?width=640&fps=8`;
      const first = await fetch(at);
      assert.equal(
        first.status,
        200,
        await first
          .clone()
          .text()
          .catch(() => ""),
      );
      assert.equal(first.headers.get("content-type"), "video/mp4");
      assert.equal(
        first.headers.get("content-disposition"),
        'attachment; filename="a-dot-s-day.mp4"',
      );
      const bytes = new Uint8Array(await first.arrayBuffer());
      assert.equal(Number(first.headers.get("content-length")), bytes.length);
      assert.equal(new TextDecoder().decode(bytes.subarray(4, 8)), "ftyp");
      // The same again is the same file, made once.
      const t0 = performance.now();
      const second = await fetch(at);
      assert.equal((await second.arrayBuffer()).byteLength, bytes.length);
      assert.ok(performance.now() - t0 < 1000, "served from what was made");

      const bad = await fetch(
        `${url}/api/sessions/${s.record.id}/export.mp4?width=641`,
      );
      assert.equal(bad.status, 400);
      assert.match(await bad.text(), /^width: 641 won't do/);
      const none = await fetch(`${url}/api/sessions/nobody/export.mp4`);
      assert.equal(none.status, 404);
    } finally {
      await server.stop();
    }
  });
});
