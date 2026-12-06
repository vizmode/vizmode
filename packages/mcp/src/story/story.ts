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
}

/**
 * What a call into a story from outside it carries: the studio it acts
 * for, which must be the story's own. Step 3 adds who signed in.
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
