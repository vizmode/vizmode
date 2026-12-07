# VizMode brand

VizMode's identity, approved by the user on 2026-12-06. Nothing in the product uses it yet. The kit of ready files is in `kit/`. Open `index.html` in a browser from this folder to see all of it on one page.

The files to use, from SVG masters to the logos to upload for sign-in, are in [`kit/`](kit/README.md).

The identity is drawn from what VizMode already is rather than from a brief about tech brands. The grounds are Claude's own conversation backgrounds. The accent is the viewer's playhead blue. The type is the scene's. The motion uses the scene's own timing. The symbol says, in three shapes, what the product does to an answer.

## The mark

Three shapes sit on one baseline: a word, a shape between a word and a thing, and the thing. Read left to right, a word becomes a picture without leaving the line. That is why VizMode is not a mode: the picture arrives inside the sentence, in the conversation, on the word it belongs to.

The static symbol is the last frame of its own motion, with the frames before it left on the line. The in-between is the word and the picture mixed half and half in Oklab, which is how the renderer blends any two colors.

| File | Use |
|---|---|
| `mark/lockup-{dark,light,mono}.svg` | The default: symbol and wordmark on one baseline. |
| `mark/stacked-{dark,light,mono}.svg` | Square spaces too narrow for the lockup. |
| `mark/symbol-{dark,light,mono}.svg` | Where the name is already present, or not needed. |
| `mark/wordmark-{dark,light,mono}.svg` | Running text in a heading, where the symbol would crowd. |
| `mark/motion-{dark,light}.svg` | The entrance, once. |
| `mark/motion-loop-{dark,light}.svg` | The entrance on a loop with a rest, for waiting states. |
| `mark/motion-beat.json` | The entrance as a VizMode beat, each part landing on its word. |

The symbol's geometry is in units of a 65 × 24 box: the word is 23.5 × 7, the in-between 11 × 19, the picture a disc of 24, with gaps of 3.5 and 3. The word reads as wide as the picture. It measures half a unit less, because a disc is only full width along its middle and so looks narrower than a bar of the same measure. The three parts then carry even weight, and the height does the growing. In the lockup the disc stands at 0.86 of the cap height, 13 units from the wordmark, on the same baseline. The wordmark is Inter Display SemiBold at −0.012 em, outlined.

The light mark is not a second design. It is the dark one passed through `onLight` in `packages/scene/src/color.ts`, the function the viewer applies to every scene in Claude's light theme.

### Small sizes

Below 32 px the symbol is redrawn rather than scaled, with every edge on a whole pixel and one clear pixel between the parts.

- `icons/favicon.svg` is the 16 px drawing. It follows the browser's theme through `prefers-color-scheme`.
- `icons/tile-16.svg` and `icons/tile-32.svg` are the tiles inside `favicon.ico`, for browsers that take no SVG.
- `icons/tile.svg` is the tile for 48 px and up, with the whole symbol centered 5 units from each side. An earlier draft let the word run in from the left edge so the parts could be larger, but at small sizes it read as a crop.

### Clear space and minimum size

Leave one disc, the symbol's height, clear on every side of the lockup. Keep the lockup at least 80 px wide and the symbol at least 24 px wide. Below that, use the favicon drawing.

### The picture's hue

The disc is cue blue by default. Next to one story, such as on its cover or in a gallery card, the disc may take that story's lead hue from the scene palette, with the in-between mixed to match. The word is always ink.

### Don't

- Don't reorder the parts or stack them vertically. The mark reads word, then picture. Mirror it only in a right-to-left layout.
- Don't color the in-between on its own. It is always the half-and-half mix of the word and the picture.
- Don't add outlines, shadows, gradients or glows.
- Don't set the mark on a busy picture. Put it on a ground.
- Don't give the motion a bounce or an overshoot. Changes in VizMode settle.
- Don't put the mark in Claude's chat or in the player bar. Inside Claude, VizMode carries no badge.
- Don't pair the mark with Claude's or Anthropic's logo or their orange.

## Color

The grounds are `#191919` and `#ffffff`, Claude's own conversation backgrounds, so nothing of VizMode's shows a seam in Claude. Text is ink on a ground. Secondary text, and the words a caption has not reached yet, are ink at 62%. The cue blue marks the one thing that is current: a link, the playhead, the chapter on screen. `tokens.css` has every value as a CSS variable.

| Role | Dark | Light | Contrast on its ground |
|---|---|---|---|
| Ground | `#191919` | `#ffffff` | |
| Ink | `#f1efe8` | `#24221d` | 15.3 and 15.9 : 1 |
| Dim (ink at 62%) | `#9f9e99` | `#777673` | 6.5 and 4.5 : 1 |
| Between | `#a7cbea` | `#4a6b87` | 10.4 and 5.6 : 1 |
| Cue | `#58a6e8` | `#2577b6` | 6.7 and 4.8 : 1 |

Every pair above passes WCAG AA for body text.

The site and sign-in are built in layers, each its own tone, in `tokens.css` beside the grounds: the page, a surface on it, an overlay above it, and a well sunk into any of them. Dark runs `#141414`, `#1f1f1f`, `#2a2a2a` and `#0f0f0f`; light runs a warm gray page, `#f5f5f3`, with white surfaces and overlays. On that gray the dim tone measures 4.2 : 1, so the interface's dim text takes `--vm-dim-text`, `#6f6e6a`, at 4.7 : 1. A scene keeps its ground.

