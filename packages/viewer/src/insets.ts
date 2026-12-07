/**
 * How far the in-chat view keeps clear of what covers it when it is
 * fullscreen. Two different things do:
 *
 * - the device's safe areas (a notch, a home indicator), which a host
 *   reports with MCP Apps' `safeAreaInsets` and the view always honors;
 * - Claude's own chrome, drawn over a fullscreen view and reported by
 *   nothing: a header at the top (a close button and the tool's title)
 *   and the message box at the bottom.
 *
 * So for a Claude host each of those sides keeps the larger of the two.
 * Inline, the view is in the flow of the conversation and nothing covers
 * it, so it keeps no room at all.
 *
 * The view reports what each host sent (shell.ts), so the fallback can
 * be confirmed or removed from what claude.ai actually sends.
 */

export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/** What of the host context this reads. */
export interface HostFit {
  readonly displayMode?: string;
  readonly safeAreaInsets?: Partial<Insets>;
}

export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * The height of claude.ai's header over a fullscreen view, in CSS
 * pixels, as measured from a screenshot on an iPad: about 70.
 */
export const CLAUDE_HEADER = 72;

/**
 * How far up claude.ai's message box reaches over the bottom of a
 * fullscreen view, in CSS pixels, from a screenshot on an iPad: about 77.
 */
export const CLAUDE_COMPOSER = 80;

/** Whether the host is one of Claude's, by the name it gives itself. */
export function isClaude(hostName: string | undefined): boolean {
  return hostName !== undefined && /\bclaude\b/i.test(hostName);
}

/** A side's inset as a host gave it: a finite number, at least 0. */
function side(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0
    ? Math.min(v, 400)
    : 0;
}

/** The room to keep clear on each side, for the host's context now. */
export function hostInsets(
  context: HostFit | undefined,
  hostName: string | undefined,
): Insets {
  if (context?.displayMode !== "fullscreen") {
    return NO_INSETS;
  }
  const given = context.safeAreaInsets;
  const claude = isClaude(hostName);
  return {
    top: Math.max(side(given?.top), claude ? CLAUDE_HEADER : 0),
    right: side(given?.right),
    bottom: Math.max(side(given?.bottom), claude ? CLAUDE_COMPOSER : 0),
    left: side(given?.left),
  };
}
