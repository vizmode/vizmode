/**
 * How far something long has got: a track and the cue's fill, Radix's
 * Progress, which says it to a screen reader as a progress bar. A stage
 * with no measure of its own, loading or finishing, pulses instead.
 *
 * Where something nearby already says how far (a button's name, a
 * menu line), the bar is only drawn (`decorative`), so it isn't said
 * twice.
 */

import { Progress as RadixProgress } from "radix-ui";

export interface ProgressProps {
  /** How far, from 0 to 1. */
  readonly fraction: number;
  /** What is under way: "Making the video". Needed unless decorative. */
  readonly label?: string;
  /** Loading or finishing: a stage with no measure, which pulses. */
  readonly pending?: boolean;
  /** Drawn only, for a bar whose progress is said beside it. */
  readonly decorative?: boolean;
  /** Its size: a bar in a row, or a thin line under a small button. */
  readonly size?: "md" | "sm";
  /**
   * The least of the track it fills, in percent: a sliver, so a job
   * under way never looks empty (2, the default). A measure of use,
   * which may truly be none, gives 0, or a sliver only above none.
   */
  readonly minimum?: number;
}

export function Progress(props: ProgressProps) {
  const percent = Math.round(100 * Math.min(Math.max(props.fraction, 0), 1));
  // A sliver at the start, so a bar under way never looks empty.
  const drawn = Math.max(percent, props.minimum ?? 2);
  return (
    // Spans, so a bar can sit in a line of text: a row's, a menu's.
    <RadixProgress.Root
      asChild
      value={percent}
      max={100}
      data-pending={props.pending === true ? "" : undefined}
      data-size={props.size}
      {...(props.decorative === true
        ? { "aria-hidden": true }
        : { "aria-label": props.label })}
    >
      <span className="vm-progress">
        <RadixProgress.Indicator asChild>
          <span
            className="vm-progress-fill"
            // The one value only known as it runs: how far, as the fill's place.
            style={{ transform: `translateX(${drawn - 100}%)` }}
          />
        </RadixProgress.Indicator>
      </span>
    </RadixProgress.Root>
  );
}
