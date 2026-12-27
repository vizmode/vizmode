# VizMode brand kit

Ready-to-use files for VizMode's mark. Pick a file from the first table to upload it somewhere, or from the later ones to use the mark in a design or on a page. The guide to using the mark is [`../README.md`](../README.md), and the brand page is [`../index.html`](../index.html).

## Where to upload what

| Platform                                                                            | File                                                             | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Auth Platform, Branding, App logo (the OAuth consent screen)                 | `upload/vizmode-oauth-google-120.png`                            | Google asks for a square image of 120 × 120 px in JPG, PNG or BMP, at most 1 MB ([Google Cloud help, "Manage OAuth App Branding"](https://support.google.com/cloud/answer/15549049)). The symbol sits inside the central 80%, so a round crop keeps all of it.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| GitHub, Settings, Developer settings, OAuth Apps, the VizMode app, Application logo | `upload/vizmode-oauth-github-512.png`                            | GitHub asks for PNG, JPG or GIF under 1 MB, at least 200 × 200 px, and shows it as a square logo inside a circular badge ([GitHub Docs, "Creating a custom badge for your OAuth app"](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-a-custom-badge-for-your-oauth-app)). The badge adds its own margin, so this file has none: the symbol runs edge to edge across a transparent square. After uploading, set **Badge background color** to `#191919`, which shows around and behind it.                                                                                                                                                                             |
| GitHub organization `vizmode`, Settings, Profile picture                            | `upload/vizmode-github-org-avatar-500.png`                       | GitHub asks for PNG, JPG or GIF under 1 MB and smaller than 3000 × 3000 px, and recommends about 500 × 500 px ([GitHub Docs, "Profile reference"](https://docs.github.com/en/account-and-profile/reference/profile-reference)). GitHub documents this for profile pictures and gives no separate figure for organizations. GitHub rounds the corners itself.                                                                                                                                                                                                                                                                                                                                   |
| MCP server `icons`, in the server's `Implementation` (its `serverInfo`)             | `upload/vizmode-mcp-icon-{dark,light}.svg`, `-48.png`, `-96.png` | The MCP specification of 2025-11-25 lets a server list icons, each with a `src` (an HTTPS URL or a `data:` URI), an optional `mimeType`, optional `sizes` such as `["48x48"]` or `["any"]` for SVG, and an optional `theme` of `light` or `dark`. Clients that show icons must support PNG and JPEG, and should support SVG and WebP ([MCP specification, Overview, `icons`](https://modelcontextprotocol.io/specification/2025-11-25/basic/index)). A later revision (2026-07-28) asks clients to check that an icon comes from the server's own origin, so VizMode's servers list these files at `https://mcp.vizmode.ai/icons/`, as below (`SERVER_ICONS` in `packages/core/src/tools.ts`). |
| Cloudflare Workers                                                                  | none                                                             | Workers have no app icon. Cloudflare Access can show a logo, by URL, on its login page and App Launcher ([Cloudflare One docs, "App Launcher customization"](https://developers.cloudflare.com/cloudflare-one/reusable-components/custom-pages/app-launcher-customization/)), but VizMode does not use Access. If it ever does, link `png/icon/vizmode-icon-dark-256.png`.                                                                                                                                                                                                                                                                                                                     |
| ElevenLabs workspace                                                                | none                                                             | ElevenLabs documents no workspace icon or logo upload. If one appears, `png/icon/vizmode-icon-dark-512.png` fits a square slot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Open Graph and social cards (`og:image`, `twitter:image`)                           | `png/social/vizmode-social-card-1200x630.png`                    | 1200 × 630, the size Open Graph cards are drawn at.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A website's favicons and web app manifest                                           | everything in `favicon/`                                         | Copy the folder to the site's root. The tags are below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

VizMode's servers list their icons like this, the dark tile first, as it reads on either ground for a client that ignores `theme`:

```json
"icons": [
  { "src": "https://mcp.vizmode.ai/icons/vizmode-mcp-icon-dark-96.png", "mimeType": "image/png", "sizes": ["96x96"], "theme": "dark" },
  { "src": "https://mcp.vizmode.ai/icons/vizmode-mcp-icon-dark-48.png", "mimeType": "image/png", "sizes": ["48x48"], "theme": "dark" },
  { "src": "https://mcp.vizmode.ai/icons/vizmode-mcp-icon-dark.svg", "mimeType": "image/svg+xml", "sizes": ["any"], "theme": "dark" },
  { "src": "https://mcp.vizmode.ai/icons/vizmode-mcp-icon-light-96.png", "mimeType": "image/png", "sizes": ["96x96"], "theme": "light" },
  { "src": "https://mcp.vizmode.ai/icons/vizmode-mcp-icon-light-48.png", "mimeType": "image/png", "sizes": ["48x48"], "theme": "light" },
  { "src": "https://mcp.vizmode.ai/icons/vizmode-mcp-icon-light.svg", "mimeType": "image/svg+xml", "sizes": ["any"], "theme": "light" }
]
```

A site's `<head>` takes the favicon set like this:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<link rel="manifest" href="/site.webmanifest" />
```

## How the files are named

Every name begins `vizmode-`, then says what the file is, which version, and its size in pixels: `vizmode-icon-dark-512.png`, `vizmode-lockup-light-on-ground-1024.png`. The favicon files keep the names that browsers and the web app manifest expect.

- **dark** and **light** name the ground a file is made for. A dark lockup has light ink for a dark ground. A dark icon is a dark tile.
- **mono** is one color. The SVGs draw in `currentColor`, which is black unless the page sets it. The PNGs come in black and in white.
- **on-ground** files include their ground and one disc of clear space on every side. The others are transparent and cropped to the mark.
- **icon** is the rounded tile with transparent corners. **icon-square** is the same tile run to the edges, for platforms that round or mask the corners themselves. **icon-maskable** keeps the whole symbol inside the central 80%, for round masks.
- A lockup's number is its width. An icon's number is both its width and its height.

## Masters: `svg/`

The SVGs are the masters, and every PNG and ICO in the kit is rendered from them with resvg by `pnpm --filter @vizmode/mcp brand` (`packages/mcp/scripts/brand.ts`), which removes any file it does not make. None is a browser's screenshot or scaled from another bitmap. Change a master, run the script, and commit what it writes.

| File                                           | What it is                                                                                                        |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `vizmode-symbol-{dark,light,mono}.svg`         | The symbol alone: the word, the in-between and the picture.                                                       |
| `vizmode-wordmark-{dark,light,mono}.svg`       | The name alone, in Inter Display SemiBold, outlined.                                                              |
| `vizmode-lockup-{dark,light,mono}.svg`         | The symbol and the name on one baseline. Use this one by default.                                                 |
| `vizmode-lockup-stacked-{dark,light,mono}.svg` | The symbol above the name, for narrow square spaces.                                                              |
| `vizmode-icon-{dark,light}.svg`                | The rounded tile.                                                                                                 |
| `vizmode-icon-square-{dark,light}.svg`         | The tile run to the edges.                                                                                        |
| `vizmode-icon-maskable.svg`                    | The tile for round masks.                                                                                         |
| `vizmode-favicon.svg`                          | The 16 px pixel drawing on a transparent ground, following the browser's light or dark theme.                     |
| `vizmode-icon-dark-{16,32}.svg`                | The tile redrawn on the 16 and 32 px grids, for every icon at those sizes. The light ones are restated from them. |

## PNGs: `png/`

| Files                                                        | Sizes                                         | What they are                                       |
| ------------------------------------------------------------ | --------------------------------------------- | --------------------------------------------------- |
| `icon/vizmode-icon-{dark,light}-N.png`                       | 16, 32, 48, 64, 128, 180, 192, 256, 512, 1024 | The rounded tile. 16 and 32 are the pixel drawings. |
| `icon/vizmode-icon-square-{dark,light}-N.png`                | the same                                      | The tile run to the edges.                          |
| `symbol/vizmode-symbol-{dark,light}-N.png`                   | 512, 1024, 2048 wide                          | The symbol, transparent.                            |
| `symbol/vizmode-symbol-{dark,light}-on-ground-N.png`         | 512, 1024, 2048 wide                          | The symbol on its ground.                           |
| `symbol/vizmode-symbol-mono-{black,white}-1024.png`          | 1024 wide                                     | The symbol in one color, transparent.               |
| `lockup/vizmode-lockup-{dark,light}-N.png`                   | 512, 1024, 2048 wide                          | The lockup, transparent.                            |
| `lockup/vizmode-lockup-{dark,light}-on-ground-N.png`         | 512, 1024, 2048 wide                          | The lockup on its ground.                           |
| `lockup/vizmode-lockup-mono-{black,white}-1024.png`          | 1024 wide                                     | The lockup in one color, transparent.               |
| `lockup/vizmode-lockup-stacked-{dark,light}-N.png`           | 512, 1024, 2048 wide                          | The stacked lockup, transparent.                    |
| `lockup/vizmode-lockup-stacked-{dark,light}-on-ground-N.png` | 512, 1024, 2048 wide                          | The stacked lockup on its ground.                   |
| `lockup/vizmode-lockup-stacked-mono-{black,white}-1024.png`  | 1024 wide                                     | The stacked lockup in one color, transparent.       |
| `social/vizmode-social-card-1200x630.png`                    | 1200 × 630                                    | The social card.                                    |

## Favicons: `favicon/`

| File                                             | What it is                                                                                    |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `favicon.ico`                                    | 16, 32 and 48 px tiles in one file, for browsers without SVG favicons.                        |
| `favicon.svg`                                    | The 16 px drawing, following the browser's theme.                                             |
| `favicon-16.png`, `favicon-32.png`               | The pixel-drawn tiles as PNGs.                                                                |
| `apple-touch-icon.png`                           | 180 × 180, run to the edges; iOS rounds the corners.                                          |
| `icon-192.png`, `icon-512.png`                   | The manifest's icons, run to the edges.                                                       |
| `icon-maskable-192.png`, `icon-maskable-512.png` | The manifest's maskable icons.                                                                |
| `site.webmanifest`                               | The manifest naming the four icons above, with `#191919` for its theme and background colors. |

## Upload targets: `upload/`

The files in the first table, under the names of the places they go. Each is rendered from a master at the size that place asks for, with the margin that place leaves to the file.
