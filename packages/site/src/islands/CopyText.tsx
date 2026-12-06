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
}

export default function CopyText({ text, label }: CopyTextProps) {
  return <CopyField text={text} what={label} />;
}
