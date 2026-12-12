/**
 * Getting one of the person's stories to others, behind one Share
 * button, in the shape people know from other share sheets: a popover
 * on a wide screen, a sheet from the bottom on a phone (the design
 * system's Popsheet, on Radix). That button is the player's own, in its
 * bar, which opens this sheet beside it (share-asked.ts); only a story
 * with no turn yet, which has no player, has one here instead.
 *
 * - First, the link and its Copy button; or, while the story is
 *   private, the one button that makes a link. Stopping sharing asks
 *   first, since it breaks the link and every embed of it at once.
 * - A published story's link is the address its gallery page has, so
 *   the sheet says what is so: anyone can watch the approved version
 *   from the gallery, shared or not; stopping sharing leaves that
 *   public while it's published; and a shared story keeps playing at
 *   that address, as it stands, once unpublished, which Unpublish asks
 *   about first.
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
 * name to credit them by, preset to their account's credit name, which
 * is their handle unless they set another on their Account page, so no
 * name of theirs goes public unless they choose it, and any other
 * welcome; and, where the story shows pictures from outside VizMode,
 * that they have the right to publish them. One button, naming the
 * license, confirms it all, above a line that says the license can't be
 * taken back. A story without a title or a description lists what it
 * needs first, each missing one with a button that opens the story's
 * own Edit details dialog (DetailsDialog.tsx) over the sheet; saved, the
 * item is ticked and Submit waits for nothing more. Once
 * published, its author can submit their changes, which wait for review
 * while the gallery shows the story as it was approved, and the sheet
 * says so.
 *
 * A work account's sheet has no Publish row, since work accounts don't
 * publish to the gallery, and says its link reaches people outside the
 * organization, who can watch the story and make a copy.
 *
 * Submitting answers at once, in review: the service keeps the story as
 * submitted for review in the background. While the sheet is open and
 * the story waits in review, it follows where it stands, so a story
 * that could not be kept for review, which is held with the reason and
 * asks to be submitted again, or one review decided on, shows so
 * without a reload.
 *
 * Under the player, on the story's page, More (StoryMore.tsx), and a
 * line that says where the story stands, so the page shows it without
 * opening the sheet. Each change is a form post to the
 * story's own page (pages/mine/[id]), answered as JSON; the service has
 * the last word, and what it refuses comes back in its own sentences.
 * Hydrated on load (client:load): these controls are what the page is
 * for.
 */

import {
  Code2,
  Download,
  Globe,
  LayoutGrid,
  Link2,
  Lock,
  PencilLine,
  Share2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  CheckRow,
  Checklist,
  ConfirmDialog,
  CopyField,
  FieldValue,
  List,
  Popsheet,
  Select,
  TextField,
} from "@vizmode/ui/react";
import type { ChecklistItem } from "@vizmode/ui/react";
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
import { onName } from "../named.ts";
import { backToPlayer, useAskedToShare } from "../share-asked.ts";
import { VOICING, publishRequirements } from "../present.ts";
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
import DetailsDialog from "./DetailsDialog.tsx";
import StoryMore from "./StoryMore.tsx";
import { useCanMakeVideo, useVideoJob } from "./VideoRow.tsx";

