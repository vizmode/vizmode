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
  /**
   * False for a credit stored before the Account page followed a
   * changed handle, until it is checked against the person's handles
   * (migration 0008).
   */
  readonly creditChecked: boolean;
}

interface StudioRow {
  readonly studioId: string;
  readonly createdAt: number;
  readonly captionsOn: number | null;
  readonly muted: number | null;
  readonly credit: string | null;
  readonly creditChecked: number;
}

function fromStudioRow(row: StudioRow): StudioVal {
  return {
    ...row,
    captionsOn: row.captionsOn === null ? null : row.captionsOn !== 0,
    muted: row.muted === null ? null : row.muted !== 0,
    creditChecked: row.creditChecked !== 0,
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
  /** Its lines, and of them those narrated (with audio). */
  readonly lines: number;
  readonly narrated: number;
  /**
   * What it says first, which stands in for a title it lacks: its first
   * line of narration, trimmed (core's openingOf); '' for a
   * story with no narration.
   */
  readonly opening: string;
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
  /**
   * Its lines and those narrated; null for a story listed before its
   * studio was told them (migration 0009), until its story next says.
   */
  readonly lines: number | null;
  readonly narrated: number | null;
  /**
   * ExplainerNote's; null for a story listed before its studio was
   * told it, until its story next says.
   */
  readonly opening: string | null;
  /** When it was begun, by a conversation or scene_new. */
  readonly createdAt: number;
  readonly updatedAt: number;
  /**
   * When it first had a beat to show, from which on the person's list
   * shows it; null while nothing was ever shown in it.
   */
  readonly listedAt: number | null;
}

interface ExplainerRow extends ExplainerRef {
  readonly title: string | null;
  readonly beats: number;
  readonly description: string | null;
  readonly audience: string | null;
  readonly category: string | null;
  readonly categoryChosen: number | null;
  readonly voiced: number | null;
  readonly opening: string | null;
  readonly lines: number | null;
  readonly narrated: number | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly listedAt: number | null;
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
  /**
   * The explainer the conversation is working on now; null before its
   * first tool call that works on one, since most conversations a
   * client begins by connecting never call one (studio-ops.ts).
   */
  readonly storyId: string | null;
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
interface ConversationAnswer extends Omit<ConversationVal, "storyId"> {
  /**
   * The explainer to send the request to: the conversation's own, or,
   * for a request that works on none from a conversation that has none
   * yet, the person's default conversation's.
   */
  readonly storyId: string;
  /** Whether the person deleted its explainer since it last worked on it. */
  readonly deleted: boolean;
}

/**
 * A conversation's row, its explainer '' while it has none: the column
 * was made NOT NULL before conversations could begin without one.
 */
function fromConversationRow(row: ConversationRow): ConversationVal {
  return {
    ...row,
    storyId: row.storyId === "" ? null : row.storyId,
    views: row.views !== 0,
  };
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
