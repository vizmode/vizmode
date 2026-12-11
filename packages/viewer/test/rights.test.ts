/**
 * A published story's video rights, written into a finished MP4
 * (video/rights.ts): read back by box, by ffprobe as tools read them,
 * and played through by ffmpeg, so every moved chunk offset still finds
 * its samples. The ffmpeg checks are skipped where it isn't installed.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { mp4 } from "../src/video/mp4.ts";
import { withRights } from "../src/video/rights.ts";
import { tempDirSync } from "../../host-local/test/temp.ts";

const RIGHTS = {
  artist: "Ada Lovelace",
  copyright:
    "© 2026 Ada Lovelace. Licensed under CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0/",
  license: "https://creativecommons.org/licenses/by-sa/4.0/",
};

function has(command: string): boolean {
  try {
    execFileSync(command, ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const ffmpeg = has("ffmpeg") && has("ffprobe");

/** The tags ffprobe reads from a file, by name. */
function probe(file: string): Record<string, string> {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format_tags", "-of", "json", file],
    { encoding: "utf8" },
  );
  return (JSON.parse(out) as { format: { tags: Record<string, string> } })
    .format.tags;
}

/** Each sample's bytes as an MP4's index finds them, track by track. */
function samples(bytes: Uint8Array): Uint8Array[][] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Uint8Array[][] = [];
  const walk = (from: number, to: number) => {
    let at = from;
    while (at < to) {
      const size = view.getUint32(at);
      const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      if (["moov", "trak", "mdia", "minf"].includes(type)) {
        walk(at + 8, at + size);
      } else if (type === "stbl") {
        out.push(track(at + 8, at + size));
      }
      at += size;
    }
  };
  const track = (from: number, to: number): Uint8Array[] => {
    const box: Record<string, number> = {};
    for (let at = from; at < to; at += view.getUint32(at)) {
      box[String.fromCharCode(...bytes.subarray(at + 4, at + 8))] = at + 8;
    }
    const stsz = box["stsz"]!;
    const fixed = view.getUint32(stsz + 4);
    const n = view.getUint32(stsz + 8);
    const sizes = Array.from({ length: n }, (_, i) =>
      fixed === 0 ? view.getUint32(stsz + 12 + 4 * i) : fixed,
    );
    const stco = box["stco"]!;
    const chunks = view.getUint32(stco + 4);
    const stsc = box["stsc"]!;
    const rows = view.getUint32(stsc + 4);
    const per = (c: number) => {
      let k = 0;
      for (let r = 0; r < rows; r++) {
        if (view.getUint32(stsc + 8 + 12 * r) <= c + 1) {
          k = view.getUint32(stsc + 12 + 12 * r);
        }
      }
      return k;
    };
    const found: Uint8Array[] = [];
    for (let c = 0, s = 0; c < chunks; c++) {
      let at = view.getUint32(stco + 8 + 4 * c);
      for (let i = 0; i < per(c) && s < n; i++, s++) {
        found.push(bytes.subarray(at, at + sizes[s]!));
        at += sizes[s]!;
      }
    }
    return found;
  };
  walk(0, bytes.length);
  return out;
}

function made(): Uint8Array {
  return mp4({
    video: {
      width: 640,
      height: 360,
      timescale: 2000,
      config: new Uint8Array([1, 0x64, 0, 0x1f, 0xff, 0xe0, 0]),
      samples: Array.from({ length: 6 }, (_, k) => ({
        data: new Uint8Array(100 + k).fill(k + 1),
        time: k * 1000,
        duration: 1000,
        key: k % 4 === 0,
      })),
    },
    captions: [{ start: 0.5, end: 1.25, text: "A line." }],
    title: "A story",
    description: "What it shows.",
  });
}

void suite("a video's rights", () => {
  void test("are written beside its title, every sample still where its index says", () => {
    const before = made();
    const after = withRights(before, RIGHTS);
    assert.ok(after.length > before.length);
    assert.deepEqual(samples(after), samples(before));
    const text = new TextDecoder("latin1").decode(after);
    for (const tag of ["©ART", "cprt", "----", "LICENSE", "©nam", "©cmt"]) {
      assert.ok(text.includes(tag), tag);
    }
  });

  void test("written again, replace what it said rather than adding to it", () => {
    const twice = withRights(withRights(made(), RIGHTS), {
      ...RIGHTS,
      artist: "Grace",
    });
    const text = new TextDecoder("latin1").decode(twice);
    assert.equal(text.split("©ART").length, 2, "one artist");
    assert.ok(text.includes("Grace"));
    assert.ok(!text.includes("Ada Lovelace\u0000"));
    assert.equal(text.split("LICENSE").length, 2, "one license tag");
  });

  void test("nothing to say leaves the file as it was", () => {
    const file = made();
    assert.equal(withRights(file, {}), file);
  });

  void test(
    "ffprobe reads them, and ffmpeg plays the file through",
    { skip: !ffmpeg && "ffmpeg is not installed" },
    () => {
      const dir = tempDirSync("vizmode-rights-");
      try {
        const source = path.join(dir, "source.mp4");
        execFileSync("ffmpeg", [
          "-v",
          "error",
          "-f",
          "lavfi",
          "-i",
          "testsrc=size=320x180:rate=10:duration=2",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=440:duration=2",
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-metadata",
          "title=A story",
          "-movflags",
          "+faststart",
          source,
        ]);
        const file = path.join(dir, "licensed.mp4");
        fs.writeFileSync(
          file,
          withRights(new Uint8Array(fs.readFileSync(source)), RIGHTS),
        );
        const tags = probe(file);
        assert.equal(tags["artist"], RIGHTS.artist);
        assert.equal(tags["copyright"], RIGHTS.copyright);
        assert.equal(tags["LICENSE"], RIGHTS.license);
        assert.equal(tags["title"], "A story", "what it said already stays");
        // Decoding every frame and sample fails on a chunk offset gone wrong.
        const errors = execFileSync(
          "ffmpeg",
          ["-v", "error", "-i", file, "-f", "null", "-"],
          { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
        );
        assert.equal(errors.trim(), "");
        const frames = execFileSync(
          "ffprobe",
          [
            "-v",
            "error",
            "-count_frames",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_frames",
            "-of",
            "csv=p=0",
            file,
          ],
          { encoding: "utf8" },
        );
        assert.equal(frames.trim(), "20");
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});
