/**
 * A person's studio, kept by a StudioDomain: their explainers, their
 * viewer settings, and which explainer each MCP conversation of theirs
 * is working on.
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { Audience } from "@vizmode/scene/fold";
import { isCategoryId } from "@vizmode/core/categories";
import type { Env } from "../cloudflare.ts";

interface StudioRef {
  readonly studioId: string;
}

interface StudioVal extends StudioRef {
  readonly createdAt: number;
  /** Captions and sound as last set in any view; null before any. */
  readonly captionsOn: boolean | null;
  readonly muted: boolean | null;
  /**
   * The name publishing offers to credit the person by, as they set it
   * on their Account page; null for their handle.
   */
  readonly credit: string | null;
}

interface StudioRow {
  readonly studioId: string;
  readonly createdAt: number;
  readonly captionsOn: number | null;
  readonly muted: number | null;
  readonly credit: string | null;
}

function fromStudioRow(row: StudioRow): StudioVal {
  return {
    ...row,
    captionsOn: row.captionsOn === null ? null : row.captionsOn !== 0,
    muted: row.muted === null ? null : row.muted !== 0,
  };
}

interface ExplainerRef extends StudioRef {
  readonly storyId: string;
}

/** What a story tells its studio of itself as it changes, for its listing. */
interface ExplainerNote {
  readonly storyId: string;
  readonly title: string | null;
  readonly beats: number;
  readonly description: string | null;
  readonly audience: Audience | null;
  readonly category: CategoryId | null;
  /** Whether the person chose the category, which the model then keeps. */
  readonly categoryChosen: boolean;
  /** Whether every line of narration has its audio. */
  readonly voiced: boolean;
}

interface ExplainerVal extends ExplainerRef {
  readonly title: string | null;
  readonly beats: number;
  readonly description: string | null;
  readonly audience: Audience | null;
  readonly category: CategoryId | null;
  readonly categoryChosen: boolean;
  /** Null for a story listed before its studio was told. */
  readonly voiced: boolean | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface ExplainerRow extends ExplainerRef {
  readonly title: string | null;
  readonly beats: number;
  readonly description: string | null;
  readonly audience: string | null;
  readonly category: string | null;
  readonly categoryChosen: number | null;
  readonly voiced: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

function fromExplainerRow(row: ExplainerRow): ExplainerVal {
  return {
    ...row,
    audience: row.audience as Audience | null,
    category: isCategoryId(row.category) ? row.category : null,
    categoryChosen: row.categoryChosen === 1,
    voiced: row.voiced === null ? null : row.voiced !== 0,
  };
}

interface ConversationRef extends StudioRef {
  /**
   * The MCP session id a client sends back on every request, or
   * `default` for a client that has none (conversation.ts).
   */
  readonly conversationId: string;
}

interface ConversationDef extends ConversationRef {
  /** The explainer the conversation is working on now. */
  readonly storyId: string;
  /** Whether its client shows scenes in the conversation (MCP Apps). */
  readonly views: boolean;
  /** Its client's name, such as claude-ai; null until a request says. */
  readonly client: string | null;
}

interface ConversationVal extends ConversationDef {
  readonly createdAt: number;
  readonly updatedAt: number;
}

interface ConversationRow {
  readonly studioId: string;
  readonly conversationId: string;
  readonly storyId: string;
  readonly views: number;
  readonly client: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** A conversation as the Worker routes it (service.ts). */
interface ConversationAnswer extends ConversationVal {
  /** Whether the person deleted its explainer since it last worked on it. */
  readonly deleted: boolean;
}

function fromConversationRow(row: ConversationRow): ConversationVal {
  return { ...row, views: row.views !== 0 };
}

interface StudioContext {
  readonly env: Env;
  readonly state: DurableObjectState;
  readonly storage: DurableObjectStorage;
  readonly sql: SqlStorage;
  entity: StudioVal;
}

export type {
  StudioRef as Ref,
  StudioVal as Val,
  StudioRow as Row,
  StudioContext as Context,
  ExplainerRef,
  ExplainerNote,
  ExplainerVal,
  ExplainerRow,
  ConversationRef,
  ConversationDef,
  ConversationVal,
  ConversationRow,
  ConversationAnswer,
};
export { fromStudioRow as fromRow, fromConversationRow, fromExplainerRow };
