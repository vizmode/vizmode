import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { audioSpecificConfig, primingFrom } from "../src/video/encode.ts";
import type { Mp4Input, Mp4Sample } from "../src/video/mp4.ts";
import { mp4 } from "../src/video/mp4.ts";

void suite("audioSpecificConfig", () => {
  void test("takes Chrome's config as it is, and Safari's out of its ES descriptor", () => {
    const asc = Uint8Array.from([0x11, 0x90]);
    assert.deepEqual(audioSpecificConfig(asc), asc);
    // What Safari 26.4's AudioEncoder gave as its description.
    const safari = Uint8Array.from(
      Buffer.from(
        "038080802200000004808080144014001800000000000000000005808080021190068080800102",
        "hex",
      ),
    );
    assert.deepEqual(audioSpecificConfig(safari), asc);
  });
});

void suite("primingFrom", () => {
  // Recorded 2026-12-12 on this project's Mac (#216, notebooks/ci.md):
  // a click at sample 4096 of 8192, encoded at 48 kHz stereo 160 kb/s.
  // Each engine gave 11 AAC frames and decoded them to 11 × 1024
  // samples, the click coming back at 6208.
  const recorded = { at: 4096, chunks: 11, decoded: 11_264, found: 6208 };

  void test("reads AudioToolbox's 2112 in Chrome for Testing 159", () => {
    assert.equal(primingFrom({ ...recorded, peak: 0.615 }), 2112);
  });

  void test("reads 2112 in WebKit 2388, and in 2359 decoding the config the file carries", () => {
    // Both builds heard the click alike, at 0.578.
    assert.equal(primingFrom({ ...recorded, peak: 0.578 }), 2112);
  });

  void test("reads the same in a longer sound fed in blocks, as the story's is", () => {
    // A click at 9600 of a second, fed 16 × 1024 samples at a time: Chrome
    // gave 50 frames, WebKit (both builds) 49, each heard at 11712.
    const long = { at: 9600, found: 11_712, peak: 0.61 };
    assert.equal(primingFrom({ ...long, chunks: 50, decoded: 51_200 }), 2112);
    assert.equal(primingFrom({ ...long, chunks: 49, decoded: 50_176 }), 2112);
  });

  void test("counts what a decoder trims before the click as priming", () => {
    // A decoder that dropped the 2112 itself would hear the click where
    // it went in, and give back 2112 samples fewer than the frames hold.
    assert.equal(
      primingFrom({
        ...recorded,
        decoded: 11_264 - 2112,
        found: 4096,
        peak: 0.6,
      }),
      2112,
    );
  });

  void test("reads nothing where the decoder gave nothing back", () => {
    // WebKit 2359 decoding with its encoder's own description: an
    // EncodingError, no samples, no click.
    assert.equal(
      primingFrom({ at: 4096, chunks: 11, decoded: 0, found: -1, peak: 0 }),
      null,
    );
  });

  void test("reads nothing that is not a priming an AAC encoder has", () => {
    assert.equal(primingFrom({ ...recorded, found: 4000, peak: 0.6 }), null);
    assert.equal(primingFrom({ ...recorded, found: 9000, peak: 0.6 }), null);
    assert.equal(
      primingFrom({ ...recorded, decoded: 12_288, peak: 0.6 }),
      null,
    );
  });
});

/** A box as read back: its type, where its body lies, and its children. */
interface Box {
  readonly type: string;
  readonly start: number;
  readonly end: number;
}

const CONTAINERS = new Set([
  "moov",
  "trak",
  "mdia",
  "minf",
  "stbl",
  "dinf",
  "edts",
  "udta",
  "ilst",
]);

/** Every box in the file, by its path ("moov/trak/tkhd"), in order. */
function read(bytes: Uint8Array): Map<string, Box[]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const found = new Map<string, Box[]>();
  const walk = (from: number, to: number, path: string) => {
    let at = from;
    while (at < to) {
      const size = view.getUint32(at);
      assert.ok(size >= 8 && at + size <= to, `a box at ${at} fits its parent`);
      const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
      const here = path === "" ? type : `${path}/${type}`;
      const box = { type, start: at + 8, end: at + size };
      found.set(here, [...(found.get(here) ?? []), box]);
      if (CONTAINERS.has(type)) {
        walk(at + 8, at + size, here);
      } else if (type === "meta") {
        walk(at + 12, at + size, here);
      }
      at += size;
    }
  };
  walk(0, bytes.length, "");
  return found;
}

