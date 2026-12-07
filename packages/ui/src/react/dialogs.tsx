/**
 * A menu of actions behind a button, and the dialog that asks before
 * an action that can't be taken back: Radix's DropdownMenu and
 * AlertDialog in VizMode's classes. The menu is the overflow people
 * know ("More", three dots), so what is done rarely, deleting above
 * all, stays out of the way of what is done often.
 */

import type { ReactElement, ReactNode } from "react";
import { AlertDialog, DropdownMenu } from "radix-ui";
import { useClickToo } from "./click-too.ts";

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
