/**
 * A gallery card: the poster with the story's length on it, the title,
 * a line on it, and its shelf, views once it has any, and license, the license by its short
 * code ("CC BY-SA") with its whole name and credit on hover; the
 * story's page says them whole. Its votes are its author's alone to see.
 * Compact, as the home page's "More stories" shows a few, it is the
 * poster and the title alone. Rendered on the server inside the
 * gallery's island and on its own, never hydrated by itself.
 */

import PosterImage from "../components/PosterImage.tsx";
import { categoryOf } from "../contract/categories.ts";
import type { CompactStory, GalleryStory } from "../contract/contract.ts";
import { cardLicense } from "../license.ts";
import { audienceLabel, duration, views } from "../present.ts";
import { storyPath } from "../story-paths.ts";

interface CardOptions {
  /** Whether the first row's posters load at once, the rest lazily. */
  readonly eager?: boolean;
  /**
   * Where its dark poster is served, the light one beside it; the
   * gallery's own by default.
   */
  readonly poster?: string;
}

export type StoryCardProps = CardOptions &
  (
    | { readonly story: GalleryStory; readonly compact?: false }
    | {
        readonly story: CompactStory;
        /** The poster and the title alone. */
        readonly compact: true;
      }
  );

export default function StoryCard(props: StoryCardProps) {
  const { story, eager = false } = props;
  return (
    <li className={props.compact === true ? "card compact" : "card"}>
      <div className="poster">
        <PosterImage
          src={props.poster ?? `/gallery/${story.id}/poster.png`}
          width={480}
          height={270}
          eager={eager}
        />
        <span className="length">
          <span className="vm-visually-hidden">Length </span>
          {duration(story.durationSeconds)}
        </span>
      </div>
      <a className="cover title" href={storyPath(story.page)}>
        {story.title}
      </a>
      {props.compact !== true && <Details story={props.story} />}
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