function u32s(bytes: Uint8Array, box: Box, from: number, count: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  return Array.from({ length: count }, (_, i) =>
    view.getUint32(box.start + from + 4 * i),
  );
}

function sample(time: number, size: number, key: boolean): Mp4Sample {
  return {
    data: new Uint8Array(size).fill(time % 251),
    time,
    duration: 1000,
    key,
  };
}

/** Three seconds of video at 2 fps, sound, and two captions. */
function story(): Mp4Input {
  return {
    video: {
      width: 640,
      height: 360,
      timescale: 2000,
      config: new Uint8Array([1, 0x64, 0, 0x1f, 0xff, 0xe0, 0]),
      samples: Array.from({ length: 6 }, (_, k) =>
        sample(k * 1000, 100 + k, k % 4 === 0),
      ),
    },
    audio: {
      sampleRate: 48_000,
      channels: 2,
      config: new Uint8Array([0x11, 0x90]),
      bitrate: 160_000,
      priming: 2112,
      length: 3 * 48_000,
      samples: Array.from({ length: 145 }, (_, i) => ({
        data: new Uint8Array(6).fill(7),
        time: i * 1024,
        duration: 1024,
        key: true,
      })),
    },
    captions: [
      { start: 0.5, end: 1.25, text: "A first  line,\nwrapped." },
      { start: 2, end: 3, text: "Ünïcode — too." },
    ],
    title: "A story",
    description: "What it shows.",
  };
}

