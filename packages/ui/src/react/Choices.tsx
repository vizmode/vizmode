/**
 * One choice among a few, each a row or a tile that says what it is
 * (a series with its cover and count, a poster), the whole of it the
 * target: Radix's RadioGroup in VizMode's classes. The arrow keys move
 * between the choices, and a disabled one is passed over. Where the
 * choices sit, a list or a grid, is the surface's (`className`).
 */

import type { ReactNode } from "react";
import { RadioGroup } from "radix-ui";

export interface ChoiceItem<T extends string> {
  readonly value: T;
  /** What it is: its name is its text, read as the radio's name. */
  readonly label: ReactNode;
  readonly disabled?: boolean;
}

export interface ChoicesProps<T extends string> {
  /** What is being chosen, for a screen reader: "Series". */
  readonly label: string;
  readonly value: T | null;
  readonly onValueChange: (value: T) => void;
  readonly items: readonly ChoiceItem<T>[];
  readonly className?: string;
}

export function Choices<T extends string>(props: ChoicesProps<T>) {
  return (
    <RadioGroup.Root
      className={
        props.className === undefined
          ? "vm-choices"
          : `vm-choices ${props.className}`
      }
      aria-label={props.label}
      value={props.value ?? ""}
      onValueChange={(v) => props.onValueChange(v as T)}
    >
      {props.items.map((item) => (
        <RadioGroup.Item
          key={item.value}
          className="vm-choice"
          value={item.value}
          disabled={item.disabled ?? false}
        >
          <span className="vm-choice-mark" aria-hidden="true">
            <RadioGroup.Indicator className="vm-choice-dot" />
          </span>
          {item.label}
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
