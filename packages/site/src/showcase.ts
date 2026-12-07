/**
 * Frames of stories Claude sessions told while VizMode was being tested,
 * the ones already public in the README and the brand's mocks: the empty
 * gallery's picture of what it will hold, a fan with no links and no
 * titles, never shown as stories to open. The home page's "More stories"
 * are gallery stories chosen by hand (featured.ts). scripts/assets.ts
 * copies these to public/stories/.
 */

export interface Frame {
  readonly src: string;
  readonly title: string;
}

/** The fan, back to front. */
export const FRAMES: readonly Frame[] = [
  { src: "/stories/paper-crane.png", title: "Folding a paper crane" },
  { src: "/stories/6502.png", title: "How the 6502 works" },
  { src: "/stories/sewing-machine.png", title: "How a sewing machine works" },
];
