/**
 * A menu of actions behind a button, and the dialog that asks before
 * an action that can't be taken back: Radix's DropdownMenu and
 * AlertDialog in VizMode's classes. The menu is the overflow people
 * know ("More", three dots), so what is done rarely, deleting above
 * all, stays out of the way of what is done often.
 */

import { useEffect, useRef, useState } from "react";
import type {
  KeyboardEvent,
  PointerEvent,
  ReactElement,
  ReactNode,
} from "react";
import { AlertDialog, DropdownMenu } from "radix-ui";

export interface MenuItem {
  readonly key: string;
  readonly icon?: ReactNode;
  readonly label: string;
  readonly onSelect: () => void;
}

export interface MenuProps {
  /** The button that opens it, a single element. */
  readonly trigger: ReactElement;
  readonly items: readonly MenuItem[];
  /** Which edge of the button the menu lines up with; the end. */
  readonly align?: "start" | "center" | "end";
}

/**
 * A DropdownMenu's open state, and its trigger's handlers, so that a
 * click on the trigger opens it too. Radix toggles one on a press of
 * its trigger, the pointerdown or the key, and ignores the click. But
 * Safari on an iPad moves a tap from just beside a small button onto
 * it: the pointerdown lands on what is under the finger, and only the
 * click reaches the button. A screen reader's activation is a click
 * alone too. So a click no press of the trigger already answered
 * toggles it, unless the press began with the menu open: that press
 * closed it.
 */
function useClickToo() {
  const [open, setOpen] = useState(false);
  const live = useRef({
    open: false,
    // The press under way began with the menu open.
    closing: false,
    // A press of the trigger itself already toggled the menu.
    pressed: false,
  });
  const change = (next: boolean) => {
    live.current.open = next;
    setOpen(next);
  };
  useEffect(() => {
    const down = () => {
      live.current.closing = live.current.open;
      live.current.pressed = false;
    };
    // After the trigger's click, which comes first: the press is over.
    const done = () => {
      live.current.closing = false;
      live.current.pressed = false;
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("click", done);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("click", done);
    };
  }, []);
  return {
    open,
    onOpenChange: change,
    trigger: {
      // Radix's own conditions for toggling.
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button === 0 && !event.ctrlKey) {
          live.current.pressed = true;
        }
      },
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter" || event.key === " ") {
          live.current.pressed = true;
          // A key's click, if one follows, comes before its keyup's
          // next task.
          document.addEventListener(
            "keyup",
            () =>
              setTimeout(() => {
                live.current.pressed = false;
              }),
            { once: true, capture: true },
          );
        }
      },
      onClick: () => {
        if (!live.current.pressed) {
          change(live.current.closing ? false : !live.current.open);
        }
      },
    },
  };
}

export function Menu(props: MenuProps) {
  const { open, onOpenChange, trigger } = useClickToo();
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild {...trigger}>
        {props.trigger}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="vm-menu"
          align={props.align ?? "end"}
          sideOffset={6}
          collisionPadding={16}
        >
          {props.items.map((item) => (
            <DropdownMenu.Item
              key={item.key}
              className="vm-menu-item"
              data-icon={item.icon === undefined ? undefined : ""}
              onSelect={item.onSelect}
            >
              {item.icon}
              <span>{item.label}</span>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The question, read out as the dialog's name: "Delete this story?" */
  readonly title: string;
  /** What doing it does, plainly. */
  readonly children: ReactNode;
  /** The action's word on its button: "Delete". */
  readonly confirm: string;
  /** Its word while it is being done: "Deleting…". */
  readonly busy?: string | null;
  /** An action that destroys, in the attention tone; otherwise primary. */
  readonly destructive?: boolean;
  readonly onConfirm: () => void;
}

/**
 * Asks before an action that can't be undone. Cancel has the focus, so
 * Enter or Escape leaves everything as it was; the action is the
 * dialog's last button, and stays open while it is done, so a refusal
 * can be shown in it.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const busy = props.busy ?? null;
  return (
    <AlertDialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="vm-scrim" />
        <AlertDialog.Content className="vm-dialog">
          <AlertDialog.Title className="vm-dialog-title">
            {props.title}
          </AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="vm-dialog-body">{props.children}</div>
          </AlertDialog.Description>
          <div className="vm-dialog-actions">
            <AlertDialog.Cancel className="vm-button" disabled={busy !== null}>
              Cancel
            </AlertDialog.Cancel>
            <button
              type="button"
              className="vm-button"
              data-variant="primary"
              data-tone={props.destructive === true ? "attention" : undefined}
              disabled={busy !== null}
              onClick={props.onConfirm}
            >
              {busy ?? props.confirm}
            </button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
