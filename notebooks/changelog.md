# The changelog page

The page's design, decided in HTML mockups before it was built (2026-12-10). The mockups, `page-1.html` to `page-3.html` with their pictures, live on the branch `design/changelog` and were not kept on main, since the built page now stands in for them: `packages/site/src/pages/changelog/[...page].astro`, its collection in `packages/site/src/content.config.ts`, and its numbers in `packages/site/src/changelog.ts`. The mockups were written from 25 sample entries whose dates and times come from the project's history; the page shipped with 35 written for it. The tables below name the mockups' pages, which the built page's first and last pages follow.

## What the page is for

People should be able to see from the page that VizMode is alive and moving fast, and what it can now do that it couldn't before. Three things carry that:

- Every day shows its number and its count, as in "Day 3 · 5 changes".
- Every entry shows its time of day.
- Page 1's lede states the totals, as in "25 changes in the 6 days since work began on December 5, 2026."

The build computes all three from the collection, so they never go stale. Nothing on the page is promotional: no hero, no adjectives, no "exciting".

## Layout at each width

**Wide, 1101 px and up (mocked at 1440).** The layout follows the site's page measure: content up to 1200 px wide, with a 72 px gutter. The timeline under the head has two columns:

- **The rail, 184 px.** It shows the day.
- **The gap, 64 px.** A 1 px line in `--vm-line` runs down the middle of the gap, unbroken from day to day.
- **The entries column, at most 760 px.** It starts 248 px in. At 1440, about 190 px stays empty on the right. That is deliberate: wider screenshots made each entry taller without making it clearer.

Each day is a `<section>` with a two-column grid. Its head sits in the rail with `position: sticky; top: 24px`. It stays pinned while that day's entries scroll past, and the next day's section pushes it out. This needs CSS only, with no script.

**Medium, 761 to 1100 px (mocked at 1024).** Same layout with a 148 px rail and a 48 px gap. The column fills what is left, about 680 px at 1024.

**Phone, 760 px and below (mocked at 390).** One column, with no line and no dots:

- Each day heads its entries as a bar that runs the full width of the screen: "Thursday, December 10" in 15 px semibold on the left, "Day 6 · 1 change" in 13 px dim on the right.
- The bar has the page's own ground and a hairline under it. It is sticky at `top: 0`, so the current day stays visible while scrolling, as on the wide layout.
- Where a page boundary splits the day, its "Continued from page 1" or "Continues on page 2" link wraps to a second line of the bar.

## A day in the rail

| Part                                                | Style                                                                                                                              |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Weekday                                             | 14 px, `--vm-dim-text`                                                                                                             |
| Date, "December 7"                                  | 24 px Inter Display 600, line height 1.2 (`--vm-size-h3`)                                                                          |
| Tally, "Day 3 · 5 changes"                          | 14 px, dim, tabular numbers                                                                                                        |
| Split link, only where a page boundary cuts the day | 14 px, or 13 px at medium widths, on one line; dim, underlined in `--vm-line-strong`; it goes to `#d-YYYY-MM-DD` on the other page |

- **Day number.** "Day N" counts calendar days in Pacific time from the first commit's day, which is Day 1.
- **Count.** The count covers the whole day across the collection, not just the entries on this page.
- **Headings.** Each day's heading is an `h2` with id `d-YYYY-MM-DD`.
- **Day markers.** Each entry already has a dot on the line, so a second marker for the day would mean two markers on one row, and the rail already shows the day. I tried one and removed it.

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
- Each entry has a 9 px dot on the line, centered on its time's line: `--vm-line-strong`, or `--vm-dim` for the first entry of a day.
- Each dot has a 4 px ring in the page color, so the line appears to pass behind it.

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
- **The start of the project** is not an entry. It is a constant, the time of the first commit (December 5, 2026, 2:08 PM Pacific), and the page draws it as the last item of the last page:
  - its time;
  - "Work on VizMode began." in 24 px display type;
  - one dim line under it: "The first commit: a brief, a plan, and the foundations."
  - an 11 px dot in `--vm-ink`, where the line ends.
