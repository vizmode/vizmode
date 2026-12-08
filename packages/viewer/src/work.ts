/**
 * Counts of the work a viewer does, for a page that asks for them: one
 * that defines `globalThis.vizmodeWork` before the viewer loads, as the
 * visibility bench and its end-to-end test do (packages/host-local's
 * e2e/visibility.ts). Anywhere else nothing is counted, and the cost is
 * one check of an absent object per frame.
 */

export interface Work {
  /** Animation frames the playback ran. */
  ticks: number;
  /** Scene evaluations: a frame of the story worked out. */
  evaluations: number;
  /** Frames drawn into the SVG. */
  draws: number;
}

export const work: Work | undefined = (globalThis as { vizmodeWork?: Work })
  .vizmodeWork;
