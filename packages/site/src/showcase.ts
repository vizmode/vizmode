/**
 * Frames of stories Claude sessions told while VizMode was being tested,
 * the ones already public in the README and the brand's mocks: the empty
 * gallery's picture of what it will hold, a fan with no links and no
 * titles, never shown as stories to open. Where stories are shown, as in
 * the home page's "More stories", they are the gallery's own
 * (components/MoreStories.astro). scripts/assets.ts copies them to
 * public/stories/.
 */

export interface Frame {
  readonly src: string;
  readonly title: string;
}

export const FRAMES: readonly Frame[] = [
  { src: "/stories/sewing-machine.png", title: "How a sewing machine works" },
  { src: "/stories/6502.png", title: "How the 6502 works" },
  { src: "/stories/bloom.png", title: "How games make a sword slash" },
  { src: "/stories/scrambled-eggs.png", title: "Soft scrambled eggs" },
  { src: "/stories/paper-crane.png", title: "Folding a paper crane" },
];
