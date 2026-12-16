/**
 * Speech from ElevenLabs, by plain `fetch`, so it runs the same on
 * every host. One request per line, streamed with character timing.
 *
 * Measured on this endpoint (notebooks/foundations.md): timings count
 * from the start of the request, alignment arrives on only some chunks
 * and some of those are empty, and a whole line lands in about a second.
 */

import type {
  Alignment,
  Pronunciation,
  Speech,
  SpeechContext,
  TTSProvider,
} from "./host.ts";
import { SpeechError, concurrencyOf } from "./speech.ts";

/**
 * How the service is reached. Which voice speaks, and on which model, is
 * no part of it: each request names its story's voice (SpeechContext's
 * `voice`, from the catalog, voices.ts).
 */
export interface ElevenLabsOptions {
  readonly apiKey: string;
  readonly fetch?: typeof fetch;
  /**
   * Where the service answers, ElevenLabs' own API unless given. The
   * end-to-end tests give a fake voice on this computer, so that no
   * test speaks through the real one.
   */
  readonly url?: string;
  /**
   * Whether a refusal's message repeats what ElevenLabs said, true
   * unless given. A host whose key is its own and not its user's gives
   * false: ElevenLabs' words can tell the account's remaining credits,
   * which are the host's business. Then only ElevenLabs' status code,
   * such as quota_exceeded, is repeated.
   */
  readonly echo?: boolean;
  /**
   * How long a request may go with nothing arriving before it has
   * failed, in ms: SPEECH_STALL_MS unless given. Tests give less.
   */
  readonly stall?: number;
  /**
   * Arms the stall deadline: calls `fire` once `ms` have passed, and
   * answers what disarms it. A timer of the wall clock's unless given;
   * a test gives one it passes itself, so that its deadline never runs
   * out while a loaded computer is slow elsewhere (notebooks/ci.md,
   * 2026-12-15).
   */
  readonly stallTimer?: StallTimer;
}

/** What arms a stall deadline (ElevenLabsOptions' stallTimer). */
export type StallTimer = (fire: () => void, ms: number) => () => void;

/** The stall deadline on the wall clock. */
const wallTimer: StallTimer = (fire, ms) => {
  const timer = setTimeout(fire, ms);
  return () => clearTimeout(timer);
};

/**
 * How long a request may go with nothing arriving from ElevenLabs,
 * neither its answer's headers nor another piece of its body, before
 * it has failed, in ms. The player waits for a line for as long as the
 * server says its voice is on its way, so a request that hangs, never
 * answering and never failing, would hold its beat forever: the server
 * must learn it failed, so the line plays with captions. It measures
 * silence, not length. A long line still streaming never trips it, and
 * ElevenLabs' first piece comes in about 0.2 s.
 */
export const SPEECH_STALL_MS = 20_000;

/**
 * A request given up after nothing arrived for the stall deadline
 * (SPEECH_STALL_MS). Not tried again at once, which would hold the line
 * as long again: it plays with captions, and the session voices it
 * again later, as any failure that may pass.
 */
export class SpeechStalled extends Error {
  constructor(ms: number) {
    super(
      `ElevenLabs sent nothing for ${Math.round(ms / 100) / 10} s, so the request was given up`,
    );
    this.name = "SpeechStalled";
  }
}

/** ElevenLabs' own API. */
export const ELEVENLABS_URL = "https://api.elevenlabs.io";

/**
 * How a model takes a word's pronunciation, the one place that knows.
 * Eleven v4 and v4 Turbo read IPA in slashes inside double quotes,
 * `"/ɑːn/"`, as ElevenLabs' controls page writes it: measured, it was
 * honored 12 of 16 times on Turbo and never broke
 * (notebooks/foundations.md, 2026-12-10). Bare slashes and phoneme tags
 * spelled short words out letter by letter there, so neither is ever
 * sent. Every other model is sent the respelling, which any model reads
 * as words.
 */
export function pronunciationOn(model: string): Pronunciation {
  return model === "eleven_v4_turbo" || model === "eleven_v4"
    ? "ipa"
    : "respelling";
}

interface Chunk {
  readonly audio_base64?: string | null;
  readonly alignment?: {
    readonly characters: readonly string[];
    readonly character_start_times_seconds: readonly number[];
    readonly character_end_times_seconds: readonly number[];
  } | null;
}

