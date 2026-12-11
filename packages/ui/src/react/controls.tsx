/**
 * The small controls, each a Radix primitive in VizMode's classes:
 * a labeled switch, a select, chips to choose one from, chips that are
 * links, and a tooltip.
 */

import { Check, ChevronDown } from "lucide-react";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { useId } from "react";
import {
  Label,
  NavigationMenu,
  Select as RadixSelect,
  Switch,
  ToggleGroup,
  Tooltip,
} from "radix-ui";

export interface SwitchRowProps {
  readonly label: ReactNode;
  /**
   * A line beneath on what it does, or what it means as things stand,
   * which a screen reader hears as it changes.
   */
  readonly hint?: ReactNode;
  /** An icon before the label, for a row among others that have one. */
  readonly icon?: ReactNode;
  readonly checked: boolean;
  readonly onCheckedChange: (on: boolean) => void;
  readonly disabled?: boolean;
  /** Waiting for its change to be taken: shown, and said. */
  readonly busy?: boolean;
}

/** A switch with its label and, beneath, a line on what it does. */
export function SwitchRow(props: SwitchRowProps) {
  const id = useId();
  return (
    <div
      className="vm-switch-row"
      data-icon={props.icon === undefined ? undefined : ""}
    >
      {props.icon !== undefined && (
        <span className="vm-row-lead" aria-hidden="true">
          {props.icon}
        </span>
      )}
      <Label.Root htmlFor={id} className="vm-switch-label">
        <span>{props.label}</span>
        {props.hint !== undefined && (
          <span className="vm-hint" aria-live="polite">
            {props.hint}
          </span>
        )}
      </Label.Root>
      <Switch.Root
        id={id}
        className="vm-switch"
        checked={props.checked}
        onCheckedChange={props.onCheckedChange}
        disabled={props.disabled ?? false}
        aria-busy={props.busy}
      >
        <Switch.Thumb className="vm-switch-thumb" />
      </Switch.Root>
    </div>
  );
}

export interface SubmitSwitchProps {
  readonly checked: boolean;
  /** The field the form sends: `value` when turned on, `off` when off. */
  readonly name: string;
  /** The element that names it, and the one that says what it does. */
  readonly labelledBy: string;
  readonly describedBy?: string;
  /** Waiting for its change to be taken: shown, and said. */
  readonly busy?: boolean;
}

/**
 * A switch that is its form's submit button, for a setting that must
 * work before script arrives: pressed, the form sends `name` as "on"
 * or "off", whichever it turns to. With script, the form's own submit
 * handler takes the post instead. It looks and is heard as the
 * system's switch (role switch, its state, the same thumb).
 */
export function SubmitSwitch(props: SubmitSwitchProps) {
  return (
    <button
      type="submit"
      name={props.name}
      value={props.checked ? "off" : "on"}
      role="switch"
      aria-checked={props.checked}
      aria-labelledby={props.labelledBy}
      {...(props.describedBy === undefined
        ? {}
        : { "aria-describedby": props.describedBy })}
      aria-busy={props.busy === true ? true : undefined}
      className="vm-switch"
      data-state={props.checked ? "checked" : "unchecked"}
    >
      <span className="vm-switch-thumb" />
    </button>
  );
}

export interface SelectProps<T extends string> {
  readonly label: string;
  /** The chosen value, or null for none yet, which shows the placeholder. */
  readonly value: T | null;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly onValueChange: (value: T) => void;
  /** Also posts with a form, under this name. */
  readonly name?: string;
  /** What it says while nothing is chosen. */
  readonly placeholder?: string;
  /** Its label above it (the default), or beside it on one line. */
  readonly layout?: "stacked" | "inline";
  /** A quiet select is its value and a chevron, for a choice made already. */
  readonly variant?: "quiet";
}

