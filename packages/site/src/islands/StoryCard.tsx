/**
 * A gallery card: the poster with the story's length on it, the title,
 * a line on it, and its shelf, views once it has any, and license, the license by its short
 * code ("CC BY-SA") with its whole name and credit on hover; the
 * story's page says them whole. Its votes are its author's alone to see.
 * Compact, as the home page's "More stories" shows a few, it is the
 * poster and the title alone. Rendered on the server inside the
 * gallery's island and on its own, never hydrated by itself.
 *
 * A series' card (GallerySeries) stands in for its stories while the
 * gallery is browsed: its cover, a story's poster with two plates
 * behind it rising into the row's gap, so the posters of a row stay
 * level; how many stories where a story's length is; its title and
 * description; and "Series · its shelf · how long". It leads to the
 * series' page.
 */

import { TextAlignStart } from "lucide-react";
import PosterImage from "../components/PosterImage.tsx";
import { categoryOf } from "../contract/categories.ts";
import type {
  CompactSeries,
  CompactStory,
  GalleryItem,
  GallerySeries,
  GalleryStory,
} from "../contract/contract.ts";
import { cardLicense } from "../license.ts";
import { audienceLabel, duration, views } from "../present.ts";
import { seriesLength, seriesPath, storiesCount } from "../series-paths.ts";
import { posterPath, storyPath } from "../story-paths.ts";

interface CardOptions {
  /** Whether the first row's posters load at once, the rest lazily. */
  readonly eager?: boolean;
  /**
   * Where its posters are served, dark and light; by default the
   * approved revision's (posterPath), kept for good.
   */
  readonly poster?: Posters;
}

/** A card's posters, dark and light, where they are not a revision's. */
export interface Posters {
  readonly dark: string;
  readonly light: string;
}

/**
 * What a card's PosterImage is given: the posters it was given, else
 * its revision's, else (a compact card given none) its gallery id's.
 */
function posters(
  given: Posters | undefined,
  page: string,
  revision: string | undefined,
  galleryId: string,
): { readonly src: string; readonly light?: string } {
  if (given !== undefined) {
    return { src: given.dark, light: given.light };
  }
  return {
    src:
      revision === undefined
        ? `/gallery/${galleryId}/poster.png`
        : posterPath(page, revision),
  };
}

export type StoryCardProps = CardOptions &
  (
    | { readonly story: GalleryItem; readonly compact?: false }
    | {
        readonly story: CompactStory | CompactSeries;
        /** The poster and the title alone. */
        readonly compact: true;
      }
  );

export default function StoryCard(props: StoryCardProps) {
  const { story, eager = false } = props;
  if ("kind" in story && story.kind === "series") {
    return (
      <SeriesCard
        series={story}
        eager={eager}
        compact={props.compact === true}
        {...(props.poster === undefined ? {} : { poster: props.poster })}
      />
    );
  }
  const s = story;
  return (
    <li className={props.compact === true ? "card compact" : "card"}>
      <div className="poster">
        <PosterImage
          {...posters(
            props.poster,
            s.page,
            "revision" in s ? s.revision : undefined,
            s.id,
          )}
          width={480}
          height={270}
          eager={eager}
        />
        <span className="length">
          <span className="vm-visually-hidden">Length </span>
          {duration(s.durationSeconds)}
        </span>
      </div>
      <a className="cover title" href={storyPath(s.page)}>
        {s.title}
      </a>
      {props.compact !== true && <Details story={s as GalleryStory} />}
    </li>
  );
}

/** A series' card: its cover with its plates, its count, and its words. */
function SeriesCard({
  series,
  eager,
  compact,
  poster,
}: {
  readonly series: GallerySeries | CompactSeries;
  readonly eager: boolean;
  readonly compact: boolean;
  readonly poster?: Posters;
}) {
  const full = compact ? null : (series as GallerySeries);
  return (
    <li className={compact ? "card compact" : "card"}>
      <div className="stacked">
        <div className="poster">
          <PosterImage
            {...posters(
              poster,
              series.cover.page,
              "revision" in series.cover ? series.cover.revision : undefined,
              series.cover.id,
            )}
            width={480}
            height={270}
            eager={eager}
          />
          <span className="count">
            <TextAlignStart aria-hidden />
            {storiesCount(series.stories)}
          </span>
        </div>
      </div>
      <a className="cover title" href={seriesPath(series.id)}>
        <span className="vm-visually-hidden">Series: </span>
        {series.title}
      </a>
      {full !== null && (
        <>
          <p className="description">{full.description}</p>
          <div className="meta">
            <span>Series</span>
            <span>{categoryOf(full.category)?.label}</span>
            <span>{seriesLength(full.durationSeconds)}</span>
          </div>
        </>
      )}
    </li>
  );
}

/** A full card's line on the story, and its shelf, views and license. */
function Details({ story }: { readonly story: GalleryStory }) {
  const audience = audienceLabel(story.audience);
  const license = cardLicense(story.license);
  return (
    <>
      <p className="description">{story.description}</p>
      <div className="meta">
        <span>{categoryOf(story.category)?.label}</span>
        {audience !== null && <span>{audience}</span>}
        {story.views > 0 && <span>{views(story.views)}</span>}
        {license !== undefined && (
          <span title={license.title}>{license.code}</span>
        )}
      </div>
    </>
  );
}
