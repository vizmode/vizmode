/**
 * Something to copy: its text in a well, and a button that copies it
 * and says so in its own words ("Copied"), which a screen reader hears.
 * Copying goes as far as the page allows (copy.ts): the clipboard,
 * then the text's selection, and where neither may be copied, the text
 * is left selected and a line beneath says how to copy it by hand.
 *
 * On one line the text is a read-only field, which a person can tap or
 * click to select; it may show the text shortened (a link without its
 * scheme) and holds it whole whenever it is selected. It is out of the
 * tab order: from the keyboard, Copy is the way, and a surface that
 * opens on a field to copy focuses its Copy, not a selection. Longer, the text
 * shows whole, or clamped to three lines.
 */

import { Check, Copy } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { Copied } from "./copy.ts";
import { copyHint, copyText, selectAll } from "./copy.ts";

export interface CopyFieldProps {
  /** The text to copy; null while it is still coming, which says so. */
  readonly text: string | null;
  /**
   * What is copied, said after the button's word to a screen reader
   * where the word alone doesn't say it: "the endpoint" after "Copy".
   */
  readonly what?: string;
  /** Shows the text on one line, three, or whole (the default). */
  readonly lines?: 1 | 3;
  /**
   * Where a long text may wrap: anywhere (the default), or, for a
   * command, only between its words, so no line breaks inside a flag
   * after its hyphen. A word wider than the well still wraps inside.
   */
  readonly wrap?: "anywhere" | "words";
  /** What the field shows, if not the text itself: a link without its scheme. */
  readonly shown?: string;
  /** The button's word before it is pressed: "Copy" by default. */
  readonly label?: string;
  /** The button's weight: quiet by default, primary where copying is the point. */
  readonly variant?: "quiet" | "primary";
  /** The field's name, for a screen reader: "Link". */
  readonly name?: string;
  /**
   * Shows the name before the well, with this icon, for fields listed
   * one under another: "Link", "Embed".
   */
  readonly icon?: ReactNode;
}

/** How long the button says "Copied". */
const SAID_MS = 1800;

export function CopyField({
  text,
  what,
  lines,
  wrap = "anywhere",
  shown,
  label = "Copy",
  variant = "quiet",
  name,
  icon,
}: CopyFieldProps) {
  const held = useRef<HTMLElement | null>(null);
  const hold = (el: HTMLElement | null) => {
    held.current = el;
  };
  const [said, setSaid] = useState<Copied | null>(null);
  // The field holds the text whole while it is selected.
  const [whole, setWhole] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (said !== "copied") {
      return undefined;
    }
    const t = setTimeout(() => setSaid(null), SAID_MS);
    return () => clearTimeout(t);
  }, [said]);
  const copy = () => {
    const el = held.current;
    if (text === null || el === null) {
      return;
    }
    // The text whole before copying may select it.
    flushSync(() => setWhole(true));
    void copyText(text, el).then((how) => {
      setSaid(how);
      if (how === "copied") {
        // Nothing left selected behind a copy that went through.
        if (el instanceof HTMLInputElement) {
          el.setSelectionRange(0, 0);
          el.blur();
        } else {
          getSelection()?.removeAllRanges();
        }
        setWhole(false);
        setHint(null);
      } else {
        setHint(
          copyHint({
            touch: matchMedia("(pointer: coarse)").matches,
            mac: /Mac|iPhone|iPad/.test(navigator.platform),
          }),
        );
      }
    });
  };
  const showing = text === null ? "" : whole ? text : (shown ?? text);
  return (
    <div
      className="vm-copy-field"
      data-named={icon === undefined ? undefined : ""}
    >
      {icon !== undefined && (
        <span className="vm-row-lead" aria-hidden="true">
          {icon}
          <span className="vm-row-lead-text">{name}</span>
        </span>
      )}
      <div className="vm-copy">
        {lines === 1 ? (
          <input
            ref={hold}
            className="vm-copy-text"
            readOnly
            tabIndex={-1}
            value={showing}
            placeholder={text === null ? "Loading…" : undefined}
            {...(shown === undefined || text === null ? {} : { title: text })}
            aria-label={name ?? what ?? "Text to copy"}
            spellCheck={false}
            onFocus={(e) => {
              const f = e.currentTarget;
              flushSync(() => setWhole(true));
              selectAll(f);
            }}
            onBlur={() => setWhole(false)}
          />
        ) : (
          <code ref={hold} className="vm-copy-text" data-lines={lines}>
            {wrap === "words"
              ? showing.split(/(\s+)/).map((part, i) =>
                  i % 2 === 1 || part === "" ? (
                    part
                  ) : (
                    <span key={i} className="vm-copy-word">
                      {part}
                    </span>
                  ),
                )
              : showing}
          </code>
        )}
        <button
          type="button"
          className="vm-button"
          data-variant={variant}
          data-size="sm"
          disabled={text === null}
          onClick={copy}
        >
          {said === "copied" ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-live="polite">{said === "copied" ? "Copied" : label}</span>
          {what !== undefined && (
            <span className="vm-visually-hidden"> {what}</span>
          )}
        </button>
      </div>
      {said === "selected" && hint !== null && (
        <p className="vm-hint vm-copy-hint" role="status">
          {hint}
        </p>
      )}
    </div>
  );
}
