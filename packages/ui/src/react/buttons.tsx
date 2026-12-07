/**
 * Buttons that are only their icon, named by a tooltip that says what
 * pressing them does: one that acts (Play, Fullscreen, Back), and one
 * that is on or off (Mute, Captions), Radix's Toggle, which says its
 * state to a screen reader as pressed.
 *
 * Each passes on whatever else it is given, so it can be the trigger of
 * a menu or a popover (`asChild`) and keep its tooltip.
 */

import type { ComponentPropsWithRef, ReactNode } from "react";
import { Toggle } from "radix-ui";
import type { TipSide } from "./controls.tsx";
import { Tip } from "./controls.tsx";

export interface IconButtonProps extends Omit<
  ComponentPropsWithRef<"button">,
  "children"
> {
  /** What pressing it does, its name and its tooltip: "Pause (space)". */
  readonly label: string;
  /** The tooltip, if it says more than the name. */
  readonly tip?: string;
  /** Where the tooltip shows: above for a bar along the bottom. */
  readonly tipSide?: TipSide;
  readonly children: ReactNode;
}

/** A button that is only its icon. */
export function IconButton({
  label,
  tip,
  tipSide,
  children,
  className,
  ...rest
}: IconButtonProps) {
  return (
    <Tip
      label={tip ?? label}
      {...(tipSide === undefined ? {} : { side: tipSide })}
    >
      <button
        type="button"
        {...rest}
        className={
          className === undefined
            ? "vm-icon-button"
            : `vm-icon-button ${className}`
        }
        aria-label={label}
      >
        {children}
      </button>
    </Tip>
  );
}

export interface IconToggleProps {
  /**
   * Its name, the same pressed or not, as a screen reader says the state
   * itself: "Mute", "Captions".
   */
  readonly label: string;
  /** The tooltip, which may say what pressing does now: "Unmute". */
  readonly tip?: string;
  readonly pressed: boolean;
  readonly onPressedChange: (pressed: boolean) => void;
  /**
   * Why it is held as it is, when it can't be changed now: shown on
   * hover, said as its name, and the toggle stays where it is, pressed
   * or not. Not disabled, which would hide the reason from a pointer.
   */
  readonly held?: string | null;
  readonly tipSide?: TipSide;
  /**
   * `bar`, the default: a player's bar's quiet icon. `button`: as tall
   * and wide as a page's buttons, outlined, filled while on, for a row
   * beside Share (a story's thumbs up and down).
   */
  readonly variant?: "bar" | "button";
  readonly children: ReactNode;
}

/** A button that is on or off, only its icon. */
export function IconToggle(props: IconToggleProps) {
  const held = props.held ?? null;
  const button = props.variant === "button";
  return (
    <Tip
      label={held ?? props.tip ?? props.label}
      {...(props.tipSide === undefined ? {} : { side: props.tipSide })}
    >
      <Toggle.Root
        className={button ? "vm-button" : "vm-icon-button"}
        {...(button ? { "data-shape": "icon" } : {})}
        aria-label={held ?? props.label}
        pressed={props.pressed}
        onPressedChange={(on) => {
          if (held === null) {
            props.onPressedChange(on);
          }
        }}
        {...(held === null ? {} : { "aria-disabled": true, "data-held": "" })}
      >
        {props.children}
      </Toggle.Root>
    </Tip>
  );
}
