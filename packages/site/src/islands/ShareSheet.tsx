/**
 * Getting one of the person's stories to others, behind one Share
 * button, in the shape people know from other share sheets: a popover
 * on a wide screen, a sheet from the bottom on a phone (the design
 * system's Popsheet, on Radix).
 *
 * - First, the link and its Copy button; or, while the story is
 *   private, the one button that makes a link. Stopping sharing asks
 *   first, since it breaks the link and every embed of it at once.
 * - Then a short list, each row one level in: Embed (the code, once
 *   there is a link), Download (the web page, and the video, made in
 *   this browser where it can encode one: VideoRow.tsx, whose job
 *   outlives the sheet), and Publish to the gallery, which is a
 *   different operation with its own state and a review.
 *
 * Publishing offers the shelf the assistant chose (MyStory.category)
 * preset, with a quiet way to change it, never a choice the person has
 * to make first.
 *
 * Beside the button, a line says where the story stands, so the page
 * shows it without opening the sheet. Each change is a form post to the
 * story's own page (pages/mine/[id]), answered as JSON; the service has
 * the last word, and what it refuses comes back in its own sentences.
 * Hydrated on load (client:load): these controls are what the page is
 * for.
 */

import {
  Check,
  ChevronRight,
  Code2,
  Download,
  Globe,
  LayoutGrid,
  Link2,
  Lock,
  Share2,
  X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { CopyField, Popsheet, Select } from "@vizmode/ui/react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES, categoryOf } from "../contract/categories.ts";
import type { MyStory, Outcome } from "../contract/contract.ts";
import { embedCode } from "../embed.ts";
import type { Rehearsal } from "../fixtures/video.ts";
import { publishRequirements } from "../present.ts";
import type { VideoDownload } from "../video.ts";
import type { VideoJob } from "./VideoRow.tsx";
import { VideoRow, useCanMakeVideo, useVideoJob } from "./VideoRow.tsx";

export interface ShareSheetProps {
  readonly story: MyStory;
  /** The site's origin, for the link and the embed code. */
  readonly origin: string;
  /**
   * Whether the service can share and publish yet (stories.ts). Until it
   * can, the sheet says so and offers the download.
   */
  readonly sharing: boolean;
  /** The story's video, made in this browser where it can (video.ts). */
  readonly videoDownload?: VideoDownload;
  /** In the fixtures, a rehearsal of making it (fixtures/video.ts). */
  readonly videoRehearsal?: Rehearsal;
  /**
   * Open as the page loads: the person came from a viewer's Share
   * button (`?share`), so the sheet is what they came for.
   */
  readonly openAtFirst?: boolean;
}

type Action = "share" | "unshare" | "publish" | "unpublish";
type View = "main" | "embed" | "download" | "publish";

const TITLES: Readonly<Record<View, string>> = {
  main: "Share",
  embed: "Embed",
  download: "Download",
  publish: "Publish to the gallery",
};

const UNAVAILABLE =
  "VizMode's story service did not answer. Try again in a minute.";

export default function ShareSheet(props: ShareSheetProps) {
  const [story, setStory] = useState(props.story);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState<Action | null>(null);
  const [stopping, setStopping] = useState(false);
  const [view, setView] = useState<View>("main");
  const [open, setOpen] = useState(props.openAtFirst === true);
  const [category, setCategory] = useState<CategoryId | null>(
    story.publication?.category ?? story.category ?? null,
  );
  // Opened by the address once: a reload or a return to the page later
  // shows it as it is, closed.
  useEffect(() => {
    if (props.openAtFirst === true && location.search !== "") {
      history.replaceState(
        history.state,
        "",
        `${location.pathname}${location.hash}`,
      );
    }
  }, [props.openAtFirst]);

  const go = (next: View) => {
    setView(next);
    setProblems([]);
    setStopping(false);
  };

  const act = (action: Action) => {
    const body = new FormData();
    body.set("action", action);
    // The story's own category goes without saying; another is the
    // person's choice, which the service keeps as theirs.
    if (
      action === "publish" &&
      category !== null &&
      category !== story.category
    ) {
      body.set("category", category);
    }
    setBusy(action);
    fetch(`/mine/${story.id}`, {
      method: "POST",
      body,
      headers: { accept: "application/json" },
    })
      .then((r) => r.json() as Promise<Outcome>)
      .then((outcome) => {
        if (outcome.ok) {
          setStory(outcome.story);
          setProblems([]);
        } else {
          setProblems(outcome.problems);
        }
      })
      .catch(() => setProblems([UNAVAILABLE]))
      .finally(() => {
        setBusy(null);
        setStopping(false);
      });
  };

  const link =
    story.share === null
      ? null
      : `${props.origin}/shared/${story.share.shareId}`;

  return (
    <div className="share-bar">
      <Popsheet
        title={TITLES[view]}
        {...(view === "main" ? {} : { onBack: () => go("main") })}
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            go("main");
          }
        }}
        trigger={
          <button type="button" className="vm-button">
            <Share2 aria-hidden />
            Share
          </button>
        }
      >
        <div className="share-sheet" data-view={view}>
          {problems.length > 0 && (
            <div className="vm-note" data-tone="attention" role="alert">
              {problems.map((m) => (
                <p key={m}>{m}</p>
              ))}
            </div>
          )}
          {view === "main" ? (
            <Main
              story={story}
              link={link}
              sharing={props.sharing}
              video={props.videoDownload}
              busy={busy}
              stopping={stopping}
              onStopping={setStopping}
              onAct={act}
              onGo={go}
            />
          ) : view === "embed" ? (
            <Embed
              story={story}
              origin={props.origin}
              busy={busy}
              onAct={act}
            />
          ) : view === "download" ? (
            <Downloads
              story={story}
              video={props.videoDownload}
              {...(props.videoRehearsal === undefined
                ? {}
                : { rehearsal: props.videoRehearsal })}
            />
          ) : (
            <Publish
              story={story}
              busy={busy}
              category={category}
              onCategory={setCategory}
              onAct={act}
            />
          )}
        </div>
      </Popsheet>
      <p className="share-status" aria-live="polite">
        {status(story)}
      </p>
    </div>
  );
}

