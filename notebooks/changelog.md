# The changelog page

The page's design, decided in HTML mockups before it was built (2026-12-10). The mockups, `page-1.html` to `page-3.html` with their pictures, live on the branch `design/changelog` and were not kept on main, since the built page now stands in for them: `packages/site/src/pages/changelog/[...page].astro`, its collection in `packages/site/src/content.config.ts`, and its numbers in `packages/site/src/changelog.ts`. The mockups were written from 25 sample entries whose dates and times come from the project's history; the page shipped with 35 written for it. The tables below name the mockups' pages, which the built page's first and last pages follow.

## What the page is for

People should be able to see from the page that VizMode is alive and moving fast, and what it can now do that it couldn't before. Three things carry that:

- Every day shows its number, as in "Day 3".
- Every entry shows its time of day.
- Page 1's lede states the totals, as in "25 changes in the 6 days since work began on December 5, 2026."

The build computes all three from the collection, so they never go stale. Nothing on the page is promotional: no hero, no adjectives, no "exciting".

## Layout at each width

**Wide, 1101 px and up (mocked at 1440).** The layout follows the site's page measure: content up to 1200 px wide, with a 72 px gutter. The timeline under the head has two columns:

- **The rail, 184 px.** It shows the day.
- **The gap, 64 px.** A 1 px line in `--vm-line` runs down the middle of the gap, unbroken from day to day.
- **The entries column, at most 760 px.** It starts 248 px in. At 1440, about 190 px stays empty on the right. That is deliberate: wider screenshots made each entry taller without making it clearer.

Each day is a `<section>` with a two-column grid. Its head sits in the rail with `position: sticky; top: 24px`. It stays pinned while that day's entries scroll past, and the next day's section pushes it out. This needs CSS only, with no script.

**The day's dot (2026-12-10, after launch).** The head also holds the day's dot, on the line beside its date, so the date and the dot are one unit: pinned together while the day's entries scroll, and pushed out together by the next day. A pinned dot marks where the reader is on the timeline. It is the familiar changelog effect, and it still needs CSS only. Entries have no dots of their own, since the pinned dot would pass over them. The start of the project follows the last day as a row of its own, outside the day's section, so the last day's date and dot are carried off before they reach the start's marker.

**Medium, 761 to 1100 px (mocked at 1024).** Same layout with a 148 px rail and a 48 px gap. The column fills what is left, about 680 px at 1024.

**Phone, 760 px and below (mocked at 390).** One column, with no line and no dots:

- Each day heads its entries as a bar that runs the full width of the screen, on one line: "Thursday, December 10" in 15 px semibold on the left, "Day 6" in 13 px dim on the right.
- The bar has the page's own ground and a hairline under it. It is sticky at `top: 0`, so the current day stays visible while scrolling, as on the wide layout.

## A day in the rail

| Part                | Style                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| Weekday             | 14 px, `--vm-dim-text`                                                                            |
| Date, "December 7"  | 24 px Inter Display 600, line height 1.2 (`--vm-size-h3`)                                         |
| Day number, "Day 3" | 14 px, dim, tabular numbers                                                                       |
| Dot, on the line    | 9 px, `--vm-dim`, centered on the line and on the date's line, with a 4 px ring in the page color |

- **Day number.** "Day N" counts calendar days in Pacific time from the first commit's day, which is Day 1.
- **Headings.** Each day's heading is an `h2` with id `d-YYYY-MM-DD`.
- **The dot.** It is part of the pinned head, so it pins and hands over exactly as the date does. Its ring lets the line appear to pass behind it. The line begins at the first day's dot.

## An entry

The parts of an entry, top to bottom:

1. **Time.** For example "9:41 AM". 14 px, dim, tabular numbers, line height 22 px, 6 px below. It links to the entry's own anchor, `YYYY-MM-DD-title-slug`.
2. **Title.** An `h3` in 24 px Inter Display 600, line height 1.25, letter spacing -0.01em, `text-wrap: balance`. On a phone it is 21 px.
3. **Body.** Two to four sentences of plain Markdown. 17 px, line height 1.55, at most 36em wide (about 600 px), 12 px below the title. On a phone it is 15 px.
4. **Link, optional.** A `vm-link` at 15 px, 12 px below the body. The label is a plain verb phrase: "Open the gallery", "Read the standards", "See a series".
5. **Screenshots.** 24 px below the text.