void suite("mp4", () => {
  void test("puts the index before the media, so it plays as it downloads", () => {
    const boxes = read(mp4(story()));
    const top = [...boxes.keys()].filter((k) => !k.includes("/"));
    assert.deepEqual(top, ["ftyp", "moov", "mdat"]);
    assert.equal(boxes.get("moov/trak")?.length, 3);
  });

  void test("every chunk offset points at its samples' bytes", () => {
    const input = story();
    const bytes = mp4(input);
    const boxes = read(bytes);
    const stco = boxes.get("moov/trak/mdia/minf/stbl/stco")!;
    const stsc = boxes.get("moov/trak/mdia/minf/stbl/stsc")!;
    const tracks = [
      input.video.samples.map((s) => s.data),
      input.audio!.samples.map((s) => s.data),
    ];
    for (const [t, samples] of tracks.entries()) {
      const [count] = u32s(bytes, stco[t]!, 4, 1);
      const offsets = u32s(bytes, stco[t]!, 8, count!);
      const [rows] = u32s(bytes, stsc[t]!, 4, 1);
      const table = u32s(bytes, stsc[t]!, 8, 3 * rows!);
      let next = 0;
      offsets.forEach((offset, c) => {
        // The row in force for this chunk is the last starting at or before it.
        let perChunk = 0;
        for (let r = 0; r < rows!; r++) {
          if (table[3 * r]! <= c + 1) {
            perChunk = table[3 * r + 1]!;
          }
        }
        let at = offset;
        for (let i = 0; i < perChunk; i++) {
          const want = samples[next++]!;
          assert.deepEqual(bytes.subarray(at, at + want.length), want);
          at += want.length;
        }
      });
      assert.equal(next, samples.length, `track ${t} lays out every sample`);
    }
  });

  void test("skips the encoder's priming and stops where the sound does", () => {
    const bytes = mp4(story());
    const elst = read(bytes).get("moov/trak/edts/elst")!;
    assert.equal(elst.length, 1, "only the sound needs an edit");
    const [entries, duration, start] = u32s(bytes, elst[0]!, 4, 3);
    assert.equal(entries, 1);
    assert.equal(start, 2112);
    // Three seconds in the movie's milliseconds, not the padded frames'.
    assert.equal(duration, 3000);
  });

  void test("marks keyframes, and times frames end to end", () => {
    const bytes = mp4(story());
    const boxes = read(bytes);
    const stss = boxes.get("moov/trak/mdia/minf/stbl/stss")!;
    const [n] = u32s(bytes, stss[0]!, 4, 1);
    assert.deepEqual(u32s(bytes, stss[0]!, 8, n!), [1, 5]);
    const stts = boxes.get("moov/trak/mdia/minf/stbl/stts")!;
    assert.deepEqual(u32s(bytes, stts[0]!, 4, 3), [1, 6, 1000]);
  });

  void test("keeps frames in decode order, offsetting each to when it shows", () => {
    // I0 P3 B1 B2, as an encoder that reorders gives them: the file must
    // store them so, or the B frames decode before the P they lean on.
    const input = story();
    const bytes = mp4({
      video: {
        ...input.video,
        samples: [0, 3000, 1000, 2000].map((t, i) =>
          sample(t, 100 + i, i === 0),
        ),
      },
    });
    const boxes = read(bytes);
    const stbl = "moov/trak/mdia/minf/stbl";
    const stsz = boxes.get(`${stbl}/stsz`)![0]!;
    assert.deepEqual(u32s(bytes, stsz, 8, 5), [4, 100, 101, 102, 103]);
    const ctts = boxes.get(`${stbl}/ctts`)![0]!;
    // Decode times 0, 1000, 2000, 3000, shifted a frame so none shows
    // before it decodes: offsets 1000, 3000, 0, 0.
    assert.deepEqual(u32s(bytes, ctts, 4, 7), [3, 1, 1000, 1, 3000, 2, 0]);
    const elst = boxes.get("moov/trak/edts/elst")![0]!;
    const [, , start] = u32s(bytes, elst, 4, 3);
    assert.equal(start, 1000, "the track starts where its first frame shows");
  });

  void test("writes captions as timed text, with empty samples between", () => {
    const bytes = mp4(story());
    const boxes = read(bytes);
    const stsd = boxes.get("moov/trak/mdia/minf/stbl/stsd")![2]!;
    assert.equal(
      String.fromCharCode(...bytes.subarray(stsd.start + 12, stsd.start + 16)),
      "tx3g",
    );
    const hdlr = boxes.get("moov/trak/mdia/hdlr")![2]!;
    assert.equal(
      String.fromCharCode(...bytes.subarray(hdlr.start + 8, hdlr.start + 12)),
      "sbtl",
    );
    const stts = boxes.get("moov/trak/mdia/minf/stbl/stts")![2]!;
    const [runs] = u32s(bytes, stts, 4, 1);
    // A gap, a caption, a gap of the same length, a caption, in
    // milliseconds, equal neighbors sharing a run.
    assert.deepEqual(
      u32s(bytes, stts, 8, 2 * runs!),
      [1, 500, 2, 750, 1, 1000],
    );
    const stco = boxes.get("moov/trak/mdia/minf/stbl/stco")![2]!;
    const [chunks] = u32s(bytes, stco, 4, 1);
    const offsets = u32s(bytes, stco, 8, chunks!);
    const view = new DataView(bytes.buffer);
    const texts: string[] = [];
    const stsz = boxes.get("moov/trak/mdia/minf/stbl/stsz")![2]!;
    const sizes = u32s(bytes, stsz, 12, 4);
    // The samples, read in order from their chunks.
    const stsc = boxes.get("moov/trak/mdia/minf/stbl/stsc")![2]!;
    const [rows] = u32s(bytes, stsc, 4, 1);
    const table = u32s(bytes, stsc, 8, 3 * rows!);
    let s = 0;
    offsets.forEach((offset, c) => {
      let per = 0;
      for (let r = 0; r < rows!; r++) {
        if (table[3 * r]! <= c + 1) {
          per = table[3 * r + 1]!;
        }
      }
      let at = offset;
      for (let i = 0; i < per; i++, s++) {
        const length = view.getUint16(at);
        assert.equal(length + 2, sizes[s]);
        texts.push(
          new TextDecoder().decode(bytes.subarray(at + 2, at + 2 + length)),
        );
        at += sizes[s]!;
      }
    });
    assert.deepEqual(texts, [
      "",
      "A first line, wrapped.",
      "",
      "Ünïcode — too.",
    ]);
  });

  void test("names the story where players look", () => {
    const bytes = mp4(story());
    const text = new TextDecoder("latin1").decode(bytes.subarray(0, 4000));
    assert.ok(text.includes("©nam"));
    assert.ok(text.includes("A story"));
    assert.ok(text.includes("What it shows."));
  });

  void test("leaves out what a story lacks", () => {
    const {
      audio: _a,
      captions: _c,
      title: _t,
      description: _d,
      ...bare
    } = story();
    const boxes = read(mp4(bare));
    assert.equal(boxes.get("moov/trak")?.length, 1);
    assert.equal(boxes.get("moov/udta"), undefined);
  });

  void test("refuses samples not timed in whole units", () => {
    const input = story();
    assert.throws(
      () =>
        mp4({
          ...input,
          video: {
            ...input.video,
            samples: [{ ...input.video.samples[0]!, duration: 0.5 }],
          },
        }),
      /whole units/,
    );
  });
});
