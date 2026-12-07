/**
 * Everything about getting one of the person's stories to others, in
 * one sheet behind one Share button: a popover on a wide screen, a sheet
 * from the bottom on a phone (the design system's Popsheet, on Radix).
 *
 * - The link, on or off, to copy. Turning it off asks first, since it
 *   breaks the link and every embed of it at once.
 * - The embed code, once there is a link to embed.
 * - Downloads: the story as one web page, and as a video made in the
 *   person's own browser (video.ts), with its progress.
 * - Publishing to the gallery, set apart: a different operation, with
 *   its own state, what it asks of a story, and the shelf to put it on.
 *
 * Beside the button, a line says where the story stands, so the page
 * shows it without opening the sheet. Each change is a form post to the
 * story's own page (pages/mine/[id]), answered as JSON; the service has
 * the last word, and what it refuses comes back in its own sentences.
 * Hydrated on load (client:load): these controls are what the page is
 * for.
 */

import { Check, Globe, Share2, X } from "lucide-react";
import { useState } from "react";
import { CopyField, Popsheet, Select, SwitchRow } from "@vizmode/ui/react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES, categoryOf } from "../contract/categories.ts";
import type { MyStory, Outcome } from "../contract/contract.ts";
import { EMBED_SIZE, embedCode } from "../embed.ts";
import { publishRequirements, titleOf } from "../present.ts";
import type { VideoDownload } from "../video.ts";
import { VideoDownloadButton } from "./VideoDownloadButton.tsx";

export interface ShareSheetProps {
  readonly story: MyStory;
  /** The site's origin, for the link and the embed code. */
  readonly origin: string;
  /**
   * Whether the service can share and publish yet (stories.ts). Until it
   * can, the sheet says so and offers the download.
   */
  readonly sharing: boolean;
  /** The story's video, where this browser can make one (video.ts). */
  readonly videoDownload?: VideoDownload;
}

type Action = "share" | "unshare" | "publish" | "unpublish";

const UNAVAILABLE =
  "VizMode's story service did not answer. Try again in a minute.";

