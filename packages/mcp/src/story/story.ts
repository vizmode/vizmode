/** An explainer, kept by a StoryDomain: its entity and its context. */

import type { Env } from "../cloudflare.ts";

interface StoryRef {
  readonly storyId: string;
}

interface StoryDef extends StoryRef {
  /** The studio, one per person, whose explainer it is. */
  readonly studioId: string;
}

interface StoryVal extends StoryDef {
  /** When it was made, as core's SessionRecord dates it. */
  readonly created: string;
}

interface StoryContext {
  readonly env: Env;
  readonly state: DurableObjectState;
  readonly storage: DurableObjectStorage;
  readonly sql: SqlStorage;
  entity: StoryVal;
  /**
   * Set as the story is deleted (story-domain.ts): from then on it
   * holds no new asset, saves nothing and draws nothing, whatever work
   * of its session is still under way.
   */
  deleted: boolean;
  /** Holds asked of the asset registry and not answered yet (media-ops.ts). */
  readonly holding: Set<Promise<unknown>>;
}

/**
 * What a call into a story from outside it carries: the studio it acts
 * for, the signed-in person's, which must be the story's own.
 */
interface StoryCaller {
  readonly studioId: string;
}

export type {
  StoryRef as Ref,
  StoryDef as Def,
  StoryVal as Val,
  StoryContext as Context,
  StoryCaller as Caller,
};
