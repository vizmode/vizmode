/**
 * What a person fills in or affirms: a text field with its label and a
 * line beneath, a checkbox with what it affirms (Radix's Checkbox), a
 * field whose value is a fact rather than a choice, and a checklist of
 * what something still needs.
 */

import { Check, X } from "lucide-react";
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
}

export function TextField(props: TextFieldProps) {
  const own = useId();
  const id = props.id ?? own;
  const hint = useId();
  return (
    <div
      className="vm-field"
      data-icon={props.icon === undefined ? undefined : ""}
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
        <input
          id={id}
          className="vm-input"
          type={props.type ?? "text"}
          value={props.value}
          onChange={(e: ChangeEvent<HTMLInputElement>) =>
            props.onValueChange(e.target.value)
          }
          {...(props.name === undefined ? {} : { name: props.name })}
          {...(props.placeholder === undefined
            ? {}
            : { placeholder: props.placeholder })}
          {...(props.maxLength === undefined
            ? {}
            : { maxLength: props.maxLength })}
          {...(props.autoComplete === undefined
            ? {}
            : { autoComplete: props.autoComplete })}
          {...(props.hint === undefined ? {} : { "aria-describedby": hint })}
        />
      </span>
      {props.hint !== undefined && (
        <span id={hint} className="vm-hint">
          {props.hint}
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
}

/** What something needs, each item met or not yet, and how. */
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
        </li>
      ))}
    </ul>
  );
}
