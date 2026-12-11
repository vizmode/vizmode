/**
 * A fake ElevenLabs on this computer, for the end-to-end tests: a local
 * server answers `stream/with-timestamps` as ElevenLabs does, so the
 * server under test runs its real speech client, queue and cache with
 * no request leaving the machine. Point a server at it with
 * `VIZMODE_ELEVENLABS_URL` and the key {@link FAKE_KEY}.
 *
 * Its answer has the real endpoint's shape (notebooks/foundations.md):
 * lines of JSON, each with a piece of MP3 as base64, alignment on only
 * some of them and empty on one, character times absolute within the
 * request. The audio is MPEG-1 Layer III, 44.1 kHz, 128 kb/s as asked
 * for, silent and as long as the line takes the voice to say: about 2.9
 * words a second, with a pause after punctuation.
 */

import http from "node:http";
import type { AddressInfo } from "node:net";

/** The only key the fake voice takes. A real one never reaches it. */
export const FAKE_KEY = "a-key-only-the-fake-voice-takes";

/** A line the fake voice was asked to say. */
export interface Spoken {
  readonly voice: string;
  readonly model: string;
  readonly text: string;
}

export interface FakeVoice {
  /** Where it answers, for `VIZMODE_ELEVENLABS_URL`. */
  readonly url: string;
  /** Every line it said, in order. */
  readonly spoken: readonly Spoken[];
  /**
   * Whether it refuses each line, as ElevenLabs refuses a request it
   * won't take (400), which is not tried again: the line has no voice.
   */
  refusing: boolean;
  /**
   * Whether it stalls each line, as a request that hangs: "silent"
   * sends nothing at all, "headers" sends its answer's headers and then
   * nothing. It holds the request open until the caller gives up.
   */
  stalling: false | "silent" | "headers";
  /** How long it waits between the pieces of its answer, in ms: 0 unless set. */
  pace: number;
  /**
   * Holds every answer, to lines asked already and lines asked later,
   * sending nothing, until {@link release}: a voice slow to come, as
   * ElevenLabs and the storing after it are on a slow day. It comes when
   * a test says, not after a time, so the test asserts what happens
   * before it comes and after, however busy the machine (#210).
   */
  hold(): void;
  /** Lets the held answers go, as `refusing` and `stalling` then say. */
  release(): void;
  close(): Promise<void>;
}

