/**
 * Who a story is told to, and what that changes: how fast the voice
 * speaks, how long it rests between lines, the smallest text the check
 * accepts, and how long a line may run before the check says it is too
 * much at once.
 *
 * A child listens slower and reads larger: lines rest longer between
 * them, and text below 0.3 units is warned of, as against 0.2 for
 * anyone. The voice is asked to slow to 0.85 of its pace, which
 * ElevenLabs honors on its Flash and Multilingual models; v4 Turbo,
 * the default, ignores the setting (measured, 2026-12-06), so there the
 * rests carry the slower pace. An expert takes it a little faster.
 */

export type Audience = "child" | "general" | "expert";

export const AUDIENCES: readonly Audience[] = ["child", "general", "expert"];

export interface AudienceSettings {
  /** The voice's speed, as a multiple of its own pace. */
  readonly speed: number;
  /** The rest between two lines, in seconds. */
  readonly gap: number;
  /** The smallest text the check accepts, in scene units on screen. */
  readonly minText: number;
  /** The most words a line should hold; none for no limit. */
  readonly maxWords?: number;
}

export const AUDIENCE: Readonly<Record<Audience, AudienceSettings>> = {
  child: { speed: 0.85, gap: 0.9, minText: 0.3, maxWords: 16 },
  general: { speed: 1, gap: 0.35, minText: 0.2 },
  expert: { speed: 1.08, gap: 0.3, minText: 0.2 },
};

/** The settings for an audience, the general one's when none is named. */
export function audienceSettings(
  audience: Audience | undefined,
): AudienceSettings {
  return AUDIENCE[audience ?? "general"];
}