export default function ShareSheet(props: ShareSheetProps) {
  const [story, setStory] = useState(props.story);
  const [problems, setProblems] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState<Action | null>(null);
  const [stopping, setStopping] = useState(false);
  const [category, setCategory] = useState<CategoryId>(
    story.publication?.category ?? story.category ?? "science",
  );

  const act = (action: Action) => {
    const body = new FormData();
    body.set("action", action);
    if (action === "publish") {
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

  const share = story.share;
  const link =
    share === null ? null : `${props.origin}/shared/${share.shareId}`;
  const download = `/api/sessions/${story.id}/export.html`;

  return (
    <div className="share-bar">
      <Popsheet
        title="Share"
        trigger={
          <button type="button" className="vm-button">
            <Share2 aria-hidden />
            Share
          </button>
        }
      >
        {problems.length > 0 && (
          <div className="vm-surface-section">
            <div className="vm-note" data-tone="attention" role="alert">
              {problems.map((m) => (
                <p key={m}>{m}</p>
              ))}
            </div>
          </div>
        )}

        <section className="vm-surface-section" aria-label="Link">
          <SwitchRow
            label="Share by link"
            hint={
              !props.sharing
                ? "Coming soon. Until then, download it below."
                : link === null
                  ? "Only you can see this story."
                  : "Anyone with the link can watch. It isn't listed anywhere."
            }
            checked={link !== null}
            disabled={!props.sharing || busy !== null}
            onCheckedChange={(on) => (on ? act("share") : setStopping(true))}
          />
          {link !== null && <CopyField text={link} what="the link" lines={1} />}
          {stopping && (
            <div
              className="vm-note confirm"
              data-tone="attention"
              role="alertdialog"
              aria-label="Stop sharing?"
            >
              <p>
                <strong>Stop sharing?</strong> The link and every page that
                embeds it stop working at once. Sharing again makes a new link.
              </p>
              <div className="confirm-actions">
                <button
                  type="button"
                  className="vm-button"
                  data-size="sm"
                  data-variant="primary"
                  disabled={busy !== null}
                  onClick={() => act("unshare")}
                >
                  {busy === "unshare" ? "Stopping…" : "Stop sharing"}
                </button>
                <button
                  type="button"
                  className="vm-button"
                  data-size="sm"
                  onClick={() => setStopping(false)}
                >
                  Keep sharing
                </button>
              </div>
            </div>
          )}
        </section>

        {share !== null && (
          <section className="vm-surface-section" aria-labelledby="share-embed">
            <h3 id="share-embed" className="vm-section-label">
              Embed
            </h3>
            <div className="embed-size">
              <div className="embed-frame" aria-hidden="true">
                <img
                  src={`/mine/${story.id}/poster.png`}
                  alt=""
                  width={96}
                  height={54}
                />
                <span className="embed-bar" />
              </div>
              <p className="vm-hint">
                Fills the width of the column it is placed in, at{" "}
                {EMBED_SIZE.width} by {EMBED_SIZE.height} or any size in that
                shape, with the player's bar beneath.
              </p>
            </div>
            <CopyField
              text={embedCode(props.origin, {
                shareId: share.shareId,
                title: story.title,
              })}
              what="the embed code"
              lines={3}
            />
          </section>
        )}

        {story.beats > 0 && (
          <section
            className="vm-surface-section"
            aria-labelledby="share-download"
          >
            <h3 id="share-download" className="vm-section-label">
              Download
            </h3>
            <div className="download-row">
              <a
                className="vm-button"
                data-variant="quiet"
                data-size="sm"
                href={download}
                download
              >
                <Globe aria-hidden />
                Web page
              </a>
              {props.videoDownload !== undefined && (
                <VideoDownloadButton
                  video={props.videoDownload}
                  onProblem={(m) => setProblems([m])}
                />
              )}
            </div>
            <p className="vm-hint">
              One file that plays anywhere, offline, with its voice.
            </p>
          </section>
        )}

        <Publish
          story={story}
          sharing={props.sharing}
          busy={busy}
          category={category}
          onCategory={setCategory}
          onAct={act}
        />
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

interface PublishProps {
  readonly story: MyStory;
  readonly sharing: boolean;
  readonly busy: Action | null;
  readonly category: CategoryId;
  readonly onCategory: (c: CategoryId) => void;
  readonly onAct: (a: Action) => void;
}

/**
 * Publishing, the sheet's last section and set apart from the rest: the
 * gallery lists a story for anyone to find, after a review.
 */
function Publish({
  story,
  sharing,
  busy,
  category,
  onCategory,
  onAct,
}: PublishProps) {
  const p = story.publication;
  const shelf = (id: CategoryId) => categoryOf(id)?.label ?? id;
  const heading = (
    <h3 id="share-gallery" className="vm-section-label">
      Publish to the gallery
    </h3>
  );
  if (!sharing) {
    return (
      <section
        className="vm-surface-section publish"
        aria-labelledby="share-gallery"
      >
        {heading}
        <p className="vm-hint">
          Coming soon: publish a story for anyone to find, after a review.
        </p>
      </section>
    );
  }
  if (p !== null && p.state !== "declined") {
    const withdraw = (
      <button
        type="button"
        className="vm-button"
        data-size="sm"
        disabled={busy !== null}
        onClick={() => onAct("unpublish")}
      >
        {busy === "unpublish"
          ? "Withdrawing…"
          : p.state === "published"
            ? "Take it out of the gallery"
            : "Withdraw"}
      </button>
    );
    return (
      <section
        className="vm-surface-section publish"
        aria-labelledby="share-gallery"
      >
        {heading}
        {p.state === "published" ? (
          <>
            <p className="publish-state">
              <span className="vm-badge" data-tone="cue">
                Published
              </span>
              <span>under {shelf(p.category)}</span>
            </p>
            <div className="download-row">
              {p.galleryId !== null && (
                <a
                  className="vm-button"
                  data-size="sm"
                  data-variant="quiet"
                  href={`/gallery/${p.galleryId}`}
                >
                  See its page
                </a>
              )}
              {withdraw}
            </div>
          </>
        ) : (
          <>
            <p className="publish-state">
              <span className="vm-badge">
                {p.state === "held" ? "Held for a person" : "In review"}
              </span>
              <span>for {shelf(p.category)}</span>
            </p>
            <p className="vm-hint">
              {p.state === "held"
                ? (p.reason ?? "A person will look at it before it is listed.")
                : "It appears in the gallery once the review approves it."}
            </p>
            <div className="download-row">{withdraw}</div>
          </>
        )}
      </section>
    );
  }
  const requirements = publishRequirements(story);
  const ready = requirements.every((r) => r.met);
  return (
    <section
      className="vm-surface-section publish"
      aria-labelledby="share-gallery"
    >
      {heading}
      {p?.state === "declined" ? (
        <p className="publish-state">
          <span className="vm-badge" data-tone="attention">
            Not accepted
          </span>
          <span className="vm-hint">
            {p.reason ?? "The review did not say why."}
          </span>
        </p>
      ) : (
        <p className="vm-hint">
          The gallery lists{" "}
          {titleOf(story) === "Untitled" ? "a story" : "the story"} for anyone
          to find. A review reads its words and looks at its pictures first.
        </p>
      )}
      <ul className="requirements" aria-label="What the gallery asks">
        {requirements.map((r) => (
          <li key={r.label} data-met={r.met}>
            {r.met ? <Check aria-label="Done" /> : <X aria-label="Not yet" />}
            <span>
              {r.label}
              {!r.met && <span className="vm-hint">{r.help}</span>}
            </span>
          </li>
        ))}
      </ul>
      {ready && (
        <div className="publish-row">
          <Select
            label="Category"
            value={category}
            options={CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
            onValueChange={onCategory}
          />
          <button
            type="button"
            className="vm-button"
            data-variant="primary"
            disabled={busy !== null}
            onClick={() => onAct("publish")}
          >
            {busy === "publish"
              ? "Submitting…"
              : p?.state === "declined"
                ? "Submit again"
                : "Submit for review"}
          </button>
        </div>
      )}
    </section>
  );
}
