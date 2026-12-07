/**
 * How far the in-chat view keeps clear of its host's own chrome when it
 * is fullscreen. A host says so with MCP Apps' `safeAreaInsets`, and the
 * view honors whatever it says. claude.ai draws a header of its own over
 * the top of a fullscreen view (a close button and the tool's title)
 * and, as far as anyone has seen, reports no inset for it; so for a
 * Claude host that reports no top inset, the view keeps clear of that
 * header's height itself. Inline, the view is in the flow of the
 * conversation and nothing covers it, so it keeps no room at all.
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
  const top = side(given?.top);
  return {
    top: top === 0 && isClaude(hostName) ? CLAUDE_HEADER : top,
    right: side(given?.right),
    bottom: side(given?.bottom),
    left: side(given?.left),
  };
}
