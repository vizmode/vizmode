/**
 * Tone: a node that sounds rather than draws.
 *
 * A Tone sustains a pitch while it is in the scene, and its props may
 * read params like any other node's, so a slider the user drags, or a
 * param the narration animates, bends the pitch as it moves: hearing
 * two tones beat as their frequencies near, or a ratio sweep from a
 * fifth to a tritone. It draws nothing, so it takes no place in the
 * picture and no layout check sees it; what the user sees of it is
 * whatever the beat draws beside it.
 *
 * A plucked Tone is struck rather than sustained. Its gain is the
 * condition it sounds under, as a damper lifted: the moment it rises
 * from 0 strikes it, and it rings down by itself in its own time, set
 * by its pitch as a string's is (sound.ts), never by the beat. So a
 * beat times the strike, with whatever it binds the gain to, and never
 * a length.
 */

import { component, z } from "./component.ts";
import { RenderError } from "./flatten.ts";
import {
  MAX_PARTIALS,
  SoundError,
  TONE_GAIN,
  checkFrequency,
  noteFrequency,
  voiceOf,
} from "./sound.ts";

export const Tone = component({
  describe:
    'A sustained tone that sounds while it is in the scene and draws nothing: sonification. Give "freq" in Hz or a "note" ("A4"); bind either, or "gain", to params with {"$": "…"} and the sound follows as they move, a slider dragged or a param animated. Add it to start it and remove it to stop it. "wave": "pluck" strikes it instead, as a plucked string, when it is added or its "gain" rises from 0, and it rings down by itself, a low pitch longer, so it never drones; "gain" back to 0 stops it, and rising again strikes it again.',
  props: z.object({
    /** In Hz, from 20 to 8000. */
    freq: z.number().optional(),
    /** A note name in equal temperament, such as "A4", in place of "freq". */
    note: z.string().optional(),
    /**
     * "sine" is pure; "harmonic" adds overtones, which make intervals'
     * roughness audible; "pluck" is struck and dies away by itself.
     */
    wave: z.enum(["sine", "harmonic", "pluck"]).default("harmonic"),
    /** How many harmonics, or each one's amplitude, the fundamental first. */
    partials: z
      .union([
        z.number().int().min(1).max(MAX_PARTIALS),
        z.array(z.number().min(0)).min(1).max(MAX_PARTIALS),
      ])
      .optional(),
    /** From 0 (silent) to 1. */
    gain: z.number().default(TONE_GAIN),
  }),
  render: () => null,
  sound: (p) => {
    if ((p.freq === undefined) === (p.note === undefined)) {
      throw new RenderError(
        p.freq === undefined
          ? 'a Tone needs "freq" in Hz, such as 440, or a "note", such as "A4"'
          : 'a Tone takes "freq" or "note", not both',
        p.freq === undefined ? "freq" : "note",
      );
    }
    const prop = p.freq === undefined ? "note" : "freq";
    try {
      const freq =
        p.freq === undefined
          ? noteFrequency(p.note!)
          : checkFrequency(p.freq, "its frequency");
      const voice = voiceOf(p.wave, p.partials, p.gain);
      return {
        freq,
        partials: voice.partials,
        gain: voice.gain,
        ...(p.wave === "pluck" ? { pluck: true as const } : {}),
      };
    } catch (err) {
      if (err instanceof SoundError) {
        throw new RenderError(
          err.message,
          /partial/.test(err.message)
            ? "partials"
            : /gain/.test(err.message)
              ? "gain"
              : prop,
        );
      }
      throw err;
    }
  },
});
