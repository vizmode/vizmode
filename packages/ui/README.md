# @vizmode/ui

VizMode's design system: the one place a color, a size, a space, a radius, a shadow or a motion is decided, and the components built from them. vizmode.ai (`packages/site`) and the player's chrome (`packages/viewer`) are built on it, and the sign-in pages (`packages/auth`) can take its CSS as it is.

## What it holds

- **`src/tokens.css`**: the site's tokens. Colors restate `brand/tokens.css`, each written once for both themes with `light-dark()`. A page follows the system's color scheme, or the one it sets with `data-theme="light"` or `"dark"`. `test/tokens.test.ts` holds the colors to the brand's.
  - Depth: four layers, each its own tone in both themes, with an elevation for each. The page (`--vm-page`); a surface on it (`--vm-surface`: a card, the conversation, a player's frame, the sign-in card); an overlay above it (`--vm-overlay`: a popover, a sheet, a menu); and a well sunk into any of them (`--vm-well`: a field to copy from). In dark each layer is a step lighter; in light the page is a warm gray and what comes forward is white, told apart by its shadow. Dim text takes `--vm-dim-text`, which holds 4.5:1 on every layer.
  - Type: faces, sizes from 13 to 56, leading.
  - Space, on a 4px grid, with two half steps (`--vm-space-1-5`, `--vm-space-2-5`) for an icon beside its word and a label over its field.
  - Control heights, radii, elevation, motion (none under reduced motion), and layers.
  - Density (`--vm-inset`, `--vm-stack`) and the few components' own measures and colors (a popover's width, an icon button's ink, a tooltip's ground), which is where one surface's components differ from another's.
- **`src/components.css`**: the components as plain CSS, for a page with no script.
  - Buttons, links, fields, cards, chips, badges and notes.
  - A field to copy from, a switch, a checkbox, a checklist, an icon button and a button that reads as a link.
  - A list of rows, as a menu or a share sheet lists what it offers, and a progress bar.
  - The surfaces that float over a page: popover, sheet, tooltip, menu, and a dialog that asks before what can't be undone, with a head that carries Back and Close.
  - A button that is only its icon, as tall as the buttons beside it (`data-shape="icon"`), named by its `aria-label`.
  - A settings page's parts: sections (`.vm-settings-section`, its title `.vm-settings-title`), each a surface of rows (`.vm-settings-card`, `.vm-setting`), a row saying what a setting is and what it is now with its control at its end (beneath, on a phone), and a row opened to change it (`.vm-setting-form`). A section in the attention tone (`data-tone="attention"`) holds what can't be undone, its button an outline in that tone (`data-tone="attention"` on a button with no variant).
  - A person's mark, the first letter of their handle in a disc (`.vm-avatar`), and the button it makes (`.vm-avatar-button`), as the account menu opens.
  - State is read from attributes that both Radix and plain HTML set (`aria-pressed`, `aria-current`, `data-state`, `disabled`), never from a class of its own.
- **`src/react`** (`@vizmode/ui/react`): the same components in React on Radix, carrying the same classes, so a control looks the same whether script drew it or the server did.
  - `Popover`, and `Popsheet`: a popover on a wide screen, a bottom sheet on a phone, with a Back button when its contents go one level in. Opened by a button the page can't hold, such as a framed player's, it takes no trigger and opens beside an `anchor`, that button's box.
  - `Menu`, the overflow people know (More, three dots), from a list of actions or from its parts (`MenuAction`, a line that acts or links, with a hint, current or disabled; `MenuLabel`; `MenuSeparator`). Not modal: the page around it is never hidden from a screen reader. A press outside closes it and does what it pressed, or, over the player's scene, only closes it (`outsidePress="closes"`, as a Popover can too).
  - `ConfirmDialog`, on Radix's AlertDialog, with Cancel focused first and, for what destroys, its action in the attention tone (`data-tone="attention"` on a primary button); its action can wait until the person has done what it asks (`confirmDisabled`), as typing their handle before deleting their account. A menu headed by whose it is takes `className="vm-menu-whose"`, its first `MenuLabel` then the name.
  - `FormDialog`, on Radix's Dialog, in the same classes: a few fields that change something in place, such as a story's name, with Cancel and a primary action. Its first field has the focus, Enter in a one-line field saves, and it stays open while saving, so a refusal can be shown in it.
  - `IconButton` and `IconToggle` (Radix's Toggle), each named by its tooltip (`Tip`, inside a `TipProvider`). A toggle keeps its name and says its state as pressed; held, it says why.
  - `CopyField`, which copies as far as the page allows (`copy.ts`: the clipboard, then the selection, then the text left selected with a line on how to copy it), on one line, three or whole, optionally named before its well. A command or a config can wrap only between its words (`wrap="words"`), so no line breaks after a flag's hyphen.
  - `SwitchRow`, `Select`, `TextField`, `CheckRow` (Radix's Checkbox), `FieldValue`, `Checklist`, `Chips` and `ChipLinks`. A `TextField` can run to several lines (`lines`, for a description), hold a prefix that is no part of its value (a handle's `@`), and say what it makes of its value as it is typed (`status`: checking, success or attention, in a live line it keeps, so the page holds still).
  - `List` and `ListRow` (a button, a link, or a row holding a control of its own), and `Progress` (Radix's).

## Using it

Load the surface's tokens, then `components.css`, then the page's own styles, which take every value from a token. The host page loads the fonts (Inter, Inter Display, JetBrains Mono); the tokens only name them.

A page with no script, like the sign-in pages, needs only the two CSS files. A Worker can import them as text and inline them.

## The player draws the same components in its own tokens

The player's chrome (`packages/viewer`: its bar, menus, tooltips and Share popover) is built from these components, React and CSS alike, but in its own tokens, `packages/viewer/src/ui/tokens.css`, which state the same names in other values. Its palette is matched to Claude's interface rather than to the site's (an ink of `#ececec` where the brand's is `#f1efe8`, for one), because the viewer lives inside Claude, in a reply's view, where matching Claude's own controls matters more than matching vizmode.ai. It is denser too: a bar's controls and a popover over a scene a few hundred pixels tall. On the site, the player plays inside a story's sandboxed frame, so the two never sit side by side on one surface. The one control of the player's not built here is its timeline (`Scrubber.tsx`, on Radix's Slider), which no other surface has.

`test/tokens.test.ts` holds that every token a component uses is defined by both token files, and that the site's `--vm-scene-*` colors, shown where a player will draw before it has, are the player's own.

## Keeping it

`test/system.test.ts` fails when the site (`packages/site`), the player's chrome (`packages/viewer/src/ui` and its `style.css`) or the system itself:

- builds a widget by hand where the system has one: a widget's ARIA role (`dialog`, `menu`, `switch`, `progressbar` and the rest), `aria-haspopup`, `aria-modal`, a native `<dialog>`, `<select>`, `<details>`, checkbox, radio or range;
- handles Escape or a click outside itself (`document.addEventListener("pointerdown", …)` and the like);
- imports Radix outside the system's components;
- writes its own `<input>` or `<textarea>`, rather than the system's field (a form's hidden value aside);
- gives an element an inline `style`;
- writes in a stylesheet a color, or a space, radius or type size in pixels over a hairline's 2px, that is not a token.

What is allowed anyway is listed in the test's `ALLOWED`, each entry with its reason; an entry that no longer excuses anything fails too. Each surface's styles may use only the tokens its own token file defines.
