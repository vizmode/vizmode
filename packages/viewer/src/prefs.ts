/**
 * The person's viewer settings, captions and sound, and where they are
 * kept. Captions are on and sound is on until the person says otherwise,
 * and what they say is kept wherever the viewer is allowed to keep it:
 *
 * - a browser window: its own localStorage, and the server's prefs file;
 * - Claude's view: the person's studio on the hosted service, which the
 *   view reports to and reads from (it may keep nothing itself);
 * - a story frame on the site: the frame is an opaque origin with no
 *   storage, so the site's page around it keeps them in the site's own
 *   localStorage and hands them across by postMessage. The message is
 *   one fixed shape, checked on both sides.
 */

export interface Prefs {
  readonly captionsOn: boolean;
  readonly muted: boolean;
}

export const DEFAULT_PREFS: Prefs = { captionsOn: true, muted: false };

/** Where a page keeps them, under its own origin. */
export const PREFS_KEY = "vizmode-prefs";

/** The settings as they cross between a story's frame and the page around it. */
export interface PrefsMessage extends Prefs {
  readonly vizmode: "prefs";
}

export function prefsMessage(prefs: Prefs): PrefsMessage {
  return {
    vizmode: "prefs",
    captionsOn: prefs.captionsOn,
    muted: prefs.muted,
  };
}

/**
 * The settings a message carries, or null for anything that is not
 * exactly a prefs message: a frame runs code Claude wrote, so the page
 * takes from it two booleans and nothing else, and the frame takes the
 * same from its page.
 */
export function readPrefsMessage(data: unknown): Prefs | null {
  if (typeof data !== "object" || data === null) {
    return null;
  }
  const m = data as Record<string, unknown>;
  const keys = Object.keys(m);
  if (
    m["vizmode"] !== "prefs" ||
    typeof m["captionsOn"] !== "boolean" ||
    typeof m["muted"] !== "boolean" ||
    keys.length !== 3
  ) {
    return null;
  }
  return { captionsOn: m["captionsOn"], muted: m["muted"] };
}

/**
 * The settings kept in `storage`, or the defaults. Storage can be
 * missing or refused (a sandboxed frame has none), and what it holds
 * may be anything, so each setting is read on its own.
 */
export function loadPrefs(storage: () => Storage | null | undefined): Prefs {
  try {
    const raw = JSON.parse(storage()?.getItem(PREFS_KEY) ?? "{}") as Partial<
      Record<keyof Prefs, unknown>
    > | null;
    return {
      captionsOn:
        typeof raw?.captionsOn === "boolean"
          ? raw.captionsOn
          : DEFAULT_PREFS.captionsOn,
      muted: typeof raw?.muted === "boolean" ? raw.muted : DEFAULT_PREFS.muted,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Keeps the settings, where there is storage; otherwise for this visit only. */
export function savePrefs(
  storage: () => Storage | null | undefined,
  prefs: Prefs,
): void {
  try {
    storage()?.setItem(
      PREFS_KEY,
      JSON.stringify({ captionsOn: prefs.captionsOn, muted: prefs.muted }),
    );
  } catch {
    // No storage here.
  }
}
