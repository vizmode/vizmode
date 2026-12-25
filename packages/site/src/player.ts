/**
 * The site's one story player, which every player on vizmode.ai frames:
 * the gallery's, a share link's, an embed's, the home page's
 * conversation and a person's own, live (/story/<page>). It is the in-chat view's
 * code (packages/viewer's shell), one file, sent compressed (player-serve.ts)
 * under the story CSP (security.ts) at an address named by a digest of
 * its bytes (scripts/player-build.ts), so browsers keep it for good and
 * a new build is a new address. Its fonts and MathJax are chunks of
 * their own beside it (/viewer/lib/, scripts/chunks.ts), each named by
 * its digest, which the page around the frame fetches for it: MathJax
 * only for a story that typesets, and either kept by the browser for
 * every story and every build that leaves its bytes alone.
 *
 * The player holds no story. The page around its sandboxed frame
 * fetches the story's content and answers the frame's calls by
 * postMessage (packages/viewer's relay.ts): a finished story from a
 * ContentSource, a person's own from its live session. So a fix to the
 * player reaches every story at its next load, and a story's content is
 * what its address serves, a gallery story's the revision review
 * approved. Everything the page tells the frame is in the fragment,
 * which leaves the address the browser caches the same for every story.
 */

// Set by astro.config.ts from the build (scripts/player-build.ts).
declare const __VIZMODE_PLAYER__: string | undefined;

/** The player's address on the site: `/viewer/<digest>/frame`. */
export const PLAYER_PATH: string =
  typeof __VIZMODE_PLAYER__ === "string" ? __VIZMODE_PLAYER__ : "/viewer/frame";

/** A turn's id, as a fragment may carry it: never more of an address. */
function turnOf(name: string, turn: string | null | undefined): string {
  return typeof turn === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(turn)
    ? `&${name}=${turn}`
    : "";
}

/**
 * The player as the frame that makes a story's video loads it (video.ts):
 * the same file, at an address of its own. The page's own player of the
 * story is usually still loading the player when a video is asked for,
 * and Chrome fails a frame's load that joins another load of the same
 * large file still being written to its cache (ERR_CACHE_WRITE_FAILURE):
 * the video's frame then never started, and the video timed out. The
 * query, the same for every story, keeps the two loads apart. The
 * server answers the player's path whatever its query.
 */
export function videoPlayer(): string {
  return `${PLAYER_PATH}?video`;
}

/**
 * The player of a finished story: played whole from its poster, or one
 * turn of it (`turn`), in the person's light or dark. `play`: the
 * person came to it by pressing Play next at the end of the story
 * before it in its series (`/story/<page>?play`), so it starts at once,
 * where the browser lets it, rather than resting at its poster.
 * `stays`: a player that meets a turn it can't draw says so in its bar
 * and never has the page reloaded, as on the home page, whose players
 * are a few of its parts and not what the person came to see.
 */
export function storyPlayer(
  o: {
    readonly turn?: string;
    readonly play?: boolean;
    readonly stays?: boolean;
  } = {},
): string {
  return `${PLAYER_PATH}#relay&story${turnOf("turn", o.turn)}${o.play === true ? "&play" : ""}${o.stays === true ? "&stays" : ""}`;
}

/**
 * The player of a person's own story, following its live session as
 * their assistant commits to it; `beat` pins it to one turn, as the
 * hosted service's links (`/s/<id>?beat=b3`) ask. `narrate` opens its
 * captions popover, where Narrate is, as the owner arrives to choose it.
 */
export function sessionPlayer(
  session: string,
  server: string,
  beat: string | null = null,
  narrate = false,
): string {
  return `${PLAYER_PATH}#relay&session=${encodeURIComponent(session)}&server=${encodeURIComponent(server)}${turnOf("beat", beat)}${narrate ? "&narrate" : ""}`;
}