/** Where the story stands, in a few words beside the Share button. */
function status(story: MyStory): string {
  const p = story.publication;
  const shelf = p === null ? "" : (categoryOf(p.category)?.label ?? p.category);
  const linked = story.share === null ? "Private" : "Shared by link";
  return p === null || p.state === "declined"
    ? linked
    : p.state === "published"
      ? `In the gallery, under ${shelf}`
      : p.state === "held"
        ? `${linked} · held for review`
        : `${linked} · in review`;
}

/** The publication's state in a word or two, for its row. */
function publishState(story: MyStory): string | null {
  switch (story.publication?.state) {
    case "published":
      return "Published";
    case "in-review":
      return "In review";
    case "held":
      return "Held";
    case "declined":
      return "Not accepted";
    case undefined:
      return null;
  }
}

interface RowProps {
  readonly icon: ReactNode;
  readonly label: string;
  /** What the row's end says: a state, or "Soon". */
  readonly end?: string | null;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}

/** A row that leads one level in. */
function Row(props: RowProps) {
  return (
    <li>
      <button
        type="button"
        className="vm-list-row"
        disabled={props.disabled ?? false}
        onClick={props.onClick}
      >
        <span className="vm-list-icon">{props.icon}</span>
        <span className="vm-list-text">{props.label}</span>
        <span className="vm-list-end">
          {props.end}
          {props.disabled !== true && <ChevronRight aria-hidden />}
        </span>
      </button>
    </li>
  );
}

interface MainProps {
  readonly story: MyStory;
  readonly link: string | null;
  readonly sharing: boolean;
  readonly video: VideoDownload | undefined;
  readonly busy: Action | null;
  readonly stopping: boolean;
  readonly onStopping: (on: boolean) => void;
  readonly onAct: (a: Action) => void;
  readonly onGo: (v: View) => void;
}

