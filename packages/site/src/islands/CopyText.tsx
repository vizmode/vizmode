/**
 * Text to copy, with a Copy button: the design system's CopyField as an
 * island. Hydrated when it scrolls into view (client:visible); the text
 * is in the server's HTML, whole and selectable, before.
 */

import { CopyField } from "@vizmode/ui/react";

export interface CopyTextProps {
  readonly text: string;
  /** What is being copied, for a screen reader: "the endpoint". */
  readonly label: string;
  /** On one line, cut short, rather than whole. */
  readonly lines?: 1;
  /** What it shows, if not the text: a link without its scheme. */
  readonly shown?: string;
  /** A command or a config: it wraps only between its words. */
  readonly command?: boolean;
}

export default function CopyText({
  text,
  label,
  lines,
  shown,
  command = false,
}: CopyTextProps) {
  return (
    <CopyField
      text={text}
      what={label}
      wrap={command ? "words" : "anywhere"}
      {...(lines === undefined ? {} : { lines })}
      {...(shown === undefined ? {} : { shown })}
    />
  );
}
