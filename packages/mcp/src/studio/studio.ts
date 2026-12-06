/**
 * A person's studio, kept by a StudioDomain: their explainers, their
 * viewer settings, and which explainer each MCP conversation of theirs
 * is working on.
 */

import type { Env } from "../cloudflare.ts";

interface StudioRef {
  readonly studioId: string;
}

interface StudioVal extends StudioRef {
  readonly createdAt: number;
  /** Captions and sound as last set in any view; null before any. */
  readonly captionsOn: boolean | null;
  readonly muted: boolean | null;
}

interface StudioRow {
  readonly studioId: string;
  readonly createdAt: number;
  readonly captionsOn: number | null;
  readonly muted: number | null;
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

interface ExplainerVal extends ExplainerRef {
  readonly title: string | null;
  readonly beats: number;
  readonly createdAt: number;
  readonly updatedAt: number;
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
  ExplainerVal,
  ConversationRef,
  ConversationDef,
  ConversationVal,
  ConversationRow,
};
export { fromStudioRow as fromRow, fromConversationRow };
