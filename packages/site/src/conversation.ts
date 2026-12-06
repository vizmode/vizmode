/**
 * The conversation the home page reconstructs: a person asking, and an
 * assistant answering each question with a turn of one VizMode story,
 * then a sentence. It shows what VizMode is for: not a video made once,
 * but a dialog, where each follow-up builds on the scene already there.
 *
 * The story is real. Its beats are stories/beats/, committed with the
 * vizmode CLI into the session in stories/sessions/, and each reply's
 * view is the story's exported page showing that one turn (`#turn=b2`),
 * as a reply's view in a conversation shows its own. scripts/assets.ts
 * builds the page and a picture of each turn from the session.
 *
 * The words follow VizMode's own guidance to the assistant: the scene
 * is the answer, and the chat says at most one short sentence after it.
 */

/** The session in stories/sessions/ the conversation's story is. */
export const CONVERSATION_SESSION = "protein-dialog";

/** Where the story's page is served, the turn added as `#turn=`. */
export const CONVERSATION_PAGE = "/stories/conversation.html";

export interface Exchange {
  /** What the person asks. */
  readonly ask: string;
  /** The turn of the story the reply's view shows. */
  readonly turn: string;
  /** What the assistant writes after its view: one short sentence. */
  readonly after: string;
}

export const CONVERSATION: readonly Exchange[] = [
  {
    ask: "How does a cell actually make a protein?",
    turn: "b1",
    after: "The recipe never leaves the nucleus. Only the copy does.",
  },
  {
    ask: "What does the cell do with the copy once it’s out?",
    turn: "b2",
    after: "Those are the first six words of the real hemoglobin gene.",
  },
  {
    ask: "What happens if one letter is wrong?",
    turn: "b3",
    after:
      "One letter, one amino acid, a different cell: that’s sickle cell disease.",
  },
];

/** A turn's picture, its end, as the view rests on it. */
export function turnPoster(turn: string): string {
  return `/stories/conversation-${turn}.png`;
}