- **Start date.** The brief says the project started "last Friday", but the first commit's local date is Saturday, December 5 (14:08 -0800). The mockups use the commit's date.

## Paging

- **Page size.** 10 entries a page, newest first, with entries newest first within a day too.
- **Addresses.** The pages are prerendered as `/changelog`, `/changelog/2`, `/changelog/3`. Use Astro's `paginate(entries, { pageSize: 10 })` in `src/pages/changelog/[...page].astro`.
- **No limit grows.** Every page holds at most 10 entries, and the pager is three parts at any length.
- **Days may split across pages.** A fixed page size keeps every page bounded and easy to explain, and with 25 to 40 entries and up to 9 a day, keeping whole days together would make pages anywhere from 5 to 14 entries long. Where a day does split, the rail says so with a link to its other part on both pages: "Continues on page 2" at the end of a page, and "Continued from page 1" at the start of the next. The day's count is always the whole day's.
- **Head on later pages.** Page 2 and later show the same `h1` "Changelog" and a one-line lede, "Page 2 of 3: December 6–7." Their titles are "Changelog, page 2 · VizMode", and every page has its own canonical link.
- **The pager** sits under the entries column, 72 px below the last entry, above a hairline:
  - on the left, `vm-button` "← Newer" with `rel="prev"`;
  - in the center, "Page 2 of 3" in 14 px dim;
  - on the right, `vm-button` "Older →" with `rel="next"`.
  - A missing direction leaves its cell empty, so the layout doesn't shift.
  - On a phone, the page count sits on its own line above the buttons.
  - This matches the site's other pagers, which are a single `vm-button` ("More stories"), with two directions because these pages are numbered and prerendered.

## Navigation

- **Header.** "Changelog" goes after "Add to AI". It is `wide-only`, like "Add to AI", so a phone's header keeps Gallery, GitHub and the account, and it gets `aria-current="page"` on the changelog.
- **Footer.** "Changelog" goes after "Add to AI", before Standards.
- **Why the header too.** The page exists to show that the project is alive, and it can't do that from the footer alone. Four links still fit the wide header comfortably.

## States, and where to see them

| State                                     | Where                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| First page                                | `page-1.html`: lede with totals; Thursday, December 10, with one change                     |
| A day with one change and a day with five | page 1: December 10 (1) and Monday, December 7 (5, all on the page)                         |
| A day pinned while its entries scroll     | `page-1-*-pinned.png` (December 7 at every width)                                           |
| Middle page; a split day                  | `page-2.html`: December 6 whole (9 changes); December 5 begins and "Continues on page 3"    |
| Last page; the start                      | `page-3.html`: "Continued from page 2", then the start marker, then a pager with Newer only |
| One picture, two, three                   | most entries; "Flat figures" (2); "Teaching in stages" (3)                                  |
| A picture with no theme                   | "Every link unfurls as its story" (the link card)                                           |
| A light/dark pair shown as is             | "Stories follow your light or dark setting"                                                 |

## Cut, and why

- **Tags or categories on entries.** They added a row of chips to every entry, and the titles already say what changed.
- **A list of the day's entries in the rail, with the current one highlighted.** It needs scroll-tracking script, and nine titles don't fit in 184 px. The pinned day and the times already carry the sense of place.
- **A separate dot for the day on the line.** It duplicated the first entry's dot.
- **Times in the reader's own zone.** The page is static, so local times would need a script, and a script that changes the times after load would make the page shift. The lede says "Times are Pacific." once.
- **Zoom and lightbox for screenshots.** Each entry links to the real page instead.
- **Several site screenshots side by side.** They were unreadable at that size.
- **A numbered list of every page in the pager.** It would grow without bound. The pager shows "Page n of N" with Newer and Older.
- **A page per entry, and an RSS feed.** Both would be worth adding later. An entry's anchor is only good on its current page, because new entries push it to later pages.
- **Version numbers, and "New" badges.** There are no releases to number, and every entry would be new.

## Notes from the capture

- In the light theme, the production gallery still shows some posters dark. That is the poster-light backfill's work, not this page's, and the light screenshots show production as it is today.