Spacing and markers:

- Entries are 72 px apart, or 56 px on a phone.
- A day ends with 112 px below its last entry, or 56 px on a phone.
- The last day on a page ends at its last entry. The pager's margin is the gap, 72 px or 56 px on a phone, as between two entries, since the space a day leaves before the next one has nothing to separate there.
- Entries have no dots; the day's dot marks the day.

### Screenshots

- **One picture** fills the column (760 px) and keeps its own aspect ratio: 16:9 for a scene, 16:10 for a site crop, 1.9:1 for a link card. Each `<img>` carries `width` and `height`, so nothing shifts as pictures load.
- **The frame** has a 12 px radius, `--vm-shadow-surface` (a hairline in both themes plus a contact shadow) and `--vm-scene-ground` behind it. The hairline is what separates a screenshot of a site page from the real page around it, in both themes.
- **Two or three pictures** sit side by side in equal columns with a 16 px gap and an 8 px radius. On a phone they stack, 20 px apart.
- **Several pictures are for scene frames only.** A crop of a site page is unreadable at half the column's width (the first mockup's Series entry proved it), so a site screenshot always has the column to itself.
- **Caption, optional.** 14 px, dim, 10 px below its picture. Write it only when it adds something the alt text and the title don't. Every picture has alt text.
- **No zoom and no lightbox.** The entry's link goes to the real page.

### How to take the screenshots, for whoever writes entries

- **A scene:**
  - Run `vizmode poster -o x.png -s <session>` and `vizmode poster --light -o x-light.png -s <session>`. Each gives 1280×720.
  - Or run `vizmode frame` (with and without `--light`) for a particular moment.
- **A page of the site:**
  - Capture a region of the page, not the whole window: about 1024×640 CSS px, at 2x, so 2048×1280.
  - Store it at 1600 px wide. A full 1280 px page shown at 760 px makes the text 8 px tall.
  - Capture light and dark with Playwright's `colorScheme` through `packages/host-local/e2e/launch.ts`.
  - Launch with `launchChromium({ scale: 2 })`. Without it, the story player's cross-origin frame draws at half size.
- **Both themes are required** for anything VizMode draws, whether site or scene. The only exceptions:
  - A picture that is the same in every theme, such as a link's unfurl card, is given once.
  - A pair whose subject is the themes themselves is shown as it is: the "Stories follow your light or dark setting" entry shows one story in light and in dark, side by side.

## Themes

Each picture works the way the site's posters do (`PosterImage.tsx`, `poster.ts`):

```html
<picture>
  <source srcset="x-light.webp" media="(prefers-color-scheme: light)" />
  <img
    src="x.webp"
    width="…"
    height="…"
    alt="…"
    loading="lazy"
    decoding="async"
  />
</picture>
```

- The light picture comes from `LIGHT_MEDIA` in `poster.ts`, and the dark one is the default.
- The page's own colors all come from tokens, which follow `light-dark()`.
- The first entry on a page loads eagerly and the rest load lazily.
- Like the posters, the pictures follow the system's setting, not a `data-theme` override.

## The collection

There is one Markdown file per entry in `src/content/changelog/`, with its pictures beside it so that Astro's `image()` knows their sizes and can serve WebP. The intended schema:

```ts
const changelog = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/changelog" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(), // sentence case, no period
      date: z.coerce.date(), // with its offset: 2026-12-08T12:53:00-08:00
      shots: z
        .array(
          z.object({
            src: image(), // the dark picture, or the only one
            light: image().optional(), // required unless the picture is the same in both
            alt: z.string(),
            caption: z.string().optional(),
            fixed: z.boolean().optional(), // shown as is in both themes (a light/dark pair)
          }),
        )
        .min(1)
        .max(3),
      link: z.object({ href: z.string(), label: z.string() }).optional(),
    }),
});
```

- **Times.** Times are shown in Pacific time with `Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles" })`, in the form "2:50 PM". Page 1's lede says "Times are Pacific." once, instead of adding "PT" to every entry.
- **The start of the project** is not an entry. It is a constant, the time of the first commit (December 5, 2026, 2:08 PM Pacific), and the page draws it as the last row of the last page, after the last day, 72 px below its last entry:
  - its time;
  - "Work on VizMode began." in 24 px display type;
  - one dim line under it: "The first commit: a brief, a plan, and the foundations."
  - an 11 px dot in `--vm-ink`, where the line ends.
