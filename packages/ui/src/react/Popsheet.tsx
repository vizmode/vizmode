/**
 * Surfaces that open from a button: a popover beside it, and a Popsheet,
 * which is the popover on a wide screen and a sheet from the bottom on
 * a phone, with the same contents. Radix's Popover and Dialog, so focus
 * moves in and back, Escape and a click outside close it, and a screen
 * reader hears its name.
 *
 * A Popsheet's head holds the title, a Back button when the contents
 * have gone one level in (`onBack`), and on a phone a Close button, as
 * a sheet there has no outside to click.
 *
 * A Popsheet opened by a button the page can't hold, such as a framed
 * player's, has no trigger: the popover opens beside an `anchor`, that
 * button's box, and focus goes back where `returnFocus` puts it.
 */

import { ChevronLeft, X } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { useId, useRef } from "react";
import { Dialog, Popover as RadixPopover } from "radix-ui";
import { useMediaQuery } from "./media.ts";
import type { OutsidePress } from "./outside.ts";
import { onOutsidePress } from "./outside.ts";

/** Below this width the popover becomes a sheet. */
export const SHEET_QUERY = "(max-width: 640px)";

interface Opening {
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

/** The open state, passed on only where the caller holds it. */
function opening(props: Opening): Opening {
  return {
    ...(props.open === undefined ? {} : { open: props.open }),
    ...(props.onOpenChange === undefined
      ? {}
      : { onOpenChange: props.onOpenChange }),
  };
}

export interface PopoverProps extends Opening {
  /** The button that opens it, a single element. */
  readonly trigger: ReactElement;
  /** Its name, for a screen reader, when it shows no heading. */
  readonly label: string;
  readonly children: ReactNode;
  /** Which side of the button it opens on: below, unless the button is low. */
  readonly side?: "top" | "bottom";
  /** Which edge of the button it lines up with; the start. */
  readonly align?: "start" | "center" | "end";
  /** A class of its own, for what one surface's popover holds. */
  readonly className?: string;
  /** What a press outside the open popover does (outside.ts). */
  readonly outsidePress?: OutsidePress;
}

/** A popover beside its button, named but with no heading of its own. */
export function Popover(props: PopoverProps) {
  return (
    <RadixPopover.Root {...opening(props)}>
      <RadixPopover.Trigger asChild>{props.trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content
          className={
            props.className === undefined
              ? "vm-popover"
              : `vm-popover ${props.className}`
          }
          aria-label={props.label}
          side={props.side ?? "bottom"}
          align={props.align ?? "start"}
          sideOffset={8}
          collisionPadding={8}
          {...onOutsidePress(props.outsidePress)}
        >
          {props.children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}

/** A box on the page a popover can open beside, without being an element. */
export interface Anchor {
  getBoundingClientRect(): DOMRect;
  /** The element it moves with as the page scrolls, if any. */
  readonly contextElement?: Element | undefined;
}

export interface PopsheetProps extends Opening {
  /**
   * The button that opens it, a single element; or, for one opened by
   * a button the page can't hold, such as a framed player's, none, and
   * an `anchor` where that button is.
   */
  readonly trigger?: ReactElement;
  /** Where the popover opens without a trigger: that button's box. */
  readonly anchor?: Anchor | null;
  /** Which side of the button the popover opens on: below, unless low. */
  readonly side?: "top" | "bottom";
  /** Its heading, read out as its name. */
  readonly title: string;
  readonly children: ReactNode;
  /** Which edge of the button the popover lines up with; the start. */
  readonly align?: "start" | "center" | "end";
  /** Shows a Back button before the title, which calls this. */
  readonly onBack?: () => void;
  /**
   * Where focus goes once it closes, for one with no trigger to go back
   * to: the frame whose button opened it, say. Not when it only turns
   * from a sheet into a popover, or back, while open.
   */
  readonly returnFocus?: () => void;
}

function Back(props: { readonly onBack: () => void }) {
  return (
    <button
      type="button"
      className="vm-icon-button"
      aria-label="Back"
      onClick={props.onBack}
    >
      <ChevronLeft aria-hidden />
    </button>
  );
}

export function Popsheet(props: PopsheetProps) {
  const sheet = useMediaQuery(SHEET_QUERY);
  const titleId = useId();
  const anchor = useRef<Anchor | null>(null);
  anchor.current = props.anchor ?? null;
  const back =
    props.onBack === undefined ? null : <Back onBack={props.onBack} />;
  const { returnFocus } = props;
  // Whether it is still open as a surface goes: closed, or only turned
  // from a sheet into a popover, or back, as the window changes width.
  const open = useRef(props.open);
  open.current = props.open;
  const closing =
    returnFocus === undefined
      ? {}
      : {
          onCloseAutoFocus: (e: Event) => {
            e.preventDefault();
            // Turned, the surface in its place takes the focus. Sent to
            // the player, the focus would close it, as a press there does.
            if (open.current !== true) {
              returnFocus();
            }
          },
        };
  if (sheet) {
    return (
      <Dialog.Root {...opening(props)}>
        {props.trigger !== undefined && (
          <Dialog.Trigger asChild>{props.trigger}</Dialog.Trigger>
        )}
        <Dialog.Portal>
          <Dialog.Overlay className="vm-scrim" />
          <Dialog.Content
            className="vm-sheet"
            aria-describedby={undefined}
            {...closing}
          >
            <div className="vm-sheet-handle" aria-hidden="true" />
            <div className="vm-surface-head" data-back={back !== null}>
              {back}
              <Dialog.Title className="vm-surface-title">
                {props.title}
              </Dialog.Title>
              <Dialog.Close className="vm-icon-button" aria-label="Close">
                <X aria-hidden />
              </Dialog.Close>
            </div>
            {props.children}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }
  return (
    <RadixPopover.Root {...opening(props)}>
      {props.trigger === undefined ? (
        <RadixPopover.Anchor virtualRef={anchor} />
      ) : (
        <RadixPopover.Trigger asChild>{props.trigger}</RadixPopover.Trigger>
      )}
      <RadixPopover.Portal>
        <RadixPopover.Content
          className="vm-popover"
          data-size="sheet"
          side={props.side ?? "bottom"}
          align={props.align ?? "start"}
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={titleId}
          {...closing}
        >
          <div className="vm-surface-head" data-back={back !== null}>
            {back}
            <h2 id={titleId} className="vm-surface-title">
              {props.title}
            </h2>
          </div>
          {props.children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}