/** Starts a fake voice on a free port of 127.0.0.1. */
export async function fakeVoice(): Promise<FakeVoice> {
  const spoken: Spoken[] = [];
  const controls: {
    refusing: boolean;
    stalling: FakeVoice["stalling"];
    pace: number;
  } = {
    refusing: false,
    stalling: false,
    pace: 0,
  };
  /** The pieces of answers paced by `pace`, let go when the voice closes. */
  const pending = new Set<ReturnType<typeof setTimeout>>();
  /** Answers held until `release`, or null when none are held. */
  let held: (() => void)[] | null = null;
  const server = http.createServer((req, res) => {
    const m =
      /^\/v1\/text-to-speech\/([^/]+)\/stream\/with-timestamps(?:\?|$)/.exec(
        req.url ?? "",
      );
    if (req.method !== "POST" || m === null) {
      res.writeHead(404).end("the fake voice answers only with-timestamps");
      return;
    }
    if (req.headers["xi-api-key"] !== FAKE_KEY) {
      res.writeHead(401).end("the fake voice takes only its own key");
      return;
    }
    const body: Buffer[] = [];
    req.on("data", (b: Buffer) => body.push(b));
    req.on("end", () => {
      const asked = JSON.parse(Buffer.concat(body).toString("utf8")) as {
        text: string;
        model_id: string;
        voice_settings?: { speed?: number };
      };
      spoken.push({
        voice: decodeURIComponent(m[1]!),
        model: asked.model_id,
        text: asked.text,
      });
      const reply = () => {
        if (controls.stalling === "headers") {
          res.writeHead(200, { "content-type": "application/json" });
          res.flushHeaders();
          return;
        }
        if (controls.stalling === "silent") {
          return;
        }
        if (controls.refusing) {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(
            JSON.stringify({
              detail: { status: "invalid_request", message: "refused" },
            }),
          );
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        const pieces = answer(asked.text, asked.voice_settings?.speed);
        const pace = controls.pace;
        if (pace === 0) {
          for (const chunk of pieces) {
            res.write(`${JSON.stringify(chunk)}\n`);
          }
          res.end();
          return;
        }
        // A piece now, then one every `pace` ms, as a slow stream.
        res.flushHeaders();
        const next = (i: number) => {
          if (res.destroyed) {
            return;
          }
          if (i === pieces.length) {
            res.end();
            return;
          }
          res.write(`${JSON.stringify(pieces[i])}\n`);
          const timer = setTimeout(() => {
            pending.delete(timer);
            next(i + 1);
          }, pace);
          pending.add(timer);
        };
        next(0);
      };
      if (held !== null) {
        held.push(() => {
          // Asked by a server gone since, it answers no one.
          if (!res.destroyed) {
            reply();
          }
        });
      } else {
        reply();
      }
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    spoken,
    get refusing() {
      return controls.refusing;
    },
    set refusing(on: boolean) {
      controls.refusing = on;
    },
    get pace() {
      return controls.pace;
    },
    set pace(ms: number) {
      controls.pace = ms;
    },
    get stalling() {
      return controls.stalling;
    },
    set stalling(how: FakeVoice["stalling"]) {
      controls.stalling = how;
    },
    hold: () => {
      held ??= [];
    },
    release: () => {
      const answers = held ?? [];
      held = null;
      for (const answer of answers) {
        answer();
      }
    },
    close: () =>
      new Promise<void>((r) => {
        held = null;
        for (const timer of pending) {
          clearTimeout(timer);
        }
        pending.clear();
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

/**
 * When the fake voice says each character of `text`, as its answer
 * times them: about 2.9 words a second, which is about 16 characters a
 * second, with a pause after punctuation; and when it is done.
 */
export function fakeTiming(
  text: string,
  speed = 1,
): { starts: number[]; ends: number[]; end: number } {
  const starts: number[] = [];
  const ends: number[] = [];
  let t = 0.05;
  for (const c of Array.from(text)) {
    const d = (/[.,;:!?]/.test(c) ? 0.25 : 0.062) / speed;
    starts.push(round(t));
    ends.push(round(t + d));
    t += d;
  }
  return { starts, ends, end: t };
}

interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/**
 * The lines of the answer: the audio in three pieces, the first
 * carrying the first half of the alignment, the second an empty one,
 * the third the rest, as the real endpoint spreads it.
 */
function answer(
  text: string,
  speed = 1,
): { audio_base64: string; alignment: Alignment | null }[] {
  const chars = Array.from(text);
  const { starts, ends, end: t } = fakeTiming(text, speed);
  const audio = silence(t + 0.15);
  const third = Math.ceil(audio.length / FRAME / 3) * FRAME;
  const half = Math.ceil(chars.length / 2);
  const part = (from: number, to: number): Alignment => ({
    characters: chars.slice(from, to),
    character_start_times_seconds: starts.slice(from, to),
    character_end_times_seconds: ends.slice(from, to),
  });
  return [
    {
      audio_base64: base64(audio.subarray(0, third)),
      alignment: part(0, half),
    },
    {
      audio_base64: base64(audio.subarray(third, 2 * third)),
      alignment: part(0, 0),
    },
    {
      audio_base64: base64(audio.subarray(2 * third)),
      alignment: part(half, chars.length),
    },
  ].filter((c) => c.audio_base64 !== "" || c.alignment.characters.length > 0);
}

/**
 * Bytes in a frame of MPEG-1 Layer III at 128 kb/s and 44.1 kHz with no
 * padding: 144 × 128000 / 44100, rounded down.
 */
const FRAME = 417;
/** Samples a frame holds. */
const SAMPLES = 1152;

/**
 * Silent MP3, at least `seconds` long: frames whose header says mono,
 * 128 kb/s, 44.1 kHz, no CRC, and whose side information and main data
 * are all zero, which decodes to silence.
 */
function silence(seconds: number): Uint8Array {
  const frames = Math.ceil((seconds * 44100) / SAMPLES);
  const out = new Uint8Array(frames * FRAME);
  for (let i = 0; i < frames; i++) {
    out.set([0xff, 0xfb, 0x90, 0xc4], i * FRAME);
  }
  return out;
}

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

function round(s: number): number {
  return Math.round(s * 1000) / 1000;
}