- **Start date.** The brief says the project started "last Friday", but the first commit's local date is Saturday, December 5 (14:08 -0800). The mockups use the commit's date.

## Paging

- **Page size.** 10 entries a page, newest first, with entries newest first within a day too.
- **Addresses.** The pages are prerendered as `/changelog`, `/changelog/2`, `/changelog/3`. Use Astro's `paginate(entries, { pageSize: 10 })` in `src/pages/changelog/[...page].astro`.
- **No limit grows.** Every page holds at most 10 entries, and the pager is three parts at any length.
- **Days may split across pages.** A fixed page size keeps every page bounded and easy to explain, and with 25 to 40 entries and up to 9 a day, keeping whole days together would make pages anywhere from 5 to 14 entries long. A day a page boundary splits shows its weekday, date and number on both pages, and nothing more: the pager is how a reader moves between pages.
- **Head on later pages.** Page 2 and later show the same `h1` "Changelog" and a one-line lede, "Page 2 of 3: December 6–7." Their titles are "Changelog, page 2 · VizMode", and every page has its own canonical link.
- **The pager** sits under the entries column, 72 px below the last entry, above a hairline:
  - on the left, `vm-button` "← Newer" with `rel="prev"`;
  - in the center, "Page 2 of 3" in 14 px dim;
  - on the right, `vm-button` "Older →" with `rel="next"`.
  - A missing direction leaves its cell empty, so the layout doesn't shift.
  - On a phone too, Newer, the page count and Older share one row.
  - This matches the site's other pagers, which are a single `vm-button` ("More stories"), with two directions because these pages are numbered and prerendered.

## Navigation

- **Header.** "Changelog" goes after "Add to AI". It is `wide-only`, like "Add to AI", so a phone's header keeps Gallery, GitHub and the account, and it gets `aria-current="page"` on the changelog.
- **Footer.** "Changelog" goes after "Add to AI", before Standards.
- **Why the header too.** The page exists to show that the project is alive, and it can't do that from the footer alone. Four links still fit the wide header comfortably.

## States, and where to see them

| State                                     | Where                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------ |
| First page                                | `page-1.html`: lede with totals; Thursday, December 10, with one change                    |
| A day with one change and a day with five | page 1: December 10 (1) and Monday, December 7 (5, all on the page)                        |
| A day pinned while its entries scroll     | `page-1-*-pinned.png` (December 7 at every width)                                          |
| A day and its dot handed over             | `page-1-*-handover.png`: December 8 being pushed out by December 7                         |
| Middle page; a split day                  | `page-2.html`: December 6 whole; December 5 begins                                         |
| Last page; the start                      | `page-3.html`: the rest of December 5, then the start marker, then a pager with Newer only |
| One picture, two, three                   | most entries; "Flat figures" (2); "Teaching in stages" (3)                                 |
| A picture with no theme                   | "Every link unfurls as its story" (the link card)                                          |
| A light/dark pair shown as is             | "Stories follow your light or dark setting"                                                |

## Cut, and why

- **Tags or categories on entries.** They added a row of chips to every entry, and the titles already say what changed.
- **A list of the day's entries in the rail, with the current one highlighted.** It needs scroll-tracking script, and nine titles don't fit in 184 px. The pinned day and the times already carry the sense of place.
- **A dot on every entry.** Once the day's dot pins with its date (see the layout), the pinned dot would pass over the entries' own, and the times already mark each entry. The mockups had them, and no dot for the day.
- **The per-day count, "Day 3 · 5 changes".** Its one job of its own was to say that a day has more entries than its page shows, which the pager at the page's end says anyway, so it was the least important thing on the page. Page 1's lede keeps the totals. With it went the code that counted each day across every page.
- **"Continues on page 2" and "Continued from page 1".** Removed after launch: the pager is how a reader moves between pages, and the links repeated it, in the rail and in the phone's day bar alike.
- **Times in the reader's own zone.** The page is static, so local times would need a script, and a script that changes the times after load would make the page shift. The lede says "Times are Pacific." once.
- **Zoom and lightbox for screenshots.** Each entry links to the real page instead.
- **Several site screenshots side by side.** They were unreadable at that size.
- **A numbered list of every page in the pager.** It would grow without bound. The pager shows "Page n of N" with Newer and Older.
- **A page per entry, and an RSS feed.** Both would be worth adding later. An entry's anchor is only good on its current page, because new entries push it to later pages.
- **Version numbers, and "New" badges.** There are no releases to number, and every entry would be new.