The scene's nine hues (blue, teal, green, yellow, gold, orange, red, pink, purple) belong to what Claude draws. The site, the chrome and the mark's word never use them. All nine pass AA on the dark ground. On white, as `onLight` restates them, teal, green and gold measure 4.15 to 4.17 and yellow 3.53. Use them there for large text only, at 24 px or 19 px bold, or take the darker text tones in `tokens.css`.

## Type

The brand speaks in the scene's own type.

| Face | Use |
|---|---|
| Inter Display SemiBold | Headlines from 28 px, and the wordmark. −0.012 em. |
| Inter SemiBold | Headings to 24 px, buttons, labels. |
| Inter Regular | Body at 16–17 px with a 1.55 line height, and captions. |
| JetBrains Mono | Commands, beats, file names, at 13–14 px, ligatures off. |
| New Computer Modern | Math only, as MathJax draws it. |

Inter and JetBrains Mono are already bundled in `packages/scene/fonts`. Inter Display is Inter's own cut for large sizes. It keeps headlines tight without bringing in a second family, and it ships inside Inter's variable font, so a site that loads Inter Variable gets it from `font-optical-sizing`. `fonts/InterDisplay-SemiBold.woff2` is a 21 KB Latin subset for these pages. Inter and JetBrains Mono are under the SIL Open Font License, and New Computer Modern under the GUST license, so all of them are free for a public MIT repository and a website.

A display face of its own was considered and left out. A distinct headline face would make the site look like a different product from the scene it shows, and the scene is the thing being sold.

### Said and unsaid

One typographic device carries narration into still media. A headline's first words are ink and its last are dim, as a caption shows the words the voice has reached. Use it once per surface, in the main headline.

## Motion

The mark moves the way a scene does. The word grows in over about one spoken word, 0.35 s at the narrator's 2.9 words a second. A piece of its end then peels off and morphs into the in-between and then into the picture. Each of those takes the scene's default 0.9 s change with smootherstep easing. Nothing bounces.

The loop rests on the finished mark, fades, and starts again, every 3.2 s. Where motion is reduced, show the static symbol.

`mark/motion-beat.json` is the same entrance as a VizMode beat. Commit it to see the mark told by VizMode, with each part landing on its word:

```sh
node packages/host-local/src/cli.ts beat brand/mark/motion-beat.json -s mark
node packages/host-local/src/cli.ts film -s mark --frames 8
```

## Voice

VizMode speaks the way its README opens: what it does, in plain words, in the present tense. Claude is the one explaining, and VizMode is the medium.

- **Say what happens.** "Claude explains with a live, narrated scene, and edits it turn by turn." Name the parts by their names in the product: story, turn, beat, scene, narration, caption, player.
- **No hype.** Leave out "AI-powered", "revolutionary", "magic", "unlock", "seamless" and "stunning". Show a story instead.
- **It is not a video, and not a mode.** Video is an export. Don't call the product a mode or lean on the name in copy, so the copy survives a rename.
- **Credit Claude.** "A story Claude told when asked how a sewing machine works", not "a VizMode video".
- **Errors say what happened, name the thing, and say what to do.** "Narration is off: there is no ElevenLabs key. The scene plays silently, with captions." An error never apologizes, never says "something went wrong", and never shows a stack. For Claude, errors name the node, the prop and the line, as the beat checker already does.
- **Short sentences, sentence case, American English.** Headings and buttons in sentence case. Specific numbers over adjectives.

## Applications

| File | What it is |
|---|---|
| `icons/favicon.svg`, `favicon.ico`, `favicon-32.png` | Favicons. |
| `icons/apple-touch-icon.png`, `icon-192.png`, `icon-512.png` | Full-bleed squares for platforms that round the corners themselves, from `square.svg`. |
| `icons/icon-maskable-512.png` | For platforms that may mask to a circle, from `maskable.svg`. The whole symbol sits inside the central 80%. |
| `icons/app-icon-1024.png`, `app-icon-light-1024.png` | The app tile, dark and light. |
| `applications/github-avatar.png` | The GitHub org avatar, 500 px. |
| `applications/social-card.png` | The Open Graph card, 1200 × 630, from `social-card.html`. |
| `applications/landing-hero.png` | A mock of the vizmode.ai hero, from `landing-hero.html`. |
| `applications/player.png` | The player with the mark, from `player.html`. |

In the player, the mark has two places and no others. It replaces the "waiting for the first turn" line in the browser window with the looping mark. An exported story's cover gets a quiet "Made with VizMode" credit, which goes with the cover when the story plays. The bar stays as it is, and the in-chat view carries nothing, because inside Claude the scene should look like part of the conversation.

`record/` keeps the comparisons from review. `bar-width-comparison.png` first brought the word down from 28 units to 24.5, and `word-width-equal.png` then set it to read as wide as the picture, at 23.5. `icons-before-after.png` shows the icons before and after the whole symbol moved inside the square.

The mocks use frames from the stories in `docs/images` and captures of the player in `applications/captures`. The PNGs were rendered in Chrome, and the icons with resvg, the rasterizer VizMode uses.

## If the name changes

Nothing in the system spells the name. The symbol has no letters. The colors are Claude's grounds and the viewer's accent, the type is the scene's, the motion is the scene's timing, and the voice never leans on "viz" or "mode". All of that carries over unchanged.

A rename touches the wordmark and some strings. Set the new name in Inter Display SemiBold at −0.012 em, outline it, and put it in the same lockup geometry, then replace the `wordmark-*`, `lockup-*` and `stacked-*` files and the PNGs rendered from them. The strings to change are the credit "Made with VizMode", the domain on the social card and the hero, and the files' titles.
