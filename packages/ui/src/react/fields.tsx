/**
 * What a person fills in or affirms: a text field, on one line or
 * several, with its label and a line beneath, a checkbox with what it affirms (Radix's Checkbox), a
 * field whose value is a fact rather than a choice, and a checklist of
 * what something still needs.
 */

import { Check, CircleAlert, CircleCheck, LoaderCircle, X } from "lucide-react";
import type { ChangeEvent, ReactNode } from "react";
import { useId } from "react";
import { Checkbox, Label } from "radix-ui";

export interface TextFieldProps {
  readonly label: string;
  /** Says the label to a screen reader only, where an icon or the page says it. */
  readonly labelHidden?: boolean;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  /** A line beneath on what it is for. */
  readonly hint?: ReactNode;
  /** An icon at the field's start: a search's magnifier. */
  readonly icon?: ReactNode;
  readonly type?: "text" | "search";
  /** Larger and round, for the one thing a page asks for: a search. */
  readonly size?: "lg";
  /** Also posts with a form, under this name. */
  readonly name?: string;
  readonly placeholder?: string;
  readonly maxLength?: number;
  readonly autoComplete?: string;
  readonly id?: string;
  /** Shown inside the field before the value, never part of it: a handle's "@". */
  readonly prefix?: string;
  /**
   * What the field says of its value as it is typed, such as whether a
   * handle is free; null for nothing yet. A field given a status keeps a
   * line for it, read out as it changes, so the page holds still as it
   * comes and goes; one never given one has none.
   */
  readonly status?: FieldStatus | null;
  /** Tells assistive technology the value is wrong as it stands. */
  readonly invalid?: boolean;
  readonly autoFocus?: boolean;
  readonly spellCheck?: boolean;
  /**
   * Several lines, for text that runs to a sentence or two, such as a
   * description: this many tall, wrapping as it is typed, and taller as
   * the person drags it. Enter starts a new line rather than saving.
   */
  readonly lines?: number;
}

/** What a field says of its value as it is typed. */
export interface FieldStatus {
  /** `checking` while an answer is awaited; the others say what came back. */
  readonly tone: "checking" | "success" | "attention";
  readonly text: string;
}

const STATUS_ICONS = {
  checking: LoaderCircle,
  success: CircleCheck,
  attention: CircleAlert,
} as const;

export function TextField(props: TextFieldProps) {
  const own = useId();
  const id = props.id ?? own;
  const hint = useId();
  const statusId = useId();
  const status = props.status ?? null;
  const StatusIcon = status === null ? null : STATUS_ICONS[status.tone];
  const described = [
    props.hint === undefined ? null : hint,
    props.status === undefined ? null : statusId,
  ].filter((x) => x !== null);
  // What a field has, on one line or several.
  const common = {
    id,
    value: props.value,
    ...(props.name === undefined ? {} : { name: props.name }),
    ...(props.placeholder === undefined
      ? {}
      : { placeholder: props.placeholder }),
    ...(props.maxLength === undefined ? {} : { maxLength: props.maxLength }),
    ...(props.autoComplete === undefined
      ? {}
      : { autoComplete: props.autoComplete }),
    ...(props.spellCheck === undefined
      ? {}
      : { spellCheck: props.spellCheck, autoCapitalize: "off" }),
    ...(props.autoFocus === true ? { autoFocus: true } : {}),
    ...(props.invalid === true ? { "aria-invalid": true } : {}),
    ...(described.length === 0
      ? {}
      : { "aria-describedby": described.join(" ") }),
  };
  return (
    <div
      className="vm-field"
      data-icon={props.icon === undefined ? undefined : ""}
      data-prefix={props.prefix === undefined ? undefined : ""}
      data-size={props.size}
    >
      <Label.Root
        htmlFor={id}
        className={
          props.labelHidden === true ? "vm-visually-hidden" : undefined
        }
      >
        {props.label}
      </Label.Root>
      <span className="vm-input-wrap">
        {props.icon !== undefined && (
          <span className="vm-input-icon" aria-hidden="true">
            {props.icon}
          </span>
        )}
        {props.prefix !== undefined && (
          <span className="vm-input-prefix" aria-hidden="true">
            {props.prefix}
          </span>
        )}
        {props.lines === undefined ? (
          <input
            className="vm-input"
            type={props.type ?? "text"}
            onChange={(e: ChangeEvent<HTMLInputElement>) =>
              props.onValueChange(e.target.value)
            }
            {...common}
          />
        ) : (
          <textarea
            className="vm-input"
            data-lines=""
            rows={props.lines}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
              props.onValueChange(e.target.value)
            }
            {...common}
          />
        )}
      </span>
      {props.hint !== undefined && (
        <span id={hint} className="vm-hint">
          {props.hint}
        </span>
      )}
      {props.status !== undefined && (
        <span
          id={statusId}
          className="vm-field-status"
          data-tone={status?.tone}
          aria-live="polite"
        >
          {StatusIcon !== null && <StatusIcon aria-hidden />}
          {status?.text}
        </span>
      )}
    </div>
  );
}

export interface CheckRowProps {
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  /** What checking it affirms, in the person's own voice. */
  readonly children: ReactNode;
}

/** A checkbox and what it affirms, read as one, the whole line its target. */
export function CheckRow(props: CheckRowProps) {
  const id = useId();
  return (
    <div className="vm-check">
      <Checkbox.Root
        id={id}
        className="vm-checkbox"
        checked={props.checked}
        onCheckedChange={(on) => props.onCheckedChange(on === true)}
      >
        <Checkbox.Indicator className="vm-checkbox-mark">
          <Check aria-hidden />
        </Checkbox.Indicator>
      </Checkbox.Root>
      <Label.Root htmlFor={id}>{props.children}</Label.Root>
    </div>
  );
}

/** A field whose value is a fact, not a choice: a license a copy must keep. */
export function FieldValue(props: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="vm-field" data-layout="inline">
      <span>{props.label}</span>
      <span className="vm-field-value">{props.children}</span>
    </div>
  );
}

export interface ChecklistItem {
  readonly label: string;
  readonly met: boolean;
  /** How to meet it, beneath, while it isn't met. */
  readonly help?: string;
  /**
   * What meets it, at the item's end while it isn't met: a button's
   * word ("Add") and its whole name for a screen reader ("Add a title").
   */
  readonly action?: {
    readonly label: string;
    readonly name: string;
    readonly onSelect: () => void;
  };
}

/**
 * What something needs, each item met or not yet, and how: said beneath
 * it, or done from a button at its end.
 */
export function Checklist(props: {
  /** What the list is: "What the gallery asks". */
  readonly label: string;
  readonly items: readonly ChecklistItem[];
}) {
  return (
    <ul className="vm-checklist" aria-label={props.label}>
      {props.items.map((item) => (
        <li key={item.label} data-met={item.met}>
          {item.met ? <Check aria-label="Done" /> : <X aria-label="Not yet" />}
          <span>
            {item.label}
            {!item.met && item.help !== undefined && (
              <span className="vm-hint">{item.help}</span>
            )}
          </span>
          {!item.met && item.action !== undefined && (
            <button
              type="button"
              className="vm-button"
              data-size="sm"
              aria-label={item.action.name}
              onClick={item.action.onSelect}
            >
              {item.action.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
