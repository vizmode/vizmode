/**
 * The site's content collections. One so far: the changelog, an entry
 * a Markdown file in src/content/changelog/ named
 * `<yyyy-mm-dd>-<slug>.md`, its pictures in img/ beside it so Astro's
 * image() knows their sizes and serves them as WebP. The page's design
 * is packages/site/design/changelog/DECISIONS.md.
 */

import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

/**
 * What people and their AI could newly do or see, one capability an
 * entry, dated when it shipped: the merge that brought it to main.
 * The body is two to four sentences of plain Markdown.
 */
const changelog = defineCollection({
  loader: glob({ pattern: "*.md", base: "./src/content/changelog" }),
  schema: ({ image }) =>
    z.object({
      /** Sentence case, no period. */
      title: z.string().min(1),
      /** With its offset: 2026-12-08T12:53:00-08:00. */
      date: z.coerce.date(),
      /** One to three pictures; several only for scene frames. */
      shots: z
        .array(
          z.object({
            /** The dark picture, or the only one. */
            src: image(),
            /** The light picture; required unless the picture is the same in both themes. */
            light: image().optional(),
            alt: z.string().min(1),
            caption: z.string().optional(),
            /** Shown as is in both themes: one half of a light and dark pair. */
            fixed: z.boolean().optional(),
          }),
        )
        .min(1)
        .max(3),
      /** Where to see it; the label a plain verb phrase, "Open the gallery". */
      link: z.object({ href: z.string(), label: z.string() }).optional(),
    }),
});

export const collections = { changelog };
