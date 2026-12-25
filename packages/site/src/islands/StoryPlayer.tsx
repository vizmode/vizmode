/**
 * A story, playing: its poster first, then the site's player (player.ts)
 * in a sandboxed frame once the poster is in view (client:visible). The
 * player is one static page for every story, which the browser keeps;
 * this island answers its calls (packages/viewer's relay.ts) from the
 * story's content and narration on the site (`story`, a ContentSource's
 * base), or, for the owner, from the story's live session (`live`,
 * packages/viewer's Connection), so new turns appear as their assistant
 * commits them. Nothing of the story loads until the poster is seen.
 * The poster is in the server's HTML, so it shows before the island
 * hydrates, and it stays until the player says it has drawn: a frame
 * out of sight may load and not draw for a while, and an empty frame
 * must never show.
 *
 * The story plays in the person's light or dark, as their system is
 * set and as it changes, and its poster is the one drawn for that theme
 * (poster.ts), so nothing flashes from one to the other when it starts.
 * Their captions and sound, which the frame can't keep, this page keeps
 * for a finished story (prefs.ts); the owner's session keeps its own.
 *
 * The owner's player says, in its captions popover, what of the story
 * has no narration, why, and what to do (the viewer's narration.ts). On
 * a phone that popover is this page's own sheet, over the frame, scrim
 * and all, as Share's is, since a frame a few hundred pixels tall can't
 * hold one; its narration is worded from the state this page relayed,
 * never from what the frame says, and its captions switch and "Narrate
 * this story" act through the relay (CaptionsControl). Its "Get more
 * minutes", here or in the frame, goes to Account's minutes.
 *
 * The frame's sandbox matches the CSP the player is served with
 * (security.ts): the story runs in an opaque origin of its own, never
 * as vizmode.ai, reaches nothing, and opens no window itself. A link it
 * offers, it asks this island to open, which opens only what links.ts
 * allows.
 *
 * Its Fullscreen is the browser's own, which the frame is granted; where
 * the browser has none of an element, as on an iPhone, the player asks
 * this island to fill the window with it instead (fill.ts).
 */

import { useEffect, useRef, useState } from "react";
import type { ViewerVoice } from "@vizmode/core";
import { Popsheet, SHEET_QUERY } from "@vizmode/ui/react";
import { Connection } from "@vizmode/viewer/connection";
import { CaptionsPanel } from "@vizmode/viewer/captions-panel";
import { ContentSource } from "@vizmode/viewer/content-source";
import type {
  CaptionsControl,
  CaptionsView,
  ShareAt,
} from "@vizmode/viewer/relay";
import { serveRelay } from "@vizmode/viewer/relay";
import type { WindowFill } from "../fill.ts";
import { windowFill } from "../fill.ts";
import { storyLink } from "../links.ts";
import { storyPath } from "../story-paths.ts";
import type { UpNextStory } from "../up-next.ts";
import { upNextForPlayer } from "../up-next-player.ts";
import { announceName } from "../named.ts";
import { loadInTurn } from "../load-in-turn.ts";
import { LIGHT_MEDIA, lightPoster } from "../poster.ts";
import { keepPrefs } from "../prefs.ts";
import { STORY_ALLOW, STORY_SANDBOX } from "../security.ts";
import {
  askToShare,
  backToPlayer,
  besideShare,
  keepInSheet,
  onBlurFrom,
} from "../share-asked.ts";
import type { VideoDownload } from "../video.ts";
import { relayVideo } from "../video.ts";
import { viewCounter } from "../views.ts";

export interface StoryPlayerProps {
  /** Where the story's content and assets are: `/story/<page>`. */
  readonly story: string;
  /** The site's player, as player.ts gives its address. */
  readonly player: string;
  /** The dark poster; its light one sits beside it (poster.ts). */
  readonly poster: string;
  readonly title: string;
  /**
   * The owner's own story by its id, followed live from its session
   * rather than played from `story`.
   */
  readonly live?: string;
  /**
   * The story's video, made where this browser can make one (video.ts),
   * which the player's Share shows the progress of; without it, no
   * video there.
   */
  readonly video?: VideoDownload;
  /**
   * Where to say the story started playing, once a page load, so the
   * service counts a view (pages/story/[id]/view.ts): a story anyone
   * but its owner is watching. Without it, no view is counted, as on
   * the owner's own page and the home page's conversation.
   */
  readonly countView?: string;
  /**
   * Whether the page has a share sheet the player's Share opens
   * (share-asked.ts): a story's page. Without it, as on the home page,
   * the player shows no Share.
   */
  readonly shares?: boolean;
  /**
   * The stories after this one in its series, the next first and up to
   * three, which the player offers at the end (Up next), as the person
   * looking may see them. A press on one goes to its page, which starts
   * it (`?play`); nothing plays by itself.
   */
  readonly upNext?: readonly UpNextStory[];
}

