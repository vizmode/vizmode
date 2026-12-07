/**
 * The person's captions and sound, kept for the story frames on a page.
 * A story frame is an opaque origin with no storage of its own, so a
 * choice made in one (captions off, say) would be forgotten on the next
 * page. The page around it keeps it instead, in the site's own
 * localStorage (in an embed, the storage the visitor's browser gives
 * vizmode.ai under that site), and hands it to every frame it holds:
 * each as it loads, the others when one changes it, and all of them
 * when another tab does. Only a frame this page made is heard, and only
 * the fixed prefs message (packages/viewer's prefs.ts) crosses.
 */

import {
  PREFS_KEY,
  loadPrefs,
  prefsMessage,
  readPrefsMessage,
  savePrefs,
} from "@vizmode/viewer/prefs";
import type { Prefs } from "@vizmode/viewer/prefs";

const frames = new Set<HTMLIFrameElement>();
let listening = false;

function storage(): Storage | null {
  return localStorage;
}

function tell(frame: HTMLIFrameElement, prefs: Prefs): void {
  // The frame's origin is opaque, so it can be addressed only as "*";
  // what is said is two booleans, and the frame checks their shape.
  frame.contentWindow?.postMessage(prefsMessage(prefs), "*");
}

function listen(): void {
  if (listening) {
    return;
  }
  listening = true;
  addEventListener("message", (e: MessageEvent) => {
    if (e.origin !== "null") {
      return;
    }
    let from: HTMLIFrameElement | undefined;
    for (const f of frames) {
      if (f.contentWindow === e.source) {
        from = f;
      }
    }
    const prefs = from === undefined ? null : readPrefsMessage(e.data);
    if (prefs === null) {
      return;
    }
    savePrefs(storage, prefs);
    for (const f of frames) {
      if (f !== from) {
        tell(f, prefs);
      }
    }
  });
  // Another tab of the site changed them.
  addEventListener("storage", (e: StorageEvent) => {
    if (e.key === PREFS_KEY) {
      const prefs = loadPrefs(storage);
      for (const f of frames) {
        tell(f, prefs);
      }
    }
  });
}

/**
 * Keeps the person's settings for a story frame: says them each time it
 * loads, and keeps what it reports. Call before the frame starts
 * loading. Returns what stops it.
 */
export function keepPrefs(frame: HTMLIFrameElement): () => void {
  listen();
  frames.add(frame);
  const onLoad = () => tell(frame, loadPrefs(storage));
  frame.addEventListener("load", onLoad);
  return () => {
    frames.delete(frame);
    frame.removeEventListener("load", onLoad);
  };
}