/** The link first, then what is one level in. */
function Main(props: MainProps) {
  const { story, link, busy } = props;
  const job = useVideoJob(props.video);
  const able = useCanMakeVideo();
  return (
    <>
      <section className="share-link" aria-label="Link">
        {!props.sharing ? (
          <p className="share-access">
            <Link2 aria-hidden />
            <span>Sharing by link is coming soon.</span>
          </p>
        ) : link === null ? (
          <div className="share-private">
            <p className="share-access">
              <Lock aria-hidden />
              <span>Only you can watch this story.</span>
            </p>
            <button
              type="button"
              className="vm-button"
              data-variant="primary"
              disabled={busy !== null}
              onClick={() => props.onAct("share")}
            >
              <Link2 aria-hidden />
              {busy === "share" ? "Making a link…" : "Create link"}
            </button>
          </div>
        ) : (
          <>
            <CopyField
              text={link}
              shown={link.replace(/^https?:\/\//, "")}
              what="the link"
              lines={1}
              label="Copy link"
              variant="primary"
            />
            {props.stopping ? (
              <div
                className="vm-note confirm"
                data-tone="attention"
                role="alertdialog"
                aria-label="Stop sharing?"
              >
                <p>
                  <strong>Stop sharing?</strong> The link and every embed of it
                  stop working.
                </p>
                <div className="confirm-actions">
                  <button
                    type="button"
                    className="vm-button"
                    data-size="sm"
                    data-variant="primary"
                    disabled={busy !== null}
                    onClick={() => props.onAct("unshare")}
                  >
                    {busy === "unshare" ? "Stopping…" : "Stop sharing"}
                  </button>
                  <button
                    type="button"
                    className="vm-button"
                    data-size="sm"
                    onClick={() => props.onStopping(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <p className="share-access">
                <Globe aria-hidden />
                <span>Anyone with the link can watch.</span>
                <button
                  type="button"
                  className="vm-text-button"
                  onClick={() => props.onStopping(true)}
                >
                  Stop sharing
                </button>
              </p>
            )}
          </>
        )}
      </section>
      <ul className="vm-list share-more" aria-label="More ways to share">
        <Row
          icon={<Code2 aria-hidden />}
          label="Embed"
          end={props.sharing ? null : "Soon"}
          disabled={!props.sharing}
          onClick={() => props.onGo("embed")}
        />
        {story.beats > 0 && (
          <Row
            icon={<Download aria-hidden />}
            label="Download"
            end={downloadsEnd(job, able && props.video !== undefined)}
            onClick={() => props.onGo("download")}
          />
        )}
        <Row
          icon={<LayoutGrid aria-hidden />}
          label="Publish to the gallery"
          end={props.sharing ? publishState(story) : "Soon"}
          disabled={!props.sharing}
          onClick={() => props.onGo("publish")}
        />
      </ul>
    </>
  );
}

/** The embed code, which plays from the link, so needs one. */
function Embed(props: {
  readonly story: MyStory;
  readonly origin: string;
  readonly busy: Action | null;
  readonly onAct: (a: Action) => void;
}) {
  const { story } = props;
  if (story.share === null) {
    return (
      <section className="share-pane">
        <p className="share-lead">
          An embed plays from the story's link. Create one to get the code.
        </p>
        <button
          type="button"
          className="vm-button"
          data-variant="primary"
          disabled={props.busy !== null}
          onClick={() => props.onAct("share")}
        >
          <Link2 aria-hidden />
          {props.busy === "share" ? "Making a link…" : "Create link"}
        </button>
      </section>
    );
  }
  return (
    <section className="share-pane">
      <CopyField
        text={embedCode(props.origin, {
          shareId: story.share.shareId,
          title: story.title,
        })}
        what="the embed code"
        lines={3}
        label="Copy code"
        variant="primary"
      />
      <p className="vm-hint">
        Fits the width of its column, with the player's bar beneath.
      </p>
    </section>
  );
}

/** What the Download row says: what there is, or a video on its way. */
function downloadsEnd(job: VideoJob, video: boolean): string {
  return job.state === "making"
    ? `Video ${Math.round(100 * job.status.fraction)}%`
    : video
      ? "Web page, video"
      : "Web page";
}

/**
 * The story as files: one web page, and a video where this browser can
 * make one.
 */
function Downloads(props: {
  readonly story: MyStory;
  readonly video: VideoDownload | undefined;
  readonly rehearsal?: Rehearsal;
}) {
  const able = useCanMakeVideo();
  return (
    <ul className="vm-list share-pane" aria-label="Files">
      <li>
        <a
          className="vm-list-row"
          href={`/api/sessions/${props.story.id}/export.html`}
          download
        >
          <span className="vm-list-icon">
            <Globe aria-hidden />
          </span>
          <span className="vm-list-text">
            Web page
            <span className="vm-hint">Plays offline, voice and all</span>
          </span>
          <span className="vm-list-end">
            <Download aria-label="Download" />
          </span>
        </a>
      </li>
      {able && props.video !== undefined && (
        <VideoRow
          video={props.video}
          {...(props.rehearsal === undefined
            ? {}
            : { rehearsal: props.rehearsal })}
        />
      )}
    </ul>
  );
}

interface PublishProps {
  readonly story: MyStory;
  readonly busy: Action | null;
  readonly category: CategoryId | null;
  readonly onCategory: (c: CategoryId) => void;
  readonly onAct: (a: Action) => void;
}

/**
 * Publishing: the gallery lists a story for anyone to find, after a
 * review. Its state when submitted; otherwise what it still needs, or
 * the shelf, preset, and the one button.
 */
function Publish(props: PublishProps) {
  const { story, busy, category } = props;
  const p = story.publication;
  const shelf = (id: CategoryId) => categoryOf(id)?.label ?? id;

  if (p !== null && p.state !== "declined") {
    const withdraw = (
      <button
        type="button"
        className="vm-button"
        data-size="sm"
        disabled={busy !== null}
        onClick={() => props.onAct("unpublish")}
      >
        {busy === "unpublish"
          ? "Withdrawing…"
          : p.state === "published"
            ? "Unpublish"
            : "Withdraw"}
      </button>
    );
    return (
      <section className="share-pane">
        <p className="publish-state">
          <span
            className="vm-badge"
            data-tone={p.state === "published" ? "cue" : undefined}
          >
            {p.state === "published"
              ? "Published"
              : p.state === "held"
                ? "Held for a person"
                : "In review"}
          </span>
          <span>in {shelf(p.category)}</span>
        </p>
        <p className="share-lead">
          {p.state === "published"
            ? "Anyone can find it in the gallery."
            : p.state === "held"
              ? (p.reason ?? "A person will look at it before it's listed.")
              : "It's listed once the review approves it."}
        </p>
        <div className="confirm-actions">
          {p.state === "published" && p.galleryId !== null && (
            <a
              className="vm-button"
              data-size="sm"
              data-variant="quiet"
              href={`/gallery/${p.galleryId}`}
            >
              View in the gallery
            </a>
          )}
          {withdraw}
        </div>
      </section>
    );
  }

  const requirements = publishRequirements(story);
  const ready = requirements.every((r) => r.met);
  return (
    <section className="share-pane">
      {p?.state === "declined" && (
        <div className="vm-note" data-tone="attention">
          <p>
            <strong>Not accepted.</strong>{" "}
            {p.reason ?? "The review did not say why."}
          </p>
        </div>
      )}
      {!ready ? (
        <>
          <p className="share-lead">Before it can be listed, it needs:</p>
          <ul className="requirements" aria-label="What the gallery asks">
            {requirements.map((r) => (
              <li key={r.label} data-met={r.met}>
                {r.met ? (
                  <Check aria-label="Done" />
                ) : (
                  <X aria-label="Not yet" />
                )}
                <span>
                  {r.label}
                  {!r.met && <span className="vm-hint">{r.help}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          {p?.state !== "declined" && (
            <p className="share-lead">
              After a short review, anyone can find it in the gallery.
            </p>
          )}
          <Select
            label="Category"
            layout="inline"
            variant="quiet"
            value={category}
            placeholder="Choose"
            options={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
            onValueChange={props.onCategory}
          />
          <button
            type="button"
            className="vm-button publish-submit"
            data-variant="primary"
            disabled={busy !== null || category === null}
            onClick={() => props.onAct("publish")}
          >
            {busy === "publish"
              ? "Submitting…"
              : p?.state === "declined"
                ? "Submit again"
                : "Submit for review"}
          </button>
        </>
      )}
    </section>
  );
}