/** ElevenLabs' status code in an error's body, as in {"detail":{"status":…}}; "" if none. */
function statusOf(body: string): string {
  try {
    const status = (JSON.parse(body) as { detail?: { status?: unknown } })
      .detail?.status;
    return typeof status === "string" && /^[a-z_]{1,64}$/.test(status)
      ? status
      : "";
  } catch {
    return "";
  }
}

export class ElevenLabs implements TTSProvider {
  readonly #o: ElevenLabsOptions;

  constructor(options: ElevenLabsOptions) {
    this.#o = options;
  }

  async speak(text: string, context: SpeechContext): Promise<Speech> {
    const f = this.#o.fetch ?? fetch;
    // Aborted once nothing has arrived for the stall deadline: armed for
    // the answer's headers, and again for each piece of its body.
    const stall = this.#o.stall ?? SPEECH_STALL_MS;
    const timer = this.#o.stallTimer ?? wallTimer;
    const abort = new AbortController();
    let stalled = false;
    let disarm = () => {};
    const arm = () => {
      disarm();
      disarm = timer(() => {
        stalled = true;
        abort.abort();
      }, stall);
    };
    arm();
    try {
      return await this.#speak(f, text, context, abort.signal, arm);
    } catch (err) {
      throw stalled ? new SpeechStalled(stall) : err;
    } finally {
      disarm();
    }
  }

  async #speak(
    f: typeof fetch,
    text: string,
    context: SpeechContext,
    signal: AbortSignal,
    arrived: () => void,
  ): Promise<Speech> {
    const res = await f(
      `${this.#o.url ?? ELEVENLABS_URL}/v1/text-to-speech/${encodeURIComponent(context.voice.id)}/stream/with-timestamps?output_format=mp3_44100_128`,
      {
        method: "POST",
        signal,
        headers: {
          "xi-api-key": this.#o.apiKey,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          text,
          model_id: context.voice.model,
          ...(context.previous === undefined
            ? {}
            : { previous_text: context.previous }),
          ...(context.next === undefined ? {} : { next_text: context.next }),
          // Only when it differs from the voice's own pace, so a request
          // at that pace is the one it always was.
          ...(context.speed === undefined || context.speed === 1
            ? {}
            : { voice_settings: { speed: context.speed } }),
        }),
      },
    );
    arrived();
    if (!res.ok || res.body === null) {
      const detail = await res.text().catch(() => "");
      const after = Number(res.headers.get("retry-after"));
      const said = this.#o.echo === false ? statusOf(detail) : detail;
      throw new SpeechError(
        `ElevenLabs answered ${res.status}${said === "" ? "" : `: ${said.slice(0, 200)}`}`,
        res.status,
        Number.isFinite(after) && after > 0 ? after : undefined,
        concurrencyOf(res.headers),
      );
    }
    const audio: Uint8Array[] = [];
    const chars: string[] = [];
    const starts: number[] = [];
    const ends: number[] = [];
    const take = (line: string) => {
      if (line.trim() === "") {
        return;
      }
      const chunk = JSON.parse(line) as Chunk;
      if (typeof chunk.audio_base64 === "string" && chunk.audio_base64 !== "") {
        audio.push(base64(chunk.audio_base64));
      }
      const a = chunk.alignment;
      if (a !== null && a !== undefined && a.characters.length > 0) {
        chars.push(...a.characters);
        starts.push(...a.character_start_times_seconds);
        ends.push(...a.character_end_times_seconds);
      }
    };
    const decoder = new TextDecoder();
    let pending = "";
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      arrived();
      pending += decoder.decode(value, { stream: true });
      let newline = pending.indexOf("\n");
      while (newline >= 0) {
        take(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        newline = pending.indexOf("\n");
      }
    }
    take(pending + decoder.decode());
    if (audio.length === 0) {
      throw new Error("ElevenLabs returned no audio");
    }
    const alignment: Alignment = { chars, starts, ends };
    const concurrency = concurrencyOf(res.headers);
    return {
      audio: concat(audio),
      type: "audio/mpeg",
      alignment,
      ...(concurrency === undefined ? {} : { concurrency }),
    };
  }
}

function base64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
