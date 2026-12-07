/**
 * Thumbs up and thumbs down, beside Share, on a story page anyone but
 * its owner is watching (shared or published): how the gallery learns
 * which stories people find good (the contract's vote; ranking.ts says
 * how votes order it). Nobody but the story's author sees the totals,
 * so the buttons show no counts: only the person's own vote, pressed.
 *
 * - Signed in: each is a toggle (the design system's IconToggle on
 *   Radix's Toggle, said as pressed or not). Pressing one casts it at
 *   once on the page and posts it (pages/story/[id]/vote.ts); pressing
 *   the pressed one takes the vote back; pressing the other changes it.
 *   Should the service refuse, or not answer, the buttons go back to
 *   the vote it holds, and the reason is said beneath them.
 * - Signed out: each opens a popover asking them to sign in, which
 *   brings them back to this page. A vote isn't cast for them on the
 *   way back: a link that cast one would let any page vote as whoever
 *   followed it.
 *
 * Hydrated on load (client:load), as Share is, so the first press is
 * heard.
 */

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useRef, useState } from "react";
import { IconToggle, Popover, TipProvider } from "@vizmode/ui/react";
import type { Vote, VoteOutcome } from "../contract/contract.ts";

export interface StoryVoteProps {
  /** The story's page's id: votes post to /story/<page>/vote. */
  readonly page: string;
  /** The person's vote as the page was rendered; null for none. */
  readonly vote: Vote | null;
  /**
   * Where to sign in and come back here, for someone signed out; null
   * for someone signed in.
   */
  readonly signIn: string | null;
}

const BUTTONS = [
  { vote: "up", label: "Thumbs up", tip: "I like this", Icon: ThumbsUp },
  { vote: "down", label: "Thumbs down", tip: "Not for me", Icon: ThumbsDown },
] as const;

/** What the person is told when the post itself fails. */
const UNAVAILABLE = "Your vote didn't reach VizMode. Try again in a minute.";

async function post(page: string, vote: Vote | null): Promise<VoteOutcome> {
  const body = new FormData();
  body.set("vote", vote ?? "none");
  const r = await fetch(`/story/${encodeURIComponent(page)}/vote`, {
    method: "POST",
    body,
    headers: { accept: "application/json" },
  });
  if (
    r.status >= 500 ||
    r.headers.get("content-type")?.includes("json") !== true
  ) {
    throw new Error(String(r.status));
  }
  return (await r.json()) as VoteOutcome;
}

export default function StoryVote(props: StoryVoteProps) {
  if (props.signIn !== null) {
    return <SignedOut signIn={props.signIn} />;
  }
  return <SignedIn page={props.page} vote={props.vote} />;
}

function SignedIn(props: {
  readonly page: string;
  readonly vote: Vote | null;
}) {
  /** What the buttons show: the person's vote as they last pressed. */
  const [shown, setShown] = useState<Vote | null>(props.vote);
  const [problem, setProblem] = useState<string | null>(null);
  /** The vote the service holds, to go back to should a post fail. */
  const held = useRef<Vote | null>(props.vote);
  /** Each press's number: only the last one's answer is shown. */
  const pressed = useRef(0);
  /** Posts go one after another, so the last press is the one kept. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  const choose = (vote: Vote, on: boolean) => {
    const next = on ? vote : null;
    const n = ++pressed.current;
    setShown(next);
    setProblem(null);
    queue.current = queue.current.then(async () => {
      let outcome: VoteOutcome;
      try {
        outcome = await post(props.page, next);
      } catch {
        outcome = { ok: false, problems: [UNAVAILABLE] };
      }
      if (outcome.ok) {
        held.current = outcome.vote;
      }
      if (n !== pressed.current) {
        return;
      }
      setShown(held.current);
      setProblem(outcome.ok ? null : outcome.problems.join(" "));
    });
  };

  return (
    <div className="story-vote">
      <TipProvider>
        <div className="vote-buttons" role="group" aria-label="Your vote">
          {BUTTONS.map(({ vote, label, tip, Icon }) => (
            <IconToggle
              key={vote}
              variant="button"
              label={label}
              tip={tip}
              pressed={shown === vote}
              onPressedChange={(on) => choose(vote, on)}
            >
              <Icon aria-hidden />
            </IconToggle>
          ))}
        </div>
      </TipProvider>
      <p className="vote-problem vm-hint" data-tone="attention" role="status">
        {problem}
      </p>
    </div>
  );
}

function SignedOut(props: { readonly signIn: string }) {
  return (
    <div className="story-vote">
      <div className="vote-buttons" role="group" aria-label="Vote">
        {BUTTONS.map(({ vote, label, Icon }) => (
          <Popover
            key={vote}
            label="Sign in to vote"
            align="center"
            className="vote-sign-in"
            trigger={
              <button
                type="button"
                className="vm-button"
                data-shape="icon"
                aria-label={label}
              >
                <Icon aria-hidden />
              </button>
            }
          >
            <p className="vote-sign-in-title">Sign in to vote</p>
            <p className="dim small">
              Votes decide which stories the gallery shows first. Only the
              story's author sees how many it got.
            </p>
            <a className="vm-button" data-variant="primary" href={props.signIn}>
              Sign in
            </a>
          </Popover>
        ))}
      </div>
    </div>
  );
}
