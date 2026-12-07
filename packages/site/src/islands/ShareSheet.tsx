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
 * to make first. It asks for what can't be chosen for the person: the
 * Creative Commons license, CC BY 4.0 preset and changeable, each said
 * in plain words, and limited to what a copy's original allows; the
 * name to credit them by, their account's name preset, any other
 * welcome, and remembered in this browser for next time; and, where
 * the story shows pictures from outside VizMode, that they have the
 * right to publish them. One button, naming the license, confirms it
 * all, above a line that says the license can't be taken back.
 *
 * Beside the button, on the story's page, More (StoryMore.tsx), and a
 * line that says where the story stands, so the page shows it without
 * opening the sheet. Each change is a form post to the
 * story's own page (pages/mine/[id]), answered as JSON; the service has
 * the last word, and what it refuses comes back in its own sentences.
 * Hydrated on load (client:load): these controls are what the page is
 * for.
 */

import {
  Check,
  Code2,
  Download,
  Globe,
  LayoutGrid,
  Link2,
  Lock,
  Share2,
  X,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { CopyField, Popsheet, Select } from "@vizmode/ui/react";
import type { CategoryId } from "../contract/categories.ts";
import { CATEGORIES, categoryOf } from "../contract/categories.ts";
import type { MyStory, Outcome, Publishing } from "../contract/contract.ts";
import type { LicenseId } from "../contract/licenses.ts";
import {
  CREDIT_LIMIT,
  creditOf,
  defaultLicense,
  licenseFor,
  licenseOf,
} from "../contract/licenses.ts";
import { embedCode } from "../embed.ts";
import {
  LICENSE_OPTIONS,
  LICENSE_WORDS,
  carriedWords,
  licenseName,
} from "../license.ts";
import type { Rehearsal } from "../fixtures/video.ts";
import { publishRequirements } from "../present.ts";
import { storyPath, storyUrl } from "../story-paths.ts";
import type { VideoDownload } from "../video.ts";
import {
  Downloads,
  EmbedCode,
  Row,
  SystemShareRow,
  downloadsEnd,
  useSystemShare,
} from "./share-parts.tsx";
import StoryMore from "./StoryMore.tsx";
import { useCanMakeVideo, useVideoJob } from "./VideoRow.tsx";

export interface ShareSheetProps {
  readonly story: MyStory;
  /** What publishing asks beyond the story itself (StoryView's owner). */
  readonly publishing: Publishing;
  /** The signed-in person's name, the credit publishing offers first. */
  readonly accountName: string | null;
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
  /** With the More menu (StoryMore.tsx) beside Share: on the story's page. */
  readonly more?: boolean;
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

/** Where this browser remembers the last name its person was credited by. */
const CREDIT_KEY = "vizmode:credit";

/** The name a person was last credited by in this browser, if any. */
function rememberedCredit(): string | null {
  try {
    return localStorage.getItem(CREDIT_KEY);
  } catch {
    return null;
  }
}

function rememberCredit(credit: string): void {
  try {
    localStorage.setItem(CREDIT_KEY, credit);
  } catch {
    // A browser that keeps nothing asks again next time.
  }
}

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
  const allowed = props.publishing.licenses;
  const before = story.publication?.license ?? null;
  const [license, setLicense] = useState<LicenseId>(
    before !== null && allowed.includes(before.id)
      ? before.id
      : defaultLicense(allowed),
  );
  const [credit, setCredit] = useState(
    before?.credit ?? props.accountName ?? "",
  );
  const [pictures, setPictures] = useState(false);
  // A name used here before, once the page is in the browser, unless
  // this story was published under one already.
  useEffect(() => {
    const kept = rememberedCredit();
    if (before === null && kept !== null && creditOf(kept) !== null) {
      setCredit(kept);
    }
  }, [before]);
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
    if (action === "publish") {
      body.set("license", license);
      body.set("credit", credit);
      if (pictures) {
        body.set("pictures", "yes");
      }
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
          const kept = outcome.story.publication?.license?.credit;
          if (action === "publish" && kept !== undefined) {
            rememberCredit(kept);
          }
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

  // The story's page is its link: shared, anyone with it can watch.
  const link = story.share === null ? null : storyUrl(props.origin, story.page);

  return (
    <div className="share-bar">
      <div className="share-buttons">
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
                onShared={() => setOpen(false)}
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
                page={{ href: `${storyPath(story.page)}/export` }}
                video={props.videoDownload}
                rehearsal={props.videoRehearsal}
              />
            ) : (
              <Publish
                story={story}
                publishing={props.publishing}
                busy={busy}
                category={category}
                onCategory={setCategory}
                license={license}
                onLicense={setLicense}
                credit={credit}
                onCredit={setCredit}
                pictures={pictures}
                onPictures={setPictures}
                onAct={act}
              />
            )}
          </div>
        </Popsheet>
        {props.more === true && <StoryMore story={story} align="start" />}
      </div>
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
  readonly onShared: () => void;
}

/** The link first, then what is one level in. */
function Main(props: MainProps) {
  const { story, link, busy } = props;
  const job = useVideoJob(props.video);
  const able = useCanMakeVideo();
  const system = useSystemShare(link);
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
        {system && link !== null && (
          <SystemShareRow
            title={story.title ?? "A VizMode story"}
            url={link}
            onShared={props.onShared}
          />
        )}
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

/**
 * The embed code. An embed plays the story as anyone but its owner sees
 * it, so it needs the story shared by link, or in the gallery.
 */
function Embed(props: {
  readonly story: MyStory;
  readonly origin: string;
  readonly busy: Action | null;
  readonly onAct: (a: Action) => void;
}) {
  const { story } = props;
  if (story.share === null && story.publication?.state !== "published") {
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
    <EmbedCode
      code={embedCode(props.origin, {
        shareId: story.page,
        title: story.title,
      })}
    />
  );
}

interface PublishProps {
  readonly story: MyStory;
  readonly publishing: Publishing;
  readonly busy: Action | null;
  readonly category: CategoryId | null;
  readonly onCategory: (c: CategoryId) => void;
  readonly license: LicenseId;
  readonly onLicense: (l: LicenseId) => void;
  readonly credit: string;
  readonly onCredit: (c: string) => void;
  readonly pictures: boolean;
  readonly onPictures: (on: boolean) => void;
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
        {p.license !== null && <LicensedAs license={p.license} />}
        <div className="confirm-actions">
          {p.state === "published" && (
            <a
              className="vm-button"
              data-size="sm"
              data-variant="quiet"
              href={`/gallery?category=${p.category}`}
            >
              Browse {shelf(p.category)}
            </a>
          )}
          {withdraw}
        </div>
      </section>
    );
  }

  const requirements = publishRequirements(story);
  const ready = requirements.every((r) => r.met);
  const { licenses, madeFrom } = props.publishing;
  if (licenses.length === 0) {
    return (
      <section className="share-pane">
        <div className="vm-note" data-tone="attention">
          <p>
            <strong>This copy can't be published yet.</strong> Its original,{" "}
            {madeFrom?.title == null ? "a story" : `“${madeFrom.title}”`}, was
            shared by link and never published, so it has no license to publish
            it under. It can be, once its author publishes theirs.
          </p>
        </div>
      </section>
    );
  }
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
          <LicenseChoice {...props} />
          <CreditField credit={props.credit} onCredit={props.onCredit} />
          {props.publishing.pictures.length > 0 && (
            <PicturesConsent
              pictures={props.publishing.pictures}
              checked={props.pictures}
              onChange={props.onPictures}
            />
          )}
          <button
            type="button"
            className="vm-button publish-submit"
            data-variant="primary"
            disabled={
              busy !== null ||
              category === null ||
              creditOf(props.credit) === null ||
              (props.publishing.pictures.length > 0 && !props.pictures)
            }
            onClick={() => props.onAct("publish")}
          >
            {busy === "publish"
              ? "Submitting…"
              : `${p?.state === "declined" ? "Submit again" : "Submit"} under ${licenseName(props.license)}`}
          </button>
          <p className="vm-hint publish-terms">
            {licenseOf(props.license)?.attribution === false
              ? "Once it's published, anyone may use it as CC0 allows, for good"
              : `Once it's published, anyone may use it as ${licenseName(props.license)} allows, for good`}
            : unpublishing takes it out of the gallery, not out of copies made
            meanwhile.{" "}
            <a className="vm-link" href="/terms#publishing">
              Terms
            </a>
          </p>
        </>
      )}
    </section>
  );
}

