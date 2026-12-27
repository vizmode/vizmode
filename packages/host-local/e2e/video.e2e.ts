/**
 * A story's video, made in the visitor's own browser as vizmode.ai
 * makes it: the site's page frames the site's player out of sight, with
 * the site's sandbox and story CSP, gives it the story's content and
 * narration through the relay, and asks it for the video
 * (packages/site's video.ts); the player draws and encodes it with
 * WebCodecs, and the site's page saves it as a download. The file is
 * then checked with ffprobe and ffmpeg: its streams, its length, its
 * captions, and its sound, where the voice speaks and where the notes
 * and a Tone sound beneath it. And it must match the local server's own
 * video of the same story, frame for frame and sample for sample.
 * Needs ffmpeg, and Playwright's Chromium, whose WebCodecs encodes
 * H.264 and AAC; WebKit is tried too if Playwright has it.
 *
 *     node --test packages/host-local/e2e/video.e2e.ts
 *
 * The video and a contact sheet of its frames go to $VIZMODE_E2E_OUT
 * (default: a temp directory).
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Speech, TTSProvider, VideoPlan } from "@vizmode/core";
import { Session, planVideo, srt } from "@vizmode/core";
import { storyContent } from "@vizmode/core/story";
import { DUCK } from "@vizmode/scene";
import { build } from "esbuild";
import type { Browser } from "playwright-core";
import { STORY_CSP, STORY_SANDBOX } from "../../site/src/security.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { exportVideo, findFfmpeg } from "../src/video.ts";
import { launchChromium, launchWebkit } from "./launch.ts";
import { tempDir, tempDirSync } from "../test/temp.ts";

const run = promisify(execFile);
const ffmpeg = await findFfmpeg().catch(() => null);
const ffprobe = ffmpeg?.replace(/ffmpeg$/, "ffprobe") ?? null;
const here = path.dirname(fileURLToPath(import.meta.url));

/** The narration's tone: 440 Hz, mono, at this amplitude. */
const VOICE = 0.25;
const PACE = 0.06;

/**
 * Speech that says each line as a mono 440 Hz tone, as long as the line
 * would take to say, each character in its own slice of it.
 */
const tts: TTSProvider = {
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: wav(chars.length * PACE),
      type: "audio/wav",
      alignment: {
        chars,
        starts: chars.map((_, i) => i * PACE),
        ends: chars.map((_, i) => (i + 1) * PACE),
      },
    });
  },
};

function wav(seconds: number): Uint8Array {
  const rate = 48_000;
  const n = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + 2 * n);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + 2 * n, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(2 * rate, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    out.writeInt16LE(
      Math.round(32767 * VOICE * Math.sin((2 * Math.PI * 440 * i) / rate)),
      44 + 2 * i,
    );
  }
  return new Uint8Array(out);
}

/**
 * A narrated story of two turns: a plot, two notes played on words, a
 * Tone that hums under the last line, and a scene that moves.
 */
async function story(root: string): Promise<Session> {
  const s = await Session.open(
    "video",
    // In this process: the test reads the player, to know the video.
    localHost({
      session: "video",
      shaper: await loadShaper(),
      tts,
      root,
      inProcess: true,
    }),
  );
  for (const beat of [
    {
      story: {
        title: "Notes on a bowl",
        description: "A curve, two notes and a hum.",
      },
      script: [
        { say: "Here is a bowl, drawn as a curve." },
        {
          add: {
            id: "bowl",
            use: "Plot",
            props: { f: "x^2", x: [-3, 3], y: [-0.5, 9] },
          },
          at: "bowl",
        },
        { say: "Listen to this note, and then to this other one." },
        { play: { notes: ["C5"], wave: "sine" }, at: "note" },
        { play: { notes: ["E5"], wave: "sine" }, at: "other" },
      ],
    },
    {
      script: [
        { say: "Now a steady hum, which keeps on sounding under these words." },
        {
          add: { id: "hum", use: "Tone", props: { freq: 300, wave: "sine" } },
          at: "steady",
        },
        { say: "And the end." },
        // A drawing, whose code the frame that makes the video loads.
        { add: { id: "worm", use: "Annelid", place: { at: "bottomRight" } } },
      ],
    },
  ]) {
    const r = await s.submit(beat);
    assert.ok(r.ok, JSON.stringify(r));
    await s.speech(r.beat);
  }
  return s;
}

