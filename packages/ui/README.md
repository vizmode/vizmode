# @vizmode/ui

VizMode's design system: the one place a color, a size, a space, a radius, a shadow or a motion is decided, and the components built from them. vizmode.ai (`packages/site`) is built on it, and the sign-in pages (`packages/auth`) can take its CSS as it is.

## What it holds

- **`src/tokens.css`**: the tokens. Colors restate `brand/tokens.css`, each written once for both themes with `light-dark()`. A page follows the system's color scheme, or the one it sets with `data-theme="light"` or `"dark"`. `test/tokens.test.ts` holds the colors to the brand's.
  - Depth: four layers, each its own tone in both themes, with an elevation for each. The page (`--vm-page`); a surface on it (`--vm-surface`: a card, the conversation, a player's frame, the sign-in card); an overlay above it (`--vm-overlay`: a popover, a sheet, a menu); and a well sunk into any of them (`--vm-well`: a field to copy from). In dark each layer is a step lighter; in light the page is a warm gray and what comes forward is white, told apart by its shadow. Dim text takes `--vm-dim-text`, which holds 4.5:1 on every layer.
  - Type: faces, sizes from 13 to 56, leading.
  - Space, on a 4px grid.
  - Control heights, radii, elevation, motion (none under reduced motion), and layers.
- **`src/components.css`**: the components as plain CSS, for a page with no script.
  - Buttons, links, fields, cards, chips, badges and notes.
  - A field to copy from, a switch, an icon button and a button that reads as a link.
  - A list of rows, as a menu or a share sheet lists what it offers.
  - The surfaces that float over a page: popover, sheet, tooltip, menu, and a dialog that asks before what can't be undone, with a head that carries Back and Close.
  - A button that is only its icon, as tall as the buttons beside it (`data-shape="icon"`), named by its `aria-label`.
  - State is read from attributes that both Radix and plain HTML set (`aria-pressed`, `aria-current`, `data-state`, `disabled`), never from a class of its own.
- **`src/react`** (`@vizmode/ui/react`): the same components in React on Radix, carrying the same classes, so a control looks the same whether script drew it or the server did.
  - `Popsheet`: a popover on a wide screen, a bottom sheet on a phone, with a Back button when its contents go one level in.
  - `CopyField`, `SwitchRow`, `Select`, `Chips` and `ChipLinks`, and `Tip`.
  - `Menu`, the overflow people know (More, three dots), and `ConfirmDialog`, on Radix's AlertDialog, with Cancel focused first and, for what destroys, its action in the attention tone (`data-tone="attention"` on a primary button).

## Using it

Load `tokens.css`, then `components.css`, then the page's own styles, which take every value from a token. The host page loads the fonts (Inter, Inter Display, JetBrains Mono); the tokens only name them.

A page with no script, like the sign-in pages, needs only the two CSS files. A Worker can import them as text and inline them.

## The viewer's chrome is not on it, deliberately

The player's own controls (`packages/viewer`'s chrome: its bar, menus and tooltips) keep their own palette, matched to Claude's interface rather than to these tokens: an ink of `#ececec` where the brand's is `#f1efe8`, for one. The viewer lives inside Claude, in a reply's view, where matching Claude's own controls matters more than matching vizmode.ai. On the site, the same chrome plays inside a story's sandboxed frame, so the two never sit side by side on one surface.