export interface ShareSheetProps {
  readonly story: MyStory;
  /** What publishing asks beyond the story itself (StoryView's owner). */
  readonly publishing: Publishing;
  /**
   * The name publishing offers to credit them by: their account's credit
   * name, which is their handle unless they set another (the contract's
   * Account); null if the service didn't say.
   */
  readonly credit: string | null;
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
  /**
   * With a Share button of its own: only where the page has no player,
   * a story with no turn yet. Otherwise the player's Share is the page's
   * one, and opens this sheet beside it (share-asked.ts).
   */
  readonly button?: boolean;
  /**
   * A work account's story: no Publish, since work accounts don't
   * publish to the gallery, and the link said to reach people outside
   * the organization, who can copy the story.
   */
  readonly work?: boolean;
  /** Whether series can be made here (series.ts's canSeries), for More. */
  readonly series?: boolean;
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

/**
 * Where this browser once remembered the last name its person was
 * credited by, which was their account's name unless they changed it.
 * The account's credit name replaced it, their handle by default, so a
 * name kept here is cleared rather than offered again.
 */
const OLD_CREDIT_KEY = "vizmode:credit";

function forgetOldCredit(): void {
  try {
    localStorage.removeItem(OLD_CREDIT_KEY);
  } catch {
    // A browser that keeps nothing has nothing to forget.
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
  const [credit, setCredit] = useState(before?.credit ?? props.credit ?? "");
  const [pictures, setPictures] = useState(false);
  useEffect(forgetOldCredit, []);
  // Renamed from More, or named by the model in the live session: the
  // sheet speaks of the story by its name as it now stands (named.ts).
  const id = props.story.id;
  useEffect(
    () =>
      onName((named) => {
        if ("story" in named) {
          if (named.story.id === id) {
            setStory(named.story);
          }
        } else if (named.id === id) {
          setStory((s) => ({
            ...s,
            ...(named.title === undefined
              ? {}
              : { title: named.title, opening: null }),
            ...(named.description === undefined
              ? {}
              : { description: named.description }),
          }));
        }
      }),
    [id],
  );
  // While it waits in review and the sheet is open, where it stands is
  // asked again: every few seconds while the service keeps it for
  // review, then now and then. Only a change of where it stands is
  // shown, so a form being filled in is left as it is.
  const [asked, setAsked] = useState(0);
  const waiting = waitsInReview(story);
  const preparing = waitsToBePrepared(story);
  useEffect(() => {
    if (!open || !waiting || busy !== null) {
      return;
    }
    const timer = setTimeout(
      () => {
        fetch(`/mine/${story.id}`, { headers: { accept: "application/json" } })
          .then((r) => r.json() as Promise<Outcome>)
          .then((outcome) => {
            if (
              outcome.ok &&
              JSON.stringify(outcome.story.publication) !==
                JSON.stringify(story.publication)
            ) {
              setStory(outcome.story);
            }
          })
          .catch(() => {
            // Asked again next time.
          })
          .finally(() => setAsked((n) => n + 1));
      },
      preparing ? PREPARING_EVERY_MS : REVIEW_EVERY_MS,
    );
    return () => clearTimeout(timer);
  }, [open, waiting, preparing, busy, story, asked]);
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

  const openChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      go("main");
    }
  };
  const anchor = useAskedToShare(open, openChange);

  return (
    <div className="share-bar">
      <div className="share-buttons">
        <Popsheet
          title={TITLES[view]}
          {...(view === "main" ? {} : { onBack: () => go("main") })}
          open={open}
          onOpenChange={openChange}
          {...(props.button === true
            ? {
                trigger: (
                  <button type="button" className="vm-button">
                    <Share2 aria-hidden />
                    Share
                  </button>
                ),
              }
            : {
                anchor,
                side: "bottom",
                align: "end",
                returnFocus: backToPlayer,
              })}
        >
          <div className="vm-surface-body" data-view={view}>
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
                work={props.work === true}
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
                narration={
                  story.voiced === true
                    ? "full"
                    : story.voiced === false
                      ? "partial"
                      : "unknown"
                }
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
        {props.more === true && (
          <StoryMore
            story={story}
            align="start"
            series={props.series !== false}
          />
        )}
      </div>
      <p className="share-status" aria-live="polite">
        {status(story)}
      </p>
    </div>
  );
}

/** How often an open sheet asks where a story stands while it is kept for review. */
const PREPARING_EVERY_MS = 2000;

/** How often it asks while the story waits for review's decision. */
const REVIEW_EVERY_MS = 20_000;

/** Whether the story, or its change, waits in review. */
function waitsInReview(story: MyStory): boolean {
  const p = story.publication;
  return p?.state === "in-review" || p?.change?.state === "in-review";
}

