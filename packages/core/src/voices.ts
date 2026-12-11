/**
 * The voices a story may be told in: VizMode's own catalog, the one
 * place that knows which provider speaks each and how.
 *
 * Every voice has a key of ours, such as "elise". A story names its
 * voice by that key (SessionRecord.voice), and so does each line's
 * audio (LineEntry.voice) and the cache its audio is kept under
 * (voiceCacheName). Stored data never holds a provider's voice id, so
 * a voice moved to another provider, or given a new id there, leaves
 * every stored story as it was: only the entry here changes.
 *
 * A key the catalog no longer has, as a voice retired, is told in the
 * default voice, with a note on the server's log, and never fails
 * (resolveVoice).
 *
 * Pure: no Node or Workers APIs, so every host and the viewer's build
 * read the same catalog.
 */

import type { Pronunciation } from "./host.ts";
import { pronunciationOn } from "./elevenlabs.ts";

/** One voice: our key, and how its provider is asked for it. */
export interface Voice {
  /** Our key, the one stories, lines and the audio cache name. */
  readonly key: string;
  /** What a person would call it, for a list of voices to choose from. */
  readonly name: string;
  /** Who speaks it. Only ElevenLabs, so far. */
  readonly provider: "elevenlabs";
  /** The provider's id for the voice; never stored outside the catalog. */
  readonly id: string;
  /** The provider's model it speaks with. */
  readonly model: string;
  /**
   * How it takes a word's pronunciation (pronounce.ts), as its model
   * does: IPA, a respelling, or neither.
   */
  readonly pronunciation: Pronunciation;
}

/** The voices a host offers, by key, and the one a story without its own is told in. */
export interface VoiceCatalog {
  readonly voices: Readonly<Record<string, Voice>>;
  /** The key of the voice a story that names none is told in. */
  readonly default: string;
}

/**
 * Elise, "Warm, Natural and Engaging", a shared ElevenLabs Voice Library
 * voice the user chose on 2026-12-05, on Eleven v4 Turbo, which the
 * user judged as good as v4 by ear (notebooks/foundations.md).
 */
const ELISE: Voice = {
  key: "elise",
  name: "Elise",
  provider: "elevenlabs",
  id: "EST9Ui6982FZPSi7gCHi",
  model: "eleven_v4_turbo",
  pronunciation: pronunciationOn("eleven_v4_turbo"),
};

/** VizMode's voices. */
export const VOICES: VoiceCatalog = {
  voices: { [ELISE.key]: ELISE },
  default: ELISE.key,
};

/**
 * What made every line's audio voiced before lines said which voice
 * made them: Elise on v4 Turbo, the only voice and model VizMode had
 * ever used until then (notebooks/foundations.md, 2026-12-11). A line
 * with audio and no voice of its own was made by this one.
 */
export const LEGACY_VOICE = { voice: "elise", model: "eleven_v4_turbo" };

/**
 * The name audio made before voices had keys was cached under, which
 * is the name Elise on v4 Turbo keeps, so that audio is still found
 * and a line it voiced is never paid for twice. It is a fixed string,
 * no longer made from the catalog's id: changing Elise's id there does
 * not change it.
 */
const LEGACY_CACHE_NAME = "elevenlabs:EST9Ui6982FZPSi7gCHi:eleven_v4_turbo";

/** Whether a string is shaped as one of our voice keys. */
export function isVoiceKeyShape(key: unknown): key is string {
  return typeof key === "string" && /^[a-z][a-z0-9-]{0,31}$/.test(key);
}

/**
 * The voice a key names, or, for none, the catalog's default. A key the
 * catalog does not have, as a voice retired, is told in the default,
 * and `note`, if given, is told so in words for the server's log.
 */
export function resolveVoice(
  key: string | undefined,
  catalog: VoiceCatalog = VOICES,
  note?: (line: string) => void,
): Voice {
  const fallback = catalog.voices[catalog.default];
  if (fallback === undefined) {
    throw new Error(
      `the voice catalog's default, "${catalog.default}", is not one of its voices`,
    );
  }
  if (key === undefined) {
    return fallback;
  }
  const voice = Object.hasOwn(catalog.voices, key)
    ? catalog.voices[key]
    : undefined;
  if (voice === undefined) {
    note?.(
      `voice: "${key}" is not in the voice catalog, so the story is told in the default voice, "${fallback.key}"`,
    );
    return fallback;
  }
  return voice;
}

/**
 * A catalog whose default is `key`, where the catalog has it; else the
 * catalog as it is, with `note` told why. For a developer's
 * VIZMODE_VOICE, which tells every story with no voice of its own in
 * another of the catalog's voices.
 */
export function withDefaultVoice(
  catalog: VoiceCatalog,
  key: string | undefined,
  note?: (line: string) => void,
): VoiceCatalog {
  if (key === undefined || key === "" || key === catalog.default) {
    return catalog;
  }
  if (!Object.hasOwn(catalog.voices, key)) {
    note?.(
      `VIZMODE_VOICE is "${key}", which is not in the voice catalog (${Object.keys(catalog.voices).join(", ")}), so the default stays "${catalog.default}"`,
    );
    return catalog;
  }
  return { ...catalog, default: key };
}

/**
 * The voice and model that made a line's audio: as the line records
 * them, or, for audio from before lines recorded them, LEGACY_VOICE's.
 * Undefined for a line with no audio.
 */
export function voiceOfLine(line: {
  readonly audio?: string;
  readonly voice?: string;
  readonly model?: string;
}): { readonly voice: string; readonly model: string } | undefined {
  if (line.audio === undefined) {
    return undefined;
  }
  return line.voice === undefined
    ? LEGACY_VOICE
    : { voice: line.voice, model: line.model ?? LEGACY_VOICE.model };
}

/**
 * Whether a line is narrated in `voice`, the story's: its audio was made
 * by the same voice of ours. The model is not compared, so a voice moved
 * to a newer model leaves the lines it already voiced in its voice. A
 * line with no audio is narrated in no voice.
 */
export function inVoice(
  line: {
    readonly audio?: string;
    readonly voice?: string;
    readonly model?: string;
  },
  voice: Pick<Voice, "key">,
): boolean {
  return voiceOfLine(line)?.voice === voice.key;
}

/**
 * The name a voice's audio is cached under, a part of every audio key
 * (Session's #speak), so that two voices, or one voice on two models,
 * never share audio. Made of our key and the model, never the
 * provider's id, but for Elise on v4 Turbo, which keeps the name its
 * audio was cached under before voices had keys (LEGACY_CACHE_NAME).
 */
export function voiceCacheName(voice: Pick<Voice, "key" | "model">): string {
  return voice.key === LEGACY_VOICE.voice && voice.model === LEGACY_VOICE.model
    ? LEGACY_CACHE_NAME
    : `voice:${voice.key}:${voice.model}`;
}