## Notes from the capture

- In the light theme, the production gallery still shows some posters dark. That is the poster-light backfill's work, not this page's, and the light screenshots show production as it is today.

## Entries for December 10 and 11 (2026-12-11)

Eight entries for what reached production after the backfill: fullscreen on an iPhone, the docs, Download moved into Share, numbers as people read them, pronunciation, labels that hold still, narration that waits for its voice, and the world's scripts.

**Dated when they reached production, not when they merged.** The backfill dated entries by their merge to main. These are dated by the deploy that carried them: the time each `deploy.ts` run's log wrote "vizmode deploy: done", checked against the commit the run's CI gate named, which contains the merge. Fullscreen merged at 12:28 but reached production at 13:10, with the posters' deploy (`f3afd68`); Callouts and the voice's wait merged at 23:06 and went out together at 23:38 (`f6bbd3a`), so they share a time, and the page orders a tie by title.

**Left out, on the rule that a person must notice it or use it:** checks by id and the readouts after a replace, tool annotations and the unvoiced endpoint (for the Connectors Directory, until it's listed), voice minutes (until billing is on), CI and the tests' temporary homes, component edits that reach earlier beats and the other authoring fixes, the manual's prop listings, the header's order, the standards' rewording, the credit name following a changed handle, security.txt, and "Add to Claude" on /mcp becoming a button (the link was already there).

**How the pictures were made:**

- Scenes: stories made for the purpose in a scratch `VIZMODE_HOME`, drawn with `vizmode poster` and `vizmode frame` at `--width 1600`, with and without `--light`. The labels' pair is one beat at two readings of its clock (`--param t=0.1`, `t=0.6`), drawn as one enlarged 16:9 `--region`: whole frames side by side left the labels too small to read.
- The wait: the local window, a real server on a scratch home speaking through the e2e's fake voice (`host-local/e2e/fake-voice.ts`) with the network guard's environment. Beat 1 voiced at once and played; then the voice was slowed to 2 minutes, beat 2 committed, and the window shot once it said "narration is on its way…". An 800×450 window at 2x, so the status reads at the column's width.
- iPhone: production's story page in Playwright's WebKit at 844×390, `isMobile`, told it has no fullscreen of an element as the e2e does, then Fullscreen tapped and the timeline clicked into the story. Playwright has no notch, so the picture shows the fill without insets.
- The docs and the Share sheet: production at 1024×640 in Chromium at 2x, stored 1600 wide.

## Curve labels and motion whose speed changes (2026-12-11)

Two entries for the deploy that carried #196 and #197 (`6c40aa55`, "vizmode deploy: done" at 02:48:55), so they share a time and the page orders them by title. #193's lint and the drafts redesign (#209) are left out: they change how Claude writes and checks a beat, and nobody watching a story notices them.

**How the pictures were made:**

- Curve labels: a story made for the purpose in a scratch `VIZMODE_HOME`, drawn with `vizmode frame --width 1600`, with and without `--light`. The first try at 6% made "real value" and "prices" nearly coincide, which hid the order the entry is about; 2% separates the three curves and makes the story's own point.
- Motion: a single frame of a moving thing shows no speed, so the picture is a multiple exposure of real frames. One charge on a loop, filmed with `vizmode film --frames 12 --columns 1 --width 1600` from "close" to "open", cut into its frames; the charge's pixels from each earlier frame are laid, fading, over the last frame (ImageMagick, `-fuzz 12% +opaque <its color>`). The alt text says it is twelve moments. `film` had no light theme, so it gained `--light` (the session's `FilmOptions.light` and the contact sheet's `light`), with a test that a light film draws on white.

**Seen on the way:** a Toggle's knob is drawn in "ink", so in the light theme it is near-black on the blue track, in stills and the viewer alike: legible and consistent, but not the white knob switches conventionally have. Filed as #213 rather than changed tonight.

## Labels that arrive as they're named (2026-12-11)

One entry for #191, dated by its deploy (`2f1a5714`, "vizmode deploy: done" at 05:30:09). Readouts that list only what changed (#179), edits by step (#188), layout boxes (#194), retries that follow state (#211) and the deploy's separate production build (#212) are left out: they change how Claude writes and reads a story, or how we ship, and nobody watching a story notices them.

**How the pictures were made:** #191's own four-chambers case (scratchpad `i191/cases.ts`), committed in a scratch `VIZMODE_HOME` with the #191 worktree's CLI while production deployed from the main checkout, and drawn with `vizmode frame --width 1600`, with and without `--light`: once at "lungs", with two labels shown, and once at the end. The heart is the case's schematic drawing, plain but readable; the labels are the point.

## Arrows that leave a box side by side (2026-12-11)

One entry for #180, dated by its deploy (`67b894f6`, done at 07:17:57). #178 (params scoped to the scene that reads them), deployed at about 06:20, is left out: it changes how Claude writes params, and a viewer sees no difference.

**How the picture was made:** #180's own four-arrow case (scratchpad `i180/fan3.json`), committed in a scratch `VIZMODE_HOME` with the #180 worktree's CLI and drawn with `vizmode frame --width 1600`, with and without `--light`. Main drew the four routes in one channel with their labels run together ("login cart profile charge"); the entry shows the branch.

## Fields that read in both themes (2026-12-11)

One entry for #199, deployed in the batch of 13:11:09 (`85bd08ae`). The sandbox endpoint, data for components (#200), the voice groundwork and the signal-hang fix in the same batch are left out: none changes what someone watching a story sees.

**How the picture was made:** #199's agent drew the double slit with the final "diverging" map, whose zero is clear, in both themes (scratchpad `i199/both`). The first, dark-centered map was good on dark and a black slab on light, which is what led to the clear zero. The pair shows the same pixels over each page.

## Narration when you choose (2026-12-11)

**How the picture was made:** not by the hosted e2e but by a script of its own (scratchpad `changelog-shot.ts`): a local window on a real server in a scratch home, voiced by the e2e's fake voice behind a meter that runs out after the first line, so the beat's last two lines keep captions; then the minutes put back to 38 and the captions popover opened. An 800×450 window at 2x, dark then light.

**Retaken the same day:** the first dark picture was taken at 0:00, while the scene was still writing its labels in, so "copy", "ribosome" and "acids" were half drawn. The light picture, taken second, already showed the story's end. The script now takes the player to the end with the scrubber's End and waits for its button to say Replay before it opens the popover; the dark picture is retaken that way, and the light one comes out byte for byte the same. The narration e2e's "narrate" state does the same before its picture (`atEnd`), so its shots never catch the scene mid-draw either.

## Circuits, with current you can watch (2026-12-12)

One entry for #201, dated by its deploy (`10b32730`, done at 00:20:23). The same deploy carried change sets (story editing), the account menu restored as it was, one alarm for every concern (views counted mid-alarm), the voice gate's tests, and two test fixes. None of those changes what someone watching a story sees, so they are left out.

**How the picture was made:** the Circuit's own flashlight case (scratchpad `circuit-entry/flashlight.json`, from #201's `i201/beats/flash1.json`), committed in a scratch `VIZMODE_HOME` with main's CLI and drawn with `vizmode frame --width 1600 --at Open`, with and without `--light`, at `--param q=0.35` (script `circuit-entry/draw.ts`).