/** A labeled select, its options in a menu over the page. */
export function Select<T extends string>(props: SelectProps<T>) {
  const id = useId();
  return (
    <div className="vm-field" data-layout={props.layout}>
      <Label.Root htmlFor={id}>{props.label}</Label.Root>
      <RadixSelect.Root
        value={props.value ?? ""}
        onValueChange={(v) => props.onValueChange(v as T)}
        {...(props.name === undefined ? {} : { name: props.name })}
      >
        <RadixSelect.Trigger
          id={id}
          className="vm-select"
          data-variant={props.variant}
        >
          <RadixSelect.Value
            {...(props.placeholder === undefined
              ? {}
              : { placeholder: props.placeholder })}
          />
          <RadixSelect.Icon asChild>
            <ChevronDown aria-hidden />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            className="vm-menu"
            position="popper"
            sideOffset={6}
            align={props.layout === "inline" ? "end" : "start"}
          >
            <RadixSelect.Viewport>
              {props.options.map((o) => (
                <RadixSelect.Item
                  key={o.value}
                  value={o.value}
                  className="vm-menu-item"
                >
                  <RadixSelect.ItemText>{o.label}</RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator>
                    <Check aria-hidden />
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </div>
  );
}

export interface ChipsProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly items: readonly {
    readonly value: T;
    readonly label: string;
    readonly count?: number;
  }[];
  readonly onValueChange: (value: T) => void;
}

/**
 * Chips to choose one from, as a Radix toggle group: arrow keys move
 * between them, and one is always chosen.
 */
export function Chips<T extends string>(props: ChipsProps<T>) {
  return (
    <ToggleGroup.Root
      type="single"
      className="vm-chips"
      aria-label={props.label}
      value={props.value}
      onValueChange={(v) => {
        if (v !== "") {
          props.onValueChange(v as T);
        }
      }}
    >
      {props.items.map((item) => (
        <ToggleGroup.Item
          key={item.value}
          value={item.value}
          className="vm-chip"
        >
          {item.label}
          {item.count !== undefined && (
            <span className="vm-count">{item.count}</span>
          )}
        </ToggleGroup.Item>
      ))}
    </ToggleGroup.Root>
  );
}

export interface ChipLinksProps {
  readonly label: string;
  /**
   * Chips apart, the default, for filters among many; or `segmented`,
   * joined in one quiet track, for a few orders of the same list.
   */
  readonly variant?: "segmented";
  readonly items: readonly {
    readonly key: string;
    readonly href: string;
    readonly label: string;
    readonly count?: number;
    readonly active: boolean;
    readonly onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
  }[];
}

/**
 * Chips that are links, such as filters a URL carries, so they work
 * without script: Radix's NavigationMenu marks the current one for a
 * screen reader and moves between them with the arrow keys.
 */
export function ChipLinks(props: ChipLinksProps) {
  return (
    <NavigationMenu.Root aria-label={props.label}>
      <NavigationMenu.List className="vm-chips" data-variant={props.variant}>
        {props.items.map((item) => (
          <NavigationMenu.Item key={item.key}>
            <NavigationMenu.Link
              className="vm-chip"
              href={item.href}
              active={item.active}
              {...(item.onClick === undefined ? {} : { onClick: item.onClick })}
            >
              {item.label}
              {item.count !== undefined && (
                <span className="vm-count">{item.count}</span>
              )}
            </NavigationMenu.Link>
          </NavigationMenu.Item>
        ))}
      </NavigationMenu.List>
    </NavigationMenu.Root>
  );
}

/** Which side of its control a tooltip shows on. */
export type TipSide = "top" | "bottom" | "left" | "right";

/**
 * A short name for a control, shown on hover and focus. Tips live
 * inside one TipProvider, which times them together: once one shows,
 * the next shows at once.
 */
export function Tip(props: {
  readonly label: string;
  /** Below its control, unless it sits along the bottom: then above. */
  readonly side?: TipSide;
  readonly children: ReactElement;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{props.children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          className="vm-tooltip"
          side={props.side ?? "bottom"}
          sideOffset={6}
          collisionPadding={8}
        >
          {props.label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Where tips live, a surface's worth: half a second before the first. */
export function TipProvider(props: { readonly children: ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={500}>{props.children}</Tooltip.Provider>
  );
}
