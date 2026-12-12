/**
 * A menu of actions behind a button, the dialog that asks before an
 * action that can't be taken back, and the dialog of a few fields that
 * changes something in place: Radix's DropdownMenu, AlertDialog and
 * Dialog in VizMode's classes. The menu is the overflow people know
 * ("More", three dots), so what is done rarely, renaming and deleting,
 * stays out of the way of what is done often.
 */

import type { FormEvent, ReactElement, ReactNode } from "react";
import { AlertDialog, Dialog, DropdownMenu } from "radix-ui";
import { useClickToo } from "./click-too.ts";
import type { OutsidePress } from "./outside.ts";
import { onOutsidePress } from "./outside.ts";

export interface MenuItem {
  readonly key: string;
  readonly icon?: ReactNode;
  readonly label: string;
  readonly onSelect: () => void;
}

export interface MenuProps {
  /** The button that opens it, a single element. */
  readonly trigger: ReactElement;
  /** Its actions, each a line; or `children`, made of the parts below. */
  readonly items?: readonly MenuItem[];
  readonly children?: ReactNode;
  /** Which side of the button it opens on: below, unless the button is low. */
  readonly side?: "top" | "bottom";
  /** Which edge of the button the menu lines up with; the end. */
  readonly align?: "start" | "center" | "end";
  /** A class of its own, for a menu that lists more than actions. */
  readonly className?: string;
  /** What a press outside the open menu does (outside.ts). */
  readonly outsidePress?: OutsidePress;
}

/**
 * Not modal: the page around stays as it is for a screen reader, its
 * controls never hidden from it while they can still take the focus.
 */
