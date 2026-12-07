/**
 * A story, playing: its poster first, then the story's own player page
 * in a sandboxed frame once the poster is in view (client:visible). The
 * page carries the whole story, voice included, and is megabytes, so
 * nothing loads until the poster is seen. The poster is in the server's
 * HTML, so it shows before the island hydrates, and it stays until the
 * page in the frame says it has drawn ("painted", packages/viewer's
 * export.ts): a frame out of sight may load and not draw for a while,
 * and an empty frame must never show. Without script, a link opens the
 * player.
 *
 * The story plays in the person's light or dark, as their system is
 * set and as it changes, and its poster is the one drawn for that theme
 * (poster.ts), so nothing flashes from one to the other when it starts.
 *
 * The frame's sandbox matches the CSP the page is served with
 * (security.ts): the story runs in an opaque origin of its own, never
 * as vizmode.ai, and opens no window itself. A link it offers, it asks
 * this island to open, which opens only what links.ts allows.
 */

import { useEffect, useRef, useState } from "react";
import { storyLink } from "../links.ts";
import { LIGHT_MEDIA, lightPoster } from "../poster.ts";
import { keepPrefs } from "../prefs.ts";
import { STORY_ALLOW, STORY_SANDBOX } from "../security.ts";

export interface StoryPlayerProps {
  readonly src: string;
  /** The dark poster; its light one sits beside it (poster.ts). */
  readonly poster: string;
  readonly title: string;
}

/**
 * How long a loaded page in view may go without saying it has drawn
 * before it is shown anyway: a page exported before it said so.
 */
const QUIET_PAGE_MS = 2500;

export default function StoryPlayer({ src, poster, title }: StoryPlayerProps) {
  const [mounted, setMounted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [painted, setPainted] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // Only this player's frame, whose origin is opaque, is heard.
      if (e.source !== frame.current?.contentWindow || e.origin !== "null") {
        return;
      }
      const data = e.data as { vizmode?: unknown; url?: unknown } | null;
      if (data?.vizmode === "painted") {
        setPainted(true);
      } else if (data?.vizmode === "open") {
        const url = storyLink(data.url, location.origin);
        if (url !== null) {
          window.open(url.href, "_blank", "noopener,noreferrer");
        }
      }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, []);
  // The person's captions and sound, which the frame can't keep: this
  // page keeps them for it (prefs.ts). Set before the frame has loaded,
  // which takes a task at least.
  useEffect(
    () =>
      mounted && frame.current !== null ? keepPrefs(frame.current) : undefined,
    [mounted],
  );
  useEffect(() => {
    if (!loaded || painted || root.current === null) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver(([entry]) => {
      clearTimeout(timer);
      if (entry?.isIntersecting === true) {
        timer = setTimeout(() => setPainted(true), QUIET_PAGE_MS);
      }
    });
    seen.observe(root.current);
    return () => {
      clearTimeout(timer);
      seen.disconnect();
    };
  }, [loaded, painted]);
  return (
    <div ref={root} className={`player${painted ? " loaded" : ""}`}>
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
          src={src}
          title={`${title}, playing`}
          sandbox={STORY_SANDBOX}
          allow={STORY_ALLOW}
          allowFullScreen
          onLoad={() => setLoaded(true)}
        />
      ) : (
        // As markup, not children: a browser running script parses a
        // noscript's content as text, which hydration could not match.
        <noscript
          dangerouslySetInnerHTML={{
            __html: `<a class="vm-button player-open" data-variant="primary" href="${encodeURI(src)}">Open the player</a>`,
          }}
        />
      )}
      {mounted && !loaded && (
        <span className="player-loading" role="status">
          Loading the story…
        </span>
      )}
    </div>
  );
}
