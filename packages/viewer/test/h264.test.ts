import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  AvcSamples,
  NAL,
  annexB,
  avcConfig,
  lengthPrefixed,
  nalType,
} from "../src/video/h264.ts";

const hex = (s: string) => Uint8Array.from(Buffer.from(s, "hex"));

/**
 * Parameter sets real encoders gave for 1080p, with the avcC each gave
 * beside them: VideoToolbox's High (Safari on a Mac), Chrome's High, and
 * the iOS Simulator's Constrained Baseline.
 */
const ENCODERS = {
  apple: {
    sps: hex("27640028ac56501e0089f950"),
    pps: hex("28ee3cb0"),
    avcC: hex("01640028ffe1000c27640028ac56501e0089f95001000428ee3cb0fdf8f800"),
  },
  chrome: {
    sps: hex("27640028ac56501e0089f966a021a02040"),
    pps: hex("28ee3cb0"),
    avcC: hex(
      "01640028ffe1001127640028ac56501e0089f966a021a0204001000428ee3cb0fdf8f800",
    ),
  },
  simulator: {
    sps: hex("2742e028a9180f0044fcb80b502020230ad7bdf010"),
    pps: hex("28de09c8"),
    avcC: hex(
      "0142e028ffe100152742e028a9180f0044fcb80b502020230ad7bdf01001000428de09c8",
    ),
  },
};

const IDR = hex("6588840021fff0");
const SLICE = hex("419a2238");
const SEI = hex("06050d0387f44ecd0a4bdca1943ac3d4");

/** Units as an encoder writes them in Annex B, four-byte start codes. */
function frame(...units: Uint8Array[]): Uint8Array {
  return Uint8Array.from(units.flatMap((u) => [0, 0, 0, 1, ...u]));
}

void suite("annexB", () => {
  void test("splits on three- and four-byte start codes", () => {
    const bytes = Uint8Array.from([
      0,
      0,
      0,
      1,
      ...ENCODERS.apple.sps,
      0,
      0,
      1,
      ...ENCODERS.apple.pps,
      0,
      0,
      0,
      1,
      ...IDR,
    ]);
    assert.deepEqual(annexB(bytes), [
      ENCODERS.apple.sps,
      ENCODERS.apple.pps,
      IDR,
    ]);
  });

  void test("drops the zero bytes trailing a unit", () => {
    const bytes = Uint8Array.from([
      0,
      0,
      1,
      ...SLICE,
      0,
      0,
      0,
      0,
      0,
      1,
      ...SEI,
    ]);
    assert.deepEqual(annexB(bytes), [SLICE, SEI]);
  });

  void test("refuses MP4's own form, lengths in place of start codes", () => {
    assert.throws(
      () => annexB(lengthPrefixed([SEI, IDR])),
      /not Annex B H\.264/,
    );
  });

  void test("refuses a unit whose header's forbidden bit is set", () => {
    assert.throws(
      () => annexB(Uint8Array.from([0, 0, 0, 1, 0xe5, 1, 2])),
      /malformed NAL unit/,
    );
  });
});

void suite("avcConfig", () => {
  for (const [name, e] of Object.entries(ENCODERS)) {
    void test(`writes the avcC ${name}'s encoder writes`, () => {
      assert.deepEqual(avcConfig(e.sps, e.pps), e.avcC);
    });
  }

  void test("refuses what aren't parameter sets", () => {
    assert.throws(
      () => avcConfig(IDR, ENCODERS.apple.pps),
      /parameter sets are not H\.264's/,
    );
  });
});

void suite("AvcSamples", () => {
  const { sps, pps } = ENCODERS.apple;

  void test("keeps each frame's picture after its length, the parameter sets in the config", () => {
    const track = new AvcSamples();
    track.add(frame(hex("0910"), sps, pps, SEI, IDR), true, 0, 1000);
    track.add(frame(SLICE), false, 1000, 1000);
    assert.deepEqual(track.config(), ENCODERS.apple.avcC);
    assert.deepEqual(
      track.samples.map((s) => [s.time, s.key]),
      [
        [0, true],
        [1000, false],
      ],
    );
    assert.deepEqual(track.samples[0]!.data, lengthPrefixed([SEI, IDR]));
    assert.deepEqual(track.samples[1]!.data, lengthPrefixed([SLICE]));
  });

  void test("keeps frames in the order they come, which is the order they decode", () => {
    const track = new AvcSamples();
    for (const [time, key] of [
      [0, true],
      [4000, false],
      [2000, false],
      [1000, false],
    ] as const) {
      track.add(frame(...(key ? [sps, pps, IDR] : [SLICE])), key, time, 1000);
    }
    assert.deepEqual(
      track.samples.map((s) => s.time),
      [0, 4000, 2000, 1000],
    );
  });

  void test("accepts a later keyframe repeating the same parameter sets", () => {
    const track = new AvcSamples();
    track.add(frame(sps, pps, IDR), true, 0, 1000);
    track.add(frame(sps, pps, IDR), true, 1000, 1000);
    assert.equal(track.samples.length, 2);
  });

  void test("refuses parameter sets that change partway through", () => {
    const track = new AvcSamples();
    track.add(frame(sps, pps, IDR), true, 0, 1000);
    assert.throws(
      () => track.add(frame(ENCODERS.chrome.sps, pps, IDR), true, 1000, 1000),
      /changed its settings partway/,
    );
  });

  void test("refuses a start that isn't a keyframe", () => {
    assert.throws(
      () => new AvcSamples().add(frame(SLICE), false, 0, 1000),
      /began without a keyframe/,
    );
  });

  void test("refuses a keyframe with no IDR picture, or no parameter sets", () => {
    assert.throws(
      () => new AvcSamples().add(frame(sps, pps, SLICE), true, 0, 1000),
      /keyframe a player can't start from/,
    );
    assert.throws(
      () => new AvcSamples().add(frame(IDR), true, 0, 1000),
      /keyframe a player can't start from/,
    );
  });

  void test("refuses a frame with no picture in it", () => {
    const track = new AvcSamples();
    track.add(frame(sps, pps, IDR), true, 0, 1000);
    assert.throws(
      () => track.add(frame(SEI), false, 1000, 1000),
      /a frame with no picture/,
    );
  });

  void test("has no config before a keyframe", () => {
    assert.throws(() => new AvcSamples().config(), /no parameter sets/);
  });
});

void suite("nalType", () => {
  void test("reads the low five bits of the header", () => {
    assert.equal(nalType(IDR), NAL.idr);
    assert.equal(nalType(ENCODERS.apple.sps), NAL.sps);
    assert.equal(nalType(SLICE), NAL.slice);
  });
});
