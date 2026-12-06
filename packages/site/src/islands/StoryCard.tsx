/**
 * A gallery card: the poster, the title, a line on it, and its shelf.
 * Rendered on the server inside the gallery's island and on its own,
 * never hydrated by itself.
 */

import { categoryOf } from "../contract/categories.ts";
import type { GalleryStory } from "../contract/contract.ts";
import { audienceLabel, duration } from "../present.ts";

export interface StoryCardProps {
  readonly story: GalleryStory;
  /** Whether the first row's posters load at once, the rest lazily. */
  readonly eager?: boolean;
}

export default function StoryCard({ story, eager = false }: StoryCardProps) {
  const href = `/gallery/${story.id}`;
  const audience = audienceLabel(story.audience);
  return (
    <li className="card">
      <div className="poster">
        <img
          src={`${href}/poster.png`}
          alt=""
          width={480}
          height={270}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
        />
      </div>
      <a className="cover title" href={href}>
        {story.title}
      </a>
      <p className="description">{story.description}</p>
      <div className="meta">
        <span>{categoryOf(story.category)?.label}</span>
        <span>{duration(story.durationSeconds)}</span>
        {audience !== null && <span>{audience}</span>}
      </div>
    </li>
  );
}