/** Whether the story, or its change, waits to be kept for review. */
function waitsToBePrepared(story: MyStory): boolean {
  const p = story.publication;
  return (
    (p?.state === "in-review" && !p.prepared) ||
    (p?.change?.state === "in-review" && !p.change.prepared)
  );
}

/**
 * Whether it could not be kept for review as submitted: held, and
 * never kept. Its author submits it again.
 */
function unsent(p: { readonly state: string; readonly prepared: boolean }) {
  return p.state === "held" && !p.prepared;
}

/** Where the story stands, in a few words beside the Share button. */
function status(story: MyStory): string {
  const p = story.publication;
  const shelf = p === null ? "" : (categoryOf(p.category)?.label ?? p.category);
  const linked = story.share === null ? "Private" : "Shared by link";
  return p === null || p.state === "declined"
    ? linked
    : p.state === "published"
      ? `In the gallery, under ${shelf}${changeWords(p.change)}`
      : p.state === "held"
        ? `${linked} · ${unsent(p) ? "not submitted" : "held for review"}`
        : `${linked} · in review`;
}

/** Where a published story's changes stand, as the status line ends. */
function changeWords(change: NonNullable<MyStory["publication"]>["change"]) {
  switch (change?.state) {
    case "in-review":
      return " · changes in review";
    case "held":
      return unsent(change)
        ? " · changes not submitted"
        : " · changes held for review";
    case "declined":
      return " · changes not accepted";
    case undefined:
      return "";
  }
}

/** A published story's state for its row, by where its changes stand. */
const CHANGE_STATE = {
  none: "Published",
  "in-review": "Changes in review",
  held: "Changes held",
  declined: "Changes not accepted",
} as const;

/** The publication's state in a word or two, for its row. */
function publishState(story: MyStory): string | null {
  const p = story.publication;
  switch (p?.state) {
    case "published":
      return p.change !== null && unsent(p.change)
        ? "Changes not submitted"
        : CHANGE_STATE[p.change?.state ?? "none"];
    case "in-review":
      return "In review";
    case "held":
      return unsent(p) ? "Not submitted" : "Held";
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
  readonly work: boolean;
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
  // In the gallery, anyone can watch it, shared or not; and its link is
  // the address the gallery shows, which a share keeps playing, as the
  // story stands, once it leaves the gallery (story-page.ts).
  const published = story.publication?.state === "published";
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
            {published ? (
              <>
                <p className="share-access">
                  <Globe aria-hidden />
                  <span>
                    Anyone can watch the approved version from the gallery.
                  </span>
                </p>
                <p className="share-lead">
                  A link is the same address as its gallery page. If you
                  unpublish the story, the link keeps it playing, as it stands
                  then.
                </p>
              </>
            ) : (
              <p className="share-access">
                <Lock aria-hidden />
                <span>Only you can watch this story.</span>
              </p>
            )}
            {props.work && (
              <p className="share-lead">
                A link reaches anyone who has it, including people outside your
                organization. They can watch the story and make a copy.
              </p>
            )}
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
              name="Link"
              lines={1}
              label="Copy link"
              variant="primary"
            />
            <p className="share-access">
              <Globe aria-hidden />
              <span>
                {props.work
                  ? "Anyone with the link can watch and copy it, including people outside your organization."
                  : published
                    ? "Anyone can watch the approved version from the gallery. If you unpublish the story, the link keeps it playing, as it stands then."
                    : "Anyone with the link can watch."}
              </span>
              <button
                type="button"
                className="vm-text-button"
                onClick={() => props.onStopping(true)}
              >
                Stop sharing
              </button>
            </p>
            {/* Asked first, as Delete is: it breaks the link and every
                embed of it at once. Inside the sheet, so the sheet stays
                open beneath it and the focus comes back to it. */}
            <ConfirmDialog
              open={props.stopping}
              onOpenChange={(open) => {
                if (busy === null) {
                  props.onStopping(open);
                }
              }}
              title="Stop sharing?"
              confirm="Stop sharing"
              destructive
              busy={busy === "unshare" ? "Stopping…" : null}
              onConfirm={() => props.onAct("unshare")}
            >
              <p>
                {published
                  ? "While it's in the gallery, the approved version stays public at this address and in its embeds. Once you unpublish it, the link and its embeds stop working."
                  : "The link and every embed of it stop working."}
              </p>
            </ConfirmDialog>
          </>
        )}
      </section>
      <List label="More ways to share" className="share-rows">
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
        {!props.work && (
          <Row
            icon={<LayoutGrid aria-hidden />}
            label="Publish to the gallery"
            end={props.sharing ? publishState(story) : "Soon"}
            disabled={!props.sharing}
            onClick={() => props.onGo("publish")}
          />
        )}
      </List>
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
 *
 * A published story can take its author's changes, which wait for
 * review while the gallery shows it as it was approved: said plainly
 * beside its state, with the reason when review held or declined them.
 * Submitting changes keeps the license and credit it was published
 * under, said as a fact, unless it has none, and then asks for them.
 *
 * A story without a title or a description says first what the gallery
 * asks, met or not, and stays saying so, ticked, for the rest of the
 * visit once they're added. Each missing one is added in the story's
 * Edit details dialog, opened over the sheet from its item; the focus
 * comes back to the step, on what's still missing, or on Submit.
 */
