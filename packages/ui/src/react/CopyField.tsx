/**
 * Something to copy: its text, shown whole or clamped to a few lines,
 * and a button that copies it and says so in its own label ("Copied"),
 * which a screen reader hears through the button's live status.
 */

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

export interface CopyFieldProps {
  readonly text: string;
  /** What is copied, for the button's name: "Copy the link". */
  readonly what: string;
  /** Shows the text on one line, three, or whole (the default). */
  readonly lines?: 1 | 3;
}

/** How long the button says "Copied". */
const SAID_MS = 1800;

export function CopyField({ text, what, lines }: CopyFieldProps) {
  const [copied, setCopied] = useState<boolean | null>(null);
  useEffect(() => {
    if (copied === null) {
      return undefined;
    }
    const t = setTimeout(() => setCopied(null), SAID_MS);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <div className="vm-copy">
      <code className="vm-copy-text" data-lines={lines}>
        {text}
      </code>
      <button
        type="button"
        className="vm-button"
        data-variant="quiet"
        data-size="sm"
        onClick={copy}
        aria-label={`Copy ${what}`}
      >
        {copied === true ? <Check aria-hidden /> : <Copy aria-hidden />}
        <span aria-live="polite">
          {copied === true
            ? "Copied"
            : copied === false
              ? "Select and copy"
              : "Copy"}
        </span>
      </button>
    </div>
  );
}