/** How long the page waits for the player to leave fullscreen, at most. */
const LEAVING_FULLSCREEN_MS = 2000;

/**
 * Has the page's share sheet open beside the player's Share, out of
 * fullscreen first: the player's fullscreen is its frame's, and nothing
 * of the page can show over it. The sheet opens once the fullscreen has
 * ended, on its `fullscreenchange`, and in a task after it, where the
 * browser has settled the focus: `exitFullscreen`'s promise settles
 * before then, and a sheet opened so soon could be closed at once by
 * the focus coming back to the frame, as a press in the player closes
 * it. A player filling the window (fill.ts), where the browser has no
 * fullscreen of its own, leaves it at once, and the sheet opens in the
 * task after.
 */
function shareFromPlayer(at: ShareAt, fill: WindowFill): void {
  if (fill.filling()) {
    // The page comes back at once; the sheet opens once it has.
    fill.set(false);
    setTimeout(() => askToShare(at));
    return;
  }
  if (document.fullscreenElement === null) {
    askToShare(at);
    return;
  }
  let asked = false;
  const ask = () => {
    if (!asked) {
      asked = true;
      document.removeEventListener("fullscreenchange", ended);
      setTimeout(() => askToShare(at));
    }
  };
  const ended = () => {
    if (document.fullscreenElement === null) {
      ask();
    }
  };
  document.addEventListener("fullscreenchange", ended);
  setTimeout(ask, LEAVING_FULLSCREEN_MS);
  void document.exitFullscreen().catch(() => ask());
}

/**
 * How long a loaded player in view may go without saying it has drawn
 * before it is shown anyway.
 */
const QUIET_PAGE_MS = 2500;

/** The build a live player last reloaded the page for, once. */
const RELOADED = "vizmode-reloaded-for";

/** The Account page's voice minutes, where "Get more minutes" goes. */
const MINUTES = "/account#minutes";