function Publish(props: PublishProps) {
  const { story, busy, category } = props;
  const p = story.publication;
  const shelf = (id: CategoryId) => categoryOf(id)?.label ?? id;
  // Submitting changes to a published story, and whether it was just
  // submitted again: a story answered anew by the service ends both
  // the form and, unless nothing waits, the note that nothing did.
  const [revising, setRevising] = useState(false);
  const [resent, setResent] = useState(false);
  // Unpublish's question, open; asked only of a shared story.
  const [unpublishing, setUnpublishing] = useState(false);
  // The details the gallery asks for, while any is missing: listed, and
  // still listed, ticked, once added here. Which field the dialog opens
  // on, what opened it, and, to a screen reader, what was just added.
  const named = story.title !== null && story.description !== null;
  const [listing] = useState(!named);
  const [editing, setEditing] = useState<"title" | "description" | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pane = useRef<HTMLElement>(null);
  const [added, setAdded] = useState("");
  const [answered, setAnswered] = useState(story);
  if (answered !== story) {
    setAnswered(story);
    setRevising(false);
    setUnpublishing(false);
  }
  const published = p?.state === "published";
  const changing = published && revising;
  // Not kept for review as submitted: the form again, to submit anew.
  const again = p !== null && (p.state === "declined" || unsent(p));
  // The license and credit changes keep: those it was published under.
  const kept = changing ? (p?.license ?? null) : null;

  if (p !== null && !again && !changing) {
    // A shared story keeps playing at its link, the address the gallery
    // showed, once it leaves the gallery: asked first, saying so.
    const asks = published && story.share !== null;
    const withdraw = (
      <button
        type="button"
        className="vm-button"
        data-size="sm"
        disabled={busy !== null}
        onClick={() =>
          asks ? setUnpublishing(true) : props.onAct("unpublish")
        }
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
          {p.state === "published" ? (
            "Anyone can find it in the gallery."
          ) : p.state === "held" ? (
            <>
              {p.reason ?? "A person will look at it before it's listed."}{" "}
              <StandardsLink />
            </>
          ) : (
            "It's listed once the review approves it."
          )}
        </p>
        {published && p.change !== null ? (
          <ChangeNote change={p.change} />
        ) : (
          published &&
          resent && (
            <p className="vm-hint" role="status">
              Nothing to review: the gallery already shows the story as it
              stands.
            </p>
          )
        )}
        {p.license !== null && <LicensedAs license={p.license} />}
        {published && (
          <p className="share-access">
            <PencilLine aria-hidden />
            <span>
              {p.change === null
                ? "Changed the story since?"
                : "Changed it again since?"}
            </span>
            <button
              type="button"
              className="vm-text-button"
              disabled={busy !== null}
              onClick={() => {
                setResent(false);
                setRevising(true);
              }}
            >
              Submit changes
            </button>
          </p>
        )}
        <div className="confirm-actions">
          {published && (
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
        {asks && (
          <ConfirmDialog
            open={unpublishing}
            onOpenChange={(open) => {
              if (busy === null) {
                setUnpublishing(open);
              }
            }}
            title="Unpublish?"
            confirm="Unpublish"
            busy={busy === "unpublish" ? "Withdrawing…" : null}
            onConfirm={() => props.onAct("unpublish")}
          >
            <p>
              It leaves the gallery, but it's shared, so it keeps playing at its
              link, the address the gallery showed, as it stands now, with any
              changes not yet reviewed. To end that, stop sharing it too.
            </p>
          </ConfirmDialog>
        )}
      </section>
    );
  }

  const edit = (field: "title" | "description") => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setEditing(field);
  };
  // Back from the dialog: on what opened it, if it's still there; else
  // on what's still missing, or Submit.
  const landing = (): HTMLElement | null =>
    (opener.current?.isConnected === true ? opener.current : null) ??
    pane.current?.querySelector<HTMLElement>(".vm-checklist button") ??
    pane.current?.querySelector<HTMLElement>(
      ".publish-submit:not(:disabled)",
    ) ??
    null;
  // A missing title or description is added from its item; lines
  // without voice, submitting voices.
  const requirements: ChecklistItem[] = publishRequirements(story).map((r) =>
    r.key === "voiced"
      ? r
      : {
          ...r,
          action: {
            label: "Add",
            name: r.key === "title" ? "Add a title" : "Add a description",
            onSelect: () => edit(r.key === "title" ? "title" : "description"),
          },
        },
  );
  const listed = listing || !named;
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
    <section className="share-pane" ref={pane}>
      {p?.state === "declined" && (
        <div className="vm-note" data-tone="attention">
          <p>
            <strong>Not accepted.</strong>{" "}
            {p.reason ?? "The review did not say why."} <StandardsLink />
          </p>
        </div>
      )}
      {p !== null && unsent(p) && (
        <div className="vm-note" data-tone="attention" role="status">
          <p>
            <strong>Not submitted.</strong> {p.reason}
          </p>
        </div>
      )}
      {story.beats === 0 ? (
        <p className="share-lead">
          There's nothing in this story yet. Once your AI shows you something in
          it, you can publish it here.
        </p>
      ) : (
        <>
          {listed && (
            <>
              <p className="share-lead">Before it can be listed, it needs:</p>
              <Checklist label="What the gallery asks" items={requirements} />
              <p className="vm-visually-hidden" role="status">
                {added}
              </p>
              <DetailsDialog
                story={story}
                open={editing !== null}
                focus={editing ?? "title"}
                onOpenChange={(open) => {
                  if (!open) {
                    setEditing(null);
                  }
                }}
                onSaved={(saved) => setAdded(addedWords(story, saved))}
                returnFocus={landing}
              />
            </>
          )}
          {changing ? (
            <p className="share-lead">
              Your changes wait for review. Until they're approved, the gallery
              keeps showing the story as it was approved.
            </p>
          ) : (
            !again &&
            !listed && (
              <p className="share-lead">
                After a short review against the{" "}
                <a className="vm-link" href="/standards">
                  gallery standards
                </a>
                , anyone can find it in the gallery.
              </p>
            )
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
          {kept !== null ? (
            <LicensedAs license={kept} />
          ) : (
            <>
              <LicenseChoice {...props} />
              <CreditField credit={props.credit} onCredit={props.onCredit} />
            </>
          )}
          {props.publishing.pictures.length > 0 && (
            <PicturesConsent
              pictures={props.publishing.pictures}
              checked={props.pictures}
              onChange={props.onPictures}
            />
          )}
          {story.voiced === false && !listed && (
            <p className="vm-hint">{VOICING}</p>
          )}
          <button
            type="button"
            className="vm-button publish-submit"
            data-variant="primary"
            disabled={
              busy !== null ||
              !named ||
              category === null ||
              creditOf(props.credit) === null ||
              (props.publishing.pictures.length > 0 && !props.pictures)
            }
            onClick={() => {
              setResent(changing);
              props.onAct("publish");
            }}
          >
            {busy === "publish"
              ? "Submitting…"
              : changing
                ? "Submit changes for review"
                : `${again ? "Submit again" : "Submit"} under ${licenseName(props.license)}`}
          </button>
          {changing && (
            <button
              type="button"
              className="vm-button publish-submit"
              data-variant="quiet"
              disabled={busy !== null}
              onClick={() => setRevising(false)}
            >
              Cancel
            </button>
          )}
          {kept === null && (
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
          )}
        </>
      )}
    </section>
  );
}

/**
 * Where a published story's changes stand, for its author: waiting,
 * held or declined, each with the gallery's side of it, that everyone
 * else still sees the story as it was approved.
 */
function ChangeNote(props: {
  readonly change: NonNullable<NonNullable<MyStory["publication"]>["change"]>;
}) {
  const { change } = props;
  if (unsent(change)) {
    return (
      <div className="vm-note" data-tone="attention" role="status">
        <p>
          <strong>Your changes weren't submitted.</strong> {change.reason} The
          gallery still shows the story as it was approved.
        </p>
      </div>
    );
  }
  return (
    <div
      className="vm-note"
      data-tone={change.state === "declined" ? "attention" : undefined}
      role="status"
    >
      <p>
        <strong>
          {change.state === "in-review"
            ? "Your changes are waiting for review."
            : change.state === "held"
              ? "Your changes are held for a person."
              : "Your changes weren't accepted."}
        </strong>{" "}
        {change.state !== "in-review" &&
          `${change.reason ?? "The review did not say why."} `}
        {change.state === "declined"
          ? "The gallery still shows the story as it was approved."
          : "Until they're approved, the gallery shows the story as it was approved."}
        {change.state !== "in-review" && (
          <>
            {" "}
            <StandardsLink />
          </>
        )}
      </p>
    </div>
  );
}

/**
 * What was just added of the details the gallery asks for, said to a
 * screen reader as the dialog closes: the item's tick says it to the eye.
 */
function addedWords(
  was: Pick<MyStory, "title" | "description">,
  now: Pick<MyStory, "title" | "description">,
): string {
  const title = was.title === null && now.title !== null;
  const description = was.description === null && now.description !== null;
  return title && description
    ? "Title and description added."
    : title
      ? "Title added."
      : description
        ? "Description added."
        : "Details saved.";
}

/** The gallery standards, linked where review held or declined a story. */
function StandardsLink() {
  return (
    <a className="vm-link" href="/standards">
      Gallery standards
    </a>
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
        <FieldValue label="License">{licenseName(props.license)}</FieldValue>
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

/**
 * The name to credit: the account's credit name preset, which is their
 * handle unless they chose another, and any other welcome. Never filled
 * in by the browser, which would offer the person's own name.
 */
function CreditField(props: {
  readonly credit: string;
  readonly onCredit: (c: string) => void;
}) {
  return (
    <TextField
      label="Credit as"
      value={props.credit}
      onValueChange={props.onCredit}
      maxLength={CREDIT_LIMIT}
      autoComplete="off"
      placeholder="A pen name, or your own"
      hint="Shown with the story and on every copy. Any name you like."
    />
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
      <CheckRow checked={props.checked} onCheckedChange={props.onChange}>
        I have the right to publish{" "}
        {n === 1 ? "its picture" : `its ${n} pictures`} from outside VizMode.
      </CheckRow>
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
        Credit any that aren't yours in its sources: ask your AI to cite them.
      </p>
    </div>
  );
}
