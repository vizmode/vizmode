/**
 * A panel a surface shows by itself rather than from a button: the
 * card of a story's sources, over the player's scene once the story has
 * ended. Radix's Dialog, not modal, so the page around stays usable and
 * heard; its title names it, its Close button is an IconButton, and
 * Escape or a press outside closes it.
 *
 * The focus stays where it was when it opens: nobody asked for it, and
 * a view inside a conversation must never take the focus from the
 * conversation. It leaves the focus alone as it closes too, and moving
 * the focus elsewhere does not close it, as it never had the focus.
 *
 * It is drawn where it is placed, not in a portal, so the surface that
 * shows it places it, over the part of the page it belongs to.
 */

import { X } from "lucide-react";
import type { KeyboardEventHandler, ReactNode } from "react";
import { Dialog } from "radix-ui";
import { IconButton } from "./buttons.tsx";
import type { OutsidePress } from "./outside.ts";
import { onOutsidePress } from "./outside.ts";

export interface PanelProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Its heading, read out as its name. */
  readonly title: string;
  /** The Close button's name, if it says more: "Close the sources". */
  readonly closeLabel?: string;
  /** A class of its own, for where one surface places it. */
  readonly className?: string;
  /** What a press outside the open panel does (outside.ts). */
  readonly outsidePress?: OutsidePress;
  /**
   * Keys pressed anywhere in it, its head's Close button too: the
   * arrows, for a panel whose contents turn in pages.
   */
  readonly onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
  readonly children: ReactNode;
}

export function Panel(props: PanelProps) {
  return (
    <Dialog.Root
      modal={false}
      open={props.open}
      onOpenChange={props.onOpenChange}
    >
      <Dialog.Content
        className={
          props.className === undefined
            ? "vm-panel"
            : `vm-panel ${props.className}`
        }
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onFocusOutside={(e) => e.preventDefault()}
        {...onOutsidePress(props.outsidePress)}
        {...(props.onKeyDown === undefined
          ? {}
          : { onKeyDown: props.onKeyDown })}
      >
        <div className="vm-surface-head">
          <Dialog.Title className="vm-surface-title">
            {props.title}
          </Dialog.Title>
          <Dialog.Close asChild>
            <IconButton label={props.closeLabel ?? "Close"}>
              <X aria-hidden />
            </IconButton>
          </Dialog.Close>
        </div>
        {props.children}
      </Dialog.Content>
    </Dialog.Root>
  );
}
