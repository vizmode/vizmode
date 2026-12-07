/**
 * Copying text from inside a host's sandboxed frame, where what is
 * allowed differs by browser and by what the host grants the frame:
 *
 * 1. The clipboard API. Safari allows it in a sandboxed frame on a
 *    click; Chrome refuses it ("The Clipboard API has been blocked")
 *    unless the host's frame grants `clipboard-write`.
 * 2. Copying the selection of a field, `document.execCommand("copy")`,
 *    which Chrome still allows such a frame on a click, even after the
 *    clipboard API's refusal, within the click's moment.
 * 3. Neither: the text is left selected in its field, for the person to
 *    copy themselves, and the caller says how.
 *
 * Measured in Chrome and WebKit with the view's sandbox and policy, by
 * packages/mcp's share-view e2e.
 */

/** How a copy went: on the clipboard, or left selected to copy by hand. */
export type Copied = "copied" | "selected";

/** What copying needs of the page: in a browser, the page's own. */
export interface CopyEnv {
  readonly writeText?: ((text: string) => Promise<void>) | undefined;
  /** Copies what is selected; false where it is refused. */
  readonly copySelection: () => boolean;
}

function pageEnv(): CopyEnv {
  const clipboard =
    typeof navigator === "undefined" ? undefined : navigator.clipboard;
  return {
    writeText:
      typeof clipboard?.writeText === "function"
        ? (text) => clipboard.writeText(text)
        : undefined,
    copySelection: () => {
      try {
        return document.execCommand("copy");
      } catch {
        return false;
      }
    },
  };
}

/** Selects all of a field's text, as a person would to copy it. */
export function selectAll(field: HTMLInputElement | HTMLTextAreaElement): void {
  field.focus({ preventScroll: true });
  field.select();
  // iOS selects nothing on select() alone.
  field.setSelectionRange(0, field.value.length);
}

/**
 * Copies `text`, which `field` shows whole, by the first way the page
 * allows. Called from a click, so the click's permission still holds
 * for the second way.
 */
export async function copyText(
  text: string,
  field: HTMLInputElement | HTMLTextAreaElement,
  env: CopyEnv = pageEnv(),
): Promise<Copied> {
  if (env.writeText !== undefined) {
    try {
      await env.writeText(text);
      return "copied";
    } catch {
      // Refused: the field's selection may still be copied.
    }
  }
  selectAll(field);
  if (field.value === text && env.copySelection()) {
    return "copied";
  }
  selectAll(field);
  return "selected";
}

/**
 * How to copy a field left selected: by touch, the system's own menu;
 * with a keyboard, the shortcut.
 */
export function copyHint(o: { touch: boolean; mac: boolean }): string {
  return o.touch
    ? "Press and hold, then Copy"
    : `Press ${o.mac ? "⌘C" : "Ctrl+C"} to copy`;
}
