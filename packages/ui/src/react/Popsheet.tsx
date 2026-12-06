/**
 * A surface that opens from a button: a popover beside it on a wide
 * screen, a sheet from the bottom on a phone, with the same contents.
 * Radix's Popover and Dialog, so focus moves in and back, Escape and a
 * click outside close it, and a screen reader hears its title.
 */

import type { ReactElement, ReactNode } from "react";
import { useId } from "react";
import { Dialog, Popover } from "radix-ui";
import { useMediaQuery } from "./media.ts";

/** Below this width the popover becomes a sheet. */
export const SHEET_QUERY = "(max-width: 640px)";

export interface PopsheetProps {
  /** The button that opens it, a single element. */
  readonly trigger: ReactElement;
  /** Its heading, read out as its name. */
  readonly title: string;
  readonly children: ReactNode;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  /** Which edge of the button the popover lines up with; the start. */
  readonly align?: "start" | "center" | "end";
}

export function Popsheet(props: PopsheetProps) {
  const sheet = useMediaQuery(SHEET_QUERY);
  const titleId = useId();
  const state =
    props.open === undefined
      ? {}
      : {
          open: props.open,
          ...(props.onOpenChange === undefined
            ? {}
            : { onOpenChange: props.onOpenChange }),
        };
  if (sheet) {
    return (
      <Dialog.Root {...state}>
        <Dialog.Trigger asChild>{props.trigger}</Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="vm-scrim" />
          <Dialog.Content className="vm-sheet" aria-describedby={undefined}>
            <div className="vm-sheet-handle" aria-hidden="true" />
            <Dialog.Title className="vm-surface-title">
              {props.title}
            </Dialog.Title>
            {props.children}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <Popover.Root {...state}>
      <Popover.Trigger asChild>{props.trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="vm-popover"
          align={props.align ?? "start"}
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={titleId}
        >
          <h2 id={titleId} className="vm-surface-title">
            {props.title}
          </h2>
          {props.children}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
