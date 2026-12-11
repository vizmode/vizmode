/**
 * What the player's captions popover says of the story's narration
 * (notebooks/costs.md, 2026-12-11): spending voice minutes is the
 * owner's decision, made where they see the cost, and only new beats
 * spend on their own. The captions button holds the captions switch,
 * and, while lines of the story have no narration, a section that says
 * how many, why, and the one thing to do about it, which depends on who
 * is looking and where:
 *
 * - the owner, with minutes enough: "Narrate this story", and its cost;
 * - the owner, without: "Get more minutes";
 * - a view the sandbox endpoint sent, which never voices: "Open on
 *   vizmode.ai", the story's page, where the owner can narrate it;
 * - a visitor: nothing, and no badge; captions just show.
 *
 * Plain functions the player's chrome and the site's page, which shows
 * the same popover as its own sheet on a phone, share. Nothing here
 * guesses: every word is from the state the server sends, or from the
 * story's own lines. Minutes are said whole, and what is left rounded
 * down, so nothing promises a minute that isn't there.
 */

import type { Unnarrated, ViewerVoice } from "@vizmode/core";

/** Who is looking at the story, as the popover speaks to them. */
export type NarrationWho = "owner" | "sandbox" | "visitor";

/** What the popover knows of the story's narration. */
export interface NarrationState {
  readonly who: NarrationWho;
  /** The owner's state of the story's narration, from the server. */
  readonly voice: ViewerVoice | null;
  /** Lines in the story. */
  readonly lines: number;
  /** Lines with no narration and none on its way, as the view counts them. */
  readonly missing: number;
  /**
   * Whether the captions button wears the badge: in the latest view of
   * a conversation, while lines have no narration or are being narrated,
   * and never for a visitor.
   */
  readonly badge: boolean;
  /** The site a sandbox view opens the story on, as "vizmode.ai". */
  readonly site: string | null;
}

/** Nothing known yet: a visitor's, with no lines. */
export const NO_NARRATION: NarrationState = {
  who: "visitor",
  voice: null,
  lines: 0,
  missing: 0,
  badge: false,
  site: null,
};

/** The one thing the popover offers to do about narration. */
export type NarrationAction =
  | {
      readonly kind: "narrate";
      /** "About 2 min of your 38"; null where nothing is metered. */
      readonly cost: string | null;
    }
  | {
      readonly kind: "minutes";
      /** The Account page's voice minutes. */
      readonly href: string;
      /** "Needs about 6 min. You have 2." */
      readonly cost: string;
    }
  | { readonly kind: "site"; readonly site: string }
  | {
      readonly kind: "progress";
      readonly done: number;
      readonly total: number;
      /** "3 of 12 lines" */
      readonly text: string;
    };

/** The popover's narration section: its state, why, and what to do. */
export interface NarrationParts {
  /** "4 lines have no narration", "This story is captions-only". */
  readonly state: string;
  /** Why, in plain words; null where it is not known. */
  readonly reason: string | null;
  readonly action: NarrationAction | null;
}

/**
 * Lines narrated in a voice other than the story's, which play, and
 * which narrating the story narrates again in its voice: the owner's
 * alone.
 */
export function otherVoiceOf(n: NarrationState): number {
  return n.who === "owner" ? (n.voice?.otherVoice ?? 0) : 0;
}

/** Lines with no narration, as the view should count them. */
export function missingOf(n: NarrationState): number {
  return n.who === "owner" && n.voice !== null ? n.voice.missing : n.missing;
}

/**
 * The popover's narration section, or null where it has none: for a
 * visitor, and for a story every line of which is narrated or on its
 * way.
 */
export function narrationParts(n: NarrationState): NarrationParts | null {
  if (n.who === "visitor") {
    return null;
  }
  const v = n.voice;
  if (n.who === "owner" && v?.narrating !== undefined) {
    const { done, total } = v.narrating;
    return {
      state: "Narrating this story",
      reason: null,
      action: {
        kind: "progress",
        done,
        total,
        text: `${done} of ${total} ${total === 1 ? "line" : "lines"}`,
      },
    };
  }
  const missing = missingOf(n);
  const other = otherVoiceOf(n);
  if (missing === 0 && other === 0) {
    return null;
  }
  const whole = missing >= n.lines;
  // Lines with no narration first; lines in another voice play, so they
  // are said only where nothing lacks narration.
  const state = whole
    ? "This story is captions-only"
    : missing > 0
      ? `${missing} ${missing === 1 ? "line has" : "lines have"} no narration`
      : `${other} ${other === 1 ? "line is" : "lines are"} in another voice`;
  if (n.who === "sandbox") {
    // Said of narration made elsewhere only where some plays here.
    return {
      state,
      reason: whole
        ? "This version of VizMode makes no narration. Narrate this story on its page, or add the full VizMode as a custom connector."
        : "This version of VizMode makes no narration, though narration made with the full VizMode still plays. Narrate this story on its page, or add the full VizMode as a custom connector.",
      action: n.site === null ? null : { kind: "site", site: n.site },
    };
  }
  if (v === null) {
    return null;
  }
  if (!v.speaks) {
    return {
      state,
      reason: "Narration is off on this computer.",
      action: null,
    };
  }
  const reason = missing === 0 ? null : reasonOf(mainReason(v), whole, missing);
  const m = v.minutes;
  if (m === undefined) {
    return { state, reason, action: { kind: "narrate", cost: null } };
  }
  const have =
    m.perMinute > 0 ? Math.floor(Math.max(0, m.left) / m.perMinute) : 0;
  const need = m.perMinute > 0 ? Math.ceil(v.characters / m.perMinute) : 0;
  if (v.characters <= m.left) {
    return {
      state,
      reason,
      action: {
        kind: "narrate",
        cost:
          have === 0
            ? "Under a minute of voice"
            : `About ${Math.max(1, need)} min of your ${have}`,
      },
    };
  }
  const cost = `Needs about ${need} min. You have ${have === 0 ? "none" : have} left.`;
  return {
    state,
    reason,
    action: m.buy ? { kind: "minutes", href: m.account, cost } : null,
  };
}

/** The reason most of the lines have, or null for none known. */
export function mainReason(v: ViewerVoice): Unnarrated | null {
  let best: Unnarrated | null = null;
  let most = 0;
  for (const [k, count] of Object.entries(v.why)) {
    if (k !== "unknown" && (count ?? 0) > most) {
      best = k as Unnarrated;
      most = count ?? 0;
    }
  }
  return best;
}

/** Why, as the owner reads it: of the lines, or of the whole story. */
function reasonOf(
  why: Unnarrated | null,
  whole: boolean,
  missing: number,
): string | null {
  const they = whole ? "it was" : missing === 1 ? "it was" : "they were";
  const its = whole || missing === 1 ? "Its" : "Their";
  switch (why) {
    case "out":
      return `Your voice minutes ran out when ${they} made.`;
    case "off":
      return `Narration was off when ${they} made.`;
    case "sandbox":
      return `${capitalized(they)} made with the captions-only version of VizMode.`;
    case "none":
      return `${capitalized(they)} made with no voice set up.`;
    case "failed":
      return `${its} narration couldn’t be made.`;
    case null:
      return null;
  }
}

function capitalized(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * The captions button's name, for a screen reader, and its tip: what it
 * holds, and while it wears the badge, why.
 */
export function captionsButtonName(n: NarrationState): string {
  const holds = n.who === "visitor" ? "Captions" : "Captions and narration";
  if (!n.badge) {
    return holds;
  }
  const parts = narrationParts(n);
  return parts === null ? holds : `${holds}: ${parts.state.toLowerCase()}`;
}