/** A license as the publish pane names it once chosen: its name, linking its deed, and the credit. */
function LicensedAs(props: {
  readonly license: NonNullable<MyStory["publication"]>["license"] & object;
}) {
  const l = licenseFor(props.license);
  return l === undefined ? null : (
    <p className="share-lead">
      Under{" "}
      <a className="vm-link" href={l.deed} target="_blank" rel="noopener">
        {l.name}
      </a>
      , credited to {props.license.credit}.
    </p>
  );
}

/**
 * The license: preset, a quiet choice among those the story may take,
 * each said in plain words beneath it; one alone, as a copy of a
 * ShareAlike story has, said as a fact rather than offered.
 */
function LicenseChoice(props: PublishProps) {
  const { licenses, madeFrom } = props.publishing;
  const chosen = licenseOf(props.license);
  const carried = carriedWords(madeFrom, licenses);
  return (
    <div className="publish-license">
      {licenses.length > 1 ? (
        <Select
          label="License"
          layout="inline"
          variant="quiet"
          value={props.license}
          options={licenses.map((id) => ({
            value: id,
            label: LICENSE_OPTIONS[id],
          }))}
          onValueChange={props.onLicense}
        />
      ) : (
        <div className="vm-field" data-layout="inline">
          <span>License</span>
          <span className="publish-fixed">{licenseName(props.license)}</span>
        </div>
      )}
      <p className="vm-hint">
        {LICENSE_WORDS[props.license]}{" "}
        {chosen !== undefined && (
          <a
            className="vm-link"
            href={chosen.deed}
            target="_blank"
            rel="noopener"
          >
            About {chosen.name}
          </a>
        )}
      </p>
      {carried !== null && <p className="vm-hint">{carried}</p>}
    </div>
  );
}