- **Not #201's own pictures:** they were drawn before its last commit, which moved the charges.
- **Why q = 0.35:** at the story's own reading, one charge sat on the switch's left post, which in a still reads as a filled post. At 0.35 both posts are clear, and a charge rides the closed blade.

**Fixed on the way:** the lamp's label stood inside its own glow, where the label's halo carved an outline round each letter, dark in the dark theme and white in the light. A part that gives light now says how far its light reaches, and its label stands clear of that, lit or not (`0fbf3ad2`, with a test that fails on the old code).

## Molecules, counts in units, eras and seasons (2026-12-12)

Four entries for the deploy of `48047bf8`, done at 09:55:51, so they share a time and the page orders them by title: Molecule (#202), UnitChart (#203), eras on a Scale with a Timeline beneath (#207), and Planet's axis, poles and light from an orbit's depth (#206).

**Left out**, since nobody watching a story notices them: the helpers for drawings authors built by hand (#181: a lost packet, a Brace over several parts, a Box as a database cylinder), which draw what a story could already draw; the seven feedback reports triaged into authoring fixes (rundown cells, an opening's lint, TeX in expressions, monospaced words, the CLI's wording); a browser-made video's priming read from its own config (#216), a sync fix for WebKit's videos rather than something new; and the manual and test fixes that came with the merges.

**How the pictures were made:** each beat committed in a scratch `VIZMODE_HOME` (`temp.ts`, `VIZMODE_TTS=off`, keys stripped) with main's CLI at `48047bf8`, and drawn with `vizmode frame --width 1600`, with and without `--light` (script and beats in scratchpad `cl1212/`: `draw.ts`, `trio.json`, `units.json`, `eras.json`, `seasons.json`).

- **Molecules:** not #202's water alone, which fills a fifth of the frame, but methane, ammonia and water side by side at one scale (`scale` 1.5), each with its angle, and the last two with charges and their dipole. The row says what lone pairs do: one tetrahedron, its angle squeezed from 109.5° to 107° to 104.5° as pairs take its corners. Methane's arc is drawn between its top and right bonds, which both face the viewer; between the front and right ones it crossed the carbon.
- **Counts:** #203's chamber, drawn wider (`width` 10, where #203's filled a third of the frame) at `cast=330` after the vote's line, an integer so no seat is caught easing in: every yea in, the first nays past the two-thirds line, and the rest of the seats still faint. The coins and the double slit are named in the text; at half the column beside the chamber, its labels would not read.
- **Eras:** #207's dynasties, at `y=150`. #207's own moment, 700 CE, set the marker across the "Tang" label; at 150 CE it stands clear between "Han" and the Six Dynasties, with Imperial China and the Han lit and the dated events beneath. The Phanerozoic shows the same thing in deep time, so one picture serves.
- **Seasons:** the seasons beat given for this entry (scratchpad `i206/seasons.json`) shows one Earth at a time; the picture puts four Earths on the one orbit, at 0, 0.25, 0.5 and 0.75 of it, so day on the far side, night on the near and half-lit at the ends show at once. At the default axis length the S beside the right Earth and the N beside the left one sat on the orbit's line; an axis of 1.9 (3.8 radii) carries the letters clear of it. No month labels: which end is June depends on which way the story says the Earth goes round, and the entry is about the light.

**Seen as a reader sees it:** the site built and `dist/client` served statically, `/changelog` photographed at 1440 and 390 wide, dark and light, with Playwright's Chromium (scratchpad `cl1212/shoot-page.ts`, `page/`). The chamber's first draw, at its default width, left the seats tiny in the column, so it was drawn again wider. The molecules entry lost a sentence on chains and rings, which made it the longest on the page.

## A turning globe, and terminal symbols (2026-12-12)

Two entries for the deploy of `1247057e`, done at 11:15:53, so they share a time and the page orders them by title: Map's globe and territories turned about a pole (#205), and the symbols of terminals and UIs (#161).

**Left out:** billing made ready to turn on under Stripe's Managed Payments (#182: tax added by Stripe, thin events, disputes, auto top-up removed), since billing is still off and nobody can see it; and the test fixes that came with the merges. The manual's `scene_guide` search was not in this deploy; it came later and gets its entry with the deploy that carries it.

**How the pictures were made:** each beat committed in a scratch `VIZMODE_HOME` (`temp.ts`, `VIZMODE_TTS=off`, keys stripped) with main's CLI at `1247057e`, and drawn with `vizmode frame --width 1600`, with and without `--light` (scratchpad `cl1115/`: `draw.ts`, the beats written by `globe_plan.py` and `term_plan.py`).

- **The globe:** #205's India beat (scratchpad `i205/india.json`), with a flat map of the same region beside the globe: Africa and the Indian plate at `a=-50`, the plate far to the south and turned about its Euler pole in Africa, in the same place on both, which is the entry's point that a turned territory is true in every projection. The flat map's plate is on a second Map over the first (`"origin"` on the first, `land`, `coast`, `sea` and `lakes` false), as the maps guide does for moving territories; placed `"at"` the first map, the overlay's box was centered instead, and the plate stood west of Africa. Territory labels in place of #205's Callouts, whose leaders ran from the top of the frame across both maps. Tried and not kept: `a=-25`, where the plate covers Sri Lanka; and India drawn faint at -25 and 0 as well, a strobe of its path, whose overlapping outlines hid India's real coast.
- **The symbols:** not #161's own sheet (scratchpad `pics6/`), a test of every piece, but two panels a story might show: a coding session in the terminal (✻ ⏺ ⎿ ✔ ✘ ↯ ⏵) and, beside it, a table of tests in box characters with SymPy's `pprint(eye(2))` beneath, its brackets one stroke over three lines. Code at `size` 0.31 without line numbers, drawn as one enlarged 16:9 `--region` (-6.2..6.3 by ±3.52) around the two panels: the whole frame left the code small in the column.

**Seen on the way:** a run of full blocks (`████`) in code shows a hairline seam between some cells, at 1600 wide in both themes: pieces that join across lines overlap their rows (JOIN_OVERLAP), but along a line a block is fitted exactly to its cell (`shape.ts`, "its advance fitted to the cell"), so neighbors only meet, and the antialiasing most likely shows where they meet off the pixel grid. Box-drawing lines show faint ticks where cells meet, too faint to see at the column's width. The first draft of the picture had a progress bar of blocks; it was taken out, the entry names blocks among the symbols drawn but claims no unbroken bar, and the seam is left for an issue rather than changed in a changelog branch, since the picture must show what production draws.

**Seen as a reader sees it:** the site built and `dist/client` served statically, `/changelog` photographed at 1440 and 390 wide, dark and light, with Playwright's Chromium (scratchpad `cl1115/shoot-page.ts`, `page/`). The globe's first text ran to six lines at 1440, and the symbols' list broke between ↯ and ⏵; the text was cut to five lines each, and the list is held on one line with no-break spaces. The symbols in the entry's text are drawn by the reader's own fonts, not the player's.

## A week of drawings, and a smaller player (2026-12-27)

Thirteen entries for December 20 to 27, from `926a1fe36` to `3494a0078`: twelve for the drawings (#240) and one for players that load only the drawings a story uses (#244). Each is dated by the last thing in it to land on main.

**Grouped by what a person would look for**, not by commit: animals, birds, the history of life, land and soil, the senses and the brain, breathing, the heart and blood, how a baby begins, conditions with tests and treatments, kidneys, food and sugar, and the cell. The complement system and the Western blot are in the cell's entry.

**Left out:** changes to search, titles and guides, corrected labels, the credits' script, and changes to tests, CI and deploys. The player's compression (#243) is left out too: the size entry gives both sizes as sent, 1,976 KB and 647 KB (`viewer.md`, "Only the drawings a story uses").

**How the pictures were made:** with no browser and no session. `evaluateScene` and `frameToSvg` draw one component at a step of its count, in `DARK`, and in `LIGHT` on white, and resvg's `renderAsync` makes each 1280×720 picture, one at a time under `capped.ts`. A story keeps the foot of its frame clear for captions, which a still doesn't need, so the SVG's `viewBox` is set to a 16:9 window round what was drawn, with a margin of 4.5%. Both themes share the window. The octopus's skin and the egg have Callouts, since those drawings carry no words of their own. The two sizes of the player are a `Bar`.

**Tried and not kept:** the axolotl's leg, too dark on the dark ground to read; the eagle partway down a wingbeat, where its wing is edge-on and can't be seen, so it glides; and the four limbs a step earlier, before the line that joins them to one ancestor.

## The heart's side, ketosis and tooth decay (2026-12-27)

One entry for the three drawings after `241cb3752` (#240), since each is one subject and a day's work. Its pictures were made as the last ones were, from one 16:9 window for all six: the body at step 3, ketosis's "made" at step 3, and the tooth's "turn" at step 3.

**Found while drawing them:** a drawing placed alone and fitted to the frame is scaled to 0.86, so a label of 0.23 comes out under the legible 0.2, and every story that shows it is warned. The tooth's were raised to 0.24 before it landed. Of the 152 components, one asset of each, 38 more have such a label in some state their species list: 36 are short by 0.01 to 0.03, and the letters on `dna` and `ribosome` by much more. No test looks for it.