/** The site's page: its own video.ts, which frames the story to make it. */
async function siteScript(): Promise<string> {
  const out = await build({
    stdin: {
      contents: `import { downloadVideo } from "../../site/src/video.ts";
window.statuses = [];
window.make = (content) => downloadVideo({ player: "/viewer/frame", content }, { onProgress: (s) => window.statuses.push(s) });`,
      resolveDir: here,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    write: false,
    target: "es2022",
  });
  return out.outputFiles[0]!.text;
}

/** An MP4's streams and length, as ffprobe reads them. */
async function probe(file: string) {
  const { stdout } = await run(ffprobe!, [
    ...["-v", "error", "-print_format", "json"],
    ...["-show_format", "-show_streams", file],
  ]);
  return JSON.parse(stdout) as {
    format: { duration: string; tags?: Record<string, string> };
    streams: {
      codec_name: string;
      codec_type: string;
      profile?: string;
      width?: number;
      height?: number;
      pix_fmt?: string;
      r_frame_rate?: string;
      nb_frames?: string;
      sample_rate?: string;
      channels?: number;
      color_primaries?: string;
      duration?: string;
    }[];
  };
}

/**
 * A video's sound in the left ear, at 48 kHz: one channel as it is,
 * since mixing both down would scale them.
 */
async function samples(file: string): Promise<Float32Array> {
  const { stdout } = await run(
    ffmpeg!,
    [
      ...["-v", "error", "-i", file, "-map", "0:a"],
      ...["-af", "pan=mono|c0=FL"],
      ...["-ar", "48000", "-f", "f32le", "pipe:1"],
    ],
    { encoding: "buffer", maxBuffer: 1 << 28 },
  );
  return new Float32Array(
    stdout.buffer,
    stdout.byteOffset,
    stdout.byteLength / 4,
  );
}

/** The amplitude of `freq` between two moments, as one DFT bin. */
function level(
  pcm: Float32Array,
  freq: number,
  from: number,
  to: number,
): number {
  const xs = pcm.subarray(Math.round(from * 48_000), Math.round(to * 48_000));
  const c = 2 * Math.cos((2 * Math.PI * freq) / 48_000);
  let s1 = 0;
  let s2 = 0;
  for (const x of xs) {
    const s0 = x + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return (2 * Math.sqrt(s1 * s1 + s2 * s2 - c * s1 * s2)) / xs.length;
}

/**
 * The first sample from `from` on where the sound rises past a level:
 * where a line's voice begins. (A steady tone can't be lined up by
 * correlation, which finds it the same a period later.)
 */
function onset(pcm: Float32Array, from: number): number {
  for (let i = from; i < pcm.length; i++) {
    if (Math.abs(pcm[i]!) > VOICE / 2) {
      return i;
    }
  }
  return -1;
}

void suite(
  "a story's video, made in the browser as vizmode.ai makes it",
  { skip: ffmpeg === null ? "ffmpeg is not installed" : false },
  () => {
    let root: string;
    let session: Session;
    let plan: VideoPlan;
    let server: http.Server;
    let origin: string;
    let local: string;
    /** Every request the server saw, by path. */
    const requests: string[] = [];
    const out = process.env["VIZMODE_E2E_OUT"] ?? tempDirSync("vizmode-shots-");

    before(async () => {
      root = await tempDir("vizmode-video-");
      session = await story(root);
      plan = planVideo(session.player(), session.record.beats, 30);
      // The site's player, and the story's content beside its narration.
      const player = await fs.readFile(
        path.join(here, "../../viewer/dist-shell/view.html"),
      );
      const content = JSON.stringify(
        storyContent(session.record, session.poster()),
      );
      const script = await siteScript();
      // The player's fonts and MathJax, which it carries no more than
      // the site's player does, served as the site serves them.
      const chunks = path.join(here, "../../viewer/dist-chunks");
      const lib = new Map<string, Buffer>();
      for (const f of await fs.readdir(chunks)) {
        if (/\.(?:js|bin)$/.test(f)) {
          lib.set(f, await fs.readFile(path.join(chunks, f)));
        }
      }
      server = http.createServer((req, res) => {
        const url = new URL(req.url ?? "/", "http://site");
        requests.push(url.pathname);
        const key = /^\/mine\/video\/assets\/(.+)$/.exec(url.pathname)?.[1];
        const chunk = /^\/viewer\/lib\/(.+)$/.exec(url.pathname)?.[1];
        if (chunk !== undefined && lib.has(chunk)) {
          res.writeHead(200, { "content-type": "application/octet-stream" });
          res.end(lib.get(chunk));
        } else if (url.pathname === "/viewer/frame") {
          res.writeHead(200, {
            "content-type": "text/html; charset=utf-8",
            "content-security-policy": STORY_CSP,
          });
          res.end(player);
        } else if (url.pathname === "/mine/video/story.json") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(content);
        } else if (key !== undefined) {
          void session.host.store.getAsset(key).then((asset) => {
            res.writeHead(asset === null ? 404 : 200, {
              "content-type": asset?.type ?? "text/plain",
            });
            res.end(asset?.bytes ?? "");
          });
        } else if (url.pathname === "/site.js") {
          res.writeHead(200, { "content-type": "text/javascript" });
          res.end(script);
        } else if (url.pathname === "/mine/video") {
          res.writeHead(200, { "content-type": "text/html" });
          res.end(
            `<!doctype html><meta charset="utf-8"><title>Your story</title><script type="module" src="/site.js"></script>`,
          );
        } else {
          res.writeHead(404);
          res.end();
        }
      });
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      local = path.join(root, "local.mp4");
      await exportVideo(session, { out: local });
    });

    after(() => {
      server.close();
    });

    for (const [name, launch] of [
      ["Chromium", launchChromium],
      ["WebKit", launchWebkit],
    ] as const) {
      void test(`in ${name}`, { timeout: 240_000 }, async (t) => {
        let browser: Browser;
        try {
          browser = await launch();
        } catch (e) {
          if (name === "Chromium") {
            throw e;
          }
          t.skip("Playwright's WebKit is not installed");
          return;
        }
        try {
          const tab = await browser.newPage({ acceptDownloads: true });
          await tab.goto(`${origin}/mine/video`);
          await tab.waitForFunction(() => "make" in window);
          requests.length = 0;
          const saved = tab.waitForEvent("download", { timeout: 200_000 });
          const made = tab.evaluate(() =>
            (window as unknown as { make: (p: string) => Promise<void> }).make(
              "/mine/video",
            ),
          );
          // The story is framed with the site's sandbox and nothing more.
          const frame = await tab.waitForSelector("iframe");
          assert.equal(await frame.getAttribute("sandbox"), STORY_SANDBOX);
          const download = await saved;
          await made;
          const file = path.join(
            out,
            `vizmode-video-${name.toLowerCase()}.mp4`,
          );
          await download.saveAs(file);
          assert.equal(download.suggestedFilename(), "notes-on-a-bowl.mp4");
          // The frame is gone, and asked for nothing but its own page.
          assert.equal(await tab.$("iframe"), null);
          // The player, its chunks, the content, and its narration,
          // from the page.
          assert.equal(requests[0], "/viewer/frame");
          assert.ok(requests.includes("/mine/video/story.json"));
          assert.ok(
            requests
              .slice(1)
              .every(
                (p) =>
                  p === "/mine/video/story.json" ||
                  p.startsWith("/viewer/lib/") ||
                  p.startsWith("/mine/video/assets/"),
              ),
            requests.join(" "),
          );
          assert.ok(
            requests.some((p) => p.startsWith("/viewer/lib/drawingannelid-")),
            requests.join(" "),
          );
          const statuses = await tab.evaluate(
            () =>
              (
                window as unknown as {
                  statuses: { fraction: number; stage: string }[];
                }
              ).statuses,
          );
          assert.ok(
            statuses.some((s) => s.stage === "drawing" && s.fraction > 0.3),
          );
          assert.equal(statuses.at(-1)?.fraction, 1);
          assert.ok(
            statuses.every(
              (s, i) => i === 0 || s.fraction >= statuses[i - 1]!.fraction,
            ),
            "progress only grows",
          );

          // Its streams: the picture, the sound and the captions, as long
          // as the story plays.
          const info = await probe(file);
          const [video, audio, text] = info.streams;
          assert.deepEqual(
            info.streams.map((s) => s.codec_name),
            ["h264", "aac", "mov_text"],
          );
          assert.equal(video!.profile, "High");
          assert.deepEqual([video!.width, video!.height], [1920, 1080]);
          // Playwright's WebKit build flags its H.264 as full range, which
          // ffmpeg names yuvj420p; Safari itself (26.4) writes yuv420p.
          assert.ok(
            video!.pix_fmt === "yuv420p" ||
              (name === "WebKit" && video!.pix_fmt === "yuvj420p"),
            `pixels in ${video!.pix_fmt}`,
          );
          assert.equal(video!.color_primaries, "bt709");
          assert.equal(video!.r_frame_rate, "30/1");
          assert.equal(Number(video!.nb_frames), plan.frames);
          assert.deepEqual([audio!.sample_rate, audio!.channels], ["48000", 2]);
          assert.ok(text !== undefined);
          assert.ok(
            Math.abs(Number(info.format.duration) - plan.duration) < 1 / 30,
            `${info.format.duration} s against ${plan.duration} s`,
          );
          assert.ok(Math.abs(Number(audio!.duration) - plan.duration) < 0.01);
          assert.equal(info.format.tags?.["title"], "Notes on a bowl");
          assert.equal(
            info.format.tags?.["comment"],
            "A curve, two notes and a hum.",
          );

          // The captions, cue for cue as the local video has them.
          const { stdout: captions } = await run(ffmpeg!, [
            ...[
              "-v",
              "error",
              "-i",
              file,
              "-map",
              "0:s",
              "-f",
              "srt",
              "pipe:1",
            ],
          ]);
          assert.equal(captions.trim(), srt(plan.cues).trim());

          // The voice, at its own full level in both ears, where each line
          // is spoken, and silence before the first.
          const pcm = await samples(file);
          const first = plan.narration[0]!;
          assert.ok(
            level(pcm, 440, 0, first.at - 0.05) < 0.002,
            "silent before the first line",
          );
          const spoken = level(pcm, 440, first.at + 0.1, first.end - 0.1);
          assert.ok(
            Math.abs(spoken / VOICE - 1) < 0.05,
            `the voice at ${(spoken / VOICE).toFixed(3)} of its own level`,
          );
          // Each note from its word, the voice keeping its level under it.
          const [c5, e5] = plan.notes;
          for (const [note, f] of [
            [c5!, 523.25],
            [e5!, 659.26],
          ] as const) {
            const quiet = level(pcm, f, note.start - 0.3, note.start - 0.05);
            const heard = level(pcm, f, note.start + 0.05, note.start + 0.3);
            assert.ok(
              heard > 0.03 && heard > 20 * quiet,
              `${note.label}: ${quiet} then ${heard}`,
            );
          }
          const voiceBefore = level(pcm, 440, c5!.start - 0.3, c5!.start - 0.1);
          const voiceUnder = level(pcm, 440, c5!.start + 0.1, c5!.start + 0.3);
          assert.ok(
            Math.abs(voiceUnder / voiceBefore - 1) < 0.1,
            "the voice never dips",
          );
          // The Tone dips under the last line, and comes back after it.
          const last = plan.narration.at(-1)!;
          const under = level(pcm, 300, last.at + 0.1, last.end - 0.1);
          const after = level(pcm, 300, last.end + 0.3, plan.duration - 0.05);
          assert.ok(
            after > 0.02,
            `the Tone at ${after} after the last line, which ends ${(plan.duration - last.end).toFixed(2)} s before the story`,
          );
          assert.ok(
            Math.abs(under / after - DUCK) < 0.1,
            `the Tone at ${(under / after).toFixed(2)} of itself under a line`,
          );

          // The local server's video of the same story: the same sound to
          // the sample and level, and the same pictures.
          const theirs = await samples(local);
          for (const line of plan.narration) {
            const from = Math.round((line.at - 0.2) * 48_000);
            const mine = onset(pcm, from);
            assert.ok(
              Math.abs(mine - Math.round(line.at * 48_000)) <= 48 &&
                Math.abs(mine - onset(theirs, from)) <= 2,
              `${line.beat}/${line.line} begins at sample ${mine}; the local video's at ${onset(theirs, from)}; the plan's at ${Math.round(line.at * 48_000)}`,
            );
          }
          const { stderr } = await run(ffmpeg!, [
            ...[
              "-i",
              file,
              "-i",
              local,
              "-lavfi",
              "[0:v][1:v]ssim",
              "-f",
              "null",
              "-",
            ],
          ]);
          const ssim = Number(/All:([\d.]+)/.exec(stderr)?.[1]);
          assert.ok(ssim > 0.99, `SSIM ${ssim} against the local video`);

          // A contact sheet, to look at.
          await run(ffmpeg!, [
            ...["-v", "error", "-y", "-i", file],
            ...[
              "-vf",
              `fps=${(12 / plan.duration).toFixed(4)},scale=480:-1,tile=4x3`,
            ],
            ...[
              "-frames:v",
              "1",
              path.join(out, `vizmode-video-${name.toLowerCase()}-sheet.png`),
            ],
          ]);
        } finally {
          await browser.close();
        }
      });
    }
  },
);
