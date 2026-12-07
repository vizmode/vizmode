/**
 * Copying text wherever a page is, a host's sandboxed frame included,
 * where what is allowed differs by browser and by what the host grants
 * the frame:
 *
 * 1. The clipboard API. Safari allows it in a sandboxed frame on a
 *    click; Chrome refuses it ("The Clipboard API has been blocked")
 *    unless the host's frame grants `clipboard-write`.
 * 2. Copying the selection of what shows the text,
 *    `document.execCommand("copy")`, which Chrome still allows such a
 *    frame on a click, even after the clipboard API's refusal, within
 *    the click's moment.
 * 3. Neither: the text is left selected, for the person to copy
 *    themselves, and the caller says how.
 *
 * What shows the text is a field (its value) or any other element (its
 * text). Measured in Chrome and WebKit with the in-chat view's sandbox
 * and policy, by packages/mcp's share-view e2e.
 */

/** How a copy went: on the clipboard, or left selected to copy by hand. */
export type Copied = "copied" | "selected";

/** What copying needs of the page: in a browser, the page's own. */
export interface CopyEnv {
  readonly writeText?: ((text: string) => Promise<void>) | undefined;
  /** Copies what is selected; false where it is refused. */
  readonly copySelection: () => boolean;
}

/** What shows the text to copy: a field, or an element holding it as text. */
export type Shown = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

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

function isField(el: Shown): el is HTMLInputElement | HTMLTextAreaElement {
  return "setSelectionRange" in el;
}

/** The text an element shows. */
function textOf(el: Shown): string | null {
  return isField(el) ? el.value : el.textContent;
}

/** Selects all of what shows the text, as a person would to copy it. */
export function selectAll(el: Shown): void {
  if (isField(el)) {
    el.focus({ preventScroll: true });
    el.select();
    // iOS selects nothing on select() alone.
    el.setSelectionRange(0, el.value.length);
    return;
  }
  const selection = getSelection();
  if (selection !== null) {
    const range = document.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

/**
 * Copies `text`, which `shown` shows whole, by the first way the page
 * allows. Called from a click, so the click's permission still holds
 * for the second way.
 */
export async function copyText(
  text: string,
  shown: Shown,
  env: CopyEnv = pageEnv(),
): Promise<Copied> {
  if (env.writeText !== undefined) {
    try {
      await env.writeText(text);
      return "copied";
    } catch {
      // Refused: the selection may still be copied.
    }
  }
  selectAll(shown);
  if (textOf(shown) === text && env.copySelection()) {
    return "copied";
  }
  selectAll(shown);
  return "selected";
}

/**
 * How to copy what was left selected: by touch, the system's own menu;
 * with a keyboard, the shortcut.
 */
export function copyHint(o: { touch: boolean; mac: boolean }): string {
  return o.touch
    ? "Press and hold, then Copy"
    : `Press ${o.mac ? "⌘C" : "Ctrl+C"} to copy`;
}