export function Menu(props: MenuProps) {
  const { open, onOpenChange, trigger } = useClickToo();
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenu.Trigger asChild {...trigger}>
        {props.trigger}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={
            props.className === undefined
              ? "vm-menu"
              : `vm-menu ${props.className}`
          }
          side={props.side ?? "bottom"}
          align={props.align ?? "end"}
          sideOffset={6}
          collisionPadding={8}
          {...onOutsidePress(props.outsidePress)}
        >
          {props.items?.map((item) => (
            <MenuAction
              key={item.key}
              {...(item.icon === undefined ? {} : { icon: item.icon })}
              onSelect={item.onSelect}
            >
              {item.label}
            </MenuAction>
          ))}
          {props.children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export interface MenuActionProps {
  readonly icon?: ReactNode;
  /** Does it, and closes the menu. */
  readonly onSelect?: () => void;
  /** A link the line opens, in a tab of its own where it says so. */
  readonly href?: string;
  /** For a link: a file to save, or a tab to open it in. */
  readonly download?: boolean;
  readonly newTab?: boolean;
  /** The line for what is showing now: a chapter playing. */
  readonly current?: boolean;
  /** A line that says how something stands, and can't be chosen. */
  readonly disabled?: boolean;
  /** A second line beneath, quieter; in the attention tone if it says what went wrong. */
  readonly hint?: ReactNode;
  readonly hintTone?: "attention";
  readonly children: ReactNode;
}

/** One line of a menu: an action, or a link. */
export function MenuAction(props: MenuActionProps) {
  const body = (
    <>
      {props.icon}
      <span className="vm-menu-text">
        <span>{props.children}</span>
        {props.hint !== undefined && (
          <span className="vm-hint" data-tone={props.hintTone}>
            {props.hint}
          </span>
        )}
      </span>
    </>
  );
  const common = {
    className: "vm-menu-item",
    "data-icon": props.icon === undefined ? undefined : "",
    "aria-current": props.current === true ? ("true" as const) : undefined,
    disabled: props.disabled ?? false,
    ...(props.onSelect === undefined ? {} : { onSelect: props.onSelect }),
  };
  if (props.href !== undefined) {
    return (
      <DropdownMenu.Item {...common} asChild>
        <a
          href={props.href}
          {...(props.download === true ? { download: true } : {})}
          {...(props.newTab === true
            ? { target: "_blank", rel: "noopener noreferrer" }
            : {})}
        >
          {body}
        </a>
      </DropdownMenu.Item>
    );
  }
  return <DropdownMenu.Item {...common}>{body}</DropdownMenu.Item>;
}

export interface MenuSwitchProps {
  readonly icon?: ReactNode;
  readonly checked: boolean;
  readonly onCheckedChange: (on: boolean) => void;
  /** A second line beneath, quieter: what it means as things stand. */
  readonly hint?: ReactNode;
  /** Waiting for its change to be taken: shown, and said. */
  readonly busy?: boolean;
  readonly children: ReactNode;
}

/**
 * A line of a menu that is a setting, on or off: a checkbox item, as a
 * screen reader hears it, drawn as the design system's switch. Pressing
 * it changes the setting and leaves the menu open, so the person sees
 * it take.
 */
export function MenuSwitch(props: MenuSwitchProps) {
  const state = props.checked ? "checked" : "unchecked";
  return (
    <DropdownMenu.CheckboxItem
      className="vm-menu-item"
      data-switch=""
      data-icon={props.icon === undefined ? undefined : ""}
      checked={props.checked}
      aria-busy={props.busy === true ? true : undefined}
      onCheckedChange={(on) => {
        if (props.busy !== true) {
          props.onCheckedChange(on);
        }
      }}
      onSelect={(e) => e.preventDefault()}
    >
      {props.icon}
      <span className="vm-menu-text">
        <span>{props.children}</span>
        {props.hint !== undefined && (
          <span className="vm-hint">{props.hint}</span>
        )}
      </span>
      <span className="vm-switch" data-state={state} aria-hidden="true">
        <span className="vm-switch-thumb" />
      </span>
    </DropdownMenu.CheckboxItem>
  );
}

/** A menu's heading, or the heading of a group of its lines. */
export function MenuLabel(props: { readonly children: ReactNode }) {
  return (
    <DropdownMenu.Label className="vm-menu-label">
      {props.children}
    </DropdownMenu.Label>
  );
}

/** A hairline between groups of a menu's lines. */
export function MenuSeparator() {
  return <DropdownMenu.Separator className="vm-menu-separator" />;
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
  /**
   * The action waits until the person has done what the dialog asks
   * first, such as typing a name to say they mean it.
   */
  readonly confirmDisabled?: boolean;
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
              disabled={busy !== null || props.confirmDisabled === true}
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

export interface FormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** What it changes, read out as the dialog's name: "Edit details". */
  readonly title: string;
  /** Its fields, then any note on what saving does. */
  readonly children: ReactNode;
  /** The action's word on its button: "Save". */
  readonly submit: string;
  /** Its word while it is being done: "Saving…". */
  readonly busy?: string | null;
  /** The action waits until the fields can be taken. */
  readonly submitDisabled?: boolean;
  readonly onSubmit: () => void;
  /**
   * Cancel's word; null for no Cancel, once there is nothing left to
   * cancel and the action only closes it ("Done").
   */
  readonly cancel?: string | null;
  /**
   * Where the focus goes once it closes: the control that opened it, or
   * where to go on when that control is gone, or was in a menu that
   * closed. A dialog opened from no trigger of its own otherwise leaves
   * the focus nowhere.
   */
  readonly returnFocus?: () => HTMLElement | null;
  /**
   * The field that has the focus as it opens, where it isn't the first:
   * taken as it opens, so a surface it opens over, whose focus it holds,
   * can't take it back. A field's own autoFocus can't do that there.
   */
  readonly initialFocus?: () => HTMLElement | null;
}

/**
 * A few fields to change something in place, such as a story's name,
 * over a scrim: Radix's Dialog, in ConfirmDialog's classes. Its first
 * field has the focus; Enter in a one-line field saves, and Escape or
 * Cancel leaves everything as it was. It stays open while saving, so a
 * refusal can be shown in it, and can't be closed until the answer
 * comes.
 */
export function FormDialog(props: FormDialogProps) {
  const busy = props.busy ?? null;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy === null && props.submitDisabled !== true) {
      props.onSubmit();
    }
  };
  return (
    <Dialog.Root
      open={props.open}
      onOpenChange={(open) => {
        if (busy === null) {
          props.onOpenChange(open);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="vm-scrim" />
        <Dialog.Content
          className="vm-dialog"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            const to = props.initialFocus?.() ?? null;
            if (to !== null) {
              event.preventDefault();
              to.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            const to = props.returnFocus?.() ?? null;
            if (to !== null) {
              event.preventDefault();
              to.focus();
            }
          }}
        >
          <form className="vm-dialog-form" onSubmit={submit} noValidate>
            <Dialog.Title className="vm-dialog-title">
              {props.title}
            </Dialog.Title>
            {props.children}
            <div className="vm-dialog-actions">
              {props.cancel !== null && (
                <Dialog.Close
                  type="button"
                  className="vm-button"
                  disabled={busy !== null}
                >
                  {props.cancel ?? "Cancel"}
                </Dialog.Close>
              )}
              <button
                type="submit"
                className="vm-button"
                data-variant="primary"
                disabled={busy !== null || props.submitDisabled === true}
              >
                {busy ?? props.submit}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