export default function StoryPlayer({
  story,
  player,
  poster,
  title,
  live,
  video,
  countView,
  shares = false,
  upNext,
}: StoryPlayerProps) {
  const [mounted, setMounted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [painted, setPainted] = useState(false);
  const [pressed, setPressed] = useState(false);
  /** The story's narration, as this page relayed it to the owner's player. */
  const [voice, setVoice] = useState<ViewerVoice | null>(null);
  /**
   * The captions popover this page has open as its sheet, on a phone:
   * where the button is, what the player's popover showed as it was
   * pressed, and the hold on the player it acts through.
   */
  const [captions, setCaptions] = useState<{
    readonly at: ShareAt;
    readonly view: CaptionsView;
    readonly control: CaptionsControl;
  } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  /** Says this player has loaded, so the page's next may (load-in-turn.ts). */
  const arrived = useRef<() => void>(() => undefined);
  /**
   * A press on Play before the player could take one, held until it
   * asks (relay.ts's `pressed`): whether one came, and the player's ask
   * waiting for the answer.
   */
  const held = useRef<{
    pressed: boolean;
    painted: boolean;
    asking: ((pressed: boolean) => void)[];
  }>({ pressed: false, painted: false, asking: [] });
  const press = () => {
    const h = held.current;
    if (h.pressed || h.painted) {
      return;
    }
    h.pressed = true;
    setPressed(true);
    for (const answer of h.asking.splice(0)) {
      answer(true);
    }
  };
  const drawn = () => {
    const h = held.current;
    h.painted = true;
    setPainted(true);
    // From now on the player takes its own presses.
    for (const answer of h.asking.splice(0)) {
      answer(h.pressed);
    }
  };
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const el = frame.current;
    const box = root.current;
    if (!mounted || el === null || box === null) {
      return undefined;
    }
    // The owner's own downloads; every other page of this site's stays
    // shut to the story. Its Share opens this page's own sheet.
    const own =
      live === undefined
        ? null
        : new RegExp(`^/api/sessions/${live}/export\\.(html|mp4)$`);
    // The name the live player last said the story has, as JSON.
    let heard: string | null = null;
    // Fullscreen where the browser has none of an element: the player
    // fills the window.
    const fill = windowFill(box);
    // Answering before the player loads, so its first call is heard.
    const stopRelay = serveRelay(
      el,
      live === undefined
        ? new ContentSource(story)
        : new Connection(location.origin, live),
      {
        onPainted: drawn,
        // Pressed in the frame while it opened: say it is starting.
        onHeld: press,
        // A finished story's player asks, as it opens, whether the
        // person pressed Play while it loaded; a live one never rests
        // at a poster, so it is never held for.
        pressed: () => {
          const h = held.current;
          return h.pressed || h.painted
            ? Promise.resolve(h.pressed)
            : new Promise<boolean>((answer) => h.asking.push(answer));
        },
        // The owner's page follows the name the session gives the story,
        // as the model names it or the owner renames it (named.ts): each
        // change from the name the player first loaded. That first name
        // is the page's own, or older, if the owner renamed the story
        // while the player was loading, so it is never told.
        // The owner's captions popover: on a phone, this page's sheet,
        // over the frame; "Get more minutes" goes to Account.
        ...(live === undefined
          ? {}
          : {
              onVoice: setVoice,
              captions: (
                at: ShareAt,
                view: CaptionsView,
                now: ViewerVoice | null,
                control: CaptionsControl,
              ) => {
                if (!matchMedia(SHEET_QUERY).matches) {
                  return false;
                }
                setVoice(now);
                setCaptions({ at, view, control });
                return true;
              },
              account: () => location.assign(MINUTES),
            }),
        ...(live === undefined
          ? {}
          : {
              onStory: (name: { title?: string; description?: string }) => {
                const said = JSON.stringify([name.title, name.description]);
                if (heard !== null && said !== heard) {
                  announceName({ id: live, ...name });
                }
                heard = said;
              },
            }),
        ...(countView === undefined || live !== undefined
          ? {}
          : { onPlaying: viewCounter(countView) }),
        openLink: (href) => {
          const url = storyLink(
            href.href,
            location.origin,
            own === null ? undefined : (p) => own.test(p),
          );
          if (url !== null) {
            window.open(url.href, "_blank", "noopener,noreferrer");
          }
        },
        // The player met a turn it can't draw, and the server's is
        // another build: the page loads it, once.
        onStale: (build) => {
          if (sessionStorage.getItem(RELOADED) !== build) {
            sessionStorage.setItem(RELOADED, build);
            location.reload();
          }
        },
        ...(video === undefined ? {} : { video: relayVideo(video) }),
        ...(shares
          ? { share: (at: ShareAt) => shareFromPlayer(at, fill) }
          : {}),
        fill,
        ...(upNext === undefined
          ? {}
          : {
              upNext: () => upNextForPlayer(upNext),
              onNext: (index: number) => {
                const to = upNext[index] ?? upNext[0];
                if (to !== undefined) {
                  location.assign(`${storyPath(to.page)}?play`);
                }
              },
            }),
      },
    );
    const stopPrefs = live === undefined ? keepPrefs(el) : undefined;
    // A live player told the build this page last reloaded for, so it
    // says it is stale rather than asking again (packages/viewer).
    const reloaded =
      live === undefined ? null : sessionStorage.getItem(RELOADED);
    // One player of the page at a time: they are all the same file,
    // which the first brings and the rest read from the browser's cache.
    const settle = loadInTurn(player.replace(/#.*$/s, ""), () => {
      el.src = `${player}${reloaded === null ? "" : `&reloaded=${encodeURIComponent(reloaded)}`}`;
    });
    arrived.current = settle;
    return () => {
      settle();
      stopRelay();
      stopPrefs?.();
      fill.set(false);
    };
  }, [mounted, story, player, live, video, countView, shares, upNext]);
  useEffect(() => {
    if (!loaded || painted || root.current === null) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry?.isIntersecting === true) {
        timer = setTimeout(drawn, QUIET_PAGE_MS);
      }
    });
    seen.observe(root.current);
    return () => {
      clearTimeout(timer);
      seen.disconnect();
    };
  }, [loaded, painted]);
  // The captions sheet keeps the focus the press on the player's
  // captions button may move into the player only after the sheet has
  // taken it (share-asked.ts's keepInSheet). Over the player, scrim and
  // all, it leaves no press there to move the focus otherwise.
  const sheetOpen = captions !== null;
  useEffect(() => {
    if (!sheetOpen) {
      return undefined;
    }
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const stop = onBlurFrom((leaving) => {
      const back = keepInSheet(leaving);
      const timer = setTimeout(() => {
        timers.delete(timer);
        back();
      }, 0);
      timers.add(timer);
    });
    return () => {
      stop();
      for (const timer of timers) {
        clearTimeout(timer);
      }
    };
  }, [sheetOpen]);
  return (
    <div
      ref={root}
      className={`player${loaded ? " framed" : ""}${painted ? " loaded" : ""}`}
      {...(shares ? { "data-shares": "" } : {})}
    >
      {captions === null ? null : (
        <Popsheet
          title="Captions and narration"
          open
          onOpenChange={(open) => {
            if (!open) {
              setCaptions(null);
            }
          }}
          anchor={besideShare(captions.at)}
          side="top"
          align="end"
          returnFocus={backToPlayer}
        >
          <div className="vm-surface-section">
            <CaptionsPanel
              captionsOn={captions.view.captionsOn}
              forced={captions.view.forced}
              narration={{ ...captions.view.narration, voice }}
              onCaptions={(on) => {
                captions.control.setCaptions(on);
                setCaptions({
                  ...captions,
                  view: { ...captions.view, captionsOn: on },
                });
              }}
              onNarrate={() => captions.control.narrate()}
              onMinutes={() => location.assign(MINUTES)}
              onSite={() => Promise.resolve()}
            />
          </div>
        </Popsheet>
      )}
      <picture>
        <source srcSet={lightPoster(poster)} media={LIGHT_MEDIA} />
        <img
          className="player-poster"
          src={poster}
          alt=""
          width={960}
          height={540}
        />
      </picture>
      {mounted ? (
        <iframe
          ref={frame}
          title={`${title}, playing`}
          sandbox={STORY_SANDBOX}
          allow={STORY_ALLOW}
          allowFullScreen
          // A press on the frame that its page never got comes to this
          // page instead, on the frame itself: in the moment the frame
          // starts taking presses, Chromium can give one to the page
          // around it (notebooks/ci.md, 2026-12-16). Until the player
          // has drawn, it is held, as one on the poster is; a press the
          // player took never comes here.
          {...(live === undefined ? { onClick: press } : {})}
          // Not the blank page a frame holds before it is given the player.
          onLoad={(e) => {
            if (e.currentTarget.getAttribute("src") !== null) {
              setLoaded(true);
              arrived.current();
            }
          }}
        />
      ) : (
        // As markup, not children: a browser running script parses a
        // noscript's content as text, which hydration could not match.
        <noscript
          dangerouslySetInnerHTML={{
            __html: `<span class="player-open">This story needs JavaScript to play.</span>`,
          }}
        />
      )}
      {mounted && !painted && (!loaded || pressed) && live === undefined && (
        // Until the player's page has loaded, the poster takes the press,
        // which the player plays once it can (relay.ts's `pressed`); from
        // then on the frame takes it, and holds it itself, as the
        // person's own gesture there, or the page does, on the frame,
        // where the frame missed it. A press is never lost to a player
        // still loading.
        <button
          type="button"
          className="player-press"
          aria-label={pressed ? `Starting ${title}…` : `Play ${title}`}
          aria-busy={pressed}
          onClick={press}
        />
      )}
      {mounted && !painted && (!loaded || pressed) && (
        <span
          className={`player-loading${pressed ? " pressed" : ""}`}
          role="status"
        >
          {pressed ? "Starting the story…" : "Loading the story…"}
        </span>
      )}
    </div>
  );
}