/** The name to credit: the account's preset, any other welcome. */
function CreditField(props: {
  readonly credit: string;
  readonly onCredit: (c: string) => void;
}) {
  const id = useId();
  const hint = useId();
  return (
    <div className="vm-field">
      <label htmlFor={id}>Credit as</label>
      <input
        id={id}
        className="vm-input"
        type="text"
        value={props.credit}
        maxLength={CREDIT_LIMIT}
        autoComplete="name"
        placeholder="Your name, or a pen name"
        aria-describedby={hint}
        onChange={(e) => props.onCredit(e.target.value)}
      />
      <span id={hint} className="vm-hint">
        Shown with the story and on every copy. Any name you like.
      </span>
    </div>
  );
}

/**
 * The author's word that they may publish the pictures the story shows
 * from outside VizMode, with each picture and where it came from, which
 * only they see.
 */
function PicturesConsent(props: {
  readonly pictures: Publishing["pictures"];
  readonly checked: boolean;
  readonly onChange: (on: boolean) => void;
}) {
  const n = props.pictures.length;
  return (
    <div className="publish-pictures">
      <label className="vm-check">
        <input
          type="checkbox"
          checked={props.checked}
          onChange={(e) => props.onChange(e.target.checked)}
        />
        <span>
          I have the right to publish{" "}
          {n === 1 ? "its picture" : `its ${n} pictures`} from outside VizMode.
        </span>
      </label>
      <ul
        className="publish-picture-list"
        aria-label="Pictures from outside VizMode"
      >
        {props.pictures.map((p) => (
          <li key={p.name}>
            <span>{p.name}</span>
            <span className="vm-hint" title={p.from}>
              {p.from}
            </span>
          </li>
        ))}
      </ul>
      <p className="vm-hint publish-picture-note">
        Credit any that aren't yours in its sources: ask your assistant to cite
        them.
      </p>
    </div>
  );
}
